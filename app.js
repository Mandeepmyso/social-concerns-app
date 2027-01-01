"use strict";
// The Social Concerns Project: a reader for urconcern.blogspot.com
{
const BLOG = "https://urconcern.blogspot.com";
const CHANNEL = "https://www.youtube.com/@TheSocialConcernsProject";
const DEMO = window.SC_DEMO || null;            // only the preview copy has this
const APP = "https://mandeepmyso.github.io/social-concerns-app/";
const SOCIAL = [                               // shown at the foot of the page, in this order
  ["YouTube", CHANNEL + "?sub_confirmation=1"],
  ["Facebook", "https://www.facebook.com/share/1E7wmZVdS3/"],
  ["Instagram", "https://www.instagram.com/socialconcernz"],
  ["TikTok", "https://www.tiktok.com/@social.concerns.g"],
];
const PAGE = 20;
const COUNTER = "socialconcerns";                       // the name chosen at goatcounter.com; empty = no counting
// Topic -> words looked up in the full text of the articles
const TOPICS = [
  ["iran", "ਇਰਾਨ", "ਇਰਾਨ"], ["ukraine", "ਯੂਕਰੇਨ", "ਯੂਕਰੇਨ"], ["palestine", "ਫ਼ਲਸਤੀਨ", "ਗਾਜ਼ਾ"],
  ["cuba", "ਕਿਊਬਾ", "ਕਿਊਬਾ"], ["punjab", "ਪੰਜਾਬ", "ਪੰਜਾਬ"], ["farmers", "ਕਿਸਾਨ", "ਕਿਸਾਨ"],
  ["workers", "ਮਜ਼ਦੂਰ", "ਮਜ਼ਦੂਰ"], ["students", "ਵਿਦਿਆਰਥੀ", "ਵਿਦਿਆਰਥੀ"], ["literature", "ਸਾਹਿਤ", "ਸਾਹਿਤ"],
];
const MONTHS = "ਜਨਵਰੀ ਫ਼ਰਵਰੀ ਮਾਰਚ ਅਪ੍ਰੈਲ ਮਈ ਜੂਨ ਜੁਲਾਈ ਅਗਸਤ ਸਤੰਬਰ ਅਕਤੂਬਰ ਨਵੰਬਰ ਦਸੰਬਰ".split(" ");
const $ = id => document.getElementById(id);
const main = $("main");
/* Page and code from different versions: fetch the page afresh, once, instead of staying blank. */
addEventListener("error", async e => {
  if (!/app\.js/.test(e.filename || "") || main.childElementCount) return;
  try { if (sessionStorage.getItem("sc-fixed")) return; sessionStorage.setItem("sc-fixed", 1); } catch { return; }
  await Promise.allSettled(["./", "app.js", "styles.css"].map(f => fetch(f, { cache: "reload" })));
  location.reload();
});
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const day = iso => { const [y, m, d] = iso.slice(0, 10).split("-"); return `${+d} ${MONTHS[m - 1]} ${y}`; };
const norm = s => s.normalize("NFC").replace(/\u0A3C/g, "").replace(/[\u0A59-\u0A5E\u0A33\u0A36]/g, c => c.normalize("NFD")[0]).toLowerCase();

/* ---------- storage: IndexedDB, falling back to memory ---------- */
const mem = new Map();
const db = new Promise(ok => {
  setTimeout(() => ok(null), 1500);           // some in-app browsers never answer: read on without storage
  try {
    const r = indexedDB.open("social-concerns", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("posts"); r.result.createObjectStore("kv"); };
    r.onsuccess = () => ok(r.result); r.onerror = () => ok(null);
  } catch { ok(null); }
});
const tx = async (store, mode, fn) => {
  const d = await db; if (!d) return undefined;
  return new Promise(ok => { const q = fn(d.transaction(store, mode).objectStore(store)); q.onsuccess = () => ok(q.result); q.onerror = () => ok(undefined); });
};
const get = async (st, k) => (await tx(st, "readonly", s => s.get(k))) ?? mem.get(st + k);
const put = (st, k, v) => { mem.set(st + k, v); return tx(st, "readwrite", s => s.put(v, k)); };
const pref = { get(k, d) { try { return localStorage.getItem("sc-" + k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem("sc-" + k, v); } catch {} } };

/* ---------- Blogger feed. It sends no CORS header, so it is read as JSONP ---------- */
let n = 0;
const jsonp = path => new Promise((ok, no) => {
  const cb = "scFeed" + (++n), s = document.createElement("script");
  const done = () => { clearTimeout(t); s.remove(); window[cb] = () => {}; };
  const t = setTimeout(() => { done(); no(new Error("timeout")); }, 15000);
  window[cb] = d => { done(); ok(d); };
  s.onerror = () => { done(); no(new Error("offline")); };
  s.src = `${BLOG}/feeds/posts/${path}${path.includes("?") ? "&" : "?"}alt=json-in-script&callback=${cb}`;
  document.head.append(s);
});
const entry = e => ({
  id: e.id.$t.split("post-")[1],
  title: e.title.$t.trim() || "ਬਿਨਾਂ ਸਿਰਲੇਖ",
  date: e.published.$t,
  url: (e.link.find(l => l.rel === "alternate") || {}).href || BLOG,
  thumb: e.media$thumbnail ? e.media$thumbnail.url.replace(/^http:/, "https:") : "",
  text: (e.summary ? e.summary.$t : "").replace(/\s+/g, " ").trim(),
  html: e.content ? e.content.$t : undefined,
});
const img = (u, size) => DEMO ? u : u.replace(/\/(s\d+[^/]*|w\d+-h\d+[^/]*)\/(?=[^/]*$)/, `/${size}/`);
async function list(start, q) {
  if (DEMO) {
    const k = q && norm(q), all = DEMO.posts.filter(p => !k || norm(p.title + " " + p.html.replace(/<[^>]*>/g, " ")).includes(k));
    return { items: all.slice(start - 1, start - 1 + PAGE), next: all.length >= start + PAGE ? start + PAGE : 0 };
  }
  const f = (await jsonp(`summary?start-index=${start}&max-results=${PAGE}${q ? "&q=" + encodeURIComponent(q) : ""}`)).feed;
  const items = (f.entry || []).map(entry);
  return { items, next: items.length && (f.link || []).some(l => l.rel === "next") ? start + PAGE : 0 };
}
async function post(id) {
  if (DEMO) return DEMO.posts.find(p => p.id === id);
  const have = await get("posts", id);
  const fresh = jsonp("default/" + id).then(async d => {
    const p = { ...entry(d.entry), saved: (await get("posts", id))?.saved || 0, seen: Date.now() };
    await put("posts", id, p); return p;
  });
  if (have?.html) { fresh.catch(() => {}); return have; }
  return fresh;
}

/* ---------- turn Blogger's markup into clean paragraphs; nothing else gets through ---------- */
function clean(html) {
  const doc = new DOMParser().parseFromString(html, "text/html"), out = [];
  let line = "", br = 0;
  const flush = (tag = "p") => { const t = line.replace(/^(\s|<br>|&nbsp;)+|(\s|<br>|&nbsp;)+$/g, ""); if (t.replace(/<[^>]*>/g, "").trim()) out.push(`<${tag}>${t}</${tag}>`); line = ""; br = 0; };
  const pic = (el, cap) => { const src = (el.getAttribute("src") || "").replace(/^http:/, "https:").replace(/^\/\//, "https://");
    if (!DEMO && !/^https:\/\//.test(src)) return; flush();
    out.push(`<figure><img src="${esc(img(src, "w1000"))}" alt="${esc(el.alt || cap || "")}" loading="lazy">${cap ? `<figcaption>${esc(cap)}</figcaption>` : ""}</figure>`); };
  const inline = { B: "b", STRONG: "b", I: "i", EM: "i", U: "u" };
  const walk = node => { for (const c of node.childNodes) {
    if (c.nodeType === 3) { if (c.data.trim()) br = 0; line += esc(c.data.replace(/\s+/g, " ")); continue; }
    if (c.nodeType !== 1) continue;
    const T = c.tagName;
    if (/^(SCRIPT|STYLE|OBJECT|FORM|BUTTON|NOSCRIPT|SVG|TEMPLATE)$/i.test(T)) continue;
    if (T === "BR") { if (++br > 1) flush(); else line += "<br>"; }
    else if (T === "IMG") pic(c, "");
    else if (T === "TABLE" && c.querySelector("img")) c.querySelectorAll("img").forEach((i, x) => pic(i, x ? "" : (c.querySelector(".tr-caption") || {}).textContent?.trim()));
    else if (T === "IFRAME") { const v = /youtube[^/]*\/embed\/([\w-]{11})/.exec(c.src || ""); if (v) { flush(); out.push(`<p><a href="https://youtu.be/${v[1]}" target="_blank" rel="noopener">ਵੀਡੀਓ ਦੇਖੋ</a></p>`); } }
    else if (inline[T]) { if (c.querySelector("img,p,div,table")) walk(c); else { line += `<${inline[T]}>`; walk(c); line += `</${inline[T]}>`; } }
    else if (T === "A") { const h = c.getAttribute("href") || ""; if (c.querySelector("img") || !/^https?:\/\//.test(h)) walk(c); else line += `<a href="${esc(h)}" target="_blank" rel="noopener">${esc(c.textContent)}</a>`; }
    else if (/^H[1-6]$/.test(T)) { flush(); if (c.querySelector("img")) walk(c); else line = esc(c.textContent); flush("h2"); }
    else if (T === "BLOCKQUOTE") { flush(); line = esc(c.textContent.trim()); flush("blockquote"); }
    else if (T === "LI") { flush(); line = "• "; walk(c); flush(); }
    else if (/^(P|DIV|UL|OL|TR|TABLE|TBODY|SECTION|ARTICLE|CENTER)$/.test(T)) { flush(); walk(c); flush(); }
    else walk(c);
  } };
  walk(doc.body); flush();
  return out.join("");
}

/* ---------- pieces ---------- */
const row = p => `<li><a href="#a-${esc(p.id)}"><div><h3>${esc(p.title)}</h3><span class="meta">${day(p.date)}</span></div>${p.thumb ? `<img src="${esc(img(p.thumb, "w240-h240-c"))}" alt="" loading="lazy">` : `<span class="noimg" aria-hidden="true">ਲ</span>`}</a></li>`;
const chips = on => `<nav class="chips" aria-label="ਵਿਸ਼ੇ"><a href="#home"${on ? "" : ' aria-current="true"'}>ਸਾਰੇ</a>${TOPICS.map(([k, t]) => `<a href="#t-${k}"${on === k ? ' aria-current="true"' : ""}>${t}</a>`).join("")}</nav>`;
const foot = () => `<footer><img src="icons/logo.png" alt="The Social Concerns Project" loading="lazy"><p>ਲੋਕਾਂ ਦੀ ਆਵਾਜ਼</p><nav aria-label="ਸਾਡੇ ਨਾਲ ਜੁੜੋ"><h2>ਸਾਡੇ ਨਾਲ ਜੁੜੋ</h2>${SOCIAL.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener" data-social="${n}">${n}</a>`).join("")}</nav></footer>`;
const wait = '<div class="load"></div>'.repeat(4);
const fail = 'ਇੰਟਰਨੈੱਟ ਨਹੀਂ ਚੱਲ ਰਿਹਾ। ਕਨੈਕਸ਼ਨ ਦੇਖੋ ਤੇ ਦੁਬਾਰਾ ਕੋਸ਼ਿਸ਼ ਕਰੋ।';
const retry = '<button class="btn" data-act="retry">ਦੁਬਾਰਾ ਕੋਸ਼ਿਸ਼ ਕਰੋ</button>';
let toastT; const toast = t => { $("toast").textContent = t; $("toast").classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => $("toast").classList.remove("on"), 2200); };

/* fills <ul> with a feed and a "more" button; `live` says the view is still open */
async function feed(ul, { q = "", skip = 0, first, live }) {
  const add = r => {
    ul.insertAdjacentHTML("beforeend", r.items.slice(skip).map(row).join("")); skip = 0;
    if (!r.next) return;
    const b = document.createElement("button"); b.className = "btn more"; b.textContent = "ਹੋਰ ਲੇਖ";
    b.onclick = async () => { b.disabled = true; b.textContent = "ਆ ਰਹੇ ਹਨ…"; try { const m = await list(r.next, q); if (!live()) return; b.remove(); add(m); } catch { b.disabled = false; b.textContent = "ਹੋਰ ਲੇਖ"; toast("ਇੰਟਰਨੈੱਟ ਨਹੀਂ ਚੱਲ ਰਿਹਾ"); } };
    ul.after(b);
  };
  const r = first || await list(1, q);
  if (live()) add(r);
  return r;
}

/* ---------- sharing and related articles ---------- */
const INVITE = `📱 ਹੋਰ ਲੇਖ ਤੇ ਵੀਡੀਓ ਸਾਡੀ ਮੁਫ਼ਤ ਐਪ 'ਤੇ: ${APP}`;
const message = p => `${p.title}\n${p.url}\n\n${INVITE}`;      // article link first, so its picture is the preview
/* Instagram and TikTok take no links from web pages; they are reached through the phone's own share list */
function shareBox(p, heading = "ਲੇਖ ਸਾਂਝਾ ਕਰੋ") {
  const u = encodeURIComponent(p.url), t = encodeURIComponent(p.title);
  const to = [["WhatsApp", "https://wa.me/?text=" + encodeURIComponent(message(p))], ["Facebook", "https://www.facebook.com/sharer/sharer.php?u=" + u],
    ["Telegram", `https://t.me/share/url?url=${u}&text=${t}`], ["X", `https://twitter.com/intent/tweet?url=${u}&text=${t}`]];
  return `<section class="share" aria-labelledby="sh"><h2 id="sh">${heading}</h2>${to.map(([n, h]) => `<a class="btn" href="${esc(h)}" target="_blank" rel="noopener" data-share="${n}">${n}</a>`).join("")}<button class="btn main" data-act="copy">ਲਿੰਕ ਕਾਪੀ ਕਰੋ</button>${navigator.share && !DEMO ? '<button class="btn" data-act="share">ਹੋਰ ਐਪਾਂ…</button>' : ""}</section>`;
}
/* share, copy and count clicks inside a share box; true when the click was one of its buttons */
async function shareClick(e, p) {
  const via = e.target.closest("[data-share]"), act = e.target.closest("[data-act]")?.dataset.act;
  if (via) { count("share-" + via.dataset.share.toLowerCase(), "Shared on " + via.dataset.share, true); return true; }
  if (act === "copy" && p) { const ok = await copy(p.url); if (ok) count("share-copy", "Copied a link", true); toast(ok ? "ਲਿੰਕ ਕਾਪੀ ਹੋ ਗਿਆ" : "ਲਿੰਕ ਕਾਪੀ ਨਹੀਂ ਹੋਇਆ"); return true; }
  if (act === "share" && p) { try { await navigator.share({ title: p.title, text: p.title + "\n" + INVITE, url: p.url }); } catch {} return true; }
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const a = document.createElement("textarea"); a.value = text; a.style.cssText = "position:fixed;opacity:0"; document.body.append(a); a.select();
  const ok = document.execCommand("copy"); a.remove(); return ok;
}
/* the topic named most often in the article; a mention in the title counts for ten */
function topicOf(p) {
  const title = norm(p.title), text = norm(p.html.replace(/<[^>]*>/g, " ")), times = (t, w) => t.split(w).length - 1;
  const [n, t] = TOPICS.map(t => [times(title, norm(t[2])) * 10 + times(text, norm(t[2])), t]).sort((a, b) => b[0] - a[0])[0];
  return n >= 5 ? t : null;                 // fewer is only a passing mention
}
async function related(p, live) {
  const t = topicOf(p), box = $("related");
  let items = t ? (await list(1, t[2])).items.filter(x => x.id !== p.id) : [], same = items.length > 2;
  if (same) { const w = norm(t[2]), named = x => norm(x.title).includes(w); items.sort((a, b) => named(b) - named(a)); }   // topic in the title first
  if (!same) items = (await list(1)).items.filter(x => x.id !== p.id);
  if (!live() || !items.length) return;
  box.innerHTML = `<h2>${same ? t[1] + " ਬਾਰੇ ਹੋਰ ਲੇਖ" : "ਹੋਰ ਨਵੇਂ ਲੇਖ"}</h2><ul class="list">${items.slice(0, 3).map(row).join("")}</ul>${same ? `<a class="btn" href="#t-${t[0]}">ਇਸ ਵਿਸ਼ੇ ਦੇ ਸਾਰੇ ਲੇਖ</a>` : ""}`;
}

/* ---------- read aloud ----------
   Uses the phone's own Punjabi voice. iPhones often have none, so the text is then
   respelled in Devanagari and read by the Hindi voice, which says Punjabi words understandably. */
const speech = window.speechSynthesis;
const HARD = { "ਖ": "ਕ", "ਘ": "ਗ", "ਛ": "ਚ", "ਝ": "ਜ", "ਠ": "ਟ", "ਢ": "ਡ", "ਥ": "ਤ", "ਧ": "ਦ", "ਫ": "ਪ", "ਭ": "ਬ" };
const devanagari = t => t
  .replace(/\u0A38\u0A3C/g, "\u0A36").replace(/\u0A32\u0A3C/g, "\u0A33").replace(/ੴ/g, "ਇਕ ਓਂਕਾਰ")
  .replace(/\u0A71([\u0A15-\u0A39])/g, (_, c) => (HARD[c] || c) + "\u0A4D" + c)
  .replace(/\u0A71/g, "").replace(/\u0A70/g, "\u0A02").replace(/\u0A75/g, "\u0A4D\u0A2F")
  .replace(/[\u0A01-\u0A6F]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x100));
const pickVoice = async () => {
  const find = () => { const v = speech.getVoices(), l = x => x.lang.replace("_", "-").toLowerCase();
    return v.find(x => /^pa(?!-(pk|arab))/.test(l(x))) || v.find(x => /^hi/.test(l(x))); };
  for (let i = 0; i < 10 && !speech.getVoices().length; i++) await new Promise(ok => setTimeout(ok, 100));
  return find();
};
const pieces = t => (t.match(/[^।?!\n]+[।?!]*/g) || []).flatMap(x => { const o = []; let c = "";
  for (const w of x.trim().split(/\s+/)) { if ((c + w).length > 180) { o.push(c); c = ""; } c += w + " "; } o.push(c); return o; }).map(x => x.trim()).filter(x => /[\p{L}\p{N}]/u.test(x));
let talk = null;
function hush() { if (!talk) return; talk.run++; talk = null; speech.cancel(); $("player").hidden = true; document.querySelectorAll(".now").forEach(x => x.classList.remove("now")); }
function say(i) {
  const t = talk; if (!t) return;
  const run = ++t.run; speech.cancel(); t.at = Math.max(0, i);
  if (i >= t.parts.length) return hush();
  const { el, text } = t.parts[t.at];
  document.querySelectorAll(".now").forEach(x => x !== el && x.classList.remove("now"));
  if (!el.classList.contains("now")) { el.classList.add("now"); el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
  const u = t.u = new SpeechSynthesisUtterance(t.hindi ? devanagari(text) : text);
  u.voice = t.voice; u.lang = t.voice.lang; u.rate = t.rate;
  u.onend = () => { if (talk === t && t.run === run) say(t.at + 1); };
  u.onerror = e => { if (talk === t && t.run === run && !/cancel|interrupt/.test(e.error)) { hush(); toast("ਆਵਾਜ਼ ਨਹੀਂ ਚੱਲ ਸਕੀ। ਦੁਬਾਰਾ ਦਬਾਓ।"); } };
  t.on = true; speech.speak(u); playerLook();
}
const playerLook = () => { $("pp").textContent = talk.on ? "ਰੋਕੋ" : "ਚਲਾਓ"; $("rate").textContent = talk.rate + "×"; };
async function listen() {
  if (talk) return hush();
  if (!speech) return toast("ਇਹ ਬ੍ਰਾਊਜ਼ਰ ਲੇਖ ਪੜ੍ਹ ਕੇ ਨਹੀਂ ਸੁਣਾ ਸਕਦਾ");
  const id = current.id, voice = speech.getVoices().length ? await pickVoice() : (speech.speak(new SpeechSynthesisUtterance("")), await pickVoice());
  if (current?.id !== id || talk) return;
  if (!voice) return toast("ਤੁਹਾਡੇ ਫ਼ੋਨ ਵਿੱਚ ਪੰਜਾਬੀ ਜਾਂ ਹਿੰਦੀ ਆਵਾਜ਼ ਨਹੀਂ ਮਿਲੀ");
  const parts = [...main.querySelectorAll("article h1,.body>p,.body>h2,.body>blockquote")].flatMap(el => pieces(el.innerText).map(text => ({ el, text })));
  talk = { parts, voice, hindi: /^hi/i.test(voice.lang), at: 0, run: 0, rate: +pref.get("rate", 1) || 1, on: true };
  $("player").hidden = false; say(0); count("listen", "Listened to an article", true);
}
$("pp").onclick = () => { if (!talk) return; if (talk.on) { talk.run++; talk.on = false; speech.cancel(); playerLook(); } else say(talk.at); };
const hop = d => { if (!talk) return; const p = talk.parts, el = p[talk.at].el; let i = talk.at;
  if (d > 0) { while (i < p.length && p[i].el === el) i++; if (i >= p.length) return; }
  else { i = p.findIndex(x => x.el === el); if (i > 0) i = p.findIndex(x => x.el === p[i - 1].el); }
  say(i); };
$("prevp").onclick = () => hop(-1); $("nextp").onclick = () => hop(1); $("stop").onclick = hush;
$("rate").onclick = () => { if (!talk) return; const R = [0.8, 1, 1.2, 1.5]; talk.rate = R[(R.indexOf(talk.rate) + 1) % 4]; pref.set("rate", talk.rate); talk.on ? say(talk.at) : playerLook(); };
addEventListener("pagehide", hush);

/* ---------- visitor count (GoatCounter: no cookies, no names) ---------- */
function count(path, title, event) {
  if (!COUNTER || DEMO || /^(localhost|127\.)/.test(location.hostname) && !window.SC_COUNT_TEST) return;
  const q = new URLSearchParams({ p: path, t: title, r: event ? "" : document.referrer, s: screen.width, rnd: Math.random().toString(36).slice(2) });
  if (event) q.set("e", "true");
  new Image().src = `https://${COUNTER}.goatcounter.com/count?${q}`;
}

/* ---------- views ---------- */
const views = {
  async home(_, live) {
    const load = f => DEMO ? [] : fetch(f).then(r => r.ok ? r.json() : []).catch(() => []);
    const [best, books] = await Promise.all([load("data/start.json"), load("data/books.json")]);
    if (!live()) return;
    const start = best.length ? `<section class="wrap start"><h2>ਇੱਥੋਂ ਸ਼ੁਰੂ ਕਰੋ</h2><ul>${best.map(x => `<li><a href="#a-${esc(x.id)}"><img src="${esc(img(x.thumb, "w480-h270-c"))}" alt="" loading="lazy"><b>${esc(x.topic)}</b><h3>${esc(x.title)}</h3></a></li>`).join("")}</ul></section>` : "";
    const shelf = books.length ? `<section class="wrap start books"><div class="bar"><h2>ਸਾਡੀਆਂ ਕਿਤਾਬਾਂ</h2><button class="ic" data-slide="-1" aria-label="ਪਿਛਲੀਆਂ ਕਿਤਾਬਾਂ">${pic("M15 4l-8 8 8 8")}</button><button class="ic" data-slide="1" aria-label="ਅਗਲੀਆਂ ਕਿਤਾਬਾਂ">${pic("M9 4l8 8-8 8")}</button></div><ul>${books.map(x => `<li><button data-book><img src="${esc(x.cover)}" alt="" loading="lazy"><h3>${esc(x.title)}</h3><span class="meta">${esc(x.by)}</span></button></li>`).join("")}</ul></section>` : "";
    const paint = r => {
      const p = r.items[0];
      main.innerHTML = `<a class="lead" href="#a-${esc(p.id)}">${p.thumb ? `<img src="${esc(img(p.thumb, "w1000"))}" alt="">` : ""}<div><span class="tag">ਨਵਾਂ ਲੇਖ</span><h2>${esc(p.title)}</h2><p>${esc(p.text.slice(0, 130).replace(/\s\S*$/, ""))}…</p><p class="meta">${day(p.date)}</p></div></a>${start}${shelf}${chips()}<div class="wrap"><ul class="list"></ul></div>${foot()}`;
      feed(main.querySelector(".list"), { skip: 1, first: r, live });
    };
    const old = DEMO ? null : await get("kv", "home");
    if (!live()) return;
    if (old) paint(old); else main.innerHTML = `<div class="wrap">${wait}</div>`;
    const fresh = await list(1).catch(() => null);
    if (!live()) return;
    if (!fresh) { if (!old) throw 0; return; }
    if (!DEMO) put("kv", "home", fresh);
    if (!old || old.items[0]?.id !== fresh.items[0].id || old.items[0].title !== fresh.items[0].title) paint(fresh);
  },
  async topic(k, live) {
    const t = TOPICS.find(x => x[0] === k); if (!t) { location.hash = "home"; return; }
    main.innerHTML = `${chips(k)}<div class="wrap page" style="padding-top:4px"><h1>${t[1]}</h1><ul class="list"></ul><div id="wait">${wait}</div></div>`;
    main.querySelector("[aria-current]").scrollIntoView({ inline: "center", block: "nearest" });
    const r = await feed(main.querySelector(".list"), { q: t[2], live });
    if (live()) $("wait").innerHTML = r.items.length ? "" : '<p class="note">ਇਸ ਵਿਸ਼ੇ \'ਤੇ ਲੇਖ ਨਹੀਂ ਮਿਲਿਆ।</p>';
  },
  search(_, live) {
    main.innerHTML = `<div class="wrap page"><h1>ਲੇਖ ਲੱਭੋ</h1><form role="search"><input id="q" type="search" aria-label="ਕੀ ਲੱਭਣਾ ਹੈ" placeholder="ਜਿਵੇਂ: ਮਹਿੰਗਾਈ" enterkeyhint="search"><button class="btn main">ਲੱਭੋ</button></form><div id="res"></div></div>`;
    let run = 0; const box = $("res"), input = $("q");
    const go = async () => {
      const q = input.value.trim(), me = ++run; lastQ = q; if (!q) { box.innerHTML = ""; return; }
      box.innerHTML = wait; const now = () => live() && me === run;
      try { const first = await list(1, q); if (!now()) return;
        if (!first.items.length) { box.innerHTML = `<div class="note"><p>“${esc(q)}” ਲਈ ਕੋਈ ਲੇਖ ਨਹੀਂ ਮਿਲਿਆ। ਕੋਈ ਹੋਰ ਸ਼ਬਦ ਵਰਤ ਕੇ ਦੇਖੋ।</p></div>`; return; }
        box.innerHTML = '<ul class="list"></ul>'; feed(box.firstChild, { q, first, live: now });
      } catch { if (now()) box.innerHTML = `<div class="note"><p>${fail}</p></div>`; }
    };
    main.querySelector("form").onsubmit = e => { e.preventDefault(); input.blur(); go(); };
    if (lastQ) { input.value = lastQ; go(); }
  },
  async article(id, live) {
    main.innerHTML = `<article>${wait}</article>`;
    const p = await post(id); if (!live()) return;
    if (!p) throw 0;
    const saved = DEMO ? demoSaved.has(id) : p.saved;
    const body = clean(p.html), mins = Math.max(1, Math.round(body.replace(/<[^>]*>/g, "").length / 900));
    document.title = p.title;
    main.innerHTML = `<article><h1>${esc(p.title)}</h1><p class="meta">${day(p.date)} · ${mins} ਮਿੰਟ ਦਾ ਲੇਖ</p><div class="acts">${speech ? '<button class="btn main" data-act="listen">ਸੁਣੋ</button>' : ""}<button class="btn ${saved ? "saved" : ""}" data-act="save" aria-pressed="${!!saved}">${saved ? "ਸਾਂਭਿਆ ਹੋਇਆ" : "ਸਾਂਭੋ"}</button><a class="btn" href="https://wa.me/?text=${encodeURIComponent(message(p))}" target="_blank" rel="noopener">WhatsApp</a>${navigator.share && !DEMO ? '<button class="btn" data-act="share">ਸਾਂਝਾ ਕਰੋ</button>' : ""}</div><div class="body">${body}</div>${shareBox(p)}<div class="acts"><a class="btn" href="${esc(p.url)}" target="_blank" rel="noopener">ਬਲੌਗ 'ਤੇ ਟਿੱਪਣੀ ਕਰੋ</a><a class="btn" href="${CHANNEL}?sub_confirmation=1" target="_blank" rel="noopener">YouTube ਚੈਨਲ ਸਬਸਕ੍ਰਾਈਬ ਕਰੋ</a></div></article><section id="related" class="wrap"></section>${foot()}`;
    current = p;
    count("/article/" + id, p.title);
    related(p, live).catch(() => {});          // offline: simply not shown
  },
  async saved(_, live) {
    const all = DEMO ? DEMO.posts.filter(p => demoSaved.has(p.id)) : ((await tx("posts", "readonly", s => s.getAll())) || []).filter(p => p.saved).sort((a, b) => b.saved - a.saved);
    if (!live()) return;
    main.innerHTML = `<div class="wrap page"><h1>ਸਾਂਭੇ ਹੋਏ ਲੇਖ</h1>${all.length ? `<p class="meta">ਇਹ ਲੇਖ ਇੰਟਰਨੈੱਟ ਤੋਂ ਬਿਨਾਂ ਵੀ ਖੁੱਲ੍ਹਣਗੇ।</p><ul class="list">${all.map(row).join("")}</ul>` : `<div class="note"><p>ਅਜੇ ਕੋਈ ਲੇਖ ਨਹੀਂ ਸਾਂਭਿਆ।<br>ਲੇਖ ਖੋਲ੍ਹ ਕੇ “ਸਾਂਭੋ” ਦਬਾਓ, ਫਿਰ ਉਹ ਇੰਟਰਨੈੱਟ ਤੋਂ ਬਿਨਾਂ ਵੀ ਪੜ੍ਹ ਸਕੋਗੇ।</p><a class="btn" href="#home">ਲੇਖ ਦੇਖੋ</a></div>`}</div>`;
  },
  async videos(_, live) {
    main.innerHTML = `<div class="wrap page"><h1>ਵੀਡੀਓ</h1>${wait}</div>`;
    const v = DEMO ? DEMO.videos : await fetch("data/videos.json").then(r => { if (!r.ok) throw 0; return r.json(); });
    if (!live()) return;
    const link = x => `https://${x.short ? "www.youtube.com/shorts/" : "youtu.be/"}${x.id}`;
    const card = x => `<li><a href="${esc(link(x))}" target="_blank" rel="noopener"><img src="${esc(x.thumb || `https://i.ytimg.com/vi/${x.id}/${x.short ? "oardefault" : "mqdefault"}.jpg`)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='https://i.ytimg.com/vi/${esc(x.id)}/hqdefault.jpg'"><h3>${esc(x.title)}</h3><span class="meta">${day(x.date)}</span></a><button class="btn vs" data-video="${esc(link(x))}" data-title="${esc(x.title)}" aria-label="ਸਾਂਝੀ ਕਰੋ: ${esc(x.title)}">ਸਾਂਝੀ ਕਰੋ</button></li>`;
    const L = v.filter(x => !x.short), Sh = v.filter(x => x.short);
    main.innerHTML = `<div class="wrap page"><h1>ਵੀਡੀਓ</h1><ul class="vids">${L.map(card).join("")}</ul>${Sh.length ? `<h2>ਛੋਟੀਆਂ ਵੀਡੀਓ</h2><ul class="shorts">${Sh.map(card).join("")}</ul>` : ""}<a class="btn main more" style="text-align:center;width:max-content" href="${CHANNEL}" target="_blank" rel="noopener">YouTube 'ਤੇ ਸਾਰੀਆਂ ਦੇਖੋ</a></div>${foot()}`;
  },
};
let current = null, lastQ = "", turn = 0, prev = "", moved = false;
const demoSaved = new Set(), scrolls = {};

async function route() {
  const h = location.hash.slice(1) || "home", me = ++turn, live = () => me === turn;
  const m = /^(a|t)-(.+)$/.exec(h);
  const [name, arg] = m ? [m[1] === "a" ? "article" : "topic", m[2]] : [Object.prototype.hasOwnProperty.call(views, h) && h !== "article" && h !== "topic" ? h : "home", ""];
  if (prev && prev !== h) moved = true;
  hush(); prev = h; current = null; document.title = "The Social Concerns Project";
  $("back").hidden = name !== "article";
  document.querySelectorAll("#tabs a").forEach(a => a.getAttribute("href") === "#" + (name === "topic" ? "home" : name) ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  if (name !== "article") count("/" + (name === "topic" ? "topic/" + arg : name), name === "topic" ? "Topic: " + arg : "Page: " + name);
  try { await views[name](arg, live); }
  catch (e) { if (live()) main.innerHTML = `<div class="wrap note"><p>${fail}</p><p>${retry}</p></div>`; }
  if (live()) scrollTo(0, name === "article" ? 0 : scrolls[h] || 0);
}
addEventListener("scroll", () => { if (prev && !prev.startsWith("a-") && main.childElementCount) scrolls[prev] = scrollY; }, { passive: true });
addEventListener("hashchange", route);
$("back").onclick = () => moved ? history.back() : (location.hash = "home");
$("brand").onclick = $("tabs").onclick = e => { const a = e.target.closest("a"); if (a) { delete scrolls[a.hash.slice(1)]; if (a.hash === (location.hash || "#home")) scrollTo(0, 0); } };

let clipShared = null;
function openShare(v) { clipShared = v; $("vbox").innerHTML = `<p>${esc(v.title)}</p>` + shareBox(v, "ਵੀਡੀਓ ਸਾਂਝੀ ਕਰੋ"); $("vshare").showModal(); }
/* also in index.html; a phone can hold a saved page older than this file, or the reverse */
if (!$("vshare")) document.body.insertAdjacentHTML("beforeend", '<dialog id="vshare" aria-labelledby="sh"><div id="vbox"></div><button id="vclose" class="btn">ਬੰਦ ਕਰੋ</button></dialog>');
$("vshare").onclick = async e => {
  if (e.target === $("vshare") || e.target.closest("#vclose")) return $("vshare").close();
  if (!e.target.closest("[data-share],[data-act]")) return;
  await shareClick(e, clipShared); $("vshare").close();
};
main.addEventListener("click", async e => {
  const to = e.target.closest("[data-social]"); if (to) return count("follow-" + to.dataset.social.toLowerCase(), "Opened " + to.dataset.social, true);
  const slide = e.target.closest("[data-slide]"); if (slide) { const u = main.querySelector(".books ul"); return u.scrollBy({ left: slide.dataset.slide * Math.max(186, u.clientWidth * .8), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
  const book = e.target.closest("[data-book]"); if (book) { $("bcover").src = book.querySelector("img").src; $("btitle").textContent = book.querySelector("h3").textContent; $("bby").textContent = book.querySelector(".meta").textContent; return $("book").showModal(); }
  const clip = e.target.closest("[data-video]"); if (clip) return openShare({ title: clip.dataset.title, url: clip.dataset.video });
  if (e.target.closest("[data-share],[data-act=copy],[data-act=share]")) return shareClick(e, current);
  const act = e.target.closest("[data-act]")?.dataset.act; if (!act) return;
  if (act === "retry") return route();
  const p = current; if (!p) return;
  if (act === "listen") return listen();
  if (act === "save") {
    const on = DEMO ? !demoSaved.has(p.id) : !p.saved;
    if (DEMO) on ? demoSaved.add(p.id) : demoSaved.delete(p.id);
    else { p.saved = on ? Date.now() : 0; await put("posts", p.id, p); if (on) { navigator.storage?.persist?.(); if (p.thumb) new Image().src = img(p.thumb, "w240-h240-c"); main.querySelectorAll(".body img").forEach(i => i.loading = "eager"); } }
    const b = e.target.closest("button"); b.classList.toggle("saved", on); b.setAttribute("aria-pressed", on); b.textContent = on ? "ਸਾਂਭਿਆ ਹੋਇਆ" : "ਸਾਂਭੋ";
    toast(on ? "ਲੇਖ ਸਾਂਭ ਲਿਆ" : "ਸਾਂਭੇ ਲੇਖਾਂ ਵਿੱਚੋਂ ਹਟਾ ਦਿੱਤਾ");
  }
});

$("bclose").onclick = () => $("book").close();
$("book").onclick = e => { if (e.target === $("book")) $("book").close(); };
addEventListener("hashchange", () => $("book").close());

/* ---------- add to home screen: steps for this device, shown once to a first-time visitor ---------- */
let prompt_ = null;
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
const UA = navigator.userAgent;
const iOS = /iPhone|iPad/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const android = /Android/.test(UA);
const inApp = /FBAN|FBAV|Instagram|; wv\)/.test(UA);      // Facebook, Instagram: cannot add to the home screen
const pic = p => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;
const P = { share: pic("M12 15V3M8 6.500L12 2.800l4 3.700M8 10H5.500v11h13V10H16"), plus: pic("M4 4h16v16H4zM12 8v8M8 12h8"), dots: pic("M12 4v2M12 11v2M12 18v2"), pc: pic("M13 4H3v13h18v-4M8 21h8M18 2.500v7.500M14.800 7l3.200 3.200L21.200 7"), ok: pic("M4 12l5 6L20 6"), web: pic("M3 12h18M12 3a9 9 0 100 18 9 9 0 000-18M12 3c-5 6-5 12 0 18M12 3c5 6 5 12 0 18") };
function guide() {
  const steps = inApp ? [[P.dots, "ਉੱਪਰ ਜਾਂ ਹੇਠਾਂ <b>•••</b> ਦਬਾਓ"], [P.web, `<b>${iOS ? "Open in Safari" : "Open in Chrome"}</b> ਜਾਂ <b>Open in browser</b> ਦਬਾਓ`], [P.ok, "ਅਗਲੇ ਕਦਮ ਉੱਥੇ ਦਿਸਣਗੇ"]]
    : iOS ? [[P.share, "<b>Share</b> ਦਬਾਓ। ਨਾ ਦਿਸੇ ਤਾਂ ਪਹਿਲਾਂ <b>•••</b> ਦਬਾਓ"], [P.plus, "ਹੇਠਾਂ ਜਾ ਕੇ <b>Add to Home Screen</b> ਦਬਾਓ"], [P.ok, "ਉੱਪਰ <b>Add</b> ਦਬਾਓ"]]
    : prompt_ ? []
    : android ? [[P.dots, "ਉੱਪਰ ਸੱਜੇ ਪਾਸੇ <b>ਤਿੰਨ ਬਿੰਦੀਆਂ</b> ਦਬਾਓ"], [P.plus, "<b>Add to Home screen</b> ਦਬਾਓ"], [P.ok, "<b>Install</b> ਜਾਂ <b>Add</b> ਦਬਾਓ"]]
    : [[P.web, "ਇਹ ਪੰਨਾ <b>Chrome</b> ਜਾਂ <b>Edge</b> ਵਿੱਚ ਖੋਲ੍ਹੋ"], [P.pc, "ਪਤੇ ਵਾਲੀ ਪੱਟੀ ਦੇ ਸੱਜੇ ਪਾਸੇ ਇਹ ਨਿਸ਼ਾਨ ਦਬਾਓ"], [P.ok, "<b>Install</b> ਦਬਾਓ"]];
  $("gsteps").innerHTML = steps.map(([i, t]) => `<li><i>${i}</i><span>${t}</span></li>`).join("");
  $("ginstall").hidden = !prompt_ || inApp;
}
const openGuide = () => { guide(); if (!$("guide").open) $("guide").showModal(); };
$("ginstall").onclick = () => { const p = prompt_; prompt_ = null; $("guide").close(); p?.prompt(); };
$("gclose").onclick = () => $("guide").close();
$("guide").onclick = e => { if (e.target === $("guide")) $("guide").close(); };
$("guide").addEventListener("close", () => pref.set("guided", 1));
$("getapp").onclick = openGuide;
$("getapp").hidden = !!(DEMO || standalone);
/* a slim bar, never over the article: many visitors arrive from a shared link to read first */
if (!DEMO && !standalone && !pref.get("guided")) setTimeout(() => {
  document.body.insertAdjacentHTML("beforeend", `<div id="tip" role="region" aria-label="ਐਪ"><button id="tipgo">ਐਪ ਫ਼ੋਨ 'ਤੇ ਪਾਓ</button><button id="tipno" aria-label="ਬੰਦ ਕਰੋ">✕</button></div>`);
  const off = () => { pref.set("guided", 1); $("tip").remove(); };
  $("tipgo").onclick = () => { off(); openGuide(); }; $("tipno").onclick = off;
}, 4000);
addEventListener("appinstalled", () => count("installed", "Installed the app", true));
if (standalone) count("opened-from-home-screen", "Opened from the home screen", true);
addEventListener("beforeinstallprompt", e => { e.preventDefault(); prompt_ = e; if ($("guide").open) guide(); });

/* ---------- reading options ---------- */
let size = +pref.get("size", 1) || 1;
const look = () => {
  const t = pref.get("theme", "auto"), r = document.documentElement;
  if (!DEMO || t !== "auto") t === "auto" ? r.removeAttribute("data-theme") : r.setAttribute("data-theme", t);
  document.querySelectorAll("[data-t]").forEach(b => b.setAttribute("aria-pressed", b.dataset.t === t));
  r.style.setProperty("--scale", size); $("size").textContent = Math.round(size * 100) + "%";
};
$("read").onclick = () => { const o = $("opts"); o.hidden = !o.hidden; $("read").setAttribute("aria-expanded", !o.hidden); };
const resize = d => { size = Math.min(1.6, Math.max(.8, +(size + d).toFixed(1))); pref.set("size", size); look(); };
$("smaller").onclick = () => resize(-.1); $("bigger").onclick = () => resize(.1);
$("themes").onclick = e => { const t = e.target.dataset.t; if (t) { pref.set("theme", t); if (t === "auto") document.documentElement.removeAttribute("data-theme"); look(); } };

look(); route();
if (!DEMO && "serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}
