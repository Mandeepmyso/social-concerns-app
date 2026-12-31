"use strict";
// The Social Concerns Project: a reader for urconcern.blogspot.com
{
const BLOG = "https://urconcern.blogspot.com";
const CHANNEL = "https://www.youtube.com/@TheSocialConcernsProject";
const DEMO = window.SC_DEMO || null;            // only the preview copy has this
const PAGE = 20;
// Topic -> words looked up in the full text of the articles
const TOPICS = [
  ["iran", "ਇਰਾਨ", "ਇਰਾਨ"], ["ukraine", "ਯੂਕਰੇਨ", "ਯੂਕਰੇਨ"], ["palestine", "ਫ਼ਲਸਤੀਨ", "ਗਾਜ਼ਾ"],
  ["cuba", "ਕਿਊਬਾ", "ਕਿਊਬਾ"], ["punjab", "ਪੰਜਾਬ", "ਪੰਜਾਬ"], ["farmers", "ਕਿਸਾਨ", "ਕਿਸਾਨ"],
  ["workers", "ਮਜ਼ਦੂਰ", "ਮਜ਼ਦੂਰ"], ["students", "ਵਿਦਿਆਰਥੀ", "ਵਿਦਿਆਰਥੀ"], ["literature", "ਸਾਹਿਤ", "ਸਾਹਿਤ"],
];
const MONTHS = "ਜਨਵਰੀ ਫ਼ਰਵਰੀ ਮਾਰਚ ਅਪ੍ਰੈਲ ਮਈ ਜੂਨ ਜੁਲਾਈ ਅਗਸਤ ਸਤੰਬਰ ਅਕਤੂਬਰ ਨਵੰਬਰ ਦਸੰਬਰ".split(" ");
const $ = id => document.getElementById(id);
const main = $("main");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const day = iso => { const [y, m, d] = iso.slice(0, 10).split("-"); return `${+d} ${MONTHS[m - 1]} ${y}`; };
const norm = s => s.normalize("NFC").replace(/\u0A3C/g, "").replace(/[\u0A59-\u0A5E\u0A33\u0A36]/g, c => c.normalize("NFD")[0]).toLowerCase();

/* ---------- storage: IndexedDB, falling back to memory ---------- */
const mem = new Map();
const db = new Promise(ok => {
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

/* ---------- views ---------- */
const views = {
  async home(_, live) {
    const paint = r => {
      const p = r.items[0];
      main.innerHTML = installBar() + `<a class="lead" href="#a-${esc(p.id)}">${p.thumb ? `<img src="${esc(img(p.thumb, "w1000"))}" alt="">` : ""}<div><span class="tag">ਨਵਾਂ ਲੇਖ</span><h2>${esc(p.title)}</h2><p>${esc(p.text.slice(0, 130).replace(/\s\S*$/, ""))}…</p><p class="meta">${day(p.date)}</p></div></a>${chips()}<div class="wrap"><ul class="list"></ul></div><footer><img src="icons/logo.png" alt="The Social Concerns Project" loading="lazy"><p>ਲੋਕਾਂ ਦੀ ਆਵਾਜ਼</p></footer>`;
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
    main.innerHTML = `<article><h1>${esc(p.title)}</h1><p class="meta">${day(p.date)} · ${mins} ਮਿੰਟ ਦਾ ਲੇਖ</p><div class="acts"><button class="btn ${saved ? "saved" : ""}" data-act="save" aria-pressed="${!!saved}">${saved ? "ਸਾਂਭਿਆ ਹੋਇਆ" : "ਸਾਂਭੋ"}</button><a class="btn" href="https://wa.me/?text=${encodeURIComponent(p.title + "\n" + p.url)}" target="_blank" rel="noopener">WhatsApp</a>${navigator.share && !DEMO ? '<button class="btn" data-act="share">ਸਾਂਝਾ ਕਰੋ</button>' : ""}</div><div class="body">${body}</div><div class="acts end"><a class="btn main" href="https://wa.me/?text=${encodeURIComponent(p.title + "\n" + p.url)}" target="_blank" rel="noopener">WhatsApp 'ਤੇ ਭੇਜੋ</a><a class="btn" href="${esc(p.url)}" target="_blank" rel="noopener">ਬਲੌਗ 'ਤੇ ਟਿੱਪਣੀ ਕਰੋ</a></div></article>`;
    current = p;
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
    const card = x => `<li><a href="https://${x.short ? "www.youtube.com/shorts/" : "youtu.be/"}${esc(x.id)}" target="_blank" rel="noopener"><img src="${esc(x.thumb || `https://i.ytimg.com/vi/${x.id}/${x.short ? "oardefault" : "mqdefault"}.jpg`)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='https://i.ytimg.com/vi/${esc(x.id)}/hqdefault.jpg'"><h3>${esc(x.title)}</h3><span class="meta">${day(x.date)}</span></a></li>`;
    const L = v.filter(x => !x.short), Sh = v.filter(x => x.short);
    main.innerHTML = `<div class="wrap page"><h1>ਵੀਡੀਓ</h1><ul class="vids">${L.map(card).join("")}</ul>${Sh.length ? `<h2>ਛੋਟੀਆਂ ਵੀਡੀਓ</h2><ul class="shorts">${Sh.map(card).join("")}</ul>` : ""}<a class="btn main more" style="text-align:center;width:max-content" href="${CHANNEL}" target="_blank" rel="noopener">YouTube 'ਤੇ ਸਾਰੀਆਂ ਦੇਖੋ</a></div>`;
  },
};
let current = null, lastQ = "", turn = 0, prev = "", moved = false;
const demoSaved = new Set(), scrolls = {};

async function route() {
  const h = location.hash.slice(1) || "home", me = ++turn, live = () => me === turn;
  const m = /^(a|t)-(.+)$/.exec(h);
  const [name, arg] = m ? [m[1] === "a" ? "article" : "topic", m[2]] : [Object.hasOwn(views, h) && h !== "article" && h !== "topic" ? h : "home", ""];
  if (prev && prev !== h) moved = true;
  prev = h; current = null; document.title = "The Social Concerns Project";
  $("back").hidden = name !== "article";
  document.querySelectorAll("#tabs a").forEach(a => a.getAttribute("href") === "#" + (name === "topic" ? "home" : name) ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  try { await views[name](arg, live); }
  catch (e) { if (live()) main.innerHTML = `<div class="wrap note"><p>${fail}</p><p>${retry}</p></div>`; }
  if (live()) scrollTo(0, name === "article" ? 0 : scrolls[h] || 0);
}
addEventListener("scroll", () => { if (prev && !prev.startsWith("a-") && main.childElementCount) scrolls[prev] = scrollY; }, { passive: true });
addEventListener("hashchange", route);
$("back").onclick = () => moved ? history.back() : (location.hash = "home");
$("brand").onclick = $("tabs").onclick = e => { const a = e.target.closest("a"); if (a) { delete scrolls[a.hash.slice(1)]; if (a.hash === (location.hash || "#home")) scrollTo(0, 0); } };

main.addEventListener("click", async e => {
  const act = e.target.closest("[data-act]")?.dataset.act; if (!act) return;
  if (act === "retry") return route();
  if (act === "hide") { pref.set("noinstall", 1); e.target.closest(".install").remove(); return; }
  if (act === "install") { const p = prompt_; prompt_ = null; p?.prompt(); e.target.closest(".install").remove(); return; }
  const p = current; if (!p) return;
  if (act === "share") { try { await navigator.share({ title: p.title, url: p.url }); } catch {} return; }
  if (act === "save") {
    const on = DEMO ? !demoSaved.has(p.id) : !p.saved;
    if (DEMO) on ? demoSaved.add(p.id) : demoSaved.delete(p.id);
    else { p.saved = on ? Date.now() : 0; await put("posts", p.id, p); if (on) { navigator.storage?.persist?.(); if (p.thumb) new Image().src = img(p.thumb, "w240-h240-c"); main.querySelectorAll(".body img").forEach(i => i.loading = "eager"); } }
    const b = e.target.closest("button"); b.classList.toggle("saved", on); b.setAttribute("aria-pressed", on); b.textContent = on ? "ਸਾਂਭਿਆ ਹੋਇਆ" : "ਸਾਂਭੋ";
    toast(on ? "ਲੇਖ ਸਾਂਭ ਲਿਆ" : "ਸਾਂਭੇ ਲੇਖਾਂ ਵਿੱਚੋਂ ਹਟਾ ਦਿੱਤਾ");
  }
});

/* ---------- add to home screen ---------- */
let prompt_ = null;
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
const iOS = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function installBar() {
  if (DEMO || standalone || pref.get("noinstall")) return "";
  if (prompt_) return `<div class="install"><p>ਇਹ ਐਪ ਆਪਣੇ ਫ਼ੋਨ 'ਤੇ ਪਾਓ</p><button data-act="install">ਪਾਓ</button><button data-act="hide">ਨਹੀਂ</button></div>`;
  if (iOS) return `<div class="install"><p>ਐਪ ਫ਼ੋਨ 'ਤੇ ਪਾਉਣ ਲਈ: Share ਦਬਾਓ, ਫਿਰ “Add to Home Screen”</p><button data-act="hide">ਠੀਕ ਹੈ</button></div>`;
  return "";
}
addEventListener("beforeinstallprompt", e => { e.preventDefault(); prompt_ = e; if (prev === "home" && !main.querySelector(".install")) main.insertAdjacentHTML("afterbegin", installBar()); });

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
