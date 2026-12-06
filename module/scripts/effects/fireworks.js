/**
 * Fenwick's Festive Fireworks: little spectral rockets hovering in a ring round the caster, each thrown to burst over
 * a point. Purple-leaning, but fireworks are more fun in colour: rockets cycle through FW_COLORS, each bursting in its
 * own colour with a contrasting accent.
 *
 * The hovering set is state, not an event: Foundry derives it from the spell's concentration and remaining uses
 * (foundry/fireworks.js) and calls hover(token, n, slots) whenever that changes.
 */
import { getEngine, clock, shake, Particles, THREE } from "../engine/engine.js";
import { spectralMaterial } from "../engine/materials.js";
import { D2R, rand, rgb, lerp, easeOut, randomUnit, centerOf } from "../engine/math.js";
import { defineEffect } from "./registry.js";

export const FW_COLORS = [0xb46bff, 0xff5fc8, 0x8a7bff, 0x5fe6ff, 0xc77dff, 0xffd36b, 0x9b5cff, 0x6dffb0];
const FW_ACCENT = [0xffd36b, 0xff9be6, 0x5fe6ff, 0xffffff, 0xff5fc8, 0xb46bff, 0xffd36b, 0xc77dff];
const RING = 0.78, HOVER_Z = 0.55, ROCKET = 2.2;   // ring radius (squares), hover height, rocket size

/** Slot i of n, as an offset from the token centre in grid units (clockwise from the top). */
export function slotOffset(i, n) {
  const a = (-90 + 360 / n * i) * D2R;
  return { x: Math.cos(a) * RING, y: Math.sin(a) * RING };
}

function rocketMeshes(geo, color, gain = 1) {
  const tint = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35);   // details: a lighter shade of the rocket
  const g = new THREE.Group(), mats = [spectralMaterial(color, 0.75 * gain, { edge: 2.4, core: 0.5 }), spectralMaterial(tint, 1.1 * gain, { edge: 1.8, core: 0.8 })];
  if (geo.body) g.add(new THREE.Mesh(geo.body, mats[0]));
  if (geo.detail) g.add(new THREE.Mesh(geo.detail, mats[1]));
  return { g, mats };
}

/** The hovering set around one token. Call set(n, slots, launched) whenever the count changes. */
class Hover {
  constructor(token, geo) {
    this.token = token; this.geo = geo;
    const { root, inner } = getEngine().moveSpace({ x: 0, y: 0 });
    this.root = root; this.inner = inner;
    this.rockets = new Map();   // slot → { g, mats, born, dying }
    this.sparks = new Particles(400, getEngine()); inner.add(this.sparks.points);
    this.n = 0; this.slots = 6; this.gone = false;
    this.ambient = true;   // lets the engine render at half rate while only hovering fireworks are up
  }
  set(n, slots, launched = new Set()) {
    this.n = n; this.slots = slots;
    const now = clock.now();
    for (let i = 0; i < n; i++) {
      if (launched.has(i) || this.rockets.has(i)) continue;
      const { g, mats } = rocketMeshes(this.geo, FW_COLORS[i % FW_COLORS.length]);
      this.inner.add(g);
      this.rockets.set(i, { g, mats, born: now + i * 90, dying: null });
    }
    for (const [i, r] of this.rockets) if ((i >= n || launched.has(i)) && !r.dying) r.dying = launched.has(i) ? now - 1000 : now;
  }
  slotPoint(i) {
    const o = slotOffset(i, this.slots), c = centerOf(this.token), g = canvas.grid.size;
    return { x: c.x + o.x * g, y: c.y + o.y * g };
  }
  update(now, dt) {
    if (this.gone && !this.rockets.size) return this.sparks.update(dt) > 0;
    const c = centerOf(this.token);
    this.root.position.set(c.x, c.y, 0);
    this.root.visible = this.token.visible !== false;
    for (const [i, r] of this.rockets) {
      const o = slotOffset(i, this.slots);
      const t = now / 1000, ph = i * 1.7;
      let s = Math.min(1, Math.max(0, (now - r.born) / 350));
      s = s < 1 ? easeOut(s) * (1 + 0.25 * Math.sin(s * Math.PI)) : 1;
      if (r.dying !== null) {
        const k = (now - r.dying) / 250;
        if (k >= 1) { this.inner.remove(r.g); r.mats.forEach(m => m.dispose()); this.rockets.delete(i); continue; }
        s *= 1 - k;
      }
      // move space: canvas y is flipped, so the slot's y is negated
      r.g.position.set(o.x, -o.y, HOVER_Z + 0.05 * Math.sin(t * 2.1 + ph));
      const out = Math.atan2(-o.y, o.x);
      r.g.rotation.set(t * 1.4 + ph, (-90 + 28 + 6 * Math.sin(t * 1.3 + ph)) * D2R, out, "ZYX");   // nose up, tilted outward
      r.g.scale.setScalar(Math.max(0.001, s * ROCKET));
      if (s > 0.2 && Math.random() < dt * 22) {   // fuse sparks drifting down
        const tail = [o.x - Math.cos(out) * 0.07, -o.y - Math.sin(out) * 0.07, HOVER_Z - 0.2];
        this.sparks.emit(tail, [rand(-0.12, 0.12), rand(-0.12, 0.12), rand(-0.5, -0.2)], rgb(Math.random() < 0.5 ? 0xffd36b : FW_COLORS[i % FW_COLORS.length]),
          { size: rand(0.07, 0.12), life: rand(0.3, 0.6), gravity: 0.6 });
      }
      if (r.born > now) r.g.scale.setScalar(0.001);
    }
    this.sparks.update(dt);
    return true;
  }
  end() { this.gone = true; for (const r of this.rockets.values()) r.dying ??= clock.now(); }
  dispose() { this.sparks.dispose(); for (const r of this.rockets.values()) r.mats.forEach(m => m.dispose()); }
}

