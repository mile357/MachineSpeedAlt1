# Machine Speed

A playful, zero-dependency executive roguelite built for **Après Cyber** (Park City, UT).

You are the CIO of **AI Pets Co.** Navigate one 12-month fiscal year (FY26) inside a **7-room shaded fauxel pixel-art office** paired with a right-hand **Quarterly Board Report** sidebar.

## Current Baseline (Commit `0a6b63a` — Visual & Core Interactive Baseline Ready)

- **Single `1280×800` Zero-Scroll Surface**: Left pane renders one continuous close-to-top-down 7-room fauxel pixel-art building (`public/assets/building_{daylight,dark}.png`, `920×760`, generated deterministically by `scripts/generate_building_art.py` with pure Python 3 stdlib — zero external API credits/deps) linked by a T-shaped Main Hallway and open doorways. Right pane is the tactile **Quarterly Report** executive sidebar (cash, monthly profit, FY26 Profit Slide, 4 health bars, Live Office Feed, `⏸ / ▶ 1x / ▶▶ 2x`, and a stable `•••` menu with Daylight/Dark Slate theme, Audio Chimes, Auto-Resume Incidents, Reduce Motion, Local High Scores, and Restart).
- **Unified Pixel-Art Avatars & In-Room Interactions**: One shared 3-tone shaded SVG pixel-art avatar renderer (`renderUnitAvatarSvg`) matches 1-to-1 across the **HR Hiring Desk** (3 randomly generated candidates with matched names/palettes), animated seated/standing/walking office sprites, and compact **In-Room Profile Summary Cards** (all 4 department multipliers + emerald `+0.XX×` quarterly skill growth badges, or AI bot drift / Cyber Risk / `Decommission`), with **hover-synced room highlighting** when moving units.
- **Conference Room Choreography**: Clean empty 8-chair Conference Room during normal play; during **Quarterly Board Reviews** (and Year-End Victory), the whole team visibly walks down the hallway into the unobstructed Conference Room above the dialog with steaming coffee mugs, then walks back to their desks without disrupting Tech Tree deployments.
- **Current Prototype Mechanics (Playable Baseline)**:
  - **Humans vs. AI Agents**: Only non-transiting humans unlock concurrent Tech Tree deploy slots and grow skills (`+0.05×/mo` up to `2.0×`); AI agents boost capacity, raise Cyber Risk continuously, never unlock deploy slots, and drift randomly once per quarter (Q2, Q3, Q4).
  - **4× Branching Tech Trees**: 20 nodes (`T1×2 → T2×2 → T3×1` per operating room) with `12–28s` human-gated deployment timers, 8 `✦ Blue Option` unlocks, and 4 toggleable Elastic OpEx boost services.
  - **Content & Services**: 12 starter Après Cyber incidents (including a gentle Month-2 single-room onboarding alert), 9 Quarterly Strategic Initiatives, synthesized Web Audio chimes, pluggable `LocalLeaderboardStore` adapter, and strict CSP (`default-src 'self'`).
- **Verification**: `10/10` Python stdlib meta-tests (`tests/test_contracts.py`) and `17/17` browser ES module tests (`tests/runner.html`) passing with zero runtime/HTTP/console errors.

## Next Phase: Gameplay Refinements (Subject to Major Change)

> **Important for future sessions**: Graphics and spatial UI are now close enough to begin real playtesting. **The next phase is dedicated to gameplay mechanics, balancing, and playtest iteration.** Expect mechanics, economic formulas, Tech Trees, AI agent behavior, incidents, pacing, and win/loss rules to change significantly — possibly dramatically — as we playtest. Treat the current numbers and rules as a playable baseline, not frozen gospel.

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
