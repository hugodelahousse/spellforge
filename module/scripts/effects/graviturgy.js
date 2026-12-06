/**
 * Fenwick's graviturgy / dunamancy: space bent by weight. Never described at the table beyond "a purple fissure" (how
 * Fenwick arrived) and Vorthug's gravity spell that "crushed the battlefield: terrain collapsed and warped". Palette:
 * violet-black void, cold lavender light at the edges, grey dust and grit. Each its own motion:
 *   pulseWave        a 30 ft cone of warped space: bent fronts of pressure roll out along the cone (or in, for a pull),
 *                    each a dark trough with a thin lavender crest, dragging dust and grit along the ground with it
 *   gravitySinkhole  a pinpoint of black swells into a small dark sphere ringed by a thin accretion disc; dust and motes
 *                    spiral in from 20 ft while the ground sags into a swirling dent; then it collapses with a thump
 *                    and leaves a cracked basin
 *   gravityFissure   a 100 ft ravine tears open from the caster outward: the ground splits along a jagged line glowing
 *                    violet in its depths, rubble jumps and slams down, dust plumes off both lips, and motes are dragged
 *                    in from either side
 */
import { shake } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { decal, ring, shaderQuad } from "../engine/meshes.js";
import { TAU, sq, rand, rgb, pal, pick, rate, angleDeg, smooth } from "../engine/math.js";
import { defineEffect } from "./registry.js";

const VOID = 0x07040d, DEEP = 0x2a1a4a, LAV = 0xb9a8ff, PALE = 0xe8e0ff;
const DUST = [0x5e566e, 0x6e6480, 0x4a4258];          // dim: additive points, so dust stays a haze, not a glow
const GRIT = [0x9a8cc0, 0xc8bce8];

/* ---------------- Pulse Wave ---------------- */

const WAVES = 4, STAGGER = 0.14, TRAVEL = 0.6;          // fronts, s between them, s to cross the cone
const SPEEDS = [1.0, 0.88, 1.1, 0.93];                   // each front a little faster or slower: not concentric

/** The cone's fronts in a fragment shader: `crest` (additive light) or `trough` (darkening, normally blended). */
const coneFrag = mode => `uniform float uR, uS, uPull;
  float fbm2(vec2 p) { return noise(p) * 0.62 + noise(p * 2.03 + 5.1) * 0.38; }   // cheap: this runs 4 fronts per pixel
  float front(float i, float sp) { float s = (uT - i * ${STAGGER.toFixed(2)}) * uR / ${TRAVEL.toFixed(2)} * sp; return uPull > 0.5 ? uR - s : s + 0.35; }
  void main() {
    vec2 pos = vec2(vUv.x * uS, (vUv.y - 0.5) * uS);
    float r = length(pos), ang = atan(pos.y, pos.x), side = sign(ang);
    // the cone's sides: a ragged, drifting limit, faded over a wide band (no straight cuts)
    float lim = 0.47 + (fbm2(vec2(r * 0.9 + side * 13.0, uT * 0.9)) - 0.5) * 0.34;
    float cone = smoothstep(lim, lim - 0.26, abs(ang)) * smoothstep(0.15, 0.7, r) * smoothstep(uR * 1.06, uR * 0.78, r);
    float rag = (fbm(pos * 2.8 + vec2(uT * 2.5, -uT * 1.5)) - 0.5) * 0.3 + (noise(pos * 7.0 - uT * 4.0) - 0.5) * 0.025;   // ragged crest
    float crest = 0.0, trough = 0.0, wake = 0.0;
    float SP[${WAVES}]; ${SPEEDS.map((s, i) => `SP[${i}] = ${s.toFixed(2)};`).join(" ")}
    for (int k = 0; k < ${WAVES}; k++) {
      float i = float(k), rc = front(i, SP[k]);
      float live = step(i * ${STAGGER.toFixed(2)}, uT) * smoothstep(0.1, 0.8, rc) * smoothstep(uR * 1.06, uR * 0.7, rc) * (1.0 - i * 0.15);
      float bend = (noise(vec2(ang * 2.2 + i * 3.7, uT * 0.8 + i)) - 0.5) * 0.3 + ang * ang * 1.1;   // the front sags at its flanks
      float d = r - rc + bend + rag;
      float behind = uPull > 0.5 ? d : -d;
      // broken along its length: thick here, thin there, gaps between
      float along = fbm2(vec2(ang * 6.0 + i * 7.3, rc * 0.35 + i));
      float body = smoothstep(0.2, 0.5, along);
      float wd = 0.035 + 0.085 * along * along;
      float wisp = smoothstep(0.52, 0.85, fbm2(vec2(ang * 16.0 + i * 5.0, behind * 2.5 - uT * 5.0))) * smoothstep(-0.05, 0.1, behind) * exp(-max(behind, 0.0) * 2.6);
      crest += (exp(-pow(d / wd, 2.0)) * 0.85 * body + exp(-pow((behind + 0.12) / 0.22, 2.0)) * 0.3 * (0.4 + 0.6 * body) + wisp * 0.45) * live;
      wake += smoothstep(0.0, 0.3, behind) * exp(-behind * 1.6) * live;
      trough += exp(-pow((behind - 0.38) / (0.24 + 0.16 * along), 2.0)) * live * (0.45 + 0.55 * body);
    }
    float grain = 0.65 + 0.35 * fbm2(pos * 3.5 + vec2(uT * 2.0, 0.0));
    float f = uFade * (1.0 - smoothstep(0.7, 1.0, life()));
    ${mode === "crest"
    ? `float k = (crest + wake * 0.06 * fbm2(pos * 6.0 - uT * 4.0)) * cone * grain * f * 0.9; if (k < 0.002) discard;
       gl_FragColor = vec4(mix(uColor2, uColor, clamp(crest - 0.4, 0.0, 1.0)) * k, min(k, 1.0));`
    : `float a = clamp(trough, 0.0, 1.0) * cone * grain * f * 0.62; if (a < 0.002) discard;
       gl_FragColor = vec4(uColor * a, a);`} }`;