const hovers = new Map();   // token id → Hover

/** Make the hovering fireworks for `token` show `n` of `slots` (0 removes them). `launched`: slots already thrown. */
export async function hover(token, n, slots, launched) {
  let h = hovers.get(token.id);
  if (!n) { if (h) { h.end(); hovers.delete(token.id); } return; }
  if (!h || h.gone) {
    const geo = await getEngine().model("rocket");
    h = hovers.get(token.id);
    if (!h || h.gone) { h = new Hover(token, geo); hovers.set(token.id, h); getEngine().add(h); }
  }
  h.token = token;
  h.set(n, slots, launched);
}
export const hoverTokens = () => [...hovers.keys()];
/** Where slot i of n round `token` is right now (a canvas point): its rocket's position if it is hovering. */
export function slotPoint(tokenId, i, n, token) {
  return hovers.get(tokenId)?.slotPoint(i) ?? (() => {
    const o = slotOffset(i, n), c = centerOf(token), g = canvas.grid.size; return { x: c.x + o.x * g, y: c.y + o.y * g };
  })();
}
export function resetHovers() { for (const h of hovers.values()) h.end(); hovers.clear(); }

/** How long a firework flies from `from` to `to` (canvas points), in ms. */
export const flightMs = (from, to) => Math.min(1500, 650 + Math.hypot(to.x - from.x, to.y - from.y) / canvas.grid.size * 70);

