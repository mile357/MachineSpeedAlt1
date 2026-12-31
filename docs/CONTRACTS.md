# Machine Speed — Architecture & Schema Contracts

> **Single Source of Truth** for all simulation modules, UI modules, services, data packs, and automated tests.
> Every module communicates strictly across these contracts. Do not invent ad-hoc field names or reach across module internals.
>
> **Final Release Baseline (2026-12-31 — `35/35` Python + `119/119` ES Module Tests)**:
> All post-review polish, balance calibration, server/security hardening, modularization, CEO Spotlight Tour, unified `--cf-*` cash-flow bars, 3-band top-bar FY26 Profit Timeline, unobstructed Pause UX, and adaptive 3-stem BGM are complete (prior working plan distilled & retired).
>
> **3-Band Top-Bar FY26 Profit Timeline, Unobstructed Pause UX & Unified `--cf-*` Cash-Flow Bars (2026-12-22)**:
> 1. **3-Band Top-Bar FY26 Profit Timeline (`#profit-timeline-host`, `#timeline-popover`)**: Wide top-bar SVG roadmap driven by `GameState.timelineEvents[]` (`{ id, kind, month, monthProgress, x, label, tone, icon }`) and three pure zero-DOM helpers in `public/src/ui/topStrip.js`: `splitProfitSegments`, `clusterTimelineFlags`, and `buildTimelineHitColumns`. Renders a `$0` baseline label, CVD-distinguished dashed negative profit segments, smooth in-month projection `t.monthActualProfit + flow * (1 - mp)`, and unified full-height `44×60px` horizontal hit columns with combined milestone+event popovers.
> 2. **Unobstructed Pause UX, Telemetry & Focus/Touch Ergonomics**: Replaced the old `36px` amber top banner and retired Kickoff reply bar (`#tutorial-reply-bar` pruned) with the unobstructed header timeline, fixed `116×56px` `#office-brand` pause badge, 3px `.building-wrap.is-paused` frame (with Dark Slate Crimson `.is-alert-pause` override), frozen ambient CSS animations while paused, unified sidebar `.speed-dock` pause cap, Conference Room `💬 CEO Tips` replay in Kickoff (posting one deduplicated cheat-sheet wrap-up), and global `•••` menu auto-pause. Added HR/AI Lab top-wall telemetry pills (`Builds Tech · +Skill`), HR refresh highlight (`getUnmatchedVacantDepts` in `staffingModals.js`), indented prerequisite upgrade tree, compact 3-column iPad HR grid, non-occluding bottom-edge bar hit areas (`floorplan.js`), `>=58`-unit support-room `role="button"` hit rects, modal/tour `Tab` focus trapping + focus restoration (`keyboard.js`, `profileCard.js`, `topStrip.js`), and hidden `(1)`/`(2)`/`(Space)` key hints during Kickoff/Review (preserving Explicit Play).
> 3. **Unified `--cf-*` Cash-Flow Bars (`public/src/ui/cashFlowBars.js`)**: Pure zero-DOM `computeCashFlowLayout` plus CSP-safe SVG renderers `renderTwinCashFlowSvg` and `renderInlineSegmentedBarSvg`, styled strictly via `--cf-revenue`, `--cf-people`, `--cf-ai`, `--cf-tech`, and `--cf-loss` tokens (Light & Dark Slate WCAG AA `>= 4.5:1` enforced in `tests/test_contracts.py`).
>
> **Diegetic CEO Spotlight Tour & Department/AI Bot Terminology (2026-12-22)**:
> 1. **5-Beat CEO Spotlight Tour (`public/src/ui/tutorial.js` + `public/src/ui/tourOverlay.js`)**: Replaced the expanded Kickoff Team Chat onboarding with a hybrid **SVG even-odd cutout scrim + DOM executive CEO speech card** (`#tour-layer`, outside `.office-stage` and `#quarterly-sidebar` so both can be marked `inert` while active). Steps `1/5`–`5/5` highlight Departments + Cash/Health, HR Office, AI Lab, the 4 `+ Upgrade` pills, and the `▶ 1x`/`▶▶ 2x` speed cluster with `← Back` / `Next →` / `Skip Tour` (`ArrowLeft`/`ArrowRight`/`Escape` in `keyboard.js`). Finishing or skipping posts a single deduplicated CEO cheat-sheet message to Team Chat (`getKickoffWrapUpMessage`), and `💬 CEO Tips` replays the Spotlight Tour from Beat 1.
> 2. **Zero-Inline-Style & Consistent Terminology**: Strictly zero inline `style=` / `setAttribute('style', ...)` / `innerHTML`. User-facing copy consistently uses **"Department Health"** / **"departments"** and **"AI Bots"** across HUD, modals, profile cards, coaching, and Team Chat.
>
> **Diegetic CEO Tutorial in Team Chat (2026-12-20)**:
> 1. **Zero-DOM Tutorial State Machine (`public/src/ui/tutorial.js`)**: Replaced the static Kickoff briefing modal with a pure zero-DOM ES module driving conversational **CEO** coaching inside **Team Chat** (`senderKind: 'ceo'`, `isTutorial: true`, `tone: 'tutorial'`, `data-testid="chat-tutorial-msg"`, Cobalt accent styling, `badge` pill) paired with a subtle 2-note **`'tutorial'`** Web Audio chime (`AUDIO_EVENTS` now has 11 events).
> 2. **Title & Settings Controls**: Added the **`Show Tutorial Messages`** checkbox (`data-testid="chk-show-tutorial"`, default ON) on the Title screen and a matching **`CEO Tutorial Tips`** toggle (`data-testid="menu-tutorial"`) in the `•••` menu. Disabling tips gates Kickoff beats, first-alert/first-poaching auto-pause coaching, quarterly review reminders, and in-office `onboarding.js` cues (`resolveActiveCue(state, { tutorialEnabled: false })`). `resetTutorialForRun` clears per-run flags while preserving `enabled`.
> 3. **Legacy Kickoff Reply Bar (Pruned)**: `#tutorial-reply-bar` has been removed. `getKickoffPromptState` sets `expandTeamChat: false`, `showReplyBar: false`, and `showSpotlight: true` so the sidebar maintains stable coordinates while the 5-beat Spotlight Tour handles stepping and Conference Room `💬 CEO Tips` (`data-testid="btn-replay-tutorial"`) replays it.
> 4. **First-Alert / First-Poaching Silent Auto-Pause & `resumeSpeed`**: The first standard incident (`first_incident`, `ALERT TIP`) and first poaching alert (`first_poaching`, `POACHING TIP`) silently auto-pause the clock (preserving `ui.lastRunSpeed`, including `2×`) and post a Cobalt CEO tip after a `360ms` chime delay. `OPEN_ALERT` accepts an optional `resumeSpeed` field so opening an alert while paused restores `2×` (falling back to `1×` when omitted).
> 5. **Quarterly Upgrade Reminders**: Dismissing the Q1 Board Status Report triggers a full `UPGRADE TIP` (`nextQuarter = 2`, `120ms` chime delay), deduplicated within that review window; Q2/Q3 reviews emit concise `Q3 TIP` / `Q4 TIP` reminders.
>
> **Team Chat, Bottom-Pinned Alerts & Ambient Idle Barks (2026-12-19)**:
> 1. **Team Chat (renamed from Live Office Feed)**: The right-hand sidebar feed is now **Team Chat** (`data-testid="team-chat-title"` / `data-testid="team-chat-list"`), displaying Slack-style chronological chat rows (oldest → newest at the bottom, auto-scrolling to the newest message whenever a chat is added).
> 2. **Bottom-Pinned Red Alerts**: Active `pendingAlerts` (`data-testid="pending-alerts-list"`) pin to the **bottom** of the Team Chat card directly above the Pause / Speed controls so urgent alerts stay anchored next to the player's action controls while chat scrolls cleanly above them.
> 3. **Enriched `memoLog` Entries & Action/Config Chats**: `MAX_MEMO_LOG = 40` with monotonic `state.nextMemoSeq` guaranteeing unique IDs (`memo_${simTick}_${nextMemoSeq}`) even within the same tick. Entries carry `{ id, month, text, tone, sender, senderKind, isAlertNotice, isBark }`. Every movement (`MOVE_STAFF` instant/queued/cancelled/dispatched — no duplicate chat on normal arrival), hire, refresh, bot deploy/decommission/drift, upgrade queue/complete, alert/incident/poaching event, burnout resignation, and UI settings/speed toggle posts a conversational chat message.
> 4. **100-Bark Ambient Pack & Real-Time 10s Idle Timer**: `public/src/data/barks.json` supplies **100 unique ambient barks** (`human` / `agent` / `office` voices, `<= 115` chars). In `main.js`, a UI-only wall-clock timer (`BARK_INTERVAL_SEC = 10.0`, **decoupled from `state.speed` and `state.rngState`**) fires a non-repeating shuffled bark whenever `phase === 'running' && speed > 0` and chat has been quiet for 10 real seconds (skipping `agent` barks when no bots are active).
>
> **Gameplay Refinements Iteration 7 (2026-12-19 — Adversarial Hardening Pass 3: 50 True-Dilemma Incidents, Tightened Variance, Auto-Expire Escalation, Peak-Skill Poaching & Specify Seed)**:
> 1. **50-Incident True-Dilemma Catalog (`incidents.json`)**: Expanded from 20 to **50 distinct quarter-specific incidents** (`12` Q1, `12` Q2, `13` Q3, `13` Q4 across all 6 categories; Q1 Blue Options strictly root upgrades `requires: []`). All 50 are rebalanced into non-dominated dilemmas (Cash vs. Ops/Work, Trait vs. Trait, or Short-Term Shock vs. Long-Term Drain).
> 2. **Tightened (Not Eliminated) Seed Variance**: Incident scheduling draws from `QUARTER_INCIDENT_RANGES` (`Q1: 1–2`, `Q2: 2–3`, `Q3: 3–4`, `Q4: 3–4`) clamped to `MIN_INCIDENTS_PER_RUN (10) .. MAX_INCIDENTS_PER_RUN (13)` (bumping Q4 `3 → 4` if raw total is `9`). Poaching emits `MIN_POACHING_PER_RUN (1) .. MAX_POACHING_PER_RUN (3)` alerts across Q2–Q4 (`25% / 50% / 25%`, never `0`). Starting KPIs roll via `rollStartingKpis` in `[42, 58]` with a budget sum in `[192, 208]`.
> 3. **Engine-Synthesized Auto-Expire Escalation**: Unanswered standard alerts (20s timeout or Month-12 expiry) execute `buildAutoExpiredOption(alert)` (`AUTO_EXPIRE_COST_MULT = 1.25`, `AUTO_EXPIRE_WORK_MULT = 1.20`, `AUTO_EXPIRE_EXTRA_KPI_HIT = -3`) so ignoring any alert is strictly worse than **both** clickable options. Missed poaching alerts apply `POACHING_MISSED_TRAIT_HIT = -4` to the departed human's room trait (explicit `Let Walk` stays a clean handoff).
> 4. **Deterministic Standard-Option Shuffling**: `buildPendingAlert` deterministically shuffles the 2 standard options by `normalizeSeed(\`${state.seed}:${incidentDef.id}:opt_order\`)` without mutating `state.rngState`, pinning the Blue Option at slot #3 (index `2`).
> 5. **Peak-Skill Poaching Targeting & Non-Overlapping Alert Queue**: `checkScheduledPoaching` sorts eligible humans by peak single-room skill (longest tenure tiebreak, then active-room skill, then ID) and picks deterministically from the top 2 so specialists are targeted over lower-peak generalists. `planPoachingSchedule` prefers quieter months away from scheduled incidents, and at runtime `checkScheduledIncidents` / `checkScheduledPoaching` never overlap alerts in `pendingAlerts` (and poaching politely defers while staff are actively clearing a room crisis, except past the Month-12 cutoff).
> 6. **Random Seed on Reload, `?seed=` & Specify Seed UI**: Page reload generates a fresh 8-digit random seed (unless `?seed=<digits>` is present). A `Specify Seed` button & compact numeric modal on the Title screen and `•••` menu load an exact FY26 seed straight into Kickoff (ignoring `Space`/`1`/`2` shortcuts inside `<input>`/`<textarea>`).
> 7. **UX Polish (Unobstructed Pause Frame, Quick Speed Start, Poaching Profile & KPI Trend Chart)**: Unobstructed top-bar timeline paired with a fixed `116×56px` `#office-brand` pause badge, 3px `.building-wrap.is-paused` frame (Crimson `.is-alert-pause` override), and unified sidebar `.speed-dock` pause cap; bottom-right `▶ 1x` / `▶▶ 2x` buttons start quarters from planning floors (`Space` controls speed while `running`); embedded target teammate profile card inside Poaching modals; and compact 2-panel Quarterly Status Report (`Department Scores Over Time` trend line graph driven by `state.kpiHistory` with CVD dash-matched legend swatches + `Q# P&L vs Revenue` twin paired bars with `Season X.XX×` in `Rev Drivers:` and single-line capped `.drift-recap-row`) revealing the full Conference Room.
>
> **Gameplay Refinements Iteration 6 (2026-12-19 — Adversarial Hardening Pass 2: Core Economic Balance)**:
> 1. **4-Tier AI Bot Economics, Wind-Down Fee & `SKILL_MIN` Floor Fix**: Rebalanced `agents.json` across `0.45–1.22×` (`$8.5k/$2.2k` to `$40k/$8.0k`, Security drag `0.6..2.9/mo`). `DECOMMISSION_AGENT` charges a 1-month compute termination fee against `cash`, `monthActualProfit` (NOT `monthOperatingProfit`), and `agentCompute` spend. Fixed quarterly drift bounce bug so a bot already at `SKILL_MIN (0.15)` receiving negative drift stays cleanly at `0.15`.
> 2. **Room Crowding Diminishing Returns (`ROOM_CROWDING_WEIGHTS`)**: `applyCrowdingCurve` sorts stationed room outputs descending and applies `[1.0, 1.0, 0.80, 0.65, 0.50, 0.40]` so adding a weaker unit never hurts the strongest lead. Applies uniformly to `roomMultipliers`, `roomHumanMultipliers`, and active-event clearance speed; `state.roomCrowdingActive[dept]` flags rooms with `>= 3` stationed units.
> 3. **Crisis-Paused Upgrade Construction**: Active room crises (`dept.activeEvent`) pause upgrade construction (`status: 'paused'`, `pausedReason: 'active_event'`, `currentSpeed: 0`, `progressSec` frozen) until cleared, resuming automatically when the crisis resolves.
> 4. **Correlated HR Pricing, Balanced Archetypes & Escalating Refresh Fee**: Expanded `candidates.json` to 10 archetypes (2 each for `dev`, `sec`, `infra`, `cx`, `generalist`). Candidate `hireFee` and `monthlySalary` correlate 80/20 with normalized skill (generalists averaged; specialists 65/35 weighted). `REFRESH_CANDIDATES` escalates along `HR_REFRESH_FEE_STEPS` (`$10k → $20k → $35k → $50k`) via `hr.refreshesThisQuarter`, resetting to `$10k` at each quarter rollover.
> 5. **Missed-Quarter Health Penalty & Calibrated FY26 Targets**: Every missed quarter increments `state.missedQuartersTotal` and permanently subtracts `0.08×` (`MISSED_QUARTER_HEALTH_PENALTY`) from `computeWeightedHealthMultiplier` (missing consecutive quarters no longer terminates runs early — only Insolvency and Customer Collapse end a run early). Compressed `ProductFactor` to `0.75..1.35`, gave Security capex upgrades meaningful enterprise revenue payoffs (`+18%` total across 4 upgrades), trimmed leaked non-Security `securityPostureMonthlyDelta` to `+2.0` total, and calibrated FY26 profit targets to `$60k/$90k/$108k/$195k`.
>
> **Gameplay Refinements Iteration 5 (2026-12-19 — Adversarial Hardening Pass 1: Valuation Integrity, Burnout & Staffing Guardrails, Alert Settlement & Live Security Mechanics)**:
> 1. **Valuation Integrity (H2 Run-Rate & Multi-Quarter Weighted Health)**: `annualizedRunRateProfit` averages H2 (`month 7..12`) `operatingProfit` (isolating one-time incident losses, retention bonuses, and burnout severance from the run-rate multiplier while still hitting `endingCash` at `1×`). `computeWeightedHealthMultiplier` weights quarterly KPIs (`Q1 15%`, `Q2 20%`, `Q3 25%`, `Q4 40%`) and subtracts `0.08×` per burnout resignation (`BURNOUT_HEALTH_PENALTY`), preventing Q1–Q2 tank-and-recover exploits.
> 2. **Hallway Death March Blocked & Burnout Resignation Penalties**: Transit burnout caps at `75%` (`TRANSIT_BURNOUT_CAP`) and never triggers resignation. Crisis-room burnout resignation at `100%` charges 1 month's salary severance (`cash`, `monthActualProfit`, `hrFees` — not `monthOperatingProfit`), deals `-6` Customer Trust and `-6` room trait (`-4` Product if `cx`), increments `state.burnoutResignations`, and cuts final `healthMultiplier` by `0.08×`.
> 3. **Deserted Room Upgrade Scaling**: Completed upgrades deliver passive monthly trait deltas scaled by `clamp(roomMult[deptId] / 0.5, 0, 1)` (`100%` at `>=0.5×`, `40%` at `0.2×`, `0%` when empty), while unlocked `Blue Options` remain permanently available.
> 4. **Month-12 Alert Ghosting Blocked**: All Month-12 scheduled incidents and poaching alerts clamp to `triggerProgress <= 0.48` (`MONTH12_MAX_ALERT_PROGRESS`). At Month-12 completion, `resolveAllPendingAlertsAsExpired` auto-executes any remaining `pendingAlerts` via `isWorstDefault` and re-checks immediate defeat conditions before recording Q4 profit and `finalizeVictory()`.
> 5. **Live Security Mechanics Every Month**: `getSecurityIncidentMultiplier(sec)` scales standard (non-poaching, non-Blue) incident costs and room work from `2.0×` at `0%` to `1.0×` at `50–74%` and `0.75×` at `100%`. Security `< 40%` bleeds Customer Trust (`-6.0/mo` at `0%`), and Security `< 20%` imposes `monthlySecurityDrag` up to `$18,000/mo` (reducing `netMonthlyCashFlow`, `monthOperatingProfit`, and `cash`, recorded in `incidentLoss`).
>
> **Gameplay Refinements Iteration 4 (2026-12-19 — Movement, 6-Station Room Capacity, Persistent Desks, Paused Door Staging & Quarter-End Choreography)**:
> 1. **6-Station Room Capacity (`ROOM_CAPACITY = 6`)**: Operating rooms (`dev`, `sec`, `infra`, `cx`) hold at most **6 units** combined (Humans + AI Agents, counting inbound units in transit via `state.roomOccupancy`). Overflow attempts via `MOVE_STAFF`, `HIRE_CANDIDATE`, `HIRE_STAFF`, or `DEPLOY_AGENT` reject with `code: 'ROOM_FULL'` without deducting cash, and `getPreview` reports `valid: false` / `isFull: true` / `roomFull: true`.
> 2. **Persistent Station Desks (`stationIndex`)**: Units occupy fixed desk slots `0..5` inside their room and never rearrange when a neighbor moves out, is decommissioned, or resigns; newly arriving units claim the lowest open slot (or their reserved `targetStationIndex`).
> 3. **Paused Door-Lineup Staging, Redirect & Cancel**: Dispatching moves/hires/deploys while `'running'` with `speed === 0` holds the unit at the origin doorway (`queuedWhilePaused: true`, `departedFromDoor: true`, `transitProgress: 0`), immediately frees the origin room occupancy, and reserves `targetStationIndex`. Redirecting while paused swaps reservations; sending back to the origin room cancels the move (`STAFF_MOVE_CANCELLED`) and restores `originStationIndex`. Unpausing clears `queuedWhilePaused` while preserving `departedFromDoor` until arrival.
> 4. **Click/Tap Profile & Move Card & Quarter-End Choreography**: Clicking/tapping any person or AI bot opens the unified Profile & Move Card (desktop & iPad parity — no mouseover summary popup) with per-room multipliers, `+0.XX×` skill growth badges, and live occupancy counts. Quarter rollover settles any in-flight transits before the Review/Victory snapshot, accompanies an End-of-Quarter banner + 4-note arpeggio chime, and gathers up to the **8 most senior Humans** in the Conference Room.
>
> **Gameplay Refinements Iteration 3 (2026-12-19 — Scarcity, Visible Surges, Escalating Cadence & Talent Attrition)**:
> 1. **Scarcity Start & Sub-1.0× Units**: `STARTING_CASH = 320000`, randomized `40..60%` starting room traits (seeded deterministically per run), **2 starter humans** (`Alice` in `sec` `0.78×`, `Marcus` in `infra` `0.76×`), sub-1.0× candidate skills (`0.62–0.85×` home / `0.35–0.50×` away), and `0.20–0.45×` AI Agent gap-fillers (`SKILL_MIN = 0.15`, `HUMAN_SKILL_GROWTH_PER_MONTH = 0.08`, `TRAIT_SCALE_PER_MONTH = 4.0`). CapEx costs trimmed ~25–35% (`$35k–$135k`).
> 2. **Visible Seasonal Surges**: `state.activeSurges[]` tracks surged departments for the active month, subtracting `2.0/mo` (raising break-even from `1.0×` → `1.5×`) with an amber `🔥 Surge` room badge.
> 3. **Escalating Event Cadence**: `20` quarter-matched incidents (`5`/quarter Q1..Q4) scheduled at `Q1: 1–2`, `Q2: 2–3`, `Q3: 3–4`, `Q4: 3–5` (`MAX_INCIDENTS_PER_RUN = 14`).
> 4. **Talent Poaching & Burnout Resignation**: Deterministic Q2–Q4 Talent Poaching alerts (`alert.kind === 'poaching'`) offer retention bonus / salary bump / let walk (`depart` auto-executes on 20s expiry). Humans reaching `100%` burnout resign automatically (`STAFF_DEPARTED`).
>
> **Gameplay Refinements Iteration 2 (2026-12-19 — Live Office Feed Incident Redesign)**:
> 1. **Faster Pacing**: `MONTH_DURATION_SEC = 45` (`135s`/quarter, ~9 min active play at `1×`) and `UPGRADE_QUARTER_WORK = 128` (~95% of a quarter so a `1.0×` Human still finishes right before the next quarter).
> 2. **Live Office Feed Red Alerts (`20s` Timeout)**: `1–3` quarter-specific incidents trigger per quarter without pausing the simulation, appearing as compact red alert items at the top of the Live Office Feed with a `20s` countdown bar. Ignoring an alert for `20s` automatically executes the `isWorstDefault: true` option.
> 3. **Ambiguous Response Modal**: Clicking an alert (`OPEN_ALERT`) pauses at `preIncidentSpeed` and presents realistic, ambiguous options with **cost ranges** (`costRange`), **affected traits**, and **damage profile** (`short_term` / `long_term` / `both`). Choosing an option rolls deterministic values within those ranges, spawns room `activeEvent` bars, and resumes directly into `'running'` (no tactical pause step).
> 4. **Red Active-Event Countdown Bars**: Each affected room displays a red countdown bar (`workRemaining / workTotal`) stacked above any blue upgrade bar; active events drain `drainPerMonth` directly into `state.kpiRates` until cleared by Humans/AI Agents in that room.
>
> **Gameplay Refinements Iteration 1 (2026-12-18)**: Simplified and made core mechanics transparent and immediately intuitive:
> 1. **Pre-Q1 Kickoff + Quarterly Review Upgrade Planning**: Replaced random Quarterly Initiatives with a **Pre-Q1 Kickoff** (quick guided walkthrough + team hiring + initial room upgrade picks) and **Quarterly Board Reviews** (Q1/Q2/Q3) where upgrades are exclusively selected for each room. Upgrades build at a rate equal to the combined **Human** multiplier in the room (`1.0×` finishes right before next quarter; `1.2× + 0.8× = 2.0×` finishes twice as fast; AI Agents do **not** contribute to upgrade build speed). Unfinished upgrades continue into the next quarter.
> 2. **Quarterly Status Report Slide**: Pops up at each Quarterly Review showing current tracking/status, an explicit breakdown of how room scores drive profit, and a **past-quarter budget breakdown** (Revenue, People/HR, Tech/CapEx, AI Bots, Incident Losses).
> 3. **4 Uniform Room Traits + Live Rate Indicators**: Every operating room owns one `0–100` higher-is-better trait (**Product**, **Security**, **Uptime**, **Customers**). Combined room multiplier (Humans + AI Agents) drives each trait proportionally around `1.0×` (`1.0×` = flat, `>1.0×` = increases, `<1.0×` = decreases), plus transparent additive modifiers (completed upgrades, seasonal surges, AI Agent security drag). The right sidebar shows both the live score and live net rate (`/mo`).
> 4. **Master Upgrade List**: Each room presents a clean Master List where upgrades are available immediately except where genuine technical prerequisites apply (e.g., Hardware FIDO2 Keys requires Company SSO & App MFA). Elastic OpEx is set aside from the UI for this iteration.

