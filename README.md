# Gram Realty Group website

Public marketing site for https://gramrealty.com, hosted on GitHub Pages from `main`.

- `index.html` is the page. It reads `data.json` (listings, recently closed, Google reviews) and keeps a built-in copy of it as a fallback.
- Public information only. Never put client data here. Sold homes show city, month, size and side only: no street, no price.
- Contact form: set `HUBSPOT_PORTAL_ID` and `HUBSPOT_FORM_ID` in `index.html` to send leads into HubSpot; until then it opens an email.

## Weekly refresh (run by a scheduled Claude task)

1. Listings and sales: open https://www.har.com/web/gayathrirealtor in Claude in Chrome, run `tools/har_extract.js` with the javascript tool, read `window.__har` back in slices, save it to a file, then `python3 -I tools/refresh.py listings <file>`. HAR blocks plain downloads, so this step needs the browser. If HAR shows a captcha or sign-in, skip this step and say so; never try to get around it.
2. Reviews: `curl -sL https://reviews.birdeye.com/gayathri-ravichandran-realm-real-estate-professional-171628748841113 -o be.html` then `python3 -I tools/refresh.py reviews be.html`.
3. `python3 -I tools/refresh.py check`, look at `git diff --stat`, commit and push to `main` only if something changed.
