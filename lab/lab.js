/**
 * Spellforge lab: the module's real effects (module/scripts) outside Foundry. The engine needs only a handful of
 * things from Foundry; this file fakes exactly those: canvas.grid.size, canvas.stage.scale / pivot (the camera),
 * canvas.app.ticker, canvas.ready, a #board element, and token-likes ({ id, x, y, w, h, visible }).
 *
 * Every effect's demos (defineEffect(..., { demos })) become buttons. The CLI (`bun sf`) drives the same page through
 * window.lab: play a demo, freeze the clock, step it frame by frame, measure what is drawn.
 *
 * URL: ?bare (no panel) &w=…&h=… are for the CLI.
 */
const GRID = 100;
const params = new URLSearchParams(location.search);
if (params.has("bare")) document.body.classList.add("bare");

/* ---------------- fake Foundry canvas ---------------- */

const tickerFns = new Set();
globalThis.canvas = {
  ready: true,
  grid: { size: GRID },
  stage: { scale: { x: 1.6, y: 1.6 }, pivot: { x: 1250, y: 1100 } },
  app: { ticker: { add: f => tickerFns.add(f), remove: f => tickerFns.delete(f) } }
};
const world = document.getElementById("world"), board = document.getElementById("board"), tokenLayer = document.getElementById("tokens");
const zoomLabel = document.getElementById("zoomv");
function applyCamera() {
  const s = canvas.stage.scale.x, { x, y } = canvas.stage.pivot;
  world.style.transform = tokenLayer.style.transform = `translate(${innerWidth / 2 - x * s}px, ${innerHeight / 2 - y * s}px) scale(${s})`;
  zoomLabel.textContent = s.toFixed(2);
}
const setZoom = s => { canvas.stage.scale.x = canvas.stage.scale.y = Math.min(3, Math.max(0.25, s)); };
function look(x, y, s) { canvas.stage.pivot.x = x; canvas.stage.pivot.y = y; if (s) setZoom(s); applyCamera(); }

// pan with one pointer, pinch-zoom with two (touch), wheel to zoom
const pointers = new Map();
let drag = null, pinch = null;
const restart = () => {
  const ps = [...pointers.values()];
  drag = ps.length === 1 ? { x: ps[0].x, y: ps[0].y, px: canvas.stage.pivot.x, py: canvas.stage.pivot.y } : null;
  pinch = ps.length === 2 ? { d: Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y), s: canvas.stage.scale.x } : null;
};
board.addEventListener("pointerdown", e => { pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); restart(); board.classList.add("dragging"); });
addEventListener("pointerup", e => { pointers.delete(e.pointerId); restart(); if (!pointers.size) board.classList.remove("dragging"); });
addEventListener("pointercancel", e => { pointers.delete(e.pointerId); restart(); });
addEventListener("pointermove", e => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const ps = [...pointers.values()], s = canvas.stage.scale.x;
  if (pinch) setZoom(pinch.s * Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) / pinch.d);
  else if (drag) { canvas.stage.pivot.x = drag.px - (e.clientX - drag.x) / s; canvas.stage.pivot.y = drag.py - (e.clientY - drag.y) / s; }
});
board.addEventListener("wheel", e => { e.preventDefault(); setZoom(canvas.stage.scale.x * (e.deltaY > 0 ? 0.9 : 1.1)); }, { passive: false });

/* ---------------- tokens: one per demo role ---------------- */

