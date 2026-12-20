# Machine Speed — Finalized Game Design & Technical Proposal

> **Event**: **Après Cyber** (Park City, Utah) — Non-Technical Executive Complement to the Conference CTF  
> **Audience**: Senior IT Leaders, CISOs, CIOs, and Tech Executives  
> **Session Envelope**: ~11–13 minutes active play at `1×` (`45s/month`) · Designed for **3–5 high-value replays**  
> **Genre**: Pausable Real-Time Tactical Executive Roguelite (*FTL*-inspired)  
> **Core Thesis**: Feel the real-world tension between exponential AI-driven feature velocity, **CapEx vs. Headcount vs. AI Bots** budget discipline, and live multi-room incident triage.  
> **Status**: **Iterations 1–8 Complete & Playable (Commit `66c6eb6`, 2026-12-19)** — See [`docs/CONTRACTS.md`](CONTRACTS.md) and [`README.md`](../README.md) for the live baseline.
>
> **Current Baseline vs. Original Proposal Below**: Beyond Iterations 1–6 (`7-room` shaded fauxel building, `45s/month` timeline, Pre-Q1 Kickoff & Quarterly Reviews, 20-node Master Upgrade List, 4 uniform higher-is-better room traits, `6-station` room caps & persistent desks, paused door-lineup staging, Conference Room gathering choreography, Pass 1 anti-exploit valuation/burnout/live-Security fixes, and Pass 2 economic balance), **Iterations 7–8 (`85c8c47`, `a0cf5fb`, `66c6eb6`)** added: **50 non-dominated executive dilemmas** (`12/12/13/13`, Q1 root Blue Options, deterministic option shuffling, engine-synthesized auto-expire escalation), **tightened variance** (`10–13` incidents, `1–3` peak-skill poaching alerts with embedded Target Teammate Profile Cards, `[42, 58]` KPIs summing to `192–208`), **random 8-digit reload seed + `Specify Seed` modal**, **slim high-contrast `⏸ PAUSED` top banner + bottom-right `▶ 1x/2x` & `Space` (`lastRunSpeed`) quarter-start/resume**, **compact 2-panel Quarterly Status Report** (**Room Scores Over Time** SVG trend graph from `state.kpiHistory` + **Budget Breakdown**, revealing the full Conference Room), and **Team Chat** (newest-at-bottom chat messages for every move/action/config toggle, **bottom-pinned Red Alerts** right above speed controls, and **100 unique real-time 10s idle barks** in `barks.json`). Verification: `12/12` Python meta-tests and `52/52` browser ES module tests (`tests/runner.html` via headless Vivaldi CDP).
>
> **Next Phase — Diegetic CEO Tutorial in Team Chat & Conference Security Hardening**: Replace the static Kickoff modal with visually distinct CEO tutorial messages inside Team Chat (with chimes, auto-pause coaching on first alert & first poaching, quarterly upgrade tips, and a "Show Tutorial Messages" intro checkbox), followed by Conference Security Hardening (Pass 1 Item 5). Keep `docs/CONTRACTS.md`, data packs, and tests synchronized whenever mechanics evolve.

---

## 1. Executive Summary & Evolution From Draft

In **Machine Speed**, you are the CIO of **AI Pets Co.**, a breakout consumer startup selling virtual AI companions. Over a single 12-month fiscal year (FY26), you must hit the Board's profit trajectory, manage cash runway, invest in architecture vs. elastic cloud/vendor spend, and deploy your team across four departments as cyber and AI crises strike at "machine speed."

Following sequential fresh-context adversarial reviews by the **Video Game Design Panel** (*Shigeru Miyamoto, Jonathan Blow, Sid Meier, Justin Ma & Matthew Davis*) and the **SoftwarePrinter UX/UI Design Panel** (*Steve Krug, Adult Cognitive Psychologist, BJ Fogg*), six foundational upgrades replaced the initial draft:

