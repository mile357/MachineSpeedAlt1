# Active Plan — Post-Review Polish, Hosting & Release Readiness

> **Ephemeral Working File (`docs/ACTIVE_PLAN.md`)**: Tracks remaining work synthesized from the **Original Phased Plan** (`docs/PROPOSAL.md`), **Adversarial Review Passes 1–3** (`docs/CONTRACTS.md` §6), and the **6-Panel Fresh-Eyes Holistic Review** (2026-12-20).
>
> **Closeout Rule (Distill & Delete)**: When all phases below ship, promote lasting invariants & architectural decisions into `docs/CONTRACTS.md` and **delete this file** (Git history is the immutable archive).

---

## 1. Goal & Scope
- **Outcome**: Take **Machine Speed** from its hardened client-side baseline (`834c047`, `15/15` Python meta-tests + `73/73` browser ES module tests) to a balanced, cleanly modular, server-hosted **Après Cyber** release played on attendees' own laptops and iPads.
- **Out of Scope**:
  - **Shared booth kiosk lockdown** (walk-away idle reset, context-menu/text-selection blocking, Guided Access, shared-device preference reset) — players run on their own devices against a server.
  - Heavy frontend frameworks, bundlers, or external CDN dependencies (strict zero-dependency static/stdlib stack remains invariant).

---

## 2. Key Decisions (Mini-ADRs)

- **2026-12-20 — Server-Hosted Personal Devices (Not Shared Kiosk)**: Optimize for attendees playing on their own laptops (`1280×800`+) and iPads (`1024×768` landscape) against a hosted server. *(Why: eliminates disruptive walk-away resets and kiosk escape hacks while keeping real browser security—exact CSP, zero XSS sinks, debug-gated frozen state, and hardened leaderboard—intact; Rejected: shared kiosk lockdown).*
- **2026-12-20 — Explicit Play + Empty-Plan Confirmation**: Keyboard shortcuts (`Space`/`1`/`2`) only control speed while `running`; launching a quarter from `kickoff` or `quarterly_review` requires clicking `▶ 1x` / `▶▶ 2x`, with a confirmation modal if the player hasn't hired or queued an upgrade yet. *(Why: prevents accidental Q1 starts during tutorial/planning; Rejected: silent keyboard start).*
- **2026-12-20 — Dead-Code Purge Before Structural Splits**: Removed 4.3MB of legacy assets (`public/assets/` now `43KB`), `petsViewport.js`, `initiatives.json`, `#tactical-banner`, unreachable defeat paths, and 34 unused CSS classes first (`834c047`), deferring mega-file modularization to Phase C. *(Why: minimizes regression risk while cutting deploy size by 99% and enforcing zero-orphan-assets in CI).*
- **2026-12-21 — Shared Conference Leaderboard (Python 3 stdlib + SQLite WAL)**: Build a tiny zero-dep Python 3 stdlib + SQLite WAL `/api/leaderboard` server for live Après Cyber conference competition with automatic graceful fallback to `LocalLeaderboardStore` when offline/static. *(Why: shared room energy outweighs casual spoof risk on a fun conference game; keeps zero-dep resilience).*
- **2026-12-21 — Phase A Before Phase C & Permanent Elastic OpEx Retirement**: Completed Phase A balance tuning, archetype calibration, and the CLI test gate before Phase C structural splits, and permanently retired Elastic OpEx (`TOGGLE_OPEX`, `cloud_bill_victim`, dormant state/data hooks). *(Why: Elastic OpEx was an overlapping mechanic that added dead-code drift; CLI test gate protects all future refactors).*

---

## 3. Master Execution Checklist (Dependency Order)

### Phase A — Economic Balance, Archetype Spread & CI Test Gate *(COMPLETE — 2026-12-21)*
- [x] **A1. Economic & Bot Competitiveness Tuning** (`public/src/data/{agents,fiscalCalendar,upgrades}.json`):
  - Re-ran 40-seed 7-strategy simulation matrix and tuned so `balanced` (`93%` / `$1.88M`) genuinely competes with `human_only` (`95%` / `$2.06M`), `no_upgrades` drops from `98%` / `$1.02M` to `48%` / `$0.16M`, and reckless `bot_spam` collapses (`0%`).
