# Machine Speed

A playful, zero-dependency browser roguelite where you step into the CIO chair at **AI Pets Co.** for one turbulent fiscal year (FY26).

---

## What Machine Speed Is

In **Machine Speed**, you run a living 7-room fauxel pixel-art office over 12 months (~11–13 minutes per run) alongside a live **Quarterly Board Report** sidebar:

- **Four operating departments** — **Product / Dev**, **Security**, **Servers & Cloud**, and **Help Desk** — each with a `0–100` Department Health score driven by who is stationed there, seasonal surges, completed upgrades, and active crises.
- **Three support rooms** — the **HR Office** (hire humans who grow stronger every month and build quarterly upgrades), the **AI Lab** (deploy tireless AI bots that fill staffing gaps at lower cost, carry monthly Security drag, and fluctuate during quarterly model updates), and the **Conference Room** (where your senior team gathers for quarterly reviews and the year-end valuation).
- **Quarterly planning and live crises** — choose upgrades between quarters (each unlocking passive gains and `✦ Blue Option` shortcuts), then navigate 50 executive dilemma incidents, talent poaching offers, seasonal traffic spikes, and cash-flow trade-offs without getting hit with insolvency (`< -$50k`) or losing all customer trust (`0%`).

A 5-beat **CEO Spotlight Tour** introduces the office before Q1, and an optional **Team Chat** feed keeps alerts, updates, and ambient office banter close to the pause and speed controls. Every run is seeded — reload for a fresh FY26, or enter a specific seed to replay and compare decisions.

---

## Why It Was Made

Running technology and security inside a growing company rarely fails because of one textbook mistake — it fails in the messy trade-offs between speed, budget, headcount, automation, and risk. **Machine Speed** turns those everyday leadership tensions into something tactile and lighthearted:

- When do you pay for a steady human hire who improves over time versus deploying a cheap AI bot right now?
- Do you push revenue during a viral surge while Security drifts lower, or pause to shore up fundamentals?
- How do you handle alert fatigue, burnout, and talent poaching when cash is tight and the board target is looming?

It is designed to be quick to read, easy to play on a personal laptop (`1280×800`+) or iPad landscape (`1024×768`) between sessions, and forgiving enough to encourage experimentation across multiple runs.

---

## How It Was Made

**Machine Speed** stays deliberately small and self-contained — zero frontend frameworks, zero build step, zero npm runtime packages, and zero external CDN requests:

- **Pure Deterministic Simulation**: Modular ES modules running a fixed `10 ticks/sec` timestep with seeded PRNG and zero DOM globals, so the exact same rules run in browsers and automated CLI tests.
- **Hand-Tuned Procedural Fauxel Pixel-Art**: A pure Python 3 stdlib generator ([`scripts/generate_building_art.py`](scripts/generate_building_art.py)) produces both the **Alpine Executive Daylight** and **Dark Slate** 7-room office backdrops (`920×760` PNGs), paired with unified inline-SVG pixel avatars, cash-flow twin bars, and an interactive FY26 profit timeline.
- **Adaptive Audio**: Synthesized Web Audio sound effects paired with a synchronized 3-stem adaptive soundtrack (`calm`, `surge`, `crisis`) that crossfades smoothly with the state of your office and suspends automatically when the tab is hidden.
- **Hardened Zero-Dependency Server**: [`server.py`](server.py) uses only Python 3 stdlib and SQLite WAL to serve `public/` with strict Content Security Policy, security headers, weak `ETag` caching, chunked static streaming, and graceful local fallback when offline or served statically.
- **Accessible by Default**: WCAG AA (`>= 4.5:1`) contrast across both Daylight and Dark Slate themes, color-vision-friendly dashed lines and shape glyphs (`●`/`▲`/`◆`), `>= 44px` touch targets, `Tab` focus trapping with focus restoration, and full keyboard activation.
- **Automated Verification**: Backed by **`34` Python contract, schema, art-parity, and HTTP/security tests**, **`117` ES module simulation, UI-helper, leaderboard, and balance tests** across 8 suites, plus a live HTTP smoke checker.