| Initial Draft | Finalized Design | Why (Panel Rationale) |
| :--- | :--- | :--- |
| 3 competing metaphors (Office + Car Dashboard + Separate Board Deck) | **One Living Surface**: 72px Top Executive Strip (Treasury + 12-Month Board Sparkline) + 2×2 Office Floorplan + Live AI Pets Viewport | Kills screen-swapping and eye ping-pong; makes the AI Pets theme visibly alive (*Miyamoto, Krug*). |
| 5 rooms (`Ops` & `Infra` overlapping on Reliability) + detached Bottom Bar | **4 Strictly Orthogonal Rooms**, each embedding its own 1-to-1 KPI in its room header (**No Bottom Bar**) | Eliminates phantom metrics and redundant clicks; reclaims vertical space on laptops & iPads (*Blow, Krug*). |
| Uniform "CapEx + fixed OpEx" upgrades | **3 Distinct Financial Instruments**: CapEx Builds (own/permanent + Blue Options), Elastic OpEx (toggle ON/OFF), Movable Headcount (specialty + burnout) | Forces executives to feel genuine IT budget tradeoffs instead of one-dimensional shopping (*Blow*). |
| 2-bar "Mini-Game Placeholder" + 8–10 passive checks from 30–50 events | **2-Step Executive Triage**: Auto-Paused Dilemma Card (with upgrade-unlocked Blue Options) → Pausable Multi-Room Floorplan Hazards; **6–7 incidents** from **18–24 crafted cards** | Replaces a trivially solvable progress-bar race with authentic executive calls + FTL spatial triage calibrated to 20 minutes (*Meier, Ma & Davis*). |
| Open-ended "maximize profit" (exploitable in Q4) | **Hard Win/Loss + Year-End Enterprise Valuation** (`Cash + Annualized Profit × Health Multiplier`) | Closes the Q4 "strip-mine security for cash" exploit and creates conference leaderboard tension (*Blow, Meier*). |
| Dark cyber-neon + drag-only pawns + PixiJS/React/Tailwind | **Alpine Executive Daylight** (WCAG AA glare-proof, dark toggle in `•••`), stationary `48px` tap-first chips, **Native HTML5 + Inline SVG + Vanilla CSS + Modular ES Modules** | Survives standing booth touchscreens, alpine glare, flaky conference Wi-Fi, and aligns with SoftwarePrinter's zero-dependency ethos (*Krug, Psychologist, Fogg*). |

---

## 2. Core Game Loop & Systems Design

### 2.1 The 4 Strictly Orthogonal Rooms

Every department owns **one unmistakable variable** in the simulation, with zero overlap:

| Room | Owns (1-to-1 KPI) | Operational Role | Crisis Role |
| :--- | :--- | :--- | :--- |
| **1. Product / Dev** | **AI Exposure** *(Risk)* & houses the **Live AI Pets Viewport** | Pushes **Revenue Multiplier** upward as features ship — but simultaneously generates **AI Exposure** (attack surface & rogue-model risk). *The core tension of the title.* | Hotfix code-level exploits, roll back rogue pet models, or patch marketplace bugs. |
| **2. Security** | **Security Posture** | Continuously drains built-up **AI Exposure**, slows lateral threat spread, and reduces initial breach shock. | Clears primary **Threat Nodes** (ransomware C2, credential takeover, fraud rings) to end incidents. |
| **3. Platform / Infra** *(absorbs Ops)* | **System Uptime** | Scales compute/GPU capacity for seasonal viral surges and keeps pet servers online. | Repairs encrypted servers, DDoS saturation, and runaway inference clusters before outages cascade. |
| **4. Help Desk / CX** | **Customer Trust** | Converts Uptime into retained subscribers and buffers churn during incidents. | Absorbs live **Ticket Floods** and social-media backlash so Customer Trust doesn't collapse. |

> **Systemic Coupling (Anti-Snowball "Machine Speed" Rule)**: Rapidly scaling **Product / Dev** boosts top-line revenue, but high Revenue + high AI Exposure attracts steeper Q3–Q4 threat severity. Growing fast paints a bigger target on your back, preventing dull, runaway-rich Q4 finishes.

---

### 2.2 Three Distinct Financial Instruments (Making Budgets Visceral)

Instead of uniform upgrades, executives juggle **three genuinely different financial shapes**:

1. **CapEx Investments (Build / Own — Permanent Architecture)**
   - **Profile**: High upfront cash deduction (`$120k–$280k`), very low ongoing upkeep (`$2k–$5k/mo`), permanent passive buff to the room.
   - **Strategic Payoff**: Unlocks **`✦ Blue Options`** during later incidents (e.g., *Immutable Backups* unlocks *"Refuse Ransom & Instant-Failover"* for `$0`; *Zero Trust Segmentation* stops ransomware from jumping rooms).
   - **Tradeoff**: Starves your cash reserve right before Q1/Q2 surprises; over-investing early risks insolvency.