export function pulseWave({ from, to, pull = false, radius = 30 }) {
  const R = sq(radius), S = R * 1.12, half = Math.atan(0.5), v = R / TRAVEL;
  const frontAt = (i, t) => { const s = (t - i * STAGGER) * v * SPEEDS[i]; return pull ? R - s : s + 0.35; };
  shake(5, 300);
  return fx({
    at: from, aim: angleDeg(from, to), cap: 2200, duration: STAGGER * (WAVES - 1) + TRAVEL / Math.min(...SPEEDS) + 0.1,
    init({ p, add }) {
      for (const mode of ["trough", "crest"]) {
        const m = shaderQuad(coneFrag(mode), { additive: mode === "crest", ground: mode === "trough", life: 1.5,
          color: mode === "crest" ? PALE : VOID, color2: 0x7a5cd0,
          uniforms: { uR: { value: R }, uS: { value: S }, uPull: { value: pull ? 1 : 0 } } });
        m.scale.set(S, S, 1); m.position.set(S / 2, 0, mode === "crest" ? 0.04 : 0.01);
        add(m);
      }
      add(ring({ radius: 0.9, width: 0.14, life: 0.45, color: 0x3a3048, dust: true }));     // the thump where he stands
      emit.flash(p, { at: [0.25, 0, 0.3], color: 0x5a46a0, size: 1.3, life: 0.16 });
      emit.cone(p, { count: 40, at: [0.3, 0, 0.1], spread: 26, speed: [1, 3], up: [0, 0.3], colors: DUST, size: [0.1, 0.2], life: [0.3, 0.6], drag: 3 });
    },
    tick({ p, t, dt }) {
      const dir = pull ? -1 : 1;
      for (let i = 0; i < WAVES; i++) {
        if (t < i * STAGGER) continue;
        const rc = frontAt(i, t);
        if (rc < 0.5 || rc > R) continue;
        for (let k = rate(24 * (1 - i * 0.15), dt); k-- > 0;) {                              // puffs kicked up behind it, here and there
          const a = rand(-half, half) * 1.1, r = rc - dir * rand(0.1, 0.6), c = Math.cos(a), s = Math.sin(a);
          for (let n = Math.floor(rand(6, 16)); n-- > 0;)
            p.emit([r * c + rand(-0.15, 0.15), r * s + rand(-0.15, 0.15), 0.05], [c * dir * rand(0.6, 2.2) + rand(-0.5, 0.5), s * dir * rand(0.6, 2.2) + rand(-0.5, 0.5), rand(0.2, 0.9)],
              rgb(pick(DUST)), { size: rand(0.14, 0.28), life: rand(0.5, 1.0), drag: 2.2, gravity: 0.4 });
        }
        for (let k = rate(300 * (1 - i * 0.15) * (0.4 + 1.2 * Math.random()), dt); k-- > 0;) {   // dust and grit dragged with the front, gusting
          const a = rand(-half, half) * rand(0.6, 1.1), r = rc - dir * rand(0, 0.35), sp = dir * rand(2.5, 6);
          const c = Math.cos(a), s = Math.sin(a), grit = Math.random() < 0.25;
          for (let n = 0; n < 3; n++)                                                          // a short streak, not a dot
            p.emit([(r - dir * n * 0.07) * c, (r - dir * n * 0.07) * s, 0.05 + rand(0, 0.08)], [c * sp, s * sp, rand(0, 0.25)],
              rgb(pick(grit ? GRIT : DUST)), { size: grit ? rand(0.04, 0.06) : rand(0.1, 0.2) * (1 - n * 0.2), life: rand(0.2, 0.4), drag: 3.2 });
        }
      }
    }
  });
}

