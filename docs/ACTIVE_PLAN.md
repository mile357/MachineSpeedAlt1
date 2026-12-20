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

---

## 3. Master Execution Checklist (Dependency Order)

### Phase A — Economic Balance, Archetype Spread & CI Test Gate
- [ ] **A1. Economic & Bot Competitiveness Tuning** (`public/src/data/agents.json`, `public/src/engine/economics.js`):
  - Re-run 40-seed 4-strategy simulation matrix (`human_only`, `balanced`, `no_upgrades`, `bot_spam`) and tune so:
    - `no_upgrades` does not win 85% while missing ~2.8 quarters (currently `34/40`, avg `$862k`).
    - Mixed `balanced` (humans + AI bots) is genuinely competitive with pure `human_only` (currently `$1.88M` / `87.5%` vs. `$2.33M` / `100%`) by modestly tuning bot `aiRiskPerMonth` or compute/setup cost.
- [ ] **A2. CIO Archetype Distribution & Cleanup** (`public/src/engine/economics.js`):
  - Adjust `wartime_legend` and `move_fast_breached` thresholds so victories don't collapse ~97% into `balanced_architect`.
  - Retire or gate unreachable `cloud_bill_victim` archetype while Elastic OpEx remains excluded from the UI (or decide whether Elastic OpEx is permanently retired).
- [ ] **A3. CI-Runnable Test Gate & Coverage Blind Spots** (`tests/runner.mjs`, `tests/balance.test.mjs`, `tests/sim.test.mjs`, `tests/test_contracts.py`):
  - Make `tests/runner.mjs` (or a dedicated zero-dep script) runnable cleanly from CLI with exit codes (adding Node `fs/promises` fallback alongside browser `fetch`, or standardizing a deterministic headless runner script).
  - Add multi-strategy balance bands (`human_only`, `balanced`, `no_upgrades`, `bot_spam`) to `tests/balance.test.mjs`.
  - Add `dt`-chunking invariance test (`step(1.0)` vs. `10×0.1` vs. `16ms` frames), `AudioEngine` fake-`AudioContext` test, and `scripts/generate_building_art.py` output-parity meta-test.

### Phase B — Server Hosting, Security Headers & Optional Shared Leaderboard
- [ ] **B1. Decide Hosting Mode (Static-Only vs. Shared Conference Leaderboard)** *(see Open Questions §4)*:
  - **Option 1 (Static Deploy)**: Package clean Nginx/Caddy/Docker config serving **only `public/`** with hardened HTTP security headers (`Content-Security-Policy` including `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), screen-wake-lock=(self)`, `Cache-Control: no-cache` on HTML/JS/JSON, HSTS over HTTPS).
  - **Option 2 (Python 3 stdlib + SQLite WAL Leaderboard Server)**: Serve `public/` plus a minimal `/api/leaderboard` endpoint implementing `LeaderboardAdapter` (`docs/CONTRACTS.md` §4.2) with server-side schema/bounds validation, `seedSource` separation (random vs. custom), optional attendee display handle (strict length/charset validation, zero PII), rate limiting, and `TRUST_PROXY` / `Origin` checks per `SoftwarePrinter/playbooks/python-sqlite-docker.md`.
- [ ] **B2. Deployment Docs & Smoke Check**:
  - Add concise production hosting instructions and an automated pre-deploy smoke check verifying HTTP headers, MIME types (`text/javascript` for `.js`), and zero console/CSP errors.

### Phase C — Code Clarity & Architectural Modularization *(Tier-2 #2–#8)*
- [ ] **C1. Break Lateral UI Coupling (`overlays → floorplan → topStrip`)**:
  - Extract `public/src/ui/shared.js` (`svgEl`, `el`, `makeEl`, `SVG_NS`, `formatMoney`, `DEPT_NAMES`/`DEPT_SHORT`/`DEPT_FULL`, `ROOM_CAPACITY` import from engine, `getRoomOccupancy`, `classifyKpi`/`classifyVital`, shared KPI definitions).
  - Extract `public/src/ui/avatar.js` (`createUnitAvatarSvg`, `getHumanAppearance`) so `floorplan.js`, `overlays.js`, and `topStrip.js` have zero cross-view imports.
- [ ] **C2. Deduplicate Restart Sequences & Break Up `main.js` `boot()` (`1,662L`)**:
  - Collapse all 4 reset paths (`applySeed`, `report.onRestart`, `overlays.onRestart`, idle reset) into one `startNewRun({ seed, startGame })`.
  - Extract `public/src/ui/chatStream.js`, `public/src/ui/profileCard.js`, `public/src/ui/quarterTransition.js`, and `public/src/ui/keyboard.js`.
- [ ] **C3. Decompose `floorplan.js` (`1,461L`), `overlays.js` (`1,369L`), and `topStrip.js` (`757L`)**:
  - Split `floorplan.js` `update()` into dedicated layer renderers and replace scattered `darkTheme ? '#..' : '#..'` hex ternaries with a central `PALETTE[theme]` map.
  - Split `overlays.js` modals into focused helpers/files, import `getSecurityIncidentMultiplier` from `engine/economics.js`, and read balance constants (`0.08×`, `-4`, `20s`, `$320k`) from engine/data rather than hardcoded strings.
  - Add `setText(el, val)` no-op diffing in `topStrip.js` + include `item.month` in chat `memoKey`; dirty-flag `renderAll()` in `main.js`.
- [ ] **C4. Modularize Engine Helpers & Split `tests/sim.test.mjs` (`2,913L`)**:
  - Extract `spendCash(state, category, amount)` and `makeStaffUnit()` helpers; modularize `sim.js` `dispatch()` (`639L` switch) into action handlers with shared `guardNotOver()`.
  - Rename mutating `computeRoomDynamics` → `updateRoomDynamics` (`economics.js`); decide whether to retire legacy test-only actions (`DEPLOY_AND_RESUME`, `HIRE_STAFF`, `TOGGLE_OPEX`).
  - Split `tests/sim.test.mjs` by domain (`sim-core`, `incidents`, `economics`, `leaderboard`, `tutorial`).

### Phase D — Live Human Playtesting & Pre-Event Dress Rehearsal
- [ ] **D1. 20–30 Minute Live Human Walkthrough** (Laptop `1280×800` + iPad landscape `1024×768`, Daylight & Dark Slate):
  - Validate real-world pacing (~11–13 min at `1×`), CEO tutorial comprehension, alert urgency when muted, audio balance when unmuted, and readability under conference lighting.
- [ ] **D2. Live Server Smoke Verification**:
  - Run full end-to-end playthrough against the deployed server (verify zero console errors, zero CSP violations, clean `100dvh` zero-scroll layout, leaderboard persistence).

---

## 4. Open Questions / Decisions Needed in Next Thread
1. **Shared Conference Leaderboard (Phase B1)**: Stick with static-only hosting (local browser leaderboard + shareable CIO Report Card screenshot), or add a tiny Python 3 stdlib + SQLite WAL `/api/leaderboard` server so attendees on their own computers compete on a shared conference leaderboard?
2. **Economic Balance Priority (Phase A1/A2)**: Tune `no_upgrades` win rate, AI bot viability, and archetype spread *before* structural refactors (recommended), or playtest current balance live first?
3. **Elastic OpEx Disposition (Phase A2/C4)**: Keep Elastic OpEx engine hooks dormant for a possible future return, or permanently remove `TOGGLE_OPEX` / `cloud_bill_victim` to simplify the engine?

---

## 5. Execution Log (Append-Only)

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
