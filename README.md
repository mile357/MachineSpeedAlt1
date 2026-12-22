# Machine Speed

A playful, zero-dependency executive roguelite built for **Après Cyber** (Park City, UT).

You are the CIO of **AI Pets Co.** Navigate one 12-month fiscal year (FY26) inside a **7-room shaded fauxel pixel-art office** paired with a right-hand **Quarterly Board Report** sidebar.

## Current Baseline (Commit `66c6eb6` — Iterations 1–8 Complete)

- **Single `1280×800` Zero-Scroll Surface**: Left pane renders one continuous close-to-top-down 7-room fauxel pixel-art building (`public/assets/building_{daylight,dark}.png`, `920×760`, generated deterministically by `scripts/generate_building_art.py` with pure Python 3 stdlib — zero external API credits/deps) linked by a T-shaped Main Hallway and open doorways. Right pane is the tactile **Quarterly Report** executive sidebar (cash, monthly profit, low-Security cash drag alert, FY26 Profit Slide, 4 room trait bars with live `/mo` rates, **Team Chat** with bottom-pinned Red Alerts right above `⏸ / ▶ 1x / ▶▶ 2x`, and a stable `•••` menu with Daylight/Dark Slate theme, Audio Chimes, Auto-Resume Incidents, Reduce Motion, Local High Scores, `Specify Seed…`, and Restart).
- **Movement, 6-Station Capacity & Paused Door Choreography (Iteration 4, `5d885b7`)**:
  - Each operating room holds up to **6 stations** (`ROOM_CAPACITY = 6`, 4 computers + 2 standing spots) with live `x/6` header pills and full-room guards in HR & AI Lab. Units keep persistent `stationIndex` desks (never shifting when others leave) and walk exact desk-to-desk paths.
  - Clicking/tapping any avatar opens the **Profile & Move Card** with full-room drop-zone priority (identical on desktop and iPad — no mouseover hover popup). Moves queued while paused stage avatars inside their origin doorway (`DOOR_QUEUES`) with `Name → Dept` badges, highlighted destination, redirect/cancel (`STAFF_MOVE_CANCELLED`), and smooth door-to-hallway unpause.
  - **End-of-Quarter Choreography**: Quarter close triggers an opaque celebratory **`End of Quarter X`** banner + 4-note fanfare → walks ONLY the **8 most senior Humans** into the 8-chair Conference Room (AI bots & human #9+ stay at desks) → reveals the compact 2-panel **Board Status Report Slide** (**Room Scores Over Time** SVG multi-line trend graph + **Q# Budget Breakdown**, leaving the full Conference Room visible above) → returns humans to desks on `Pick Q(N+1) Upgrades →`.
- **Core Loop, Anti-Exploit Hardening & Economic Balance (Passes 1–3; `0c7e06c`, `65b6c09`, `85c8c47`)**:
  - **Valuation & Anti-Exploit (Pass 1)**: Final Valuation uses **H2 Annualized Operating Profit** (isolating one-time incident/retention shocks to `1×` cash) × **Multi-Quarter Weighted Health** (`15%/20%/25%/40%` minus `-0.08×`/burnout & `-0.08×`/missed quarter; early termination limited strictly to Insolvency `cash < -$50k` and Customer Collapse `Customers <= 0%`). Hallway transit burnout caps at `75%` (only crisis work reaches `100%` resignation with 1-mo severance + morale hit). Completed upgrade passive trait bonuses require active room staffing (`clamp(M/0.5, 0, 1)`, `0%` when deserted). Month-12 alerts clamp to `<= 0.48` progress and auto-settle before Victory.
  - **Live Security Mechanics**: Security scales standard incident cost & room work (`0.75×` at `100%` to `2.0×` at `0%`; Blue Options stay shielded at `1.0×`), `<40%` bleeds Customer Trust (`-6.0/mo`), and `<20%` triggers recurring `monthlySecurityDrag` (up to `$18k/mo`).
  - **Balanced Economy (Pass 2)**: AI Bots (`0.35×..1.10×`, `$10k–$45k` setup, `$2.5k–$8.5k/mo`, `-0.8` to `-3.2 Sec/mo`, downside-skewed drift, 1-mo wind-down fee), Security enterprise revenue upgrades (`+18%` total; leaked non-Sec `+Sec/mo` trimmed to `+2.0/mo`), `ProductFactor` (`0.75..1.35`), **room crowding diminishing returns** (`[1.0, 1.0, 0.80, 0.65, 0.50, 0.40]`, `👥 Crowded (3rd+)` badge), **crisis-paused upgrade builds** (`🔥 Paused (Crisis)`), correlated HR candidate pricing (`10` balanced archetypes + escalating quarterly refresh `$10k→$20k→$35k→$50k`), and calibrated quarterly targets (`$60k/$90k/$108k/$195k`).
  - **50 True Dilemmas, Tightened Variance & Seed Controls (Pass 3, `85c8c47`)**: **50 distinct non-dominated incidents** (`12/12/13/13` across Q1–Q4; `80.5%` fresh across 3 runs), tightened variance (`10–13` incidents, `1–3` poaching alerts, `[42, 58]` starting KPIs summing to `192–208`), deterministic `(seed, incidentId)` standard-option shuffling (Blue Option pinned 3rd), engine-synthesized **auto-expire escalation** (`1.25×` worst cost, `1.20×` worst work, `-3` extra KPI shock; `-4` room score on missed poaching), **peak single-room skill** poaching targeting, fresh 8-digit random seed on reload, and **`Specify Seed`** modal (Title screen & `•••` menu) + `?seed=` support.
- **UX Polish, Team Chat & Diegetic CEO Tutorial (`a0cf5fb`, `66c6eb6`, Iteration 9)**:
  - Slim (`36px`) high-contrast amber **`⏸ PAUSED`** top banner for pre-quarter planning and manual pauses; bottom-right **`▶ 1x` / `▶▶ 2x`** and **`Space`** (resuming `lastRunSpeed`, including `2x`) start/resume quarters directly.
  - Embedded **Target Teammate Profile Card** inside Poaching alerts (avatar, room assignment, salary, burnout, active build, 4-room skills + growth).
  - **Team Chat** sidebar with newest-at-bottom Slack-style messages on every move/hire/upgrade/settings/speed change, **bottom-pinned Red Alerts** right above `⏸ Pause | ▶ 1x | ▶▶ 2x`, and **100 unique ambient barks** (`public/src/data/barks.json`) firing every 10 real seconds of silence while running (decoupled from `state.rngState`).
  - **Diegetic CEO Tutorial in Team Chat**: Pure zero-DOM `public/src/ui/tutorial.js` replaces the static Kickoff modal with visually distinct Cobalt **CEO** tutorial cards + **`'tutorial'`** chime (`11` audio events). Pre-Q1 Kickoff expands Team Chat (collapsing empty Profit Slide & workforce pill while keeping Cash & Room Traits visible) with 4-beat `Got it (n/4) →` / `Skip` stepping and `💬 CEO Tips` replay. Includes Title screen **`Show Tutorial Messages`** checkbox, `•••` **`CEO Tutorial Tips`** toggle (gating `onboarding.js` cues too), silent auto-pause on first incident & first poaching preserving `2×` via `OPEN_ALERT.resumeSpeed`, and Q1 full upgrade tip + Q2/Q3 short reminders.
  - **Content & Services**: Synthesized Web Audio chimes, pluggable `LocalLeaderboardStore` adapter, and strict CSP (`default-src 'self'`).
- **Verification**: Unified CLI gate `python3 scripts/run_tests.py` running `23/23` Python stdlib tests (`tests/test_contracts.py` + `tests/test_server.py`) and `78/78` ES module tests (`tests/runner.mjs` via Node/macOS `jsc`, plus browser `tests/runner.html`, executing `tests/{sim,balance}.test.mjs`), plus live TCP pre-deploy check `python3 scripts/smoke_check.py`.

## Current Phase: Server-Hosted Polish, Balance & Release Readiness

> Iterations 1–9 + Fresh-Eyes P1, Non-Kiosk P2 & 4.3MB Dead-Code/Asset Purge (`834c047`) are implemented. See [`docs/ACTIVE_PLAN.md`](docs/ACTIVE_PLAN.md) for the active master plan (Phases A–D). Keep `docs/CONTRACTS.md`, data packs, and tests synchronized whenever mechanics evolve.

## Quick Start & Self-Hosted Deployment (3 Tiers)

### 1. Direct Run (Conference Server — Zero Dependencies)
```bash
# Serves public/ with hardened HTTP headers + live SQLite WAL /api/leaderboard (./data/leaderboard.sqlite3)
python3 server.py
# Open http://127.0.0.1:8000

# Optional static-only local preview (client falls back seamlessly to browser-local high scores)
python3 -m http.server 8000 --bind 127.0.0.1 --directory public
```

### 2. Docker Compose (Recommended for VPS / Conference Server)
```bash
# Builds non-root (10001:10001), read-only container with persistent named SQLite volume
docker compose up -d --build

# Check health & run automated smoke verification
python3 scripts/smoke_check.py --url http://127.0.0.1:8000
```

### 3. Reverse Proxy / HTTPS / PaaS
- See [`deploy/Caddyfile`](deploy/Caddyfile) for automatic Let's Encrypt HTTPS in front of `127.0.0.1:8000`.
- When running behind Caddy, Nginx, Traefik, Cloudflare, or Coolify, set:
  - `TRUST_PROXY=1` (enables `X-Forwarded-Proto`, `X-Forwarded-Host`, and rightmost `X-Forwarded-For` rate limiting)
  - `PUBLIC_ORIGIN=https://your-domain.example.com`
  - `ENABLE_HSTS=1`
  - `LEADERBOARD_RATE_LIMIT_PER_MIN=30` *(NAT-friendly default for shared conference Wi-Fi)*
  - `LEADERBOARD_ADMIN_TOKEN=<random-secret>` *(optional; enables `DELETE /api/leaderboard` with `Authorization: Bearer <token>` to reset scores before the event)*
- **Security Posture Note**: Attendee handles are optional, sanitized (`A-Za-z0-9 _.-`, `<= 20` chars, emails/HTML stripped, zero PII), custom seeds stay local-only, and submissions are bounds-checked & rate-limited. Because scores are computed client-side in the browser, the shared leaderboard is designed for friendly conference competition rather than adversarial cash prizes.

## Automated Verification

```bash
# Run full CLI test gate (23 Python contract/server tests + 78 ES module sim/service/balance tests)
python3 scripts/run_tests.py

# Run live TCP pre-deploy smoke check (headers, MIME types, traversal defense, /api/health, /api/leaderboard)
python3 scripts/smoke_check.py

# Run structural, schema, PNG parity, CSP, WCAG & server tests only
python3 -m unittest discover -s tests -v

# Run browser ES module suite (serve repo root on localhost ONLY — never expose repo root on shared networks)
python3 -m http.server 8000 --bind 127.0.0.1
# Open http://localhost:8000/tests/runner.html
# Headless Vivaldi CDP on macOS: pass --disable-vivaldi --headless=new --remote-allow-origins=*

# Regenerate Daylight + Dark Slate building PNGs (zero external deps)
python3 scripts/generate_building_art.py
```

Note: `SoftwarePrinter/` is local-only and excluded via `.gitignore` (never stage or commit it).

## Key Paths

- `server.py`, `server/{app,db}.py` — Zero-dependency Python 3 stdlib + SQLite WAL conference server (`public/` static hosting + `/api/health` + `/api/leaderboard`).
- `Dockerfile`, `docker-compose.yml`, `deploy/Caddyfile` — Non-root hardened container & HTTPS reverse-proxy deployment configs.
- `scripts/smoke_check.py`, `scripts/run_tests.py` — Automated pre-deploy HTTP smoke check and unified CLI test gate.

- `docs/ACTIVE_PLAN.md` — Active 4-phase master plan (balance & CI gate, server hosting / optional shared leaderboard, code clarity refactors, and live playtesting).
- `docs/CONTRACTS.md` — Canonical `GameState`, actions/events, rendering architecture, adapter interfaces, and JSON data schemas.
- `docs/PROPOSAL.md` — Original design proposal and evolution history (updated with baseline & next-phase banner).
- `AGENTS.md` — Project-specific SoftwarePrinter rules, entry points, and verification gates.
- `public/src/engine/` — Pure deterministic simulation engine (`10 ticks/sec` fixed timestep, seeded PRNG, zero DOM globals).
- `public/src/services/` — Pluggable `LocalLeaderboardStore` (`LeaderboardAdapter`) and synthesized Web Audio `AudioEngine`.
- `public/src/ui/` — Quarterly Report sidebar (`topStrip.js`), unified building + avatars + doorway choreography + live AI Pets pen (`floorplan.js`), modals (`overlays.js`), guided cues (`onboarding.js`), and pure zero-DOM CEO tutorial state machine (`tutorial.js`).
- `public/src/data/` — Playable FY26 data packs (`fiscalCalendar.json`, `upgrades.json`, `agents.json`, `candidates.json`, `incidents.json`, `barks.json`).
- `scripts/generate_building_art.py` — Pure Python 3 stdlib generator for `public/assets/building_{daylight,dark}.png`.