- [x] **A2. CIO Archetype Distribution & Elastic OpEx Retirement** (`public/src/engine/{economics,state,sim}.js`, `public/src/data/upgrades.json`, UI & services):
  - Calibrated all 6 Victory archetypes (`wartime_legend`, `over_engineered_bunker`, `agent_gambler`, `move_fast_breached`, `duct_tape_survivor`, `balanced_architect`) + 2 Defeat archetypes (`runway_burner`, `viral_meltdown`).
  - Permanently retired Elastic OpEx (`TOGGLE_OPEX`, `cloud_bill_victim`, `elasticOpex` data/state/spend hooks) and enforced absence in `tests/test_contracts.py`.
- [x] **A3. CI-Runnable Test Gate & Coverage Blind Spots** (`scripts/run_tests.py`, `tests/{loadData,runner,sim.test,balance.test}.mjs`, `tests/test_contracts.py`):
  - Added unified zero-dep CLI gate (`python3 scripts/run_tests.py`) running `16/16` Python meta-tests + `77/77` ES module tests via Node.js or macOS `jsc -m` (preserving browser `tests/runner.html`).
  - Added 12-seed 4-strategy balance bands, `dt`-chunking invariance (`1.0s` vs `10×0.1s` vs `60fps`), `AudioEngine` fake-`AudioContext` synthesis test, archetype/OpEx-retirement test, and `scripts/generate_building_art.py` PNG byte-parity meta-test.

### Phase B — Server Hosting, Security Headers & Shared Conference Leaderboard *(COMPLETE — 2026-12-21)*
- [x] **B1. Python 3 stdlib + SQLite WAL Conference Leaderboard Server** (`server.py`, `server/{app,db}.py`, `public/src/services/leaderboard.js`, `public/src/main.js`, `public/src/ui/overlays.js`, `public/styles/layout.css`):
  - Serves `public/` only with hardened HTTP security headers (`CSP` + `frame-ancestors 'none'`, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `COOP: same-origin`, `Permissions-Policy`, `no-store` APIs, HSTS on HTTPS/`ENABLE_HSTS=1`), path-traversal/dir-listing blocking, and graceful `SIGTERM` shutdown.
  - Implements `/api/health` and `/api/leaderboard` (`GET`/`POST`/`DELETE` admin-gated) with SQLite WAL + deterministic FD closing, `Origin`/`Content-Type`/size validation, NAT-friendly persistent rightmost-XFF rate limiting, random-seed isolation, sanitized optional attendee Callsign, and automatic client fallback to `LocalLeaderboardStore` via `HybridLeaderboardStore`.
- [x] **B2. Deployment Packaging, Docs & Automated Smoke Check** (`Dockerfile`, `docker-compose.yml`, `.dockerignore`, `deploy/Caddyfile`, `README.md`, `tests/test_server.py`, `scripts/smoke_check.py`):
  - Packaged non-root (`10001:10001`) Docker image + read-only Compose with named volume + Caddy HTTPS proxy example + three-tier hosting docs in `README.md`.
  - Added 7 adversarial HTTP/SQLite/security unit tests (`tests/test_server.py`), `HybridLeaderboardStore` tests (`tests/sim.test.mjs`), and `scripts/smoke_check.py` pre-deploy smoke verifier.

### Phase C — Code Clarity & Architectural Modularization *(COMPLETE — 2026-12-21)*
- [x] **C1. Break Lateral UI Coupling (`overlays → floorplan → topStrip`)**:
  - Extracted `public/src/ui/shared.js` (`svgEl`, `makeEl`, `setText`, `SVG_NS`, `formatMoney`, `formatTraitRate`, `DEPTS`/`DEPT_NAMES`/`DEPT_SHORT`/`DEPT_FULL`/`DEPT_LABEL`, `ROOM_CAPACITY` from engine, `getRoomOccupancy`, `getUnitSkill`, `classifyKpi`/`classifyVital`, `VITAL_DEFS`/`OPS_META`) and `public/src/ui/avatar.js` (`renderUnitAvatarSvg`/`createUnitAvatarSvg`, `getHumanAppearance`, `drawPixelBot`, `drawPixelHuman`). Zero cross-view imports across `floorplan.js`, `overlays.js`, and `topStrip.js`.
