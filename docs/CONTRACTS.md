# Machine Speed — Architecture & Schema Contracts

> **Single Source of Truth** for all simulation modules, UI modules, services, data packs, and automated tests.
> Every module communicates strictly across these contracts. Do not invent ad-hoc field names or reach across module internals.
>
> **Baseline & Next Phase (Commit `0a6b63a`, 2026-12-18)**: Visual & core interactive baseline is verified (`10/10` Python meta-tests, `17/17` browser ES module tests). **Next Phase — Gameplay Refinements (Subject to Major Change)**: Graphics and spatial UI are now ready for real playtesting; expect mechanics, economic formulas, Tech Trees, AI agent behavior, incidents, pacing, and win/loss rules documented below to change significantly (possibly dramatically) during playtest iteration. Treat current mechanics and tuning numbers as a **playable baseline**, not frozen gospel.

---

## 1. Tech Stack & Runtime Invariants

- **Product**: **Machine Speed** — playful, 3-minute-readable executive roguelite for **Après Cyber** (Park City, UT). Player is CIO of **AI Pets Co.** across FY26 (12 months), running a **7-room fauxel-art office** paired with a right-hand **Quarterly Board Report** sidebar.
- **Zero-Dependency Static Stack**: Native HTML5 + Fauxel-Art PNG backdrops/portraits + Declarative Inline SVG (characters, AI agents, pets, wrenches, hazards, slide chart) + Modern Vanilla CSS + Modular ES Modules (`type="module"`). Zero build chain, zero npm runtime packages, zero CDN fonts/scripts.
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
    - Emerald `#047857` (`●` / `✓`) — healthy / profit / strong skill match / completed tech
    - Amber `#B45309` (`▲` / `⚠`) — warning / burnout `> 50` / deploying paused (`needs_human`) / idle OpEx / AI drift down
    - Crimson `#B91C1C` (`◆` / `✕`) — critical / active hazard / deficit / cyber risk spike
    - Cobalt `#1D4ED8` (`✦`) — Tech Tree Blue Option unlock / AI Agent highlight

### 1.1 Office Rendering & Fauxel-Art Asset Paths
- **Unified Shaded Fauxel Pixel-Art Building**: The 7-room office (`hr`, `conference`, `ai_lab`, `dev`, `sec`, `infra`, `cx`) renders over **ONE continuous close-to-top-down pixel-art building PNG** inside the `920×760` SVG (`image-rendering: pixelated;`, `230×190` virtual grid upscaled `4×` nearest-neighbor):
  - `public/assets/building_daylight.png` (Alpine Executive Daylight)
  - `public/assets/building_dark.png` (Dark Slate evening office with warm desk/pod/monitor glows)
  - Regenerated deterministically via `python3 scripts/generate_building_art.py` (pure Python 3 stdlib `zlib`+`struct`, zero pip deps).
  - Shared walls, open doorways onto a continuous T-shaped Main Hallway, and station-interacting 3-tone SVG pixel sprites (`shape-rendering="crispEdges"`), ambient animations (steam, server LEDs, radar sweep, pod eyes, hazard flames), and **zero redundant bottom person/agent chip bars** (`>= 48×48px` unit hit targets).
- **Unified Pixel-Art Avatars**: Separate HR portrait image files are no longer rendered in the UI. Instead, **HR Hiring Desk**, **In-Room Office Sprites**, and the **In-Room Profile Summary Card** share one deterministic code-drawn shaded pixel-art avatar renderer (`avatarId` / `portraitId` palette mapping), so every hired human looks identical in HR and inside the office. Legacy `public/assets/portrait_*.{jpg,svg}` and `public/assets/room_*.{jpg,svg}` remain on disk as reference assets only.
- **In-Room Profile Summary Card**: Clicking a person or AI bot opens a compact Profile Summary Card anchored inside their current room (no header inspect bar, no bulky floor drop banners). Hovering over any operating room highlights both that destination room and the matching department row inside the Profile Summary Card.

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
  | 'running'
  | 'incident_call'
  | 'tactical_pause'
  | 'quarterly_review'
  | 'victory'
  | 'defeat';