2. **Elastic OpEx Services (Rent / Cloud / Vendors — Toggle ON or OFF)**
   - **Profile**: `$0` (or tiny) upfront fee, heavy monthly burn (`$18k–$40k/mo`), **1-tap reversible switch** right on the room dock.
   - **Examples**: *Burst Cloud GPUs* (Platform/Infra — survive Q2 Viral Puppy Surge without buying permanent clusters), *Retained Incident Response Firm* (Security — double containment speed during a major breach), *Outsourced Overflow Support* (Help Desk), *External AI Red-Team Audit* (Product/Dev).
   - **Tradeoff**: Instant safety net with zero CapEx lock-in, but silently bleeds operating margin if left running when calm. *(Includes an inline Fogg "Idle OpEx" nudge if left ON >10s after a surge clears.)*

3. **Movable Headcount (Flexible Talent — Specialty + Burnout)**
   - **Profile**: Moderate recruiting fee (`$25k–$40k`) + steady monthly payroll (`$12k–$16k/mo`). **The only asset that can walk across corridors during a crisis.**
   - **Specialty Rules** *(replaces slow proficiency grinding)*: Each hire has one instantly readable specialty badge:
     - **Specialist** (Dev, Sec, Infra, or CX): **`1.5×`** output in home room, **`0.8×`** cross-trained in other rooms.
     - **Full-Stack Generalist**: **`1.0×`** everywhere + faster corridor sprint speed.
   - **Burnout**: Consecutive overtime crisis deployments build fatigue. Once **Burnout > 50%**, an amber warning ring appears and effectiveness tapers until rested in a calm room or relieved by extra headcount/OpEx.

---

### 2.3 Core Economic Equations & Win / Loss Conditions

#### Cash Flow (Per Simulation Tick / Monthly Equivalent)
```text
GrossRevenue(t)  = BaseSeasonalRevenue(t) * DevRevenueMultiplier * CustomerTrustFactor
TotalPayroll     = Sum(StaffMonthlySalary)
TotalCapExUpkeep = Sum(OwnedCapExUpkeep)
TotalElasticOpEx = Sum(ActiveElasticOpExBurn)
NetCashFlow(t)   = GrossRevenue(t) - TotalPayroll - TotalCapExUpkeep - TotalElasticOpEx - ActiveHazardDrain(t)
```
*Where `BaseSeasonalRevenue(t)` follows the visible 12-Month Board Curve (e.g., Q1 Post-Holiday Dip → Q2 Viral TikTok Puppy Surge → Q3 Summer Plateau & Board Audit → Q4 Holiday Adoption Frenzy).*

#### Hard Defeat Conditions (Immediate)
1. **Insolvency**: Cash Bank drops below `$0` (past a small `$50k` emergency overdraft buffer that flashes crimson).
2. **Board Vote of No Confidence**: **Customer Trust** hits `0%`, **OR** the company misses **two consecutive Quarterly Board Targets** on the profit trajectory.

#### Victory & Anti-Exploit Scoring (Survive Month 12)
Reaching the end of Month 12 triggers the **Annual Board Valuation**:
```text
HealthMultiplier = f(SystemUptime, CustomerTrust, SecurityPosture - AIExposure)  // 0.5x – 1.8x
FinalValuation   = EndingCash + (Month12_AnnualizedNetProfit * HealthMultiplier)
```
- **Why this works**: Strip-mining Security or Platform in Q4 to pad Ending Cash tanks `HealthMultiplier`, crushing Final Valuation. Balanced executive leadership wins.
- **Shareable Board Report Card**: Displays **Final Valuation**, a witty **CIO Archetype** (*Wartime Legend*, *Move Fast & Breached Things*, *Over-Engineered Bunker*, *Cloud Bill Victim*, *Balanced Architect*), a visual **CapEx vs. Elastic OpEx vs. Payroll** spend breakdown, **one "Missed Blue Option / Next-Run Spark"** insight, and a 1-tap **`Run FY26 Again (New Seed)`** button.

---

### 2.4 The 2-Step Executive Triage Loop (Replacing the Mini-Game Placeholder)

Every incident unfolds directly on the live office floorplan—**zero separate mini-game screens**:

