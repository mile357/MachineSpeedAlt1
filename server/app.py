"""Machine Speed — Zero-Dependency Conference HTTP Server (Python 3 stdlib + SQLite WAL).

Serves ONLY `public/` static assets with hardened HTTP security headers and exposes:
  - GET    /api/health       -> lightweight liveness JSON
  - GET    /api/leaderboard  -> shared conference leaderboard (random-seed runs, victory-first)
  - POST   /api/leaderboard  -> validated, rate-limited, same-origin run submission
  - DELETE /api/leaderboard  -> admin-only clear (requires LEADERBOARD_ADMIN_TOKEN env var)
"""

from __future__ import annotations

import hmac
import http.server
import ipaddress
import json
import mimetypes
import os
import pathlib
import signal
import sqlite3
import sys
import threading
import urllib.parse
from typing import Any

from server.db import (
    DEFAULT_LIST_LIMIT,
    MAX_LIST_LIMIT,
    check_and_record_rate_limit,
    clear_runs,
    init_db,
    list_top_runs,
    submit_run,
    validate_run_payload,
)

ROOT = pathlib.Path(__file__).resolve().parent.parent
PUBLIC_DIR = (ROOT / "public").resolve()

MAX_JSON_BODY_BYTES = 4096
STATIC_STREAM_CHUNK_BYTES = 64 * 1024
DEFAULT_RATE_LIMIT_PER_MIN = 120
ADMIN_DELETE_MAX_FAILURES = 5
ADMIN_DELETE_WINDOW_SEC = 300

# Hardened HTTP CSP (matches index.html meta CSP + adds HTTP-only frame-ancestors 'none')
HTTP_CSP = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self'; "
    "img-src 'self' data:; "
    "connect-src 'self'; "
    "object-src 'none'; "
    "base-uri 'none'; "
    "form-action 'none'; "
    "frame-ancestors 'none';"
)

MIME_OVERRIDES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".m4a": "audio/mp4",
    ".txt": "text/plain; charset=utf-8",
}


def _env_truthy(name: str, default: bool = False) -> bool:
    val = os.environ.get(name)
    if val is None:
        return default
    return val.strip().lower() in {"1", "true", "yes", "on"}


def _normalize_origin(scheme: str, host: str) -> str:
    scheme_l = scheme.strip().lower()
    host_l = host.strip().lower()
    if scheme_l == "http" and host_l.endswith(":80"):
        host_l = host_l[:-3]
    elif scheme_l == "https" and host_l.endswith(":443"):
        host_l = host_l[:-4]
    return f"{scheme_l}://{host_l}"


def _parse_origin_header(raw_origin: str) -> str | None:
    if not raw_origin:
        return None
    stripped = raw_origin.strip()
    if stripped.lower() == "null":
        return None
    parsed = urllib.parse.urlsplit(stripped)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return None
    if parsed.path not in {"", "/"} or parsed.query or parsed.fragment:
        return None
    return _normalize_origin(parsed.scheme, parsed.netloc)


