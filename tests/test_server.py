"""End-to-end HTTP, SQLite WAL, security header, CSRF, and rate-limit tests for server.py."""

from __future__ import annotations

import http.client
import io
import json
import pathlib
import tempfile
import unittest

from server import ServerConfig
from server.app import MachineSpeedHTTPServer, MachineSpeedRequestHandler
from server.db import connect_db, init_db, sanitize_player_label, validate_run_payload


class _FakeSocket:
    """In-memory socket shim exercising full HTTP/1.1 wire framing without opening TCP ports."""

    def __init__(self, raw_request: bytes, *, raise_on_write: Exception | None = None) -> None:
        self._in = io.BytesIO(raw_request)
        self._out = io.BytesIO()
        self.timeout_set = None
        self._raise_on_write = raise_on_write

    def settimeout(self, timeout: float | None) -> None:
        self.timeout_set = timeout

    def makefile(self, mode: str, *_args, **_kwargs):
        if "r" in mode:
            return self._in
        if self._raise_on_write is not None:
            exc = self._raise_on_write

            class _FailingWriter(io.BytesIO):
                def write(self, b):
                    raise exc

            return _FailingWriter()
        return self._out

    def sendall(self, data: bytes) -> None:
        self._out.write(data)

    def close(self) -> None:
        pass

    def response_bytes(self) -> bytes:
        return self._out.getvalue()


class _FakeServer:
    def __init__(self, config: ServerConfig) -> None:
        self.config = config


class _ServerFixture:
    def __init__(self, **cfg_kwargs):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = pathlib.Path(self.tmpdir.name) / "leaderboard.sqlite3"
        self.cfg = ServerConfig(db_path=self.db_path, **cfg_kwargs)
        init_db(self.db_path)
        self.port = 8000
        self._server = _FakeServer(self.cfg)

    def request(
        self,
        method: str,
        path: str,
        body: bytes | str | None = None,
        headers: dict[str, str] | None = None,
    ) -> tuple[int, dict[str, str], bytes]:
        hdrs = {"Host": f"127.0.0.1:{self.port}", "Connection": "close"}
        if headers:
            hdrs.update(headers)
        payload = body.encode("utf-8") if isinstance(body, str) else (body or b"")
        if payload and not any(k.lower() == "content-length" for k in hdrs):
            hdrs["Content-Length"] = str(len(payload))
        req_lines = [f"{method} {path} HTTP/1.1"]
        for k, v in hdrs.items():
            req_lines.append(f"{k}: {v}")
        raw_req = ("\r\n".join(req_lines) + "\r\n\r\n").encode("utf-8") + payload

        sock = _FakeSocket(raw_req)
        MachineSpeedRequestHandler(sock, ("127.0.0.1", 54321), self._server)
        resp_sock = _FakeSocket(sock.response_bytes())
        resp = http.client.HTTPResponse(resp_sock)
        resp.begin()
        data = resp.read()
        resp_headers = {k.lower(): v for k, v in resp.getheaders()}
        return resp.status, resp_headers, data

    def close(self) -> None:
        self.tmpdir.cleanup()


def sample_run(**overrides):
    base = {
        "id": "run_20260401_5400_12",
        "playerLabel": "AlpineCIO",
        "seed": 20260401,
        "seedSource": "random",
        "outcome": "victory",
        "monthsSurvived": 12,
        "endingCash": 420000,
        "annualizedRunRateProfit": 1400000,
        "healthMultiplier": 1.24,
        "finalValuation": 2156000,
        "archetype": {"id": "wartime_legend", "title": "Wartime Legend"},
        "incidentsResolved": 11,
        "blueOptionsUsed": 3,
    }
    base.update(overrides)
    return base


