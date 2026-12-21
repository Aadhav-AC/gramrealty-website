#!/usr/bin/env python3
"""Weekly refresh of data.json for gramrealty.com.

Usage:
  python3 -I tools/refresh.py reviews <birdeye.html>   # update Google rating, count and new reviews
  python3 -I tools/refresh.py listings <har.json>      # replace listings and sold homes
  python3 -I tools/refresh.py check                    # validate data.json (privacy rules)

har.json is what the weekly job reads off the Realtor's HAR profile:
  {"active": [{"status": "For sale"|"For rent", "price": "$500,000" | "$3,100/mo",
               "addr": "28435 Eli Eagle St", "city": "Katy, TX 77494",
               "beds": 4, "baths": "3.5", "sqft": 3243, "acres": null,
               "pending": false, "url": "https://www.har.com/..."}],
   "sold":   [{"city": "Richmond", "date": "2026-11-23", "beds": 4, "baths": "3",
               "sqft": 3242, "side": "buyer"|"seller"}]}

Privacy rules (always enforced here, whatever the input says):
  - Sold homes keep only city, month, beds/baths/sqft and which side she represented.
    No street address, no price (Texas is a non-disclosure state; clients' homes stay private).
  - Reviews show the reviewer's first name and last initial only.
"""
import datetime
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data.json"
MAX_REVIEWS = 6
MAX_SOLD = 6
STREET_RE = re.compile(r"\d+\s+\w+.*\b(st|ln|dr|rd|ave|blvd|ct|trl|way|pl|cir|pkwy|psge|lane|drive|street|court|trail|road)\b", re.I)


def load():
    return json.loads(DATA.read_text())


def save(d):
    d["updated"] = datetime.date.today().isoformat()
    DATA.write_text(json.dumps(d, indent=2, ensure_ascii=False) + "\n")
    # Keep the copy built into index.html (used if data.json can't load) in step.
    page = ROOT / "index.html"
    html_text = page.read_text()
    new = re.sub(r"let DATA = .*?;\n", lambda m: "let DATA = " + json.dumps(d, ensure_ascii=False) + ";\n", html_text, count=1, flags=re.S)
    page.write_text(new)


def short_name(full):
    parts = full.split()
    if len(parts) < 2:
        return full.strip()
    return f"{parts[0].capitalize()} {parts[-1][0].upper()}."


def trim(text, limit=300):
    text = re.sub(r"\s+", " ", text).strip().strip('“”"')
    text = re.sub(r"\s*\.\.\.\s*read more$", "", text)
    if len(text) <= limit:
        return text
    sentences = re.split(r"(?<=[.!?])\s+", text)
    out = ""
    for s in sentences:
        if len(out) + len(s) + 1 > limit:
            break
        out = (out + " " + s).strip()
    return out or text[:limit].rsplit(" ", 1)[0] + "…"


def parse_birdeye(page):
    rating = count = None
    for m in re.finditer(r'<script[^>]*application/ld\+json[^>]*>(.*?)</script>', page, re.S):
        try:
            j = json.loads(m.group(1))
        except ValueError:
            continue
        if isinstance(j, dict) and j.get("aggregateRating"):
            rating = float(j["aggregateRating"]["ratingValue"])
            count = int(j["aggregateRating"]["reviewCount"])
    reviews = []
    for block in page.split('class="CustomerReview_clientsReviews')[1:]:
        name = re.search(r'CustomerReview_clientName[^>]*>(.*?)<', block, re.S)
        src = re.search(r'Review source - (\w+)', block)
        stars = len(re.findall(r'style_on__', block.split('CustomerReview_publishDate')[0]))
        text = re.search(r'read-more-paragraph[^>]*>(.*?)</p>', block, re.S)
        if not (name and text):
            continue
        body = html.unescape(re.sub(r"<[^>]+>", " ", text.group(1)))
        reviews.append({"name": html.unescape(name.group(1)).strip(), "source": src.group(1) if src else "",
                        "stars": stars, "text": body})
    return rating, count, reviews


