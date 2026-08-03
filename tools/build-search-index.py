#!/usr/bin/env python3
"""Build search-index.json from the course pages.

Run this after adding or editing a lesson:

    python3 tools/build-search-index.py

It reads every page, pulls out the title, intro, section headings and the
vocabulary pairs (rows that carry a "how it sounds" cell), and writes a single
JSON file the homepage search reads. There is no build step for the site itself
— this just refreshes one static asset.
"""

import glob
import html
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAX_TERMS = 70

LEVEL_ORDER = {"a1": 0, "a2": 1, "b1": 2, "b2": 3, "ref": 4}


def strip_tags(fragment: str) -> str:
    fragment = re.sub(r"<[^>]+>", " ", fragment)
    return re.sub(r"\s+", " ", html.unescape(fragment)).strip()


def parse(path: str) -> dict | None:
    rel = os.path.relpath(path, ROOT).replace(os.sep, "/")
    raw = open(path, encoding="utf-8").read()

    h1 = re.search(r"<h1>(.*?)</h1>", raw, re.S)
    if not h1:
        return None
    heading = strip_tags(h1.group(1))

    badge = re.search(r'class="badge badge-(a1|a2|b1|b2|ref)"', raw)
    level = badge.group(1) if badge else "ref"

    intro = re.search(r'class="lesson-intro">(.*?)</p>', raw, re.S)
    intro_text = strip_tags(intro.group(1)) if intro else ""

    # "Lesson 12: Everyday small talk" -> label "Lesson 12", title "Everyday small talk"
    split = re.match(r"(Lesson \d+|Foundation \d+)\s*[:–-]\s*(.+)", heading)
    label, title = (split.group(1), split.group(2)) if split else ("Reference", heading)

    headings = [strip_tags(h) for h in re.findall(r"<h[23]>(.*?)</h[23]>", raw, re.S)]
    headings = [h for h in headings if h and h not in ("Grammar focus", "Practice")]

    # Vocabulary rows: any row carrying a "how it sounds" cell. Some pages give the
    # respelling its own column, others put it inline beside the Norwegian, so it is
    # pulled out separately — otherwise the term reads "lege lee-ge" instead of "lege".
    #
    # Each entry is [norwegian, english, sounds, card] where card is 1 only when the
    # table actually has an "English" column. Tables that compare dialects or spell out
    # fast-speech rules also carry .sounds cells, but their second column is not a
    # translation — fine for search, wrong on a flashcard.
    terms = []
    for table in re.findall(r"<table>(.*?)</table>", raw, re.S):
        if 'class="sounds"' not in table:
            continue
        headers = [strip_tags(c).lower() for c in re.findall(r"<th[^>]*>(.*?)</th>", table, re.S)]
        is_glossed = 1 if any("english" in h for h in headers) else 0

        for row in re.findall(r"<tr>(.*?)</tr>", table, re.S):
            if 'class="sounds"' not in row:
                continue
            sound = ""
            plain = []
            for attrs, content in re.findall(r"<t[dh]([^>]*)>(.*?)</t[dh]>", row, re.S):
                if 'class="sounds"' in attrs:
                    if not sound:
                        sound = strip_tags(content)
                    continue
                inline = re.search(r'<span class="sounds">(.*?)</span>', content, re.S)
                if inline and not sound:
                    sound = strip_tags(inline.group(1))
                text = strip_tags(re.sub(r'<span class="sounds">.*?</span>', " ", content, flags=re.S))
                if text:
                    plain.append(text)
            if len(plain) >= 2:
                terms.append([plain[0], plain[1], sound, is_glossed])
            if len(terms) >= MAX_TERMS:
                break
        if len(terms) >= MAX_TERMS:
            break

    return {
        "path": rel,
        "level": level,
        "label": label,
        "title": title,
        "intro": intro_text,
        "headings": headings[:14],
        "terms": terms,
        "order": LEVEL_ORDER.get(level, 9),
    }


def main() -> None:
    files = []
    for folder in ("a1", "a2", "b1", "b2", "reference"):
        files.extend(sorted(glob.glob(os.path.join(ROOT, folder, "*.html"))))

    pages = [p for p in (parse(f) for f in files) if p]
    pages.sort(key=lambda p: (p["order"], p["path"]))

    out = os.path.join(ROOT, "search-index.json")
    with open(out, "w", encoding="utf-8") as fh:
        json.dump({"pages": pages}, fh, ensure_ascii=False, separators=(",", ":"))

    vocab = sum(len(p["terms"]) for p in pages)
    print(f"{len(pages)} pages indexed, {vocab} vocabulary pairs")
    print(f"wrote {out} ({os.path.getsize(out) / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