/* ---------------- Gravity Sinkhole ---------------- */

const SWELL = 0.3, COLLAPSE = 1.55;

/** The sagging ground: a dark basin whose texture is wound in toward the centre until the collapse (normal blend). */
const DENT = `uniform float uTC;
  void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q);
    float grow = smoothstep(0.0, uTC, uT), tt = min(uT, uTC);
    float sw = tt * 1.4 + (1.0 - r) * 4.5 * grow;                         // wound tighter toward the middle
    vec2 w = mat2(cos(sw), -sin(sw), sin(sw), cos(sw)) * q;
    float n = fbm(w * 4.0 + 3.0), streak = smoothstep(0.5, 0.75, fbm(w * vec2(2.0, 9.0) + 7.0));
    float basin = pow(smoothstep(1.0, 0.0, r), 1.4);
    float after = smoothstep(uTC, uTC + 0.1, uT);
    float a = basin * (0.36 + 0.36 * n + 0.22 * streak) * (0.35 + 0.65 * grow) * (1.0 + 0.4 * after);
    a *= uFade * (1.0 - smoothstep(0.65, 1.0, life()));
    vec3 col = mix(uColor, uColor2, streak * 0.5);
    if (a < 0.002) discard; gl_FragColor = vec4(col * a, a); }`;

/** The dark sphere: black, with a soft dimming halo (air: drawn over the tokens). uK = its radius in this quad (0..1). */
const CORE = `uniform float uK;
  void main() { vec2 q = vUv * 2.0 - 1.0; float rr = length(q) / max(uK, 0.001);
    float a = smoothstep(1.0, 0.9, rr) + smoothstep(2.4, 1.0, rr) * 0.45;
    a = min(a, 1.0) * uFade * step(0.002, uK);
    if (a < 0.002) discard; gl_FragColor = vec4(uColor * a, a); }`;

/** The accretion disc and the bright rim of the sphere, streaked and turning (additive). Same uK as CORE. */
const DISC = `uniform float uK, uSpin;
  void main() { vec2 q = vUv * 2.0 - 1.0; float rr = length(q) / max(uK, 0.001);
    float s = uSpin; vec2 w = mat2(cos(s), -sin(s), sin(s), cos(s)) * q;
    float streaks = 0.3 + 1.0 * fbm(vec2(rr * 7.0, 0.0) + normalize(w + 1e-4) * 1.8);
    float disc = exp(-pow((rr - 1.7) / 0.45, 2.0)) * streaks * streaks;
    float rim = exp(-pow((rr - 1.07) / 0.09, 2.0)) * (0.25 + 0.75 * fbm(w * 5.0 / max(uK, 0.1) + 2.0)) * 0.9;
    float k = (disc * 1.1 + rim) * uFade * step(0.002, uK);
    if (k < 0.002) discard;
    gl_FragColor = vec4(mix(uColor2, uColor, clamp(rim + disc * 0.3, 0.0, 1.0)) * k, min(k, 1.0)); }`;