---

## 1. Tech Stack & Runtime Invariants

- **Product**: **Machine Speed** — playful, 3-minute-readable executive roguelite for **Après Cyber** (Park City, UT). Player is CIO of **AI Pets Co.** across FY26 (12 months), running a **7-room fauxel-art office** paired with a right-hand **Quarterly Board Report** sidebar.
- **Zero-Dependency Static Stack**: Native HTML5 + Fauxel-Art PNG backdrops + Declarative Inline SVG (characters, AI agents, pets, progress bars, hazards, slide chart) + Modern Vanilla CSS + Modular ES Modules (`type="module"`). Zero build chain, zero npm runtime packages, zero CDN fonts/scripts.
- **Local Serving**: `python3 -m http.server 8000 --bind 127.0.0.1 --directory public` *(deploy only `public/` on hosted servers — never serve the repository root publicly)*.
- **Automated Testing**: Unified zero-dependency CLI test gate (`python3 scripts/run_tests.py`) running Python stdlib tests (`python3 -m unittest discover -s tests -v`: **`35/35`** — `17` contract/meta in `tests/test_contracts.py` + `18` HTTP/SQLite/security in `tests/test_server.py`) and pure ES module simulation/service/UI-helper/balance tests (**`119/119`** across **8 suites**: `sim-core`, `economics`, `incidents`, `leaderboard`, `tutorial`, `timeline`, `cashflow`, `balance`, via `tests/runner.mjs` in Node.js / macOS `jsc -m` and `tests/runner.html` in browsers, importing `tests/assert.mjs` and `tests/loadData.mjs`). Engine modules (`public/src/engine/*.js`) and pure UI helper modules (`tutorial.js`, `computeCashFlowLayout`, `splitProfitSegments`/`clusterTimelineFlags`/`buildTimelineHitColumns`) contain zero DOM/window globals.
- **Strict Content Security Policy** (`public/index.html`):
  ```
  default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:;
  ```
  - Zero inline `<script>` blocks, zero inline `style=` attributes, zero `on*=` HTML event handlers, zero `eval()`.