/** Launch one firework from `from` (its hover slot) to burst over `to`. Returns the flight time in ms (the burst then). */
export async function launch({ from, to, color = FW_COLORS[0], palette = null }) {
  const E = getEngine(), geo = await E.model("rocket");
  const dx = (to.x - from.x) / canvas.grid.size, dy = (to.y - from.y) / canvas.grid.size, d = Math.hypot(dx, dy);
  const { root, inner } = E.moveSpace(from, Math.atan2(dy, dx) / D2R);
  const { g, mats } = rocketMeshes(geo, color, 1.3);
  g.scale.setScalar(ROCKET * 1.15);
  inner.add(g);
  const parts = new Particles(900, E); inner.add(parts.points);
  const flight = flightMs(from, to), peak = HOVER_Z + Math.min(2.6, 0.9 + d * 0.28), burstZ = 0.9;
  const P = u => [d * u, 0.25 * Math.sin(Math.PI * u) * (d > 1 ? 1 : 0), lerp(HOVER_Z, burstZ, u) + 4 * (peak - lerp(HOVER_Z, burstZ, 0.5)) * u * (1 - u)];
  const ci = Math.max(0, FW_COLORS.indexOf(color));
  const pal = (palette ?? [color, FW_ACCENT[ci], 0xffffff]).map(rgb);
  const t0 = clock.now(), q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), dir = new THREE.Vector3();
  let burst = false, burstAt = 0;
  E.add({
    root,
    update(now, dt) {
      const u = Math.min(1, (now - t0) / flight);
      if (!burst) {
        const e = u < 0.15 ? u * u / 0.15 : u;   // a quick ignition, then steady flight
        const p = P(e), p2 = P(Math.min(1, e + 0.01));
        g.position.set(p[0], p[1], p[2]);
        dir.set(p2[0] - p[0], p2[1] - p[1], p2[2] - p[2]);
        if (dir.lengthSq() > 1e-9) g.quaternion.copy(q.setFromUnitVectors(X, dir.normalize()));
        g.rotateX(now / 60);
        for (let k = 0; k < 6; k++) {   // spark trail
          parts.emit([p[0] - dir.x * 0.1, p[1] - dir.y * 0.1, p[2] - dir.z * 0.1],
            [rand(-0.3, 0.3) - dir.x * 0.6, rand(-0.3, 0.3) - dir.y * 0.6, rand(-0.3, 0.3) - dir.z * 0.6],
            Math.random() < 0.6 ? [1, 0.85, 0.5] : pal[0], { size: rand(0.09, 0.16), life: rand(0.3, 0.6), gravity: 0.8, drag: 1.5 });
        }
        if (u >= 1) {
          burst = true; burstAt = now; inner.remove(g); shake(3, 220);
          const c = P(1);
          parts.emit(c, [0, 0, 0], [1, 1, 1], { size: 2.2, life: 0.2 });                     // flash
          parts.emit(c, [0, 0, 0], pal[0], { size: 4.0, life: 0.45 });
          for (let k = 0; k < 260; k++) {                                                     // the shell: a sphere of stars
            const v = randomUnit(), sp = rand(3.0, 4.2) * (k % 5 ? 1 : 0.6);
            parts.emit(c, v.map(x => x * sp), pal[k % 3 === 0 ? 1 : 0], { size: rand(0.14, 0.24), life: rand(1.2, 1.9), drag: 1.7, gravity: 1.0, twinkle: k % 2 === 0 });
          }
          for (let k = 0; k < 60; k++) {                                                      // inner ring of gold
            const a = rand(0, Math.PI * 2), sp = rand(1.7, 2.0);
            parts.emit(c, [Math.cos(a) * sp, Math.sin(a) * sp, rand(-0.2, 0.2)], [1, 0.84, 0.45], { size: 0.16, life: rand(0.9, 1.3), drag: 1.8, gravity: 0.5 });
          }
        }
      } else if (now - burstAt > 300 && now - burstAt < 700 && Math.random() < 0.6) {          // crackle
        const c = P(1), v = randomUnit(), r = rand(0.8, 2.0);
        parts.emit([c[0] + v[0] * r, c[1] + v[1] * r, c[2] + v[2] * r], [0, 0, -0.1], [1, 1, 0.9], { size: rand(0.18, 0.3), life: 0.12 });
      }
      const alive = parts.update(dt);
      return !burst || alive > 0 || now - burstAt < 200;
    },
    dispose() { parts.dispose(); mats.forEach(m => m.dispose()); }
  });
  return flight;
}

defineEffect("fireworksHover", ({ token, count = 6, slots = count }) => {
  hover(token, count, slots);
  return { end: () => hover(token, 0) };
}, { title: "Festive Fireworks: hovering", group: "Fenwick", lasting: true,
  demos: [{ label: "6 rockets", args: lab => ({ token: lab.token("caster") }) }, { label: "8 (upcast)", args: lab => ({ token: lab.token("caster"), count: 8 }) }] });

defineEffect("fireworksLaunch", launch, {
  title: "Festive Fireworks: throw", group: "Fenwick",
  demos: [0, 1, 2].map(i => ({ label: `rocket ${i + 1}`, args: lab => ({ from: lab.at("caster", 0.2 * i - 0.2, -0.78), to: lab.at("target", 0, i - 1), color: FW_COLORS[i * 3 % FW_COLORS.length] }) }))
});