1. **Step 1 — Auto-Paused Executive Call (10–15 seconds)**
   - The simulation automatically pauses and presents a crisp incident card anchored *below* the Top Strip (so Cash, Burn, and Board Curve stay 100% visible).
   - Displays **2 hard executive choices** (e.g., *LockPaw Ransomware*: *"Pay $180k quiet ransom (minimal downtime, compliance risk)"* vs. *"Refuse & rebuild live (save cash, 3-room encryption cascade)"*), plus a **3rd `✦ Blue Option`** if the player invested in the right CapEx/OpEx upgrade (e.g., *`✦ UNLOCKED BY: Immutable Backups` — "Refuse & Instant-Failover: $0 ransom, single-room cleanup"*).

2. **Step 2 — Tactical Auto-Pause → Live Multi-Room Hazard Triage (30–50 seconds)**
   - After choosing, **2–3 localized room hazards** spawn directly inside the relevant rooms with bold SVG radial countdown rings (e.g., *Encrypted Inference Cluster* in **Platform**, *C2 Containment* in **Security**, *Angry Pet-Owner Flood* in **Help Desk**).
   - **Tactical Auto-Pause**: The simulation stays paused for a moment as hazards appear so non-gamer executives can inspect countdowns, queue staff dispatches cleanly, and tap **`▶ Deploy & Resume`** (power users can enable instant auto-resume in `•••`).
   - **Cascades**: Ignoring a hazard before its radial timer fills triggers a readable secondary effect (e.g., Platform outage triggers a Help Desk ticket flood; Security breach drains Cash). Staff visibly sprint across the central corridor cross to contain hazards; clearing the primary Threat node closes the incident with a 1-line Board Memo.

---

### 2.5 20-Minute Run Pacing & Content Scope

Calibrated explicitly for an **18–20 minute conference play session** and **3–5 distinct replays**:

- **Fiscal Cadence**: 12 months × ~75–80 sec active play (~15–16 min) + ~3–4 min paused Executive Calls & Quarterly Board Beats = **~19 minutes total** (accelerated via `2x` speed for returning players).
- **Incident Cadence**: **6–7 incidents per run** (not 8–10), preserving calm stretches to actually feel CapEx vs. OpEx burn rate:
  - **Q1 (Months 1–3)**: 1 gentle single-room onboarding incident (Month 2) + Q1 Board Review.
  - **Q2 (Months 4–6)**: 2 escalating incidents (paired with the *Viral TikTok Puppy Surge*) + Q2 Board Review.
  - **Q3 (Months 7–9)**: 2 multi-room cascading incidents + Q3 Board Review.
  - **Q4 (Months 10–12)**: 1–2 climax incidents during the *Holiday Adoption Frenzy* → Year-End Valuation.
- **3 Quarterly Strategic Initiative Drafts (End of Q1, Q2, Q3)**: Brief 15-second Board Review beat — pick **1 of 3 push-your-luck executive bets** (e.g., *"Launch AI Pet Voice Chat early (+35% Rev, +20 Exposure)"* vs. *"SOC2 Type II Sprint (-15 Exposure, -$60k)"* vs. *"Annual Cloud Commit (-30% Infra OpEx, locks $120k)"*).
- **Tightly Crafted Content Pool (Quality Over Filler)**:
  - **18–24 bespoke incident cards** (JSON data pack) across 6 Après Cyber-relevant categories: *Ransomware, Rogue AI Agent, Viral Load / DDoS, Spear Phishing & Fraud, Supply-Chain / CI-CD Poisoning, Regulatory / Board Audit*.
  - **8 CapEx Builds** (2 per room) + **4 Elastic OpEx Services** (1 per room) + **5 Staff Archetypes**.

---

## 3. UX/UI Specification (*Don't Make Me Think* + Conference Ergonomics)

Designed to pass SoftwarePrinter's **Pre-Code Mechanical Test** (`One Surface Not Two`, `Selection IS Preview`, `Data Shape Over Artificial Modes`, `Spatial Stability`, `Zero Double-Gate Tax`) for distracted executives on laptops (`1280×800`) and standing booth iPads (`1024×768` / `1180×820` landscape).

### 3.1 Single-Surface Viewport Layout (`100dvh`, Zero Page Scroll)

