# AGENTS.md — Machine Speed

> **Global Operating System**: This project follows **[SoftwarePrinter](https://github.com/mile357/SoftwarePrinter)** (boot from `SoftwarePrinter/PRINTER.md`; load portable `skills/*/SKILL.md` and `core/*.md` / `playbooks/*.md` on demand when triggered). Note: `SoftwarePrinter/` is local-only and excluded via `.gitignore`.
>
> This file contains **only project-specific rules, paths, and verification gates** that extend SoftwarePrinter.

---

## 1. Project Overview, Current Baseline & Target Hardware

- **Purpose**: **Machine Speed** is a playful, zero-dependency, browser-playable executive roguelite for **Après Cyber** (Park City, UT). Players act as CIO of **AI Pets Co.** across FY26 (12 months) inside a **7-room shaded fauxel pixel-art office** (`dev`, `sec`, `infra`, `cx`, `hr`, `ai_lab`, `conference`) paired with a side **Quarterly Board Report** dashboard. It is NOT a heavy React/build-chain SPA and has NO required backend for the MVP.
- **Current Baseline (Commit `65b6c09` — Iterations 1–6 Complete: Core Loop, Movement Polish, Pass 1 Anti-Exploit & Pass 2 Economic Balance)**:
  - Visual shell & movement (Iteration 4, `5d885b7`): unified 7-room shaded fauxel-art building (`scripts/generate_building_art.py` → `public/assets/building_{daylight,dark}.png`, `920×760`, T-shaped Main Hallway + open doorways), unified 3-tone SVG pixel avatars, **6-station room cap** (`ROOM_CAPACITY = 6` with live `x/6` header pills & HR/AI Lab full guards), **persistent `stationIndex` desks** (zero shift on departure, exact desk-to-desk pathing), **fine-pointer hover summary card** vs. **click-expanded move card** (with full-room drop-zone priority), **paused door-lineup staging** (`DOOR_QUEUES`, `Name → Dept` badges, redirect & cancel via `STAFF_MOVE_CANCELLED`, smooth door-to-hallway unpause), and **End-of-Quarter celebratory banner + fanfare → 8 most senior Humans Conference Room gather** (bots & human #9+ stay put) → Quarter Summary → return on dismiss.
  - Pre-Q1 Kickoff & Quarterly Board Reviews: start in `kickoff` with a 4-point briefing, `$320k` cash, **2 starter Humans** (`Alice` `0.78×` `sec`, `Marcus` `0.76×` `infra`), and seeded random starting traits (`40–60%`). Upgrades chosen exclusively during Kickoff & Reviews from per-room **Master Upgrade Lists** (20 upgrades, `$35k–$135k`, gated only by genuine prerequisites); built on bottom-of-room progress bars scaled solely by **Human** multipliers (`128` work-sec ≈ 1 quarter at `1.0×`; AI Bots don't build; unfinished builds carry over; **room crises pause construction** until cleared; completed passive boosts scale with active room staffing `clamp(M/0.5, 0, 1)`). Reviews open with a **Board Status Report Slide** (tracking, profit drivers, past-quarter budget breakdown).
  - Economic balance & live Security (Iterations 5–6, `0c7e06c` & `65b6c09`): 4 uniform room traits (`Product`, `Security`, `Uptime`, `Customers`, `TRAIT_SCALE_PER_MONTH = 4.0`, `ProductFactor` `0.75–1.35`). **Room crowding diminishing returns** (`[1.0, 1.0, 0.80, 0.65, 0.50, 0.40]`, `👥 Crowded (3rd+)` badge). Correlated HR pricing (`10` balanced archetypes, escalating quarterly refresh `$10k→$20k→$35k→$50k`). Rebalanced AI Bots (`0.35×..1.10×`, `$10k–$45k` setup, `$2.5k–$8.5k/mo`, `-0.8` to `-3.2 Sec/mo`, downside-skewed drift, `SKILL_MIN` floor fix, 1-month compute decommission fee). Security upgrades carry enterprise revenue unlocks (`+18%` total; leaked non-Sec `+Sec/mo` trimmed to `+2.0/mo`). **Live Security mechanics**: scales standard incident cost/work (`0.75×` at `100%` to `2.0×` at `0%`), `<40%` bleeds Customer Trust (`-6.0/mo`), `<20%` incurs `monthlySecurityDrag` (up to `$18k/mo`). Tightened quarterly targets (`$60k/$90k/$108k/$195k`) + `-0.06×` Health penalty per missed quarter.
  - Live Office Feed alerts, red room bars & attrition: `45s/month` timeline, **20 quarter-specific incidents** (`5/quarter`, Q1 Blue Options strictly root upgrades; `Q1: 1–2 → Q4: 3–5`, Month-12 triggers clamped `<= 0.48` + Year-End pending-alert settlement). Q2–Q4 **Poaching Alerts** + `100%` crisis **Burnout resignation** (hallway transit burnout capped at `75%`; crisis resignation charges 1-mo severance, `-6` Trust & room trait hit, `-0.08×` Health). **Elastic OpEx** is currently set aside from the UI (engine support retained).
- **Target Form Factors**: Primary **`1280×800` laptop** and **`1024×768` / `1180×820` iPad landscape** (single `100dvh` surface, zero page scroll, `>= 48px` primary tap targets, `>= 44px` minimum floor).
- **Primary Audience**: Senior IT leaders, CISOs, CIOs, and non-technical tech executives playing an ~11–13 minute conference session.

---

## 2. Current Phase: Gameplay Polish, Content & Balancing (Core Loop In Place)

> Iterations 1–6 (Core Loop, Movement/Stations Polish, Adversarial Pass 1 Fixes & Pass 2 Core Economic Balance) are complete and verified. **Next up: Adversarial Audit Pass 3 (seed variance normalization, true dilemma incidents + option shuffling, peak-skill poaching targeting, Tournament Mode) followed by Conference Security Hardening (Pass 1 Item 5).** Keep `docs/CONTRACTS.md`, data packs, and tests synchronized whenever mechanics evolve.

---

## 3. Project-Specific Sources of Truth & New-Thread Boot

- **Architecture & Contracts**: [docs/CONTRACTS.md](docs/CONTRACTS.md) *(single source of truth for `GameState`, `sim.js`, `LeaderboardAdapter`, `AudioEngine`, and JSON schemas)*
- **Design Proposal**: [docs/PROPOSAL.md](docs/PROPOSAL.md) *(original design rationale + baseline snapshot)*
- **README / Quick Start**: [README.md](README.md)
- **Key Entry Points**:
  - Shell & Styles: `public/index.html`, `public/styles/tokens.css`, `public/styles/layout.css`
  - Simulation Engine (pure ES modules, zero DOM globals): `public/src/engine/{rng,state,economics,staff,incidents,sim}.js`
  - Services: `public/src/services/{leaderboard,audio}.js`
  - UI Modules: `public/src/main.js`, `public/src/ui/{topStrip,floorplan,petsViewport,overlays,onboarding}.js`
  - Data Packs: `public/src/data/{fiscalCalendar,upgrades,agents,candidates,incidents,initiatives}.json`
  - Fauxel-Art Assets & Generator: `scripts/generate_building_art.py` (pure Python 3 stdlib), `public/assets/building_{daylight,dark}.png` (`920×760`); avatars are code-drawn pixel-art SVGs matching 1-to-1 across HR, office sprites, and Profile Summary Cards (legacy `room_*.{jpg,svg}` and `portrait_*.{jpg,svg}` retained on disk as reference)
  - Automated Tests: `tests/test_contracts.py` (`10/10` Python stdlib `unittest` meta-tests) and `tests/runner.html` (`44/44` zero-dep browser ES module tests executing `tests/{sim,balance}.test.mjs` with `tests/assert.mjs`)

---

## 4. Project-Specific Verification Gate

Before finishing any change, run:

```bash
# Structural, JSON schema, PNG header, Blue Option parity, CSP & WCAG contrast meta-tests
python3 -m unittest discover -s tests -v

# Serve repo root to run browser ES module suite
python3 -m http.server 8000
# Open http://localhost:8000/tests/runner.html (or headless Chromium/Vivaldi CDP)
# Headless Vivaldi CDP on macOS: pass --disable-vivaldi --headless=new --remote-allow-origins=*

# Serve game only
python3 -m http.server 8000 --directory public
```

- **Strict CSP Invariant**: `public/index.html` must enforce `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:;` with zero inline `<script>`, zero inline `style=` attributes, zero `on*=` handlers, and zero external CDN fetches.
- **7-Room Living Office Invariant**: Keep all 4 operating rooms (`dev`, `sec`, `infra`, `cx`) and 3 diegetic support rooms (`hr`, `ai_lab`, `conference`) visible on the single `100dvh` surface alongside the right-hand **Quarterly Report** sidebar (no page scroll).
- **Zero Duplicate Chip Bar Invariant**: Each person/AI agent is represented once inside the office with a directly clickable avatar and compact In-Room Profile Summary Card (never re-add a redundant bottom chip dock).
- **SoftwarePrinter Exclusion**: Never stage or commit `SoftwarePrinter/`.

---

## 5. Project-Specific Overrides

- **Visual System Strategy**: Default **Alpine Executive Daylight** (WCAG AA `>= 4.5:1`, glare-proof) with optional **Dark Slate** toggle inside `•••`.
- **Anti-Exploit Invariant (Current Baseline)**: Victory Valuation (`EndingCash + H2AnnualizedOperatingProfit * WeightedHealthMultiplier`) isolates one-time shocks (`1×` cash), averages all 4 quarters (`15%/20%/25%/40%`) minus burnout (`-0.08×`) and missed-quarter (`-0.06×`) penalties, enforces live Security scaling (`0.75×..2.0×`) + Trust/cash drags, caps transit burnout (`75%`), scales upgrade passives by room staffing, and settles all Month-12 pending alerts before Victory.
- **Swarm & Headless Browser Workflow**:
  - Use **`/swarm` with `gemini-helium-high` (`Gemini Helium (High)`) workers** for multi-file implementation/verification tasks to maximize speed and keep cost down.
  - When running headless Vivaldi CDP on macOS, pass `--disable-vivaldi --headless=new --remote-allow-origins=*` so Vivaldi's shell extension doesn't stall headless page loads.