class TestServerValidationAndSqlite(unittest.TestCase):
    def test_handle_sanitization_strips_html_emails_and_overflow(self) -> None:
        self.assertEqual(sanitize_player_label("  Ski_CISO-1  "), "Ski_CISO-1")
        self.assertEqual(sanitize_player_label("alice@example.com"), "alice")
        self.assertEqual(sanitize_player_label("<script>alert(1)</script>"), "scriptalert1script")
        self.assertEqual(sanitize_player_label("   "), "CIO")
        self.assertEqual(sanitize_player_label(None), "CIO")
        self.assertLessEqual(len(sanitize_player_label("A" * 50)), 20)

    def test_validate_run_payload_rejects_empty_and_clamps_extremes(self) -> None:
        entry, err = validate_run_payload({})
        self.assertIsNone(entry)
        self.assertIsNotNone(err)

        entry, err = validate_run_payload({"seed": 1, "finalValuation": float("nan")})
        self.assertIsNone(entry)
        self.assertIsNotNone(err)

        entry, err = validate_run_payload(
            sample_run(
                finalValuation=999_999_999,
                monthsSurvived=99,
                healthMultiplier=9.5,
                playerLabel="ceo@company.com",
            )
        )
        self.assertIsNone(err)
        assert entry is not None
        self.assertEqual(entry["finalValuation"], 50_000_000)
        self.assertEqual(entry["monthsSurvived"], 12)
        self.assertEqual(entry["healthMultiplier"], 1.8)
        self.assertEqual(entry["playerLabel"], "ceo")


