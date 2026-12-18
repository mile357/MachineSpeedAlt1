# Machine Speed

A pausable real-time tactical executive roguelite built for **Après Cyber** (Park City, UT).

You are the CIO of **AI Pets Co.** Navigate one 12-month fiscal year (FY26) inside a playful **7-room fauxel-art office** paired with a right-hand **Quarterly Board Report** sidebar:
- **4 Operating Rooms**: Product / Dev (`Cyber Risk`), Security (`Security Defense`), Servers & Cloud (`Server Uptime`), and Support (`Happy Customers`) — each with a **5-node branching Tech Tree** requiring humans on-site to deploy.
- **3 Support Rooms**: **HR Office** (3 random human candidates with quirky bios & skills that grow over time), **AI Lab** (deployable AI agents that boost capacity, add Cyber Risk, and drift randomly each quarter — plus the Live AI Pets!), and **Conference Room** (executive vibe + Quarterly Board Reviews).

- Zero runtime dependencies — native HTML5, local fauxel-art assets (`.jpg`/`.svg`), Declarative Inline SVG, Vanilla CSS, and ES Modules.
- Offline-ready static app with strict Content Security Policy (`default-src 'self'`).
- Tuned for `1280×800` laptops and landscape iPads (`100dvh`, zero scroll, tap-first `>= 48px` controls).

## Run Locally

```bash
python3 -m http.server 8000 --directory public
```

Then open [http://localhost:8000](http://localhost:8000) in your browser.

## Run Tests

Zero runtime or Node dependencies required — uses Python 3 stdlib `unittest` plus a browser-compatible ES module test runner:

```bash
# JSON schema, referential integrity, CSP & WCAG contrast meta-tests
python3 -m unittest discover -s tests -v

# Pure ES module simulation & balance tests (open in browser or headless Chromium/Vivaldi)
python3 -m http.server 8000
# Visit http://localhost:8000/tests/runner.html
```

## Architecture & Data

- `docs/CONTRACTS.md` — Single source of truth for `GameState`, simulation actions/events, adapter interfaces, and JSON data schemas.
- `docs/PROPOSAL.md` — Full game design and UX rationale.
- `public/src/engine/` — Pure deterministic simulation engine (`10 ticks/sec` fixed timestep, seeded PRNG).
- `public/src/services/` — Pluggable `LocalLeaderboardStore` (`LeaderboardAdapter`) and synthesized Web Audio `AudioEngine`.
- `public/src/ui/` — Single-surface Top Executive Strip, 2×2 Office Floorplan, Live AI Pets Viewport, Overlays, and Guided Ignition.
- `public/src/data/` — Playable FY26 data packs (`fiscalCalendar.json`, `upgrades.json`, `agents.json`, `candidates.json`, `incidents.json`, `initiatives.json`).
- `public/assets/` — Fauxel-art room backdrops and HR candidate portraits.
