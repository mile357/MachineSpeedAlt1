"""SQLite WAL persistence, validation, and rate limiting for Machine Speed leaderboard.

Pure Python 3 stdlib (sqlite3, contextlib, threading, re, time, json, secrets).
Follows docs/CONTRACTS.md §4.2 and SoftwarePrinter python-sqlite-docker playbook:
- Deterministic FD closing via @contextlib.contextmanager (never raw `with sqlite3.connect(...)`)
- PRAGMA journal_mode=WAL, synchronous=NORMAL, foreign_keys=ON, busy_timeout=5000
- 100% parameterized SQL guarded by module-level threading.RLock
- Strict payload whitelisting, numeric clamping, handle sanitization (zero PII/HTML),
  and victory-first sorting matching public/src/services/leaderboard.js
"""

from __future__ import annotations

import contextlib
import datetime
import math
import pathlib
import re
import secrets
import sqlite3
import threading
import time
from typing import Any, Iterator

DB_LOCK = threading.RLock()
SCHEMA_VERSION = 1

MAX_ABS_VALUATION = 50_000_000
MAX_LIST_LIMIT = 50
DEFAULT_LIST_LIMIT = 20
MAX_PLAYER_LABEL_LEN = 20

VALID_OUTCOMES = {"victory", "defeat"}
VALID_DEFEAT_REASONS = {"insolvency", "trust_collapse"}
VALID_ARCHETYPES = {
    "runway_burner": "Runway Burner",
    "viral_meltdown": "Viral Meltdown",
    "move_fast_breached": "Move Fast & Breached Things",
    "agent_gambler": "Agent Fleet Gambler",
    "duct_tape_survivor": "Duct-Tape Survivor",
    "wartime_legend": "Wartime Legend",
    "over_engineered_bunker": "Over-Engineered Bunker",
    "balanced_architect": "Balanced Architect",
}

_SAFE_HANDLE_RE = re.compile(r"[^A-Za-z0-9 _.-]+")
_SAFE_ID_RE = re.compile(r"[^A-Za-z0-9_.:-]+")
_SAFE_TITLE_RE = re.compile(r"[^A-Za-z0-9 &'.!/()-]+")


