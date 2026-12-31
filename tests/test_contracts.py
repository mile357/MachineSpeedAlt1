"""Executable structural & schema meta-tests for Machine Speed (7-Room Fauxel Pivot).

Zero dependencies (Python stdlib unittest only).
Validates:
- All 6 public/src/data/*.json packs (fiscalCalendar, upgrades, agents, candidates, incidents, barks)
- 20 Tech Tree nodes (4 x uniform 2-2-1 diamond DAGs) + valid requires[] + deploySeconds
- Referential integrity of every blueOption.requiredUpgradeId -> upgrades.json capex IDs
- Fauxel art asset existence matching docs/CONTRACTS.md §1.1 (.jpg + .svg)
- Pure engine invariant: zero DOM/window/localStorage globals inside public/src/engine/*.js
- Strict CSP invariant in public/index.html (once present)
- WCAG AA contrast ratio >= 4.5:1 on public/styles/tokens.css (once present)
"""

from __future__ import annotations

import importlib.util
import json
import pathlib
import re
import struct
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "public" / "src" / "data"
ENGINE_DIR = ROOT / "public" / "src" / "engine"
TUTORIAL_JS = ROOT / "public" / "src" / "ui" / "tutorial.js"
ASSETS_DIR = ROOT / "public" / "assets"
INDEX_HTML = ROOT / "public" / "index.html"
TOKENS_CSS = ROOT / "public" / "styles" / "tokens.css"
LAYOUT_CSS = ROOT / "public" / "styles" / "layout.css"
MAIN_JS = ROOT / "public" / "src" / "main.js"
KEYBOARD_JS = ROOT / "public" / "src" / "ui" / "keyboard.js"
FLOORPLAN_JS = ROOT / "public" / "src" / "ui" / "floorplan.js"

