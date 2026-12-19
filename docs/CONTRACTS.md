# Machine Speed — Architecture & Schema Contracts

> **Single Source of Truth** for all simulation modules, UI modules, services, data packs, and automated tests.
> Every module communicates strictly across these contracts. Do not invent ad-hoc field names or reach across module internals.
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
- **Local Serving**: `python3 -m http.server 8000 --directory public`
- **Automated Testing**: Zero-dependency Python stdlib meta-tests (`python3 -m unittest discover -s tests -v` via `tests/test_contracts.py`) and pure browser-compatible ES module simulation/balance tests (`tests/runner.html` importing `tests/assert.mjs`). Engine modules (`public/src/engine/*.js`) MUST contain zero DOM/window globals so they run identically in browsers, workers, and any JS runtime.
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
- **Unified Pixel-Art Avatars**: **HR Hiring Desk**, **In-Room Office Sprites**, and the **In-Room Profile Summary Card** share one deterministic code-drawn shaded pixel-art avatar renderer (`renderUnitAvatarSvg`).
- **Bottom-of-Room Upgrade & Active Event Bars**: When an operating room is building an upgrade, a blue progress bar appears along the bottom edge (`🔧 Auto Tests · 48% (1.5×)` or `⚠ Auto Tests · Needs Human`). When a room has an `activeEvent`, a crimson countdown bar (`◆ <title>`) sits at the bottom slot (or directly above the blue upgrade bar if both are active), draining `drainPerMonth` until cleared by room staff.
- **In-Room Profile Summary Card**: Clicking a person or AI bot opens a compact Profile Summary Card anchored inside their current room with `+0.XX×` skill growth badges and hover-synced room highlights.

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

| `RoomId` | Friendly Label | Type | 1-to-1 Trait (`0..100`, Higher is Better) | Start | Role in Profit & Valuation |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `'dev'` | Product / Dev | Operating | `productQuality` *(Product)* | `55` | Directly scales Revenue (`0.60×..1.60×`) + 25% of Valuation Health |
| `'sec'` | Security | Operating | `securityPosture` *(Security)* | `60` | Incident resilience + 25% of Valuation Health (AI Bots apply visible drag) |
| `'infra'` | Servers & Cloud | Operating | `systemUptime` *(Uptime)* | `92` | Directly scales Revenue (`0.55×..1.00×`) + 25% of Valuation Health |
| `'cx'` | Help Desk | Operating | `customerTrust` *(Customers)* | `82` | Directly scales Revenue (`0.50×..1.00×`) + 25% of Valuation Health (`0%` = Defeat) |
| `'hr'` | HR Office | Support | Hiring Desk (3 random human candidates) | — | — |
| `'ai_lab'` | AI Lab | Support | Agent Foundry + Live AI Pets habitat | — | — |
| `'conference'` | Conference Room | Support | Team gathers here during Quarterly Board Reviews & Victory | — | — |

