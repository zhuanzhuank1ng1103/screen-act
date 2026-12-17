#!/usr/bin/env python3
"""Rebuild the MiSans-Medium.ttf subset used by the overlay (v0.61+).

Coverage: all GB2312 characters + ASCII/Latin-1 + common CJK/general punctuation
and full-width forms. The overlay draws arbitrary model output with GDI+, so we
keep ~7.9k code points rather than a tiny UI-only set.

Usage (from the repo root):
    python scripts/subset-font.py            # rebuild -> overwrite the font
    python scripts/subset-font.py --check    # report coverage/size only

Needs: pip install fonttools  (fontTools 4.69+ was used for the 0.61 subset)
"""
from __future__ import annotations
import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FONT = ROOT / "lib" / "overlay" / "assets" / "fonts" / "MiSans-Medium.ttf"


def charset() -> str:
    chars: set[str] = set()
    for hi in range(0xA1, 0xF8):
        for lo in range(0xA1, 0xFF):
            try:
                chars.add(bytes([hi, lo]).decode("gb2312"))
            except UnicodeDecodeError:
                pass
    for a, b in ((0x20, 0x7F), (0xA0, 0x100), (0x2000, 0x2070), (0x3000, 0x3040), (0xFF00, 0xFFF0)):
        chars.update(chr(c) for c in range(a, b))
    return "".join(sorted(chars))


def main() -> int:
    if not FONT.exists():
        print("font not found:", FONT, file=sys.stderr)
        return 1
    chars = charset()
    print(f"coverage: {len(chars)} characters; current {FONT.stat().st_size/1048576:.2f} MB")
    if "--check" in sys.argv:
        return 0
    with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as fh:
        fh.write(chars)
        text_file = fh.name
    out = FONT.with_suffix(".subset.ttf")
    env = dict(os.environ, PYTHONUTF8="1")
    r = subprocess.run(
        [sys.executable, "-m", "fontTools.subset", str(FONT), f"--text-file={text_file}", f"--output-file={out}"],
        env=env,
    )
    os.unlink(text_file)
    if r.returncode != 0:
        print("fontTools.subset failed", file=sys.stderr)
        return r.returncode
    out.replace(FONT)
    print(f"new size: {FONT.stat().st_size/1048576:.2f} MB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())