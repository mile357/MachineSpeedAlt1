# AGENTS.md — Machine Speed

> **Global Operating System**: This project follows **[SoftwarePrinter](https://github.com/mile357/SoftwarePrinter)** (boot from `SoftwarePrinter/PRINTER.md`; load portable `skills/*/SKILL.md` and `core/*.md` / `playbooks/*.md` on demand when triggered). Note: `SoftwarePrinter/` is local-only and excluded via `.gitignore`.
>
> This file contains **only project-specific rules, paths, and verification gates** that extend SoftwarePrinter.

---

## 1. Project Overview, Current Baseline & Target Hardware

- **Purpose**: **Machine Speed** is a playful, zero-dependency, browser-playable executive roguelite for **Après Cyber** (Park City, UT). Players act as CIO of **AI Pets Co.** across FY26 (12 months) inside a **7-room shaded fauxel pixel-art office** (`dev`, `sec`, `infra`, `cx`, `hr`, `ai_lab`, `conference`) paired with a side **Quarterly Board Report** dashboard. It is NOT a heavy React/build-chain SPA and has NO required backend for the MVP.
- **Current Baseline (Commit `0a6b63a` — Visual & Core Interactive Baseline Ready)**:
  - Unified continuous close-to-top-down 7-room fauxel building (`scripts/generate_building_art.py` → `public/assets/building_{daylight,dark}.png`, `920×760`, T-shaped Main Hallway + open doorways) + side Quarterly Report sidebar with stable `•••` menu.
  - Unified 3-tone shaded SVG pixel avatars matching 1-to-1 across HR Hiring Desk (3 random candidates with matched names/palettes), animated office sprites, and compact In-Room Profile Summary Cards (with `+0.XX×` skill growth badges, bot drift/Cyber Risk/`Decommission`, and hover-synced room highlights).
  - Empty 8-chair Conference Room during normal play; smooth team gathering/return choreography during Quarterly Board Reviews and Victory (zero sim mutation).
  - Playable baseline mechanics: Humans vs. AI Agents (human-only Tech Tree slots, `+0.05×/mo` growth; AI risk + quarterly drift), 4× 2-2-1 Tech Trees (20 nodes, `12–28s` deploy timers, 8 `✦ Blue Options`), 12 starter incidents, 9 Quarterly Initiatives, Web Audio chimes, `LocalLeaderboardStore` adapter.
- **Target Form Factors**: Primary **`1280×800` laptop** and **`1024×768` / `1180×820` iPad landscape** (single `100dvh` surface, zero page scroll, `>= 48px` primary tap targets, `>= 44px` minimum floor).
- **Primary Audience**: Senior IT leaders, CISOs, CIOs, and non-technical tech executives playing an ~18–20 minute conference session.

---

## 2. Next Phase: Gameplay Refinements (Subject to Major Change)

> Graphics and spatial UI are now close enough to start real playtesting. **The next phase is dedicated to gameplay mechanics, balancing, and playtest iteration.** Expect mechanics, economic formulas, Tech Trees, AI agent behavior, incidents, pacing, and win/loss rules to change significantly — possibly dramatically — as we playtest. Treat current simulation rules and numbers as a **playable baseline**, not frozen gospel; keep `docs/CONTRACTS.md`, data packs, and tests synchronized whenever mechanics evolve.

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
  - Automated Tests: `tests/test_contracts.py` (`10/10` Python stdlib `unittest` meta-tests) and `tests/runner.html` (`17/17` zero-dep browser ES module tests executing `tests/{sim,balance}.test.mjs` with `tests/assert.mjs`)

---

## 4. Project-Specific Verification Gate

Before finishing any change, run:

```bash
# Structural, JSON schema, PNG header, Blue Option parity, CSP & WCAG contrast meta-tests
python3 -m unittest discover -s tests -v

# Serve repo root to run browser ES module suite
python3 -m http.server 8000
# Open http://localhost:8000/tests/runner.html (or headless Chromium/Vivaldi CDP)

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