def cmd_reviews(path):
    rating, count, found = parse_birdeye(Path(path).read_text(errors="ignore"))
    if rating is None or count is None:
        sys.exit("Could not find the rating on the Birdeye page; nothing changed.")
    d = load()
    rv = d["reviews"]
    old_count = rv["count"]
    rv["rating"], rv["count"] = rating, count
    have = {r["text"][:60].lower() for r in rv["items"]}
    names = {r["name"].lower() for r in rv["items"]}
    added = []
    for r in found:
        if r["source"] != "Google" or r["stars"] != 5 or len(r["text"]) < 80:
            continue
        t = trim(r["text"])
        if t[:60].lower() in have or short_name(r["name"]).lower() in names:
            continue
        added.append({"name": short_name(r["name"]), "text": t, "when": "Google review"})
        have.add(t[:60].lower())
        names.add(short_name(r["name"]).lower())
    rv["items"] = (added + rv["items"])[:MAX_REVIEWS]
    save(d)
    print(f"reviews: rating {rating}, count {old_count} -> {count}, new quotes {len(added)}")


def spec(x):
    if x.get("beds"):
        parts = [f'{x["beds"]} bd']
        if x.get("baths"):
            parts.append(f'{x["baths"]} ba')
        if x.get("sqft"):
            parts.append(f'{int(x["sqft"]):,} sq ft')
        return " · ".join(parts)
    if x.get("acres"):
        return f'{x["acres"]} acres of land'
    return ""


def cmd_listings(path):
    src = json.loads(Path(path).read_text())
    active = src.get("active", [])
    if not active and not src.get("sold"):
        sys.exit("No listings found in the HAR data; nothing changed.")
    listings = []
    for x in active:
        rent = x.get("status", "").lower().startswith("for rent") or "/mo" in x.get("price", "")
        listings.append({k: v for k, v in {
            "status": "For rent" if rent else "For sale", "price": x["price"], "addr": x["addr"],
            "city": x["city"], "spec": spec(x), "pending": bool(x.get("pending")) or None,
            "rent": rent or None, "url": x.get("url") if str(x.get("url", "")).startswith("https://www.har.com/") else None,
        }.items() if v is not None})
    listings.sort(key=lambda l: (l.get("rent", False), -int(re.sub(r"\D", "", l["price"]) or 0)))
    sold = []
    for x in sorted(src.get("sold", []), key=lambda s: s["date"], reverse=True)[:MAX_SOLD]:
        city = re.split(r",", x["city"])[0].strip()
        if STREET_RE.search(city) or re.search(r"\d", city):
            sys.exit(f"Sold entry has more than a city: {city!r}; nothing changed.")
        month = datetime.date.fromisoformat(x["date"][:10]).strftime("%b %Y")
        sold.append({"date": month, "place": city, "detail": spec(x), "side": "seller" if x.get("side") == "seller" else "buyer"})
    d = load()
    before = (len(d["listings"]), len(d["sold"]))
    if listings:
        d["listings"] = listings
    if sold:
        d["sold"] = sold
    save(d)
    print(f"listings: {before[0]} -> {len(d['listings'])}, sold: {before[1]} -> {len(d['sold'])}")


def cmd_check():
    d = load()
    for s in d["sold"]:
        assert set(s) <= {"date", "place", "detail", "side"}, f"sold entry has extra fields: {s}"
        assert not re.search(r"\d|\$", s["place"]), f"sold place is not a city: {s}"
        assert "$" not in s["detail"], f"sold detail has a price: {s}"
    for r in d["reviews"]["items"]:
        assert len(r["name"].split()) <= 3 and len(r["name"]) < 30, f"review name too long: {r['name']}"
    assert 0 < d["reviews"]["rating"] <= 5 and d["reviews"]["count"] > 0
    assert d["listings"], "no listings"
    print("check: ok")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    cmd, args = sys.argv[1], sys.argv[2:]
    {"reviews": cmd_reviews, "listings": cmd_listings, "check": cmd_check}[cmd](*args)
    if cmd != "check":
        cmd_check()
