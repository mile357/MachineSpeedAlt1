"""Executable structural & schema meta-tests for Machine Speed (7-Room Fauxel Pivot).

Zero dependencies (Python stdlib unittest only).
Validates:
- All 6 public/src/data/*.json packs (fiscalCalendar, upgrades, agents, candidates, incidents, initiatives)
- 20 Tech Tree nodes (4 x uniform 2-2-1 diamond DAGs) + valid requires[] + deploySeconds
- Referential integrity of every blueOption.requiredUpgradeId -> upgrades.json capex IDs
- Fauxel art asset existence matching docs/CONTRACTS.md §1.1 (.jpg + .svg)
- Pure engine invariant: zero DOM/window/localStorage globals inside public/src/engine/*.js
- Strict CSP invariant in public/index.html (once present)
- WCAG AA contrast ratio >= 4.5:1 on public/styles/tokens.css (once present)
"""

from __future__ import annotations

import json
import pathlib
import re
import struct
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "public" / "src" / "data"
ENGINE_DIR = ROOT / "public" / "src" / "engine"
ASSETS_DIR = ROOT / "public" / "assets"
INDEX_HTML = ROOT / "public" / "index.html"
TOKENS_CSS = ROOT / "public" / "styles" / "tokens.css"

VALID_ROOMS = {"dev", "sec", "infra", "cx"}
VALID_ROLES = VALID_ROOMS | {"generalist"}
VALID_CATEGORIES = {
    "ransomware",
    "rogue_ai",
    "viral_ddos",
    "phishing_fraud",
    "supply_chain",
    "compliance",
}

EXPECTED_ASSETS = [
    "building_daylight.png",
    "building_dark.png",
    "room_hr.jpg",
    "room_conference.jpg",
    "room_dev.jpg",
    "room_sec.jpg",
    "room_infra.jpg",
    "room_cx.jpg",
    "room_ailab.svg",
    "portrait_1.jpg",
    "portrait_2.svg",
    "portrait_3.svg",
    "portrait_4.svg",
    "portrait_5.jpg",
    "portrait_6.jpg",
]

EXPECTED_BUILDING_PNGS = {
    "building_daylight.png": (920, 760),
    "building_dark.png": (920, 760),
}


def load_json(name: str) -> dict:
    with (DATA_DIR / name).open("r", encoding="utf-8") as fh:
        return json.load(fh)


def hex_to_rgb(hex_color: str) -> tuple[float, float, float]:
    h = hex_color.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0


def relative_luminance(hex_color: str) -> float:
    def channel(c: float) -> float:
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = hex_to_rgb(hex_color)
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)


def contrast_ratio(fg_hex: str, bg_hex: str) -> float:
    l1 = relative_luminance(fg_hex)
    l2 = relative_luminance(bg_hex)
    lighter, darker = max(l1, l2), min(l1, l2)
    return (lighter + 0.05) / (darker + 0.05)


class TestDataContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.calendar = load_json("fiscalCalendar.json")
        cls.upgrades = load_json("upgrades.json")
        cls.agents = load_json("agents.json")
        cls.candidates = load_json("candidates.json")
        cls.incidents = load_json("incidents.json")
        cls.initiatives = load_json("initiatives.json")

    def test_fiscal_calendar_shape_and_quarter_sums(self) -> None:
        months = self.calendar["months"]
        quarters = self.calendar["quarters"]
        self.assertEqual(len(months), 12)
        self.assertEqual([m["month"] for m in months], list(range(1, 13)))
        self.assertEqual(len(quarters), 4)
        self.assertGreater(self.calendar["baseMonthlyRevenue"], 0)
        self.assertTrue(70 <= self.calendar["monthDurationSec"] <= 90)

        for m in months:
            self.assertIn(m["quarter"], {1, 2, 3, 4})
            self.assertGreater(m["seasonalMultiplier"], 0)
            self.assertGreater(m["targetProfit"], 0)
            for dept in m.get("surgeDepartments", []):
                self.assertIn(dept, VALID_ROOMS)

        for q in quarters:
            summed = sum(
                m["targetProfit"] for m in months if m["month"] in q["months"]
            )
            self.assertEqual(q["targetProfit"], summed)

    def test_tech_trees_dag_and_opex(self) -> None:
        capex = self.upgrades["capex"]
        opex = self.upgrades["elasticOpex"]
        archetypes = self.upgrades["staffArchetypes"]
        self.assertEqual(len(capex), 20)
        self.assertEqual(len(opex), 4)
        self.assertEqual(len(archetypes), 5)

        capex_ids = {item["id"] for item in capex}
        self.assertEqual(len(capex_ids), 20)

        by_dept = {d: [] for d in VALID_ROOMS}
        for item in capex:
            self.assertIn(item["department"], VALID_ROOMS)
            self.assertIn(item["tier"], {1, 2, 3})
            self.assertIn(item["col"], {0, 1})
            self.assertGreater(item["capexCost"], 0)
            self.assertGreaterEqual(item["monthlyUpkeep"], 0)
            self.assertTrue(10 <= item["deploySeconds"] <= 40)
            self.assertTrue(item.get("summary"))
            for req in item.get("requires", []):
                self.assertIn(req, capex_ids)
            by_dept[item["department"]].append(item)

        # Verify 2-2-1 diamond DAG per department
        for dept, nodes in by_dept.items():
            self.assertEqual(len(nodes), 5, f"{dept} must have 5 tech nodes")
            tiers = [sum(1 for n in nodes if n["tier"] == t) for t in (1, 2, 3)]
            self.assertEqual(tiers, [2, 2, 1], f"{dept} must follow 2-2-1 tier shape")

        opex_depts = {item["department"] for item in opex}
        self.assertEqual(opex_depts, VALID_ROOMS)

        roles = {a["role"] for a in archetypes}
        self.assertEqual(roles, VALID_ROLES)

        for starter in self.upgrades.get("starterStaff", []):
            self.assertEqual(starter.get("kind"), "human")
            for dept in VALID_ROOMS:
                self.assertIn(dept, starter.get("skills", {}))

    def test_agents_and_candidates_packs(self) -> None:
        models = self.agents["models"]
        self.assertEqual(len(models), 4)
        seen_models = set()
        for m in models:
            self.assertNotIn(m["id"], seen_models)
            seen_models.add(m["id"])
            self.assertGreater(m["setupCost"], 0)
            self.assertGreater(m["monthlyCompute"], 0)
            self.assertGreater(m["aiRiskPerMonth"], 0)
            self.assertTrue(0.5 <= m["baseSkill"] <= 2.0)
            self.assertLess(m["driftMin"], 0)
            self.assertGreater(m["driftMax"], 0)

        self.assertEqual(self.candidates["poolSize"], 3)
        self.assertGreater(self.candidates["refreshFee"], 0)
        self.assertEqual(len(self.candidates["portraits"]), 6)
        self.assertGreaterEqual(len(self.candidates["names"]), 16)
        self.assertGreaterEqual(len(self.candidates["archetypes"]), 5)

        pools = self.candidates.get("portraitPools", {})
        self.assertIn("female", pools)
        self.assertIn("male", pools)
        all_pool_portraits = set(pools["female"]["portraits"]) | set(pools["male"]["portraits"])
        all_pool_names = set(pools["female"]["names"]) | set(pools["male"]["names"])
        self.assertEqual(
            len(set(pools["female"]["portraits"]) & set(pools["male"]["portraits"])),
            0,
            "portraitPools portraits must be disjoint",
        )
        self.assertEqual(
            len(set(pools["female"]["names"]) & set(pools["male"]["names"])),
            0,
            "portraitPools names must be disjoint",
        )
        self.assertEqual(all_pool_portraits, set(self.candidates["portraits"]))
        self.assertEqual(all_pool_names, set(self.candidates["names"]))

    def test_incidents_referential_integrity_and_bounds(self) -> None:
        capex_ids = {c["id"] for c in self.upgrades["capex"]}
        inc_list = self.incidents["incidents"]
        self.assertGreaterEqual(len(inc_list), 12)

        seen_ids = set()
        onboarding_count = 0
        for inc in inc_list:
            self.assertNotIn(inc["id"], seen_ids)
            seen_ids.add(inc["id"])
            self.assertIn(inc["category"], VALID_CATEGORIES)
            self.assertIn(inc["severity"], {1, 2, 3})
            self.assertTrue(1 <= inc["minMonth"] <= inc["maxMonth"] <= 12)
            self.assertEqual(len(inc["options"]), 2)
            if inc.get("isOnboarding"):
                onboarding_count += 1
                self.assertEqual(inc["minMonth"], 2)
                self.assertEqual(inc["maxMonth"], 2)

            blue = inc.get("blueOption")
            self.assertIsNotNone(blue)
            self.assertIn(blue["requiredUpgradeId"], capex_ids)

            for opt in [*inc["options"], blue]:
                hazards = opt.get("hazards", [])
                self.assertTrue(1 <= len(hazards) <= 3)
                for hz in hazards:
                    self.assertIn(hz["room"], VALID_ROOMS)
                    self.assertGreater(hz["durationSec"], 0)
                    self.assertGreater(hz["workRequired"], 0)
                    if hz.get("cascadeOnExpire", {}).get("targetRoom"):
                        self.assertIn(hz["cascadeOnExpire"]["targetRoom"], VALID_ROOMS)

        self.assertGreaterEqual(onboarding_count, 1)

    def test_initiatives_shape(self) -> None:
        quarters = self.initiatives["quarters"]
        for q in ("1", "2", "3"):
            cards = quarters.get(q, [])
            self.assertEqual(len(cards), 3)
            for card in cards:
                self.assertEqual(card["quarter"], int(q))
                self.assertTrue(card.get("title"))
                self.assertTrue(card.get("costLabel"))
                self.assertTrue(card.get("benefitLabel"))

    def test_fauxel_assets_present(self) -> None:
        # Check generated assets exist; tolerate pending SVG files created by @ui in parallel
        missing_svgs = []
        for fname in EXPECTED_ASSETS:
            path = ASSETS_DIR / fname
            if fname.endswith(".svg") and not path.exists():
                missing_svgs.append(fname)
                continue
            self.assertTrue(path.exists(), f"Missing fauxel asset: {path}")
            self.assertGreater(path.stat().st_size, 0, f"Empty fauxel asset: {path}")
        if missing_svgs:
            self.skipTest(f"Pending @ui SVG assets: {', '.join(missing_svgs)}")

    def test_building_png_headers_and_dimensions(self) -> None:
        png_sig = b"\x89PNG\r\n\x1a\n"
        for fname, (exp_w, exp_h) in EXPECTED_BUILDING_PNGS.items():
            path = ASSETS_DIR / fname
            self.assertTrue(path.exists(), f"Missing building PNG: {path}")
            data = path.read_bytes()
            self.assertGreater(len(data), 24, f"Truncated PNG: {path}")
            self.assertEqual(data[:8], png_sig, f"Invalid PNG signature: {fname}")
            self.assertEqual(data[12:16], b"IHDR", f"Missing IHDR chunk: {fname}")
            width, height = struct.unpack(">II", data[16:24])
            self.assertEqual(
                (width, height),
                (exp_w, exp_h),
                f"{fname} dimensions {width}x{height} != {exp_w}x{exp_h}",
            )