class ServerConfig:
    def __init__(
        self,
        *,
        public_dir: pathlib.Path = PUBLIC_DIR,
        db_path: pathlib.Path | None = None,
        trust_proxy: bool | None = None,
        public_origin: str | None = None,
        enable_hsts: bool | None = None,
        rate_limit_per_min: int | None = None,
        admin_token: str | None = None,
    ) -> None:
        self.public_dir = pathlib.Path(public_dir).resolve()
        if db_path is not None:
            self.db_path = pathlib.Path(db_path)
        else:
            env_db = os.environ.get("DB_PATH")
            if env_db:
                self.db_path = pathlib.Path(env_db)
            else:
                data_dir = pathlib.Path(os.environ.get("DATA_DIR", str(ROOT / "data")))
                self.db_path = data_dir / "leaderboard.sqlite3"
        self.trust_proxy = (
            _env_truthy("TRUST_PROXY", False) if trust_proxy is None else bool(trust_proxy)
        )
        raw_pub = (
            os.environ.get("PUBLIC_ORIGIN", "") if public_origin is None else (public_origin or "")
        )
        self.public_origin = _parse_origin_header(raw_pub) if raw_pub.strip() else None
        self.enable_hsts = (
            _env_truthy("ENABLE_HSTS", False) if enable_hsts is None else bool(enable_hsts)
        )
        if rate_limit_per_min is not None:
            self.rate_limit_per_min = max(0, int(rate_limit_per_min))
        else:
            try:
                self.rate_limit_per_min = max(
                    0,
                    int(os.environ.get("LEADERBOARD_RATE_LIMIT_PER_MIN", str(DEFAULT_RATE_LIMIT_PER_MIN))),
                )
            except ValueError:
                self.rate_limit_per_min = DEFAULT_RATE_LIMIT_PER_MIN
        self.admin_token = (
            os.environ.get("LEADERBOARD_ADMIN_TOKEN", "")
            if admin_token is None
            else (admin_token or "")
        ).strip()


def _normalize_etag(tag: str) -> str:
    t = tag.strip()
    if t.startswith("W/") or t.startswith("w/"):
        t = t[2:].strip()
    return t


def _etag_matches(if_none_match: str, current_etag: str) -> bool:
    if not if_none_match:
        return False
    target = _normalize_etag(current_etag)
    for raw_part in if_none_match.split(","):
        candidate = raw_part.strip()
        if not candidate:
            continue
        if candidate == "*" or _normalize_etag(candidate) == target:
            return True
    return False


class MachineSpeedHTTPServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 128

    def __init__(self, server_address: tuple[str, int], config: ServerConfig) -> None:
        self.config = config
        init_db(config.db_path)
        super().__init__(server_address, MachineSpeedRequestHandler)