export function gravitySinkhole({ at, radius = 20 }) {
  const R = sq(radius), D = R * 2.2, Q = 2.4;            // Q: the sphere's quads, in squares
  const MAXK = 0.5 / (Q / 2);                             // sphere radius 0.5 sq
  return fx({
    at, cap: 2600, duration: COLLAPSE + 0.5,
    init(ctx) {
      const { add } = ctx;
      const dent = shaderQuad(DENT, { additive: false, ground: true, life: 4.2, color: VOID, color2: DEEP, uniforms: { uTC: { value: COLLAPSE } } });
      dent.scale.set(D, D, 1); dent.position.z = 0.01; add(dent);
      ctx.core = shaderQuad(CORE, { additive: false, air: true, life: COLLAPSE + 0.2, color: VOID, uniforms: { uK: { value: 0 } } });
      ctx.core.scale.set(Q, Q, 1); ctx.core.position.z = 0.5; add(ctx.core);
      ctx.disc = shaderQuad(DISC, { life: COLLAPSE + 0.2, color: 0xd4c8ff, color2: 0x5a3cb8, uniforms: { uK: { value: 0 }, uSpin: { value: 0 } } });
      ctx.disc.scale.set(Q * 1.6, Q * 1.6, 1); ctx.disc.position.z = 0.52; ctx.disc.rotation.x = 0.55; add(ctx.disc);
      ctx.bodies = [];
      ctx.collapsed = false;
    },
    tick(ctx) {
      const { p, t, dt, add, core, disc, bodies } = ctx;
      // the sphere: a pinpoint swelling, breathing, then gone in an instant at the collapse
      const k = t < SWELL ? smooth(t / SWELL) : t < COLLAPSE ? 1 + 0.08 * Math.sin(t * 9) : Math.max(0, 1 - (t - COLLAPSE) / 0.08);
      core.material.uniforms.uK.value = MAXK * k * (t < COLLAPSE ? 1 + 0.15 * (t - SWELL) / (COLLAPSE - SWELL) : 1);
      disc.material.uniforms.uK.value = core.material.uniforms.uK.value * (Q / (Q * 1.6));
      disc.material.uniforms.uSpin.value = -t * 4;
      if (t < COLLAPSE) {
        // dust, grit and motes from the whole 20 ft, spiralling in (true orbits, not straight lines)
        for (let n = rate(t < 0.15 ? 0 : 260, dt); n-- > 0;) {
          const kind = Math.random();
          bodies.push({ r: rand(0.5, 1.02) * R, a: rand(0, TAU), z: kind < 0.6 ? rand(0.03, 0.12) : rand(0.1, 0.9),
            col: rgb(kind < 0.6 ? pick(DUST) : kind < 0.92 ? pick(GRIT) : PALE), size: kind < 0.6 ? rand(0.1, 0.2) : rand(0.03, 0.07), star: kind > 0.97 });
        }
        for (let i = bodies.length; i-- > 0;) {
          const b = bodies[i];
          b.r -= (0.4 + 3.2 / (b.r + 0.4)) * dt * (0.6 + t);              // falling in faster as it deepens
          b.a += (2.6 / (b.r + 0.35)) * dt;
          b.z += (0.45 - b.z) * dt * 1.5 / (b.r + 0.5);                      // drawn up toward the sphere at the end
          if (b.r < 0.45) { bodies.splice(i, 1); continue; }
          const pos = [Math.cos(b.a) * b.r, Math.sin(b.a) * b.r, b.z];
          const glow = 1 + 1.6 / (b.r + 0.3); p.hold(pos, b.col.map(c => Math.min(1, c * glow)), { size: b.size, star: b.star });
          if (b.r < 1.6 && Math.random() < 0.5) p.emit(pos, [0, 0, 0], b.col.map(c => c * 0.6), { size: b.size * 0.8, life: 0.12 });   // smeared as it whips round
        }
        p.hold([0, 0, 0.5], rgb(0x2a1a50), { size: 1.6 * k });              // a faint violet bloom round the dark
      } else if (!ctx.collapsed) {
        ctx.collapsed = true;                                                // the collapse: a thump, a flash sucked inward
        bodies.length = 0;
        shake(13, 520);
        emit.flash(p, { at: [0, 0, 0.5], color: PALE, size: 2.4, life: 0.1, star: true });
        emit.sphere(p, { count: 120, at: [0, 0, 0.5], radius: [1.2, 2], speed: -14, colors: [PALE, LAV, 0x8a6ad8], size: [0.04, 0.09], life: 0.12 });
        add(ring({ radius: R * 1.05, width: 0.2, life: 0.9, color: 0x4a4050, dust: true }));
        add(ring({ radius: R * 0.6, width: 0.012, life: 0.3, color: 0x6a58a8 }));
        add(decal("cracks", { size: R * 1.25, color: 0x0a0610, color2: 0x8a809a, life: 2.6 }));
        emit.burst(p, { count: 90, at: [0, 0, 0.05], from: [0.3, 1], speed: [2, 5], up: [0.2, 1.2], colors: DUST, size: [0.12, 0.24], life: [0.4, 0.9], drag: 3, gravity: 3 });
      }
    }
  });
}