def utc_now_iso() -> str:
    return (
        datetime.datetime.now(datetime.timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z")
    )


def sanitize_player_label(raw: Any) -> str:
    """Sanitize optional attendee callsign: alphanumeric + space/._-, <=20 chars, no emails/URLs."""
    if not isinstance(raw, str):
        return "CIO"
    text = raw.strip()
    if not text:
        return "CIO"
    # Reject/strip email addresses or URL-like strings to avoid accidental PII
    if "@" in text or "://" in text:
        text = text.split("@", 1)[0].split("://", 1)[-1]
    cleaned = _SAFE_HANDLE_RE.sub("", text)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .-_")
    cleaned = cleaned[:MAX_PLAYER_LABEL_LEN].strip()
    return cleaned if cleaned else "CIO"


def _clamp_int(val: Any, lo: int, hi: int, default: int = 0) -> int:
    try:
        num = float(val)
    except (TypeError, ValueError):
        return default
    if not math.isfinite(num):
        return default
    rounded = int(round(num))
    return max(lo, min(hi, rounded))


def _clamp_float(val: Any, lo: float, hi: float, default: float = 1.0) -> float:
    try:
        num = float(val)
    except (TypeError, ValueError):
        return default
    if not math.isfinite(num):
        return default
    return round(max(lo, min(hi, num)), 2)


def validate_run_payload(raw: Any) -> tuple[dict[str, Any] | None, str | None]:
    """Validate and sanitize an incoming RunSummary JSON dict.

    Returns (entry, None) on success or (None, error_message) on rejection.
    """
    if not isinstance(raw, dict) or len(raw) == 0:
        return None, "Request body must be a non-empty JSON object"

    raw_val = raw.get("finalValuation", raw.get("valuation"))
    if raw_val is None or isinstance(raw_val, bool):
        return None, "Missing or invalid finalValuation"
    try:
        val_num = float(raw_val)
    except (TypeError, ValueError):
        return None, "Invalid finalValuation"
    if not math.isfinite(val_num):
        return None, "finalValuation must be finite"

    outcome = raw.get("outcome", "victory")
    if outcome not in VALID_OUTCOMES:
        return None, "outcome must be 'victory' or 'defeat'"

    seed_source = "custom" if raw.get("seedSource") == "custom" else "random"
    raw_seed = raw.get("seed")
    if raw_seed is None or isinstance(raw_seed, bool):
        return None, "Missing or invalid seed"
    try:
        seed_num = float(raw_seed)
    except (TypeError, ValueError):
        return None, "Invalid seed"
    if not math.isfinite(seed_num):
        return None, "seed must be finite"
    seed = max(-2_147_483_648, min(9_999_999_999, int(round(seed_num))))

    months_default = 12 if outcome == "victory" else 1
    months_survived = _clamp_int(
        raw.get("monthsSurvived", raw.get("month", months_default)),
        1,
        12,
        months_default,
    )
    final_valuation = _clamp_int(val_num, -MAX_ABS_VALUATION, MAX_ABS_VALUATION, 0)
    ending_cash = _clamp_int(
        raw.get("endingCash", raw.get("cash", 0)),
        -MAX_ABS_VALUATION,
        MAX_ABS_VALUATION,
        0,
    )
    annualized_profit = _clamp_int(
        raw.get("annualizedRunRateProfit", raw.get("annualizedMonth12Profit", 0)),
        -MAX_ABS_VALUATION,
        MAX_ABS_VALUATION,
        0,
    )
    health_multiplier = _clamp_float(raw.get("healthMultiplier", 1.0), 0.5, 1.8, 1.0)
    incidents_resolved = _clamp_int(raw.get("incidentsResolved", 0), 0, 200, 0)
    blue_options_used = _clamp_int(raw.get("blueOptionsUsed", 0), 0, 200, 0)

    defeat_reason = None
    if outcome == "defeat":
        dr = raw.get("defeatReason")
        if isinstance(dr, str) and dr in VALID_DEFEAT_REASONS:
            defeat_reason = dr

    raw_arch = raw.get("archetype")
    arch_id = "balanced_architect"
    arch_title = VALID_ARCHETYPES[arch_id]
    if isinstance(raw_arch, dict):
        cand_id = str(raw_arch.get("id", "")).strip()
        if cand_id in VALID_ARCHETYPES:
            arch_id = cand_id
            arch_title = VALID_ARCHETYPES[cand_id]
        else:
            cand_title = _SAFE_TITLE_RE.sub("", str(raw_arch.get("title", ""))).strip()[:48]
            if cand_title:
                arch_title = cand_title
    elif isinstance(raw_arch, str) and raw_arch.strip() in VALID_ARCHETYPES:
        arch_id = raw_arch.strip()
        arch_title = VALID_ARCHETYPES[arch_id]

    raw_id = raw.get("id")
    if isinstance(raw_id, str) and raw_id.strip():
        entry_id = _SAFE_ID_RE.sub("", raw_id.strip())[:64]
    else:
        entry_id = ""
    if not entry_id:
        entry_id = f"run_{seed}_{secrets.token_hex(4)}"

    now_iso = utc_now_iso()
    entry = {
        "id": entry_id,
        "playerLabel": sanitize_player_label(raw.get("playerLabel")),
        "seed": seed,
        "seedSource": seed_source,
        "outcome": outcome,
        "defeatReason": defeat_reason,
        "monthsSurvived": months_survived,
        "endingCash": ending_cash,
        "annualizedRunRateProfit": annualized_profit,
        "annualizedMonth12Profit": annualized_profit,
        "healthMultiplier": health_multiplier,
        "finalValuation": final_valuation,
        "archetype": {"id": arch_id, "title": arch_title, "tagline": ""},
        "incidentsResolved": incidents_resolved,
        "blueOptionsUsed": blue_options_used,
        "completedAt": now_iso,
    }
    return entry, None


def _row_to_entry(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "playerLabel": row["player_label"],
        "seed": row["seed"],
        "seedSource": row["seed_source"],
        "outcome": row["outcome"],
        "defeatReason": row["defeat_reason"],
        "monthsSurvived": row["months_survived"],
        "endingCash": row["ending_cash"],
        "annualizedRunRateProfit": row["annualized_profit"],
        "annualizedMonth12Profit": row["annualized_profit"],
        "healthMultiplier": row["health_multiplier"],
        "finalValuation": row["final_valuation"],
        "archetype": {
            "id": row["archetype_id"],
            "title": row["archetype_title"],
            "tagline": "",
        },
        "incidentsResolved": row["incidents_resolved"],
        "blueOptionsUsed": row["blue_options_used"],
        "completedAt": row["completed_at"],
    }


@contextlib.contextmanager
def connect_db(db_path: pathlib.Path | str) -> Iterator[sqlite3.Connection]:
    """Open SQLite connection with deterministic close on exit."""
    path = pathlib.Path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=5.0, isolation_level=None)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA synchronous=NORMAL")
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute("PRAGMA busy_timeout=5000")
        yield conn
    finally:
        conn.close()