VALID_ROOMS = {"dev", "sec", "infra", "cx"}
VALID_ROLES = VALID_ROOMS | {"generalist"}
VALID_TRAITS = {"productQuality", "securityPosture", "systemUptime", "customerTrust"}
VALID_DAMAGE_PROFILES = {"short_term", "long_term", "both"}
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
    "bgm-calm.m4a",
    "bgm-surge.m4a",
    "bgm-crisis.m4a",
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
        cls.barks = load_json("barks.json")

    def test_fiscal_calendar_shape_and_quarter_sums(self) -> None:
        months = self.calendar["months"]
        quarters = self.calendar["quarters"]
        self.assertEqual(len(months), 12)
        self.assertEqual([m["month"] for m in months], list(range(1, 13)))
        self.assertEqual(len(quarters), 4)
        self.assertGreater(self.calendar["baseMonthlyRevenue"], 0)
        self.assertEqual(self.calendar["monthDurationSec"], 45)
        self.assertTrue(35 <= self.calendar["monthDurationSec"] <= 60)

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

    def test_tech_trees_dag_and_starters(self) -> None:
        capex = self.upgrades["capex"]
        archetypes = self.upgrades["staffArchetypes"]
        self.assertNotIn("elasticOpex", self.upgrades, "Elastic OpEx is retired and must not exist in upgrades.json")
        self.assertEqual(len(capex), 20)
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
            self.assertTrue(115 <= item["deploySeconds"] <= 135)
            self.assertTrue(item.get("summary"))
            for req in item.get("requires", []):
                self.assertIn(req, capex_ids)
            by_dept[item["department"]].append(item)

        # Verify upgrade dependency graph is acyclic (true DAG)
        req_map = {item["id"]: list(item.get("requires", [])) for item in capex}
        visiting: set[str] = set()
        visited: set[str] = set()

        def dfs_cycle(node_id: str) -> None:
            if node_id in visited:
                return
            self.assertNotIn(node_id, visiting, f"Cycle detected in upgrades.json at {node_id}")
            visiting.add(node_id)
            for dep_id in req_map.get(node_id, []):
                dfs_cycle(dep_id)
            visiting.remove(node_id)
            visited.add(node_id)

        for nid in req_map:
            dfs_cycle(nid)

        # Verify 5 master-list upgrades per department and logical FIDO2 -> MFA dependency
        for dept, nodes in by_dept.items():
            self.assertEqual(len(nodes), 5, f"{dept} must have 5 tech nodes")
            # At least 2 immediately available upgrades per room
            roots = [n for n in nodes if len(n.get("requires", [])) == 0]
            self.assertGreaterEqual(len(roots), 2, f"{dept} must have >=2 immediately available upgrades")
        fido = next(n for n in capex if n["id"] == "capex_sec_phish_keys")
        self.assertIn("sec_sso_mfa", fido.get("requires", []))

        # Verify Security capex upgrades carry revenue payoff and leaked non-Security Sec delta stays trimmed
        sec_rev_upgrades = [
            n for n in capex
            if n["department"] == "sec" and n.get("effects", {}).get("devRevenueMultiplierDelta", 0) > 0
        ]
        self.assertGreaterEqual(
            len(sec_rev_upgrades),
            3,
            f"Security capex must include >= 3 upgrades with devRevenueMultiplierDelta > 0 (got {len(sec_rev_upgrades)})",
        )
        non_sec_delta_total = sum(
            n.get("effects", {}).get("securityPostureMonthlyDelta", 0)
            for n in capex
            if n["department"] != "sec"
        )
        self.assertLessEqual(
            non_sec_delta_total,
            3.0,
            f"Total securityPostureMonthlyDelta across non-Security upgrades must be <= 3.0 (got {non_sec_delta_total})",
        )

        roles = {a["role"] for a in archetypes}
        self.assertEqual(roles, VALID_ROLES)

        starters = self.upgrades.get("starterStaff", [])
        self.assertEqual(len(starters), 2, "Iteration 3 must start with exactly 2 humans")
        for starter in starters:
            self.assertEqual(starter.get("kind"), "human")
            for dept in VALID_ROOMS:
                self.assertIn(dept, starter.get("skills", {}))
                self.assertTrue(
                    0.30 <= starter["skills"][dept] <= 0.90,
                    f"Starter {starter['id']} skill.{dept}={starter['skills'][dept]} not in 0.30..0.90",
                )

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
            self.assertTrue(0.15 <= m["baseSkill"] <= 1.25, f"Agent {m['id']} baseSkill must be in 0.15..1.25")
            self.assertLess(m["driftMin"], 0)
            self.assertGreater(m["driftMax"], 0)

        self.assertEqual(self.candidates["skillBounds"]["min"], 0.15)
        self.assertEqual(self.candidates["humanGrowth"]["perMonthWorked"], 0.08)
        self.assertEqual(self.candidates["poolSize"], 3)
        self.assertGreater(self.candidates["refreshFee"], 0)
        schedule = self.candidates.get("refreshFeeSchedule", [])
        self.assertGreaterEqual(len(schedule), 3, "candidates.json must define refreshFeeSchedule with length >= 3")
        for i in range(1, len(schedule)):
            self.assertLess(
                schedule[i - 1],
                schedule[i],
                f"refreshFeeSchedule must be strictly ascending: {schedule}",
            )
        self.assertEqual(len(self.candidates["portraits"]), 6)
        self.assertGreaterEqual(len(self.candidates["names"]), 16)
        archetypes = self.candidates["archetypes"]
        self.assertGreaterEqual(len(archetypes), 10)
        by_role = {r: 0 for r in VALID_ROLES}
        for arch in archetypes:
            self.assertIn(arch["primaryRole"], VALID_ROLES)
            by_role[arch["primaryRole"]] += 1
        for role, count in by_role.items():
            self.assertGreaterEqual(
                count,
                2,
                f"candidates.json must have >= 2 archetypes for role '{role}' (got {count})",
            )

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
        capex_by_id = {c["id"]: c for c in self.upgrades["capex"]}
        capex_ids = set(capex_by_id.keys())
        root_capex_ids = {
            c["id"] for c in self.upgrades["capex"] if len(c.get("requires", [])) == 0
        }
        inc_list = self.incidents["incidents"]
        self.assertGreaterEqual(len(inc_list), 50)

        seen_ids = set()
        onboarding_count = 0
        by_quarter = {1: 0, 2: 0, 3: 0, 4: 0}
        by_category = {cat: 0 for cat in VALID_CATEGORIES}
        for inc in inc_list:
            self.assertNotIn(inc["id"], seen_ids)
            seen_ids.add(inc["id"])
            self.assertIn(inc["category"], VALID_CATEGORIES)
            by_category[inc["category"]] += 1
            self.assertIn(inc["severity"], {1, 2, 3})
            self.assertIn(inc["quarter"], {1, 2, 3, 4})
            by_quarter[inc["quarter"]] += 1
            self.assertIn(inc["damageProfile"], VALID_DAMAGE_PROFILES)
            self.assertTrue(1 <= inc["minMonth"] <= inc["maxMonth"] <= 12)
            self.assertEqual(len(inc["options"]), 2)
            if inc.get("isOnboarding"):
                onboarding_count += 1
                self.assertEqual(inc["quarter"], 1)

            # Exactly one standard option must be flagged isWorstDefault: true
            worst_count = sum(1 for o in inc["options"] if o.get("isWorstDefault") is True)
            self.assertEqual(
                worst_count,
                1,
                f"{inc['id']} must have exactly 1 standard option with isWorstDefault=true",
            )

            blue = inc.get("blueOption")
            self.assertIsNotNone(blue)
            self.assertIn(blue["requiredUpgradeId"], capex_ids)
            self.assertIs(blue.get("isWorstDefault"), False)
            if inc["quarter"] == 1:
                self.assertIn(
                    blue["requiredUpgradeId"],
                    root_capex_ids,
                    f"Q1 incident {inc['id']} blueOption must reference a root upgrade (requires: [])",
                )

            for opt in [*inc["options"], blue]:
                self.assertIn(opt["damageProfile"], VALID_DAMAGE_PROFILES)
                self.assertIsInstance(opt.get("isWorstDefault"), bool)
                cost_range = opt.get("costRange")
                self.assertIsInstance(cost_range, list)
                self.assertEqual(len(cost_range), 2)
                self.assertGreaterEqual(cost_range[0], 0)
                self.assertLessEqual(cost_range[0], cost_range[1])

                affected = opt.get("affectedTraits")
                self.assertIsInstance(affected, list)
                self.assertTrue(1 <= len(affected) <= 4)
                for trait in affected:
                    self.assertIn(trait, VALID_TRAITS)

                impacts = opt.get("roomImpacts", [])
                self.assertTrue(1 <= len(impacts) <= 3, f"{inc['id']}/{opt['id']} roomImpacts length 1..3")
                for imp in impacts:
                    self.assertIn(imp["room"], VALID_ROOMS)
                    self.assertTrue(imp.get("title"))
                    wr = imp.get("workRange")
                    self.assertIsInstance(wr, list)
                    self.assertEqual(len(wr), 2)
                    self.assertGreater(wr[0], 0)
                    self.assertLessEqual(wr[0], wr[1])
                    drain = imp.get("drainPerMonth", {})
                    self.assertIsInstance(drain, dict)
                    for tk, dv in drain.items():
                        self.assertIn(tk, VALID_TRAITS)
                        self.assertLess(dv, 0)

                imm = opt.get("immediateKpiRanges", {})
                self.assertIsInstance(imm, dict)
                for tk, rng in imm.items():
                    self.assertIn(tk, VALID_TRAITS)
                    self.assertIsInstance(rng, list)
                    self.assertEqual(len(rng), 2)
                    self.assertLessEqual(rng[0], rng[1])

                expected_traits = set(imm.keys())
                for imp in impacts:
                    expected_traits.update(imp.get("drainPerMonth", {}).keys())
                if expected_traits:
                    self.assertEqual(
                        set(affected),
                        expected_traits,
                        f"{inc['id']}/{opt['id']} affectedTraits {sorted(affected)} != actual impacts {sorted(expected_traits)}",
                    )

        expected_q_mins = {1: 12, 2: 12, 3: 13, 4: 13}
        for q, count in by_quarter.items():
            min_q = expected_q_mins[q]
            self.assertGreaterEqual(count, min_q, f"Q{q} must have >= {min_q} incidents (got {count})")
        for cat, count in by_category.items():
            self.assertGreaterEqual(
                count, 5, f"Category '{cat}' must have >= 5 incidents (got {count})"
            )
        self.assertGreaterEqual(onboarding_count, 1)

    def test_incidents_are_true_dilemmas_not_dominated(self) -> None:
        def avg_cost(opt: dict) -> float:
            return (opt["costRange"][0] + opt["costRange"][1]) / 2.0

        def ops_burden(opt: dict) -> float:
            room_score = sum(
                ((imp["workRange"][0] + imp["workRange"][1]) / 2.0)
                * (1.0 + sum(abs(v) for v in imp.get("drainPerMonth", {}).values()) / 18.0)
                for imp in opt["roomImpacts"]
            )
            imm_score = sum(
                max(0.0, -((rng[0] + rng[1]) / 2.0)) * 2.5
                for rng in opt.get("immediateKpiRanges", {}).values()
            )
            return room_score + imm_score

        def primary_rooms(opt: dict) -> set[str]:
            return {imp["room"] for imp in opt["roomImpacts"]}

        def dominates(a: dict, b: dict) -> bool:
            return (
                avg_cost(a) <= avg_cost(b)
                and ops_burden(a) <= ops_burden(b)
                and (
                    primary_rooms(a) <= primary_rooms(b)
                    or set(a["affectedTraits"]) <= set(b["affectedTraits"])
                )
            )

        for inc in self.incidents["incidents"]:
            opt_a, opt_b = inc["options"]
            a_dom = dominates(opt_a, opt_b)
            b_dom = dominates(opt_b, opt_a)
            self.assertFalse(
                a_dom or b_dom,
                (
                    f"Incident {inc['id']} has a strictly dominated option "
                    f"({'A dominates B' if a_dom else 'B dominates A'}): "
                    f"A(cost={avg_cost(opt_a):.0f}, ops={ops_burden(opt_a):.1f}, "
                    f"rooms={sorted(primary_rooms(opt_a))}, traits={sorted(opt_a['affectedTraits'])}) vs "
                    f"B(cost={avg_cost(opt_b):.0f}, ops={ops_burden(opt_b):.1f}, "
                    f"rooms={sorted(primary_rooms(opt_b))}, traits={sorted(opt_b['affectedTraits'])})"
                ),
            )

    def test_barks_pack_has_100_unique_entries(self) -> None:
        barks = self.barks.get("barks", [])
        self.assertGreaterEqual(len(barks), 100, f"Expected >= 100 barks, got {len(barks)}")

        valid_voices = {"human", "agent", "office"}
        seen_ids: set[str] = set()
        seen_texts: set[str] = set()
        voice_counts = {v: 0 for v in valid_voices}

        for entry in barks:
            bark_id = entry.get("id")
            self.assertTrue(bark_id, "Every bark must have a non-empty id")
            self.assertNotIn(bark_id, seen_ids, f"Duplicate bark id: {bark_id}")
            seen_ids.add(bark_id)

            voice = entry.get("voice")
            self.assertIn(voice, valid_voices, f"Invalid voice '{voice}' on {bark_id}")
            voice_counts[voice] += 1

            raw_text = entry.get("text")
            self.assertIsInstance(raw_text, str, f"Bark text must be a string on {bark_id}")
            trimmed = raw_text.strip()
            self.assertTrue(trimmed, f"Bark text must be non-empty on {bark_id}")
            self.assertLessEqual(
                len(trimmed),
                140,
                f"Bark {bark_id} text exceeds 140 chars ({len(trimmed)}): {trimmed}",
            )
            norm = trimmed.lower()
            self.assertNotIn(norm, seen_texts, f"Duplicate bark text on {bark_id}: {trimmed}")
            seen_texts.add(norm)

        self.assertGreaterEqual(
            voice_counts["human"], 50, f"Expected >= 50 human barks, got {voice_counts['human']}"
        )
        self.assertGreaterEqual(
            voice_counts["agent"], 10, f"Expected >= 10 agent barks, got {voice_counts['agent']}"
        )
        self.assertGreaterEqual(
            voice_counts["office"], 8, f"Expected >= 8 office barks, got {voice_counts['office']}"
        )

    def test_fauxel_assets_present(self) -> None:
        actual = sorted(p.name for p in ASSETS_DIR.iterdir() if p.is_file() and not p.name.startswith("."))
        self.assertEqual(
            actual,
            sorted(EXPECTED_ASSETS),
            f"public/assets/ contains unexpected or missing assets: actual={actual}, expected={sorted(EXPECTED_ASSETS)}",
        )
        for fname in EXPECTED_ASSETS:
            path = ASSETS_DIR / fname
            self.assertGreater(path.stat().st_size, 0, f"Empty fauxel asset: {path}")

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

    def test_building_art_generator_output_parity(self) -> None:
        gen_path = ROOT / "scripts" / "generate_building_art.py"
        self.assertTrue(gen_path.exists(), f"Missing art generator: {gen_path}")
        spec = importlib.util.spec_from_file_location("generate_building_art", gen_path)
        self.assertIsNotNone(spec)
        assert spec and spec.loader
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)

        with tempfile.TemporaryDirectory() as tmpdir:
            for dark, fname in ((False, "building_daylight.png"), (True, "building_dark.png")):
                cv = mod.draw_static_building(dark=dark)
                tmp_png = pathlib.Path(tmpdir) / fname
                cv.write_png(str(tmp_png), scale=mod.SCALE)
                committed = (ASSETS_DIR / fname).read_bytes()
                generated = tmp_png.read_bytes()
                self.assertEqual(
                    generated,
                    committed,
                    f"{fname} is out of sync with scripts/generate_building_art.py — rerun generator",
                )


