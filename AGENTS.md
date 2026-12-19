# AGENTS.md — Machine Speed

> **Global Operating System**: This project follows **[SoftwarePrinter](https://github.com/mile357/SoftwarePrinter)** (boot from `SoftwarePrinter/PRINTER.md`; load portable `skills/*/SKILL.md` and `core/*.md` / `playbooks/*.md` on demand when triggered). Note: `SoftwarePrinter/` is local-only and excluded via `.gitignore`.
>
> This file contains **only project-specific rules, paths, and verification gates** that extend SoftwarePrinter.

---

## 1. Project Overview & Target Hardware

- **Purpose**: **Machine Speed** is a playful, zero-dependency, browser-playable executive roguelite for **Après Cyber** (Park City, UT). Players act as CIO of **AI Pets Co.** across FY26 (12 months) inside a **7-room fauxel-art office** (`dev`, `sec`, `infra`, `cx`, `hr`, `ai_lab`, `conference`) paired with a side **Quarterly Board Report** dashboard, balancing **humans vs. AI agents**, branching human-gated Tech Trees, and pausable incident triage. It is NOT a heavy React/build-chain SPA and has NO required backend for the MVP.
- **Target Form Factors**: Primary **`1280×800` laptop** and **`1024×768` / `1180×820` iPad landscape** (single `100dvh` surface, zero page scroll, `>= 48px` primary tap targets, `>= 44px` minimum floor).
- **Primary Audience**: Senior IT leaders, CISOs, CIOs, and non-technical tech executives playing an ~18–20 minute conference session.

---

## 2. Project-Specific Sources of Truth

- **Architecture & Contracts**: [docs/CONTRACTS.md](docs/CONTRACTS.md) *(single source of truth for `GameState`, `sim.js`, `LeaderboardAdapter`, `AudioEngine`, and JSON schemas)*
- **Design Proposal**: [docs/PROPOSAL.md](docs/PROPOSAL.md)
- **Key Entry Points**:
  - Shell & Styles: `public/index.html`, `public/styles/tokens.css`, `public/styles/layout.css`
  - Simulation Engine (pure ES modules, zero DOM globals): `public/src/engine/{rng,state,economics,staff,incidents,sim}.js`
  - Services: `public/src/services/{leaderboard,audio}.js`
  - UI Modules: `public/src/main.js`, `public/src/ui/{topStrip,floorplan,petsViewport,overlays,onboarding}.js`
  - Data Packs: `public/src/data/{fiscalCalendar,upgrades,agents,candidates,incidents,initiatives}.json`
  - Fauxel-Art Assets & Generator: `scripts/generate_building_art.py` (pure Python 3 stdlib), `public/assets/building_{daylight,dark}.png` (`920×760`); avatars are code-drawn pixel-art SVGs matching 1-to-1 across HR, office sprites, and Profile Summary Cards (legacy `room_*.{jpg,svg}` and `portrait_*.{jpg,svg}` retained on disk as reference)
- **Automated Tests**: `tests/test_contracts.py` (Python stdlib `unittest` meta-tests) and `tests/runner.html` (zero-dep browser ES module runner executing `tests/{sim,balance,contracts}.test.mjs` with `tests/assert.mjs`)

---

## 3. Project-Specific Verification Gate

Before finishing any change, run:

```bash
# Structural, JSON schema, Blue Option parity, CSP & WCAG contrast meta-tests
python3 -m unittest discover -s tests -v

# Local static server (serves public/ app and tests/runner.html)
python3 -m http.server 8000
# Open http://localhost:8000/tests/runner.html (or headless Chromium/Vivaldi CDP)
# Serve app only: python3 -m http.server 8000 --directory public
```

- **Strict CSP Invariant**: `public/index.html` must enforce `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:;` with zero inline `<script>`, zero inline `style=` attributes, zero `on*=` handlers, and zero external CDN fetches.
- **7-Room Living Office Invariant**: Keep all 4 operating rooms (`dev`, `sec`, `infra`, `cx`) and 3 diegetic support rooms (`hr`, `ai_lab`, `conference`) visible on the single `100dvh` surface alongside the right-hand **Quarterly Report** sidebar (no page scroll).
- **Humans vs. AI Agents Invariant**: Only non-transiting humans unlock Tech Tree deployment slots and grow skills over time; AI agents never unlock deployment slots, continuously raise Cyber Risk, and drift randomly once per quarter.
- **SoftwarePrinter Exclusion**: Never stage or commit `SoftwarePrinter/`.

---

## 4. Project-Specific Overrides

- **Visual System Strategy**: Default **Alpine Executive Daylight** (WCAG AA `>= 4.5:1`, glare-proof) with optional **Dark Slate** toggle inside `•••`.
- **Anti-Exploit Invariant**: Victory Valuation (`EndingCash + AnnualizedMonth12Profit * HealthMultiplier`) must always penalize Q4 strip-mining of Security, Uptime, or Customer Trust.