- [x] **C2. Deduplicate Restart Sequences & Break Up `main.js` `boot()`**:
  - Collapsed all 4 reset paths (`applySeed`, `report.onRestart`, `overlays.onRestart`, idle reset) into one `startNewRun({ seed, startGame, seedSource, resetTutorialEnabled, customSeedNotice })`.
  - Extracted `public/src/ui/chatStream.js`, `public/src/ui/profileCard.js`, `public/src/ui/quarterTransition.js`, and `public/src/ui/keyboard.js` (with `tests/test_contracts.py` hotkey guards pointed cleanly at `keyboard.js`).
- [x] **C3. Decompose `floorplan.js`, `overlays.js`, and `topStrip.js`**:
  - Split `floorplan.js` `update()` into dedicated layer renderers (`renderPetsPenLayer`, `renderReviewPicksLayer`, `renderRoomChromeLayer`, `renderDropZonesLayer`, `renderActorsLayer`, `renderActiveEventBarsLayer`, `renderCueLayer`) and replaced scattered `darkTheme` hex ternaries with a central `PALETTE[theme]` map.
  - Split `overlays.js` (`1,460L → 250L`) into 5 focused modules under `public/src/ui/modals/` (`modalShared`, `shellModals`, `staffingModals`, `incidentModal`, `reportModals`), importing `getSecurityIncidentMultiplier` from `engine/economics.js` and balance constants (`STARTING_CASH`, `ALERT_TIMEOUT_SEC`, `POACHING_MISSED_TRAIT_HIT`, `MISSED_QUARTER_HEALTH_PENALTY`, `HUMAN_SKILL_GROWTH_PER_MONTH`, `UPGRADE_QUARTER_WORK`, `UPGRADE_STAFFING_THRESHOLD`, `HR_REFRESH_FEE`) from engine/data.
  - Added `setText`/`setAttr` no-op diffing in `topStrip.js` + `item.month` in chat `memoKey`, and dirty-flagged `renderAll()` in `main.js`.
- [x] **C4. Modularize Engine Helpers & Split `tests/sim.test.mjs`**:
  - Extracted `spendCash(state, category, amount, opts)` and `makeStaffUnit(state, opts)` in `state.js` (adopted across `sim.js`, `staff.js`, `incidents.js`); modularized `sim.js` `dispatch()` into `ACTION_HANDLERS` functions with shared `guardNotOver()`.
  - Renamed mutating `computeRoomDynamics` → `updateRoomDynamics` (`economics.js`); kept `HIRE_STAFF` & `DEPLOY_AND_RESUME` intact via clean handlers for contract/test parity.
  - Split `tests/sim.test.mjs` into 5 domain suites (`tests/{sim-core,economics,incidents,leaderboard,tutorial}.test.mjs`), keeping `tests/runner.mjs` & `tests/runner.html` green (`78/78`).

### Phase D — Live Human Playtesting & Pre-Event Dress Rehearsal
- [ ] **D1. 20–30 Minute Live Human Walkthrough** (Laptop `1280×800` + iPad landscape `1024×768`, Daylight & Dark Slate):
  - Validate real-world pacing (~11–13 min at `1×`), CEO tutorial comprehension, alert urgency when muted, audio balance when unmuted, and readability under conference lighting.
- [ ] **D2. Live Server Smoke Verification**:
  - Run full end-to-end playthrough against the deployed server (verify zero console errors, zero CSP violations, clean `100dvh` zero-scroll layout, leaderboard persistence).

---

## 4. Open Questions / Decisions Needed
- *(All Phase A & B architectural decisions resolved on 2026-12-21: Shared Python 3 stdlib + SQLite WAL leaderboard with local fallback, Phase A before Phase C, Elastic OpEx permanently retired.)*

