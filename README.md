# Machine Speed

A playful, zero-dependency executive roguelite built for **Après Cyber** (Park City, UT).

You are the CIO of **AI Pets Co.** Navigate one 12-month fiscal year (FY26) inside a **7-room shaded fauxel pixel-art office** paired with a right-hand **Quarterly Board Report** sidebar.

## Current Baseline (Commit `39e056e` — Core Gameplay Loop Complete & Playable)

- **Single `1280×800` Zero-Scroll Surface**: Left pane renders one continuous close-to-top-down 7-room fauxel pixel-art building (`public/assets/building_{daylight,dark}.png`, `920×760`, generated deterministically by `scripts/generate_building_art.py` with pure Python 3 stdlib — zero external API credits/deps) linked by a T-shaped Main Hallway and open doorways. Right pane is the tactile **Quarterly Report** executive sidebar (cash, monthly profit, FY26 Profit Slide, 4 room trait bars with live `/mo` rates, Live Office Feed with red alert bars, `⏸ / ▶ 1x / ▶▶ 2x`, and a stable `•••` menu with Daylight/Dark Slate theme, Audio Chimes, Auto-Resume Incidents, Reduce Motion, Local High Scores, and Restart).
- **Unified Pixel-Art Avatars & In-Room Interactions**: One shared 3-tone shaded SVG pixel-art avatar renderer (`renderUnitAvatarSvg`) matches 1-to-1 across the **HR Hiring Desk** (3 randomly generated candidates with matched names/palettes), animated seated/standing/walking office sprites, and compact **In-Room Profile Summary Cards** (all 4 department multipliers, emerald `+0.XX×` skill growth badges, `100% = Resigns!` burnout cue, or AI bot drift / Cyber Risk / `Decommission`), with **hover-synced room highlighting** when moving units.
- **Conference Room Choreography**: Clean empty 8-chair Conference Room during normal play; during **Quarterly Board Reviews** (and Year-End Victory), the whole team visibly walks down the hallway into the unobstructed Conference Room above the **Board Status Report Slide** (tracking, profit drivers formula, past-quarter budget breakdown) with steaming coffee mugs, then walks back to their desks without disrupting upgrades.
- **Core Gameplay Loop (Iterations 1–3 Complete)**:
  - **Pre-Q1 Kickoff & Quarterly Board Reviews**: Start in `kickoff` with a 4-point quick briefing, `$320k` starting cash, **2 starter Humans** (`Alice` `0.78×` `sec`, `Marcus` `0.76×` `infra`), and seeded random starting traits in `40–60%`. Upgrades are chosen exclusively during Kickoff & Quarterly Reviews (clicking rooms directly) from a per-room **Master Upgrade List** (20 upgrades, `$35k–$135k`, gated only by genuine technical prerequisites such as `FIDO2 Keys` → `SSO & MFA`). Upgrades build on a **bottom-of-room progress bar** scaled solely by **Human** multipliers (`128` work-sec ≈ 1 quarter at `1.0×`; AI Bots don't build upgrades; unfinished builds carry over).
  - **4 Uniform Room Traits & Sub-`1.0×` Scarcity**: Every operating room owns a higher-is-better `0–100%` trait (**Product**, **Security**, **Uptime**, **Customers**) with live score + `/mo` rate in the right sidebar (`TRAIT_SCALE_PER_MONTH = 4.0` around `1.0×` break-even). Humans start at `0.62–0.85×` specialty / `0.35–0.50×` off-role (`+0.08×/mo` growth); AI Bots are `0.20–0.45×` gap-fillers (`SKILL_MIN = 0.15`, Security drag, quarterly drift). Visible **`🔥 Surge · 1.5×`** room badges raise break-even to `1.5×` during seasonal peaks.
  - **Live Office Feed Alerts & Red Room Bars**: Faster `45s/month` timeline (`~9m` active play at `1×`), **20 quarter-specific incidents** (`5/quarter`, Q1 Blue Options strictly root upgrades; `Q1: 1–2 → Q4: 3–5` escalating cadence). Alerts appear unobtrusively in the **Live Office Feed** as clickable red bars emptying over `20s` (auto-executing `isWorstDefault` if ignored). Clicking pauses to open an ambiguous **Choose Response** card (cost range, affected traits, short/long-term damage profile); executing resumes immediately into `'running'` and places a **red countdown bar** directly above the room's upgrade bar (clearing via combined room multiplier; `0.0×` stalls; drains reflected live in sidebar rates).
  - **Talent Attrition**: Q2–Q4 **Poaching Alerts** (retention bonus / salary raise / let walk; 20s timeout = departure) + `100%` **Burnout resignation** (`STAFF_DEPARTED`).
  - **Elastic OpEx**: Currently set aside from the UI (engine support retained if revisited).
  - **Content & Services**: Synthesized Web Audio chimes, pluggable `LocalLeaderboardStore` adapter, and strict CSP (`default-src 'self'`).
- **Verification**: `10/10` Python stdlib meta-tests (`tests/test_contracts.py`) and `29/29` browser ES module tests (`tests/runner.html` via headless Vivaldi CDP using `--disable-vivaldi --headless=new --remote-allow-origins=*`) passing with zero runtime/HTTP/console errors.

## Current Phase: Gameplay Polish, Content & Balancing (Core Loop In Place)

> **Important for future sessions**: The core FY26 gameplay loop (Iterations 1–3) is in place and verified. **Current focus is gameplay polish, content expansion, playtest tuning, and balance iteration.** Keep `docs/CONTRACTS.md`, data packs, and tests synchronized whenever mechanics evolve.

## Quick Start (New-Thread Boot Guide)

```bash
# Run locally (serves the game from public/)
python3 -m http.server 8000 --directory public
# Open http://localhost:8000

# Run structural, JSON schema, asset header, CSP & WCAG contrast meta-tests
python3 -m unittest discover -s tests -v

# Run pure ES module simulation & balance tests (serve repo root)
python3 -m http.server 8000
# Open http://localhost:8000/tests/runner.html
# Headless Vivaldi CDP on macOS: pass --disable-vivaldi --headless=new --remote-allow-origins=*

# Regenerate Daylight + Dark Slate building PNGs (zero external deps)
python3 scripts/generate_building_art.py
```

Note: `SoftwarePrinter/` is local-only and excluded via `.gitignore` (never stage or commit it).

## Key Paths

- `docs/CONTRACTS.md` — Canonical `GameState`, actions/events, rendering architecture, adapter interfaces, and JSON data schemas.
- `docs/PROPOSAL.md` — Original design proposal and evolution history (updated with baseline & next-phase banner).
- `AGENTS.md` — Project-specific SoftwarePrinter rules, entry points, and verification gates.
- `public/src/engine/` — Pure deterministic simulation engine (`10 ticks/sec` fixed timestep, seeded PRNG, zero DOM globals).
- `public/src/services/` — Pluggable `LocalLeaderboardStore` (`LeaderboardAdapter`) and synthesized Web Audio `AudioEngine`.
- `public/src/ui/` — Quarterly Report sidebar (`topStrip.js`), unified building + avatars + doorway choreography (`floorplan.js`), Live AI Pets (`petsViewport.js`), modals (`overlays.js`), and guided cues (`onboarding.js`).
- `public/src/data/` — Playable FY26 data packs (`fiscalCalendar.json`, `upgrades.json`, `agents.json`, `candidates.json`, `incidents.json`, `initiatives.json`).
- `scripts/generate_building_art.py` — Pure Python 3 stdlib generator for `public/assets/building_{daylight,dark}.png`.