type SpeedSetting = 0 | 1 | 2;
```

| `RoomId` | Friendly Label | Type | 1-to-1 KPI / Diegetic Role | Bounds | Safer Direction | Start |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `'dev'` | Product / Dev | Operating | `aiExposure` *(Cyber Risk)* | `0..100` | Lower | `15` |
| `'sec'` | Security | Operating | `securityPosture` *(Security Defense)* | `0..100` | Higher | `55` |
| `'infra'` | Servers & Cloud | Operating | `systemUptime` *(Server Uptime)* | `0..100` | Higher | `98` |
| `'cx'` | Support | Operating | `customerTrust` *(Happy Customers)* | `0..100` | Higher | `85` |
| `'hr'` | HR Office | Support | Hiring Desk (3 random human candidates) | — | — | — |
| `'ai_lab'` | AI Lab | Support | Agent Foundry + Live AI Pets habitat | — | — | — |
| `'conference'` | Conference Room | Support | Executive flavor + lights up during Quarterly Board Reviews | — | — | — |

### 2.2 Fixed Constants
- `TICK_DT = 0.1` seconds (10 fixed logical ticks per simulated second).
- `MONTH_DURATION_SEC = 78` seconds at `1×` (12 months = `936s` active play + paused calls ≈ `18–20` min run).
- `STARTING_CASH = 650000` (USD).
- `OVERDRAFT_LIMIT = -50000` (`cash < -50000` triggers immediate Insolvency defeat).
- `IDLE_OPEX_WARNING_SEC = 10` (active Elastic OpEx with no matching hazard/surge for `> 10s` flags `idleWarning: true`).
- `BURNOUT_WARNING_THRESHOLD = 50` (humans only; hidden in UI until `burnout > 50`; output tapers smoothly above `50`).
- `STANDARD_TRANSIT_SEC = 2.0` (corridor travel time; Generalists & fast bots sprint faster via `sprintSpeed`).
- `QUARTERLY_REVIEW_MONTHS = [3, 6, 9]`.
- `QUARTERLY_DRIFT_MONTHS = [4, 7, 10]` (start of Q2, Q3, Q4 — each active AI Agent's skill drifts randomly UP or DOWN).
- `HUMAN_SKILL_GROWTH_PER_MONTH = 0.05` (capped at `SKILL_MAX = 2.0`).
- `SKILL_MIN = 0.5`, `SKILL_MAX = 2.0`.
- `HR_CANDIDATE_COUNT = 3`.
- `HR_REFRESH_FEE = 10000`.
- `MAX_INCIDENTS_PER_RUN = 7` (1 Month-2 onboarding + 2 in Q2 + 2 in Q3 + 1–2 in Q4).

### 2.3 Canonical `GameState` Shape (JSON-Serializable)
```js
{
  seed: 20260401,                   // uint32 PRNG seed
  rngState: 20260401,               // internal deterministic mulberry32 state
  phase: 'title',                   // GamePhase
  speed: 0,                         // 0 = paused, 1 = 1x, 2 = 2x
  elapsedSec: 0,                    // total active simulated seconds
  month: 1,                         // integer 1..12
  monthProgress: 0,                 // float 0.0..1.0
  quarter: 1,                       // integer 1..4
  simTick: 0,                       // integer count of fixed 0.1s ticks executed
  tickAccumulator: 0,               // fractional seconds awaiting next fixed tick

  treasury: {
    cash: 650000,
    grossMonthlyRevenue: 0,
    monthlyPayroll: 0,              // sum of human monthlySalary
    monthlyAgentCompute: 0,         // sum of AI agent monthlyCompute
    monthlyCapexUpkeep: 0,          // sum of completed/deploying tech monthlyUpkeep
    monthlyElasticOpex: 0,          // sum of active elastic OpEx monthlyBurn (discounted)
    activeHazardDrainPerSec: 0,
    netMonthlyCashFlow: 0,          // excluding temporary per-sec incident drains
    effectiveNetMonthlyCashFlow: 0, // including annualized active hazard drain
    monthActualProfit: 0,           // accumulated profit for current month
    runwayMonths: null,             // null if cashFlow >= 0, else max(0, (cash - OVERDRAFT_LIMIT) / abs(flow))
    overdraftActive: false,         // true when cash < 0 && cash >= -50000
    cumulativeSpend: {
      capex: 0,
      elasticOpex: 0,
      payroll: 0,
      agentCompute: 0,
      incidentLoss: 0,
      initiativeCost: 0,
      hrFees: 0
    }
  },

  kpis: {
    aiExposure: 15,                 // 0..100 (dev — Cyber Risk)
    securityPosture: 55,            // 0..100 (sec — Security Defense)
    systemUptime: 98,               // 0..100 (infra — Server Uptime)
    customerTrust: 85               // 0..100 (cx — Happy Customers)
  },

  modifiers: {
    devRevenueMultiplier: 1.0,
    aiExposureGrowthBonus: 0,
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
    candidates: [                   // ALWAYS length 3 (HR_CANDIDATE_COUNT)
      // CandidateProfile[]
    ],
    refreshFee: 10000,
    nextCandidateSeq: 4
  },

  staff: [
    // Unit[] — contains BOTH humans (kind: 'human') AND AI agents (kind: 'agent')
  ],
  nextStaffSeq: 4,

  boardHistory: [
    // { month, quarter, targetProfit, actualProfit, missedTarget }
  ],
  quarterlyResults: [
    // { quarter, targetProfit, actualProfit, missed }
  ],
  quarterlyDriftLog: [
    // { quarter, agentId, agentName, oldSkill, newSkill, delta, message }
  ],
  missedQuarterStreak: 0,
  activeInitiatives: [],
  pendingInitiativeChoices: [],

  triggeredIncidentIds: [],
  plannedIncidentMonths: [],
  activeIncident: null,
  incidentHistory: [],
  memoLog: [
    // recent plain-English ticker items (newest first, capped e.g. 20)
    // { id, month, text, tone: 'info' | 'good' | 'warn' | 'bad' }
  ],
  lastBoardMemo: null,              // { text, tone, timeRemainingSec } | null
  missedBlueOptions: [],

  settings: {
    autoResumeIncidents: false
  },

  onboardingFlags: {
    firstSpend: false,              // retired on first Hire, Agent deploy, OpEx ON, or Tech start
    firstMove: false,               // retired on first unit reassignment
    firstIdleNudge: false,
    ignitionComplete: false
  },

  defeatReason: null,               // null | 'insolvency' | 'trust_collapse' | 'missed_quarters'
  summary: null                     // RunSummary | null
}
```

#### `DepartmentState`
```js
{
  id: 'dev' | 'sec' | 'infra' | 'cx',
  capexOwned: [],                   // COMPLETED tech node IDs (unlock Blue Options & passive buffs!)
  deployments: [                    // Active / queued Tech Tree builds in this room
    {
      nodeId: 'capex_sec_phish_keys',
      name: 'Hardware FIDO2 Keys',
      shortName: 'FIDO2 Keys',
      progressSec: 6.4,
      totalSec: 18,
      status: 'deploying' | 'paused' | 'queued',
      pausedReason: null | 'needs_human' | 'waiting_slot'
    }
  ],
  maxConcurrentDeploys: 1,          // derived each tick = count of non-transiting HUMANS in this room
  elasticOpexId: 'opex_...',
  elasticOpexActive: false,
  elasticIdleSeconds: 0,
  idleWarning: false,
  activeHazard: null                // ActiveHazard | null
}
```
**Human-Gated Concurrency Rule**:
- Only **non-transiting humans** (`kind === 'human' && targetRoom === null && room === deptId`) contribute a Tech Tree deployment slot.
- **AI Agents (`kind === 'agent'`) NEVER unlock Tech Tree deployment slots.**
- Up to `maxConcurrentDeploys` items in `deployments` advance simultaneously (`status = 'deploying'`).
  - If `maxConcurrentDeploys === 0`, all items in `deployments` pause with `status: 'paused', pausedReason: 'needs_human'`.
  - If `deployments.length > maxConcurrentDeploys`, the first `maxConcurrentDeploys` items deploy and the rest wait with `status: 'queued', pausedReason: 'waiting_slot'`.
- When `progressSec >= totalSec`, the node moves out of `deployments` into `capexOwned`, applies its permanent effects & unlocks its `✦ Blue Option`, and logs a celebration memo!

#### `Unit` (Human or AI Agent in `state.staff`)
```js
// Human Employee (kind: 'human')
{
  id: 'st_1',
  kind: 'human',
  name: 'Alice',
  initials: 'AL',
  title: 'Former SOC Night-Shift Lead',
  bio: 'Lives on espresso and packet captures.',
  portraitId: 'portrait_1',         // drives deterministic pixel-art avatar palette (matched 1-to-1 from HR!)
  avatarId: 'portrait_1',           // alias copied from HR candidate for unified sprite rendering
  role: 'sec',                      // 'dev' | 'sec' | 'infra' | 'cx' | 'generalist'
  room: 'sec',                      // current room ('hr' briefly on spawn while walking!)
  originRoom: null,                 // 'hr' or previous room while in transit
  targetRoom: null,                 // destination OperatingRoomId while walking
  transitProgress: 0,               // 0.0..1.0
  transitDurationSec: 2.0,
  skills: {                         // gradually improves (+0.05/mo) in active room, capped at 2.0
    dev: 0.85,
    sec: 1.50,
    infra: 0.90,
    cx: 0.80
  },
  initialSkills: {                  // immutable starting snapshot for UI "+0.XX×" growth tags
    dev: 0.85,
    sec: 1.50,
    infra: 0.90,
    cx: 0.80
  },
  burnout: 0,                       // 0..100 (amber ring > 50; recovers in calm rooms)
  monthlySalary: 15000,
  hiredMonth: 1
}