- **Target Form Factors**: Primary `1280×800` laptop & `1024×768` / `1180×820` iPad landscape.
  - `100dvh` single surface, `overflow: hidden`, `overscroll-behavior: none`, `touch-action: manipulation`, `user-select: none` on controls.
  - Primary interactive hit targets `>= 48px` (`>= 44px` minimum floor).
  - `font-variant-numeric: tabular-nums` on every live numeric readout.
- **Visual & Accessibility Tokens** (`public/styles/tokens.css`, WCAG AA `>= 4.5:1`):
  - Default theme: **Alpine Executive Daylight** (`--bg-canvas: #F8FAFC`, `--bg-surface: #FFFFFF`, `--border-subtle: #E2E8F0`, `--ink-primary: #0F172A`, `--ink-secondary: #334155`).
  - Optional toggle in `•••` menu: **Dark Slate** (`data-theme="dark"`).
  - Invariant semantic hues paired with redundant shape/icon glyphs:
    - Emerald `#047857` (`●` / `✓` / `▲`) — healthy / profit / rising trait / completed tech
    - Amber `#B45309` (`▲` / `⚠`) — warning / burnout `> 50` / deploying paused (`needs_human`) / AI drift down
    - Crimson `#B91C1C` (`◆` / `✕` / `▼`) — critical / active hazard / deficit / falling trait
    - Cobalt `#1D4ED8` (`✦`) — Tech Blue Option unlock / AI Agent highlight / upgrade progress

### 1.1 Office Rendering & Fauxel-Art Asset Paths
- **Unified Shaded Fauxel Pixel-Art Building**: The 7-room office (`hr`, `conference`, `ai_lab`, `dev`, `sec`, `infra`, `cx`) renders over **ONE continuous close-to-top-down pixel-art building PNG** inside the `920×760` SVG (`image-rendering: pixelated;`, `230×190` virtual grid upscaled `4×` nearest-neighbor):
  - `public/assets/building_daylight.png` (Alpine Executive Daylight)
  - `public/assets/building_dark.png` (Dark Slate evening office)
  - Regenerated deterministically via `python3 scripts/generate_building_art.py` (pure Python 3 stdlib `zlib`+`struct`, zero pip deps).
- **Adaptive Background Music Assets**: Synchronized 3-stem AAC/M4A loop (`public/assets/bgm-calm.m4a`, `public/assets/bgm-surge.m4a`, `public/assets/bgm-crisis.m4a`) served by `server/app.py` with `MIME_OVERRIDES[".m4a"] = "audio/mp4"` under `X-Content-Type-Options: nosniff`. All 5 files in `public/assets/` are enforced by `tests/test_contracts.py` (`EXPECTED_ASSETS`, zero-orphan-assets check).
- **Unified Pixel-Art Avatars**: **HR Hiring Desk**, **In-Room Office Sprites**, and the **In-Room Profile Summary Card** share one deterministic code-drawn shaded pixel-art avatar renderer (`renderUnitAvatarSvg`).
- **Bottom-of-Room Upgrade & Active Event Bars**: When an operating room is building an upgrade, a blue progress bar appears along the bottom edge (`🔧 Auto Tests · 48% (1.5×)` or `⚠ Auto Tests · Needs Human`). When a room has an `activeEvent`, a crimson countdown bar (`◆ <title>`) sits at the bottom slot (or directly above the blue upgrade bar if both are active), draining `drainPerMonth` until cleared by room staff. Bottom-edge bar hit areas (`floorplan.js`) are non-occluding so clicks pass cleanly to nearby avatars and department targets, and support rooms expose `>=58`-unit `role="button"` hit rects.
- **Top-Wall Support-Room Telemetry Pills**: HR Office and AI Lab render non-blocking (`pointer-events: none`) top-wall telemetry pills (`👤 N Humans` / `Builds Tech · +Skill`, and `🤖 N Bots` / Security drag readout).
- **Click/Tap Profile & Move Card (Desktop & iPad Parity)**: Clicking/tapping a person or AI bot opens the anchored **Profile & Move Card** displaying per-room multipliers, `+0.XX×` skill growth badges, occupancy (`x/6`), full/queued status, and one-tap move targets (no mouseover hover popup, giving identical behavior across iPad and desktop).
- **Paused Door Staging & Quarter-End Choreography**: Moves/hires/deploys queued while paused (`speed === 0`) stage sprites in an orderly lineup outside the origin doorway until unpaused. At each quarter boundary (`month % 3 === 0`), in-flight transits settle cleanly, an End-of-Quarter banner accompanies the `quarter` arpeggio fanfare, and up to the **8 most senior Humans** gather inside the Conference Room during Quarterly Board Reviews & Victory.

---

## 2. Canonical Domain Constants & Types

### 2.1 The 7 Spatial Rooms
```ts
type DepartmentId = 'dev' | 'sec' | 'infra' | 'cx';        // 4 Operating Departments
type SupportRoomId = 'hr' | 'ai_lab' | 'conference';        // 3 Diegetic Support Rooms
type RoomId = DepartmentId | SupportRoomId;

type UnitKind = 'human' | 'agent';
type StaffRole = DepartmentId | 'generalist';
type GamePhase =
  | 'title'
  | 'kickoff'
  | 'running'
  | 'incident_call'
  | 'tactical_pause'
  | 'quarterly_review'
  | 'victory'
  | 'defeat';
type SpeedSetting = 0 | 1 | 2;
```

| `RoomId` | Canonical Label | Type | 1-to-1 Trait (`0..100`, Higher is Better) | Start | Role in Profit & Valuation |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `'dev'` | Dev | Operating | `productQuality` *(Dev)* | `42..58` *(sum 192..208, seeded)* | Directly scales Revenue (`0.75×..1.35×`) + 25% of Valuation Health |
| `'sec'` | Security | Operating | `securityPosture` *(Security)* | `42..58` *(sum 192..208, seeded)* | Incident resilience + 25% of Valuation Health (AI Bots apply visible drag) |
| `'infra'` | Infra | Operating | `systemUptime` *(Infra)* | `42..58` *(sum 192..208, seeded)* | Directly scales Revenue (`0.60×..1.00×`) + 25% of Valuation Health |
| `'cx'` | Support | Operating | `customerTrust` *(Support)* | `42..58` *(sum 192..208, seeded)* | Directly scales Revenue (`0.55×..1.00×`) + 25% of Valuation Health (`0%` = Defeat) |
| `'hr'` | HR Office | Support | Hiring Desk (3 random human candidates) | — | — |
| `'ai_lab'` | AI Lab | Support | Agent Foundry + Live AI Pets habitat | — | — |
| `'conference'` | Conference Room | Support | Team gathers here during Quarterly Board Reviews & Victory | — | — |

