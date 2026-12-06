/**
 * Delayed Blast Fireball (Fenwick): never described at the table. A bead of fire flies to the point and HANGS there
 * while he concentrates: a dense molten bead with a corona, embers orbiting it that multiply as it waits, the glow
 * swelling slowly (its damage grows each turn), a warm pool of light on the ground beating like a heart. When
 * concentration ends it detonates: the light is sucked into the bead for a breath, then a blast bigger and more violent
 * than Fireball's, with a rolling ceiling of smoke and a hard shock ring. Lasting: end() is the detonation.
 * data: { from, at, radius = 20, fuse }  (fuse: seconds until it detonates on its own; the lab's demo uses it)
 */
import { shake, later } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { decal, fire, ring, shaderQuad } from "../engine/meshes.js";
import { TAU, sq, rand, pick, pal, rate, easeOut, angleDeg, distSq } from "../engine/math.js";
import { ELEMENT } from "./palettes.js";
import { defineEffect } from "./registry.js";

const FIRE = ELEMENT.fire, Z = 0.9;   // the bead hangs a little over a man's height
const BEAT = 1.5;                     // s between heartbeats

/** A double thump (lub-dub) every BEAT seconds: 0..1. */
const heartbeat = t => { const u = t % BEAT; return Math.exp(-(((u - 0.05) / 0.07) ** 2)) + 0.6 * Math.exp(-(((u - 0.3) / 0.08) ** 2)); };

/** The corona round the bead: churning fire licking out of a hot rim (additive, faces the camera). */
const corona = () => shaderQuad(`uniform float uK;
  void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q), a = atan(q.y, q.x);
    float n = fbm(vec2(a * 2.5 + uT * 0.6, r * 4.0 - uT * 1.4)), n2 = fbm(q * 5.0 + uT * 0.9);
    float rim = exp(-pow((r - 0.28) / (0.08 + 0.18 * n), 2.0));
    float flame = smoothstep(0.95, 0.3, r + (0.5 - n) * 0.5) * (0.4 + 0.6 * n2);
    float k = (rim * 0.9 + flame * 0.55) * uK * uFade * smoothstep(1.0, 0.7, r);
    if (k < 0.003) discard;
    vec3 col = mix(uColor2, uColor, clamp(rim * 1.2 - r * 0.6, 0.0, 1.0));
    gl_FragColor = vec4(col * k, min(k, 1.0)); }`, { color: 0xffc46a, color2: 0xc2300e, uniforms: { uK: { value: 0 } } });

/** The warm light the bead throws on the ground (ground layer, adds light). */
const pool = () => shaderQuad(`uniform float uK;
  void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q);
    float k = (exp(-r * r * 5.0) * 0.8 + exp(-r * r * 30.0) * 0.5) * (0.85 + 0.15 * noise(q * 5.0 + uT)) * uK * uFade;
    if (k < 0.003) discard; gl_FragColor = vec4(mix(uColor2, uColor, exp(-r * 4.0)) * k, k); }`,
  { ground: true, color: 0xffb060, color2: 0xa8320e, uniforms: { uK: { value: 0 } } });

/** A rolling ceiling of smoke over the blast (air layer: darkens what is under it). */
const smoke = (size, life) => {
  const m = shaderQuad(`void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q); float p = life();
      float grow = 0.45 + 0.55 * (1.0 - pow(1.0 - min(1.0, uT / 0.9), 3.0));
      float rr = r / grow;
      vec2 w = q * 2.2 + vec2(fbm(q * 2.0 + uT * 0.3), fbm(q * 2.0 - uT * 0.25)) * 1.2;
      float n = fbm(w - vec2(0.0, uT * 0.2));
      float d = smoothstep(1.0, 0.45, rr + (0.5 - n) * 0.6) * smoothstep(0.0, 0.2, uT);
      float hole = smoothstep(0.0, 0.5, rr + n * 0.3);                       // the fireball still burning through the middle
      float a = d * (0.4 + 0.5 * n) * mix(0.35, 1.0, hole) * (1.0 - smoothstep(0.45, 1.0, p)) * 0.8 * uFade;
      if (a < 0.003) discard;
      vec3 col = mix(uColor, uColor2, smoothstep(0.5, 0.9, n) * 0.6 + (1.0 - hole) * 0.4 * (1.0 - p));   // under-lit by the fire
      gl_FragColor = vec4(col * a, a); }`, { additive: false, air: true, life, color: 0x17120f, color2: 0x7a3418 });
  m.scale.set(size, size, 1); m.position.z = 1.6;
  return m;
};