// AI Agent (kind: 'agent')
{
  id: 'ag_1',
  kind: 'agent',
  modelId: 'agent_copilot_pro',
  name: 'PromptPaw Pro #1',
  initials: 'AI',
  title: 'Autonomous Copilot',
  color: '#6366F1',
  tier: 2,
  room: 'cx',                       // current room ('ai_lab' briefly on spawn while rolling out!)
  originRoom: null,
  targetRoom: null,
  transitProgress: 0,
  transitDurationSec: 1.5,
  skill: 1.05,                      // uniform across rooms; DRIFTS randomly once per quarter (0.5..2.0)
  aiRiskPerMonth: 3.5,              // continuously increases kpis.aiExposure while active
  driftMin: -0.30,
  driftMax: 0.30,
  lastDriftDelta: 0,                // last quarterly swing (for UI badge)
  burnout: 0,                       // always 0 (AI agents don't burn out!)
  monthlySalary: 11500,             // alias = monthlyCompute for uniform payroll/UI display
  monthlyCompute: 11500,
  hiredMonth: 2
}
```
- **Compatibility note**: For humans, `unit.skills[deptId]` gives the live skill multiplier in `deptId`. For agents, `unit.skill` applies in every operating room.

#### `CandidateProfile` (inside `state.hr.candidates`)
```js
{
  id: 'cand_1',
  name: 'Maya',
  initials: 'MA',
  title: 'Cloud Cost Whisperer',
  bio: 'Turned a $90k AWS surprise into a meme and saved the quarter.',
  portraitId: 'portrait_3',         // deterministic pixel-art avatar palette ID
  avatarId: 'portrait_3',           // alias matching sprite palette in office & Profile Summary Card
  primaryRole: 'infra',             // 'dev' | 'sec' | 'infra' | 'cx' | 'generalist'
  skills: { dev: 0.85, sec: 0.90, infra: 1.45, cx: 0.80 },
  hireFee: 32000,
  monthlySalary: 14500
}
```

#### `ActiveHazard` & `ActiveIncident`
Unchanged structural contract from M1/M2:
- `ActiveHazard`: `{ id, incidentId, room, title, description, durationSec, remainingSec, workRequired, workDone, isPrimary, perSecDrain, cascadeOnExpire, expired, cleared }`
- `ActiveIncident`: `{ id, title, category, severity, isOnboarding, summary, step, chosenOptionId, usedBlueOption, blueOptionUnlocked, blueOptionUpgradeId, blueOptionUpgradeName, options, hazardsSpawned, hazardsCleared, hazardsExpired, resolutionMemo }`

#### `RunSummary` (Returned by `getRunSummary(state)` & Passed to `LeaderboardAdapter.submitRun`)
```js
{
  id: 'run_<seed>_<timestamp>',
  seed: 20260401,
  outcome: 'victory' | 'defeat',
  defeatReason: null,
  monthsSurvived: 12,
  endingCash: 920000,
  annualizedMonth12Profit: 1450000,
  healthMultiplier: 1.42,           // clamped 0.5..1.8
  finalValuation: 2979000,
  archetype: { id, title, tagline },
  kpis: { aiExposure, securityPosture, systemUptime, customerTrust },
  spendBreakdown: {
    capex: 365000,
    elasticOpex: 128000,
    payroll: 540000,
    agentCompute: 64000,
    incidentLoss: 45000,
    initiativeCost: 60000,
    hrFees: 32000
  },
  humanCount: 5,
  agentCount: 2,
  techsCompleted: 8,
  incidentsResolved: 6,
  blueOptionsUsed: 2,
  missedBlueOption: null,
  completedAt: '2026-12-18T22:00:00.000Z'
}
```

---

## 3. Core Economic, Growth & Drift Equations

```text
GrossMonthlyRevenue = BaseRevenue(month) * SeasonalMultiplier(month) * DevRevenueMultiplier * CustomerTrustFactor
  where CustomerTrustFactor = clamp(0.45 + 0.55 * (customerTrust / 100), 0.45, 1.05)

