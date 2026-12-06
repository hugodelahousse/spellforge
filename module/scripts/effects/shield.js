/**
 * Shield (Fenwick, reaction; lasts until the start of his next turn). Nobody at the table says where the blow comes
 * from, so the ward closes all the way round him: three curved plates of pale lavender force, each etched with a fine
 * runic lattice and two bands of glyphs, snap shut around him with a flash. The blow that called it lands on one plate
 * (a ripple runs out across it, sparks skitter off), then the plates settle to a faint glassy shimmer and turn slowly
 * around him, glints running over the runes, until it ends and they crumble into motes from the edges in.
 * data: { token, from? }  from = where the blow came from, if known (the struck plate faces it); else a random side.
 * Lasting: the binding ends it at the start of his next turn.
 */
import { THREE, shake } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { shaderQuad, ring } from "../engine/meshes.js";
import { TAU, D2R, rand, pal, pick, rate, pt, angleDeg } from "../engine/math.js";
import { defineEffect } from "./registry.js";

const LAV = [0xffffff, 0xe6dcff, 0xc4b0ff, 0x9a7cff];
const R = 0.78, HALF = 54 * D2R, EL = 62 * D2R;   // a plate: radius (squares), half-width and height (radians)
const PLATES = 3, TURN = 0.12;                     // three plates, a slow turn (rad/s)
const HIT = 0.14;                                  // s: the blow lands