### 2.2 Fixed Constants
- `TICK_DT = 0.1` seconds (10 fixed logical ticks per simulated second).
- `MONTH_DURATION_SEC = 45` seconds at `1×` (1 quarter = `135s`; 12 months = `540s` active play + paused reviews/calls ≈ `11–13` min run).
- `UPGRADE_QUARTER_WORK = 128` work-seconds (at `1.0×` combined human multiplier, an upgrade finishes ~7s before the next quarter begins; at `2.0×`, finishes in `64s`).
- `ALERT_TIMEOUT_SEC = 20` simulated seconds before an unanswered Live Office Feed red alert auto-triggers its `isWorstDefault: true` option.
- `TRAIT_SCALE_PER_MONTH = 6.0` trait points/month per `1.0×` deviation from break-even `1.0×` room multiplier.
- `STARTING_CASH = 650000` (USD).
- `OVERDRAFT_LIMIT = -50000` (`cash < -50000` triggers immediate Insolvency defeat).
- `BURNOUT_WARNING_THRESHOLD = 50` (humans only; hidden in UI until `burnout > 50`; output tapers smoothly above `50`).
- `STANDARD_TRANSIT_SEC = 2.0` (corridor travel time; during `'kickoff'`, hires/moves apply instantly so multipliers preview cleanly before Q1 starts).
- `QUARTERLY_REVIEW_MONTHS = [3, 6, 9]`.
- `QUARTERLY_DRIFT_MONTHS = [4, 7, 10]` (start of Q2, Q3, Q4 — each active AI Agent's skill drifts randomly UP or DOWN).
- `HUMAN_SKILL_GROWTH_PER_MONTH = 0.05` (capped at `SKILL_MAX = 2.0`).
- `SKILL_MIN = 0.5`, `SKILL_MAX = 2.0`.
- `HR_CANDIDATE_COUNT = 3`.
- `HR_REFRESH_FEE = 10000`.
- `INCIDENTS_PER_QUARTER_RANGE = [1, 3]` (deterministic seeded schedule; Q1: 1–2, Q2: 2–3, Q3: 2–3, Q4: 1–3; typically `7–10` incidents per run from the 16-incident quarter-matched pool).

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
    cash: 650000,
    grossMonthlyRevenue: 0,
    revenueFactors: {
      baseMonthlyRevenue: 100000,
      seasonalMultiplier: 0.78,
      productFactor: 1.15,
      uptimeFactor: 0.96,
      trustFactor: 0.91,
      upgradeRevenueBonus: 1.0
    },
    monthlyPayroll: 0,
    monthlyAgentCompute: 0,
    monthlyCapexUpkeep: 0,
    monthlyElasticOpex: 0,
    activeHazardDrainPerSec: 0,
    netMonthlyCashFlow: 0,
    effectiveNetMonthlyCashFlow: 0,
    monthActualProfit: 0,
    runwayMonths: null,
    overdraftActive: false,
    quarterSpend: {                 // Reset at each quarter rollover & snapshotted into quarterlyResults
      revenue: 0,
      capex: 0,
      capexUpkeep: 0,
      elasticOpex: 0,
      payroll: 0,
      agentCompute: 0,
      incidentLoss: 0,
      hrFees: 0
    },
    cumulativeSpend: {
      capex: 0,
      capexUpkeep: 0,
      elasticOpex: 0,
      payroll: 0,
      agentCompute: 0,
      incidentLoss: 0,
      initiativeCost: 0,
      hrFees: 0
    }
  },

  kpis: {
    productQuality: 55,             // 0..100 (dev — Product, higher is better)
    securityPosture: 60,            // 0..100 (sec — Security, higher is better)
    systemUptime: 92,               // 0..100 (infra — Uptime, higher is better)
    customerTrust: 82               // 0..100 (cx — Customers, higher is better)
  },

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

  modifiers: {
    devRevenueMultiplier: 1.0,      // Permanent upgrade revenue multiplier bonus (1.0 + sum of upgrade bonuses)
    securityDrainBonus: 0,
    infraCapacityBonus: 0,
    cxTrustBufferBonus: 0,
    elasticOpexDiscount: 0,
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
    refreshFee: 10000,
    nextCandidateSeq: 4
  },

  staff: [],                        // Unit[] — BOTH humans (kind: 'human') AND AI agents (kind: 'agent')
  nextStaffSeq: 4,

  boardHistory: [],                 // { month, quarter, targetProfit, actualProfit, missedTarget }
  quarterlyResults: [
    // {
    //   quarter, targetProfit, actualProfit, missed,
    //   spend: { revenue, capex, capexUpkeep, elasticOpex, payroll, agentCompute, incidentLoss, hrFees },
    //   kpis: { productQuality, securityPosture, systemUptime, customerTrust },
    //   kpiRates: { productQuality, securityPosture, systemUptime, customerTrust },
    //   revenueFactors: { ... },
    //   monthlySnapshot: { grossMonthlyRevenue, monthlyPayroll, monthlyAgentCompute, monthlyCapexUpkeep, monthlyElasticOpex, netMonthlyCashFlow },
    //   endingCash,
    //   driftEvents: []
    // }
  ],
  quarterlyDriftLog: [],
  missedQuarterStreak: 0,
  reviewPickedRooms: [],            // Dept IDs that already selected an upgrade in the current kickoff/review

  triggeredIncidentIds: [],
  plannedIncidentMonths: [],        // scheduled slots { quarter, month, triggerProgress, triggered }
  pendingAlerts: [                  // unanswered Live Office Feed red alerts (20s countdown)
    // {
    //   id, incidentId, quarter, title, summary, category, severity, damageProfile,
    //   remainingSec, totalSec,
    //   blueOptionUnlocked, blueOptionUpgradeId, blueOptionUpgradeName,
    //   options: [/* 2 standard options + blueOption with isBlue/locked */]
    // }
  ],
  activeIncident: null,             // non-null while player has opened an alert modal ('incident_call')
  incidentHistory: [],              // { id, title, optionId, usedBlueOption, autoExpired, rolledCost, memo, month }
  memoLog: [],
  lastBoardMemo: null,
  missedBlueOptions: [],

  settings: {
    autoResumeIncidents: false
  },

  onboardingFlags: {
    firstSpend: false,
    firstMove: false,
    firstIdleNudge: false,
    ignitionComplete: false
  },

  defeatReason: null,               // null | 'insolvency' | 'trust_collapse' | 'missed_quarters'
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
      pausedReason: null | 'needs_human'
    }
  ],
  maxConcurrentDeploys: 1,          // derived = count of stationed humans (>0 means can advance)
  elasticOpexId: 'opex_...',
  elasticOpexActive: false,
  elasticIdleSeconds: 0,
  idleWarning: false,
  activeEvent: null,                // { id, incidentId, title, room, workRemaining, workTotal, currentSpeed, drainPerMonth, resolutionMemo }
  activeHazard: null                // retained as null (replaced by activeEvent in Iteration 2)
}
```

**Quarterly Upgrade & Human Build-Speed Rules**:
- Upgrades can **only** be selected during `'kickoff'` or `'quarterly_review'` (`BUY_TECH` outside those phases returns `ACTION_REJECTED` with `code: 'REVIEW_ONLY'`).
- A room can have **at most 1 active upgrade** (`deployments.length === 0`). If a room's previous upgrade has not finished by the next Quarterly Review, it continues building into the next quarter and that room cannot start a second upgrade (`code: 'UPGRADE_IN_PROGRESS'`).
- Only **non-transiting Humans** stationed in `deptId` contribute to upgrade build speed:
  - `buildSpeed = Sum(getEffectiveRoomOutput(human, deptId))`
  - **AI Agents (`kind === 'agent'`) NEVER contribute to upgrade build speed.**
  - If `buildSpeed <= 0`, the upgrade pauses (`status: 'paused', pausedReason: 'needs_human'`).
  - Otherwise `progressSec += dt * buildSpeed`. At `1.0×`, `128` work-seconds finishes right before the `135s` quarter boundary; at `1.2× + 0.8× = 2.0×`, it finishes in `64s`!
- When `progressSec >= totalSec`, the upgrade moves into `capexOwned`, permanently applies its passive buffs & unlocks its `✦ Blue Option`, and logs a memo.

---

## 3. Core Economic, Trait Rate & Valuation Equations

```text
ProductFactor = clamp(0.60 + 1.00 * (productQuality / 100), 0.60, 1.60)
UptimeFactor  = clamp(0.55 + 0.45 * (systemUptime / 100), 0.55, 1.00)
TrustFactor   = clamp(0.50 + 0.50 * (customerTrust / 100), 0.50, 1.00)
UpgradeBonus  = clamp(modifiers.devRevenueMultiplier, 0.50, 3.00)