```text
+------------------------------------------------------------------------------------------------+
| TOP EXECUTIVE STRIP (72px fixed — ALWAYS visible, even behind Incident & Board overlays)       |
| [ TREASURY (26%)          ] | [ 12-MO BOARD TRAJECTORY SVG (50%)     ] | [ TIME & MENU (24%) ] |
| [ $480k   +$24k/mo        ] | [ Q1----Q2(🐶)----Q3----Q4(🎄)         ] | [ ⏸ PAUSE | 1x | 2x ] |
| [ (Runway pill if burn<0) ] | [ Dotted: Target  |  Solid: Actual     ] | [               ••• ] |
+------------------------------------------------------------------------------------------------+
|                                                                                                |
|  +-------------------------------------------+  +-------------------------------------------+  |
|  | PRODUCT / DEV         [▲ Exposure: 34%]   |  | SECURITY              [● Posture: 78%]    |  |
|  |-------------------------------------------|  |-------------------------------------------|  |
|  |  Live Floor + Staff Pawns   [AI Pets Box] |  |  Live Floor + Staff Pawns                 |  |
|  |                             [ 🐶🐱🤖✨  ] |  |  (Radial Hazard Card appears here live)   |  |
|  |-------------------------------------------|  |-------------------------------------------|  |
|  | [Staff 48px] [+Hire] | [CapEx] [OpEx ON/O]|  | [Staff 48px] [+Hire] | [CapEx] [OpEx ON/O]|  |
|  +-------------------------------------------+  +-------------------------------------------+  |
|                             ═══ CENTRAL CORRIDOR CROSS (Staff Sprint) ═══                      |
|  +-------------------------------------------+  +-------------------------------------------+  |
|  | PLATFORM / INFRA      [● Uptime: 99.2%]   |  | HELP DESK / CX        [● Trust: 88%]      |  |
|  |-------------------------------------------|  |-------------------------------------------|  |
|  |  Live Floor + Staff Pawns                 |  |  Live Floor + Staff Pawns                 |  |
|  |  (Radial Hazard Card appears here live)   |  |  (Radial Hazard Card appears here live)   |  |
|  |-------------------------------------------|  |-------------------------------------------|  |
|  | [Staff 48px] [+Hire] | [CapEx] [OpEx ON/O]|  | [Staff 48px] [+Hire] | [CapEx] [OpEx ON/O]|  |
|  +-------------------------------------------+  +-------------------------------------------+  |
+------------------------------------------------------------------------------------------------+
```

- **Uniform 3-Band Room Cards** (identical structure in all 4 rooms):
  1. **Band 1 — Identity & KPI (`44px`)**: Room glyph + Title + single 1-to-1 KPI badge (icon + semantic color + `tabular-nums`).
  2. **Band 2 — Live Room Floor (`flex: 1`)**: Visual floor with walking pawns + localized **Hazard Containment Card & SVG Radial Ring** when active. Product/Dev embeds the compact **Live AI Pets Viewport** (`~180×96px`).
  3. **Band 3 — Stationary Action Dock (`64px`, zero drawers)**: Stationary `48×48px` **Staff Chips** + `+ Hire` chip on the left; **1 CapEx Build Slot** + **1 Elastic OpEx Toggle Switch** on the right.

### 3.2 Direct Manipulation & Touch-First Interaction Model

- **Moving Staff (Zero Moving Hit Targets, One-Hand Friendly)**:
  - *Tap-First Primary*: Tap any stationary `48×48px` **Staff Chip** (or tap an active **Hazard Card** to auto-select the best `1.5×` specialist) → **Selection IS Preview**: all 4 rooms immediately display an inline pill (`✓ 1.5x Specialist · 2s` or `▲ 0.8x Cross-Trained · 2s`) → tap anywhere on the target room (`> 200×120px` hit target) to dispatch.
  - *Drag-Optional*: Pointer-event drag from chip → room works seamlessly on desktop mouse/trackpad, never required. Tapping a moving floor pawn delegates to its stationary chip.
- **Elastic OpEx Toggle (1-Tap Reversible)**:
  - Physical switch (`>= 48×44px`) toggles `ON / OFF` instantly with zero confirmation modal.
  - **Idle OpEx Nudge**: If left `ON` for >10s after its surge/crisis clears, a subtle inline amber pill appears (`Idle · -$18k/mo — Tap to pause`).
- **CapEx Build (2-Tap Inline Confirm — Zero Double-Gate Drawers)**:
  - *Tap 1*: Highlights the slot, previews the exact Cash & Monthly Burn delta directly on the Top Executive Strip, and shows the `✦ Blue Option` unlock preview right inline.
  - *Tap 2*: Confirms purchase (`Confirm $150k`). Tapping anywhere else cancels—preventing accidental `$200k` booth taps without opening a modal.