TotalMonthlyPayroll = Sum(humans.monthlySalary)
TotalAgentCompute   = Sum(agents.monthlyCompute)
TotalCapexUpkeep    = Sum(completedAndDeployingTech.monthlyUpkeep)
TotalElasticOpex    = Sum(activeOpex.monthlyBurn * (1 - modifiers.elasticOpexDiscount))

NetMonthlyCashFlow  = GrossMonthlyRevenue - TotalMonthlyPayroll - TotalAgentCompute - TotalCapexUpkeep - TotalElasticOpex
ActiveHazardDrain   = Sum(activeHazards.perSecDrain.cash)
```

- **Human Skill Growth**: Every month, each human working inside an operating room gains `+0.05` (scaled by `dt / monthDurationSec`) to `human.skills[room]`, clamped to `[0.5, 2.0]`.
- **AI Agent Cyber Risk**: Each active AI Agent continuously adds `agent.aiRiskPerMonth` per month to `kpis.aiExposure`.
- **Quarterly AI Agent Skill Drift** (at start of Q2, Q3, Q4 — months `4, 7, 10`):
  - For each active agent (`kind === 'agent'`), roll deterministic PRNG delta in `[driftMin, driftMax]` (avoiding flat `0` — minimum magnitude `0.05`).
  - Clamp `agent.skill = clamp(round2(agent.skill + delta), 0.5, 2.0)`.
  - Append entry to `state.quarterlyDriftLog` and `state.memoLog`, emitting `'AGENT_DRIFTED'`.
- **Victory Valuation Formula** (end of Month 12, anti-exploit):
  ```text
  PostureGap       = securityPosture - aiExposure              // -100..+100
  NormalizedHealth = (systemUptime / 100) * 0.35
                   + (customerTrust / 100) * 0.35
                   + clamp((PostureGap + 100) / 200, 0, 1) * 0.30
  HealthMultiplier = clamp(0.5 + NormalizedHealth * 1.3, 0.5, 1.8)
  FinalValuation   = Math.round(endingCash + Math.max(0, annualizedMonth12Profit) * HealthMultiplier)
  ```

---

## 4. Module API Contracts

### 4.1 Simulation Engine — `public/src/engine/sim.js`
Pure, zero-DOM ES module.

```js
export const TICK_DT = 0.1;
export const MONTH_DURATION_SEC = 78;
export const OVERDRAFT_LIMIT = -50000;