class TestEnginePurity(unittest.TestCase):
    def test_engine_has_zero_dom_globals(self) -> None:
        forbidden = re.compile(
            r"\b(window|document|localStorage|sessionStorage|navigator|AudioContext|HTMLElement)\b"
        )
        files = sorted(ENGINE_DIR.glob("*.js"))
        self.assertGreaterEqual(len(files), 6)
        for path in files:
            text = path.read_text(encoding="utf-8")
            stripped = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
            stripped = re.sub(r"//.*$", "", stripped, flags=re.M)
            match = forbidden.search(stripped)
            self.assertIsNone(
                match,
                f"Engine module {path.name} references forbidden DOM global: {match.group(0) if match else ''}",
            )


class TestSecurityAndAccessibility(unittest.TestCase):
    def test_strict_csp_and_no_inline_handlers(self) -> None:
        if not INDEX_HTML.exists():
            self.skipTest("public/index.html not yet written by @ui")
        html = INDEX_HTML.read_text(encoding="utf-8")
        self.assertIn("default-src 'self'", html)
        self.assertIn("script-src 'self'", html)
        self.assertIn("style-src 'self'", html)
        self.assertIn("img-src 'self' data:", html)
        self.assertIsNone(re.search(r"<script(?![^>]*\bsrc=)[^>]*>", html, flags=re.I))
        self.assertIsNone(re.search(r"\bon[a-z]+\s*=", html, flags=re.I))
        self.assertIsNone(re.search(r"\bstyle\s*=", html, flags=re.I))
        self.assertIsNone(re.search(r"https?://", html, flags=re.I))

    def test_wcag_aa_contrast_tokens(self) -> None:
        if not TOKENS_CSS.exists():
            self.skipTest("public/styles/tokens.css not yet written by @ui")
        css = TOKENS_CSS.read_text(encoding="utf-8")
        root_match = re.search(r":root\s*\{([^}]*)\}", css, flags=re.S)
        self.assertIsNotNone(root_match)
        block = root_match.group(1)
        vars_map = dict(
            re.findall(r"(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,6})", block)
        )
        bg = vars_map.get("--bg-surface", "#FFFFFF")
        canvas = vars_map.get("--bg-canvas", "#F8FAFC")
        for key in ("--ink-primary", "--ink-secondary"):
            if key in vars_map:
                self.assertGreaterEqual(contrast_ratio(vars_map[key], bg), 4.5)
                self.assertGreaterEqual(contrast_ratio(vars_map[key], canvas), 4.5)
        for sem_key, default_hex in (
            ("--color-healthy", "#047857"),
            ("--color-warning", "#B45309"),
            ("--color-critical", "#B91C1C"),
            ("--color-blue", "#1D4ED8"),
        ):
            fg = vars_map.get(sem_key, default_hex)
            self.assertGreaterEqual(contrast_ratio(fg, bg), 4.5)


if __name__ == "__main__":
    unittest.main()