/** A plate: a patch of sphere centred on +x, u across (azimuth), v up (elevation). */
function plateGeo(su = 26, sv = 12) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= sv; j++) for (let i = 0; i <= su; i++) {
    const u = i / su, v = j / sv;
    pos.push(...shellPoint(0, u, v)); uv.push(u, v);
  }
  for (let j = 0; j < sv; j++) for (let i = 0; i < su; i++) { const a = j * (su + 1) + i, b = a + su + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
/** The point at (u, v) on a plate whose centre faces angle `c` (radians). */
function shellPoint(c, u, v) {
  const a = c + (u - 0.5) * 2 * HALF, e = v * EL;
  return [Math.cos(e) * Math.cos(a) * R, Math.cos(e) * Math.sin(a) * R, Math.sin(e) * R * 0.9 + 0.05];
}

const PLATE = `uniform float uHit;
  void main() { float u = vUv.x, v = vUv.y, t = uT;
    vec2 q = vec2((u - 0.5) * 2.0, v);                                          // roughly isotropic on the plate
    float snap = smoothstep(0.0, 0.08, t);
    float edges = smoothstep(0.0, 0.1, u) * smoothstep(1.0, 0.9, u) * smoothstep(1.0, 0.8, v);
    // crumbling from the edges in as it ends (uFade 1 → 0)
    float n = fbm(q * 5.0 + 3.0);
    float edgeDist = min(min(u, 1.0 - u) * 2.0, 1.0 - v);
    float thr = (1.0 - uFade) * 1.35;
    float keep = smoothstep(thr - 0.06, thr + 0.02, n * 0.7 + edgeDist * 0.9);
    float burn = exp(-pow((n * 0.7 + edgeDist * 0.9 - thr) * 22.0, 2.0)) * step(0.01, thr);   // bright crumbling edge
    // the runic lattice: a fine skewed grid that comes and goes in drifting patches, and two bands of glyphs
    vec2 g = vec2(q.x * 9.0 + q.y * 4.5, q.x * 9.0 - q.y * 4.5);
    vec2 f = abs(fract(g) - 0.5);
    float lines = exp(-min(f.x, f.y) * 34.0) * smoothstep(0.3, 0.65, noise(q * 2.2 + vec2(t * 0.4, -t * 0.25)));
    float rune = 0.0;
    for (int b = 0; b < 2; b++) {
      float v0 = b == 0 ? 0.14 : 0.74, bh = 0.07;
      float inBand = step(abs(v - v0), bh);
      float cu = u * 28.0, ci = floor(cu), cf = fract(cu), cv = (v - v0) / bh;   // one glyph per cell: strokes from its hash
      float h1 = hash(vec2(ci, float(b))), h2 = hash(vec2(ci, float(b) + 7.0));
      float stem = exp(-abs(cf - 0.3 - 0.4 * h1) * 30.0) * step(abs(cv), 0.7);
      float bar = exp(-abs(cv - (h2 - 0.5) * 1.2) * 14.0) * step(0.2, cf) * step(cf, 0.8) * step(0.35, h2);
      float slash = exp(-abs(cf - 0.5 - cv * 0.3 * sign(h1 - 0.5)) * 26.0) * step(0.6, h1) * step(abs(cv), 0.6);
      rune += (max(max(stem, bar), slash) * 0.9 + exp(-pow((abs(cv) - 1.0) * 6.0, 2.0)) * 0.35) * inBand;
    }
    float lattice = lines * 0.6 + rune * (0.7 + 0.3 * noise(vec2(u * 8.0 - t, v)));
    // the blow (on the struck plate only): a ripple running out from where it landed
    float d = length(q - vec2(0.0, 0.38)), th = max(0.0, t - uHit);
    float wave = exp(-pow((d - th * 2.6) * 9.0, 2.0)) * exp(-th * 2.2) * step(uHit, t);
    float core = exp(-d * 9.0) * exp(-th * 5.0) * step(uHit, t);
    float rim = exp(-pow((1.0 - v) * 14.0, 2.0)) * 0.9 + exp(-pow(min(u, 1.0 - u) * 18.0, 2.0)) * 0.6;
    float shimmer = 0.75 + 0.25 * sin(q.x * 9.0 - t * 3.0 + n * 6.0);
    float flash = exp(-t * 12.0) * 1.2;
    float settle = 0.75 + 0.6 * exp(-t * 1.6);                                   // bright as it snaps shut, then a faint hold
    float breath = 0.9 + 0.1 * sin(t * 1.7);
    float k = (0.32 * shimmer + lattice * 2.1 * settle * breath + rim * 1.5 * settle + wave * (1.0 + lattice * 2.0) + core * 1.8 + flash) * edges * snap;
    k = k * keep + burn * 0.9 * edges;
    k *= smoothstep(0.0, 0.25, uFade);
    if (k < 0.003) discard;
    vec3 col = mix(uColor2, uColor, clamp(lattice * 0.5 + wave + core + burn * 0.5 + rim * 0.3, 0.0, 1.0));
    gl_FragColor = vec4(col * k, min(k, 1.0)); }`;

export function shield({ token, from = null }) {
  const at = pt(token), aim = from ? angleDeg(at, from) : rand(0, 360), P = pal(LAV);
  const geo = plateGeo();
  let hit = false, crumbling = false;
  const angleOf = (i, t) => i * TAU / PLATES + t * TURN;   // plate i's centre (move space: plate 0 faces the blow at t = 0)
  return fx({
    at, aim, follow: token?.w ? token : null, cap: 900, lasting: true,
    init(ctx) {
      ctx.geos.push(geo);
      ctx.plates = Array.from({ length: PLATES }, (_, i) => {
        const m = shaderQuad(PLATE, { color: 0xffffff, color2: 0x8a6ae0, uniforms: { uHit: { value: i === 0 ? HIT : 1e9 } } });
        m.geometry = geo; m.scale.set(1, 1, 1); m.rotation.z = angleOf(i, 0);
        return ctx.add(m);
      });
      emit.flash(ctx.p, { at: [0, 0, 0.4], color: 0xd9c8ff, size: 2.4, life: 0.14 });            // it snaps shut
      ctx.add(ring({ radius: R * 1.25, width: 0.03, life: 0.4, color: 0xc4b0ff }));                 // where the plates meet the floor
      for (let k = 0; k < 70; k++) { const s = shellPoint(rand(0, TAU), 0.5, rand(0, 0.9));          // the force condensing onto it
        ctx.p.emit([s[0] * 1.7, s[1] * 1.7, s[2]], [-s[0] * 7, -s[1] * 7, 0], pick(P), { size: rand(0.04, 0.08), life: 0.1 }); }
    },
    tick({ p, t, dt, fade, add, plates }) {
      plates.forEach((m, i) => { m.rotation.z = angleOf(i, t); });
      const onPlate = (i, u, v) => shellPoint(angleOf(i, t), u, v);
      if (t >= HIT && !hit) {                                                                       // the blow lands on plate 0
        hit = true;
        shake(3, 140);
        const c = onPlate(0, 0.5, 0.38), a0 = angleOf(0, t);
        emit.flash(p, { at: c, size: 1.2, life: 0.1, star: true });
        emit.flash(p, { at: c, color: 0x9a7cff, size: 2.0, life: 0.3 });
        add(ring({ radius: 1.1, width: 0.025, life: 0.35, color: 0xb9a0ff }));
        for (let k = 0; k < 90; k++) {                                                              // sparks skittering off its face, thrown aside
          const a = a0 + rand(0.5, 1.4) * (k % 2 ? 1 : -1), sp = rand(2, 6);
          p.emit(c, [Math.cos(a0) * 0.8 + Math.cos(a) * sp * 0.7, Math.sin(a0) * 0.8 + Math.sin(a) * sp * 0.7, rand(-0.5, 1.5)], pick(k % 4 ? P : [[1, 0.85, 0.6]]),
            { size: rand(0.03, 0.07), life: rand(0.2, 0.5), drag: 3.5, gravity: 3, star: k % 9 === 0 });
        }
      }
      if (fade === 1) for (let k = 0; k < rate(t < 1.2 ? 30 : 9, dt); k++)                           // glints running over the runes
        p.emit(onPlate(Math.floor(rand(0, PLATES)), rand(0.1, 0.9), rand(0.05, 0.85)), [0, 0, 0], pick(P), { size: rand(0.04, 0.07), life: rand(0.15, 0.4), star: Math.random() < 0.3 });
      if (fade < 1) {                                                                               // it ends: crumbling into motes
        if (!crumbling) { crumbling = true; emit.flash(p, { at: [0, 0, 0.4], color: 0x9a7cff, size: 1.6, life: 0.2 }); }
        for (let k = 0; k < rate(260 * fade, dt); k++) {
          const s = onPlate(Math.floor(rand(0, PLATES)), rand(0, 1), rand(0, 0.95));
          p.emit(s, [s[0] * 0.4 + rand(-0.1, 0.1), s[1] * 0.4 + rand(-0.1, 0.1), rand(0.2, 0.6)], pick(P), { size: rand(0.03, 0.07), life: rand(0.4, 0.8), drag: 1.5, twinkle: true });
        }
      }
    }
  });
}
defineEffect("shield", shield, {
  title: "Shield", group: "Fenwick", lasting: true,
  demos: [
    { label: "blocks a blow", args: lab => ({ token: lab.token("caster"), from: lab.at("foe") }) },
    { label: "unknown attacker", args: lab => ({ token: lab.token("caster") }) }
  ]
});
