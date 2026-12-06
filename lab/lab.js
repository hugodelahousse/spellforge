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
const zoomInput = document.getElementById("zoom"), zoomLabel = document.getElementById("zoomv");
function applyCamera() {
  const s = canvas.stage.scale.x, { x, y } = canvas.stage.pivot;
  world.style.transform = tokenLayer.style.transform = `translate(${innerWidth / 2 - x * s}px, ${innerHeight / 2 - y * s}px) scale(${s})`;
  zoomInput.value = s; zoomLabel.textContent = s.toFixed(2);
}
const setZoom = s => { canvas.stage.scale.x = canvas.stage.scale.y = Math.min(3, Math.max(0.25, s)); };
function look(x, y, s) { canvas.stage.pivot.x = x; canvas.stage.pivot.y = y; if (s) setZoom(s); applyCamera(); }

let drag = null;
board.addEventListener("pointerdown", e => { drag = { x: e.clientX, y: e.clientY, px: canvas.stage.pivot.x, py: canvas.stage.pivot.y }; board.classList.add("dragging"); });
addEventListener("pointerup", () => { drag = null; board.classList.remove("dragging"); });
addEventListener("pointermove", e => {
  if (!drag) return;
  const s = canvas.stage.scale.x;
  canvas.stage.pivot.x = drag.px - (e.clientX - drag.x) / s;
  canvas.stage.pivot.y = drag.py - (e.clientY - drag.y) / s;
});
board.addEventListener("wheel", e => { e.preventDefault(); setZoom(canvas.stage.scale.x * (e.deltaY > 0 ? 0.9 : 1.1)); }, { passive: false });
zoomInput.addEventListener("input", () => setZoom(Number(zoomInput.value)));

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
  // the visible area: left of the panel when it sits on the right (wide screens), the whole window otherwise
  const panel = document.getElementById("panel").getBoundingClientRect();
  const side = panel.width && panel.height > innerHeight / 2 ? panel.width + 24 : 0, W = innerWidth - side;
  const span = Math.max(Math.max(...xs) - Math.min(...xs), (Math.max(...ys) - Math.min(...ys)) * W / innerHeight, 300);
  const zoom = Math.min(2.4, W / (span + 700));
  look((Math.min(...xs) + Math.max(...xs)) / 2 + side / 2 / zoom, (Math.min(...ys) + Math.max(...ys)) / 2, zoom);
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

/* ---------------- the panel ---------------- */

const status = document.getElementById("status"), say = t => { status.textContent = t; };
const autocam = document.getElementById("autocam");
const groups = new Map();
for (const E of EFFECTS.values()) groups.set(E.group, [...(groups.get(E.group) ?? []), E]);
const host = document.getElementById("effects");
for (const [group, list] of groups) {
  host.append(Object.assign(document.createElement("h2"), { textContent: group }));
  for (const E of list) {
    host.append(Object.assign(document.createElement("div"), { className: "fx", innerHTML: `${E.title} <em>${E.id}${E.lasting ? " · lasting" : ""}</em>` }));
    const row = Object.assign(document.createElement("div"), { className: "row" });
    E.demos.forEach((D, i) => {
      const b = Object.assign(document.createElement("button"), { textContent: D.label ?? "play" });
      b.onclick = async () => {
        try {
          const r = await play(E.id, i, { camera: autocam.checked });
          if (r.lasting !== undefined) b.classList.toggle("on", !!r.lasting && !r.ended);
          say(r.ended ? `${E.title}: ended` : `${E.title}: ${r.label}`);
        } catch (err) { say(`${E.title} failed: ${err.message}`); console.error(err); }
      };
      row.append(b);
    });
    host.append(row);
  }
}
document.getElementById("clear").onclick = () => { clear(); host.querySelectorAll("button.on").forEach(b => b.classList.remove("on")); say("cleared"); };
const freezeBtn = document.getElementById("freeze"), speed = document.getElementById("speed"), speedv = document.getElementById("speedv");
let frozen = false;
freezeBtn.onclick = () => { frozen = !frozen; freezeBtn.classList.toggle("on", frozen); rate = frozen ? 0 : Number(speed.value); };
document.getElementById("step").onclick = () => { if (!frozen) freezeBtn.click(); lab.step(1000 / 30); };
speed.oninput = () => { speedv.textContent = `${speed.value}×`; if (!frozen) rate = Number(speed.value); };
applyCamera();
document.body.dataset.ready = "1";
