# AGENTS.md — Machine Speed

> **Global Operating System**: This project follows **[SoftwarePrinter](https://github.com/mile357/SoftwarePrinter)** (boot from `SoftwarePrinter/PRINTER.md`; load portable `skills/*/SKILL.md` and `core/*.md` / `playbooks/*.md` on demand when triggered). Note: `SoftwarePrinter/` is local-only and excluded via `.gitignore`.
>
> This file contains **only project-specific rules, paths, and verification gates** that extend SoftwarePrinter.

---

## 1. Project Overview, Current Baseline & Target Hardware

- **Purpose**: **Machine Speed** is a playful, zero-dependency, browser-playable executive roguelite for **Après Cyber** (Park City, UT). Players act as CIO of **AI Pets Co.** across FY26 (12 months) inside a **7-room shaded fauxel pixel-art office** (`dev`, `sec`, `infra`, `cx`, `hr`, `ai_lab`, `conference`) paired with a side **Quarterly Board Report** dashboard. It is NOT a heavy React/build-chain SPA and has NO required backend for the MVP.
- **Current Baseline (Commit `834c047` — Fresh-Eyes P1, Non-Kiosk P2 & Dead-Code Purge Complete)**:
  - Visual shell & movement (Iteration 4, `5d885b7`): unified 7-room shaded fauxel-art building (`scripts/generate_building_art.py` → `public/assets/building_{daylight,dark}.png`, `920×760`, T-shaped Main Hallway + open doorways), unified 3-tone SVG pixel avatars, **6-station room cap** (`ROOM_CAPACITY = 6` with live `x/6` header pills & HR/AI Lab full guards), **persistent `stationIndex` desks** (zero shift on departure, exact desk-to-desk pathing), **unified click/tap Profile & Move card** (no mouseover popup, desktop & iPad parity, with full-room drop-zone priority), **paused door-lineup staging** (`DOOR_QUEUES`, `Name → Dept` badges, redirect & cancel via `STAFF_MOVE_CANCELLED`, smooth door-to-hallway unpause), and **End-of-Quarter celebratory banner + fanfare → 8 most senior Humans Conference Room gather** (bots & human #9+ stay put) → Quarter Summary → return on dismiss.
  - Pre-Q1 Kickoff, Pause Flow & Compact Quarterly Reviews (`a0cf5fb`): start in `kickoff` with `$320k` cash, **2 starter Humans** (`Alice` `0.78×` `sec`, `Marcus` `0.76×` `infra`), and tightened seeded starting traits (`42–58%`, sum `192–208`). A slim (`36px`) high-contrast amber **`⏸ PAUSED`** banner covers both pre-quarter planning and manual pauses, while bottom-right **`▶ 1x` / `▶▶ 2x`** and **`Space`** (resuming `lastRunSpeed`, including `2x`) start/resume quarters directly. Upgrades chosen exclusively during Kickoff & Reviews from per-room **Master Upgrade Lists** (20 upgrades, `$35k–$135k`, built solely by Humans at `128` work-sec ≈ 1 quarter; crises pause builds; passives scale `clamp(M/0.5, 0, 1)`). Reviews open with a compact 2-panel **Board Status Report Slide** (**Room Scores Over Time** inline SVG multi-line trend chart from `state.kpiHistory` + **Q# Budget Breakdown**), leaving the full Conference Room bright and visible above.
  - Economic balance & live Security (Iterations 5–6, `0c7e06c` & `65b6c09`): 4 uniform room traits (`Product`, `Security`, `Uptime`, `Customers`, `TRAIT_SCALE_PER_MONTH = 4.0`, `ProductFactor` `0.75–1.35`). **Room crowding diminishing returns** (`[1.0, 1.0, 0.80, 0.65, 0.50, 0.40]`, `👥 Crowded (3rd+)` badge). Correlated HR pricing (`10` balanced archetypes, escalating quarterly refresh `$10k→$20k→$35k→$50k`). Rebalanced AI Bots (`0.35×..1.10×`, `$10k–$45k` setup, `$2.5k–$8.5k/mo`, `-0.8` to `-3.2 Sec/mo`, downside-skewed drift, `SKILL_MIN` floor fix, 1-month compute decommission fee). Security upgrades carry enterprise revenue unlocks (`+18%` total; leaked non-Sec `+Sec/mo` trimmed to `+2.0/mo`). **Live Security mechanics**: scales standard incident cost/work (`0.75×` at `100%` to `2.0×` at `0%`), `<40%` bleeds Customer Trust (`-6.0/mo`), `<20%` incurs `monthlySecurityDrag` (up to `$18k/mo`). Tightened quarterly targets (`$60k/$90k/$108k/$195k`) + `-0.08×` Health penalty per missed quarter (early termination limited strictly to Insolvency & Customer Collapse).
  - **50 True-Dilemma Incidents, Peak-Skill Poaching & Seed Controls (Pass 3, `85c8c47`)**: `45s/month` timeline, **50 non-dominated executive dilemmas** (`12/12/13/13` across Q1–Q4; Q1 Blue Options strictly root upgrades; `10–13` incidents/run; Month-12 triggers clamped `<= 0.48` + Year-End pending-alert settlement), deterministic `(seed, incidentId)` standard-option shuffling (Blue Option pinned 3rd), and engine-synthesized **auto-expire escalation** (`1.25×` worst cost, `1.20×` worst work, `-3` extra KPI shock) so ignoring is always strictly worse than answering. `1–3` Q2–Q4 **Poaching Alerts** target by **peak single-room skill** (+ tenure tiebreak), display an embedded **Target Teammate Profile Card** (`a0cf5fb`), and apply `-4` room score on missed expiry (`100%` crisis burnout resignation still charges 1-mo severance, morale hit, `-0.08×` Health). Random 8-digit seed on reload + **`Specify Seed`** modal (Title screen & `•••` menu) + `?seed=` query param.
  - **Team Chat, Bottom-Pinned Alerts & 100 Idle Barks (`66c6eb6`)**: Renamed sidebar feed to **Team Chat** with newest-at-bottom Slack-style messages from active staff/bots/execs, chats on every move/hire/upgrade/settings/speed change, **bottom-pinned Red Alert countdown cards** directly above `⏸ Pause | ▶ 1x | ▶▶ 2x`, and a **10 real-second** non-repeating idle bark timer (`public/src/data/barks.json`, 100 unique barks, decoupled from `state.rngState`). **Elastic OpEx** remains set aside from the UI (engine support retained).
  - **Diegetic CEO Tutorial in Team Chat**: Pure zero-DOM `public/src/ui/tutorial.js` replaces the static Kickoff briefing modal with visually distinct Cobalt **CEO** tutorial cards (`data-testid="chat-tutorial-msg"`) + **`'tutorial'`** Web Audio chime (`11` events in `AUDIO_EVENTS`). Pre-Q1 Kickoff expands Team Chat (collapsing empty Profit Slide & workforce pill while keeping Cash & Room Traits visible) with 4-beat `Got it (n/4) →` / `Skip` stepping and a `💬 CEO Tips` replay button. Title screen **`Show Tutorial Messages`** checkbox (`chk-show-tutorial`) and `•••` **`CEO Tutorial Tips`** toggle (`menu-tutorial`) gate all coaching and `onboarding.js` cues (`resolveActiveCue(state, { tutorialEnabled })`). First standard incident & first poaching alert silently auto-pause (preserving `2×` via `OPEN_ALERT.resumeSpeed`), and Q1 Review dismissal delivers a full upgrade tip (`Q3`/`Q4` get short reminders).
- **Target Form Factors**: Primary **`1280×800` laptop** and **`1024×768` / `1180×820` iPad landscape** (single `100dvh` surface, zero page scroll, `>= 48px` primary tap targets, `>= 44px` minimum floor).
- **Primary Audience**: Senior IT leaders, CISOs, CIOs, and non-technical tech executives playing an ~11–13 minute conference session.

---

## 2. Current Phase: Server-Hosted Polish, Balance & Release Readiness

> See [`docs/ACTIVE_PLAN.md`](docs/ACTIVE_PLAN.md) for the active 4-phase master roadmap (**Phase A**: Balance/Archetype tuning & CI test gate; **Phase B**: Server hosting, HTTP security headers & optional shared leaderboard; **Phase C**: Code clarity & modularization; **Phase D**: Live human playtesting). Target deployment is **server-hosted for attendees' own laptops and iPads** (shared booth kiosk lockdown is out of scope). Keep `docs/CONTRACTS.md`, data packs, and tests synchronized whenever mechanics evolve.

---

## 3. Project-Specific Sources of Truth & New-Thread Boot

- **Active Master Plan**: [docs/ACTIVE_PLAN.md](docs/ACTIVE_PLAN.md) *(ordered checklist of remaining work, settled mini-ADRs, open decisions & execution log)*
- **Architecture & Contracts**: [docs/CONTRACTS.md](docs/CONTRACTS.md) *(single source of truth for `GameState`, `sim.js`, `LeaderboardAdapter`, `AudioEngine`, and JSON schemas)*
- **Design Proposal**: [docs/PROPOSAL.md](docs/PROPOSAL.md) *(original design rationale + baseline snapshot)*
- **README / Quick Start**: [README.md](README.md)
- **Key Entry Points**:
  - Shell & Styles: `public/index.html`, `public/styles/tokens.css`, `public/styles/layout.css`
  - Simulation Engine (pure ES modules, zero DOM globals): `public/src/engine/{rng,state,economics,staff,incidents,sim}.js`
  - Services: `public/src/services/{leaderboard,audio}.js`
  - UI Modules: `public/src/main.js`, `public/src/ui/{shared,avatar,topStrip,floorplan,overlays,chatStream,profileCard,quarterTransition,keyboard,onboarding,tutorial}.js`, `public/src/ui/modals/{modalShared,shellModals,staffingModals,incidentModal,reportModals}.js`
  - Data Packs: `public/src/data/{fiscalCalendar,upgrades,agents,candidates,incidents,barks}.json`
  - Fauxel-Art Assets & Generator: `scripts/generate_building_art.py` (pure Python 3 stdlib), `public/assets/building_{daylight,dark}.png` (`920×760`, `43KB` total — zero-orphan-assets enforced); avatars are code-drawn pixel-art SVGs matching 1-to-1 across HR, office sprites, Poaching cards, and Profile Summary Cards
  - Server & Deployment: `server.py`, `server/{app,db}.py` (zero-dep Python 3 stdlib + SQLite WAL `/api/leaderboard` + hardened HTTP security headers), `Dockerfile`, `docker-compose.yml`, `deploy/Caddyfile`, `scripts/smoke_check.py`
  - Automated Tests: `python3 scripts/run_tests.py` unified zero-dep CLI gate running `tests/test_contracts.py` + `tests/test_server.py` (`23/23` Python stdlib `unittest` tests) and `tests/runner.mjs` / `tests/runner.html` (`78/78` zero-dep ES module tests executing `tests/{sim-core,economics,incidents,leaderboard,tutorial,balance}.test.mjs` with `tests/{assert,loadData}.mjs`)

---

## 4. Project-Specific Verification Gate

Before finishing any change, run:

```bash
# Unified CLI test gate (23 Python contract/server tests + 78 ES module sim/service/balance tests)
python3 scripts/run_tests.py

# Live TCP pre-deploy smoke check (HTTP headers, MIME, traversal defense, /api/health & /api/leaderboard)
python3 scripts/smoke_check.py

# Structural, JSON schema, PNG parity, CSP, WCAG & server tests only
python3 -m unittest discover -s tests -v

# Run conference server locally (serves public/ + SQLite WAL leaderboard on 127.0.0.1:8000)
python3 server.py

# Serve repo root locally ONLY to run browser ES module suite (never bind 0.0.0.0 on shared networks)
python3 -m http.server 8000 --bind 127.0.0.1
# Open http://localhost:8000/tests/runner.html (or headless Chromium/Vivaldi CDP)
# Headless Vivaldi CDP on macOS: pass --disable-vivaldi --headless=new --remote-allow-origins=*

# Serve game static-only (client automatically falls back to browser-local high scores)
python3 -m http.server 8000 --bind 127.0.0.1 --directory public
```

- **Strict CSP Invariant**: `public/index.html` must enforce `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none';` with zero inline `<script>`, zero inline `style=` attributes, zero `on*=` handlers, zero DOM XSS sinks, and zero external CDN fetches.
- **7-Room Living Office Invariant**: Keep all 4 operating rooms (`dev`, `sec`, `infra`, `cx`) and 3 diegetic support rooms (`hr`, `ai_lab`, `conference`) visible on the single `100dvh` surface alongside the right-hand **Quarterly Report** sidebar (no page scroll).
- **Zero Duplicate Chip Bar Invariant**: Each person/AI agent is represented once inside the office with a directly clickable avatar and compact In-Room Profile Summary Card (never re-add a redundant bottom chip dock).
- **SoftwarePrinter Exclusion**: Never stage or commit `SoftwarePrinter/`.

---

## 5. Project-Specific Overrides

- **Visual System Strategy**: Default **Alpine Executive Daylight** (WCAG AA `>= 4.5:1`, glare-proof) with optional **Dark Slate** toggle inside `•••`.
- **Anti-Exploit Invariant (Current Baseline)**: Victory Valuation (`EndingCash + H2AnnualizedOperatingProfit * WeightedHealthMultiplier`) isolates one-time shocks (`1×` cash), averages all 4 quarters (`15%/20%/25%/40%`) minus burnout (`-0.08×`) and missed-quarter (`-0.08×`) penalties (early termination limited strictly to Insolvency `cash < -$50k` and Customer Collapse `Customers <= 0%`), enforces live Security scaling (`0.75×..2.0×`) + Trust/cash drags, caps transit burnout (`75%`), scales upgrade passives by room staffing, and settles all Month-12 pending alerts before Victory.
- **Swarm & Headless Browser Workflow**:
  - Use **`/swarm` with `gemini-helium-high` (`Gemini Helium (High)`) workers** for multi-file implementation/verification tasks to maximize speed and keep cost down.
  - When running headless Vivaldi CDP on macOS, pass `--disable-vivaldi --headless=new --remote-allow-origins=*` so Vivaldi's shell extension doesn't stall headless page loads.