class TestServerHttpAndSecurity(unittest.TestCase):
    def setUp(self) -> None:
        self.fx = _ServerFixture(rate_limit_per_min=30, admin_token="secret-conference-token")

    def tearDown(self) -> None:
        self.fx.close()

    def test_sqlite_wal_mode_and_schema_pragmas(self) -> None:
        with connect_db(self.fx.db_path) as conn:
            mode = conn.execute("PRAGMA journal_mode").fetchone()[0]
            fk = conn.execute("PRAGMA foreign_keys").fetchone()[0]
            uv = conn.execute("PRAGMA user_version").fetchone()[0]
        self.assertEqual(str(mode).lower(), "wal")
        self.assertEqual(fk, 1)
        self.assertEqual(uv, 1)

    def test_static_security_headers_mime_types_and_traversal_defense(self) -> None:
        status, hdrs, body = self.fx.request("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn("text/html", hdrs["content-type"])
        self.assertIn("frame-ancestors 'none'", hdrs["content-security-policy"])
        self.assertIn("default-src 'self'", hdrs["content-security-policy"])
        self.assertEqual(hdrs["x-content-type-options"], "nosniff")
        self.assertEqual(hdrs["x-frame-options"], "DENY")
        self.assertEqual(hdrs["referrer-policy"], "no-referrer")
        self.assertEqual(hdrs["cross-origin-opener-policy"], "same-origin")
        self.assertIn("screen-wake-lock=(self)", hdrs["permissions-policy"])
        self.assertEqual(hdrs["cache-control"], "no-cache")
        self.assertIn(b"Machine Speed", body)

        status, hdrs, _ = self.fx.request("GET", "/src/main.js")
        self.assertEqual(status, 200)
        self.assertEqual(hdrs["content-type"], "text/javascript; charset=utf-8")
        self.assertEqual(hdrs["cache-control"], "no-cache")

        status, hdrs, _ = self.fx.request("GET", "/assets/building_daylight.png")
        self.assertEqual(status, 200)
        self.assertEqual(hdrs["content-type"], "image/png")
        self.assertIn("max-age=", hdrs["cache-control"])

        # Path traversal, dotfiles, and directory listing must be blocked
        for blocked in ("/../server.py", "/%2e%2e/server.py", "/.gitignore", "/src/"):
            st, _, _ = self.fx.request("GET", blocked)
            self.assertEqual(st, 403, f"Expected 403 for {blocked}, got {st}")

    def test_audio_m4a_mime_type_caching_etag_304_and_nosniff(self) -> None:
        status, hdrs, body = self.fx.request("GET", "/assets/bgm-calm.m4a")
        self.assertEqual(status, 200)
        self.assertEqual(hdrs["content-type"], "audio/mp4")
        self.assertEqual(hdrs["x-content-type-options"], "nosniff")
        self.assertEqual(hdrs["cache-control"], "public, max-age=86400")
        etag = hdrs.get("etag", "")
        self.assertTrue(etag.startswith('W/"') and etag.endswith('"'), f"Expected weak ETag, got {etag!r}")
        self.assertGreater(len(body), 0)

        # Matching weak ETag returns 304 Not Modified with empty body + security headers
        st304, hdrs304, body304 = self.fx.request(
            "GET",
            "/assets/bgm-calm.m4a",
            headers={"If-None-Match": etag},
        )
        self.assertEqual(st304, 304)
        self.assertEqual(body304, b"")
        self.assertEqual(hdrs304["etag"], etag)
        self.assertEqual(hdrs304["cache-control"], "public, max-age=86400")
        self.assertEqual(hdrs304["x-content-type-options"], "nosniff")
        self.assertIn("default-src 'self'", hdrs304["content-security-policy"])

        # Comma-separated / strong-form ETag comparison also yields 304
        strong_tag = etag[2:]
        st304_list, _, body304_list = self.fx.request(
            "GET",
            "/assets/bgm-calm.m4a",
            headers={"If-None-Match": f'"other", {strong_tag}'},
        )
        self.assertEqual(st304_list, 304)
        self.assertEqual(body304_list, b"")

        # Non-matching ETag serves full 200
        st200, _, body200 = self.fx.request(
            "GET",
            "/assets/bgm-calm.m4a",
            headers={"If-None-Match": 'W/"0-0"'},
        )
        self.assertEqual(st200, 200)
        self.assertEqual(body200, body)

        # JS files also carry weak ETag + 304 while staying no-cache
        st_js, hdrs_js, _ = self.fx.request("GET", "/src/main.js")
        self.assertEqual(st_js, 200)
        self.assertEqual(hdrs_js["cache-control"], "no-cache")
        self.assertTrue(hdrs_js["etag"].startswith('W/"'))
        st_js_304, hdrs_js_304, body_js_304 = self.fx.request(
            "GET",
            "/src/main.js",
            headers={"If-None-Match": hdrs_js["etag"]},
        )
        self.assertEqual(st_js_304, 304)
        self.assertEqual(body_js_304, b"")
        self.assertEqual(hdrs_js_304["cache-control"], "no-cache")

    def test_server_burst_queue_socket_timeout_and_write_errors(self) -> None:
        self.assertGreaterEqual(MachineSpeedHTTPServer.request_queue_size, 128)

        raw_req = b"GET /api/health HTTP/1.1\r\nHost: 127.0.0.1:8000\r\nConnection: close\r\n\r\n"
        sock = _FakeSocket(raw_req)
        MachineSpeedRequestHandler(sock, ("127.0.0.1", 54321), self.fx._server)
        self.assertEqual(sock.timeout_set, 15)

        # Client aborting mid-write must not raise BrokenPipeError / ConnectionResetError / TimeoutError
        for exc in (BrokenPipeError("broken"), ConnectionResetError("reset"), TimeoutError("timeout")):
            failing_sock = _FakeSocket(raw_req, raise_on_write=exc)
            MachineSpeedRequestHandler(failing_sock, ("127.0.0.1", 54321), self.fx._server)
            self.assertEqual(failing_sock.timeout_set, 15)

    def test_custom_seed_and_invalid_post_do_not_consume_rate_limit(self) -> None:
        fx = _ServerFixture(rate_limit_per_min=1)
        try:
            origin = f"http://127.0.0.1:{fx.port}"
            json_hdrs = {"Content-Type": "application/json", "Origin": origin}

            # Invalid JSON and empty object must not burn the 1-req/min bucket
            st_bad, _, _ = fx.request("POST", "/api/leaderboard", "{bad json", headers=json_hdrs)
            self.assertEqual(st_bad, 400)
            st_empty, _, _ = fx.request("POST", "/api/leaderboard", "{}", headers=json_hdrs)
            self.assertEqual(st_empty, 400)

            # Multiple custom-seed submissions must not burn the 1-req/min bucket
            for i in range(3):
                st_c, _, b_c = fx.request(
                    "POST",
                    "/api/leaderboard",
                    json.dumps(sample_run(id=f"cust_{i}", seedSource="custom")),
                    headers=json_hdrs,
                )
                self.assertEqual(st_c, 201)
                self.assertFalse(json.loads(b_c)["savedToShared"])

            # First real random-seed run still succeeds
            st_r1, _, b_r1 = fx.request(
                "POST",
                "/api/leaderboard",
                json.dumps(sample_run(id="rand_1", seedSource="random")),
                headers=json_hdrs,
            )
            self.assertEqual(st_r1, 201)
            self.assertTrue(json.loads(b_r1)["savedToShared"])

            # Second random-seed run hits the rate limit (429)
            st_r2, hdrs_r2, _ = fx.request(
                "POST",
                "/api/leaderboard",
                json.dumps(sample_run(id="rand_2", seedSource="random")),
                headers=json_hdrs,
            )
            self.assertEqual(st_r2, 429)
            self.assertIn("retry-after", hdrs_r2)
        finally:
            fx.close()

    def test_health_and_leaderboard_round_trip_ranking_and_seed_isolation(self) -> None:
        for health_path in ("/api/health", "/api/health/"):
            status, hdrs, body = self.fx.request("GET", health_path)
            self.assertEqual(status, 200)
            self.assertEqual(hdrs["cache-control"], "no-store")
            self.assertEqual(json.loads(body), {"ok": True, "mode": "conference"})

        origin = f"http://127.0.0.1:{self.fx.port}"
        json_hdrs = {"Content-Type": "application/json", "Origin": origin}

        # Submit high-valuation defeat first, then lower-valuation victory -> victory must outrank defeat!
        st1, _, b1 = self.fx.request(
            "POST",
            "/api/leaderboard",
            json.dumps(sample_run(id="run_def", playerLabel="DefeatedBoss", outcome="defeat", defeatReason="insolvency", monthsSurvived=7, finalValuation=9_000_000)),
            headers=json_hdrs,
        )
        self.assertEqual(st1, 201)
        self.assertEqual(json.loads(b1)["rank"], 1)

        st2, _, b2 = self.fx.request(
            "POST",
            "/api/leaderboard",
            json.dumps(sample_run(id="run_win1", playerLabel="ParkCityPro", finalValuation=1_850_000)),
            headers=json_hdrs,
        )
        self.assertEqual(st2, 201)
        res2 = json.loads(b2)
        self.assertEqual(res2["rank"], 1)
        self.assertTrue(res2["isPersonalBest"])
        self.assertTrue(res2["savedToShared"])

        # Duplicate ID submission must NOT overwrite ParkCityPro's run
        st_dup, _, b_dup = self.fx.request(
            "POST",
            "/api/leaderboard",
            json.dumps(sample_run(id="run_win1", playerLabel="TwinRunner", finalValuation=2_450_000)),
            headers=json_hdrs,
        )
        self.assertEqual(st_dup, 201)
        res_dup = json.loads(b_dup)
        self.assertEqual(res_dup["rank"], 1)
        self.assertNotEqual(res_dup["entry"]["id"], "run_win1")

        # Custom seed run must NOT pollute the shared conference leaderboard
        st_cust, _, b_cust = self.fx.request(
            "POST",
            "/api/leaderboard",
            json.dumps(sample_run(id="run_custom", playerLabel="SeedFarmer", seedSource="custom", finalValuation=49_000_000)),
            headers=json_hdrs,
        )
        self.assertEqual(st_cust, 201)
        res_cust = json.loads(b_cust)
        self.assertFalse(res_cust["savedToShared"])
        self.assertIsNone(res_cust["rank"])

        st_get, hdrs_get, b_get = self.fx.request("GET", "/api/leaderboard?limit=10")
        self.assertEqual(st_get, 200)
        self.assertEqual(hdrs_get["cache-control"], "no-store")
        board = json.loads(b_get)
        self.assertEqual(board["totalRuns"], 3)
        self.assertEqual(
            [e["playerLabel"] for e in board["entries"]],
            ["TwinRunner", "ParkCityPro", "DefeatedBoss"],
        )

    def test_csrf_content_type_size_limit_and_admin_clear(self) -> None:
        origin = f"http://127.0.0.1:{self.fx.port}"
        valid_body = json.dumps(sample_run())

        # Origin: null and cross-origin rejected with 403
        for bad_origin in ("null", "https://evil.example"):
            st, _, _ = self.fx.request(
                "POST",
                "/api/leaderboard",
                valid_body,
                headers={"Content-Type": "application/json", "Origin": bad_origin},
            )
            self.assertEqual(st, 403)

        # Wrong Content-Type -> 415
        st, _, _ = self.fx.request(
            "POST",
            "/api/leaderboard",
            valid_body,
            headers={"Content-Type": "text/plain", "Origin": origin},
        )
        self.assertEqual(st, 415)

        # Empty {} -> 400
        st, _, _ = self.fx.request(
            "POST",
            "/api/leaderboard",
            "{}",
            headers={"Content-Type": "application/json", "Origin": origin},
        )
        self.assertEqual(st, 400)

        # Oversized body -> 413
        st, _, _ = self.fx.request(
            "POST",
            "/api/leaderboard",
            json.dumps({"blob": "x" * 5000}),
            headers={"Content-Type": "application/json", "Origin": origin},
        )
        self.assertEqual(st, 413)

        # Insert 1 run, then verify DELETE requires exact Bearer admin token
        st, _, _ = self.fx.request(
            "POST",
            "/api/leaderboard",
            valid_body,
            headers={"Content-Type": "application/json", "Origin": origin},
        )
        self.assertEqual(st, 201)

        st_no_auth, _, _ = self.fx.request("DELETE", "/api/leaderboard")
        self.assertEqual(st_no_auth, 403)
        st_bad_auth, _, _ = self.fx.request(
            "DELETE",
            "/api/leaderboard",
            headers={"Authorization": "Bearer wrong-token"},
        )
        self.assertEqual(st_bad_auth, 403)
        st_ok_auth, _, b_del = self.fx.request(
            "DELETE",
            "/api/leaderboard",
            headers={"Authorization": "Bearer secret-conference-token"},
        )
        self.assertEqual(st_ok_auth, 200)
        self.assertEqual(json.loads(b_del)["deleted"], 1)

    def test_trusted_proxy_origin_hsts_and_rightmost_xff_rate_limiting(self) -> None:
        fx = _ServerFixture(
            trust_proxy=True,
            public_origin="https://play.aprescyber.test",
            rate_limit_per_min=2,
        )
        try:
            body = json.dumps(sample_run())
            headers_base = {
                "Content-Type": "application/json",
                "Origin": "https://play.aprescyber.test",
                "X-Forwarded-Proto": "https",
                "X-Forwarded-Host": "play.aprescyber.test",
            }
            # Leftmost XFF is spoofed differently each request, rightmost is the real proxy peer IP
            st1, hdrs1, _ = fx.request(
                "POST",
                "/api/leaderboard",
                body,
                headers={**headers_base, "X-Forwarded-For": "10.0.0.1, 203.0.113.42"},
            )
            self.assertEqual(st1, 201)
            self.assertIn("max-age=", hdrs1.get("strict-transport-security", ""))

            st2, _, _ = fx.request(
                "POST",
                "/api/leaderboard",
                body,
                headers={**headers_base, "X-Forwarded-For": "10.0.0.2, 203.0.113.42"},
            )
            self.assertEqual(st2, 201)

            # 3rd request from same rightmost IP must be rate-limited (429 + Retry-After)
            st3, hdrs3, _ = fx.request(
                "POST",
                "/api/leaderboard",
                body,
                headers={**headers_base, "X-Forwarded-For": "10.0.0.3, 203.0.113.42"},
            )
            self.assertEqual(st3, 429)
            self.assertIn("retry-after", hdrs3)

            # Distinct rightmost IP is NOT blocked
            st4, _, _ = fx.request(
                "POST",
                "/api/leaderboard",
                body,
                headers={**headers_base, "X-Forwarded-For": "198.51.100.7"},
            )
            self.assertEqual(st4, 201)
        finally:
            fx.close()


if __name__ == "__main__":
    unittest.main()