def init_db(db_path: pathlib.Path | str) -> None:
    """Initialize SQLite schema and WAL mode idempotently under DB_LOCK."""
    with DB_LOCK:
        with connect_db(db_path) as conn:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("BEGIN")
            try:
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS leaderboard_runs (
                        id TEXT PRIMARY KEY,
                        player_label TEXT NOT NULL DEFAULT 'CIO',
                        seed INTEGER NOT NULL,
                        seed_source TEXT NOT NULL DEFAULT 'random'
                            CHECK (seed_source IN ('random', 'custom')),
                        outcome TEXT NOT NULL
                            CHECK (outcome IN ('victory', 'defeat')),
                        defeat_reason TEXT,
                        months_survived INTEGER NOT NULL
                            CHECK (months_survived BETWEEN 1 AND 12),
                        ending_cash INTEGER NOT NULL,
                        annualized_profit INTEGER NOT NULL,
                        health_multiplier REAL NOT NULL,
                        final_valuation INTEGER NOT NULL,
                        archetype_id TEXT NOT NULL,
                        archetype_title TEXT NOT NULL,
                        incidents_resolved INTEGER NOT NULL DEFAULT 0,
                        blue_options_used INTEGER NOT NULL DEFAULT 0,
                        completed_at TEXT NOT NULL,
                        created_at TEXT NOT NULL
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_leaderboard_rank
                    ON leaderboard_runs (
                        seed_source,
                        outcome DESC,
                        final_valuation DESC,
                        months_survived DESC,
                        ending_cash DESC,
                        completed_at DESC
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS rate_limits (
                        bucket_key TEXT PRIMARY KEY,
                        window_start INTEGER NOT NULL,
                        count INTEGER NOT NULL
                    )
                    """
                )
                conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise


def check_and_record_rate_limit(
    db_path: pathlib.Path | str,
    bucket_key: str,
    max_requests: int,
    window_sec: int = 60,
    now_ts: float | None = None,
) -> tuple[bool, int]:
    """Persistent sliding-window rate limiter in SQLite.

    Returns (allowed, retry_after_sec).
    """
    if max_requests <= 0:
        return True, 0
    now_int = int(now_ts if now_ts is not None else time.time())
    key = bucket_key[:128]
    with DB_LOCK:
        with connect_db(db_path) as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = conn.execute(
                    "SELECT window_start, count FROM rate_limits WHERE bucket_key = ?",
                    (key,),
                ).fetchone()
                if row is None or (now_int - int(row["window_start"])) >= window_sec:
                    conn.execute(
                        """
                        INSERT INTO rate_limits (bucket_key, window_start, count)
                        VALUES (?, ?, 1)
                        ON CONFLICT(bucket_key) DO UPDATE SET
                            window_start = excluded.window_start,
                            count = 1
                        """,
                        (key, now_int),
                    )
                    # Prune stale rate-limit rows older than 10 windows occasionally
                    conn.execute(
                        "DELETE FROM rate_limits WHERE window_start < ?",
                        (now_int - window_sec * 10,),
                    )
                    conn.execute("COMMIT")
                    return True, 0

                cur_count = int(row["count"])
                if cur_count >= max_requests:
                    retry_after = max(1, window_sec - (now_int - int(row["window_start"])))
                    conn.execute("COMMIT")
                    return False, retry_after

                conn.execute(
                    "UPDATE rate_limits SET count = count + 1 WHERE bucket_key = ?",
                    (key,),
                )
                conn.execute("COMMIT")
                return True, 0
            except Exception:
                conn.execute("ROLLBACK")
                raise


def _query_top_entries(
    conn: sqlite3.Connection,
    limit: int = DEFAULT_LIST_LIMIT,
    include_custom: bool = False,
) -> tuple[list[dict[str, Any]], int]:
    cap = max(1, min(MAX_LIST_LIMIT, int(limit)))
    if include_custom:
        total_row = conn.execute("SELECT COUNT(*) AS c FROM leaderboard_runs").fetchone()
        rows = conn.execute(
            """
            SELECT * FROM leaderboard_runs
            ORDER BY
                CASE WHEN outcome = 'victory' THEN 1 ELSE 0 END DESC,
                final_valuation DESC,
                months_survived DESC,
                ending_cash DESC,
                completed_at DESC
            LIMIT ?
            """,
            (cap,),
        ).fetchall()
    else:
        total_row = conn.execute(
            "SELECT COUNT(*) AS c FROM leaderboard_runs WHERE seed_source = 'random'"
        ).fetchone()
        rows = conn.execute(
            """
            SELECT * FROM leaderboard_runs
            WHERE seed_source = 'random'
            ORDER BY
                CASE WHEN outcome = 'victory' THEN 1 ELSE 0 END DESC,
                final_valuation DESC,
                months_survived DESC,
                ending_cash DESC,
                completed_at DESC
            LIMIT ?
            """,
            (cap,),
        ).fetchall()
    return [_row_to_entry(r) for r in rows], int(total_row["c"] if total_row else 0)


def list_top_runs(
    db_path: pathlib.Path | str,
    limit: int = DEFAULT_LIST_LIMIT,
    include_custom: bool = False,
) -> dict[str, Any]:
    with connect_db(db_path) as conn:
        entries, total = _query_top_entries(conn, limit=limit, include_custom=include_custom)
    return {
        "entries": entries,
        "totalRuns": total,
        "mode": "conference",
    }


def submit_run(
    db_path: pathlib.Path | str,
    raw_payload: Any,
    list_limit: int = DEFAULT_LIST_LIMIT,
) -> tuple[dict[str, Any] | None, str | None]:
    """Validate and persist a completed run into SQLite WAL under DB_LOCK.

    Custom-seed runs are accepted and echoed cleanly with `savedToShared: False`
    so the conference board stays fair (random seeds only).
    """
    entry, err = validate_run_payload(raw_payload)
    if err or entry is None:
        return None, err or "Invalid payload"

    with DB_LOCK:
        with connect_db(db_path) as conn:
            if entry["seedSource"] == "custom":
                entries, total = _query_top_entries(conn, limit=list_limit, include_custom=False)
                return {
                    "entry": entry,
                    "entries": entries,
                    "rank": None,
                    "totalRuns": total,
                    "isPersonalBest": False,
                    "savedToShared": False,
                    "mode": "conference",
                }, None

            conn.execute("BEGIN IMMEDIATE")
            try:
                prev_best_row = conn.execute(
                    """
                    SELECT MAX(final_valuation) AS best_val
                    FROM leaderboard_runs
                    WHERE seed_source = 'random' AND outcome = 'victory'
                    """
                ).fetchone()
                prev_best = prev_best_row["best_val"] if prev_best_row else None

                # Ensure unique ID without silently overwriting another player's run
                existing = conn.execute(
                    "SELECT 1 FROM leaderboard_runs WHERE id = ?",
                    (entry["id"],),
                ).fetchone()
                if existing is not None:
                    suffix = f"_{secrets.token_hex(4)}"
                    entry["id"] = f"{entry['id'][: 64 - len(suffix)]}{suffix}"

                now_iso = entry["completedAt"]
                conn.execute(
                    """
                    INSERT INTO leaderboard_runs (
                        id, player_label, seed, seed_source, outcome, defeat_reason,
                        months_survived, ending_cash, annualized_profit, health_multiplier,
                        final_valuation, archetype_id, archetype_title,
                        incidents_resolved, blue_options_used, completed_at, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        entry["id"],
                        entry["playerLabel"],
                        entry["seed"],
                        entry["seedSource"],
                        entry["outcome"],
                        entry["defeatReason"],
                        entry["monthsSurvived"],
                        entry["endingCash"],
                        entry["annualizedRunRateProfit"],
                        entry["healthMultiplier"],
                        entry["finalValuation"],
                        entry["archetype"]["id"],
                        entry["archetype"]["title"],
                        entry["incidentsResolved"],
                        entry["blueOptionsUsed"],
                        now_iso,
                        now_iso,
                    ),
                )

                # Compute exact 1-based rank among random-seed shared runs
                is_win = 1 if entry["outcome"] == "victory" else 0
                ahead_row = conn.execute(
                    """
                    SELECT COUNT(*) AS ahead
                    FROM leaderboard_runs
                    WHERE seed_source = 'random'
                      AND id != ?
                      AND (
                        (CASE WHEN outcome = 'victory' THEN 1 ELSE 0 END) > ?
                        OR (
                          (CASE WHEN outcome = 'victory' THEN 1 ELSE 0 END) = ?
                          AND (
                            final_valuation > ?
                            OR (final_valuation = ? AND months_survived > ?)
                            OR (final_valuation = ? AND months_survived = ? AND ending_cash > ?)
                            OR (final_valuation = ? AND months_survived = ? AND ending_cash = ? AND completed_at > ?)
                          )
                        )
                      )
                    """,
                    (
                        entry["id"],
                        is_win,
                        is_win,
                        entry["finalValuation"],
                        entry["finalValuation"],
                        entry["monthsSurvived"],
                        entry["finalValuation"],
                        entry["monthsSurvived"],
                        entry["endingCash"],
                        entry["finalValuation"],
                        entry["monthsSurvived"],
                        entry["endingCash"],
                        now_iso,
                    ),
                ).fetchone()
                rank = int(ahead_row["ahead"] if ahead_row else 0) + 1
                entries, total = _query_top_entries(conn, limit=list_limit, include_custom=False)
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise

            is_record = (
                entry["outcome"] == "victory"
                and (prev_best is None or entry["finalValuation"] > int(prev_best))
            )
            return {
                "entry": entry,
                "entries": entries,
                "rank": rank,
                "totalRuns": total,
                "isPersonalBest": is_record,
                "savedToShared": True,
                "mode": "conference",
            }, None


def clear_runs(db_path: pathlib.Path | str) -> int:
    """Admin-only reset of conference leaderboard runs. Returns deleted count."""
    with DB_LOCK:
        with connect_db(db_path) as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                cur = conn.execute("DELETE FROM leaderboard_runs")
                deleted = cur.rowcount if cur.rowcount is not None else 0
                conn.execute("COMMIT")
                return deleted
            except Exception:
                conn.execute("ROLLBACK")
                raise