GrossMonthlyRevenue = BaseRevenue(month) * SeasonalMultiplier(month) * ProductFactor * UptimeFactor * TrustFactor * UpgradeBonus

TotalMonthlyPayroll = Sum(humans.monthlySalary)
TotalAgentCompute   = Sum(agents.monthlyCompute)
TotalCapexUpkeep    = Sum(completedAndDeployingTech.monthlyUpkeep)
TotalElasticOpex    = Sum(activeOpex.monthlyBurn * (1 - modifiers.elasticOpexDiscount))

NetMonthlyCashFlow  = GrossMonthlyRevenue - TotalMonthlyPayroll - TotalAgentCompute - TotalCapexUpkeep - TotalElasticOpex
ActiveHazardDrain   = Sum(activeHazards.perSecDrain.cash)
```

- **Room Trait Rate (per month, exposed in `state.kpiRates`)**:
  - For each room `d` with combined multiplier `M(d)` (Humans + AI Agents stationed in `d`):
    - `baseRate(d) = (M(d) - 1.0) * 6.0` (`1.0×` = `0.0/mo`, `>1.0×` rises proportionally, `<1.0×` falls proportionally).
  - Transparent additive terms summed into `kpiRates`:
    - Completed upgrades' `effects.<kpi>MonthlyDelta`
    - Seasonal surge pressure (`-3.0/mo` on `surgeDepartments` during surge months)
    - AI Agent Security drag: each active AI Agent subtracts `agent.aiRiskPerMonth` from `kpiRates.securityPosture`
    - Uptime-to-Trust bleed: if `systemUptime < 80`, subtracts `(80 - systemUptime) * 0.12` from `kpiRates.customerTrust`
    - Active Event drain: when `dept.activeEvent` is non-null, adds each `activeEvent.drainPerMonth[trait]` directly into `kpiRates[trait]` (merged overlapping drains clamped to `>= -35/mo` per trait)
- **Human Skill Growth**: Every month, each human working inside an operating room gains `+0.05` (scaled by `dt / monthDurationSec`) to `human.skills[room]`, clamped to `[0.5, 2.0]`.
- **Quarterly AI Agent Skill Drift** (at start of Q2, Q3, Q4 — months `4, 7, 10`):
  - Deterministic PRNG swing in `[driftMin, driftMax]` (min magnitude `0.05`), clamped to `[0.5, 2.0]`, logged into `quarterlyDriftLog` and the Quarterly Status Report.
- **Victory Valuation Formula** (end of Month 12, anti-exploit):
  ```text
  NormalizedHealth = (productQuality / 100) * 0.25
                   + (securityPosture / 100) * 0.25
                   + (systemUptime / 100) * 0.25
                   + (customerTrust / 100) * 0.25
  HealthMultiplier = clamp(0.5 + NormalizedHealth * 1.3, 0.5, 1.8)
  FinalValuation   = Math.round(endingCash + Math.max(0, annualizedMonth12Profit) * HealthMultiplier)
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