- **Speed & Pause Discipline**:
  - Large stationary **`⏸ PAUSED` / `▶ 1x` / `▶▶ 2x`** cluster (`>= 48px` tall) in the Top Strip. Show `(Space)` keycap hint *only* on desktop pointers (`@media (hover: hover) and (pointer: fine)`).

### 3.3 Visual System, Motion Restraint & Accessibility

- **Default Theme — *Alpine Executive Daylight*** (glare-proof under conference-hall & Park City window lighting; optional *Dark Slate* toggle inside `•••`):
  - Canvas `#F8FAFC` · Room Cards `#FFFFFF` · Corridors/Borders `#E2E8F0` · Primary Ink `#0F172A` (`17.85:1`) · Secondary Ink `#334155` (`10.35:1`).
- **Invariant Semantic Palette (WCAG AA `>= 4.8:1` Verified + Redundant Shape/Icon for Colorblind Access)**:
  - **Healthy / Profit / `1.5×` Match**: Emerald `#047857` + `●` / `✓`
  - **Warning / Burnout `> 50%` / `0.8×` Away / Idle OpEx**: Amber `#B45309` + `▲` / `⚠`
  - **Critical / Active Hazard / Deficit**: Crimson `#B91C1C` + `◆` / `✕`
  - **CapEx Blue Option / Unlock**: Cobalt `#1D4ED8` + `✦` Key/Shield + explicit source tag (`✦ UNLOCKED BY: Immutable Backups`)
- **Typography**: System humanist sans (`system-ui, -apple-system, Inter, sans-serif`) with `font-variant-numeric: tabular-nums` on every numeric counter so ticks never jitter.
- **Motion Restraint (*Quiet Until Triggered*)**:
  - Hide staff **Burnout** badges until fatigue exceeds `50%`.
  - **Live AI Pets Viewport** uses crisp state transitions on milestones (launch, viral surge, crisis cleared) and **freezes to a static worried/padlocked frame whenever an active hazard demands attention**, avoiding peripheral motion hijacking. Full `prefers-reduced-motion` support.
- **Kiosk/Tablet Hardening**: `overscroll-behavior: none`, `touch-action: manipulation`, `user-select: none` on controls, Screen Wake Lock API (with graceful fallback), and 3-minute idle attract reset *only* on Title or finished Report Card screens.

### 3.4 Zero-Manual First-60-Second Guided Ignition

No tutorial walls, no multi-page modals—at most **one ephemeral, self-retiring inline cue** active at a time:
1. **Title Card (1 Tap)**: 1-sentence premise + single `56px` **`Start FY26`** button.
2. **0–15s (Month 1, Paused)**: One inline cue anchored to Product/Dev: *"Launch AI Pets: toggle Cloud GPUs or Hire 1 Dev to start FY26."*
3. **15–35s (Instant "Shine")**: Clock starts at `1×`; AI Pets Viewport springs to life; Cash Flow ticks green; Board Sparkline tracks upward.
4. **35–60s (Guided First Alert)**: Month 2 triggers one gentle, auto-paused single-room Security hazard with a 1-time cue (*"Tap Alice 1.5× → Tap Security, then tap ▶ Deploy"*). Once completed, all onboarding cues retire permanently.

---

## 4. Technical Architecture (SoftwarePrinter Zero-Dependency Aligned)

### 4.1 Lean, Offline-Ready Stack
Following `SoftwarePrinter/PRINTER.md` §2.4 (*Zero-Dependency Resilience*) and the UX/UI Panel's kiosk reliability audit:

- **Runtime**: **Static Zero-Framework Web App — Native HTML5 + Declarative Inline SVG + Modern Vanilla CSS + Modular ES Modules** (zero build-chain rot, instant offline load on flaky conference Wi-Fi, zero WebGL context-loss crashes on idle iPads, crisp Retina text at every zoom/projector scale).
- **Local Serving / Hosting**: Runs from any static web server (including `python3 -m http.server`, GitHub Pages, Cloudflare Pages, or Docker Nginx) with zero backend required for the MVP. *(Optional lightweight SQLite/Python conference leaderboard can drop in cleanly later via a single API contract if desired.)*
- **Deterministic Simulation Engine**: Pure-JS fixed-timestep state machine (`10 ticks/sec` logical clock) completely decoupled from DOM rendering, enabling exact `pause / 1x / 2x` speed control, seeded RNG for reproducible conference runs, and headless automated simulation testing in Node.

### 4.2 Modular File Structure