---

## 5. Execution Log (Append-Only)

### 2026-12-21 — Phase C Complete (UI/Engine Modularization & Domain Test Split)
- **Completed**:
  - **C1**: Extracted `public/src/ui/shared.js` and `public/src/ui/avatar.js`, removing all lateral view imports (`overlays → floorplan → topStrip`).
  - **C2**: Unified all 4 restart flows in `public/src/main.js` into `startNewRun()` and extracted `chatStream.js`, `profileCard.js`, `quarterTransition.js`, and `keyboard.js` (updating `tests/test_contracts.py` hotkey guards to target `keyboard.js`).
  - **C3**: Decomposed `floorplan.js` into dedicated layer renderers with a central `PALETTE[theme]` map; split `overlays.js` (`1,460L → 250L`) into 5 focused modules under `public/src/ui/modals/` reading live security/balance constants from engine exports; added `setText`/`setAttr` no-op diffing + `item.month` chat key in `topStrip.js`; dirty-flagged `renderAll()` in `main.js`.
  - **C4**: Extracted `spendCash()` and `makeStaffUnit()` in `state.js`, renamed `computeRoomDynamics` → `updateRoomDynamics` in `economics.js`, decomposed `sim.js` `dispatch()` into `ACTION_HANDLERS` with shared `guardNotOver()`, and split `tests/sim.test.mjs` into 5 domain suites (`sim-core`, `economics`, `incidents`, `leaderboard`, `tutorial`) via `tests/runner.mjs`.
  - **Verification**: `23/23` Python tests PASS (`16` contract/meta + `7` server/SQLite/security), `78/78` ES module tests PASS, and `jsc -m` ES module import/binding verification across all 25 production JS modules PASS (`smoke_check.py` live TCP bind skipped inside sandbox; covered by `test_server.py`).
- **Next Action**: Review/commit Phase C, then run **Phase D** (20–30 min live human playtest & dress rehearsal).
- **Blockers / Notes**: Working tree uncommitted for Builder review.

### 2026-12-21 — Phase B Complete (Python Stdlib + SQLite WAL Conference Server, Hybrid Leaderboard & Deploy Packaging)
- **Completed**:
  - Built `server.py` + `server/{app,db}.py` (zero-dep Python 3 stdlib + SQLite WAL, hardened HTTP security headers, same-origin CSRF checks, `TRUST_PROXY` rightmost-XFF rate limiting, random-seed isolation, optional admin reset).
  - Wired `HybridLeaderboardStore`, optional sanitized Callsign input, and live `Conference Top 10` / `This Device` leaderboard switcher with graceful static/offline fallback.
  - Added non-root `Dockerfile`, hardened `docker-compose.yml`, `.dockerignore`, `deploy/Caddyfile`, three-tier deployment docs in `README.md`, `tests/test_server.py`, and `scripts/smoke_check.py`.
  - **Verification**: `23/23` Python tests (`16` contract/meta + `7` server/SQLite/security) PASS, `78/78` ES module tests PASS, and live TCP `python3 scripts/smoke_check.py` PASS.
- **Next Action**: Review/commit Phase B, then proceed to **Phase C** (code clarity & modularization) or **Phase D** (live human playtest & dress rehearsal).
- **Blockers / Notes**: Working tree uncommitted for Builder review.

### 2026-12-21 — Phase A Complete (Balance, Archetypes, Elastic OpEx Retirement & CLI Test Gate)
- **Completed**:
  - Retired Elastic OpEx permanently across `upgrades.json`, `state.js`, `economics.js`, `sim.js`, `topStrip.js`, `overlays.js`, `layout.css`, `main.js`, `leaderboard.js`, `test_contracts.py`, and `CONTRACTS.md`.
  - Calibrated `fiscalCalendar.json`, `upgrades.json`, and `agents.json` across 40-seed 7-strategy sweeps (`balanced` `93%` / `$1.88M` rivals `human_only` `95%` / `$2.06M`; `no_upgrades` `48%` / `$0.16M`; reckless `bot_spam` `0%`).
  - Rebalanced `classifyCioArchetype` across 6 Victory + 2 Defeat archetypes (replacing `cloud_bill_victim` with `duct_tape_survivor`).
  - Added unified zero-dep CLI test runner (`scripts/run_tests.py`, `tests/loadData.mjs`, dual Browser/Node/`jsc` `tests/runner.mjs`), `dt`-chunking invariance, `AudioEngine` fake-`AudioContext`, multi-strategy balance bands, and `generate_building_art.py` PNG parity meta-test (`16/16` Python + `77/77` JS tests passing in ~2.8s).