export function createGame(data, options = {})
export function step(state, dtSeconds)
export function dispatch(state, action)
export function getPreview(state, action)
export function getRunSummary(state)
```

#### Canonical `SimAction` Union
- `{ type: 'START_GAME' }` — Transitions `'title'` → `'kickoff'` (or `'running'` if `skipKickoff: true` in automated tests).
- `{ type: 'START_QUARTER', speed?: 1 | 2 }` *(alias: `{ type: 'COMPLETE_QUARTERLY_REVIEW', speed?: 1 | 2 }`)* — Exits `'kickoff'` or `'quarterly_review'` into `'running'` at `speed` (default `1`).
- `{ type: 'SET_SPEED', speed: 0 | 1 | 2 }`
- `{ type: 'BUY_TECH', nodeId: string }` *(alias: `BUY_CAPEX`)* — Valid only during `'kickoff'` or `'quarterly_review'`; requires `dept.deployments.length === 0`, prerequisites in `capexOwned`, and sufficient cash. Deducts `capexCost` and starts building the upgrade (`totalSec = up.deploySeconds || UPGRADE_QUARTER_WORK`).
- `{ type: 'TOGGLE_OPEX', departmentId: DepartmentId, active?: boolean }` *(retained in engine for future iterations; not surfaced in UI during Iteration 1)*
- `{ type: 'HIRE_CANDIDATE', candidateId: string, targetRoom: DepartmentId }` — During `'kickoff'`, places hire immediately in `targetRoom`; otherwise walks out of `'hr'`.
- `{ type: 'REFRESH_CANDIDATES' }`
- `{ type: 'HIRE_STAFF', role: StaffRole, departmentId?: DepartmentId }`
- `{ type: 'DEPLOY_AGENT', modelId: string, targetRoom: DepartmentId }` — During `'kickoff'`, places bot immediately in `targetRoom`; otherwise rolls out of `'ai_lab'`.
- `{ type: 'DECOMMISSION_AGENT', agentId: string }`
- `{ type: 'MOVE_STAFF', staffId: string, targetRoom: DepartmentId }` — During `'kickoff'`, moves immediately so room multipliers preview live; otherwise walks via hallway.
- `{ type: 'OPEN_ALERT', alertId: string }` — Valid during `'running'` when `alertId` exists in `state.pendingAlerts`. Saves `preIncidentSpeed`, sets `state.activeIncident = { ...alert }`, transitions to `'incident_call'` at `speed: 0`, and emits `ALERT_OPENED`.
- `{ type: 'CHOOSE_INCIDENT_OPTION', optionId: string }` — Valid during `'incident_call'`. Removes the matching alert from `pendingAlerts`, rolls deterministic cost (`costRange`), immediate KPI deltas (`immediateKpiRanges`), and room work (`workRange`), creates/stacks `departments[room].activeEvent`, clears `activeIncident`, and resumes straight into `'running'` at `preIncidentSpeed || 1`.
- `{ type: 'DEPLOY_AND_RESUME', speed?: 1 | 2 }`
- `{ type: 'SET_SETTING', key: 'autoResumeIncidents', value: boolean }`
- `{ type: 'RESTART', seed?: number }`

#### Canonical `SimEvent` Types
- `'GAME_STARTED'`, `'KICKOFF_STARTED'`, `'QUARTER_STARTED'`, `'SPEED_CHANGED'`
- `'TECH_QUEUED'`, `'TECH_PAUSED'`, `'TECH_COMPLETED'`, `'CAPEX_PURCHASED'`
- `'OPEX_TOGGLED'`, `'OPEX_IDLE_WARNING'`
- `'CANDIDATE_HIRED'`, `'CANDIDATES_REFRESHED'`, `'STAFF_HIRED'`
- `'AGENT_DEPLOYED'`, `'AGENT_DECOMMISSIONED'`, `'AGENT_DRIFTED'`
- `'STAFF_DISPATCHED'`, `'STAFF_ARRIVED'`
- `'ALERT_ADDED'`, `'ALERT_OPENED'`, `'ALERT_EXPIRED'`, `'EVENT_EXECUTED'`, `'EVENT_CLEARED'`
- `'INCIDENT_TRIGGERED'`, `'INCIDENT_OPTION_CHOSEN'`, `'BLUE_OPTION_USED'`, `'HAZARD_CLEARED'`, `'HAZARD_EXPIRED'`, `'INCIDENT_RESOLVED'`
- `'MONTH_ADVANCED'`, `'QUARTERLY_REVIEW_STARTED'`, `'BOARD_MEMO'`
- `'OVERDRAFT_WARNING'`, `'VICTORY'`, `'DEFEAT'`, `'ACTION_REJECTED'`

---

## 5. Data Pack JSON Schemas (`public/src/data/*.json`)

- **`fiscalCalendar.json`**: 12 months (`1..12`), `monthDurationSec: 45`, 4 quarters (`1..4`) with `targetProfit` matching sum of constituent months.
- **`upgrades.json`**: **20 Master List upgrades** (5 per operating department). Most have `requires: []`; only genuine technical dependencies specify `requires: [...]` (e.g., `capex_sec_phish_keys` requires `sec_sso_mfa`). Each upgrade uses `deploySeconds: 128` (`UPGRADE_QUARTER_WORK`) and specifies monthly trait deltas (`productQualityMonthlyDelta`, `securityPostureMonthlyDelta`, `systemUptimeMonthlyDelta`, `customerTrustMonthlyDelta`, `devRevenueMultiplierDelta`). All `✦ Blue Option` IDs referenced by `incidents.json` live in `capex`.
- **`agents.json`**: 4 AI Agent models with `setupCost`, `monthlyCompute`, `baseSkill`, `aiRiskPerMonth` (Security Defense drag), `driftMin`, `driftMax`.
- **`candidates.json`**: HR Hiring Desk pool (`poolSize: 3`, matched `portraitPools.female` / `portraitPools.male`).
- **`incidents.json`** (`version: 2`): **16 quarter-specific incidents** (exact `4` per quarter Q1..Q4 across all 6 categories: `ransomware`, `rogue_ai`, `viral_ddos`, `phishing_fraud`, `supply_chain`, `compliance`). Every `blueOption.requiredUpgradeId` exists in `upgrades.json -> capex`, and **Q1 incidents ONLY reference root upgrades (`requires: []`)**. Schema per incident:
  - `id`, `title`, `category`, `severity` (`1..3`), `isOnboarding` (boolean), `quarter` (`1..4`), `minMonth`/`maxMonth` (matching quarter: Q1 `1–3`, Q2 `4–6`, Q3 `7–9`, Q4 `10–12`), `damageProfile` (`'short_term' | 'long_term' | 'both'`), `summary`.
  - `options`: exact `2` standard options (exact `1` with `isWorstDefault: true`, executed if unanswered after `20s`), plus `blueOption` (`isWorstDefault: false`, `requiredUpgradeId`).
  - Each option (and `blueOption`) defines:
    - `id`, `label`, `description` (realistic & slightly ambiguous; no exact seconds or exact numbers)
    - `isWorstDefault` (boolean), `damageProfile` (`'short_term' | 'long_term' | 'both'`)
    - `costRange`: `[minCost, maxCost]` (non-negative USD integers)
    - `affectedTraits`: `1..4` keys from `['productQuality', 'securityPosture', 'systemUptime', 'customerTrust']`
    - `immediateKpiRanges`: map of trait key → `[minDelta, maxDelta]` (may be `{}`)
    - `roomImpacts`: `1..3` objects `{ room: DepartmentId, title: string, workRange: [minWork, maxWork], drainPerMonth: { [trait]?: negNum } }`
    - `resolutionMemo`: string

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
