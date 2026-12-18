# Machine Speed — Architecture & Schema Contracts

> **Single Source of Truth** for all simulation modules, UI modules, services, data packs, and automated tests.
> Every module communicates strictly across these contracts. Do not invent ad-hoc field names or reach across module internals.

---

## 1. Tech Stack & Runtime Invariants

- **Product**: **Machine Speed** — pausable real-time executive roguelite for **Après Cyber** (Park City, UT). Player is CIO of **AI Pets Co.** across a 12-month fiscal year (FY26).
- **Zero-Dependency Static Stack**: Native HTML5 + Declarative Inline SVG + Modern Vanilla CSS + Modular ES Modules (`type="module"`). Zero build chain, zero npm runtime packages, zero CDN fonts/scripts.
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
  - No Bottom Bar — 4 uniform 3-band room cards house all department controls.
- **Color & Accessibility Tokens** (`public/styles/tokens.css`, WCAG AA `>= 4.5:1`):
  - Default theme: **Alpine Executive Daylight** (`--bg-canvas: #F8FAFC`, `--bg-surface: #FFFFFF`, `--border-subtle: #E2E8F0`, `--ink-primary: #0F172A`, `--ink-secondary: #334155`).
  - Optional toggle in `•••` menu: **Dark Slate** (`data-theme="dark"`).
  - Invariant semantic hues paired with redundant shape/icon glyphs:
    - Emerald `#047857` (`●` / `✓`) — healthy / profit / `1.5×` match
    - Amber `#B45309` (`▲` / `⚠`) — warning / burnout `> 50` / `0.8×` cross-trained / idle OpEx
    - Crimson `#B91C1C` (`◆` / `✕`) — critical / active hazard / deficit
    - Cobalt `#1D4ED8` (`✦`) — CapEx Blue Option / unlock badge

---

## 2. Canonical Domain Constants & Types

### 2.1 Strictly Orthogonal Departments
```ts
type DepartmentId = 'dev' | 'sec' | 'infra' | 'cx';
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

| `DepartmentId` | Label | 1-to-1 KPI Key in `state.kpis` | Bounds | Safer Direction | Start |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `'dev'` | Product / Dev | `aiExposure` | `0..100` | Lower | `15` |
| `'sec'` | Security | `securityPosture` | `0..100` | Higher | `55` |
| `'infra'` | Platform / Infra | `systemUptime` | `0..100` | Higher | `98` |
| `'cx'` | Help Desk / CX | `customerTrust` | `0..100` | Higher | `85` |

### 2.2 Fixed Constants
- `TICK_DT = 0.1` seconds (10 fixed logical ticks per simulated second).
- `MONTH_DURATION_SEC = 78` seconds at `1×` (12 months = `936s` active play + paused calls ≈ `18–20` min run).
- `STARTING_CASH = 650000` (USD).
- `OVERDRAFT_LIMIT = -50000` (`cash < -50000` triggers immediate Insolvency defeat).
- `IDLE_OPEX_WARNING_SEC = 10` (active Elastic OpEx with no matching hazard/surge for `> 10s` flags `idleWarning: true`).
- `BURNOUT_WARNING_THRESHOLD = 50` (hidden in UI until `burnout > 50`; output tapers smoothly above `50`).
- `STANDARD_TRANSIT_SEC = 2.0` (corridor travel time; Generalist uses `2.0 / 1.35 ≈ 1.48s`).
- `QUARTERLY_REVIEW_MONTHS = [3, 6, 9]`.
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
    monthlyPayroll: 0,
    monthlyCapexUpkeep: 0,
    monthlyElasticOpex: 0,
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
      incidentLoss: 0,
      initiativeCost: 0
    }
  },

  kpis: {
    aiExposure: 15,                 // 0..100 (dev)
    securityPosture: 55,            // 0..100 (sec)
    systemUptime: 98,               // 0..100 (infra)
    customerTrust: 85               // 0..100 (cx)
  },

  modifiers: {
    devRevenueMultiplier: 1.0,      // driven by Dev staff, CapEx, Red-Team OpEx, initiatives
    aiExposureGrowthBonus: 0,       // initiative / upgrade adjustments per month
    securityDrainBonus: 0,          // extra monthly AI Exposure reduction
    infraCapacityBonus: 0,          // extra uptime resilience vs seasonal surges
    cxTrustBufferBonus: 0,          // extra churn protection
    elasticOpexDiscount: 0,         // 0..0.5 fractional discount (e.g. Annual Cloud Commit = 0.30)
    threatSeverityBonus: 0          // Anti-Snowball "Machine Speed" scaling factor
  },

  departments: {
    dev:   DepartmentState,
    sec:   DepartmentState,
    infra: DepartmentState,
    cx:    DepartmentState
  },

  staff: [
    // StaffMember[]
  ],
  nextStaffSeq: 4,

  boardHistory: [
    // { month, quarter, targetProfit, actualProfit, missedTarget }
  ],
  quarterlyResults: [
    // { quarter, targetProfit, actualProfit, missed }
  ],
  missedQuarterStreak: 0,           // 2 consecutive missed quarters = defeat
  activeInitiatives: [],            // string[] of chosen initiative IDs
  pendingInitiativeChoices: [],     // InitiativeCard[] when phase === 'quarterly_review'

  triggeredIncidentIds: [],         // string[] already used this run
  plannedIncidentMonths: [],        // scheduled { month, triggerProgress, slot }
  activeIncident: null,             // ActiveIncident | null
  incidentHistory: [],              // resolved { id, title, optionId, usedBlueOption, memo, month, hazardsExpired }
  lastBoardMemo: null,              // { text, tone, timeRemainingSec } | null
  missedBlueOptions: [],            // { incidentId, incidentTitle, requiredUpgradeId, upgradeName, blueOptionLabel }[]

  settings: {
    autoResumeIncidents: false
  },

  onboardingFlags: {
    firstSpend: false,              // retired on first Hire, Elastic OpEx ON, or CapEx purchase
    firstMove: false,               // retired on first staff dispatch
    firstIdleNudge: false,          // retired once player toggles off an idle OpEx service
    ignitionComplete: false         // retired after Month-2 onboarding incident resolves
  },

  defeatReason: null,               // null | 'insolvency' | 'trust_collapse' | 'missed_quarters'
  summary: null                     // RunSummary | null (populated on victory or defeat)
}
```