const ROLES = {
  caster:  { name: "Caster",   x: 1000, y: 1000, c: "#b46bff", bg: "#3b2a58" },
  foe:     { name: "Foe",      x: 1100, y: 1000, c: "#d0a040", bg: "#5a4420" },   // in melee reach of the caster
  target:  { name: "Target",   x: 1400, y: 950,  c: "#e0574a", bg: "#5a2620" },
  target2: { name: "Target 2", x: 1500, y: 1250, c: "#e08a4a", bg: "#5a3a20" },
  ally:    { name: "Ally",     x: 850,  y: 1250, c: "#4ac0e0", bg: "#1f4a58" },
  ally2:   { name: "Ally 2",   x: 1150, y: 1300, c: "#5fe08a", bg: "#20583a" }
};
const tokens = {};
for (const [id, r] of Object.entries(ROLES)) {
  const el = Object.assign(document.createElement("div"), { className: `token ${id}`, title: r.name });
  el.innerHTML = `${r.name[0]}<small>${r.name}</small>`;
  el.style.cssText = `left:${r.x}px;top:${r.y}px;--c:${r.c};--bg:${r.bg};`;
  tokenLayer.append(el);
  tokens[id] = { id, name: r.name, x: r.x, y: r.y, w: GRID, h: GRID, visible: true, el, get center() { return { x: this.x + GRID / 2, y: this.y + GRID / 2 }; } };
}
/** What demos get: lab.token(role), lab.at(role, dx, dy) (a canvas point, offsets in squares), lab.aim(a, b) (degrees). */
const demoLab = {
  token: role => tokens[role] ?? (() => { throw new Error(`no lab role "${role}" (${Object.keys(tokens).join(", ")})`); })(),
  at: (role, dx = 0, dy = 0) => { const c = demoLab.token(role).center; return { x: c.x + dx * GRID, y: c.y + dy * GRID }; },
  aim: (a, b) => { const p = demoLab.at(a), q = demoLab.at(b); return Math.atan2(q.y - p.y, q.x - p.x) * 180 / Math.PI; }
};

/* ---------------- the clock: real time, slowed, frozen or stepped ---------------- */

const E3D = await import("../module/scripts/engine/engine.js");
const { EFFECTS } = await import("../module/scripts/effects/index.js");
let vt = 0, rate = 1, last = performance.now();
E3D.clock.now = () => vt;
const tickAll = () => { for (const f of [...tickerFns]) f(); };
(function frame() {
  const now = performance.now();
  vt += (now - last) * rate; last = now;
  applyCamera(); tickAll();
  requestAnimationFrame(frame);
})();

// the ground layer goes between the world and the tokens (in Foundry, a sprite below the tokens does this)
E3D.setGroundHost(el => { el.style.position = "absolute"; el.style.zIndex = "auto"; board.insertBefore(el, tokenLayer); return null; });
E3D.setModelBase(new URL("../module/assets/models", import.meta.url));
E3D.preload(["hammer", "tide", "rapier", "staff", "rocket", "fist_real"]);

/* ---------------- errors (the CLI fails on any) ---------------- */

const errors = [];
addEventListener("error", e => errors.push(String(e.message ?? e)));
addEventListener("unhandledrejection", e => errors.push(String(e.reason?.message ?? e.reason)));
const consoleError = console.error.bind(console);
console.error = (...a) => { errors.push(a.map(x => x?.stack ?? x?.message ?? String(x)).join(" ")); consoleError(...a); };

/* ---------------- playing demos ---------------- */

const running = new Map();   // "effect:demo" → handle of a lasting demo
/** Points and tokens a demo's data mentions, for framing the camera on it. */
function pointsOf(v, out = []) {
  if (!v || typeof v !== "object") return out;
  if (Array.isArray(v)) { v.forEach(x => pointsOf(x, out)); return out; }
  if ("w" in v && "x" in v) out.push(v.center);
  else if (Number.isFinite(v.x) && Number.isFinite(v.y)) out.push(v);
  else Object.values(v).forEach(x => pointsOf(x, out));
  return out;
}
function frame(data) {
  let ps = pointsOf(data);
  if (!ps.length) return;
  if (Number.isFinite(data.radius)) {   // an area (radius in ft): frame all of it, not just its centre
    const r = data.radius / 5 * canvas.grid.size;
    ps = ps.flatMap(p => [{ x: p.x - r, y: p.y - r }, { x: p.x + r, y: p.y + r }]);
  }
  const xs = ps.map(p => p.x), ys = ps.map(p => p.y);
  // the visible area: right of the book when it sits on the left (wide screens), above the transport bar
  const book = document.getElementById("book").getBoundingClientRect(), bar = document.querySelector("#bar .controls").getBoundingClientRect();
  const side = book.width && book.right < innerWidth * 0.6;   // a sidebar, not the phone's bottom sheet
  const left = side ? book.right : 0, bottom = bar.height ? innerHeight - bar.top : 0;
  const W = innerWidth - left, H = innerHeight - bottom;
  const span = Math.max(Math.max(...xs) - Math.min(...xs), (Math.max(...ys) - Math.min(...ys)) * W / H, 300);
  const zoom = Math.min(2.4, W / (span + 700));
  look((Math.min(...xs) + Math.max(...xs)) / 2 - left / 2 / zoom, (Math.min(...ys) + Math.max(...ys)) / 2 + bottom / 2 / zoom, zoom);
}

