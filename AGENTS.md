# AGENTS.md — Machine Speed

> **Global Operating System**: This project follows **[SoftwarePrinter](https://github.com/mile357/SoftwarePrinter)** (boot from `SoftwarePrinter/PRINTER.md`; load portable `skills/*/SKILL.md` and `core/*.md` / `playbooks/*.md` on demand when triggered). Note: `SoftwarePrinter/` is local-only and excluded via `.gitignore`.
>
> This file contains **only project-specific rules, paths, and verification gates** that extend SoftwarePrinter.

---

## 1. Project Overview, Release Baseline & Target Hardware

- **Purpose**: **Machine Speed** is a playful, zero-dependency, browser-playable executive roguelite for **Après Cyber** (Park City, UT). Players act as CIO of **AI Pets Co.** across FY26 (12 months) inside a **7-room shaded fauxel pixel-art office** (`dev`, `sec`, `infra`, `cx`, `hr`, `ai_lab`, `conference`) paired with a side **Quarterly Board Report** dashboard. It has zero frontend frameworks, zero build chain, and zero external CDN dependencies.
- **Release Baseline (Release-Ready)**:
  - **Visual shell, movement & telemetry**: Unified 7-room shaded fauxel-art building (`scripts/generate_building_art.py` → `public/assets/building_{daylight,dark}.png`, `920×760`), unified 3-tone SVG pixel avatars, **6-station room capacity** (`ROOM_CAPACITY = 6` with live `x/6` header pills & HR/AI Lab full guards), **persistent `stationIndex` desks**, **click/tap Profile & Move card** (desktop & iPad parity, focus restoration), **paused door-lineup staging** (`DOOR_QUEUES`, redirect & `STAFF_MOVE_CANCELLED`), **HR/AI Lab top-wall telemetry pills** (`Builds Tech · +Skill`), compact 3-column iPad HR grid with refresh highlight (`getUnmatchedVacantDepts`), non-occluding bottom-edge bar hit areas, `>=58`-unit support-room `role="button"` hit rects, and **End-of-Quarter Conference Room gather** (8 most senior Humans).
  - **3-Band Top-Bar FY26 Profit Timeline & Unobstructed Pause UX**: Wide `#profit-timeline-host` roadmap SVG (`GameState.timelineEvents[]`, pure helpers `splitProfitSegments` / `clusterTimelineFlags` / `buildTimelineHitColumns` in `topStrip.js`), `$0` baseline label, CVD dashed negative segments, smooth in-month projection `t.monthActualProfit + flow * (1 - mp)`, and unified `44×60px` full-height hit columns opening `#timeline-popover` (combined milestone + event details). Unobstructed pause state uses a fixed `116×56px` `#office-brand` pause badge, 3px `.building-wrap.is-paused` frame (Crimson `.is-alert-pause` override in Dark Slate), frozen ambient animations, unified sidebar `.speed-dock` pause cap, and `•••` menu auto-pause.
  - **Unified `--cf-*` Cash-Flow Bars & Ledger**: `public/src/ui/cashFlowBars.js` (`computeCashFlowLayout`, `renderTwinCashFlowSvg`, `renderInlineSegmentedBarSvg`) drives paired Revenue vs. Costs bars across the sidebar and Quarterly Status Report using `--cf-{revenue,people,ai,tech,loss}` tokens (WCAG AA `>= 4.5:1` in Daylight & Dark Slate). Spend ledger tracks `agentSetup` and `hrShocks` across `quarterSpend`, `cumulativeSpend`, `RunSummary.spendBreakdown`, and `leaderboard.js` `SPEND_KEYS`.
  - **Pre-Q1 Kickoff, CEO Spotlight Tour & Explicit Play**: Start in `kickoff` with `$320k` cash, **2 starter Humans** (`Alice` `0.78×` `sec`, `Marcus` `0.76×` `infra`), and seeded starting traits (`42–58%`, sum `192–208`). Pure zero-DOM `tutorial.js` + `tourOverlay.js` (`#tour-layer`) run the **5-beat CEO Spotlight Tour** (`1/5`–`5/5`, including `Infra < 80%` disclosure in Step 1, `Tab` focus trapping, `ArrowLeft`/`ArrowRight`/`Escape`, and deduplicated wrap-up message; replayed via `💬 CEO Tips`). **Explicit Play**: `Space`/`1`/`2` only control speed while `running`; launching a quarter from `kickoff`/`quarterly_review` requires clicking `▶ 1x` / `▶▶ 2x` (with empty-plan confirmation modal), and `(1)`/`(2)`/`(Space)` key hints stay hidden during Kickoff/Review. Upgrades (20 nodes, `$35k–$135k`, indented prerequisite tree, built solely by Humans at `128` work-sec) are chosen exclusively during Kickoff & Reviews. Copy consistently uses **"Department Health"** / **"departments"**, canonical department/score names (**`Dev`**, **`Security`**, **`Infra`**, **`Support`**), and **"AI Bots"**.
  - **Economic Balance, Live Security & Anti-Exploit Valuation**: 4 uniform traits (`Dev`, `Security`, `Infra`, `Support`, `TRAIT_SCALE_PER_MONTH = 4.0`, `ProductFactor` `0.75–1.35`). Room crowding diminishing returns (`[1.0, 1.0, 0.80, 0.65, 0.50, 0.40]`). Correlated HR pricing (`10` balanced archetypes, refresh `$10k→$20k→$35k→$50k`). **AI Bots** (`0.34×–1.25×`, `$9.5k–$38k` setup, `$3.0k–$9.5k/mo`, `-0.85` to `-2.72 Sec/mo`, 1-month wind-down fee deducted from `monthOperatingProfit` via `monthBotWindDownFees`, immediate `checkImmediateDefeatConditions` on decommission). **Live Security**: scales standard incident cost/work (`0.75×` at `100%` to `2.0×` at `0%`, previewed live in incident modals; Blue Options stay `1.0×`), `<40%` bleeds Support (`-6.0/mo`), and `<20%` incurs `monthlySecurityDrag` up to **`$28k/mo`**. Quarterly targets: **`$45k / $72k / $93k / $170k`** (`baseMonthlyRevenue: 122000`, `Season X.XX×` in Quarterly `Rev Drivers:`). Final Victory Valuation floors at `$0` (`Math.max(0, endingCash + Math.max(0, annualizedRunRateProfit) * healthMultiplier)`). **Elastic OpEx is permanently retired.**
  - **50 True Dilemmas, Real-Time Alerts, Team Chat & Adaptive Audio**: `45s/month` timeline, **50 non-dominated incidents** (`12/12/13/13` across Q1–Q4; `10–13`/run; `1–3` Q2–Q4 poaching alerts), deterministic `(seed, incidentId)` standard-option shuffling (Blue Option pinned 3rd), auto-expire escalation (`1.25×` cost, `1.20×` work, `-3` extra KPI shock; `-4` trait on missed poaching), **real-time 20s pending alert countdown** (`TICK_DT / next.speed` at both `1×` and `2×`) + clickable alert toast, `Team Chat` with bottom-pinned Red Alerts + 100 unique ambient barks (`10s` real-time idle timer), CVD dash-matched Quarterly Trend legend swatches, Sidebar Health status glyphs (`●`/`▲`/`◆`), single-line capped `.drift-recap-row`, and **3-stem synchronized adaptive BGM** (`bgm-{calm,surge,crisis}.m4a`) with hidden-tab `AudioContext` suspend.
  - **Hardened Conference Server & Hybrid Leaderboard**: Zero-dependency Python 3 stdlib + SQLite WAL (`server.py`, `server/{app,db}.py`) with strict HTTP security headers, 64 KB chunked static streaming, weak `ETag`/`If-None-Match` `304`, post-resolve dotfile rejection, `LEADERBOARD_RATE_LIMIT_PER_MIN=120` shared-NAT default, exclusive `PUBLIC_ORIGIN`, loopback/private `TRUST_PROXY` peer check, multi-header rightmost `X-Forwarded-*` parsing, duplicate-`Origin` rejection, admin `DELETE` throttling (`5 / 300s`), `request_queue_size = 128`, 15s socket timeout + broken-pipe guard, clean JSON `503`/`408` DB/read error guards, and `HybridLeaderboardStore.retryRemoteUpload()` + `404`/`405`/`501` → `local_only` classification.
- **Target Form Factors**: Primary **`1280×800` laptop** and **`1024×768` / `1180×820` iPad landscape** (single `100dvh` surface, zero page scroll, `>= 48px` primary tap targets, `>= 44px` minimum floor). Optimized for personal devices (shared booth kiosk lockdown is out of scope).
- **Primary Audience**: Senior IT leaders, CISOs, CIOs, and non-technical tech executives playing an ~11–13 minute session.

---

## 2. Project Status: Release Ready

All planned implementation, balance tuning, modularization, security hardening, and polish work are complete and distilled into [`docs/CONTRACTS.md`](docs/CONTRACTS.md) (there is no active WIP plan). Keep `docs/CONTRACTS.md`, data packs, and tests synchronized whenever mechanics evolve.

---

## 3. Project-Specific Sources of Truth & New-Thread Boot

- **Architecture & Contracts**: [docs/CONTRACTS.md](docs/CONTRACTS.md) *(single source of truth for `GameState`, `sim.js`, `LeaderboardAdapter`, `AudioEngine`, server contracts, mini-ADRs, and JSON schemas)*
- **Design Proposal**: [docs/PROPOSAL.md](docs/PROPOSAL.md) *(original design rationale + evolution history)*
- **README / Release Guide**: [README.md](README.md)
- **Key Entry Points**:
  - Shell & Styles: `public/index.html`, `public/styles/tokens.css`, `public/styles/layout.css`
  - Simulation Engine (pure ES modules, zero DOM globals): `public/src/engine/{rng,state,economics,staff,incidents,sim}.js`
  - Services: `public/src/services/{leaderboard,audio}.js`
  - UI Modules: `public/src/main.js`, `public/src/ui/{shared,avatar,cashFlowBars,topStrip,floorplan,overlays,chatStream,profileCard,quarterTransition,keyboard,onboarding,tutorial,tourOverlay}.js`, `public/src/ui/modals/{modalShared,shellModals,staffingModals,incidentModal,reportModals}.js`
  - Data Packs: `public/src/data/{fiscalCalendar,upgrades,agents,candidates,incidents,barks}.json`
  - Assets & Generator: `scripts/generate_building_art.py` (pure Python 3 stdlib), `public/assets/building_{daylight,dark}.png` (`920×760`), and `public/assets/bgm-{calm,surge,crisis}.m4a` (zero-orphan-assets enforced in `tests/test_contracts.py`)
  - Server & Deployment: `server.py`, `server/{app,db}.py` (zero-dep Python 3 stdlib + SQLite WAL `/api/leaderboard` + hardened HTTP security headers), `Dockerfile`, `docker-compose.yml`, `deploy/Caddyfile`, `scripts/smoke_check.py`
  - Automated Tests: `python3 scripts/run_tests.py` unified zero-dep CLI gate running `tests/test_contracts.py` (`17`) + `tests/test_server.py` (`18`) = **`35/35` Python stdlib `unittest` tests**, plus `tests/runner.mjs` / `tests/runner.html` (**`119/119` ES module tests** across **8 suites**: `tests/{sim-core,economics,incidents,leaderboard,tutorial,timeline,cashflow,balance}.test.mjs` with `tests/{assert,loadData}.mjs`)

---

## 4. Project-Specific Verification Gate

Before finishing any change, run:

```bash
# Unified CLI test gate (35 Python contract/server tests + 119 ES module tests across 8 suites)
python3 scripts/run_tests.py

# Live TCP pre-deploy smoke check (headers, MIME, traversal defense, /api/health & /api/leaderboard)
python3 scripts/smoke_check.py

# Structural, JSON schema, PNG parity, CSP, WCAG & server tests only (35/35)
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
- **Zero Duplicate Chip Bar Invariant**: Each person/AI Bot is represented once inside the office with a directly clickable avatar and compact In-Room Profile Summary Card (never re-add a redundant bottom chip dock).
- **SoftwarePrinter Exclusion**: Never stage or commit `SoftwarePrinter/`.

---

## 5. Project-Specific Overrides

- **Visual System Strategy**: Default **Alpine Executive Daylight** (WCAG AA `>= 4.5:1`, glare-proof) with optional **Dark Slate** toggle inside `•••`.
- **Anti-Exploit Invariant**: Victory Valuation (`Math.max(0, endingCash + Math.max(0, annualizedRunRateProfit) * healthMultiplier)`) isolates one-time shocks (`1×` cash), weights all 4 quarters (`15%/20%/25%/40%`) minus burnout (`-0.08×`) and missed-quarter (`-0.08×`) penalties (early termination limited strictly to Insolvency `cash < -$50k` and Customer Collapse `Customers <= 0%`), enforces live Security scaling (`0.75×..2.0×`) + Trust/cash drags (`$28k/mo` max), caps transit burnout (`75%`), scales upgrade passives by room staffing, settles all Month-12 pending alerts before Victory, and charges 1-month bot wind-down fees against `monthOperatingProfit`.
- **Swarm & Headless Browser Workflow**:
  - Use **`/swarm` with `gemini-helium-high` (`Gemini Helium (High)`) workers** for multi-file implementation/verification tasks to maximize speed and keep cost down.
  - When running headless Vivaldi CDP on macOS, pass `--disable-vivaldi --headless=new --remote-allow-origins=*` so Vivaldi's shell extension doesn't stall headless page loads.
