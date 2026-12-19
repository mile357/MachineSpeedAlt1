# AGENTS.md — Machine Speed

> **Global Operating System**: This project follows **[SoftwarePrinter](https://github.com/mile357/SoftwarePrinter)** (boot from `SoftwarePrinter/PRINTER.md`; load portable `skills/*/SKILL.md` and `core/*.md` / `playbooks/*.md` on demand when triggered). Note: `SoftwarePrinter/` is local-only and excluded via `.gitignore`.
>
> This file contains **only project-specific rules, paths, and verification gates** that extend SoftwarePrinter.

---

## 1. Project Overview, Current Baseline & Target Hardware

- **Purpose**: **Machine Speed** is a playful, zero-dependency, browser-playable executive roguelite for **Après Cyber** (Park City, UT). Players act as CIO of **AI Pets Co.** across FY26 (12 months) inside a **7-room shaded fauxel pixel-art office** (`dev`, `sec`, `infra`, `cx`, `hr`, `ai_lab`, `conference`) paired with a side **Quarterly Board Report** dashboard. It is NOT a heavy React/build-chain SPA and has NO required backend for the MVP.
- **Current Baseline (Commit `39e056e` — Core Gameplay Loop Complete & Playable)**:
  - Visual shell: unified 7-room shaded fauxel-art building (`scripts/generate_building_art.py` → `public/assets/building_{daylight,dark}.png`, `920×760`, T-shaped Main Hallway + open doorways), unified 3-tone SVG pixel avatars, compact In-Room Profile Summary Cards (`+0.XX×` skill growth badges, `100% = Resigns!` burnout cue, bot drift/Cyber Risk/`Decommission`, hover-synced room highlights), and Conference Room gathering choreography.
  - Pre-Q1 Kickoff & Quarterly Board Reviews: start in `kickoff` with a 4-point briefing, `$320k` cash, **2 starter Humans** (`Alice` `0.78×` `sec`, `Marcus` `0.76×` `infra`), and seeded random starting traits (`40–60%`). Upgrades chosen exclusively during Kickoff & Reviews from per-room **Master Upgrade Lists** (20 upgrades, `$35k–$135k`, gated only by genuine prerequisites); built on bottom-of-room progress bars scaled solely by **Human** multipliers (`128` work-sec ≈ 1 quarter at `1.0×`; AI Bots don't build; unfinished builds carry over). Reviews open with a **Board Status Report Slide** (tracking, profit drivers, past-quarter budget breakdown).
  - 4 uniform room traits & sub-`1.0×` scarcity: `Product`, `Security`, `Uptime`, `Customers` (`0–100%`, live score + `/mo` rate; `TRAIT_SCALE_PER_MONTH = 4.0`). Humans `0.62–0.85×` specialty / `0.35–0.50×` off-role (`+0.08×/mo`); AI Bots `0.20–0.45×` gap-fillers (`SKILL_MIN = 0.15`, Security drag, quarterly drift). Visible **`🔥 Surge · 1.5×`** badges raise break-even to `1.5×` during seasonal peaks.
  - Live Office Feed alerts & red room bars: `45s/month` timeline (`~9m` active play at `1×`), **20 quarter-specific incidents** (`5/quarter`, Q1 Blue Options strictly root upgrades; `Q1: 1–2 → Q4: 3–5` escalating cadence). Unobtrusive red Feed alerts empty over `20s` (auto-executing `isWorstDefault` if ignored); clicking pauses to open an ambiguous **Choose Response** card (cost range, affected traits, short/long-term profile), resumes immediately into `'running'`, and places a **red countdown bar** directly above the room's upgrade bar (`0.0×` stalls; drains shown live in sidebar rates).
  - Talent attrition: Q2–Q4 **Poaching Alerts** (retention bonus / salary raise / let walk; 20s timeout = departure) + `100%` **Burnout resignation** (`STAFF_DEPARTED`). **Elastic OpEx** is currently set aside from the UI (engine support retained).
- **Target Form Factors**: Primary **`1280×800` laptop** and **`1024×768` / `1180×820` iPad landscape** (single `100dvh` surface, zero page scroll, `>= 48px` primary tap targets, `>= 44px` minimum floor).
- **Primary Audience**: Senior IT leaders, CISOs, CIOs, and non-technical tech executives playing an ~11–13 minute conference session.

---

## 2. Current Phase: Gameplay Polish, Content & Balancing (Core Loop In Place)

> The core FY26 gameplay loop (Iterations 1–3) is in place and verified. **Current focus is gameplay polish, content expansion, playtest tuning, and balance iteration.** Keep `docs/CONTRACTS.md`, data packs, and tests synchronized whenever mechanics evolve.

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
  - Automated Tests: `tests/test_contracts.py` (`10/10` Python stdlib `unittest` meta-tests) and `tests/runner.html` (`29/29` zero-dep browser ES module tests executing `tests/{sim,balance}.test.mjs` with `tests/assert.mjs`)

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
- **Anti-Exploit Invariant (Current Baseline)**: Victory Valuation (`EndingCash + AnnualizedMonth12Profit * HealthMultiplier`) penalizes Q4 strip-mining of Security, Uptime, or Customer Trust.
- **Swarm & Headless Browser Workflow**:
  - Use **`/swarm` with `gemini-helium-high` (`Gemini Helium (High)`) workers** for multi-file implementation/verification tasks to maximize speed and keep cost down.
  - When running headless Vivaldi CDP on macOS, pass `--disable-vivaldi --headless=new --remote-allow-origins=*` so Vivaldi's shell extension doesn't stall headless page loads.
