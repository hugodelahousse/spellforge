/**
 * Dispel Magic (Fenwick: S39 he tore away Lady Nivari's invisibility; S40 Vorthug's Mind Blank held against it).
 * Not a burst: an unravelling. A taut thread of pale light reaches from the caster to the target; the magic on the
 * target shows itself as a fine lattice of arcane filaments (two rings, a band of script, chords across), which pulls
 * tight for a beat, then snaps: the threads break apart and drift outward, their light draining from silver to grey and
 * falling as ash, while the ground under the target dims for a moment, the magic gone. `resisted: true` (Mind Blank):
 * the lattice pulls taut, flares, and holds, settling back and fading out on its own.
 * Palette: neutral silver / blue-white against grey ash; no colour of its own, since it is the absence of magic.
 */
import { shake, later } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { lightning, shaderMesh } from "../engine/meshes.js";
import { TAU, rand, pal, pick, rate, pt, distSq, angleDeg, easeIn, easeOut, smooth, lerp } from "../engine/math.js";
import { defineEffect } from "./registry.js";

const SILVER = [0xffffff, 0xe6eeff, 0xc4d4f2];
const ASH = [[0.42, 0.43, 0.46], [0.32, 0.33, 0.35], [0.55, 0.56, 0.6]];
const S = 2.6;                         // the lattice quad, squares across (its outer ring at ~0.86 squares)
const REACH = 0.22, PULL = 0.32, SNAP = 0.62;

// The magic made visible: rings, a band of script and chords, breaking into fragments as uSnap goes 0 → 1.
const LATTICE = /* glsl */`uniform float uK, uScale, uSnap, uSpin;
  float line(float d, float w) { return exp(-d * d / (w * w)) + 0.16 * exp(-d * d / (w * w * 25.0)); }   // a fine core in a soft bloom
  void main() {
    vec2 q = (vUv * 2.0 - 1.0) * uScale;
    float r = length(q), ang = atan(q.y, q.x), a = ang - uSpin;
    float brk = uSnap * 1.25;                                     // fragments vanish one by one as it snaps
    float w = 0.0065 + 0.004 * uSnap;
    // two rings, dashed where they break
    float ra = fract(a / 6.28318);
    float rings = line(r - 0.66, w) * step(brk, hash(vec2(floor(ra * 40.0), 1.0)))
                + 0.8 * line(r - 0.44, w) * step(brk, hash(vec2(floor(ra * 28.0), 2.0)));
    // a band of script between them (short strokes per cell)
    float cell = floor(ra * 30.0), f = fract(ra * 30.0), rv = (r - 0.48) / 0.14, g = 0.0;
    for (int j = 0; j < 2; j++) { float fj = float(j);
      vec2 A = vec2(hash(vec2(cell, fj + 3.0)), hash(vec2(cell, fj + 3.5))) * 0.8 + 0.1;
      vec2 B = vec2(hash(vec2(cell, fj + 4.2)), hash(vec2(cell, fj + 4.7))) * 0.8 + 0.1;
      g = max(g, smoothstep(0.08, 0.02, seg(vec2(f, rv), A, B))); }
    g *= step(0.0, rv) * step(rv, 1.0) * step(0.35, hash(vec2(cell, 9.0))) * step(brk, hash(vec2(cell, 7.0)));
    // chords across the circle, an irregular web
    float ch = 0.0;
    for (int i = 0; i < 9; i++) { float fi = float(i);
      float a0 = hash(vec2(fi, 11.0)) * 6.28318 + uSpin, a1 = a0 + 1.4 + hash(vec2(fi, 12.0)) * 2.2;
      vec2 P = 0.66 * vec2(cos(a0), sin(a0)), Q = 0.66 * vec2(cos(a1), sin(a1));
      vec2 pa = q - P, ba = Q - P; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
      float piece = step(brk, hash(vec2(floor(h * 9.0), fi + 20.0)));
      ch += line(length(pa - ba * h), w * 0.8) * piece * 0.7; }
    float shimmer = 0.62 + 0.38 * noise(q * 18.0 + vec2(uT * 2.5, -uT * 1.7));
    float haze = smoothstep(0.75, 0.0, r) * 0.06 * (1.0 - uSnap);
    float k = ((rings + g * 0.8 + ch) * shimmer + haze) * uK * uFade * smoothstep(1.0, 0.9, r);
    float core = clamp((rings + g + ch) - 0.3, 0.0, 1.0);                                  // white-hot where the threads are, pale blue in their bloom
    vec3 col = mix(mix(uColor2, uColor, core), vec3(0.46, 0.47, 0.5), smoothstep(0.0, 0.6, uSnap));
    if (k < 0.002) discard;
    gl_FragColor = vec4(col * k, min(k, 1.0)); }`;