async function play(id, demo = 0, { camera = true } = {}) {
  const E = EFFECTS.get(id);
  if (!E) throw new Error(`no effect "${id}"`);
  const D = E.demos[demo];
  if (!D) throw new Error(`effect "${id}" has no demo ${demo} (it has ${E.demos.length})`);
  const key = `${id}:${demo}`, lasting = D.lasting ?? E.lasting;
  if (lasting && running.has(key)) { running.get(key)?.end?.(); running.delete(key); return { ended: true }; }
  const data = D.args(demoLab);
  if (camera) frame(data);
  const handle = await E.play(data);
  if (lasting) running.set(key, handle);
  return { lasting, label: D.label ?? id };
}
function clear() { for (const h of running.values()) h?.end?.(); running.clear(); E3D.teardown(); }

/**
 * How much each 3D layer draws right now: the share of pixels with anything on them (0..1), per layer. Reads the
 * WebGL buffer itself (readPixels, in the same task as the render): additive light is premultiplied colour with zero
 * alpha, which a 2D canvas may drop on readback.
 */
function coverage() {
  const E = E3D.getEngine(), out = {};
  for (const [k, L] of Object.entries(E.layers)) {
    L.renderer.render(L.scene, E.camera);
    const gl = L.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let n = 0;
    for (let i = 0; i < px.length; i += 16) if (Math.max(px[i], px[i + 1], px[i + 2], px[i + 3]) > 8) n++;   // every 4th pixel
    out[k] = n / (w * h / 4);
  }
  return out;
}

/** For the CLI: everything it needs from the page. */
globalThis.lab = {
  errors, tokens, look, clear, play, coverage,
  effects: () => [...EFFECTS.values()].map(({ id, title, group, lasting, demos }) => ({ id, title, group, lasting, demos: demos.map((d, i) => ({ i, label: d.label ?? id, lasting: d.lasting ?? lasting })) })),
  /** Freeze the clock (rate 0) or set its speed. */
  speed: r => { rate = r; },
  /** Advance the frozen clock by `ms`, ticking every `step` ms (effects see exact times however slow the renderer is). */
  step(ms, step = 1000 / 30) { for (let t = 0; t < ms - 1e-6; t += step) { vt += Math.min(step, ms - t); tickAll(); } },
  /** Running engine effects (0 once everything has finished: anything left over is a leak). */
  alive: () => E3D.getEngine().effects.size,
  /** Wait for model loads and the async starts they hold up (strike, punch, fireworks). */
  settle: async () => { await Promise.all(E3D.getEngine().models.values()); await new Promise(r => setTimeout(r, 30)); },
  now: () => vt
};

/* ---------------- the spellbook (effects, searchable) and the transport bar ---------------- */