---

## Après Cyber

**Machine Speed** was built for **Après Cyber** in Park City, Utah — a gathering of CISOs, CIOs, and cybersecurity leaders — as something fun to pick up and compare runs on during downtime. When hosted with [`server.py`](server.py), attendees can opt into a shared conference leaderboard (random seeds only, optional sanitized handle, no email or account required) over Wi-Fi; when opened offline or as plain static files, high scores fall back cleanly to local browser storage.

---

## Running & Hosting

### 1. Direct Run (Conference Server — Zero Dependencies)
```bash
# Serves public/ with hardened HTTP headers + SQLite WAL /api/leaderboard (./data/leaderboard.sqlite3)
python3 server.py
# Open http://127.0.0.1:8000
```

### 2. Static-Only Local Play
```bash
# Plays identically without a backend; high scores stay in local browser storage
python3 -m http.server 8000 --bind 127.0.0.1 --directory public
# Open http://127.0.0.1:8000
```

### 3. Docker Compose
```bash
# Non-root (10001:10001), read-only container with a persistent SQLite volume
docker compose up -d --build
```

Key environment variables (set in `.env` or your container runtime):
- `LEADERBOARD_RATE_LIMIT_PER_MIN=120` — shared-NAT default tailored for conference Wi-Fi (`POST /api/leaderboard` per client IP per minute).
- `TRUST_PROXY=1` — trust `X-Forwarded-Proto`, `X-Forwarded-Host`, and rightmost `X-Forwarded-For` from loopback/private reverse-proxy peers.
- `PUBLIC_ORIGIN=https://your-domain.example.com` — exclusive origin allowlist for leaderboard writes (rejects cross-origin and HTTP downgrades).
- `ENABLE_HSTS=1` — enable `Strict-Transport-Security` header (also enabled automatically on proxied HTTPS).
- `LEADERBOARD_ADMIN_TOKEN=<random-secret>` — optional Bearer token enabling `DELETE /api/leaderboard` to clear scores before an event.

### 4. Reverse Proxy / HTTPS (Caddy)
See [`deploy/Caddyfile`](deploy/Caddyfile) for an automatic Let's Encrypt HTTPS configuration proxying to `127.0.0.1:8000`.

### 5. Verification & Utilities
```bash
# Python contract, schema, art-parity, CSP, WCAG & server tests (34/34)
python3 -m unittest discover -s tests -v

# Unified CLI gate: 34 Python tests + 117 ES module tests (requires Node.js or macOS jsc)
python3 scripts/run_tests.py

# Live TCP pre-deploy smoke check
python3 scripts/smoke_check.py --url http://127.0.0.1:8000

# Browser ES module suite (serve repo root on localhost ONLY — never expose repo root on shared networks)
python3 -m http.server 8000 --bind 127.0.0.1
# Open http://localhost:8000/tests/runner.html

# Regenerate Daylight + Dark Slate fauxel office PNGs (pure Python 3 stdlib)
python3 scripts/generate_building_art.py
```

---

## Documentation & Key Paths

- [`docs/CONTRACTS.md`](docs/CONTRACTS.md) — Architecture, canonical `GameState` schema, simulation equations, API contracts, server hardening, and finalized ADRs.
- [`AGENTS.md`](AGENTS.md) — Project invariants, entry points, and verification gates.
- `public/src/engine/` — Pure deterministic simulation engine.
- `public/src/ui/` — Timeline, cash-flow bars, living office SVG, CEO Spotlight Tour, Team Chat, modals, and keyboard focus management.
- `public/src/services/` — Hybrid/local leaderboard store and adaptive Web Audio engine.
- `public/src/data/` — FY26 calendar, upgrades, AI bots, hiring archetypes, 50 incidents, and 100 ambient barks.
- `server.py`, `server/{app,db}.py` — Zero-dependency conference server and SQLite WAL store.
