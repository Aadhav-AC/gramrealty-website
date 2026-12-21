/* Tap-to-edit layer for the private edit page. Edits are saved one document per
   part in the artifact database ("edits"); Claude reads them when asked to publish. */
{
const $ = id => document.getElementById(id);
const LABELS = {announcement:"Announcement bar", serving:"Top line", "hero-title":"Main headline", "hero-intro":"Main introduction", "hero-button":"Main button", "fact-rating":"Rating", "fact-rating-note":"Rating note", "fact-award":"Award", "fact-award-note":"Award note", "kolam-caption":"Kolam caption", "about-1":"About, first paragraph", "about-2":"About, second paragraph", "about-quote":"About quote", phone:"Phone number", email:"Email address", office:"Office address", areas:"Areas served", portrait:"Photo"};
const label = k => LABELS[k] || (k[0].toUpperCase() + k.slice(1)).replace(/-/g, " ").replace(" note", " label").replace(" intro", " introduction");
const clean = s => (s || "").replace(/\s+/g, " ").trim();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const body = document.body, areasBox = document.querySelector('[data-edit-list="areas"]'), img = document.querySelector("[data-edit-photo]");
const parts = {};                                   // key -> elements showing it
document.querySelectorAll("[data-edit]").forEach(e => (parts[e.dataset.edit] ||= []).push(e));
const live = {};                                    // what gramrealty.com says now
for (const k in parts) live[k] = clean(parts[k][0].textContent);
live.areas = [...areasBox.children].map(a => clean(a.textContent));
live.portrait = "current";
const liveSrc = img.getAttribute("src");
const edits = {}, waiting = {}, chain = {}, failed = new Set();
let db = null, assets = null, ready = false, busy = 0;

/* ---- messages ---- */
let toastT;
const toast = m => { $("e-toast").textContent = m; $("e-toast").hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $("e-toast").hidden = true, 4500); };
function status() {
  const s = $("e-status"); s.className = "st" + (failed.size ? " bad" : "");
  s.textContent = !ready ? s.textContent : failed.size ? "Not saved. Check your connection" : busy || Object.keys(waiting).length ? "Saving…" : "All edits saved";
  $("e-changes").textContent = `Changes (${Object.keys(edits).length})`;
}

/* ---- showing values ---- */
function chip(text) { const s = document.createElement("span"); s.className = "area"; s.textContent = text; if (body.classList.contains("e-on")) editable(s, true); return s; }
function show(k) {
  const v = k in edits ? edits[k].value : live[k], changed = k in edits;
  if (k === "portrait") { img.src = changed ? "/_blob/" + encodeURIComponent(v) : liveSrc; return; }
  if (k === "areas") {
    if (areasBox.contains(document.activeElement) && document.activeElement !== add) return;
    areasBox.querySelectorAll(".area").forEach(a => a.remove());
    v.forEach(t => { const c = chip(t); c.classList.toggle("e-changed", !live.areas.includes(t)); add.before(c); });
    return;
  }
  parts[k].forEach(e => { if (e !== document.activeElement && e.textContent !== v) e.textContent = v; e.classList.toggle("e-changed", changed); });
}

/* ---- saving: one write at a time per part ---- */
const valid = (k, v) => k === "phone" ? /^\D*1?\D*(\d\D*){10}$/.test(v) : k === "email" ? /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(v) : k === "areas" ? v.length > 0 : k === "announcement" ? true : !!v;
function change(k, v, now) {
  if (!ready || !valid(k, v)) return;
  if (same(v, live[k])) delete edits[k]; else edits[k] = {value: v, base: live[k]};
  clearTimeout(waiting[k]); waiting[k] = setTimeout(() => write(k), now ? 0 : 600); status();
}
function write(k) {
  clearTimeout(waiting[k]); delete waiting[k]; busy++; status();
  chain[k] = (chain[k] || Promise.resolve()).then(async () => {
    const e = edits[k], doc = db.collection("edits").doc(k);
    try { await (e ? doc.set({value: e.value, base: e.base, at: new Date().toISOString()}) : doc.delete()); failed.delete(k); }
    catch { failed.add(k); }
    busy--; status();
  });
}
const flush = () => Object.keys(waiting).forEach(write);
addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => document.hidden && flush());
addEventListener("online", () => [...failed].forEach(write));

