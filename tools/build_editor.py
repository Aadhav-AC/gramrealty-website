#!/usr/bin/env python3
"""Build the private edit page from index.html.

Usage: python3 -I tools/build_editor.py <output folder>

Writes index.html (the site plus the tap-to-edit layer) and gayathri.jpg.
Publish both to the edit-page artifact, never to gramrealty.com.
"""
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "tools" / "editor"
SEARCH = ("Private tap-to-edit copy of a real estate team's website. The owner taps any outlined text or the photo to change it, "
          "previews the result, reviews and undoes changes, and then asks Claude to publish them. "
          "Deep green and marigold design. Also called a website editor, page builder or content editor.")


def swap(page, old, new):
    if page.count(old) != 1:
        sys.exit(f"Expected exactly one {old!r}")
    return page.replace(old, new)


def main(out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    page = (ROOT / "index.html").read_text()
    page = re.sub(r"<title>.*?</title>", "<title>Gram Realty website editor</title>", page, count=1)
    page = re.sub(r'(<meta name="claude:search" content=")[^"]*', lambda m: m[1] + SEARCH, page, count=1)
    page = swap(page, "</style>\n</head>", (SRC / "editor.css").read_text() + "</style>\n</head>")
    page = swap(page, '<div class="announce"', (SRC / "editor.html").read_text() + '<div class="announce"')
    page = swap(page, "</script>\n</body>", "</script>\n<script>\n" + (SRC / "editor.js").read_text() + "</script>\n</body>")
    (out / "index.html").write_text(page)
    shutil.copyfile(ROOT / "gayathri.jpg", out / "gayathri.jpg")
    print(f"built {out}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