- **Next Action**: Begin **Phase B** (Python 3 stdlib + SQLite WAL conference leaderboard server, HTTP security headers, Docker/deploy docs & pre-deploy smoke check) upon Builder go-ahead.
- **Blockers / Notes**: Working tree uncommitted for Builder review.

### 2026-12-20 — Fresh-Eyes 6-Panel Review, P1s, Non-Kiosk P2s & Dead-Code Purge
- **Completed**:
  - Ran 6-panel read-only Fresh-Eyes Holistic Review (Architecture, Security, Code Quality, Design/UX, Persona Simulation, Game Balance & Data Integrity).
  - **`ed56878` (P1s + Explicit Play)**: Fixed global hotkey guards, required explicit Play click from planning phases with a no-hire/no-upgrade confirmation modal, fixed Dark Slate & dual-`clipPath` Upgrade Bar WCAG AA contrast (+ real Light/Dark meta-test), raised touch targets to `>= 44px` with Profile Card clamping, added SVG drop-zone/upgrade-bar keyboard nav, and removed `new Date()` from pure engine `getRunSummary`.
  - **`d8188d3` (Non-Kiosk P2s)**: Fixed Month-12 deferred-alert seam rot, wired `Auto-Resume Incidents` (default `true`), fixed 4 `incidents.json` `affectedTraits` (+ parity meta-test), live Blue-option unlock, per-slot incident RNG streams, float build/crisis progress, monotonic AI agent naming, M12 bot wind-down operating-profit deduction, hardened CSP exact-allowlist + JS XSS sink-ban meta-tests, `--bind 127.0.0.1` doc enforcement, `rAF` crash guard, debug-gated frozen `__MACHINE_SPEED__`, victory-first/identity-ranked/quota-safe leaderboard with `seedSource` tagging, cached SVG actor `<g>` nodes, modal `aria-labelledby`/`inert`/focus restore, trend-line dash patterns, alert toast/pulse, crisis bark pause, mid-run HR/AI Lab auto-pause, 2-tap confirms on Decommission & Restart, Q4 Conference pill fix, and restored `docs/CONTRACTS.md` §4.2 + `RunSummary` schema.
  - **`834c047` (Dead-Code & Legacy-Asset Purge)**: Removed 13 legacy assets (`4.3MB → 43KB`), `petsViewport.js`, `initiatives.json`, `#tactical-banner`, `activeHazard`, unreachable defeat paths, 34 unused CSS selectors, and 10 unused tokens (`+33 / -903` lines); added zero-orphan-assets meta-test.
  - **Baseline Verification**: `15/15` Python `unittest` PASS, `73/73` browser ES module tests PASS (`tests/runner.html`), and live headless Vivaldi `1280×800` & `1024×768` checks PASS.
- **Next Action**: Confirm decisions on §4 (Shared Leaderboard vs. Static-Only, Phase A balance tuning vs. Phase C refactors first) and begin Phase A or Phase B.
- **Blockers / Notes**: None. Working tree clean at `834c047` (prior to adding `docs/ACTIVE_PLAN.md` and syncing docs).

---

## 6. Closeout Distillation Checklist *(Run Before Deleting)*
- [ ] Lasting schemas, APIs, and key "why" decisions promoted to `docs/CONTRACTS.md`.
- [ ] All automated tests (`python3 -m unittest discover -s tests -v` and `tests/runner.html`) and live viewport checks passing.
- [ ] Delete `docs/ACTIVE_PLAN.md` once all phases are verified and accepted.