/* ---------------- Gravity Fissure ---------------- */

const OPEN = 0.6;   // s for the tear to run its full length

/** The ravine in the ground (normal blend): a jagged split with pale lips, hairline cracks off it, a sag either side. */
const RAVINE = (glow) => `uniform float uL, uW, uV;
  float centre(float x) { return zig(x * 1.1, 1.0) * 0.32 + zig(x * 3.7, 2.0) * 0.09 + zig(x * 11.0, 3.0) * 0.025; }
  void main() {
    float x = vUv.x * uL, y = (vUv.y - 0.5) * uW * 2.0;
    float front = uT * uV;
    float open = smoothstep(front, front - 1.5, x) * smoothstep(0.0, 0.5, x) * smoothstep(uL, uL - 0.6, x);
    float w = (0.14 + 0.12 * noise(vec2(x * 1.3, 4.0))) * open;
    float d = abs(y - centre(x));
    float f = uFade * (1.0 - smoothstep(0.7, 1.0, life()));
    ${glow
    ? `float deep = open * smoothstep(w * 0.9 + 0.001, 0.0, d) * (0.55 + 0.45 * fbm(vec2(x * 2.5 - uT * 1.2, y * 9.0)));
       float tip = exp(-pow((x - front) / 0.5, 2.0)) * exp(-d * 5.0) * step(front, uL + 0.5) * 1.3;
       float k = (deep * (0.8 + 0.2 * sin(uT * 3.0 + x)) + tip) * f;
       if (k < 0.002) discard;
       gl_FragColor = vec4(mix(uColor2, uColor, deep * 0.6 + tip * 0.5) * k, min(k, 1.0));`
    : `float crack = smoothstep(w * 1.15 + 0.001, w * 0.85, d) * step(0.01, open);   // (+0.001: smoothstep(0, 0) is NaN)
       float lip = exp(-pow((d - w * 1.6) / 0.07, 2.0)) * open * 0.5;
       float sag = exp(-pow(d / 1.0, 2.0)) * 0.34 * open * (0.7 + 0.3 * fbm(vec2(x, y) * 3.0));
       float hair = smoothstep(0.025, 0.0, vborder(vec2(x, y) * 1.6)) * exp(-d * 2.2) * open * 0.7;
       float aD = max(max(crack * 0.95, hair), sag);
       float aL = lip * (1.0 - aD);
       float a = (aL + aD * (1.0 - aL)) * f;
       vec3 col = (uColor2 * aL + uColor * aD * (1.0 - aL)) / max(aL + aD * (1.0 - aL), 0.0001);
       if (a < 0.002) discard; gl_FragColor = vec4(col * a, a);`} }`;

