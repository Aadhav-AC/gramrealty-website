// Run on https://www.har.com/web/gayathrirealtor with Claude in Chrome's javascript_tool:
//   1) paste this whole file; it stores the result in window.__har and returns its length.
//   2) read it back in pieces: window.__har.slice(0, 900), window.__har.slice(900, 1800), ...
// The result is the input for `python3 -I tools/refresh.py listings <file>`.
// Sold homes come out as city, date, size and side only (no street, no price).
await (async () => {
  const soldTab = document.querySelector('a[href="#TOPSOLD"]');
  if (soldTab) { soldTab.click(); await new Promise(r => setTimeout(r, 2500)); }
  const txt = e => (e ? e.textContent.replace(/\s+/g, " ").trim() : "");
  const num = (t, re) => { const m = t.match(re); return m ? m[1] : null; };
  const facts = t => {
    const f = +(num(t, /(\d+) full bath/) || 0), h = +(num(t, /(\d+) half bath/) || 0), s = num(t, /([\d,]+) Sqft/);
    return { beds: +(num(t, /(\d+) beds?/) || 0) || null, baths: f ? String(f + 0.5 * h) : null,
             sqft: s ? +s.replace(/,/g, "") : null, acres: num(t, /([\d.]+) Acres/) };
  };
  const address = body => {
    const el = body.querySelector(".cardv2--portrait__body_address");
    if (!el) return null;
    const [street, city] = el.innerHTML.split(/<br\s*\/?>/i).map(s => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim());
    return city && /, TX \d{5}$/.test(city) ? { street, city } : null;
  };
  // The smallest ancestor that holds exactly one "Represented:" label is this card.
  const sideOf = body => {
    let c = body;
    while (c.parentElement && (txt(c).match(/Represented:/g) || []).length === 0) c = c.parentElement;
    return /Represented:\s*Seller/.test(txt(c)) ? "seller" : "buyer";
  };
  const soldPane = document.getElementById("TOPSOLD");
  const active = {}, sold = [], seenSold = new Set();
  for (const body of document.querySelectorAll(".cardv2--portrait__body")) {
    const ad = address(body);
    if (!ad) continue;
    const t = txt(body);
    if (soldPane && soldPane.contains(body)) {
      const d = t.match(/Sold:\s+(\d{2})\/(\d{2})\/(\d{4})/);
      if (!d || seenSold.has(ad.street + d[0])) continue;
      seenSold.add(ad.street + d[0]);
      const { acres, ...f } = facts(t);
      sold.push({ city: ad.city.split(",")[0].trim(), date: `${d[3]}-${d[1]}-${d[2]}`, ...f, side: sideOf(body) });
      continue;
    }
    const price = txt(body.querySelector(".cardv2--portrait__body_price")).replace(/\s/g, "");
    if (!/^\$[\d,]+$/.test(price)) continue;
    const status = txt(body.querySelector(".cardv2--portrait__body_status"));
    const rent = /Rental|Lease/i.test(t);
    const link = body.closest("a[href*='listing_detail']") || body.querySelector("a[href*='listing_detail']") || body.parentElement.querySelector("a[href*='listing_detail']");
    const item = { status: rent ? "For rent" : "For sale", price: price + (rent ? "/mo" : ""), addr: ad.street, city: ad.city,
      ...facts(t), pending: /Under Contract|Pending/i.test(status), url: link ? "https://www.har.com" + link.getAttribute("href") : null,
      _active: /Active/i.test(status) };
    const prev = active[ad.street];
    if (!prev || (item._active && !prev._active)) active[ad.street] = item;
  }
  sold.sort((a, b) => b.date.localeCompare(a.date));
  window.__har = JSON.stringify({ active: Object.values(active).map(({ _active, ...x }) => x), sold: sold.slice(0, 8) });
  return window.__har.length;
})()