/* ---- tapping and typing ---- */
function editable(e, on) {
  if (!on) { e.removeAttribute("contenteditable"); return; }
  e.setAttribute("contenteditable", "plaintext-only");
  if (e.contentEditable !== "plaintext-only") e.contentEditable = "true";
  e.spellcheck = true;
}
const keyOf = e => e?.classList?.contains("area") ? "areas" : e?.dataset?.edit;
const readAreas = () => [...areasBox.querySelectorAll(".area")].map(a => clean(a.textContent)).filter(Boolean);
const target = e => e.target.closest?.("[data-edit],.area") || null;
document.addEventListener("input", ev => {
  const e = target(ev), k = keyOf(e); if (!k) return;
  if (k === "areas") return change(k, readAreas());
  const v = clean(e.textContent);
  if (valid(k, v)) parts[k].forEach(o => { if (o !== e) o.textContent = v; });
  change(k, v);
});
document.addEventListener("keydown", ev => { if (target(ev) && ev.key === "Enter" && !ev.isComposing) { ev.preventDefault(); ev.target.blur(); } });
document.addEventListener("paste", ev => {
  if (!target(ev)) return;
  ev.preventDefault(); document.execCommand("insertText", false, ev.clipboardData.getData("text/plain").replace(/\s+/g, " "));
});
document.addEventListener("drop", ev => target(ev) && ev.preventDefault());
let before;                                         // the value when typing began, restored if the result is not usable
document.addEventListener("focusin", ev => { const k = keyOf(target(ev)); if (k) before = k in edits ? edits[k].value : live[k]; });
document.addEventListener("focusout", ev => {
  const e = target(ev), k = keyOf(e); if (!k) return;
  const v = k === "areas" ? readAreas() : clean(e.textContent);
  if (!valid(k, v)) change(k, before, true), toast(k === "phone" ? "That phone number needs 10 digits, so I kept the last one." : k === "email" ? "That email address isn't complete, so I kept the last one." : "This part can't be empty, so I kept the last version.");
  if (k in waiting) write(k);
  setTimeout(() => show(k));
});

const LOCKED = [[".listings,#sold-list", "Listings and closed homes update on their own every Monday."], [".reviews,.rev-score", "Reviews update on their own every Monday."], ["footer.site,.brand,.hero-facts", "Brokerage, license and Texas notices are locked because the state requires them. Ask Claude if one is wrong."], ["form.lead", "The contact form isn't editable here. Ask Claude to change it."]];
document.addEventListener("click", ev => {
  if (ev.target.closest(".e-bar,.e-dlg,.e-photo,.e-add")) return;
  const a = ev.target.closest("a,button"), hash = a?.getAttribute("href");
  if (a) ev.preventDefault();
  const on = body.classList.contains("e-on");
  if (on && target(ev)) return;
  if (hash?.startsWith("#") && hash.length > 1) return document.querySelector(hash)?.scrollIntoView();
  if (!on) return;
  if (ev.target === img) return pick();
  const why = LOCKED.find(([s]) => ev.target.closest(s)); if (why) toast(why[1]);
}, true);
document.addEventListener("submit", ev => { ev.preventDefault(); ev.stopImmediatePropagation(); }, true);

const add = Object.assign(document.createElement("button"), {type: "button", className: "e-b e-add", textContent: "Add an area"});
areasBox.append(add);
add.onclick = () => { const c = chip(""); add.before(c); c.focus(); };
const photoBtn = Object.assign(document.createElement("button"), {type: "button", className: "e-b e-photo", textContent: "Change photo"});
img.after(photoBtn); photoBtn.onclick = () => pick();

function mode(on) {
  body.classList.toggle("e-on", on);
  Object.values(parts).flat().concat(...areasBox.querySelectorAll(".area")).forEach(e => editable(e, on));
  parts.announcement[0].hidden = !on && !clean(parts.announcement[0].textContent);
  $("e-tip").hidden = !on; $("e-preview").setAttribute("aria-pressed", String(!on)); $("e-preview").textContent = on ? "Preview" : "Edit";
}
$("e-preview").onclick = () => { document.activeElement?.blur(); if (ready) setTimeout(() => mode(!body.classList.contains("e-on"))); };