const $ = id => document.getElementById(id);
const store = { get: k => { try { return JSON.parse(localStorage.getItem(`sf-lab:${k}`)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(`sf-lab:${k}`, JSON.stringify(v)); } catch {} } };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ICON = {
  play: `<svg viewBox="0 0 16 16" fill="currentColor"><path d="M4 2.5v11l9-5.5z"/></svg>`,
  chev: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"><path d="m4 6 4 4 4-4"/></svg>`,
  x: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4"><path d="m4 4 8 8M12 4l-8 8"/></svg>`
};

// the effects, grouped (a group's order is the order effects/index.js loads them)
const all = [...EFFECTS.values()].map(E => ({ E, demos: E.demos.map((D, i) => ({ i, label: D.label ?? "play", lasting: D.lasting ?? E.lasting })) }));
const groups = [...new Set(all.map(x => x.E.group))];
let group = groups.includes(store.get("group")) ? store.get("group") : "All";
const closed = new Set(store.get("closed") ?? []);

const list = $("list"), q = $("q"), groupBar = $("groups");
const nowK = $("nowk"), nowT = $("now");
const say = (k, t) => { nowK.textContent = k; nowT.textContent = t; };
let lastDemo = null, cursor = null;   // last demo played ({ id, i }), the highlighted effect (keyboard)

function renderGroups() {
  const count = g => all.filter(x => g === "All" || x.E.group === g).length;
  groupBar.innerHTML = ["All", ...groups].map(g => `<button class="chip" data-g="${esc(g)}" aria-pressed="${g === group}">${esc(g)}<b>${count(g)}</b></button>`).join("");
}
groupBar.onclick = e => { const b = e.target.closest("[data-g]"); if (!b) return; group = b.dataset.g; store.set("group", group); renderGroups(); renderList(); };

/** Does the search match this effect (title, id, group, a demo label)? Every word must match somewhere. */
const matches = (x, words) => words.every(w => [x.E.title, x.E.id, x.E.group, ...x.demos.map(d => d.label)].some(s => s.toLowerCase().includes(w)));
const hl = (s, words) => { let h = esc(s); for (const w of words) if (w) h = h.replace(new RegExp(`(${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig"), "<mark>$1</mark>"); return h; };

function renderList() {
  const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = all.filter(x => (group === "All" || x.E.group === group) && matches(x, words));
  const html = [];
  for (const g of groups) {
    const items = shown.filter(x => x.E.group === g);
    if (!items.length) continue;
    const isClosed = closed.has(g) && !words.length;
    html.push(`<section class="group${isClosed ? " closed" : ""}" data-group="${esc(g)}">
      <button class="group-h" aria-expanded="${!isClosed}">${esc(g)} <b>${items.length}</b>${ICON.chev}</button>`);
    for (const { E, demos } of items) {
      const many = demos.length > 1, on = d => running.has(`${E.id}:${d.i}`);
      html.push(`<div class="fx" data-id="${esc(E.id)}">
        <div class="fx-h"><button class="fx-play${!many && on(demos[0]) ? " on" : ""}" data-play="${esc(E.id)}" data-i="0" title="Play ${esc(E.title)}${many ? `: ${esc(demos[0].label)}` : ""}">
          <span class="glyph">${ICON.play}</span><span class="t">${hl(E.title, words)}</span><span class="id">${hl(E.id, words)}</span></button>
          ${E.lasting ? `<span class="tag" title="Runs until ended: play again, or end it from the bar">lasting</span>` : ""}</div>
        ${many ? `<div class="demos">${demos.map(d => `<button class="demo${on(d) ? " on" : ""}" data-play="${esc(E.id)}" data-i="${d.i}">${hl(d.label, words)}</button>`).join("")}</div>` : ""}
      </div>`);
    }
    html.push(`</section>`);
  }
  list.innerHTML = html.join("");
  $("empty").style.display = shown.length ? "none" : "block";
  if (cursor && !shown.some(x => x.E.id === cursor)) cursor = null;
  markCursor();
}
list.onclick = e => {
  const h = e.target.closest(".group-h");
  if (h) { const g = h.parentElement.dataset.group; closed.has(g) ? closed.delete(g) : closed.add(g); store.set("closed", [...closed]); renderList(); return; }
  const b = e.target.closest("[data-play]");
  if (b) { cursor = b.dataset.play; run(b.dataset.play, Number(b.dataset.i)); }
};

function markCursor(scroll = false) {
  list.querySelectorAll(".fx.cur").forEach(el => el.classList.remove("cur"));
  const el = cursor && list.querySelector(`.fx[data-id="${CSS.escape(cursor)}"]`);
  if (el) { el.classList.add("cur"); if (scroll) el.scrollIntoView({ block: "nearest" }); }
}

/** Play (or, for a lasting demo already running, end) a demo, and keep the panel in step. */
async function run(id, i = 0) {
  const E = EFFECTS.get(id);
  try {
    const r = await play(id, i, { camera: autocam.getAttribute("aria-pressed") === "true" });
    lastDemo = { id, i }; $("replay").disabled = false;
    say(r.ended ? "Ended" : r.lasting ? "Lasting" : "Playing", `${E.title}${E.demos.length > 1 ? ` · ${E.demos[i].label ?? i}` : ""}`);
    if (!r.ended) history.replaceState(null, "", `#${id}${E.demos.length > 1 ? `:${encodeURIComponent(E.demos[i].label ?? i)}` : ""}`);
  } catch (err) { say("Failed", `${E?.title ?? id}: ${err.message}`); console.error(err); }
  refreshRunning();
  if (innerWidth <= 760) document.body.classList.remove("sheet-open");   // phones: show the board
}

/** The lasting demos still running: chips in the bar (each ends its effect), and lit buttons in the list. */
function refreshRunning() {
  $("running").innerHTML = [...running.keys()].map(key => {
    const [id, i] = key.split(":"), E = EFFECTS.get(id), label = E.demos.length > 1 ? ` · ${E.demos[i].label ?? i}` : "";
    return `<span class="live">${esc(E.title + label)}<button data-end="${esc(key)}" aria-label="End ${esc(E.title)}" title="End">${ICON.x}</button></span>`;
  }).join("");
  list.querySelectorAll("[data-play]").forEach(b => {
    const key = `${b.dataset.play}:${b.dataset.i}`, many = b.classList.contains("fx-play") && EFFECTS.get(b.dataset.play).demos.length > 1;
    b.classList.toggle("on", !many && running.has(key));
  });
}
$("running").onclick = e => { const b = e.target.closest("[data-end]"); if (!b) return; const [id, i] = b.dataset.end.split(":"); run(id, Number(i)); };

// transport: replay, freeze, step, speed, zoom, framing, clear
const speedSeg = $("speed"), freezeBtn = $("freeze"), autocam = $("autocam");
let frozen = false, speedV = 1;
const SPEEDS = [0.1, 0.25, 0.5, 1];
const SPEED_LABEL = { 0.1: ".1×", 0.25: "¼×", 0.5: "½×", 1: "1×" };
function setSpeed(v) {
  speedV = v; if (!frozen) rate = v;
  speedSeg.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", Number(b.dataset.v) === v));
  $("speedc").textContent = SPEED_LABEL[v];
}
$("speedc").onclick = () => setSpeed(SPEEDS[(SPEEDS.indexOf(speedV) + SPEEDS.length - 1) % SPEEDS.length]);   // phones: 1× → ½× → ¼× → .1× → 1×
function setFrozen(f) {
  frozen = f; rate = f ? 0 : speedV; freezeBtn.setAttribute("aria-pressed", f);
  freezeBtn.innerHTML = f ? ICON.play : `<svg viewBox="0 0 16 16" fill="currentColor"><rect x="4" y="3" width="3" height="10" rx="1"/><rect x="9" y="3" width="3" height="10" rx="1"/></svg>`;
  freezeBtn.title = f ? "Resume (space)" : "Freeze (space)";
}
speedSeg.onclick = e => { const b = e.target.closest("[data-v]"); if (b) setSpeed(Number(b.dataset.v)); };
freezeBtn.onclick = () => setFrozen(!frozen);
const step = () => { if (!frozen) setFrozen(true); lab.step(1000 / 30); };
$("step").onclick = step;
/** Play the last demo again (a lasting one restarts: end it, then play it). */
async function replay() {
  if (!lastDemo) return;
  const { id, i } = lastDemo;
  if (running.has(`${id}:${i}`)) await run(id, i);
  run(id, i);
}
$("replay").onclick = replay;
$("zin").onclick = () => setZoom(canvas.stage.scale.x * 1.2);
$("zout").onclick = () => setZoom(canvas.stage.scale.x / 1.2);
const toggleFrame = () => { const on = autocam.getAttribute("aria-pressed") !== "true"; autocam.setAttribute("aria-pressed", on); store.set("autocam", on); };
autocam.onclick = toggleFrame;
if (store.get("autocam") === false) autocam.setAttribute("aria-pressed", "false");
const clearAll = () => { clear(); refreshRunning(); say("Cleared", "Pick an effect"); };
$("clear").onclick = clearAll;
$("sheet").onclick = () => document.body.classList.toggle("sheet-open");
const help = $("help");
$("helpb").onclick = () => help.classList.add("open");
help.onclick = e => { if (e.target === help) help.classList.remove("open"); };
q.oninput = renderList;

// keys
function moveCursor(d) {
  const ids = [...list.querySelectorAll(".group:not(.closed) .fx")].map(el => el.dataset.id);
  if (!ids.length) return;
  const k = ids.indexOf(cursor);
  cursor = ids[k < 0 ? (d > 0 ? 0 : ids.length - 1) : Math.min(ids.length - 1, Math.max(0, k + d))];
  markCursor(true);
}
addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (help.classList.contains("open")) { if (e.key === "Escape" || e.key === "?") help.classList.remove("open"); return; }
  const typing = e.target === q;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); moveCursor(e.key === "ArrowDown" ? 1 : -1); return; }
  if (e.key === "Enter" && (typing || e.target === document.body)) { e.preventDefault(); if (!cursor) moveCursor(1); if (cursor) run(cursor, 0); return; }
  if (typing) { if (e.key === "Escape") { q.value ? (q.value = "", renderList()) : q.blur(); } return; }
  if (e.target.closest?.("button") && (e.key === " " || e.key === "Enter")) return;   // let focused buttons click
  const k = e.key;
  if (k === "/") { e.preventDefault(); if (innerWidth <= 760) document.body.classList.add("sheet-open"); q.focus(); q.select(); }
  else if (k === " ") { e.preventDefault(); setFrozen(!frozen); }
  else if (k === ".") step();
  else if (k === "r" || k === "R") replay();
  else if (k === "[" || k === "]") setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, SPEEDS.indexOf(speedV) + (k === "]" ? 1 : -1)))]);
  else if (k === "+" || k === "=") setZoom(canvas.stage.scale.x * 1.2);
  else if (k === "-" || k === "_") setZoom(canvas.stage.scale.x / 1.2);
  else if (k === "f" || k === "F") toggleFrame();
  else if (k === "Escape") clearAll();
  else if (k === "?") help.classList.add("open");
  else if (/^[1-9]$/.test(k) && cursor) { const i = Number(k) - 1; if (i < EFFECTS.get(cursor).demos.length) run(cursor, i); }
});

renderGroups();
renderList();
if (!params.has("bare")) frame(Object.values(tokens));   // start with every role token in view (the CLI keeps its own camera)
// a link like #fireball:cold (or #fireball:1) plays that demo once the lab is up
if (location.hash.length > 1 && !params.has("bare")) {
  const [id, d = "0"] = decodeURIComponent(location.hash.slice(1)).split(":"), E = EFFECTS.get(id);
  if (E) {
    const i = /^\d+$/.test(d) ? Number(d) : Math.max(0, E.demos.findIndex(D => D.label === d));
    cursor = id; markCursor(true);
    if (group !== "All" && group !== E.group) { group = "All"; renderGroups(); renderList(); markCursor(true); }
    requestAnimationFrame(() => run(id, i));
  }
}
applyCamera();
document.body.dataset.ready = "1";