#### `DepartmentState`
```js
{
  id: 'dev' | 'sec' | 'infra' | 'cx',
  capexOwned: [],                   // string[] of upgrade IDs from upgrades.json
  elasticOpexId: 'opex_...',        // matching Elastic OpEx service ID for this room
  elasticOpexActive: false,
  elasticIdleSeconds: 0,            // seconds spent ON while room has no active hazard/surge
  idleWarning: false,               // true when elasticOpexActive && elasticIdleSeconds > 10
  activeHazard: null                // ActiveHazard | null
}
```

#### `StaffMember`
```js
{
  id: 'st_1',
  name: 'Alice',
  initials: 'AL',
  role: 'sec',                      // 'dev' | 'sec' | 'infra' | 'cx' | 'generalist'
  room: 'sec',                      // current room (or destination once transit completes)
  originRoom: null,                 // source room while in transit
  targetRoom: null,                 // null when stationary
  transitProgress: 0,               // 0.0..1.0 while walking corridor cross
  transitDurationSec: 2.0,          // 2.0 standard, 2.0/1.35 (~1.48s) for generalist
  burnout: 0,                       // 0..100 (amber warning > 50)
  monthlySalary: 14000,
  hiredMonth: 1
}
```

#### `ActiveHazard` & `ActiveIncident`
```js
// ActiveHazard (mounted on departments[room].activeHazard)
{
  id: 'haz_1',
  incidentId: 'inc_ransom_lockpaw',
  room: 'infra',
  title: 'Encrypted Inference Cluster',
  description: 'GPU nodes offline until restored.',
  durationSec: 42,
  remainingSec: 42,
  workRequired: 40,                 // effective staff-seconds needed to clear
  workDone: 0,
  isPrimary: true,                  // clearing all hazards (or primary threat node) resolves incident
  perSecDrain: {
    cash: 1800,
    aiExposure: 0,
    securityPosture: 0,
    systemUptime: -0.6,
    customerTrust: -0.2
  },
  cascadeOnExpire: {
    type: 'kpi_hit' | 'cash_hit' | 'spawn_ticket_flood',
    label: 'Outage triggers CX Ticket Flood',
    cashDelta: -35000,
    kpiDeltas: { systemUptime: -10, customerTrust: -8 },
    targetRoom: 'cx'                // optional secondary hazard target
  },
  expired: false,
  cleared: false
}

// ActiveIncident
{
  id: 'inc_ransom_lockpaw',
  title: 'LockPaw Ransomware',
  category: 'ransomware',
  severity: 3,                      // 1..3
  isOnboarding: false,
  summary: '...',
  step: 'call' | 'triage',          // 'call' during incident_call; 'triage' during tactical_pause/running
  chosenOptionId: null,
  usedBlueOption: false,
  blueOptionUnlocked: false,
  blueOptionUpgradeId: 'capex_infra_immutable_backups',
  blueOptionUpgradeName: 'Air-Gapped Immutable Backups',
  options: [
    // 2 standard options + 1 blueOption (blue option tagged isBlue: true, locked: boolean)
  ],
  hazardsSpawned: 0,
  hazardsCleared: 0,
  hazardsExpired: 0,
  resolutionMemo: ''
}
```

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
  finalValuation: 2979000,          // Math.round(endingCash + max(0, annualizedMonth12Profit) * healthMultiplier) for victory; Math.max(0, Math.round(endingCash)) on defeat
  archetype: {
    id: 'balanced_architect',
    title: 'Balanced Architect',
    tagline: 'Hit board targets while keeping the pets cute and the SOC calm.'
  },
  kpis: { aiExposure, securityPosture, systemUptime, customerTrust },
  spendBreakdown: {
    capex: 365000,
    elasticOpex: 128000,
    payroll: 540000,
    incidentLoss: 45000,
    initiativeCost: 60000
  },
  incidentsResolved: 6,
  blueOptionsUsed: 2,
  missedBlueOption: null,           // first entry from state.missedBlueOptions (for "Next-Run Spark")
  completedAt: '2026-12-18T22:00:00.000Z'
}
```

---

## 3. Core Economic & Valuation Equations

```text
GrossMonthlyRevenue = BaseRevenue(month) * SeasonalMultiplier(month) * DevRevenueMultiplier * CustomerTrustFactor
  where CustomerTrustFactor = clamp(0.45 + 0.55 * (customerTrust / 100), 0.45, 1.05)

