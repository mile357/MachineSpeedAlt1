# Machine Speed

A playful, zero-dependency executive roguelite built for **Après Cyber** (Park City, UT).

You are the CIO of **AI Pets Co.** Navigate one 12-month fiscal year (FY26) inside a **7-room shaded fauxel pixel-art office** paired with a right-hand **Quarterly Board Report** sidebar.

## Current Baseline (Commit `65b6c09` — Iterations 1–6 Complete)

- **Single `1280×800` Zero-Scroll Surface**: Left pane renders one continuous close-to-top-down 7-room fauxel pixel-art building (`public/assets/building_{daylight,dark}.png`, `920×760`, generated deterministically by `scripts/generate_building_art.py` with pure Python 3 stdlib — zero external API credits/deps) linked by a T-shaped Main Hallway and open doorways. Right pane is the tactile **Quarterly Report** executive sidebar (cash, monthly profit, low-Security cash drag alert, FY26 Profit Slide, 4 room trait bars with live `/mo` rates, Live Office Feed with red alert bars, `⏸ / ▶ 1x / ▶▶ 2x`, and a stable `•••` menu with Daylight/Dark Slate theme, Audio Chimes, Auto-Resume Incidents, Reduce Motion, Local High Scores, and Restart).
- **Movement, 6-Station Capacity & Paused Door Choreography (Iteration 4, `5d885b7`)**:
  - Each operating room holds up to **6 stations** (`ROOM_CAPACITY = 6`, 4 computers + 2 standing spots) with live `x/6` header pills and full-room guards in HR & AI Lab. Units keep persistent `stationIndex` desks (never shifting when others leave) and walk exact desk-to-desk paths.
  - Fine-pointer hover opens a non-blocking **Hover Summary Card**; clicking locks the **Expanded Move Card** with full-room drop-zone priority. Moves queued while paused stage avatars inside their origin doorway (`DOOR_QUEUES`) with `Name → Dept` badges, highlighted destination, redirect/cancel (`STAFF_MOVE_CANCELLED`), and smooth door-to-hallway unpause.
  - **End-of-Quarter Choreography**: Quarter close triggers an opaque celebratory **`End of Quarter X`** banner + 4-note fanfare → walks ONLY the **8 most senior Humans** into the 8-chair Conference Room (AI bots & human #9+ stay at desks) → reveals the **Board Status Report Slide** (or Q4 Victory Report) → returns humans to desks on `Pick Q(N+1) Upgrades →`.
- **Core Loop, Anti-Exploit Hardening & Economic Balance (Iterations 1–3, 5–6; `0c7e06c`, `65b6c09`)**:
  - **Valuation & Anti-Exploit (Pass 1)**: Final Valuation uses **H2 Annualized Operating Profit** (isolating one-time incident/retention shocks to `1×` cash) × **Multi-Quarter Weighted Health** (`15%/20%/25%/40%` minus `-0.08×`/burnout & `-0.06×`/missed quarter). Hallway transit burnout caps at `75%` (only crisis work reaches `100%` resignation with 1-mo severance + morale hit). Completed upgrade passive trait bonuses require active room staffing (`clamp(M/0.5, 0, 1)`, `0%` when deserted). Month-12 alerts clamp to `<= 0.48` progress and auto-settle before Victory.
  - **Live Security Mechanics**: Security scales standard incident cost & room work (`0.75×` at `100%` to `2.0×` at `0%`; Blue Options stay shielded at `1.0×`), `<40%` bleeds Customer Trust (`-6.0/mo`), and `<20%` triggers recurring `monthlySecurityDrag` (up to `$18k/mo`).
  - **Balanced Economy (Pass 2)**: AI Bots (`0.35×..1.10×`, `$10k–$45k` setup, `$2.5k–$8.5k/mo`, `-0.8` to `-3.2 Sec/mo`, downside-skewed drift, 1-mo wind-down fee), Security enterprise revenue upgrades (`+18%` total; leaked non-Sec `+Sec/mo` trimmed to `+2.0/mo`), `ProductFactor` (`0.75..1.35`), **room crowding diminishing returns** (`[1.0, 1.0, 0.80, 0.65, 0.50, 0.40]`, `👥 Crowded (3rd+)` badge), **crisis-paused upgrade builds** (`🔥 Paused (Crisis)`), correlated HR candidate pricing (`10` balanced archetypes + escalating quarterly refresh `$10k→$20k→$35k→$50k`), and calibrated quarterly targets (`$60k/$90k/$108k/$195k`).
  - **Content & Services**: Synthesized Web Audio chimes, pluggable `LocalLeaderboardStore` adapter, and strict CSP (`default-src 'self'`).
- **Verification**: `10/10` Python stdlib meta-tests (`tests/test_contracts.py`) and `44/44` browser ES module tests (`tests/runner.html` via headless Vivaldi CDP using `--disable-vivaldi --headless=new --remote-allow-origins=*`) passing with zero runtime/HTTP/console errors.

## Current Phase: Adversarial Audit Pass 3 & Conference Security Hardening

> Iterations 1–6 (Core Loop, Movement Polish, Pass 1 Anti-Exploit Fixes & Pass 2 Core Economic Balance) are complete and verified. **Next focus: Pass 3 (seed variance normalization, true dilemma incidents + deterministic option shuffling, peak-skill poaching targeting, Tournament Mode) followed by Conference Security Hardening (Pass 1 Item 5).** Keep `docs/CONTRACTS.md`, data packs, and tests synchronized whenever mechanics evolve.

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
