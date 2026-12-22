#!/usr/bin/env python3
"""Zero-dependency CLI test gate for Machine Speed.

Runs:
1. Python structural, schema, CSP, WCAG contrast & asset meta-tests (unittest).
2. ES module simulation, audio, leaderboard & balance test suite (tests/runner.mjs)
   via `node` (if installed) or macOS built-in JavaScriptCore (`jsc -m`).
"""

from __future__ import annotations

import pathlib
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
MACOS_JSC = pathlib.Path(
    "/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc"
)


def find_js_runner() -> list[str]:
    node = shutil.which("node")
    if node:
        return [node, str(ROOT / "tests" / "runner.mjs")]
    if MACOS_JSC.exists():
        return [str(MACOS_JSC), "-m", str(ROOT / "tests" / "runner.mjs")]
    raise RuntimeError(
        "No CLI JS runtime found (install Node.js or run tests/runner.html in a browser)."
    )


def main() -> int:
    print("=== 1/2 Python Contract & Structural Meta-Tests ===")
    py_res = subprocess.run(
        [sys.executable, "-m", "unittest", "discover", "-s", "tests", "-v"],
        cwd=ROOT,
    )
    if py_res.returncode != 0:
        return py_res.returncode

    print("\n=== 2/2 ES Module Simulation, Service & Balance Tests ===")
    js_cmd = find_js_runner()
    print(f"Running: {' '.join(js_cmd)}")
    js_res = subprocess.run(js_cmd, cwd=ROOT)
    return js_res.returncode


if __name__ == "__main__":
    raise SystemExit(main())