export function createGame(data, options = {})
// data = { fiscalCalendar, upgrades, incidents, initiatives, agents, candidates }
export function step(state, dtSeconds)
export function dispatch(state, action)
export function getPreview(state, action)
export function getRunSummary(state)
```

#### Canonical `SimAction` Union
- `{ type: 'START_GAME' }`
- `{ type: 'SET_SPEED', speed: 0 | 1 | 2 }`
- `{ type: 'BUY_TECH', nodeId: string }` *(alias: `{ type: 'BUY_CAPEX', upgradeId: string }` accepted for backward compatibility)* — deducts `capexCost`, verifies prerequisite `requires[]` are in `capexOwned`, queues deployment in `departments[node.department].deployments` (runs immediately if room has free human slot, pauses as `needs_human` if 0 humans in room).
- `{ type: 'TOGGLE_OPEX', departmentId: DepartmentId, active?: boolean }`
- `{ type: 'HIRE_CANDIDATE', candidateId: string, targetRoom: DepartmentId }` — hires a human from `state.hr.candidates`, spawns them in `'hr'` walking to `targetRoom`, refills the slot with a fresh random candidate.
- `{ type: 'REFRESH_CANDIDATES' }` — deducts `state.hr.refreshFee` and regenerates all 3 HR candidates.
- `{ type: 'HIRE_STAFF', role: StaffRole, departmentId?: DepartmentId }` *(optional legacy helper mapped to matching archetype if used in scripts/tests)*
- `{ type: 'DEPLOY_AGENT', modelId: string, targetRoom: DepartmentId }` — buys an AI Agent from `agents.json`, spawns it in `'ai_lab'` rolling out to `targetRoom`.
- `{ type: 'DECOMMISSION_AGENT', agentId: string }` — removes an AI Agent to immediately shed monthly compute OpEx & cyber risk.
- `{ type: 'MOVE_STAFF', staffId: string, targetRoom: DepartmentId }` — works for BOTH humans and AI agents! Moving a human out of a room may pause an active Tech Tree deployment (`needs_human`).
- `{ type: 'CHOOSE_INCIDENT_OPTION', optionId: string }`
- `{ type: 'DEPLOY_AND_RESUME', speed?: 1 | 2 }`
- `{ type: 'CHOOSE_INITIATIVE', initiativeId: string }`
- `{ type: 'SET_SETTING', key: 'autoResumeIncidents', value: boolean }`
- `{ type: 'RESTART', seed?: number }`

#### Canonical `SimEvent` Types
- `'GAME_STARTED'`, `'SPEED_CHANGED'`
- `'TECH_QUEUED'`, `'TECH_PAUSED'`, `'TECH_COMPLETED'`, `'CAPEX_PURCHASED'` (emitted on completion for compat)
- `'OPEX_TOGGLED'`, `'OPEX_IDLE_WARNING'`
- `'CANDIDATE_HIRED'`, `'CANDIDATES_REFRESHED'`, `'STAFF_HIRED'`
- `'AGENT_DEPLOYED'`, `'AGENT_DECOMMISSIONED'`, `'AGENT_DRIFTED'`
- `'STAFF_DISPATCHED'`, `'STAFF_ARRIVED'`
- `'INCIDENT_TRIGGERED'`, `'INCIDENT_OPTION_CHOSEN'`, `'BLUE_OPTION_USED'`, `'HAZARD_CLEARED'`, `'HAZARD_EXPIRED'`, `'INCIDENT_RESOLVED'`
- `'MONTH_ADVANCED'`, `'QUARTERLY_REVIEW_STARTED'`, `'INITIATIVE_CHOSEN'`, `'BOARD_MEMO'`
- `'OVERDRAFT_WARNING'`, `'VICTORY'`, `'DEFEAT'`, `'ACTION_REJECTED'`

#### `PreviewResult` Shapes (`getPreview`)
- `BUY_TECH` / `BUY_CAPEX`: `{ valid, reason, cashDelta, newCash, monthlyBurnDelta, newNetMonthlyCashFlow, deploySeconds, willPauseForHuman, missingPrereqs, unlocksBlueOptionLabel }`
- `TOGGLE_OPEX`: `{ valid, reason, nextActive, monthlyBurnDelta, newNetMonthlyCashFlow }`
- `HIRE_CANDIDATE`: `{ valid, reason, cashDelta, newCash, monthlyBurnDelta, newNetMonthlyCashFlow, targetRoom, candidateName, skills }`
- `DEPLOY_AGENT`: `{ valid, reason, cashDelta, newCash, monthlyBurnDelta, newNetMonthlyCashFlow, aiRiskPerMonth, targetRoom, modelName }`
- `SELECT_STAFF`: `{ valid, staffId, kind, role, rooms: { dev, sec, infra, cx } }` where each room entry is `{ multiplier, label, transitSec, isHome, hasHazard, burnoutFactor, effectiveRate, unlocksDeploySlot }`.

---

### 4.2 Services (Unchanged Adapters)
- **`public/src/services/leaderboard.js`**: `LocalLeaderboardStore` implementing async `LeaderboardAdapter` (`submitRun(summary)`, `listTop(limit)`, `clear()`).
- **`public/src/services/audio.js`**: `AudioEngine` implementing `playChime(eventType)`, `setMuted(bool)`, `isMuted()`, `registerPack(handlers)`.

---

## 5. Data Pack JSON Schemas (`public/src/data/*.json`)

### 5.1 `fiscalCalendar.json`
12 months (`1..12`), 4 quarters (`1..4`) with `targetProfit` matching sum of constituent months, `seasonalMultiplier`, `surgeActive`, `surgeDepartments`, `milestoneIcon`, `milestoneLabel`, `boardNote`.

### 5.2 `upgrades.json` (Branching 5-Node Tech Trees + 4 Elastic OpEx)
- `capex`: **20 Tech Tree nodes** (5 per operating department in a clean `T1(col 0), T1(col 1) → T2(col 0), T2(col 1) → T3(col 0)` diamond DAG). Each node has:
  `id`, `department`, `tier` (`1|2|3`), `col` (`0|1`), `requires` (`string[]`), `name`, `shortName`, `capexCost`, `monthlyUpkeep`, `deploySeconds`, `summary`, `description`, `effects`, `unlocksBlueOptionLabel` (`string | null`).
  - Note: All 8 flagship Blue Option IDs referenced by `incidents.json` live inside `capex`.
- `elasticOpex`: **4 Elastic OpEx burst services** (1 per operating department).
- `staffArchetypes`: **5 Archetypes** (fallback metadata & compatibility).
- `starterStaff`: **3 Starter Humans** (`Alice`/`sec`, `Marcus`/`infra`, `Priya`/`cx`, each with `kind: 'human'`, `portraitId`, `title`, `bio`, `skills: { dev, sec, infra, cx }`).
- `staffNamePool`: Fallback name array.

### 5.3 `agents.json` (AI Lab Agent Foundry)
```json
{
  "version": 1,
  "driftRangeNote": "Each active AI agent drifts randomly once per quarter (Q2, Q3, Q4).",
  "models": [
    {
      "id": "agent_intern_bot",
      "name": "FetchBot Lite",
      "shortName": "FetchBot",
      "tier": 1,
      "color": "#0EA5E9",
      "setupCost": 25000,
      "monthlyCompute": 5500,
      "baseSkill": 0.75,
      "aiRiskPerMonth": 2.0,
      "driftMin": -0.25,
      "driftMax": 0.25,
      "sprintSpeed": 1.25,
      "description": "Cheap cheerful helper. Great for ticket floods; loves bad dog puns."
    }
  ]
}
```

### 5.4 `candidates.json` (HR Office Hiring Desk Pool)
```json
{
  "version": 1,
  "poolSize": 3,
  "refreshFee": 10000,
  "humanGrowth": { "perMonthWorked": 0.05, "maxSkill": 2.0 },
  "skillBounds": { "min": 0.5, "max": 2.0 },
  "portraits": ["portrait_1", "portrait_2", "portrait_3", "portrait_4", "portrait_5", "portrait_6"],
  "portraitPools": {
    "female": { "portraits": ["portrait_1", "portrait_3", "portrait_6"], "names": ["Maya", "Sora", "..."] },
    "male":   { "portraits": ["portrait_2", "portrait_4", "portrait_5"], "names": ["Devon", "Kenji", "..."] }
  },
  "names": ["Maya", "Devon", "..."],
  "archetypes": [
    {
      "id": "arch_sec_hawk",
      "primaryRole": "sec",
      "title": "Former SOC Night-Shift Lead",
      "bio": "Spots rogue cron jobs before their first cup of coffee cools.",
      "hireFeeRange": [28000, 38000],
      "salaryRange": [13500, 16000],
      "primarySkillRange": [1.30, 1.55],
      "otherSkillRange": [0.70, 1.05]
    }
  ]
}
```

### 5.5 `incidents.json`
12 crafted incidents (2 per category across `ransomware`, `rogue_ai`, `viral_ddos`, `phishing_fraud`, `supply_chain`, `compliance`), including Month-2 `isOnboarding: true`. Every `blueOption.requiredUpgradeId` MUST exist in `upgrades.json -> capex`, and every `hazards[].room` MUST be an operating department (`dev|sec|infra|cx`).

### 5.6 `initiatives.json`
9 Quarterly Strategic Initiative cards (3 each for Q1, Q2, Q3).

---

## 6. Key Architectural Decisions

- **2026-12-18 — 7-Room Fauxel-Art Office + Side Quarterly Report**: Moves telemetry into a crisp executive Quarterly Report sidebar so the office itself becomes the playful star of the screen—readable in under 3 minutes by non-technical executives.
- **2026-12-18 — Humans vs. AI Agents Asymmetry**: Only humans unlock Tech Tree deployment slots and grow skills over time (`+0.05/mo`); AI agents deliver fast scalable throughput with zero burnout, **raise Cyber Risk continuously**, and **drift randomly up or down once per quarter** — making hybrid staffing an authentic executive gamble.
- **2026-12-18 — Uniform 2-2-1 Branching Tech Trees**: All 4 operating departments share an identical 5-node diamond DAG (`T1 × 2 → T2 × 2 → T3 × 1`) with human-gated concurrent deployment timers.
- **2026-12-18 — Zero-Dependency Static Architecture & Strict CSP**: Native ES modules, inline SVG, local fauxel PNGs, and Python/browser tests keep offline conference demos rock solid.
- **2026-12-18 — Conference Room Gathering Choreography**: The 8-chair Conference Room stays empty during normal play; during `quarterly_review` and `victory`, all units visually walk through the hallway into the unobstructed Conference Room above the dialog with steaming mugs, then return to their exact stations afterward without mutating `sim.js` room assignments or pausing Tech Tree deploys.
- **2026-12-18 — Unified Pixel-Art Avatars & In-Room Profile Summary Cards**: Shared 3-tone shaded SVG pixel avatar helper (`renderUnitAvatarSvg`) keeps HR candidates, office sprites, and compact In-Room Profile Summary Cards visually identical (`initialSkills` powers `+0.XX×` growth tags; hover-synced room highlights replace header inspect bar and bulky floor banners).
- **2026-12-18 — Baseline Ready for Gameplay Refinements**: As of commit `0a6b63a`, the fauxel visual shell and core interactions are stable enough to shift into playtest-driven gameplay iteration, where simulation rules and tuning numbers are expected to evolve substantially.