TotalMonthlyPayroll = Sum(staff.monthlySalary)
TotalCapexUpkeep    = Sum(ownedCapex.monthlyUpkeep)
TotalElasticOpex    = Sum(activeOpex.monthlyBurn * (1 - modifiers.elasticOpexDiscount))

NetMonthlyCashFlow  = GrossMonthlyRevenue - TotalMonthlyPayroll - TotalCapexUpkeep - TotalElasticOpex
ActiveHazardDrain   = Sum(activeHazards.perSecDrain.cash)   // applied every tick during running phase
```

- **Anti-Snowball ("Machine Speed" Rule)**: Incident severity scaling grows slightly when both `GrossMonthlyRevenue` and `aiExposure` run high, preventing passive Q4 coasting.
- **Victory Valuation Formula** (end of Month 12):
  ```text
  PostureGap       = securityPosture - aiExposure              // -100..+100
  NormalizedHealth = (systemUptime / 100) * 0.35
                   + (customerTrust / 100) * 0.35
                   + clamp((PostureGap + 100) / 200, 0, 1) * 0.30
  HealthMultiplier = clamp(0.5 + NormalizedHealth * 1.3, 0.5, 1.8)
  FinalValuation   = Math.round(endingCash + Math.max(0, annualizedMonth12Profit) * HealthMultiplier)
  ```
  - Strip-mining `securityPosture`, `systemUptime`, or `customerTrust` in Q4 drops `HealthMultiplier` sharply toward `0.5×`, making balanced leadership strictly superior to cash-hoarding exploits.

---

## 4. Module API Contracts

### 4.1 Simulation Engine — `public/src/engine/sim.js`
Pure, zero-DOM ES module. All state transitions produce deterministic outputs for a given `seed` and action sequence.

```js
export const TICK_DT = 0.1;
export const MONTH_DURATION_SEC = 78;
export const OVERDRAFT_LIMIT = -50000;

/**
 * Create a new canonical GameState from loaded data packs.
 * @param {{ fiscalCalendar, upgrades, incidents, initiatives }} data
 * @param {{ seed?: number, autoResumeIncidents?: boolean, skipTitle?: boolean }} [options]
 * @returns {GameState}
 */