```text
MachineSpeed/
├── AGENTS.md                        # Project-specific SoftwarePrinter shim
├── docs/
│   ├── PROPOSAL.md                  # This finalized specification
│   └── CONTRACTS.md                 # Single source of truth for state, events, and JSON schemas
├── public/
│   ├── index.html                   # Single-surface 100dvh shell + strict CSP
│   ├── styles/
│   │   ├── tokens.css               # Alpine Daylight + Dark Slate WCAG-verified tokens
│   │   └── layout.css               # 72px Top Strip + 2x2 Architectural Grid + 3-band rooms
│   └── src/
│       ├── main.js                  # App bootstrap, RAF loop, Wake Lock, kiosk idle reset
│       ├── engine/
│       │   ├── rng.js               # Seeded PRNG (mulberry32) for reproducible board seeds
│       │   ├── state.js             # Canonical initial GameState factory & reducers
│       │   ├── economics.js         # Revenue, Payroll, CapEx upkeep, Elastic OpEx, Valuation
│       │   ├── incidents.js         # Incident director, Blue Option gating, hazard cascades
│       │   ├── staff.js             # Corridor transit, 1.5x/0.8x output, burnout/recovery
│       │   └── sim.js               # Fixed-timestep orchestrator & event bus emitter
│       ├── ui/
│       │   ├── topStrip.js          # Treasury, live preview deltas, SVG Board Sparkline, speed
│       │   ├── floorplan.js         # 4-room renderer, stationary chips, Selection-IS-Preview
│       │   ├── petsViewport.js      # State-driven SVG AI Pets barometer (freezes on hazard)
│       │   ├── overlays.js          # Incident Step-1 Call, Quarterly Board Draft, Report Card
│       │   └── onboarding.js        # Self-retiring 3-step inline cue controller
│       └── data/
│           ├── fiscalCalendar.json  # 12-month seasonal multipliers & humorous milestones
│           ├── upgrades.json        # 8 CapEx builds + 4 Elastic OpEx toggles + Staff archetypes
│           ├── incidents.json       # 18–24 crafted incidents with dilemmas, Blue Options, hazards
│           └── initiatives.json     # 9–12 Quarterly Strategic Initiative draft cards
└── tests/
    ├── sim.test.mjs                 # Deterministic engine, CapEx/OpEx math, Valuation & exploit tests
    ├── balance.test.mjs             # Monte Carlo / scripted strategy runs (checks 20-min pacing & anti-snowball)
    └── contracts.test.mjs           # Executable meta-test: JSON schema integrity, Blue Option referential parity, WCAG contrast check
```

### 4.3 Core State Contract Preview

```js
// Canonical IDs (4 strictly orthogonal rooms)
// DepartmentId = 'dev' | 'sec' | 'infra' | 'cx'

// GameState (deterministic, JSON-serializable for replay/testing)
{
  seed: 20260401,
  phase: 'title' | 'running' | 'incident_call' | 'tactical_pause' | 'quarterly_review' | 'victory' | 'defeat',
  speed: 0 | 1 | 2,                  // 0 = paused, 1 = 1x, 2 = 2x
  month: 1,                          // 1..12
  monthProgress: 0.0,                // 0.0..1.0 (~78s per month at 1x)
  treasury: {
    cash: 650000,
    netMonthlyCashFlow: 0,
    cumulativeSpend: { capex: 0, elasticOpex: 0, payroll: 0, incidentLoss: 0 }
  },
  kpis: {
    aiExposure: 15,                  // 0..100 (owned by dev; lower is safer)
    securityPosture: 55,             // 0..100 (owned by sec)
    systemUptime: 98,                // 0..100 (owned by infra)
    customerTrust: 85                // 0..100 (owned by cx)
  },
  departments: {
    dev:   { capexOwned: [], elasticOpexActive: false, elasticIdleSeconds: 0, activeHazard: null },
    sec:   { capexOwned: [], elasticOpexActive: false, elasticIdleSeconds: 0, activeHazard: null },
    infra: { capexOwned: [], elasticOpexActive: false, elasticIdleSeconds: 0, activeHazard: null },
    cx:    { capexOwned: [], elasticOpexActive: false, elasticIdleSeconds: 0, activeHazard: null }
  },
  staff: [
    {
      id: 'st_1', name: 'Alice', role: 'sec',   // 'dev' | 'sec' | 'infra' | 'cx' | 'generalist'
      room: 'sec', targetRoom: null, transitProgress: 0,
      burnout: 0, monthlySalary: 14000
    }
  ],
  boardHistory: [ /* { month, targetProfit, actualProfit, missedTarget } */ ],
  activeIncident: null,              // { id, step, chosenOptionId, hazardsRemaining }
  missedBlueOptions: [],             // Powers the Report Card "Next-Run Spark"
  onboardingFlags: { firstSpend: false, firstMove: false, firstIdleNudge: false }
}
```

