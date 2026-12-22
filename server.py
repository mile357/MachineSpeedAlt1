#!/usr/bin/env python3
"""CLI entrypoint for the Machine Speed Python 3 stdlib + SQLite WAL server.

Run locally:
  python3 server.py
"""

from __future__ import annotations

from server.app import main

if __name__ == "__main__":
    raise SystemExit(main())