class TestEnginePurity(unittest.TestCase):
    def test_engine_has_zero_dom_globals(self) -> None:
        forbidden = re.compile(
            r"\b(window|document|localStorage|sessionStorage|navigator|AudioContext|HTMLElement|Date|Math\.random|performance)\b"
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
                f"Engine module {path.name} references forbidden impure/DOM global: {match.group(0) if match else ''}",
            )

    def test_tutorial_module_exists_and_has_zero_dom_globals(self) -> None:
        forbidden = re.compile(
            r"\b(window|document|localStorage|sessionStorage|navigator|AudioContext|HTMLElement|Date|Math\.random|performance)\b"
        )
        self.assertTrue(TUTORIAL_JS.exists(), f"Missing tutorial module: {TUTORIAL_JS}")
        text = TUTORIAL_JS.read_text(encoding="utf-8")
        stripped = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
        stripped = re.sub(r"//.*$", "", stripped, flags=re.M)
        match = forbidden.search(stripped)
        self.assertIsNone(
            match,
            f"Tutorial module {TUTORIAL_JS.name} references forbidden impure/DOM global: {match.group(0) if match else ''}",
        )


class TestSecurityAndAccessibility(unittest.TestCase):
    def test_strict_csp_and_no_inline_handlers(self) -> None:
        if not INDEX_HTML.exists():
            self.skipTest("public/index.html not yet written by @ui")
        expected_csp = {
            "default-src": {"'self'"},
            "script-src": {"'self'"},
            "style-src": {"'self'"},
            "img-src": {"'self'", "data:"},
            "object-src": {"'none'"},
            "base-uri": {"'none'"},
            "form-action": {"'none'"},
        }
        for html_path in (INDEX_HTML, ROOT / "tests" / "runner.html"):
            html = html_path.read_text(encoding="utf-8")
            csp_match = re.search(
                r'<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"',
                html,
                flags=re.I,
            )
            self.assertIsNotNone(csp_match, f"Missing CSP meta tag in {html_path.name}")
            directives: dict[str, set[str]] = {}
            for raw_part in csp_match.group(1).split(";"):
                part = raw_part.strip()
                if not part:
                    continue
                tokens = part.split()
                directives[tokens[0].lower()] = set(tokens[1:])
            self.assertEqual(
                directives,
                expected_csp,
                f"CSP mismatch in {html_path.name}: got {directives}",
            )
            self.assertIsNone(re.search(r"<script(?![^>]*\bsrc=)[^>]*>", html, flags=re.I))
            self.assertIsNone(re.search(r"\bon[a-z]+\s*=", html, flags=re.I))
            self.assertIsNone(re.search(r"\bstyle\s*=", html, flags=re.I))
            self.assertIsNone(re.search(r"(?:https?:)?//[a-z0-9.-]+", html, flags=re.I))

        # Ban DOM XSS sinks & external network URLs across all production JS
        sink_re = re.compile(
            r"\b(?:innerHTML|insertAdjacentHTML|outerHTML|document\.write)\b|\beval\s*\(|\bnew\s+Function\b|setAttribute\s*\(\s*['\"]style['\"]"
        )
        url_re = re.compile(r"https?://[^\s'\"`<>]+", flags=re.I)
        allowed_urls = {"http://www.w3.org/2000/svg"}
        for js_path in sorted((ROOT / "public" / "src").rglob("*.js")):
            text = js_path.read_text(encoding="utf-8")
            stripped = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
            stripped = re.sub(r"//.*$", "", stripped, flags=re.M)
            sink_match = sink_re.search(stripped)
            self.assertIsNone(
                sink_match,
                f"Forbidden DOM/eval sink in {js_path.relative_to(ROOT)}: {sink_match.group(0) if sink_match else ''}",
            )
            for u in url_re.findall(stripped):
                self.assertIn(
                    u,
                    allowed_urls,
                    f"External URL in {js_path.relative_to(ROOT)}: {u}",
                )

    def test_doc_http_server_binds_localhost(self) -> None:
        for doc_path in (ROOT / "AGENTS.md", ROOT / "README.md", ROOT / "docs" / "CONTRACTS.md"):
            if not doc_path.exists():
                continue
            for idx, line in enumerate(doc_path.read_text(encoding="utf-8").splitlines(), start=1):
                if "http.server" in line:
                    self.assertIn(
                        "--bind 127.0.0.1",
                        line,
                        f"{doc_path.name}:{idx} documents http.server without --bind 127.0.0.1",
                    )

    def test_wcag_aa_contrast_tokens(self) -> None:
        if not TOKENS_CSS.exists():
            self.skipTest("public/styles/tokens.css not yet written by @ui")
        css = TOKENS_CSS.read_text(encoding="utf-8")
        theme_blocks = {
            "light": re.search(r":root\s*\{([^}]*)\}", css, flags=re.S),
            "dark": re.search(r':root\[data-theme="dark"\]\s*\{([^}]*)\}', css, flags=re.S),
        }
        required_tokens = (
            "--bg-surface",
            "--bg-surface-alt",
            "--bg-canvas",
            "--ink-primary",
            "--ink-secondary",
            "--ink-muted",
            "--ink-inverse",
            "--emerald",
            "--emerald-bg",
            "--amber",
            "--amber-text",
            "--amber-bg",
            "--crimson",
            "--crimson-bg",
            "--cobalt",
            "--cobalt-bg",
            "--cf-revenue",
            "--cf-people",
            "--cf-ai",
            "--cf-tech",
            "--cf-loss",
        )
        for theme_name, match in theme_blocks.items():
            self.assertIsNotNone(match, f"Missing {theme_name} theme block in tokens.css")
            vars_map = dict(
                re.findall(r"(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,6})", match.group(1))
            )
            for key in required_tokens:
                self.assertIn(key, vars_map, f"Missing required token {key} in {theme_name} theme")

            bg = vars_map["--bg-surface"]
            bg_alt = vars_map["--bg-surface-alt"]
            canvas = vars_map["--bg-canvas"]
            inv = vars_map["--ink-inverse"]
            for ink_key in ("--ink-primary", "--ink-secondary", "--ink-muted"):
                self.assertGreaterEqual(
                    contrast_ratio(vars_map[ink_key], bg),
                    4.5,
                    f"{theme_name} {ink_key} on --bg-surface < 4.5:1",
                )
                self.assertGreaterEqual(
                    contrast_ratio(vars_map[ink_key], canvas),
                    4.5,
                    f"{theme_name} {ink_key} on --bg-canvas < 4.5:1",
                )
            for sem_key in ("--emerald", "--amber", "--crimson", "--cobalt"):
                self.assertGreaterEqual(
                    contrast_ratio(vars_map[sem_key], bg),
                    4.5,
                    f"{theme_name} {sem_key} on --bg-surface < 4.5:1",
                )
                self.assertGreaterEqual(
                    contrast_ratio(inv, vars_map[sem_key]),
                    4.5,
                    f"{theme_name} --ink-inverse on {sem_key} < 4.5:1",
                )
            for fg_key, bg_key in (
                ("--emerald", "--emerald-bg"),
                ("--amber-text", "--amber-bg"),
                ("--crimson", "--crimson-bg"),
                ("--cobalt", "--cobalt-bg"),
            ):
                self.assertGreaterEqual(
                    contrast_ratio(vars_map[fg_key], vars_map[bg_key]),
                    4.5,
                    f"{theme_name} {fg_key} on {bg_key} < 4.5:1",
                )
            for cf_key in ("--cf-revenue", "--cf-people", "--cf-ai", "--cf-tech", "--cf-loss"):
                self.assertGreaterEqual(
                    contrast_ratio(vars_map[cf_key], bg),
                    4.5,
                    f"{theme_name} {cf_key} on --bg-surface < 4.5:1",
                )
                self.assertGreaterEqual(
                    contrast_ratio(vars_map[cf_key], bg_alt),
                    4.5,
                    f"{theme_name} {cf_key} on --bg-surface-alt < 4.5:1",
                )

        # Prevent hardcoded #FFFFFF text over semantic fill tokens that turn bright in Dark Slate
        layout_css = LAYOUT_CSS.read_text(encoding="utf-8")
        dark_overrides = set(
            re.findall(r':root\[data-theme="dark"\]\s+([^{,]+)', layout_css)
        )
        dark_override_blob = " ".join(s.strip() for s in dark_overrides)
        for sel, body in re.findall(r"([^{}]+)\{([^{}]+)\}", layout_css):
            sel_clean = " ".join(sel.split())
            if sel_clean.startswith(":root[data-theme="):
                continue
            has_sem_bg = re.search(
                r"background(?:-color)?\s*:\s*var\(--(?:emerald|amber|crimson|cobalt)\)",
                body,
            )
            has_hard_white = re.search(r"(?<![-\w])color\s*:\s*#(?:fff|ffffff)\b", body, flags=re.I)
            if has_sem_bg and has_hard_white:
                # Allowed only if every selector in the rule has a matching dark-theme override
                parts = [p.strip() for p in sel_clean.split(",")]
                missing = [p for p in parts if p not in dark_override_blob]
                self.assertEqual(
                    missing,
                    [],
                    f"layout.css hardcodes #FFFFFF on semantic token without Dark Slate override: {missing}",
                )

    def test_core_touch_targets_meet_44px_floor(self) -> None:
        layout_css = LAYOUT_CSS.read_text(encoding="utf-8")
        must_meet_44 = (
            ".profile-dept-row",
            ".profile-close",
            ".profile-decomm-btn",
            ".decomm-btn",
            ".planning-sec-btn",
            ".timeline-popover-close",
            ".assign-btn",
            ".tech-deploy-btn",
            ".tour-next-btn",
            ".tour-back-btn",
            ".tour-skip-btn",
            ".handle-input",
            ".scores-scope-btn",
        )
        for selector in must_meet_44:
            pattern = re.compile(
                re.escape(selector) + r"\s*\{([^{}]+)\}",
                flags=re.S,
            )
            match = pattern.search(layout_css)
            self.assertIsNotNone(match, f"Missing CSS rule for {selector}")
            body = match.group(1)
            heights = [
                int(v)
                for v in re.findall(r"(?:min-)?height\s*:\s*(\d+)px", body)
            ]
            self.assertTrue(
                heights and max(heights) >= 44,
                f"Touch target {selector} has height {heights} < 44px floor",
            )

    def test_hotkey_guard_and_svg_keyboard_accessibility(self) -> None:
        main_src = MAIN_JS.read_text(encoding="utf-8")
        self.assertIn("bindKeyboardShortcuts(", main_src)
        self.assertNotIn("document.addEventListener('keydown'", main_src)

        kbd_src = KEYBOARD_JS.read_text(encoding="utf-8")
        # Space must not hijack focused buttons / menu items
        space_idx = kbd_src.find("e.code === 'Space'")
        self.assertGreater(space_idx, 0)
        space_slice = kbd_src[space_idx : space_idx + 260]
        self.assertIn('[role="button"]', space_slice)
        # 1/2 speed keys must sit behind overlayBlocksKeys (which checks ui.activeModal)
        self.assertIn("if (overlayBlocksKeys)", kbd_src)
        self.assertLess(kbd_src.find("if (overlayBlocksKeys)"), kbd_src.find("e.key === '1'"))
        # Keyboard shortcuts must not auto-start a quarter from kickoff/quarterly_review
        self.assertNotIn("startQuarterWithSpeed", kbd_src)

        floorplan_src = FLOORPLAN_JS.read_text(encoding="utf-8")
        self.assertIn("function bindActivate(", floorplan_src)
        self.assertIn("bindActivate(dg, handlePick)", floorplan_src)
        self.assertIn("bindActivate(bgG,", floorplan_src)

    def test_department_terminology_is_uniform_across_ui_and_data(self) -> None:
        deprecated = re.compile(r"Product\s*/\s*Dev|Servers\s*&\s*Cloud|\bHelp Desk\b|\bCX\b")
        for path in sorted((ROOT / "public" / "src").rglob("*")):
            if not path.is_file() or path.suffix not in {".js", ".json"}:
                continue
            text = path.read_text(encoding="utf-8")
            if path.suffix == ".js":
                text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
                text = re.sub(r"//.*$", "", text, flags=re.M)
            match = deprecated.search(text)
            self.assertIsNone(
                match,
                f"Deprecated department alias '{match.group(0) if match else ''}' found in {path.relative_to(ROOT)}",
            )

        shared_src = (ROOT / "public" / "src" / "ui" / "shared.js").read_text(encoding="utf-8")
        state_src = (ROOT / "public" / "src" / "engine" / "state.js").read_text(encoding="utf-8")
        for src_name, src in (("shared.js", shared_src), ("state.js", state_src)):
            for key, label in (("dev", "Dev"), ("sec", "Security"), ("infra", "Infra"), ("cx", "Support")):
                self.assertRegex(
                    src,
                    rf"\b{key}\s*:\s*'{label}'",
                    f"{src_name} must map '{key}' to canonical '{label}'",
                )


if __name__ == "__main__":
    unittest.main()