export function createGame(data, options = {})

/**
 * Advance simulation using fixed 0.1s ticks when phase === 'running' and speed > 0.
 * Returns { state, events } (never mutates external callers unexpectedly; events array lists emitted event objects).
 * @param {GameState} state
 * @param {number} dtSeconds
 * @returns {{ state: GameState, events: SimEvent[] }}
 */
export function step(state, dtSeconds)

/**
 * Apply an executive/player intent action.
 * Invalid actions return { state, events: [{ type: 'ACTION_REJECTED', reason, code }] } without crashing.
 * @param {GameState} state
 * @param {SimAction} action
 * @returns {{ state: GameState, events: SimEvent[] }}
 */
export function dispatch(state, action)

/**
 * Pure Selection-IS-Preview helper for Top Strip & Room Floor highlighting.
 * @param {GameState} state
 * @param {SimAction | { type: 'SELECT_STAFF', staffId: string }} action
 * @returns {PreviewResult}
 */
export function getPreview(state, action)

/**
 * Build RunSummary payload suitable for Board Report Card and LeaderboardAdapter.submitRun.
 * @param {GameState} state
 * @returns {RunSummary}
 */
export function getRunSummary(state)
```

#### Canonical `SimAction` Union
- `{ type: 'START_GAME' }` — `'title'` → `'running'`, `speed: 1` (or stays paused if onboarding first frame waits; recommended: start at `speed: 0` during Month 1 initial ignition cue, OR `speed: 1` — `dispatch` should allow UI to resume cleanly; specifically **`START_GAME`** transitions `'title'` → `'running'` with `speed: 1`, and player may pause anytime).
- `{ type: 'SET_SPEED', speed: 0 | 1 | 2 }`
- `{ type: 'BUY_CAPEX', upgradeId: string }`
- `{ type: 'TOGGLE_OPEX', departmentId: DepartmentId, active?: boolean }`
- `{ type: 'HIRE_STAFF', role: StaffRole, departmentId?: DepartmentId }`
- `{ type: 'MOVE_STAFF', staffId: string, targetRoom: DepartmentId }`
- `{ type: 'CHOOSE_INCIDENT_OPTION', optionId: string }`
- `{ type: 'DEPLOY_AND_RESUME', speed?: 1 | 2 }`
- `{ type: 'CHOOSE_INITIATIVE', initiativeId: string }`
- `{ type: 'SET_SETTING', key: 'autoResumeIncidents', value: boolean }`
- `{ type: 'RESTART', seed?: number }`

#### Canonical `SimEvent` Types
- `'GAME_STARTED'`
- `'SPEED_CHANGED'`
- `'CAPEX_PURCHASED'`
- `'OPEX_TOGGLED'`
- `'OPEX_IDLE_WARNING'`
- `'STAFF_HIRED'`
- `'STAFF_DISPATCHED'`
- `'STAFF_ARRIVED'`
- `'INCIDENT_TRIGGERED'`
- `'INCIDENT_OPTION_CHOSEN'`
- `'BLUE_OPTION_USED'`
- `'HAZARD_CLEARED'`
- `'HAZARD_EXPIRED'`
- `'INCIDENT_RESOLVED'`
- `'MONTH_ADVANCED'`
- `'QUARTERLY_REVIEW_STARTED'`
- `'INITIATIVE_CHOSEN'`
- `'BOARD_MEMO'`
- `'OVERDRAFT_WARNING'`
- `'VICTORY'`
- `'DEFEAT'`
- `'ACTION_REJECTED'`

#### `PreviewResult` Shapes (`getPreview`)
- For `BUY_CAPEX`: `{ valid, reason, cashDelta, newCash, monthlyBurnDelta, newNetMonthlyCashFlow, unlocksBlueOptionLabel }`
- For `TOGGLE_OPEX`: `{ valid, reason, nextActive, monthlyBurnDelta, newNetMonthlyCashFlow }`
- For `HIRE_STAFF`: `{ valid, reason, cashDelta, newCash, monthlyBurnDelta, newNetMonthlyCashFlow, role, targetRoom }`
- For `SELECT_STAFF`: `{ valid, staffId, role, rooms: { dev, sec, infra, cx } }` where each room entry is `{ multiplier, label, transitSec, isHome, hasHazard, burnoutFactor, effectiveRate }`.

---

### 4.2 Leaderboard Service — `public/src/services/leaderboard.js`
Implements an async `LeaderboardAdapter` interface so a future conference HTTP/SQLite endpoint can drop in without modifying engine or UI code.

```js
/**
 * @interface LeaderboardAdapter
 * - async submitRun(summary: RunSummary): Promise<{ entries: RunSummary[], rank: number, isPersonalBest: boolean }>
 * - async listTop(limit?: number): Promise<RunSummary[]>
 * - async clear(): Promise<void>
 */
