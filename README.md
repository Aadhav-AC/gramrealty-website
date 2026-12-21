# Gram Realty Group website

Public marketing site for https://gramrealty.com, hosted on GitHub Pages from `main`.

- `index.html` is the page. It reads `data.json` (listings, recently closed, Google reviews) and keeps a built-in copy of it as a fallback.
- Public information only. Never put client data here. Sold homes show city, month, size and side only: no street, no price.
- Contact form: set `HUBSPOT_PORTAL_ID` and `HUBSPOT_FORM_ID` in `index.html` to send leads into HubSpot; until then it opens an email.

## Weekly refresh (run by a scheduled Claude task)

1. Listings and sales: open https://www.har.com/web/gayathrirealtor in Claude in Chrome, run `tools/har_extract.js` with the javascript tool, read `window.__har` back in slices, save it to a file, then `python3 -I tools/refresh.py listings <file>`. HAR blocks plain downloads, so this step needs the browser. If HAR shows a captcha or sign-in, skip this step and say so; never try to get around it.
2. Reviews: `curl -sL https://reviews.birdeye.com/gayathri-ravichandran-realm-real-estate-professional-171628748841113 -o be.html` then `python3 -I tools/refresh.py reviews be.html`.
3. `python3 -I tools/refresh.py check`, look at `git diff --stat`, commit and push to `main` only if something changed.

## Edit page (private Claude artifact)

Aadhav edits text and the photo on a private copy of the site, then asks Claude to publish. Saved edits sit in that artifact's database, collection `edits`, one document per part: `{value, base, at}`.

- `data-edit="..."` in `index.html` marks an editable part. Keep these attributes, and keep the content inside them plain text.
- The brokerage name, license, Texas notices, listings, closed homes and reviews are not editable there on purpose.

When asked to publish the website edits:

1. Read every document in `edits` and save them as `edits.json`: `{"hero-title": {"value": ..., "base": ...}, ...}`. For `portrait`, the value is an asset id: download that asset as a JPEG.
2. Read the wording. Hold back and ask about anything that names a client, or that could break fair housing or Texas advertising rules.
3. `python3 -I tools/apply_edits.py edits.json [--photo new.jpg]`. It changes nothing if an edit is invalid or the site's text moved on since.
4. Run `python3 -I tools/refresh.py check`, look at the page, commit and push to `main`, and confirm the change on https://gramrealty.com.
5. Delete only the `edits` documents that were published, and only if their `at` has not changed since step 1.
6. `python3 -I tools/build_editor.py <folder>` and republish `index.html` and `gayathri.jpg` to the same artifact. Do this after a weekly refresh too, so the edit page shows current listings.