export function delayedBlastFireball({ from, at, radius = 20, fuse = null }) {
  const R = sq(radius), D = R * 2, P = pal(FIRE);
  const d = from ? distSq(from, at) : 0, T = from ? Math.max(0.25, d / 11) : 0;   // flight time

  // the bead's flight: a heavy little sun lobbed in a high arc, shedding embers
  if (from) fx({ at: from, aim: angleDeg(from, at), cap: 700, duration: T,
    tick({ p, t, dt }) {
      const u = Math.min(1, t / T), x = d * u, z = 0.45 + (Z - 0.45) * u + Math.sin(Math.PI * u) * 1.2;
      p.emit([x, 0, z], [0, 0, 0], P[3], { size: 0.7, life: 0.04 });
      p.emit([x, 0, z], [0, 0, 0], P[1], { size: 0.35, life: 0.04 });
      p.emit([x, 0, z], [0, 0, 0], [1, 1, 1], { size: 0.16, life: 0.04 });
      for (let k = rate(260, dt); k-- > 0;) p.emit([x - rand(0, 0.2), rand(-0.05, 0.05), z], [rand(-0.4, 0.2), rand(-0.3, 0.3), rand(-0.2, 0.4)], pick(P), { size: rand(0.04, 0.1), life: rand(0.25, 0.6), drag: 1.5, gravity: 1.2 });
    } });

  // the bead hanging, swelling while it waits
  let blown = false;
  const bead = fx({ at, cap: 900, lasting: true,
    init(ctx) {
      ctx.corona = ctx.add(corona(), T); ctx.corona.position.z = Z;
      ctx.pool = ctx.add(pool(), T); ctx.pool.scale.set(R * 1.3, R * 1.3, 1);
    },
    tick({ p, t, dt, fade, add, corona, pool }) {
      const s = t - T; if (s < 0) return;
      const born = easeOut(Math.min(1, s / 0.35)), swell = 1 + 0.6 * (1 - Math.exp(-s / 10));   // damage grows each turn
      const hb = heartbeat(s), k = born * fade, glow = k * (0.8 + 0.35 * hb) * swell;
      if (s < 0.05) emit.flash(p, { at: [0, 0, Z], color: FIRE[1], size: 2.2, life: 0.2 });
      corona.scale.setScalar(2.1 * swell * (0.95 + 0.12 * hb) * Math.max(0.01, born));
      corona.material.uniforms.uK.value = k * (0.75 + 0.4 * hb);
      pool.material.uniforms.uK.value = 0.45 * glow;
      p.hold([0, 0, Z], P[3].map(c => c * 0.55 * k), { size: 2.4 * glow });                      // bloom
      p.hold([0, 0, Z], P[1].map(c => c * k), { size: 0.75 * swell });                           // the molten bead
      p.hold([0, 0, Z], [k, k, k * 0.9], { size: 0.36 * swell * (0.9 + 0.2 * hb) });             // white-hot heart
      const n = Math.min(40, 8 + Math.floor(s * 2.5));                                           // embers orbiting it, more and more
      for (let i = 0; i < n; i++) {
        const ph = i * 2.399, sp = 1.1 + (i % 5) * 0.25, a = ph + s * sp, rr = (0.5 + (i % 7) * 0.08) * swell, tilt = Math.sin(ph * 3) * 0.9;
        p.hold([Math.cos(a) * rr, Math.sin(a) * rr * Math.cos(tilt), Z + Math.sin(a) * rr * Math.sin(tilt)], P[i % 3].map(c => c * k), { size: 0.06 + (i % 3) * 0.015 });
      }
      for (let j = rate(30 * k, dt); j-- > 0;) { const v = rand(0, TAU);                         // sparks shed from the surface
        p.emit([Math.cos(v) * 0.2, Math.sin(v) * 0.2, Z], [Math.cos(v) * rand(0.2, 0.6), Math.sin(v) * rand(0.2, 0.6), rand(-0.3, 0.3)], pick(P), { size: rand(0.03, 0.06), life: rand(0.3, 0.7), drag: 1 }); }
    } });

  function detonate() {
    if (blown) return; blown = true;
    const s = Math.max(0, bead.ctx.t - T), swell = 1 + 0.6 * (1 - Math.exp(-s / 10));
    bead.end();
    const SUCK = 0.17; let boom = false;
    shake(3, 200);
    fx({ at, cap: 2400, duration: SUCK + 0.5,
      init({ p }) { emit.gather(p, { count: 420, to: [0, 0, Z], radius: [R * 0.4, R * 1.0], time: SUCK, flatten: 0.4, colors: FIRE, size: [0.07, 0.16] }); },   // light sucked in
      tick({ p, t, dt, add }) {
        if (t < SUCK) {
          const u = t / SUCK;
          p.emit([0, 0, Z], [0, 0, 0], P[1], { size: 1.4 * swell * (1 - u * 0.6), life: 0.04 });
          p.emit([0, 0, Z], [0, 0, 0], [1, 1, 1], { size: 0.5 + u * 1.4, life: 0.04, star: true });
          return;
        }
        if (boom) { if (t < SUCK + 0.5) emit.disc(p, { perSec: 400, dt, radius: R * 0.8, z: 0.2, vel: [[-0.5, 0.5], [-0.5, 0.5], [1.5, 4]], colors: FIRE, size: [0.07, 0.14], life: [0.4, 0.9], drag: 0.8 }); return; }
        boom = true;                                                                                       // BOOM
        shake(17, 650);
        emit.flash(p, { at: [0, 0, 0.6], size: R * 2.4, life: 0.12 });
        emit.flash(p, { at: [0, 0, 0.6], color: FIRE[1], size: R * 1.8, life: 0.35 });
        add(fire({ size: D * 1.25 * Math.min(1.25, swell), life: 1.35, colors: FIRE }));
        add(fire({ size: D * 0.8, life: 0.9, colors: [0xffffff, 0xfff2b0, 0xffb347, 0xd9381e], z: 0.7 }), 0.05);
        add(smoke(D * 1.5, 2.6), 0.25);
        add(ring({ radius: R * 1.7, width: 0.03, life: 0.4, color: 0xffb070 }));
        add(ring({ radius: R * 1.55, width: 0.25, life: 1.0, color: 0x5a4a3a, dust: true }), 0.04);
        add(decal("scorch", { size: D * 1.25, color: 0x150e09, life: 2.9 }), 0.1);
        add(decal("embers", { size: D * 1.15, color: 0xffd38a, color2: 0xff4a1a, life: 2.6 }), 0.35);
        for (let k = 0; k < 160; k++) { const a = rand(0, TAU), sp = rand(2, 7);                                // burning debris flung wide and high
          p.emit([Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.4], [Math.cos(a) * sp, Math.sin(a) * sp, rand(1, 4.5)], pick(P), { size: rand(0.07, 0.15), life: rand(0.6, 1.4), gravity: 4, drag: 0.7 }); }
      } });
  }

  if (fuse != null) later(fuse, detonate);
  return { end: detonate };
}

defineEffect("delayedBlastFireball", delayedBlastFireball, {
  title: "Delayed Blast Fireball", group: "Fenwick", lasting: true,
  demos: [
    { label: "hanging", args: lab => ({ from: lab.at("caster"), at: lab.at("target", 1, 0) }) },
    { label: "detonates", lasting: false, args: lab => ({ from: lab.at("caster"), at: lab.at("target", 1, 0), fuse: 2.4 }) }
  ]
});