### 2.2 Fixed Constants
- `TICK_DT = 0.1` seconds (10 fixed logical ticks per simulated second).
- `MONTH_DURATION_SEC = 45` seconds at `1×` (1 quarter = `135s`; 12 months = `540s` active play + paused reviews/calls ≈ `11–13` min run).
- `UPGRADE_QUARTER_WORK = 128` work-seconds (at `1.0×` combined human multiplier, an upgrade finishes ~7s before the next quarter begins; at `2.0×`, finishes in `64s`).
- `ALERT_TIMEOUT_SEC = 20` real-time seconds (`TICK_DT / next.speed` per fixed tick so pending alerts always count down 20 real seconds at both `1×` and `2×` speed) before an unanswered Team Chat red alert auto-triggers its worst-case escalated option. Clicking the alert toast opens the corresponding alert modal directly.
- `TRAIT_SCALE_PER_MONTH = 4.0` trait points/month per `1.0×` deviation from break-even `1.0×` room multiplier.
- `STARTING_CASH = 320000` (USD).
- `OVERDRAFT_LIMIT = -50000` (`cash < -50000` triggers immediate Insolvency defeat).
- `BURNOUT_WARNING_THRESHOLD = 50` (humans only; hidden in UI until `burnout > 50`; output tapers smoothly above `50`; **`100%` triggers immediate resignation** via `STAFF_DEPARTED`).
- `STANDARD_TRANSIT_SEC = 2.0` (corridor travel time; during `'kickoff'`, hires/moves apply instantly so multipliers preview cleanly before Q1 starts).
- `QUARTERLY_REVIEW_MONTHS = [3, 6, 9]`.
- `QUARTERLY_DRIFT_MONTHS = [4, 7, 10]` (start of Q2, Q3, Q4 — each active AI Agent's skill drifts randomly UP or DOWN).
- `HUMAN_SKILL_GROWTH_PER_MONTH = 0.08` (capped at `SKILL_MAX = 2.0`).
- `SKILL_MIN = 0.15`, `SKILL_MAX = 2.0`.
- `HR_CANDIDATE_COUNT = 3`.
- `HR_REFRESH_FEE = 10000`.
- `HR_REFRESH_FEE_STEPS = [10000, 20000, 35000, 50000]` (escalates per `REFRESH_CANDIDATES` within a quarter; resets to `$10k` at quarter rollover).
- `QUARTER_INCIDENT_RANGES = { 1: [1, 2], 2: [2, 3], 3: [3, 4], 4: [3, 4] }` (escalating per-quarter incident counts drawn from the 50-incident quarter-matched pool).
- `MIN_INCIDENTS_PER_RUN = 10`, `MAX_INCIDENTS_PER_RUN = 13` (bumping Q4 `3 → 4` if raw quarterly sum is `9`).
- `MIN_POACHING_PER_RUN = 1`, `MAX_POACHING_PER_RUN = 3` (deterministic Q2–Q4 poaching count weighted `25% → 1`, `50% → 2`, `25% → 3`; never `0`).
- `STARTING_KPI_MIN = 42`, `STARTING_KPI_MAX = 58`, `STARTING_KPI_SUM_MIN = 192`, `STARTING_KPI_SUM_MAX = 208` (`rollStartingKpis` budget-constrained starting trait sampler).
- `AUTO_EXPIRE_COST_MULT = 1.25`, `AUTO_EXPIRE_WORK_MULT = 1.20`, `AUTO_EXPIRE_EXTRA_KPI_HIT = -3` (escalation multipliers/shock used by `buildAutoExpiredOption` on unanswered standard alerts).
- `POACHING_MISSED_TRAIT_HIT = -4` (extra trait penalty applied to the departed human's room trait when a poaching alert expires unanswered).
- `ROOM_CAPACITY = 6` (maximum combined Humans + AI Agents per operating room `dev`/`sec`/`infra`/`cx`, including inbound units in transit).
- `ROOM_CROWDING_WEIGHTS = [1.0, 1.0, 0.80, 0.65, 0.50, 0.40]` (diminishing returns sorted descending by unit output so adding a weaker unit never penalizes a stronger lead).
- `TRANSIT_BURNOUT_CAP = 75` (hallway transit burnout cap; reversing in transit never resigns a unit).
- `BURNOUT_HEALTH_PENALTY = 0.08` (permanent `healthMultiplier` confidence penalty per burnout resignation).
- `MISSED_QUARTER_HEALTH_PENALTY = 0.08` (permanent `healthMultiplier` penalty per missed quarter tracked in `missedQuartersTotal`; missed quarters do not trigger early termination).
- `UPGRADE_STAFFING_THRESHOLD = 0.5` (minimum room multiplier for `100%` passive monthly upgrade bonuses).
- `LOW_SECURITY_TRUST_THRESHOLD = 40` (below this Security score, Customer Trust bleeds `(40 - sec) * 0.15` pts/mo, up to `-6.0/mo`).
- `LOW_SECURITY_DRAG_THRESHOLD = 20` (below this Security score, low-Security cash drag ramps linearly up to `LOW_SECURITY_MAX_MONTHLY_DRAG`).
- `LOW_SECURITY_MAX_MONTHLY_DRAG = 28000` (USD/mo maximum cash & operating profit drag at `0%` Security).
- `MONTH12_MAX_ALERT_PROGRESS = 0.48` (latest allowed `triggerProgress` for Month-12 scheduled incidents and poaching alerts).
- `MAX_MEMO_LOG = 40` (engine `state.memoLog` retention cap; `memoLog` stays newest-first for compatibility, with monotonic `state.nextMemoSeq`).
- `TEAM_CHAT_UI_CAP = 60` (UI-layer `chatFeed` cap; renders the latest 30 chronological entries oldest → newest at the bottom).
- `BARK_INTERVAL_SEC = 10.0` (real wall-clock seconds of quiet during `phase === 'running' && speed > 0` before an ambient bark fires; decoupled from `state.speed` and `state.rngState`).

### 2.3 Canonical `GameState` Shape (JSON-Serializable)
```js
{
  seed: 20260401,
  rngState: 20260401,
  phase: 'title',                   // 'title' | 'kickoff' | 'running' | 'incident_call' | 'quarterly_review' | 'victory' | 'defeat' ('tactical_pause' unused in Iteration 2)
  speed: 0,                         // 0 = paused, 1 = 1x, 2 = 2x
  preIncidentSpeed: 1,              // saved speed when player opens an alert from the Live Office Feed
  elapsedSec: 0,
  month: 1,                         // integer 1..12
  monthProgress: 0,                 // float 0.0..1.0
  quarter: 1,                       // integer 1..4
  simTick: 0,
  tickAccumulator: 0,

  treasury: {
    cash: 320000,                   // STARTING_CASH
    grossMonthlyRevenue: 0,
    revenueFactors: {
      baseMonthlyRevenue: 122000,
      seasonalMultiplier: 1.14,
      productFactor: 1.0,
      uptimeFactor: 1.0,
      trustFactor: 1.0,
      upgradeRevenueBonus: 1.0
    },
    monthlyPayroll: 0,
    monthlyAgentCompute: 0,
    monthlyCapexUpkeep: 0,
    monthlySecurityDrag: 0,
    netMonthlyCashFlow: 0,
    effectiveNetMonthlyCashFlow: 0,
    monthActualProfit: 0,
    monthOperatingProfit: 0,
    monthBotWindDownFees: 0,        // deducted from monthOperatingProfit so Month-12 bot dumps cannot inflate run-rate
    runwayMonths: null,
    overdraftActive: false,
    quarterSpend: {                 // Reset at each quarter rollover & snapshotted into quarterlyResults
      revenue: 0,
      capex: 0,
      capexUpkeep: 0,
      payroll: 0,
      agentCompute: 0,
      agentSetup: 0,
      incidentLoss: 0,
      hrFees: 0,
      hrShocks: 0
    },
    cumulativeSpend: {
      capex: 0,
      capexUpkeep: 0,
      payroll: 0,
      agentCompute: 0,
      agentSetup: 0,
      incidentLoss: 0,
      hrFees: 0,
      hrShocks: 0
    }
  },

  kpis: {                           // Initialized by rollStartingKpis: each 42..58, sum 192..208
    productQuality: 50,             // 0..100 (dev — Product, higher is better)
    securityPosture: 50,            // 0..100 (sec — Security, higher is better)
    systemUptime: 50,               // 0..100 (infra — Uptime, higher is better)
    customerTrust: 50               // 0..100 (cx — Customers, higher is better)
  },

  kpiHistory: [                     // Monthly snapshots for Quarterly Status Report trend line chart
    // { month: 0..12, productQuality, securityPosture, systemUptime, customerTrust }
    // Seeded at month: 0 with rounded initial kpis; appended at every completed month 1..12
  ],

  kpiRates: {                       // Derived live net rate (pts/month) shown in right sidebar
    productQuality: 0,
    securityPosture: 0,
    systemUptime: 0,
    customerTrust: 0
  },

  roomMultipliers: {                // Combined Humans + AI Agents effective multiplier per room
    dev: 0,
    sec: 1.5,
    infra: 1.5,
    cx: 1.5
  },

  roomHumanMultipliers: {           // Combined Humans-ONLY effective multiplier per room (upgrade build speed)
    dev: 0,
    sec: 1.5,
    infra: 1.5,
    cx: 1.5
  },

  roomOccupancy: {                  // Stationed + inbound-in-transit headcount per room (0..ROOM_CAPACITY)
    dev: 0,
    sec: 1,
    infra: 1,
    cx: 0
  },

  roomCrowdingActive: {             // True when >= 3 stationed units occupy the room (triggers diminishing returns)
    dev: false,
    sec: false,
    infra: false,
    cx: false
  },

  modifiers: {
    devRevenueMultiplier: 1.0,      // Permanent upgrade revenue multiplier bonus (1.0 + sum of upgrade bonuses)
    securityDrainBonus: 0,
    infraCapacityBonus: 0,
    cxTrustBufferBonus: 0,
    threatSeverityBonus: 0
  },

  departments: {
    dev:   DepartmentState,
    sec:   DepartmentState,
    infra: DepartmentState,
    cx:    DepartmentState
  },

  hr: {
    candidates: [],                 // ALWAYS length 3 (HR_CANDIDATE_COUNT)
    refreshFee: 10000,              // Active fee from HR_REFRESH_FEE_STEPS / refreshFeeSchedule
    refreshesThisQuarter: 0,        // Resets to 0 at quarter rollover
    nextCandidateSeq: 4
  },

  staff: [],                        // Unit[] — BOTH humans (kind: 'human') AND AI agents (kind: 'agent')
  // Unit station/transit fields (persistent desk slots 0..5, paused door staging):
  //   stationIndex: number | null          // fixed desk slot (0..ROOM_CAPACITY-1) while stationed
  //   originRoom: RoomId | null
  //   originStationIndex: number | null    // preserved for cancel-at-door restoration
  //   targetRoom: DepartmentId | null      // non-null while queued at door or walking in hallway
  //   targetStationIndex: number | null    // reserved slot in targetRoom (counts toward roomOccupancy)
  //   transitProgress: number              // 0.0..1.0
  //   queuedWhilePaused: boolean           // true while queued at speed === 0 with transitProgress === 0
  //   departedFromDoor: boolean            // true from paused dispatch until arrival (survives unpause)
  nextStaffSeq: 4,
  agentNameCounters: {},            // monotonic per-model counter for unique AI Bot names (e.g. FetchBot-1, FetchBot-2)

  boardHistory: [],                 // { month, quarter, targetProfit, actualProfit, operatingProfit, missedTarget }
  quarterlyResults: [
    // {
    //   quarter, targetProfit, actualProfit, operatingProfit, missed,
    //   spend: { revenue, capex, capexUpkeep, payroll, agentCompute, agentSetup, incidentLoss, hrFees, hrShocks },
    //   kpis: { productQuality, securityPosture, systemUptime, customerTrust },
    //   kpiRates: { productQuality, securityPosture, systemUptime, customerTrust },
    //   revenueFactors: { ... },
    //   monthlySnapshot: { grossMonthlyRevenue, monthlyPayroll, monthlyAgentCompute, monthlyCapexUpkeep, monthlySecurityDrag, netMonthlyCashFlow },
    //   endingCash,
    //   driftEvents: []
    // }
  ],
  timelineEvents: [                 // top-bar FY26 Profit Timeline event flags (read by topStrip.js)
    // { id, kind: 'blue_option'|'incident'|'upgrade', month: 1..12, monthProgress: 0..1, x: float, label, tone: 'cobalt'|'emerald'|'amber'|'crimson', icon }
  ],
  quarterlyDriftLog: [],
  missedQuarterStreak: 0,
  missedQuartersTotal: 0,           // Cumulative missed quarters (each applies -0.08x healthMultiplier)
  burnoutResignations: 0,           // Count of humans lost to 100% crisis-room burnout (each applies -0.08x healthMultiplier)
  reviewPickedRooms: [],            // Dept IDs that already selected an upgrade in the current kickoff/review

  triggeredIncidentIds: [],
  plannedIncidentMonths: [],        // scheduled slots { quarter, month, triggerProgress, triggered }
  plannedPoachingSlots: [],         // deterministic Q2-Q4 Talent Poaching slots
  activeSurges: [],                 // DepartmentId[] surging during the current month (-2.0/mo each; 1.5x break-even)
  pendingAlerts: [                  // unanswered Team Chat red alerts (20s countdown, bottom-pinned above speed controls)
    // Standard incident alerts OR Talent Poaching alerts (kind: 'poaching', targetStaffId, options with retentionAction: 'bonus' | 'raise' | 'depart')
  ],
  activeIncident: null,             // non-null while player has opened an alert modal ('incident_call')
  incidentHistory: [],              // { id, title, optionId, usedBlueOption, autoExpired, rolledCost, memo, month }
  nextMemoSeq: 0,                   // monotonic counter ensuring unique memoLog IDs even on the same simTick
  memoLog: [                        // newest-first engine log (capped at MAX_MEMO_LOG = 40); UI reverses to chronological Team Chat
    // { id: 'memo_<simTick>_<nextMemoSeq>', month, text, tone, sender, senderKind: 'human'|'agent'|'exec'|'alert', isAlertNotice: boolean, isBark: boolean }
  ],
  lastBoardMemo: null,
  missedBlueOptions: [],

  settings: {
    autoResumeIncidents: true
  },

  onboardingFlags: {
    firstSpend: false,
    firstMove: false,
    ignitionComplete: false
  },

  defeatReason: null,               // null | 'insolvency' | 'trust_collapse' (only these 2 trigger early defeat)
  summary: null
}
```

#### `DepartmentState`
```js
{
  id: 'dev' | 'sec' | 'infra' | 'cx',
  capexOwned: [],                   // COMPLETED upgrade node IDs
  deployments: [                    // At most 1 active upgrade building in this room
    {
      nodeId: 'sec_sso_mfa',
      name: 'Company SSO & App MFA',
      shortName: 'SSO & MFA',
      progressSec: 64.2,            // work-seconds completed
      totalSec: 128,                // UPGRADE_QUARTER_WORK (finishes right before next quarter at 1.0x)
      currentSpeed: 1.5,            // combined Human multiplier in this room
      status: 'deploying' | 'paused',
      pausedReason: null | 'needs_human' | 'active_event'
    }
  ],
  maxConcurrentDeploys: 1,          // derived = count of stationed humans (>0 means can advance)
  activeEvent: null                 // { id, incidentId, title, room, workRemaining, workTotal, currentSpeed, drainPerMonth, resolutionMemo }
}
```

**Quarterly Upgrade & Human Build-Speed Rules**:
- Upgrades can **only** be selected during `'kickoff'` or `'quarterly_review'` (`BUY_TECH` outside those phases returns `ACTION_REJECTED` with `code: 'REVIEW_ONLY'`).
- A room can have **at most 1 active upgrade** (`deployments.length === 0`). If a room's previous upgrade has not finished by the next Quarterly Review, it continues building into the next quarter and that room cannot start a second upgrade (`code: 'UPGRADE_IN_PROGRESS'`).
- Only **non-transiting Humans** stationed in `deptId` contribute to upgrade build speed (through `applyCrowdingCurve`):
  - `buildSpeed = applyCrowdingCurve(humanOutputs)`
  - **AI Agents (`kind === 'agent'`) NEVER contribute to upgrade build speed.**
  - If `dept.activeEvent` is non-null, construction pauses immediately (`status: 'paused', pausedReason: 'active_event', currentSpeed: 0`, `progressSec` frozen) until the room crisis is cleared.
  - Otherwise if `buildSpeed <= 0`, the upgrade pauses (`status: 'paused', pausedReason: 'needs_human'`).
  - Otherwise `progressSec += dt * buildSpeed`. At `1.0×`, `128` work-seconds finishes right before the `135s` quarter boundary; at `1.2× + 0.8× = 2.0×`, it finishes in `64s`!
- When `progressSec >= totalSec`, the upgrade moves into `capexOwned`, permanently applies its passive buffs & unlocks its `✦ Blue Option`, and logs a memo.

---

## 3. Core Economic, Trait Rate & Valuation Equations

```text
ProductFactor = clamp(0.75 + 0.60 * (productQuality / 100), 0.75, 1.35)
UptimeFactor  = clamp(0.60 + 0.40 * (systemUptime / 100), 0.60, 1.00)
TrustFactor   = clamp(0.55 + 0.45 * (customerTrust / 100), 0.55, 1.00)
UpgradeBonus  = clamp(modifiers.devRevenueMultiplier, 0.50, 3.00)

GrossMonthlyRevenue = BaseRevenue(month) * SeasonalMultiplier(month) * ProductFactor * UptimeFactor * TrustFactor * UpgradeBonus

TotalMonthlyPayroll = Sum(humans.monthlySalary)
TotalAgentCompute   = Sum(agents.monthlyCompute)
TotalCapexUpkeep    = Sum(completedAndDeployingTech.monthlyUpkeep)
MonthlySecurityDrag = securityPosture < 20 ? ((20 - securityPosture) / 20) * 28000 : 0

NetMonthlyCashFlow  = GrossMonthlyRevenue - TotalMonthlyPayroll - TotalAgentCompute - TotalCapexUpkeep - MonthlySecurityDrag
```

- **Room Trait Rate (per month, exposed in `state.kpiRates`)**:
  - For each room `d` with combined multiplier `M(d)` (Humans + AI Agents stationed in `d`):
    - `baseRate(d) = (M(d) - 1.0) * 4.0` (`1.0×` = `0.0/mo`, `>1.0×` rises proportionally, `<1.0×` falls proportionally).
  - Transparent additive terms summed into `kpiRates`:
    - Completed upgrades' `effects.<kpi>MonthlyDelta * clamp(M(d) / 0.5, 0, 1)` (`100%` at `>=0.5×`, `40%` at `0.2×`, `0%` in empty `0.0×` room; unlocked `Blue Options` remain permanently available)
    - Seasonal surge pressure (`-2.0/mo` on `state.activeSurges` departments during surge months — raises effective break-even to `1.5×`)
    - AI Agent Security drag: each active AI Agent subtracts `agent.aiRiskPerMonth` from `kpiRates.securityPosture`
    - Uptime-to-Trust bleed: if `systemUptime < 80`, subtracts `(80 - systemUptime) * 0.12` from `kpiRates.customerTrust`
    - Low-Security Trust bleed: if `securityPosture < 40`, subtracts `(40 - securityPosture) * 0.15` from `kpiRates.customerTrust` (up to `-6.0/mo` at `0%`)
    - Active Event drain: when `dept.activeEvent` is non-null, adds each `activeEvent.drainPerMonth[trait]` directly into `kpiRates[trait]` (merged overlapping drains clamped to `>= -35/mo` per trait)
- **Live Security Incident Scaling & Low-Security Drag**:
  - `getSecurityIncidentMultiplier(sec)`: `>= 75` → `1.00..0.75` (`1.0 - ((sec - 75) / 25) * 0.25`); `< 50` → `1.00..2.00` (`1.0 + ((50 - sec) / 50) * 1.0`); `50..74` → `1.0`.
  - Standard (non-poaching, non-Blue) incident options multiply both `rolledCost` and room impact `work` by `securityMultiplier`; Blue Options always use `1.0`.
  - When `securityPosture < 20`, `MonthlySecurityDrag` ticks out of `cash`, `monthActualProfit`, and `monthOperatingProfit`, logged into `cumulativeSpend.incidentLoss` and `quarterSpend.incidentLoss`.
- **Burnout Guardrails & Resignation Penalties**:
  - In transit (`unit.targetRoom != null`), human burnout climbs at `+1.2/s` capped at `TRANSIT_BURNOUT_CAP (75)` and never triggers resignation.
  - In an active crisis room (`activeEvent`), human burnout climbs at `+2.2/s` to `100%`, triggering immediate resignation (`STAFF_DEPARTED`, `reason: 'burnout'`, `severanceCost`): deducts **1 month's salary severance** from `cash` and `monthActualProfit` (NOT `monthOperatingProfit`) into `hrFees`, applies `-6` `customerTrust` and `-6` room trait (`-4` `productQuality` when departing from `cx`), and increments `state.burnoutResignations`.
- **Month-12 Alert Window & Year-End Settlement**:
  - `planIncidentSchedule` and `planPoachingSchedule` clamp Month-12 `triggerProgress <= 0.48` (`single: [0.14, 0.48]`, `double: [0.12, 0.24] & [0.34, 0.48]`, `poaching: [0.15, 0.45]`).
  - At Month-12 completion, `resolveAllPendingAlertsAsExpired` auto-executes all remaining `pendingAlerts` via `isWorstDefault` and re-checks immediate defeat conditions before recording final profit, `quarterRecord`, and `finalizeVictory()`.
- **Human Skill Growth**: Every month, each human working inside an operating room gains `+0.08` (scaled by `dt / monthDurationSec`) to `human.skills[room]`, clamped to `[0.15, 2.0]`.
- **Room Crowding Diminishing Returns**:
  - `applyCrowdingCurve(outputs)` filters finite positive outputs, sorts descending, and multiplies each index by `ROOM_CROWDING_WEIGHTS = [1.0, 1.0, 0.80, 0.65, 0.50, 0.40]`. Adding a weaker unit never reduces the strongest lead's contribution. Applied uniformly to `roomMultipliers`, `roomHumanMultipliers`, and active-event clearance speed (`computeRoomSpeed`).
- **Quarterly AI Agent Skill Drift** (at start of Q2, Q3, Q4 — months `4, 7, 10`):
  - AI Bots operate at full `1.0×` skill effectiveness in all departments including Security (`sec`), while bots stationed in `sec` have their quarterly drift window shifted downward by `-0.10` (`[driftMin - 0.10, driftMax - 0.10]`).
  - Deterministic PRNG swing in `[driftMin, driftMax]` (or `[driftMin - 0.10, driftMax - 0.10]` in `sec`; min magnitude `0.04`, only nudging when not already at the boundary in `delta`'s direction so a bot at `SKILL_MIN = 0.15` receiving negative drift stays at `0.15`), clamped to `[0.15, 2.0]`, logged into `quarterlyDriftLog` and the Quarterly Status Report.
- **Victory Valuation Formula** (end of Month 12, anti-exploit):
  ```text
  QuarterlyHealth(kpis)   = clamp(0.5 + ((P + S + U + C) / 400) * 1.3, 0.5, 1.8)
  WeightedBaseHealth      = weighted average of QuarterlyHealth across Q1 (0.15), Q2 (0.20), Q3 (0.25), Q4 (0.40)
                            (falls back to current state.kpis if quarterlyResults is empty)
  HealthMultiplier        = clamp(WeightedBaseHealth - burnoutResignations * 0.08 - missedQuartersTotal * 0.08, 0.5, 1.8)
  AnnualizedRunRateProfit = H2 (months 7..12) average operatingProfit * 12  (fallback: M12 profit * 12 if <2 H2 entries)
  FinalValuation          = outcome === 'victory'
                              ? Math.max(0, Math.round(endingCash + Math.max(0, AnnualizedRunRateProfit) * HealthMultiplier))
                              : Math.max(0, endingCash)
  ```

---

## 4. Module API Contracts

### 4.1 Simulation Engine — `public/src/engine/sim.js`
Pure, zero-DOM ES module.

```js
export const TICK_DT = 0.1;
export const MONTH_DURATION_SEC = 45;
export const UPGRADE_QUARTER_WORK = 128;
export const ALERT_TIMEOUT_SEC = 20;
export const OVERDRAFT_LIMIT = -50000;
export const ROOM_CAPACITY = 6;
export const ROOM_CROWDING_WEIGHTS = [1.0, 1.0, 0.80, 0.65, 0.50, 0.40];
export const TRANSIT_BURNOUT_CAP = 75;
export const BURNOUT_HEALTH_PENALTY = 0.08;
export const MISSED_QUARTER_HEALTH_PENALTY = 0.08;
export const HR_REFRESH_FEE_STEPS = [10000, 20000, 35000, 50000];
export const MONTH12_MAX_ALERT_PROGRESS = 0.48;
export const QUARTER_INCIDENT_RANGES = { 1: [1, 2], 2: [2, 3], 3: [3, 4], 4: [3, 4] };
export const MIN_INCIDENTS_PER_RUN = 10;
export const MAX_INCIDENTS_PER_RUN = 13;
export const MIN_POACHING_PER_RUN = 1;
export const MAX_POACHING_PER_RUN = 3;
export const STARTING_KPI_MIN = 42;
export const STARTING_KPI_MAX = 58;
export const STARTING_KPI_SUM_MIN = 192;
export const STARTING_KPI_SUM_MAX = 208;
export const AUTO_EXPIRE_COST_MULT = 1.25;
export const AUTO_EXPIRE_WORK_MULT = 1.20;
export const AUTO_EXPIRE_EXTRA_KPI_HIT = -3;
export const POACHING_MISSED_TRAIT_HIT = -4;

export function createGame(data, options = {})
export function step(state, dtSeconds)
export function dispatch(state, action)
export function getPreview(state, action)
export function getRunSummary(state) // includes annualizedRunRateProfit, annualizedMonth12Profit, burnoutResignations, burnoutPenalty, missedQuartersTotal, missedQuarterPenalty
```

#### Canonical `SimAction` Union
- `{ type: 'START_GAME' }` — Transitions `'title'` → `'kickoff'` (or `'running'` if `skipKickoff: true` in automated tests).
- `{ type: 'START_QUARTER', speed?: 1 | 2 }` *(alias: `{ type: 'COMPLETE_QUARTERLY_REVIEW', speed?: 1 | 2 }`)* — Exits `'kickoff'` or `'quarterly_review'` into `'running'` at `speed` (default `1`).
- `{ type: 'SET_SPEED', speed: 0 | 1 | 2 }`
- `{ type: 'BUY_TECH', nodeId: string }` *(alias: `BUY_CAPEX`)* — Valid only during `'kickoff'` or `'quarterly_review'`; requires `dept.deployments.length === 0`, prerequisites in `capexOwned`, and sufficient cash. Deducts `capexCost` and starts building the upgrade (`totalSec = up.deploySeconds || UPGRADE_QUARTER_WORK`).
- `{ type: 'HIRE_CANDIDATE', candidateId: string, targetRoom: DepartmentId }` — Rejects with `code: 'ROOM_FULL'` (no cash deducted) if `targetRoom` is at `ROOM_CAPACITY` (`6/6`, including inbound). During `'kickoff'`/`'quarterly_review'`, places hire immediately in `targetRoom`; when `'running'` and `speed === 0`, queues at `'hr'` doorway (`queuedWhilePaused: true`, `departedFromDoor: true`); otherwise walks out of `'hr'`. `getPreview` includes `{ occupancy, capacity, isFull, roomFull }` and reports `valid: false` at capacity.
- `{ type: 'REFRESH_CANDIDATES' }` — Charges current `hr.refreshFee` (stepping through `refreshFeeSchedule` / `HR_REFRESH_FEE_STEPS`: `$10k → $20k → $35k → $50k`), increments `hr.refreshesThisQuarter`, emits `CANDIDATES_REFRESHED` with `{ fee, nextRefreshFee, refreshesThisQuarter, count }`. Resets to `$10k` at quarter rollover.
- `{ type: 'HIRE_STAFF', role: StaffRole, departmentId?: DepartmentId }` — Rejects with `code: 'ROOM_FULL'` (no cash deducted) if target room is at `ROOM_CAPACITY` (`6/6`). When `'running'` and `speed === 0`, queues at `'hr'` doorway; `getPreview` includes `{ occupancy, capacity, isFull, roomFull }`.
- `{ type: 'DEPLOY_AGENT', modelId: string, targetRoom: DepartmentId }` — Rejects with `code: 'ROOM_FULL'` (no cash deducted) if `targetRoom` is at `ROOM_CAPACITY` (`6/6`). During `'kickoff'`/`'quarterly_review'`, places bot immediately in `targetRoom`; when `'running'` and `speed === 0`, queues at `'ai_lab'` doorway; otherwise rolls out of `'ai_lab'`. `getPreview` includes `{ occupancy, capacity, isFull, roomFull }`.
- `{ type: 'DECOMMISSION_AGENT', agentId: string }` — Removes agent without rearranging remaining units' `stationIndex`, charges a 1-month compute termination fee (`terminationFee`) from `cash`, `monthActualProfit`, `monthBotWindDownFees` (deducted from `monthOperatingProfit` to prevent Month-12 bot-dump valuation inflation), and `agentCompute` spend, immediately calls `checkImmediateDefeatConditions(next)` (in case the fee pushes `cash < OVERDRAFT_LIMIT`), and emits `AGENT_DECOMMISSIONED` with `{ agentId, name, terminationFee }`.
- `{ type: 'MOVE_STAFF', staffId: string, targetRoom: DepartmentId }` — Rejects with `code: 'ROOM_FULL'` if `targetRoom` is at `ROOM_CAPACITY` (`6/6`). During `'kickoff'`/`'quarterly_review'`, moves immediately so room multipliers preview live; during `'running'` with `speed === 0`, queues at origin doorway (`queuedWhilePaused: true`, `departedFromDoor: true`) and reserves `targetStationIndex` (redirecting swaps reservations; dispatching back to origin at `transitProgress <= 0` cancels with `STAFF_MOVE_CANCELLED` and restores `originStationIndex`). Mid-hallway return reverses (`1 - transitProgress`). Quarter rollover (`month % 3 === 0`) settles all in-flight transits before snapshot.
- `{ type: 'OPEN_ALERT', alertId: string, resumeSpeed?: 1 | 2 }` — Valid during `'running'` when `alertId` exists in `state.pendingAlerts`. Recomputes Blue Option unlock live from current owned upgrades, saves `preIncidentSpeed` (`state.speed > 0 ? state.speed : (resumeSpeed === 2 ? 2 : 1)` so opening while auto-paused preserves `2×`), sets `state.activeIncident = { ...alert }`, transitions to `'incident_call'` at `speed: 0`, and emits `ALERT_OPENED`.
- `{ type: 'CHOOSE_INCIDENT_OPTION', optionId: string }` — Valid during `'incident_call'`. Removes the matching alert from `pendingAlerts`, recomputes Blue Option unlock live, rolls deterministic cost (`costRange`), immediate KPI deltas (`immediateKpiRanges`), and room work (`workRange`) from per-slot deterministic RNG streams, creates/stacks `departments[room].activeEvent`, records `missedBlueOptions` at resolution time, clears `activeIncident`, and returns to `'running'` at `preIncidentSpeed || 1` when `settings.autoResumeIncidents !== false` (or `speed: 0` when `false`).
- `{ type: 'DEPLOY_AND_RESUME', speed?: 1 | 2 }`
- `{ type: 'SET_SETTING', key: 'autoResumeIncidents', value: boolean }`
- `{ type: 'RESTART', seed?: number }`

#### Canonical `SimEvent` Types
- `'GAME_STARTED'`, `'KICKOFF_STARTED'`, `'QUARTER_STARTED'`, `'SPEED_CHANGED'`
- `'TECH_QUEUED'`, `'TECH_PAUSED'`, `'TECH_COMPLETED'`, `'CAPEX_PURCHASED'`
- `'CANDIDATE_HIRED'`, `'CANDIDATES_REFRESHED'`, `'STAFF_HIRED'`
- `'AGENT_DEPLOYED'`, `'AGENT_DECOMMISSIONED'`, `'AGENT_DRIFTED'`
- `'STAFF_DISPATCHED'`, `'STAFF_ARRIVED'`, `'STAFF_MOVE_CANCELLED'`, `'STAFF_DEPARTED'`
- `'ALERT_ADDED'`, `'ALERT_OPENED'`, `'ALERT_EXPIRED'`, `'EVENT_EXECUTED'`, `'EVENT_CLEARED'`
- `'INCIDENT_TRIGGERED'`, `'INCIDENT_OPTION_CHOSEN'`, `'BLUE_OPTION_USED'`, `'HAZARD_CLEARED'`, `'HAZARD_EXPIRED'`, `'INCIDENT_RESOLVED'`
- `'MONTH_ADVANCED'`, `'QUARTERLY_REVIEW_STARTED'`, `'BOARD_MEMO'`
- `'OVERDRAFT_WARNING'`, `'VICTORY'`, `'DEFEAT'`, `'ACTION_REJECTED'`

### 4.2 Service Adapters & `RunSummary` Schema (`public/src/services/*.js`)

#### `RunSummary` (returned by pure `getRunSummary(state)` — ZERO wall-clock fields)
```ts
interface RunSummary {
  id: string;                       // `run_${seed}_${simTick}_${month}` (LeaderboardStore deduplicates colliding IDs)
  seed: number;
  outcome: 'victory' | 'defeat';
  defeatReason: 'insolvency' | 'trust_collapse' | null;
  monthsSurvived: number;           // 1..12
  endingCash: number;
  annualizedRunRateProfit: number;  // 12 * avg(H2 monthOperatingProfit)
  annualizedMonth12Profit: number;  // legacy alias of annualizedRunRateProfit
  healthMultiplier: number;         // weighted Q1..Q4 health - burnout & missed-quarter penalties
  burnoutResignations: number;
  burnoutPenalty: number;
  missedQuartersTotal: number;
  missedQuarterPenalty: number;
  finalValuation: number;
  archetype: { id: string; title: string; tagline: string };
  kpis: { productQuality: number; securityPosture: number; systemUptime: number; customerTrust: number };
  spendBreakdown: {
    revenue?: number;
    capex: number; capexUpkeep: number;
    payroll: number; agentSetup: number; agentCompute: number;
    incidentLoss: number; hrFees: number; hrShocks: number;
  };
  humanCount: number;
  agentCount: number;
  techsCompleted: number;
  incidentsResolved: number;
  blueOptionsUsed: number;
  missedBlueOption: { incidentTitle: string; requiredUpgradeName?: string; upgradeName?: string; blueOptionLabel?: string } | null;
}
```

#### `LeaderboardAdapter` (`public/src/services/leaderboard.js`) & Conference Server (`server/`)
- `LocalLeaderboardStore` (`storageKey = 'machine_speed_leaderboard_v1'`, `maxEntries = 20`) implements:
  - `SPEND_KEYS = ['revenue', 'capex', 'capexUpkeep', 'payroll', 'agentSetup', 'agentCompute', 'incidentLoss', 'hrShocks', 'hrFees']`.
  - `submitRun(summary)` → stamps `completedAt` ISO timestamp, sanitizes `playerLabel` (`sanitizePlayerLabel`: `A-Za-z0-9 _.-`, `<= 20` chars, strips emails/URLs/HTML, defaults `'CIO'`), preserves `seedSource: 'random' | 'custom'`, sanitizes/clamps `finalValuation` (`±$50M`) and whitelisted nested fields (`< 2048` bytes serialized), deduplicates colliding `id`s, sorts **`victory` strictly above `defeat`** (then `finalValuation`, `monthsSurvived`, `endingCash`, `completedAt`), ranks by object identity, computes `isPersonalBest` strictly against `'random'` victories, and switches `_readAll()` to `_memoryFallback` if `setItem` ever fails.
  - `listTop(limit = 10)` → sorted top entries.
  - `clear()` → clears persisted & in-memory entries.
- `HybridLeaderboardStore` (`createHybridLeaderboardStore()`) wraps `LocalLeaderboardStore` + optional same-origin `/api/leaderboard` client (`handleKey = 'machine_speed_handle_v1'`, `cache: 'no-store'`, `3.5s` timeout). Always saves locally first; submits random-seed runs to `/api/leaderboard`, classifies static-only `404`/`405`/`501` responses as `remoteReason: 'local_only'` (suppressing retry prompts on static hosts), and exposes **`retryRemoteUpload(summary)`** to retry only the remote `POST` without duplicating the local entry.
- **Conference Server (`server.py`, `server/app.py`, `server/db.py`)**: Zero-dependency Python 3 stdlib `ThreadingHTTPServer` (`request_queue_size = 128`, 15s socket timeout + broken-pipe/reset/timeout `_safe_write` guard) + SQLite WAL (`PRAGMA journal_mode=WAL; synchronous=NORMAL; foreign_keys=ON` initialized in `init_db()`, deterministic FD closing via `@contextlib.contextmanager`, `DB_LOCK` `RLock`, parameterized SQL). Serves ONLY `public/` via **64 KB chunked streaming** (`STATIC_STREAM_CHUNK_BYTES`), weak `ETag` + `If-None-Match` → **`304 Not Modified`**, explicit `MIME_OVERRIDES` (including `".m4a": "audio/mp4"`), post-resolve dotfile/symlink rejection, directory-listing & path-traversal blocking, and strict HTTP security headers (`Content-Security-Policy` including `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy`, `Cache-Control: no-store` on `/api/*`, HSTS on HTTPS/`ENABLE_HSTS=1`). `sqlite3.Error` returns clean JSON `503` (never leaking tracebacks); `rfile.read()` timeout returns JSON `408`. Endpoints:
  - `GET /api/health` → `200 {"ok": true, "mode": "conference"}`
  - `GET /api/leaderboard?limit=20` → `200 {"entries": [...], "totalRuns": N, "mode": "conference"}` (random-seed runs, victory-first)
  - `POST /api/leaderboard` → same-origin `Origin` enforcement (rejects duplicate `Origin` headers, `Origin: null`, & cross-origin `403`; when `PUBLIC_ORIGIN` is configured it is exclusive and rejects HTTP downgrades), `application/json` (`415`), `<= 4096` bytes (`413`), persistent SQLite sliding-window rate limiter (`LEADERBOARD_RATE_LIMIT_PER_MIN=120` shared-NAT default; trusts `X-Forwarded-*` **only** from loopback/private proxy peers under `TRUST_PROXY=1`, parsing multi-header `X-Forwarded-*` rightmost values; invalid JSON & custom-seed posts do not consume the rate-limit bucket; `429 Retry-After`), strict payload validation/clamping (`400`), custom-seed isolation (`savedToShared: false`), `201` on accept.
  - `DELETE /api/leaderboard` → admin-only reset gated by `LEADERBOARD_ADMIN_TOKEN` via `hmac.compare_digest` (`403` when unset or invalid), with failed-auth throttling (`5` failures / `300s` → `429 Retry-After`).

#### `AudioEngine` (`public/src/services/audio.js`)
- Synthesized Web Audio SFX chimes (`AUDIO_EVENTS` = 11 canonical events including `'tutorial'`), persisted SFX mute preference (`machine_speed_muted_v1`), `unlock()`, `playChime(eventName)`, `setMuted(bool)`, `toggleMuted()`, and `registerPack(pack)` for optional custom sound handlers.
- **Synchronized 3-Stem Adaptive Background Music**: Streams `public/assets/bgm-{calm,surge,crisis}.m4a` (`server/app.py` serves `.m4a` as `audio/mp4` under `X-Content-Type-Options: nosniff`) across canonical `MUSIC_MODES = ['calm', 'surge', 'crisis']`.
  - Controls: `setMusicMode(mode)`, `getMusicMode()`, and independent music mute `setMusicMuted(bool)`, `isMusicMuted()`, `toggleMusicMuted()` (persisted in `machine_speed_music_muted_v1`, separate from SFX `machine_speed_muted_v1`).
  - Click-free crossfade timings: `0.5s` transitioning into `crisis`, `1.8s` transitioning into `calm` / `surge`, and `0.25s` on mute/unmute fades.
  - **Hidden-Tab Suspension**: Listens for `visibilitychange` and suspends `AudioContext` when the tab is hidden, resuming cleanly when visible and audio is active.

---

## 5. Data Pack JSON Schemas (`public/src/data/*.json`)

- **`fiscalCalendar.json`**: 12 months (`1..12`), `baseMonthlyRevenue: 122000`, `monthDurationSec: 45`, Q1 seasonal `1.14/1.22/1.32`, escalating Q2–Q4 department surges (peaking at all 4 rooms in Nov/Dec), and 4 quarters (`1..4`: Q1 `45000` [12/15/18], Q2 `72000` [21/27/24], Q3 `93000` [28/31/34], Q4 `170000` [48/57/65]) with `targetProfit` matching sum of constituent months.
- **`upgrades.json`**: **20 Master List upgrades** (5 per operating department, `$35k–$135k`, `deploySeconds: 128`; Elastic OpEx permanently retired). Most have `requires: []`; only genuine technical dependencies specify `requires: [...]`. Completed upgrades compound enterprise revenue (`devRevenueMultiplierDelta`, `+0.06` to `+0.14` each) and primary room trait rates (`+2.0` to `+5.0/mo`), while leaked non-Security `securityPostureMonthlyDelta` totals `+2.0`. Includes **2 `starterStaff` humans** (`Alice` `sec` `0.78×`, `Marcus` `infra` `0.76×`) and sub-1.0× `staffArchetypes`.
- **`agents.json`**: 4-tier AI Agent curve (`0.34–1.25×` with strictly monotonically improving compute/1.0× and aiRisk/1.0× across Tiers 1–4: `agent_intern_bot` `$9.5k/$3.0k` `0.34×` risk `0.85`, `agent_copilot_pro` `$16k/$5.4k` `0.68×` risk `1.50`, `agent_turbo_swarm` `$26k/$7.6k` `0.98×` risk `2.15`, `agent_frontier_oracle` `$38k/$9.5k` `1.25×` risk `2.72`; full `1.0×` Security effectiveness with `-0.10` Security downward quarterly drift bias; 1-month compute wind-down fee on decommission).
- **`candidates.json`**: HR Hiring Desk pool (`poolSize: 3`, `refreshFee: 10000`, `refreshFeeSchedule: [10000, 20000, 35000, 50000]`, `skillBounds: { min: 0.15, max: 2.0 }`, `humanGrowth.perMonthWorked: 0.08`, **10 balanced archetypes** — 2 each for `dev`, `sec`, `infra`, `cx`, `generalist`; specialists `0.62–0.85×`/`0.35–0.50×`, generalists `0.58–0.72×`/`0.55–0.68×`; `hireFee` & `monthlySalary` correlated 80/20 with normalized skill).
- **`incidents.json`** (`version: 3`): **50 quarter-specific true-dilemma incidents** (`12` Q1, `12` Q2, `13` Q3, `13` Q4 across all 6 categories: `ransomware`, `rogue_ai`, `viral_ddos`, `phishing_fraud`, `supply_chain`, `compliance`). Every `blueOption.requiredUpgradeId` exists in `upgrades.json -> capex`, and **Q1 incidents ONLY reference root upgrades (`requires: []`)**. Schema per incident:
  - `id`, `title`, `category`, `severity` (`1..3`), `isOnboarding` (boolean), `quarter` (`1..4`), `minMonth`/`maxMonth` (matching quarter: Q1 `1–3`, Q2 `4–6`, Q3 `7–9`, Q4 `10–12`), `damageProfile` (`'short_term' | 'long_term' | 'both'`), `summary`.
  - `options`: exact `2` non-dominated standard options (exact `1` with `isWorstDefault: true`; neither option strictly dominates the other on both expected cost and ops/KPI burden + affected rooms/traits; deterministically shuffled at alert build time without mutating `state.rngState`). Unanswered standard alerts (`20s` timeout or Month-12 expiry) execute an engine-synthesized `buildAutoExpiredOption(alert)` payload strictly worse than both standard options. Plus `blueOption` (`isWorstDefault: false`, `requiredUpgradeId`, pinned at index `2`).
  - Each option (and `blueOption`) defines:
    - `id`, `label`, `description` (realistic & slightly ambiguous; no exact seconds or exact numbers)
    - `isWorstDefault` (boolean), `damageProfile` (`'short_term' | 'long_term' | 'both'`)
    - `costRange`: `[minCost, maxCost]` (non-negative USD integers)
    - `affectedTraits`: `1..4` keys from `['productQuality', 'securityPosture', 'systemUptime', 'customerTrust']`
    - `immediateKpiRanges`: map of trait key → `[minDelta, maxDelta]` (may be `{}`)
    - `roomImpacts`: `1..3` objects `{ room: DepartmentId, title: string, workRange: [minWork, maxWork], drainPerMonth: { [trait]?: negNum } }`
    - `resolutionMemo`: string
- **`barks.json`** (`version: 1`): **100 unique ambient Team Chat barks** (`{ id: "bark_001".."bark_100", voice: "human" | "agent" | "office", text: string }`). Every `id` and case-insensitive trimmed `text` is unique, concise (`<= 115` chars; hard schema ceiling `<= 140` chars), and purely ambient flavor (never spoofing alerts or game stats). Drawn in `main.js` via a UI-only Fisher-Yates non-repeating deck decoupled from `state.rngState`; `'agent'` barks are skipped when 0 bots are active.

---

## 6. Key Architectural Decisions

- **2026-12-18 (Baseline)**: 7-room fauxel-art office + right-hand Quarterly Report sidebar, unified pixel avatars, Conference Room gathering choreography, zero-dependency static architecture & strict CSP.
- **2026-12-18 (Gameplay Refinements Iteration 1)**:
  - Unified all 4 operating rooms to higher-is-better `0–100` traits (`Product`, `Security`, `Uptime`, `Customers`) driven proportionally around `1.0×` room multiplier, with exact live rates displayed in the sidebar.
  - Tied upgrade selection exclusively to **Pre-Q1 Kickoff** (with guided walkthrough + initial hiring) and **Quarterly Board Reviews** (replacing random Strategic Initiatives), with a **Quarterly Status Report** slide detailing profit drivers and past-quarter budget breakdown.
  - Made upgrade build progress scale directly with **Human** room multipliers (`1.0×` ≈ 1 quarter, AI Agents excluded from build speed) displayed on a bottom-of-room progress bar, and simplified room tech trees into a **Master Upgrade List** gated only by genuine technical prerequisites.
- **2026-12-19 (Gameplay Refinements Iteration 2 — Live Office Feed Incident Redesign)**:
  - Tuned pacing to `45s`/month (`135s`/quarter) and `UPGRADE_QUARTER_WORK = 128` work-seconds.
  - Replaced blocking incident popups and Tactical Pause with non-blocking `20s` Live Office Feed red alerts (`pendingAlerts`), auto-triggering `isWorstDefault: true` on expiry, plus ambiguous response choices (`costRange`, `affectedTraits`, `damageProfile`) that spawn room-level red `activeEvent` countdown bars draining `kpiRates` until cleared.
  - Expanded `incidents.json` to 16 quarter-matched incidents (`4`/quarter) where all Q1 Blue Options reference root upgrades (`requires: []`).
- **2026-12-19 (Gameplay Refinements Iteration 3 — Scarcity, Visible Surges, Escalating Cadence & Talent Attrition)**:
  - Tuned scarcity opening: `$320k` starting cash, 2 starter humans (`0.78×`/`0.76×`), randomized `40–60%` starting traits, sub-1.0× hires & `0.20–0.45×` AI bots (`SKILL_MIN = 0.15`, `+0.08×/mo` growth), and ~25–35% cheaper CapEx (`$35k–$135k`).
  - Added visible seasonal surge pressure (`state.activeSurges[]`, `-2.0/mo`, `1.5×` break-even), escalating incident cadence (`Q1: 1–2`, `Q2: 2–3`, `Q3: 3–4`, `Q4: 3–5` from 20-incident pool), Talent Poaching alerts (`kind: 'poaching'`), and `100%` burnout resignation (`STAFF_DEPARTED`).
- **2026-12-19 (Gameplay Refinements Iteration 4 — Movement, 6-Station Room Capacity, Persistent Desks, Paused Door Staging & Quarter-End Choreography)**:
  - Enforced `ROOM_CAPACITY = 6` across operating rooms via `state.roomOccupancy` (counting stationed + inbound units), rejecting overflow with `ROOM_FULL` on `MOVE_STAFF`/`HIRE_CANDIDATE`/`HIRE_STAFF`/`DEPLOY_AGENT` without deducting cash, and keeping `stationIndex` persistent (no slot compaction on departure).
  - Split unit hover summary vs. click-to-move card, added paused door-lineup staging (`queuedWhilePaused`/`departedFromDoor`, redirect & `STAFF_MOVE_CANCELLED` cancel), and settled in-flight transits at quarter rollover alongside an End-of-Quarter banner and 8-most-senior-humans Conference Room choreography.
- **2026-12-19 (Gameplay Refinements Iteration 5 — Adversarial Hardening Pass 1: Valuation Integrity, Burnout & Staffing Guardrails, Alert Settlement & Live Security Mechanics)**:
  - Replaced Month-12-only profit & KPI valuation with H2 (`M7–M12`) average `operatingProfit` run-rate (isolating one-time incident losses, retention bonuses, and burnout severance from the valuation multiplier) and multi-quarter weighted health (`Q1 15%`, `Q2 20%`, `Q3 25%`, `Q4 40%`) minus `0.08×` per burnout resignation.
  - Capped hallway transit burnout at `75%` (preventing transit-reverse death marches) while enforcing 1-month severance + `-6` Trust / `-6` room trait morale shock on `100%` crisis-room burnout resignations; scaled completed upgrade passive trait deltas by `clamp(roomMult / 0.5, 0, 1)` (preserving unlocked Blue Options).
  - Clamped Month-12 incident & poaching alert windows to `triggerProgress <= 0.48` and settled all remaining `pendingAlerts` via `isWorstDefault` before `finalizeVictory()`.
  - Made Security live every month via `getSecurityIncidentMultiplier` (`0.75×..2.0×` on standard incident cost & work, Blue Options excluded), `<40%` Security-to-Trust bleed (`-6.0/mo` at `0%`), and `<20%` Security cash drag (`$18,000/mo` max).
- **2026-12-19 (Gameplay Refinements Iteration 6 — Adversarial Hardening Pass 2: Core Economic Balance)**:
  - Rebalanced AI agents into a viable 4-tier curve (`0.35–1.10×`, risk `0.8–3.2/mo`) with a 1-month compute wind-down fee on `DECOMMISSION_AGENT` (charged to `cash`/`monthActualProfit`, not `monthOperatingProfit`) and fixed the `SKILL_MIN (0.15)` upward bounce drift bug.
  - Added descending-sorted room crowding diminishing returns (`ROOM_CROWDING_WEIGHTS = [1.0, 1.0, 0.80, 0.65, 0.50, 0.40]`, `roomCrowdingActive` at `>= 3` units) across traits, upgrade build speeds, and crisis clearance; paused upgrade construction (`pausedReason: 'active_event'`) during active room crises.
  - Expanded HR to 10 balanced archetypes (2/role), correlated `hireFee`/`monthlySalary` 80/20 with skill, and introduced escalating quarterly refresh fees (`$10k → $20k → $35k → $50k`, reset at quarter rollover).
  - Compressed `ProductFactor` (`0.75..1.35`), added Security capex enterprise revenue payoffs (`+18%`), trimmed leaked non-Security `securityPostureMonthlyDelta` (`+2.0`), calibrated FY26 profit targets (`$60k/$90k/$108k/$195k`), and enforced `-0.08×` `MISSED_QUARTER_HEALTH_PENALTY` per missed quarter (with early termination limited strictly to `insolvency` and `trust_collapse`).
- **2026-12-19 (Gameplay Refinements Iteration 7 — Adversarial Hardening Pass 3: 50 True-Dilemma Incidents, Tightened Variance, Auto-Expire Escalation, Peak-Skill Poaching & Specify Seed)**:
  - Expanded `incidents.json` to **50 non-dominated true-dilemma incidents** (`12/12/13/13` across all 6 categories) enforced by a Python non-dominance meta-test, and deterministically shuffled the 2 standard options per `(seed, incidentId)` without mutating `state.rngState` (Blue Option pinned 3rd).
  - Tightened run-to-run seed variance while preserving variety: incidents `10–13` (`Q1: 1–2, Q2: 2–3, Q3: 3–4, Q4: 3–4`), poaching `1–3` alerts (`25%/50%/25%`, never `0`), and starting KPIs in `[42, 58]` with sum in `[192, 208]`.
  - Added `buildAutoExpiredOption` escalation (`1.25×` cost, `1.20×` work, `-3` extra KPI shock) so ignoring alerts is strictly worse than both options, plus `-4` room trait penalty on unanswered poaching expiry; updated poaching targeting to peak single-room skill (+ tenure tiebreak).
  - Switched reload initialization to fresh random 8-digit seeds with `?seed=` URL override and a `Specify Seed` button/modal on Title and `•••` menu.
- **2026-12-19 (UX Polish — Paused Banner, Speed Controls, Poaching Profile & KPI Trend Report)**:
  - Unified a slim, high-contrast `⏸ PAUSED` top banner across Kickoff, Quarterly Review, and mid-quarter manual pauses (removing the redundant `▶ Start Q#` button in the banner).
  - Enabled bottom-right `▶ 1x` / `▶▶ 2x` buttons and `Space` (tracking & resuming `lastRunSpeed`) to start quarters directly from planning floors and pause/resume cleanly even when a speed button holds focus.
  - Embedded a live target teammate profile card (avatar, room assignment, salary, burnout/building badges, and 4-room skill strip with growth tags) inside Poaching alert modals.
  - Added `state.kpiHistory` (`month: 0..12` rounded KPI snapshots) and redesigned the Quarterly Status Report into a compact 2-panel layout (**Room Scores Over Time** SVG trend line chart + **Budget Breakdown**) anchored lower so the full Conference Room stays visible above it.
- **2026-12-19 (Team Chat, Bottom-Pinned Alerts & 100-Bark Ambient Feed)**:
  - Renamed the sidebar feed from **Live Office Feed** to **Team Chat** (`data-testid="team-chat-title"` / `team-chat-list`) with Slack-style avatar rows, chronological oldest → newest ordering, and auto-scroll to newest.
  - Pinned urgent red `pendingAlerts` (`data-testid="pending-alerts-list"`) to the bottom of the Team Chat card directly above the Pause / Speed cluster.
  - Enriched `pushMemo` (`MAX_MEMO_LOG = 40`, monotonic `nextMemoSeq`, `sender`, `senderKind`, `isAlertNotice`, `isBark`), added conversational chats for movements (`MOVE_STAFF` instant/queued/cancelled/dispatched, no duplicate arrival message), hires, refreshes, bots, upgrades, incidents, poaching, burnout resignations, and UI settings/speed changes (including theme, audio, auto-resume, reduced motion, speed toggles, and seed loads).
  - Added `public/src/data/barks.json` (`100` unique ambient barks across `human`/`agent`/`office` voices) triggered by a real-time 10-second wall-clock idle timer strictly decoupled from `state.speed` and `state.rngState`.
- **2026-12-20 (Diegetic CEO Tutorial in Team Chat)**:
  - Removed the static Kickoff briefing modal and introduced pure zero-DOM `public/src/ui/tutorial.js` driving visually distinct Cobalt CEO tutorial cards (`data-testid="chat-tutorial-msg"`) and the `'tutorial'` Web Audio chime (`11` `AUDIO_EVENTS` total).
  - Added Title screen `Show Tutorial Messages` checkbox (`chk-show-tutorial`), `•••` `CEO Tutorial Tips` toggle (`menu-tutorial`), Kickoff `💬 CEO Tips` replay button (`btn-replay-tutorial`), expanded pre-Q1 Team Chat (collapsing Profit Slide & workforce pill while keeping Cash & Room Traits visible), and 4-beat `Got it (n/4) →` / `Skip` stepping.
  - Added one-time silent auto-pause CEO coaching on the first standard incident and first poaching alert, `OPEN_ALERT.resumeSpeed` to preserve `2×` speed when answering paused alerts, full Q1-review (`nextQuarter = 2`) upgrade coaching plus short Q3/Q4 reminders, and `resolveActiveCue(state, { tutorialEnabled })` gating in `onboarding.js`.
- **2026-12-20 (Fresh-Eyes 6-Panel Hardening — P1s `ed56878`, Non-Kiosk P2s `d8188d3`, Dead-Code & Asset Purge `834c047`)**:
  - **Explicit Play & Hotkey Hygiene**: Restricted `Space`/`1`/`2` strictly to `phase === 'running'` (never hijacking focused buttons or leaking through modals) and added a no-hire/no-upgrade confirmation modal when clicking `▶ 1x`/`▶▶ 2x` during Kickoff or Quarterly Review.
  - **Accessibility & Touch Ergonomics**: Verified Light + Dark Slate WCAG AA contrast (`>= 4.5:1`) via non-vacuous token/CSS meta-tests, upgraded the room Upgrade Progress Bar to dual-`clipPath` text rendering, enforced `>= 44px` touch targets with clamped `.profile-card` / quarterly-slide bounds, added `Enter`/`Space` keyboard activation to SVG drop zones & upgrade bars, cached per-unit SVG actor `<g>` nodes via `transform` (preserving clicks/focus mid-walk), and wired modal `aria-labelledby`/`inert`/focus restore + `aria-live` feeds + distinct trend-line dash patterns.
  - **Engine, Data & Security Integrity**: Removed wall-clock `completedAt` from pure engine `getRunSummary` (expanded purity meta-test to ban `Date`/`Math.random`/`performance`), fixed Month-12 deferred-alert window seam rot, wired `settings.autoResumeIncidents` (default `true`), recomputed Blue-option unlock live at open/choose time, isolated incident/poach RNG into per-slot deterministic streams, removed per-tick `.toFixed(2)` progress quantization, added monotonic `agentNameCounters`, deducted bot wind-down fees from `monthOperatingProfit`, fixed 4 `incidents.json` `affectedTraits` (+ parity & DAG cycle meta-tests), hardened CSP exact-allowlist + JS XSS sink-ban + `--bind 127.0.0.1` doc checks, wrapped `rAF` in `try/catch/finally`, debug-gated frozen `window.__MACHINE_SPEED__`, and hardened `LocalLeaderboardStore` (victory-first sort, object-identity ranking, valuation/size bounds, quota fallback, `seedSource` tagging).
  - **Dead-Code & Legacy-Asset Purge**: Removed 13 unreferenced legacy assets (`4.3MB → 43KB` PNGs, enforced by zero-orphan-assets meta-test), `petsViewport.js`, `initiatives.json`, `#tactical-banner`, `activeHazard`, unreachable defeat branches, 34 unused CSS selectors, and 10 unused tokens.
- **2026-12-20 — Personal-Device Server Hosting & Explicit Play (Mini-ADRs)**:
  - **Server-Hosted Personal Devices (Not Shared Kiosk)**: Target attendees playing on their own laptops (`1280×800`+) and iPads (`1024×768` landscape) against a hosted server; shared booth kiosk lockdown (walk-away idle reset, context-menu/text-selection blocking, Guided Access) is explicitly out of scope.
  - **Explicit Play + Empty-Plan Confirmation**: Keyboard shortcuts (`Space`/`1`/`2`) only control speed while `running`; launching a quarter from `kickoff` or `quarterly_review` requires clicking `▶ 1x` / `▶▶ 2x`, with a confirmation modal if the player has not hired or queued an upgrade yet. Key hints `(1)`/`(2)`/`(Space)` hide during Kickoff/Review.
- **2026-12-21 (Phase A — Economic Balance, Archetype Spread, Elastic OpEx Retirement & CLI Test Gate)**:
  - **Elastic OpEx Permanently Retired**: Removed `elasticOpex` from `upgrades.json`, `TOGGLE_OPEX` / `tickElasticOpexIdle` / `cloud_bill_victim` / `monthlyElasticOpex` / `elasticOpexDiscount` / `firstIdleNudge` across engine, leaderboard schema, UI, and tests (enforced in `tests/test_contracts.py`).
  - **Economic & Bot Competitiveness Calibration**: Tuned `fiscalCalendar.json` (`baseMonthlyRevenue: 122000`, Q1 seasonal `1.14/1.22/1.32`, escalating Q3–Q4 surges, targets `$45k/$72k/$93k/$170k`), compounded upgrade ROI (`+0.06` revenue multiplier & `+0.5` primary trait delta per upgrade), and rebalanced `agents.json` (`0.45/0.68/0.94/1.22×`, `0.6/1.1/1.9/2.9` Sec drag, balanced drift) so mixed `balanced` (humans + strategic bots) rivals pure `human_only` (`93%` / `$1.88M` vs `95%` / `$2.06M`), `no_upgrades` drops from `98%` / `$1.02M` to `48%` / `$0.16M`, and reckless `bot_spam` collapses (`0%`).
  - **CIO Archetype Calibration**: Updated `classifyCioArchetype` to 6 reachable Victory archetypes (`wartime_legend`, `over_engineered_bunker`, `agent_gambler`, `move_fast_breached`, `duct_tape_survivor`, `balanced_architect`) + 2 Defeat archetypes (`runway_burner`, `viral_meltdown`).
  - **Unified CLI Test Gate & Coverage**: Added `tests/loadData.mjs`, dual Browser/Node/`jsc` CLI support in `tests/runner.mjs`, and `scripts/run_tests.py`; added `dt`-chunking invariance, `AudioEngine` fake-`AudioContext`, multi-strategy balance bands, archetype/OpEx-retirement, and `scripts/generate_building_art.py` PNG byte-parity tests (`16/16` Python + `77/77` JS tests).
- **2026-12-21 (Phase B — Python 3 Stdlib + SQLite WAL Conference Server, Security Headers & Deployment)**:
  - Added zero-dependency `server.py` + `server/{app,db}.py` serving ONLY `public/` with hardened HTTP security headers (`CSP` + `frame-ancestors 'none'`, `nosniff`, `DENY`, `no-referrer`, `COOP`, `Permissions-Policy`, `no-store` APIs, conditional HSTS), path-traversal/dotfile/dir-listing blocking, graceful `SIGTERM` shutdown, and SQLite WAL `/api/health` + `/api/leaderboard` (same-origin CSRF checks, rightmost-XFF `TRUST_PROXY` rate limiting, strict schema/handle sanitization, random-seed isolation, optional `LEADERBOARD_ADMIN_TOKEN` reset).
  - Added `HybridLeaderboardStore` in `public/src/services/leaderboard.js` with optional sanitized Callsign input on the Title screen, live `Conference Top 10` / `This Device` leaderboard switcher, and automatic fallback to `LocalLeaderboardStore` on static/offline hosts.
  - Packaged non-root (`10001:10001`) `Dockerfile`, read-only `docker-compose.yml` with named volume, `deploy/Caddyfile`, `tests/test_server.py` (`7` HTTP/SQLite/security tests), and `scripts/smoke_check.py` pre-deploy verifier (`23/23` Python + `78/78` JS tests passing).
- **2026-12-21 (Phase C — Code Clarity & Architectural Modularization)**:
  - **Zero Lateral UI Coupling**: Extracted `public/src/ui/shared.js` (DOM/SVG primitives, `setText`, `formatMoney`, room labels/occupancy/skill helpers, `ROOM_CAPACITY`) and `public/src/ui/avatar.js` (unified 3-tone pixel avatars) so `topStrip.js`, `floorplan.js`, and `overlays.js` have zero cross-view imports.
  - **Modular Bootstrap & Views**: Unified all 4 restart flows in `main.js` into `startNewRun()`, dirty-flagged `renderAll()`, and extracted `chatStream.js`, `profileCard.js`, `quarterTransition.js`, `keyboard.js`, plus 5 focused modal modules under `public/src/ui/modals/` (`modalShared`, `shellModals`, `staffingModals`, `incidentModal`, `reportModals`) reading live balance/security formulas directly from engine exports; decomposed `floorplan.js` into dedicated layer renderers with a central `PALETTE[theme]` map and added `setText`/`setAttr` diffing + `item.month` chat keys in `topStrip.js`.
  - **Engine & Test Modularity**: Added `spendCash()` and `makeStaffUnit()` in `state.js`, renamed `computeRoomDynamics` → `updateRoomDynamics` in `economics.js`, modularized `sim.js` `dispatch()` into `ACTION_HANDLERS` with shared `guardNotOver()`, and split `tests/sim.test.mjs` into 5 domain suites (`sim-core`, `economics`, `incidents`, `leaderboard`, `tutorial`) registered in `tests/runner.mjs` (`23/23` Python + `78/78` JS tests passing).
- **2026-12-22 (CEO Spotlight Tour & Terminology Alignment)**:
  - Upgraded Kickoff onboarding to a 5-beat hybrid SVG cutout + DOM **CEO Spotlight Tour** (`public/src/ui/tourOverlay.js` mounted in `#tour-layer`, `#layer-tour-spotlight` even-odd scrim & rounded Cobalt rings inside `floorplan.js`, `data-tour-target` focus elevation in `topStrip.js`, and `ArrowLeft`/`ArrowRight`/`Escape` tour keys in `keyboard.js`). Zero inline styles, zero lateral view imports, full Light/Dark Slate WCAG AA compliance, and `>= 44px` touch targets enforced in `tests/test_contracts.py`.
  - Kept Team Chat unexpanded during Kickoff (`expandTeamChat: false`) so sidebar coordinates stay stable, posting one deduplicated CEO cheat-sheet wrap-up on tour completion/skip; aligned user-facing copy to **"Department Health"** / **"departments"** and **"AI Bots"**.
- **2026-12-22 (Adaptive 3-Stem Background Music & Server `.m4a` MIME Support)**:
  - Added `".m4a": "audio/mp4"` to `MIME_OVERRIDES` in `server/app.py` so `public/assets/bgm-{calm,surge,crisis}.m4a` serve safely under `X-Content-Type-Options: nosniff`; added all three `.m4a` stems to `EXPECTED_ASSETS` in `tests/test_contracts.py` and added an HTTP MIME/`nosniff`/weak-`ETag`/`304` regression test in `tests/test_server.py`.
  - Documented `AudioEngine` synchronized 3-stem adaptive music contract (`MUSIC_MODES = ['calm', 'surge', 'crisis']`, `setMusicMode(mode)` / `getMusicMode()`, independent `setMusicMuted` / `isMusicMuted` / `toggleMusicMuted` persisted in `machine_speed_music_muted_v1`, click-free crossfade timings: `0.5s` crisis, `1.8s` calm/surge, `0.25s` mute, and hidden-tab `AudioContext` suspend).
- **2026-12-22 (Final Release Polish, 3-Band Timeline, `--cf-*` Cash-Flow Bars & Ops Hardening)**:
  - **3-Band Top-Bar FY26 Profit Timeline**: Added `#profit-timeline-host`, `#timeline-popover`, `GameState.timelineEvents[]`, `topStrip.js` pure helpers (`splitProfitSegments`, `clusterTimelineFlags`, `buildTimelineHitColumns`), unified `44×60px` full-height hit columns with combined milestone+event popovers, `$0` baseline label, CVD dashed negative profit segments, and smooth in-month projection `t.monthActualProfit + flow * (1 - mp)`.
  - **Unobstructed Pause UX, Telemetry & Ergonomics**: Replaced the `36px` amber top banner and `#tutorial-reply-bar` with the fixed `116×56px` `#office-brand` pause badge, 3px `.building-wrap.is-paused` frame (Dark Slate Crimson `.is-alert-pause` override), frozen ambient animations, unified `.speed-dock` pause cap, Conference Room `💬 CEO Tips` replay (deduplicated wrap-up), `•••` menu auto-pause, HR/AI Lab top-wall telemetry pills (`Builds Tech · +Skill`), HR refresh highlight (`getUnmatchedVacantDepts`), indented prerequisite upgrade tree, compact 3-column iPad HR grid, non-occluding bottom-edge bar hit areas, `>=58`-unit support-room `role="button"` hit rects, modal/tour `Tab` focus trapping + focus restoration (`keyboard.js`, `profileCard.js`, `topStrip.js`), and hidden `(1)`/`(2)`/`(Space)` key hints during Kickoff/Review.
  - **Unified `--cf-*` Cash-Flow Bars, Ledger & Math Finalizations**: Extracted `public/src/ui/cashFlowBars.js` (`computeCashFlowLayout`, `renderTwinCashFlowSvg`, `renderInlineSegmentedBarSvg`) with `--cf-{revenue,people,ai,tech,loss}` tokens; added `agentSetup` and `hrShocks` to `quarterSpend`, `cumulativeSpend`, `RunSummary.spendBreakdown`, and `leaderboard.js` `SPEND_KEYS`; added outer `$0` floor on Victory `computeFinalValuation`; called `checkImmediateDefeatConditions` immediately on `DECOMMISSION_AGENT`; fixed pending alerts to real-time `TICK_DT / next.speed` (20 real seconds at both `1×` and `2×`) + clickable alert toast; added Security-scaled incident modal cost preview, CVD dash-matched Quarterly Trend legend swatches, Sidebar Health status glyphs (`●`/`▲`/`◆`), `Season X.XX×` in Quarterly `Rev Drivers:`, single-line capped `.drift-recap-row`, and `Uptime < 80%` disclosure in Tour Step 1.
  - **Server & Hybrid Leaderboard Ops Hardening**: Added `HybridLeaderboardStore.retryRemoteUpload()`, static-only `404`/`405`/`501` → `local_only` classification, `LEADERBOARD_RATE_LIMIT_PER_MIN=120` shared-NAT default, exclusive `PUBLIC_ORIGIN`, multi-header `X-Forwarded-*` rightmost parsing & duplicate-`Origin` rejection, loopback/private `TRUST_PROXY` peer verification, admin `DELETE /api/leaderboard` failed-auth throttling (`5 / 300s`), 64 KB chunked static streaming, weak `ETag`/`If-None-Match` `304`, post-resolve dotfile rejection, `sqlite3.Error`/`rfile.read()` clean JSON `503`/`408` guards, `request_queue_size = 128`, and 15s socket timeout + broken-pipe guard.
  - **Final Verification Counts**: **`35/35` Python tests** (`17` contract/meta in `tests/test_contracts.py` + `18` HTTP/SQLite/security in `tests/test_server.py`) and **`119/119` ES module tests** across **8 suites** (`sim-core`, `economics`, `incidents`, `leaderboard`, `tutorial`, `timeline`, `cashflow`, `balance`). Prior working plan distilled here and deleted.
- **2026-12-31 (Playtesting Batch 1 — Incident Chip Clarity & Unified Department/Score Terminology)**:
  - **Unambiguous Incident Option Chips (`describeIncidentOptionChips` in `modalShared.js` + `incidentModal.js`)**: Separated impacted scores (`Scores: …` / `Boosts: …` for positive zero-drain Blue Options) from named cleanup departments (`Cleanup: <Dept(s)> · <Profile>` / `Quick drill: <Dept(s)>` for positive zero-drain Blue Options), eliminating the `"1 department"` vs. multi-score contradiction across all 50 scenarios and fixing `inc_q4_year_end_ransom_mail` (`opt_blue_imm_holiday`) description alignment with its `infra` task.
  - **Canonical 1-to-1 Department & Score Names**: Unified all department signs, HR/AI Lab/Profile controls, sidebar Department Health scores, Quarterly Status Report drivers, onboarding/tour copy, Team Chat, and data packs (`incidents.json`, `upgrades.json`, `barks.json`) onto **`Dev`**, **`Security`**, **`Infra`**, **`Support`** — enforced by `test_department_terminology_is_uniform_across_ui_and_data` in `tests/test_contracts.py` and two new regression tests in `tests/incidents.test.mjs`.
