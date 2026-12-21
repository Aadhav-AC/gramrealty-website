#!/usr/bin/env python3
"""Apply edits saved in the website edit page to index.html.

Usage:
  python3 -I tools/apply_edits.py edits.json [--photo new.jpg] [--check]

edits.json: {"hero-title": {"value": "New text", "base": "Text it replaced"}, ...}
  "areas" takes a list of strings. "portrait" is applied with --photo.
Stops without changing anything if a key is unknown, a value is invalid, or the
site's text changed since the edit was made (base no longer matches).
Values are always treated as plain text, never as HTML.
"""
import html
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "index.html"
MAX = 700


def element_re(key):
    return re.compile(r'(<(\w+)\b[^>]*\bdata-edit="' + re.escape(key) + r'"[^>]*>)(.*?)(</\2>)', re.S)


def clean(s):
    return re.sub(r"\s+", " ", str(s)).strip()


def text(fragment):
    return clean(html.unescape(re.sub(r"<[^>]+>", "", fragment)))


def areas_of(page):
    block = re.search(r'data-edit-list="areas">(.*?)</div>', page, re.S)
    return block, [text(a) for a in re.findall(r'<span class="area">(.*?)</span>', block.group(1), re.S)]


def apply(page, key, value, base):
    if key == "areas":
        block, now = areas_of(page)
        value = [clean(v) for v in value if clean(v)]
        if not value or len(value) > 40 or any(len(v) > 80 for v in value):
            raise ValueError("areas: needs 1 to 40 short names")
        if base is not None and [clean(b) for b in base] != now:
            raise ValueError("areas: the site changed since this edit")
        spans = "".join(f'<span class="area">{html.escape(v, quote=False)}</span>' for v in value)
        return page[:block.start(1)] + "\n      " + spans + "\n    " + page[block.end(1):]
    rx, value = element_re(key), clean(value)
    found = rx.findall(page)
    if not found:
        raise ValueError(f"{key}: not an editable part of the page")
    if len(value) > MAX or (not value and key != "announcement"):
        raise ValueError(f"{key}: empty or too long")
    if base is not None and text(found[0][2]) != clean(base):
        raise ValueError(f"{key}: the site changed since this edit (now: {text(found[0][2])!r})")
    if key == "phone":
        digits = re.sub(r"\D", "", value)[-10:]
        if len(digits) != 10:
            raise ValueError("phone: needs 10 digits")
        page = re.sub(r'href="tel:[^"]*"', f'href="tel:+1{digits}"', page)
    if key == "email":
        if not re.fullmatch(r"[\w.+-]+@[\w-]+(\.[\w-]+)+", value):
            raise ValueError("email: not a valid address")
        page = re.sub(r'href="mailto:[^"]*"', f'href="mailto:{value}"', page)
    page = rx.sub(lambda m: m[1] + html.escape(value, quote=False) + m[4], page)
    if key == "announcement":
        page = page.replace('data-edit="announcement" hidden>', 'data-edit="announcement">')
        if not value:
            page = page.replace('data-edit="announcement">', 'data-edit="announcement" hidden>')
    return page


def main(argv):
    if not argv:
        sys.exit(__doc__)
    edits = json.loads(Path(argv[0]).read_text())
    photo = argv[argv.index("--photo") + 1] if "--photo" in argv else None
    page, problems = PAGE.read_text(), []
    for key, e in edits.items():
        if key == "portrait":
            if not photo:
                problems.append("portrait: pass the new picture with --photo")
            continue
        try:
            page = apply(page, key, e["value"], e.get("base"))
        except ValueError as err:
            problems.append(str(err))
    if photo and Path(photo).read_bytes()[:3] != b"\xff\xd8\xff":
        problems.append("portrait: the picture must be a JPEG")
    if problems:
        sys.exit("Nothing changed:\n- " + "\n- ".join(problems))
    if "--check" in argv:
        print(f"check: {len(edits)} edits ok")
        return
    PAGE.write_text(page)
    if photo:
        shutil.copyfile(photo, ROOT / "gayathri.jpg")
    print(f"applied {len(edits)} edits")


if __name__ == "__main__":
    main(sys.argv[1:])