---

## 5. SoftwarePrinter Blind-Spot Audit (Upfront Shift-Left Coverage)

| Blind Spot | Concrete Mitigation Baked Into MVP |
| :--- | :--- |
| **1. Edge / State Matrices** | Bound all KPIs `0..100`; test `$0` overdraft transition, double-missed-quarter firing, simultaneous 3-room hazards with 0 staff in a room, and clicking CapEx when `cash < cost` (clear disabled state + shortfall delta). |
| **2. First-Time Discoverability** | Zero-modal 3-step self-retiring inline ignition; explicit `✦ UNLOCKED BY` tags on Blue Options; `Selection IS Preview` badges on rooms before moving staff. |
| **3. Target Hardware Ergonomics** | `>= 48px` primary hit targets; stationary Staff Chips (no chasing moving pawns); 1-tap Elastic OpEx, 2-tap inline CapEx confirm; `overscroll-behavior: none`; desktop-only `(Space)` hints. |
| **4. Lifecycle, Caching & Security** | Strict CSP (`default-src 'self'`, zero inline scripts/eval); asset version query parity (`?v=1`) if deployed behind a CDN/proxy; zero external CDN fonts/scripts so conference Wi-Fi drops never break the game. |
| **5. Day-1 Journeys & Live UI** | Before conference day, run both automated headless DOM/computed-contrast smoke tests and a 20-minute live human walkthrough on an actual laptop + iPad landscape. |
| **6. Cross-Milestone Seam Rot** | Executable meta-test (`tests/contracts.test.mjs`) verifies every incident's `blueOption.requiredUpgradeId` exists in `upgrades.json`, every hazard targets a valid room in `['dev','sec','infra','cx']`, and every palette token meets WCAG AA `>= 4.5:1`. |

---

## 6. Phased MVP Execution Plan (Ready When Approved)

- **Milestone 1 — Contracts & Headless Simulation Engine**: Bootstrap `AGENTS.md` and `docs/CONTRACTS.md`; build `rng.js`, `state.js`, `economics.js`, `staff.js`, `incidents.js`, and `sim.js`; write deterministic unit + strategy-balance tests proving Q4 strip-mining fails and a full 12-month run completes in ~19 minutes.
- **Milestone 2 — Single-Surface UI & Interactive Office**: Implement `index.html`, `tokens.css` (Alpine Daylight + Dark Slate), `layout.css`, `topStrip.js` (SVG Board Sparkline + live Cash/Burn preview), `floorplan.js` (4 uniform 3-band rooms, stationary chips, Selection IS Preview, radial SVG hazards), and `petsViewport.js`.
- **Milestone 3 — Après Cyber Content Pack & Executive Overlays**: Author the full **18–24 incident catalog**, **8 CapEx + 4 Elastic OpEx catalog**, **9–12 Quarterly Initiatives**, Step-1 Dilemma Overlay, Quarterly Board Review, Guided 60s Ignition, Idle OpEx nudges, and Shareable Board Report Card.
- **Milestone 4 — Playtesting, Persona Simulation & Conference Polish**: Run automated meta-tests + headless browser smoke checks, run a SoftwarePrinter Persona Simulation (Distracted CISO, Skeptical Gamer CIO, Booth iPad Passerby), tune economic balance numbers from live 20-minute human playthroughs, and add kiosk idle attract reset.

---

## 7. Open Decisions for Builder Sign-Off (Before Milestone 1)

1. **Conference Leaderboard?** Keep MVP 100% client-side static (local browser high score + screenshot-ready CIO Archetype Report Card), **or** include an optional tiny Python + SQLite booth leaderboard endpoint so attendees compete on a shared TV screen?
2. **Booth Hardware Priority?** Should we optimize the primary aspect ratio first for **laptops (`1280×800` / `1440×900`)** with iPad landscape support, or is there a specific wall touchscreen / kiosk display at Après Cyber?
3. **Audio Cues?** Subtle Web Audio API synthesized chimes (zero external MP3 assets, muted-by-default or quiet-toggle in `•••` for noisy conference halls) — yes or skip for MVP?
