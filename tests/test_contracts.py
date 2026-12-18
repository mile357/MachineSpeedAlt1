"""Executable structural & schema meta-tests for Machine Speed.

Zero dependencies (Python stdlib unittest only).
Validates:
- All 4 public/src/data/*.json packs (schemas, room IDs, categories, numeric bounds)
- Referential integrity of every blueOption.requiredUpgradeId -> upgrades.json capex IDs
- Pure engine invariant: zero DOM/window/localStorage globals inside public/src/engine/*.js
- Strict CSP invariant in public/index.html (once present)
- WCAG AA contrast ratio >= 4.5:1 on public/styles/tokens.css (once present)
"""

from __future__ import annotations

import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "public" / "src" / "data"
ENGINE_DIR = ROOT / "public" / "src" / "engine"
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
            self.assertEqual(
                q["targetProfit"],
                summed,
                f"Q{q['quarter']} targetProfit mismatch: {q['targetProfit']} != {summed}",
            )

    def test_upgrades_shape_and_counts(self) -> None:
        capex = self.upgrades["capex"]
        opex = self.upgrades["elasticOpex"]
        archetypes = self.upgrades["staffArchetypes"]
        self.assertEqual(len(capex), 8)
        self.assertEqual(len(opex), 4)
        self.assertEqual(len(archetypes), 5)

        capex_ids = set()
        for item in capex:
            self.assertNotIn(item["id"], capex_ids)
            capex_ids.add(item["id"])
            self.assertIn(item["department"], VALID_ROOMS)
            self.assertGreater(item["capexCost"], 0)
            self.assertGreaterEqual(item["monthlyUpkeep"], 0)
            self.assertTrue(item.get("unlocksBlueOptionLabel"))

        opex_depts = set()
        for item in opex:
            self.assertIn(item["department"], VALID_ROOMS)
            opex_depts.add(item["department"])
            self.assertGreater(item["monthlyBurn"], 0)
            self.assertTrue(item.get("idleHint"))
        self.assertEqual(opex_depts, VALID_ROOMS)

        roles = {a["role"] for a in archetypes}
        self.assertEqual(roles, VALID_ROLES)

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
            self.assertIsNotNone(blue, f"{inc['id']} missing blueOption")
            self.assertIn(
                blue["requiredUpgradeId"],
                capex_ids,
                f"{inc['id']} references unknown upgrade {blue['requiredUpgradeId']}",
            )

            for opt in [*inc["options"], blue]:
                hazards = opt.get("hazards", [])
                self.assertGreaterEqual(len(hazards), 1)
                self.assertLessEqual(len(hazards), 3)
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
            self.assertEqual(len(cards), 3, f"Q{q} must have 3 initiative cards")
            for card in cards:
                self.assertEqual(card["quarter"], int(q))
                self.assertTrue(card.get("title"))
                self.assertTrue(card.get("costLabel"))
                self.assertTrue(card.get("benefitLabel"))


class TestEnginePurity(unittest.TestCase):
    def test_engine_has_zero_dom_globals(self) -> None:
        forbidden = re.compile(
            r"\b(window|document|localStorage|sessionStorage|navigator|AudioContext|HTMLElement)\b"
        )
        files = sorted(ENGINE_DIR.glob("*.js"))
        self.assertGreaterEqual(len(files), 6)
        for path in files:
            text = path.read_text(encoding="utf-8")
            # Strip comments before scanning so docstrings may mention DOM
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
        self.assertIsNone(
            re.search(r"<script(?![^>]*\bsrc=)[^>]*>", html, flags=re.I),
            "Inline <script> tag forbidden by strict CSP",
        )
        self.assertIsNone(
            re.search(r"\bon[a-z]+\s*=", html, flags=re.I),
            "Inline event handler attribute forbidden by strict CSP",
        )
        self.assertIsNone(
            re.search(r"\bstyle\s*=", html, flags=re.I),
            "Inline style= attribute forbidden by strict CSP",
        )
        self.assertIsNone(
            re.search(r"https?://", html, flags=re.I),
            "External CDN URL forbidden in offline MVP shell",
        )

    def test_wcag_aa_contrast_tokens(self) -> None:
        if not TOKENS_CSS.exists():
            self.skipTest("public/styles/tokens.css not yet written by @ui")
        css = TOKENS_CSS.read_text(encoding="utf-8")
        # Extract root light theme custom properties block
        root_match = re.search(r":root\s*\{([^}]*)\}", css, flags=re.S)
        self.assertIsNotNone(root_match, "Expected :root token block in tokens.css")
        block = root_match.group(1)
        vars_map = dict(
            re.findall(r"(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,6})", block)
        )
        bg = vars_map.get("--bg-surface", "#FFFFFF")
        canvas = vars_map.get("--bg-canvas", "#F8FAFC")
        for key in ("--ink-primary", "--ink-secondary"):
            if key in vars_map:
                ratio = contrast_ratio(vars_map[key], bg)
                self.assertGreaterEqual(
                    ratio, 4.5, f"{key} ({vars_map[key]}) vs {bg} = {ratio:.2f}:1 < 4.5:1"
                )
                ratio_c = contrast_ratio(vars_map[key], canvas)
                self.assertGreaterEqual(
                    ratio_c, 4.5, f"{key} ({vars_map[key]}) vs {canvas} = {ratio_c:.2f}:1 < 4.5:1"
                )
        for sem_key, default_hex in (
            ("--color-healthy", "#047857"),
            ("--color-warning", "#B45309"),
            ("--color-critical", "#B91C1C"),
            ("--color-blue", "#1D4ED8"),
        ):
            fg = vars_map.get(sem_key, default_hex)
            ratio = contrast_ratio(fg, bg)
            self.assertGreaterEqual(
                ratio, 4.5, f"{sem_key} ({fg}) vs {bg} = {ratio:.2f}:1 < 4.5:1"
            )


if __name__ == "__main__":
    unittest.main()
