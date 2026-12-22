#!/usr/bin/env python3
"""Pre-deploy HTTP security header, MIME, traversal & leaderboard smoke check.

Usage:
  # Self-contained local check (boots ephemeral server.py with temporary SQLite DB)
  python3 scripts/smoke_check.py

  # Live hosted check (read-only by default; pass --allow-write to test POST)
  python3 scripts/smoke_check.py --url https://machinespeed.example.com
"""

from __future__ import annotations

import argparse
import json
import pathlib
import sys
import tempfile
import threading
import urllib.error
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from server import ServerConfig, create_server


def fetch(
    url: str,
    *,
    method: str = "GET",
    body: bytes | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, dict[str, str], bytes]:
    req = urllib.request.Request(url, data=body, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status, {k.lower(): v for k, v in resp.headers.items()}, resp.read()
    except urllib.error.HTTPError as err:
        return err.code, {k.lower(): v for k, v in err.headers.items()}, err.read()


def assert_check(cond: bool, msg: str) -> None:
    if not cond:
        raise AssertionError(msg)
    print(f"  [PASS] {msg}")


def run_smoke(base_url: str, *, allow_write: bool = False) -> None:
    base = base_url.rstrip("/")
    parsed = urllib.parse.urlsplit(base)
    origin = f"{parsed.scheme}://{parsed.netloc}"

    # 1. Index HTML & hardened HTTP security headers
    st, hdrs, body = fetch(f"{base}/")
    assert_check(st == 200, f"GET / -> 200 (got {st})")
    assert_check("text/html" in hdrs.get("content-type", ""), "GET / Content-Type is text/html")
    csp = hdrs.get("content-security-policy", "")
    assert_check("frame-ancestors 'none'" in csp and "default-src 'self'" in csp, "HTTP CSP includes default-src 'self' and frame-ancestors 'none'")
    assert_check(hdrs.get("x-content-type-options", "").lower() == "nosniff", "X-Content-Type-Options: nosniff")
    assert_check(hdrs.get("referrer-policy", "").lower() == "no-referrer", "Referrer-Policy: no-referrer")
    assert_check(hdrs.get("cross-origin-opener-policy", "").lower() == "same-origin", "Cross-Origin-Opener-Policy: same-origin")
    assert_check("screen-wake-lock=(self)" in hdrs.get("permissions-policy", ""), "Permissions-Policy locks down sensors & allows screen-wake-lock=(self)")
    assert_check(b"Machine Speed" in body, "GET / serves Machine Speed shell")

    # 2. JS ES module MIME type & building PNG asset
    st_js, hdrs_js, _ = fetch(f"{base}/src/main.js")
    assert_check(st_js == 200 and "javascript" in hdrs_js.get("content-type", ""), "GET /src/main.js serves JavaScript MIME")
    st_png, hdrs_png, png_bytes = fetch(f"{base}/assets/building_daylight.png")
    assert_check(st_png == 200 and hdrs_png.get("content-type") == "image/png" and png_bytes.startswith(b"\x89PNG"), "GET /assets/building_daylight.png serves valid PNG")

    # 3. Directory listing & traversal blocked
    st_dir, _, _ = fetch(f"{base}/src/")
    assert_check(st_dir in {403, 404}, f"Directory listing /src/ blocked ({st_dir})")
    st_trav, _, _ = fetch(f"{base}/%2e%2e/server.py")
    assert_check(st_trav in {400, 403, 404}, f"Traversal /%2e%2e/server.py blocked ({st_trav})")

    # 4. API health & leaderboard GET
    st_h, hdrs_h, body_h = fetch(f"{base}/api/health")
    assert_check(st_h == 200 and json.loads(body_h).get("ok") is True, "GET /api/health returns ok:true")
    assert_check("no-store" in hdrs_h.get("cache-control", ""), "GET /api/health Cache-Control: no-store")

    st_lb, hdrs_lb, body_lb = fetch(f"{base}/api/leaderboard?limit=10")
    assert_check(st_lb == 200 and isinstance(json.loads(body_lb).get("entries"), list), "GET /api/leaderboard returns entries list")
    assert_check("no-store" in hdrs_lb.get("cache-control", ""), "GET /api/leaderboard Cache-Control: no-store")

    if allow_write:
        sample = json.dumps({
            "id": "smoke_check_run",
            "playerLabel": "SmokeCIO",
            "seed": 20260401,
            "seedSource": "random",
            "outcome": "victory",
            "monthsSurvived": 12,
            "endingCash": 350000,
            "annualizedRunRateProfit": 1200000,
            "healthMultiplier": 1.2,
            "finalValuation": 1790000,
            "archetype": {"id": "balanced_architect", "title": "Balanced Architect"},
            "incidentsResolved": 10,
            "blueOptionsUsed": 2,
        }).encode("utf-8")

        st_null, _, _ = fetch(f"{base}/api/leaderboard", method="POST", body=sample, headers={"Content-Type": "application/json", "Origin": "null"})
        assert_check(st_null == 403, f"POST with Origin: null rejected ({st_null})")

        st_ct, _, _ = fetch(f"{base}/api/leaderboard", method="POST", body=sample, headers={"Content-Type": "text/plain", "Origin": origin})
        assert_check(st_ct == 415, f"POST with text/plain rejected ({st_ct})")

        st_post, _, body_post = fetch(f"{base}/api/leaderboard", method="POST", body=sample, headers={"Content-Type": "application/json", "Origin": origin})
        assert_check(st_post == 201 and json.loads(body_post).get("savedToShared") is True, f"POST /api/leaderboard persists run ({st_post})")


def main() -> int:
    parser = argparse.ArgumentParser(description="Pre-deploy smoke check for Machine Speed server")
    parser.add_argument("--url", default="", help="Live server URL (omit to boot an ephemeral local server)")
    parser.add_argument("--allow-write", action="store_true", help="Also run POST /api/leaderboard write checks against --url")
    args = parser.parse_args()

    if args.url:
        print(f"=== Smoke Check against live URL: {args.url} ===")
        run_smoke(args.url, allow_write=args.allow_write)
        print("ALL SMOKE CHECKS PASSED.")
        return 0

    print("=== Smoke Check against ephemeral local server.py ===")
    with tempfile.TemporaryDirectory() as tmpdir:
        cfg = ServerConfig(db_path=pathlib.Path(tmpdir) / "smoke.sqlite3")
        httpd = create_server(host="127.0.0.1", port=0, config=cfg)
        port = httpd.server_address[1]
        t = threading.Thread(target=httpd.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
        t.start()
        try:
            run_smoke(f"http://127.0.0.1:{port}", allow_write=True)
        finally:
            httpd.shutdown()
            httpd.server_close()
            t.join(timeout=2)
    print("ALL SMOKE CHECKS PASSED.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