// The dead moment: a soft shadow on the ground where the magic was (normal blending, premultiplied).
const HUSH = /* glsl */`void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q);
    float env = smoothstep(0.0, 0.12, uT) * (1.0 - smoothstep(0.25, 1.0, uT / uLife));
    float a = smoothstep(1.0, 0.35, r + (fbm(q * 3.0 + uSeed) - 0.5) * 0.3) * 0.32 * env * uFade;
    if (a < 0.002) discard; gl_FragColor = vec4(uColor * a, a); }`;

export function dispelMagic({ from, target, resisted = false }) {
  const to = pt(target), d = distSq(from, to), P = pal(SILVER);
  const follow = target.w ? target : null;

  // the thread: a bright point racing out, then a fine quivering line held taut until the snap
  fx({ at: from, aim: angleDeg(from, to), cap: 500, duration: SNAP + REACH,
    init({ add }) { add(lightning({ from: [0, 0, 0.45], to: [d, 0, 0.5], width: 0.04, life: PULL + SNAP - 0.25, color: 0xdfe8ff, branches: 0, jag: 0.035 }), REACH); },
    tick({ p, t, dt }) {
      const u = Math.min(1, t / REACH), x = d * easeOut(u);
      if (u < 1) { p.emit([x, 0, 0.45], [0, 0, 0], P[0], { size: 0.22, life: 0.05 });
        for (let k = 0; k < 6; k++) p.emit([x - rand(0, 0.3), rand(-0.02, 0.02), 0.45], [0, 0, 0], pick(P), { size: rand(0.04, 0.08), life: rand(0.12, 0.25) }); }
      else for (let k = 0; k < rate(40, dt); k++) p.emit([rand(0, d), rand(-0.02, 0.02), 0.47], [rand(-0.1, 0.1), rand(-0.1, 0.1), 0], pick(P), { size: rand(0.03, 0.06), life: rand(0.15, 0.3) });
    } });

  later(REACH, () => {
    let snapped = false;
    fx({ at: to, follow, cap: 900, duration: resisted ? 1.9 : 1.2,
      init(ctx) {
        ctx.lattice = ctx.add(shaderMesh(LATTICE, { size: S, z: 0.5, life: 2.4, color: 0xffffff, color2: 0xb8c8ec,
          uniforms: { uK: { value: 0 }, uScale: { value: 1.25 }, uSnap: { value: 0 }, uSpin: { value: 0 } } }));
      },
      tick(ctx) {
        const { p, t, dt, add, lattice } = ctx, U = lattice.material.uniforms;
        // reveal (0 → PULL): it comes into focus, turning slowly
        // pull (PULL → SNAP): it tightens inward and brightens, turning faster
        // snap (SNAP →): it breaks and spreads out, draining to grey; or, resisted, it flares and settles back
        const pull = smooth(Math.min(1, Math.max(0, (t - PULL) / (SNAP - PULL))));
        let K = smooth(Math.min(1, t / PULL)) * (1 + 0.7 * easeIn(pull)), scale = lerp(1.25, 1, smooth(Math.min(1, t / PULL))) + 0.24 * easeIn(pull), snap = 0;
        const after = t - SNAP;
        if (after > 0 && !resisted) { const s = Math.min(1, after / 0.75); snap = easeOut(s); scale = lerp(1.24, 0.72, easeOut(Math.min(1, after / 0.9))); K = 1.7 * (1 - smooth(s)) + 0.25 * (1 - s); }
        if (after > 0 && resisted) { const s = Math.min(1, after / 0.5); scale = lerp(1.24, 1, smooth(s)); K = lerp(2.6, 1, smooth(s)) * (1 - smooth(Math.max(0, (after - 0.4) / 0.9))); }
        U.uK.value = K; U.uScale.value = scale; U.uSnap.value = snap; U.uSpin.value = t * 0.25 + easeIn(pull) * 0.5 + (resisted ? 0 : 0.4 * easeOut(Math.min(1, Math.max(0, after) / 0.9)));

        const ring = S / 2 * 0.66 / scale;                                                  // the outer ring's radius now, in squares
        if (t < SNAP) for (let k = 0; k < rate(30 + 60 * pull, dt); k++) { const a = rand(0, TAU);   // sparks running along the threads
          p.emit([Math.cos(a) * ring, Math.sin(a) * ring, 0.5], [-Math.sin(a) * 0.6, Math.cos(a) * 0.6, 0], pick(P), { size: rand(0.03, 0.06), life: rand(0.15, 0.3) }); }
        if (t > PULL && t < SNAP) for (let k = 0; k < rate(70, dt); k++) { const a = rand(0, TAU), r = rand(1.2, 1.6);   // drawn in, taut
          p.emit([Math.cos(a) * r, Math.sin(a) * r, rand(0.3, 0.8)], [-Math.cos(a) * r * 2.4, -Math.sin(a) * r * 2.4, 0], pick(P), { size: rand(0.025, 0.05), life: 0.3 }); }

        if (after > 0 && !snapped) {
          snapped = true;
          if (resisted) {
            shake(2, 140);
            p.emit([0, 0, 0.5], [0, 0, 0], P[1], { size: 2.4, life: 0.25 });                  // the flare as it holds
            for (let k = 0; k < 90; k++) { const a = rand(0, TAU);
              p.emit([Math.cos(a) * ring, Math.sin(a) * ring, 0.5], [Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0], pick(P), { size: rand(0.04, 0.08), life: rand(0.3, 0.6), drag: 3, twinkle: true }); }
          } else {
            shake(3, 200);
            add(shaderMesh(HUSH, { size: S * 1.3, z: 0.01, additive: false, ground: true, life: 1.5, color: 0x04050a }));
            for (let k = 0; k < 240; k++) {                                                     // the threads breaking: fragments flung along them, outward
              const a = rand(0, TAU), r = ring * (Math.random() < 0.6 ? 1 : rand(0.3, 0.95)), out = rand(0.6, 2.2), tan = rand(-1.2, 1.2);
              const bright = k < 70;
              p.emit([Math.cos(a) * r, Math.sin(a) * r, rand(0.4, 0.6)], [Math.cos(a) * out - Math.sin(a) * tan, Math.sin(a) * out + Math.cos(a) * tan, rand(-0.2, 0.3)],
                bright ? pick(P) : pick(ASH), { size: bright ? rand(0.03, 0.06) : rand(0.04, 0.08), life: bright ? rand(0.15, 0.35) : rand(0.8, 1.6), drag: 2.4, gravity: 0.25 });
            }
          }
        }
        if (after > 0.15 && !resisted) for (let k = 0; k < rate(50 * (1 - Math.min(1, after / 1.2)), dt); k++) {   // ash settling
          const a = rand(0, TAU), r = rand(0.2, 1.1);
          p.emit([Math.cos(a) * r, Math.sin(a) * r, rand(0.4, 0.9)], [rand(-0.08, 0.08), rand(-0.08, 0.08), -rand(0.15, 0.35)], pick(ASH), { size: rand(0.03, 0.07), life: rand(1, 1.8), drag: 0.5 });
        }
      } });
  });
}

defineEffect("dispelMagic", dispelMagic, {
  title: "Dispel Magic", group: "Fenwick",
  demos: [{ label: "dispelled", args: lab => ({ from: lab.at("caster"), target: lab.token("target") }) },
    { label: "resisted", args: lab => ({ from: lab.at("caster"), target: lab.token("target"), resisted: true }) }]
});