class MachineSpeedRequestHandler(http.server.BaseHTTPRequestHandler):
    server_version = "MachineSpeed/1.0"
    sys_version = ""

    def setup(self) -> None:
        if hasattr(self.request, "settimeout"):
            self.request.settimeout(15)
        super().setup()

    def _safe_write(self, data: bytes) -> bool:
        try:
            self.wfile.write(data)
            return True
        except (BrokenPipeError, ConnectionResetError, TimeoutError, OSError):
            return False

    @property
    def cfg(self) -> ServerConfig:
        return self.server.config  # type: ignore[attr-defined]

    def log_message(self, format: str, *args: Any) -> None:
        if _env_truthy("QUIET_LOGS", False):
            return
        sys.stderr.write(f"[server] {self.client_address[0]} {format % args}\n")

    def _all_headers(self, name: str) -> list[str]:
        hdrs = getattr(self, "headers", None)
        if hdrs is None:
            return []
        if hasattr(hdrs, "get_all"):
            raw_vals = hdrs.get_all(name) or []
        else:
            val = hdrs.get(name)
            raw_vals = [val] if val is not None else []
        return [str(v).strip() for v in raw_vals if v is not None and str(v).strip()]

    def _header_tokens(self, name: str) -> list[str]:
        tokens: list[str] = []
        for line in self._all_headers(name):
            tokens.extend(p.strip() for p in line.split(",") if p.strip())
        return tokens

    def _safe_header(self, name: str) -> str:
        hdrs = getattr(self, "headers", None)
        if hdrs is None:
            return ""
        val = hdrs.get(name)
        return str(val).strip() if val is not None else ""

    def _is_trusted_proxy_peer(self) -> bool:
        if not self.cfg.trust_proxy:
            return False
        peer_ip = self.client_address[0] if self.client_address else ""
        if not peer_ip:
            return False
        try:
            addr = ipaddress.ip_address(peer_ip)
            if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
                addr = addr.ipv4_mapped
            return bool(addr.is_loopback or addr.is_private)
        except ValueError:
            return False

    def _request_scheme(self) -> str:
        if self._is_trusted_proxy_peer():
            tokens = self._header_tokens("X-Forwarded-Proto")
            if tokens:
                xfp = tokens[-1].lower()
                if xfp in {"http", "https"}:
                    return xfp
        return "http"

    def _expected_origins(self) -> set[str]:
        if self.cfg.public_origin:
            return {self.cfg.public_origin}
        origins: set[str] = set()
        host = self._safe_header("Host")
        scheme = self._request_scheme()
        if host:
            origins.add(_normalize_origin(scheme, host))
        if self._is_trusted_proxy_peer():
            xfh_tokens = self._header_tokens("X-Forwarded-Host")
            if xfh_tokens:
                origins.add(_normalize_origin(scheme, xfh_tokens[-1]))
        return origins

    def _client_ip(self) -> str:
        if self._is_trusted_proxy_peer():
            parts = self._header_tokens("X-Forwarded-For")
            if parts:
                return parts[-1]
        return self.client_address[0] if self.client_address else "unknown"

    def _write_security_headers(self, cache_control: str) -> None:
        self.send_header("Content-Security-Policy", HTTP_CSP)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header(
            "Permissions-Policy",
            "camera=(), microphone=(), geolocation=(), screen-wake-lock=(self)",
        )
        self.send_header("Cache-Control", cache_control)
        if self.cfg.enable_hsts or self._request_scheme() == "https":
            self.send_header("Strict-Transport-Security", "max-age=31536000; includeSubDomains")

    def send_error(self, code: int, message: str | None = None, explain: str | None = None) -> None:
        self._send_text_error(code, message or "Error")

    def _send_json(
        self,
        status: int,
        payload: dict[str, Any],
        extra_headers: dict[str, str] | None = None,
    ) -> None:
        body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self._write_security_headers("no-store")
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        if getattr(self, "command", "GET") != "HEAD":
            self._safe_write(body)

    def _send_text_error(self, status: int, message: str) -> None:
        body = f"{status} {message}\n".encode("utf-8")
        self.send_response(status)
        self._write_security_headers("no-store")
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if getattr(self, "command", "GET") != "HEAD":
            self._safe_write(body)

    def _check_origin_for_mutation(self) -> bool:
        hdrs = getattr(self, "headers", None)
        if hdrs is None:
            return True
        if hasattr(hdrs, "get_all"):
            origins = hdrs.get_all("Origin") or []
        else:
            val = hdrs.get("Origin")
            origins = [val] if val is not None else []
        if len(origins) > 1:
            return False
        if not origins:
            return True
        raw_origin = str(origins[0]).strip()
        if not raw_origin:
            return True
        parsed = _parse_origin_header(raw_origin)
        if parsed is None:
            return False
        return parsed in self._expected_origins()

    def _route_path(self) -> tuple[str, dict[str, list[str]]]:
        parsed = urllib.parse.urlsplit(self.path)
        raw_path = parsed.path or "/"
        norm = raw_path.rstrip("/") if raw_path.startswith("/api/") else raw_path
        query = urllib.parse.parse_qs(parsed.query, keep_blank_values=False)
        return norm, query

    def do_HEAD(self) -> None:
        self.do_GET()

    def do_GET(self) -> None:
        path, query = self._route_path()
        if path == "/api/health":
            self._send_json(200, {"ok": True, "mode": "conference"})
            return

        if path == "/api/leaderboard":
            raw_limit = query.get("limit", [str(DEFAULT_LIST_LIMIT)])[0]
            try:
                limit = max(1, min(MAX_LIST_LIMIT, int(raw_limit)))
            except ValueError:
                limit = DEFAULT_LIST_LIMIT
            try:
                data = list_top_runs(self.cfg.db_path, limit=limit)
            except sqlite3.Error:
                self._send_json(503, {"error": "Leaderboard database unavailable"})
                return
            self._send_json(200, data)
            return

        if path.startswith("/api/"):
            self._send_json(404, {"error": "Not found"})
            return

        self._serve_static(path)

    def do_POST(self) -> None:
        path, _ = self._route_path()
        if path != "/api/leaderboard":
            self._send_json(404, {"error": "Not found"})
            return

        if not self._check_origin_for_mutation():
            self._send_json(403, {"error": "Cross-origin or null Origin rejected"})
            return

        ctype = self._safe_header("Content-Type").split(";")[0].strip().lower()
        if ctype != "application/json":
            self._send_json(415, {"error": "Content-Type must be application/json"})
            return

        raw_len = self._safe_header("Content-Length")
        try:
            content_len = int(raw_len)
        except ValueError:
            self._send_json(400, {"error": "Missing or invalid Content-Length"})
            return
        if content_len <= 0:
            self._send_json(400, {"error": "Request body must not be empty"})
            return
        if content_len > MAX_JSON_BODY_BYTES:
            self._send_json(413, {"error": "Payload too large"})
            return

        try:
            body_bytes = self.rfile.read(content_len)
        except (BrokenPipeError, ConnectionResetError):
            return
        except (TimeoutError, OSError):
            try:
                self._send_json(408, {"error": "Request body read timed out"})
            except (BrokenPipeError, ConnectionResetError, TimeoutError, OSError):
                pass
            return
        try:
            payload = json.loads(body_bytes.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self._send_json(400, {"error": "Malformed JSON body"})
            return

        entry, err = validate_run_payload(payload)
        if err or entry is None:
            self._send_json(400, {"error": err or "Invalid run summary"})
            return

        if entry["seedSource"] == "custom":
            try:
                board = list_top_runs(self.cfg.db_path, limit=DEFAULT_LIST_LIMIT, include_custom=False)
            except sqlite3.Error:
                self._send_json(503, {"error": "Leaderboard database unavailable"})
                return
            self._send_json(
                201,
                {
                    "entry": entry,
                    "entries": board["entries"],
                    "rank": None,
                    "totalRuns": board["totalRuns"],
                    "isPersonalBest": False,
                    "savedToShared": False,
                    "mode": "conference",
                },
            )
            return

        try:
            allowed, retry_after = check_and_record_rate_limit(
                self.cfg.db_path,
                f"submit:{self._client_ip()}",
                max_requests=self.cfg.rate_limit_per_min,
                window_sec=60,
            )
        except sqlite3.Error:
            self._send_json(503, {"error": "Leaderboard database unavailable"})
            return
        if not allowed:
            self._send_json(
                429,
                {"error": "Too many submissions; please retry shortly", "retryAfter": retry_after},
                extra_headers={"Retry-After": str(retry_after)},
            )
            return

        try:
            result, err = submit_run(self.cfg.db_path, payload)
        except sqlite3.Error:
            self._send_json(503, {"error": "Leaderboard database unavailable"})
            return
        if err or result is None:
            self._send_json(400, {"error": err or "Invalid run summary"})
            return

        self._send_json(201, result)

    def do_DELETE(self) -> None:
        path, _ = self._route_path()
        if path != "/api/leaderboard":
            self._send_json(404, {"error": "Not found"})
            return

        if not self._check_origin_for_mutation():
            self._send_json(403, {"error": "Cross-origin or null Origin rejected"})
            return

        expected = self.cfg.admin_token
        if not expected:
            self._send_json(403, {"error": "Admin authorization required"})
            return

        auth = self._safe_header("Authorization")
        provided = auth[7:].strip() if auth.startswith("Bearer ") else ""
        if not provided or not hmac.compare_digest(provided, expected):
            try:
                allowed, retry_after = check_and_record_rate_limit(
                    self.cfg.db_path,
                    f"admin_del:{self._client_ip()}",
                    max_requests=ADMIN_DELETE_MAX_FAILURES,
                    window_sec=ADMIN_DELETE_WINDOW_SEC,
                )
            except sqlite3.Error:
                self._send_json(503, {"error": "Leaderboard database unavailable"})
                return
            if not allowed:
                self._send_json(
                    429,
                    {"error": "Too many failed admin attempts; please retry later", "retryAfter": retry_after},
                    extra_headers={"Retry-After": str(retry_after)},
                )
                return
            self._send_json(403, {"error": "Admin authorization required"})
            return

        try:
            deleted = clear_runs(self.cfg.db_path)
        except sqlite3.Error:
            self._send_json(503, {"error": "Leaderboard database unavailable"})
            return
        self._send_json(200, {"ok": True, "deleted": deleted})

    def _serve_static(self, url_path: str) -> None:
        decoded = urllib.parse.unquote(url_path)
        if "\x00" in decoded:
            self._send_text_error(400, "Bad Request")
            return

        rel = decoded.lstrip("/")
        if rel == "":
            rel = "index.html"

        parts = pathlib.PurePosixPath(rel).parts
        if any(p in {"..", "."} or p.startswith(".") for p in parts):
            self._send_text_error(403, "Forbidden")
            return

        candidate = (self.cfg.public_dir / rel).resolve()
        public_root = self.cfg.public_dir
        try:
            resolved_rel = candidate.relative_to(public_root)
        except ValueError:
            self._send_text_error(403, "Forbidden")
            return
        if any(p.startswith(".") for p in resolved_rel.parts):
            self._send_text_error(403, "Forbidden")
            return

        if candidate.is_dir():
            self._send_text_error(403, "Forbidden")
            return

        if not candidate.is_file():
            self._send_text_error(404, "Not Found")
            return

        ext = candidate.suffix.lower()
        content_type = (
            MIME_OVERRIDES.get(ext)
            or mimetypes.guess_type(str(candidate))[0]
            or "application/octet-stream"
        )
        cache_control = "public, max-age=86400" if ext in {".png", ".svg", ".ico", ".m4a"} else "no-cache"

        try:
            stat = candidate.stat()
        except OSError:
            self._send_text_error(500, "Internal Server Error")
            return

        etag = f'W/"{stat.st_size}-{stat.st_mtime_ns}"'
        if _etag_matches(self._safe_header("If-None-Match"), etag):
            self.send_response(304)
            self._write_security_headers(cache_control)
            self.send_header("ETag", etag)
            self.end_headers()
            return

        if getattr(self, "command", "GET") == "HEAD":
            self.send_response(200)
            self._write_security_headers(cache_control)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(stat.st_size))
            self.send_header("ETag", etag)
            self.end_headers()
            return

        try:
            fh = candidate.open("rb")
        except OSError:
            self._send_text_error(500, "Internal Server Error")
            return

        with fh:
            self.send_response(200)
            self._write_security_headers(cache_control)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(stat.st_size))
            self.send_header("ETag", etag)
            self.end_headers()
            while True:
                chunk = fh.read(STATIC_STREAM_CHUNK_BYTES)
                if not chunk:
                    break
                if not self._safe_write(chunk):
                    break


def create_server(
    host: str = "127.0.0.1",
    port: int = 8000,
    config: ServerConfig | None = None,
) -> MachineSpeedHTTPServer:
    cfg = config or ServerConfig()
    return MachineSpeedHTTPServer((host, port), cfg)


def main() -> int:
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8000"))
    cfg = ServerConfig()
    httpd = create_server(host=host, port=port, config=cfg)

    def _shutdown_handler(signum: int, _frame: Any) -> None:
        sys.stderr.write(f"[server] Received signal {signum}; shutting down cleanly...\n")
        threading.Thread(target=httpd.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, _shutdown_handler)
    signal.signal(signal.SIGINT, _shutdown_handler)

    sys.stderr.write(
        f"[server] Machine Speed serving {cfg.public_dir} on http://{host}:{port} "
        f"(SQLite WAL: {cfg.db_path})\n"
    )
    try:
        httpd.serve_forever(poll_interval=0.5)
    finally:
        httpd.server_close()
    return 0