/* ---- list of changes ---- */
const node = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
const words = v => Array.isArray(v) ? v.join(", ") : v || "(none)";
function list() {
  const keys = Object.keys(edits); $("e-items").replaceChildren(...keys.map(k => {
    const li = node("li"), undo = node("button", "e-b", "Undo"), e = edits[k]; undo.type = "button";
    undo.setAttribute("aria-label", "Undo " + label(k)); undo.onclick = () => { change(k, live[k], true); show(k); list(); };
    li.append(node("strong", "", label(k)), undo);
    if (k === "portrait") li.append(node("p", "", "New photo"));
    else li.append(node("p", "old", words(live[k])), node("p", "", words(e.value)));
    if (!same(e.base, live[k])) li.append(node("p", "warn", "The website changed after this edit. Check that it still makes sense."));
    return li;
  }));
  $("e-none").hidden = !!keys.length; $("e-send").hidden = $("e-all").hidden = !keys.length; $("e-all").textContent = "Undo everything";
}
$("e-changes").onclick = () => { document.activeElement?.blur(); flush(); setTimeout(() => { list(); $("e-list").showModal(); }); };
$("e-close").onclick = () => $("e-list").close();
$("e-all").onclick = ev => {
  if (ev.target.textContent !== "Tap again to undo all") return ev.target.textContent = "Tap again to undo all";
  Object.keys(edits).forEach(k => { change(k, live[k], true); show(k); }); list();
};
$("e-copy").onclick = async () => { try { await navigator.clipboard.writeText($("e-msg").textContent); $("e-copy").textContent = "Copied"; } catch { $("e-copy").textContent = "Select the text above to copy"; } setTimeout(() => $("e-copy").textContent = "Copy message", 2500); };

/* ---- photo ---- */
const cv = $("e-canvas"), cx = cv.getContext("2d"); let pic = null, px = 0, py = 0, drag = null;
function pick() { if (!assets) return toast("Photos can't be uploaded in this view. Send the photo to Claude instead."); $("e-file").value = ""; $("e-file").click(); }
function draw() {
  const s = Math.max(680 / pic.naturalWidth, 680 / pic.naturalHeight) * $("e-zoom").value, w = pic.naturalWidth * s, h = pic.naturalHeight * s;
  px = Math.min(0, Math.max(680 - w, px)); py = Math.min(0, Math.max(680 - h, py));
  cx.fillStyle = "#fff"; cx.fillRect(0, 0, 680, 680); cx.drawImage(pic, px, py, w, h);
}
$("e-file").onchange = async () => {
  const f = $("e-file").files[0]; if (!f) return;
  const i = new Image(); i.src = URL.createObjectURL(f);
  try { await i.decode(); } catch { return toast("That file couldn't be opened as a photo. Try a JPEG or PNG."); }
  pic = i; $("e-zoom").value = 1;
  const s = Math.max(680 / i.naturalWidth, 680 / i.naturalHeight); px = (680 - i.naturalWidth * s) / 2; py = (680 - i.naturalHeight * s) / 3;
  draw(); $("e-photo").showModal();
};
let zoomWas = 1;
$("e-zoom").oninput = () => { const z = +$("e-zoom").value; px = 340 - (340 - px) * z / zoomWas; py = 340 - (340 - py) * z / zoomWas; zoomWas = z; draw(); };
cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); drag = [e.clientX, e.clientY, px, py]; };
cv.onpointermove = e => { if (!drag) return; const r = 680 / cv.clientWidth; px = drag[2] + (e.clientX - drag[0]) * r; py = drag[3] + (e.clientY - drag[1]) * r; draw(); };
cv.onpointerup = cv.onpointercancel = () => drag = null;
$("e-photo").addEventListener("close", () => { zoomWas = 1; pic && URL.revokeObjectURL(pic.src); });
$("e-cancel").onclick = () => $("e-photo").close();
$("e-use").onclick = async () => {
  const b = $("e-use"); b.disabled = true; b.textContent = "Uploading…";
  try {
    const blob = await new Promise(r => cv.toBlob(r, "image/jpeg", .88)), a = await assets.upload(blob);
    change("portrait", a.id, true); show("portrait"); $("e-photo").close();
  } catch { toast("The photo didn't upload. Try again."); }
  b.disabled = false; b.textContent = "Use this photo";
};

/* ---- start ---- */
const stop = m => { if (!ready) { $("e-status").textContent = m; $("e-status").className = "st bad"; } };
const slow = setTimeout(() => stop("Can't reach saved edits. Reload to try again"), 15000);
(async () => {
  db = await window.claude?.use("db"); 
  if (!db) { clearTimeout(slow); return stop("Open this page while signed in to Claude to edit"); }
  window.claude.use("assets").then(a => assets = a);
  db.collection("edits").onSnapshot(snap => {
    if (!ready && snap.metadata?.fromCache) return;
    const seen = {};
    snap.docs.forEach(d => { const v = d.data(); if (d.id in live && !same(v.value, live[d.id])) seen[d.id] = {value: v.value, base: v.base}; });
    for (const k in live) {
      if (k in waiting || failed.has(k) || busy) continue;
      if (seen[k]) edits[k] = seen[k]; else delete edits[k];
      show(k);
    }
    if (!ready) { ready = true; clearTimeout(slow); mode(true); }
    status();
  }, () => stop("Can't reach saved edits. Reload to try again"));
})();
}
