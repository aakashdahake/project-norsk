#!/usr/bin/env python3
"""Stamp style.css / audio.js / app.js references with a content hash.

    python3 tools/stamp-assets.py

Turns `href="style.css"` into `href="style.css?v=1a2b3c4d"`, where the token is a
hash of that file's contents. When a file changes the URL changes, so a browser
can never serve a stale copy from cache — which no-cache headers alone cannot fix
once something has already been cached without them.

Safe to re-run: existing ?v= tokens are stripped first.
"""

import glob
import hashlib
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = ("style.css", "audio.js", "app.js", "flashcards.js")


def short_hash(path: str) -> str:
    with open(path, "rb") as fh:
        return hashlib.sha256(fh.read()).hexdigest()[:8]


def main() -> None:
    stamps = {a: short_hash(os.path.join(ROOT, a)) for a in ASSETS}
    for asset, stamp in stamps.items():
        print(f"  {asset:12} -> ?v={stamp}")

    pages = [os.path.join(ROOT, "index.html"), os.path.join(ROOT, "flashcards.html")]
    for folder in ("a1", "a2", "b1", "b2", "reference"):
        pages.extend(sorted(glob.glob(os.path.join(ROOT, folder, "*.html"))))

    changed = 0
    for page in pages:
        original = open(page, encoding="utf-8").read()
        text = original
        for asset, stamp in stamps.items():
            # match src="../app.js" / href="style.css" with or without an existing ?v=
            pattern = r'((?:href|src)=")((?:\.\./)?' + re.escape(asset) + r')(?:\?v=[0-9a-f]+)?(")'
            text = re.sub(pattern, lambda m: f"{m.group(1)}{m.group(2)}?v={stamp}{m.group(3)}", text)
        if text != original:
            open(page, "w", encoding="utf-8").write(text)
            changed += 1

    print(f"{changed} of {len(pages)} pages restamped")


if __name__ == "__main__":
    main()