export function gravityFissure({ from, to, length = 100 }) {
  const L = sq(length), W = 1.4, V = L / OPEN, seed = rand(0, 100);
  shake(7, 750);
  return fx({
    at: from, aim: angleDeg(from, to), cap: 3200, duration: 2.6,
    init({ add }) {
      for (const glow of [false, true]) {
        const m = shaderQuad(RAVINE(glow), { additive: glow, ground: true, life: 3.6, color: glow ? 0xd8c8ff : VOID, color2: glow ? 0x5a32c8 : 0x9a90a8,
          uniforms: { uL: { value: L }, uW: { value: W }, uV: { value: V }, uSeed: { value: seed } } });   // one seed: the glow sits in the crack
        m.renderOrder = glow ? 1 : 0;
        m.scale.set(L, W * 2, 1); m.position.set(L / 2, 0, glow ? 0.02 : 0.01);
        add(m);
      }
    },
    tick({ p, t, dt }) {
      const front = Math.min(L, t * V), prev = Math.min(L, Math.max(0, t - dt) * V);
      // as the tear passes: grit jumps up off the split, the tip flares
      if (prev < L) {
        for (let n = Math.ceil((front - prev) * 26); n-- > 0;) {
          const x = rand(prev, front), y = rand(-0.25, 0.25);
          p.emit([x, y, 0.05], [rand(-0.3, 0.3), Math.sign(y) * rand(0.2, 0.8), rand(1.2, 2.6)], rgb(pick(DUST)), { size: rand(0.1, 0.2), life: rand(0.35, 0.55), gravity: 9, drag: 0.5 });
          if (n % 3 === 0) p.emit([x, y * 0.3, 0.05], [0, 0, rand(0.8, 1.6)], rgb(pick(GRIT)), { size: rand(0.03, 0.06), life: rand(0.25, 0.45), gravity: 6 });
        }
        p.emit([front, 0, 0.15], [0, 0, 0], rgb(LAV), { size: 0.9, life: 0.08 });
      }
      // ~0.35 s behind the tear: the rubble slams down, dust rolls off both lips
      const slamA = Math.min(L, Math.max(0, t - 0.35) * V), slamB = Math.min(L, Math.max(0, t - 0.35 - dt) * V);
      for (let n = Math.ceil((slamA - slamB) * 34); n-- > 0;) {
        const x = rand(slamB, slamA), s = Math.random() < 0.5 ? -1 : 1;
        p.emit([x, s * rand(0.2, 0.4), 0.06], [rand(-0.4, 0.4), s * rand(0.8, 2.2), rand(0.1, 0.5)], rgb(pick(DUST)), { size: rand(0.22, 0.4), life: rand(0.7, 1.3), drag: 2.4 });
      }
      // the pull: motes from 10 ft either side dragged into the split, while it holds open
      if (t < 2.2) for (let n = rate(L * 9, dt); n-- > 0;) {
        const x = rand(0.3, Math.max(0.4, front)), s = Math.random() < 0.5 ? -1 : 1, y = s * rand(0.4, 2), sp = rand(2, 3.5);
        p.emit([x, y, rand(0.05, 0.3)], [0, -s * sp, -0.05], rgb(pick([LAV, 0x8a78c0, ...GRIT])), { size: rand(0.03, 0.07), life: Math.abs(y) / sp, star: Math.random() < 0.08 });
      }
    }
  });
}

defineEffect("pulseWave", pulseWave, {
  title: "Pulse Wave", group: "Fenwick",
  demos: [
    { label: "push", args: lab => ({ from: lab.at("caster"), to: lab.at("target") }) },
    { label: "pull", args: lab => ({ from: lab.at("caster"), to: lab.at("target"), pull: true }) }
  ]
});
defineEffect("gravitySinkhole", gravitySinkhole, {
  title: "Gravity Sinkhole", group: "Fenwick",
  demos: [{ args: lab => ({ at: lab.at("target", 0.5, 1) }) }]
});
defineEffect("gravityFissure", gravityFissure, {
  title: "Gravity Fissure", group: "Fenwick",
  demos: [{ args: lab => ({ from: lab.at("caster"), to: lab.at("target") }) }]
});