export class LocalLeaderboardStore {
  constructor({ storageKey = 'machine_speed_leaderboard_v1', maxEntries = 20, storage = undefined } = {}) {}
  async submitRun(summary) {}
  async listTop(limit = 10) {}
  async clear() {}
}
```
- Must tolerate missing `localStorage` (Node / private browsing) and corrupted JSON gracefully by falling back to an in-memory array.
- Ranks runs by `finalValuation` descending, breaking ties by `monthsSurvived` descending then `endingCash` descending.

---

### 4.3 Audio Service — `public/src/services/audio.js`
Zero-asset Web Audio API chime synthesizer with clean mute persistence and future SFX-pack hook.

```js
export const AUDIO_EVENTS = [
  'select', 'dispatch', 'buy', 'toggle', 'alert',
  'blue_option', 'cleared', 'quarter', 'victory', 'defeat'
];

export class AudioEngine {
  constructor({ storageKey = 'machine_speed_muted_v1', storage = undefined } = {}) {}
  playChime(eventType) {}
  setMuted(muted) {}
  isMuted() {}
  registerPack(customHandlers) {} // optional hook for future SFX/music packs
}
```
- Lazily constructs/resumes `AudioContext` on first user gesture.
- No-ops cleanly in Node or environments without `AudioContext`.

---

## 5. Data Pack JSON Schemas (`public/src/data/*.json`)

### 5.1 `fiscalCalendar.json`
```json
{
  "version": 1,
  "fiscalYear": "FY26",
  "baseMonthlyRevenue": 100000,
  "monthDurationSec": 78,
  "months": [
    {
      "month": 1,
      "quarter": 1,
      "label": "Jan",
      "seasonalMultiplier": 0.78,
      "targetProfit": 14000,
      "surgeActive": false,
      "surgeDepartments": [],
      "milestoneIcon": "",
      "milestoneLabel": "Post-Holiday Reset",
      "boardNote": "Q1 churn dip — build runway before spring."
    }
  ],
  "quarters": [
    {
      "quarter": 1,
      "months": [1, 2, 3],
      "targetProfit": 55000,
      "headline": "Q1 Board Check-In"
    }
  ]
}
```

### 5.2 `upgrades.json`
```json
{
  "version": 1,
  "capex": [
    {
      "id": "capex_dev_eval_harness",
      "department": "dev",
      "name": "AI Eval & Guardrail Harness",
      "shortName": "Eval Harness",
      "capexCost": 135000,
      "monthlyUpkeep": 3000,
      "description": "...",
      "effects": {
        "aiExposureMonthlyDelta": -3,
        "devRevenueMultiplierDelta": 0.08,
        "securityPostureMonthlyDelta": 0,
        "systemUptimeMonthlyDelta": 0,
        "customerTrustMonthlyDelta": 0
      },
      "unlocksBlueOptionLabel": "Deterministic Guardrail Rollback"
    }
  ],
  "elasticOpex": [
    {
      "id": "opex_infra_burst_gpu",
      "department": "infra",
      "name": "Burst Cloud GPU Pool",
      "shortName": "Burst GPUs",
      "monthlyBurn": 24000,
      "effects": {
        "systemUptimeMonthlyDelta": 4,
        "hazardWorkMultiplier": 1.65,
        "aiExposureMonthlyDelta": 0,
        "securityPostureMonthlyDelta": 0,
        "customerTrustMonthlyDelta": 0,
        "devRevenueMultiplierDelta": 0
      },
      "idleHint": "Idle · -$24k/mo — Tap to pause"
    }
  ],
  "staffArchetypes": [
    {
      "role": "dev",
      "label": "Product Engineer",
      "shortLabel": "Dev",
      "glyph": "dev",
      "hireFee": 30000,
      "monthlySalary": 14000,
      "homeMultiplier": 1.5,
      "awayMultiplier": 0.8,
      "sprintSpeed": 1.0,
      "homeRoom": "dev",
      "description": "..."
    }
  ],
  "starterStaff": [
    { "id": "st_1", "name": "Alice", "initials": "AL", "role": "sec", "room": "sec" }
  ],
  "staffNamePool": ["Devon", "Sora", "Elena", "Kenji"]
}
```

### 5.3 `incidents.json`
```json
{
  "version": 1,
  "incidents": [
    {
      "id": "inc_phish_onboarding",
      "title": "VIP Groomer Invoice Spoof",
      "category": "phishing_fraud",
      "severity": 1,
      "isOnboarding": true,
      "minMonth": 2,
      "maxMonth": 2,
      "summary": "...",
      "options": [
        {
          "id": "opt_a",
          "label": "...",
          "description": "...",
          "cashDelta": -12000,
          "kpiDeltas": { "securityPosture": -4 },
          "hazards": [
            {
              "room": "sec",
              "title": "...",
              "description": "...",
              "durationSec": 45,
              "workRequired": 22,
              "isPrimary": true,
              "perSecDrain": { "cash": 250, "aiExposure": 0, "securityPosture": -0.1, "systemUptime": 0, "customerTrust": 0 },
              "cascadeOnExpire": { "type": "cash_hit", "label": "...", "cashDelta": -25000, "kpiDeltas": { "securityPosture": -8 } }
            }
          ],
          "resolutionMemo": "..."
        }
      ],
      "blueOption": {
        "id": "opt_blue",
        "requiredUpgradeId": "capex_sec_phish_keys",
        "label": "...",
        "description": "...",
        "cashDelta": 0,
        "kpiDeltas": { "securityPosture": 4 },
        "hazards": [ /* shorter / lighter single-room cleanup */ ],
        "resolutionMemo": "..."
      }
    }
  ]
}
```
- **Referential Integrity Invariant** (checked by `tests/test_contracts.py`):
  - Every `blueOption.requiredUpgradeId` MUST match an exact `id` in `upgrades.json -> capex`.
  - Every `hazards[].room` MUST be in `['dev', 'sec', 'infra', 'cx']`.
  - Every `category` MUST be in `['ransomware', 'rogue_ai', 'viral_ddos', 'phishing_fraud', 'supply_chain', 'compliance']`.

### 5.4 `initiatives.json`
```json
{
  "version": 1,
  "quarters": {
    "1": [
      {
        "id": "init_q1_voice_chat",
        "quarter": 1,
        "title": "AI Pet Voice Chat Beta",
        "tagline": "Ship talking puppies before Q2 TikTok wave.",
        "costLabel": "$0 upfront · +20 AI Exposure",
        "benefitLabel": "+30% Revenue Multiplier",
        "cashDelta": 0,
        "kpiDeltas": { "aiExposure": 20, "securityPosture": 0, "systemUptime": 0, "customerTrust": 4 },
        "modifierDeltas": {
          "devRevenueMultiplier": 0.30,
          "aiExposureGrowthBonus": 1,
          "securityDrainBonus": 0,
          "infraCapacityBonus": 0,
          "cxTrustBufferBonus": 0,
          "elasticOpexDiscount": 0,
          "threatSeverityBonus": 0.1
        }
      }
    ],
    "2": [ /* 3 cards */ ],
    "3": [ /* 3 cards */ ]
  }
}
```

---

## 6. Key Architectural Decisions

- **2026-12-18 — Zero-Dependency Static Architecture**: Native ES modules + vanilla CSS + inline SVG keeps conference-booth loads instant offline, eliminates build-chain rot, and prevents idle WebGL context loss on iPads.
- **2026-12-18 — Four Strictly Orthogonal Rooms, No Bottom Bar**: Embedding each room's 1-to-1 KPI and 3-band controls inside its floorplan card eliminates screen-swapping and fits `1280×800` with zero page scroll.
- **2026-12-18 — Anti-Exploit Valuation Formula**: `EndingCash + AnnualizedMonth12Profit * HealthMultiplier` (`0.5×–1.8×`) prevents strip-mining Security/Uptime/Trust in Q4.
- **2026-12-18 — Adapter Interfaces for Leaderboard & Audio**: `LocalLeaderboardStore` and `AudioEngine` keep MVP 100% static/offline while allowing a conference SQLite leaderboard or SFX pack to plug in cleanly later.
