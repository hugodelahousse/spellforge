/**
 * Wall of Fire (Fenwick, concentration): a real standing curtain of flame, seen from above, burning on ONE side.
 * A band of fire runs along the wall's line (or round its ring): a broken white-hot seam at its root, tongues licking
 * out into orange and red, torn by turbulence and flickering, some stretches fiercer than others. The damaging side is
 * unmistakable: its flames lean and spill that way, and a 10 ft deep zone of searing heat lies on the floor there, a warm
 * pooled glow wavering with heat shimmer, embers and flame licks drifting over it. The other side is cool: soot on the
 * floor, little light, dark smoke rolling off it. The line's ends are rounded off, every edge falls away softly. It
 * rises from a seam of fire over ~0.6 s and dies down when the spell ends.
 *   line  { at, to }               up to 60 ft long; side: 1 (default) burns on the left of at→to (move space +y), -1 the right
 *   ring  { at, radius = 20 }      side: 1 (default) burns inside, -1 outside
 */
import { fx } from "../engine/fx.js";
import { shaderQuad } from "../engine/meshes.js";
import { TAU, sq, rand, pal, pick, rate, angleDeg, distSq, easeOut } from "../engine/math.js";
import { FIRE_RAMP, FLAME, EMBER, smokePuff } from "./fire-bolt.js";
import { defineEffect } from "./registry.js";

const W = 3.0;      // half-width of the wall's quads, squares: the hot zone (2) and its falloff
const ZONE = 2;     // the damaging side's reach: 10 ft

/**
 * The wall's coordinates in GLSL: `along` (squares along the wall), `across` (squares off its line, + on the hot side)
 * and `ex` (squares past the end of a straight wall, 0 along it: its ends are rounded off with it).
 */
const COORDS = `uniform float uLen, uRing, uSide, uGrow, uW, uHeat;
  void coords(out float along, out float across, out float ex) {
    if (uRing > 0.5) { vec2 q = (vUv * 2.0 - 1.0) * (uLen + uW); float r = length(q);
      along = (atan(q.y, q.x) + 3.14159) * uLen; across = (uLen - r) * uSide; ex = 0.0; }
    else { along = (vUv.x - 0.5) * (uLen + 2.0 * uW) + uLen * 0.5; across = (vUv.y - 0.5) * 2.0 * uW * uSide;
      ex = max(max(-along, along - uLen), 0.0); }
  }`;
// noise along the wall, `f` waves per square along it; on a ring it is sampled on the circle, so it wraps without a seam
const NOISE = `float wn(float along, float y, float f) {
    if (uRing > 0.5) { float a = along / uLen; vec2 c = vec2(cos(a), sin(a)) * uLen * f; return fbm(c + vec2(y, -y * 0.7)); }
    return fbm(vec2(along * f, y)); }
  float wn1(float along, float y, float f) {                                    // one octave: for the broad, cheap variations
    if (uRing > 0.5) { float a = along / uLen; vec2 c = vec2(cos(a), sin(a)) * uLen * f; return noise(c + vec2(y, -y * 0.7)); }
    return noise(vec2(along * f, y)); }`;

const FLAMES = FIRE_RAMP + COORDS + NOISE + `
  void main() { float along, across, ex; coords(along, across, ex);
    float hot = smoothstep(-0.35, 0.35, across), d = length(vec2(ex * 2.2, across));   // past the ends: rounded caps
    if (d > 2.4) discard;                                                        // (cheap out: most of the quad is empty)
    float burn = smoothstep(0.15, 0.85, wn1(along, uT * 0.5 + 40.0, 0.45));      // stretches burning fiercer or lower along the wall
    float reachBase = mix(0.5, uRing > 0.5 ? 0.6 : 1.45, hot) * (0.75 + 0.4 * burn) * uGrow * mix(0.8, 1.0, uHeat);
    float n = wn(along, d * 1.1 - uT * 1.6, 2.6);                               // tongues: long across the wall, narrow along it
    float n2 = wn(along, d * 2.6 - uT * 3.2 + 11.0, 6.0);
    float n3 = wn1(along, d * 1.8 - uT * 2.4 + 23.0, 4.0);
    float reach = reachBase * (0.3 + 1.1 * n + 0.3 * n2);
    float u = d / max(reach, 0.02);
    float heat = (pow(max(1.0 - u, 0.0), 0.75) * mix(0.5, 0.72, burn) * mix(0.85, 1.0, hot) + (n2 - 0.5) * 0.32) * uHeat;
    float gaps = mix(1.0, smoothstep(0.36, 0.64, n3), smoothstep(0.1, 0.55, u));   // tongues tear apart toward their tips
    float seam = wn1(along, uT * 3.0 + 60.0, 3.0);                               // the seam breaks and flares along its length
    float root = exp(-pow(d / 0.06, 2.0)) * smoothstep(0.35, 0.7, seam) * burn * uGrow * step(0.9, uHeat);
    float a = smoothstep(0.0, 0.3, heat) * gaps + root * 0.18;
    float flick = 0.75 + 0.4 * wn1(along, uT * 6.0, 2.0);
    a *= smoothstep(2.4, 1.8, d) * flick * uFade;
    if (a < 0.003) discard;
    vec3 col = fireRamp(heat + root * 0.2);
    gl_FragColor = vec4(col * a * 0.85, min(a, 1.0)); }`;

// light on the floor (ground layer, additive): a deep pool of searing heat on the damaging side, wavering with heat
// shimmer; barely any on the cool side
const LIGHT = FIRE_RAMP + COORDS + NOISE + `
  void main() { float along, across, ex; coords(along, across, ex);
    float d = abs(across);
    if (d > uW) discard;
    float var = 0.65 + 0.6 * wn1(along, uT * 1.5, 0.8);
    float hs = smoothstep(-0.3, 0.3, across);                                    // blend the sides: no seam down the middle
      float zone = smoothstep(${(ZONE + 0.5).toFixed(1)}, ${(ZONE * 0.45).toFixed(2)}, across + (wn1(along, 7.0, 1.2) - 0.5) * 0.6);   // the 10 ft of searing heat, a ragged edge
      float shimmer = 0.8 + 0.2 * sin(across * 9.0 - uT * 5.0 + wn1(along, across * 2.0 - uT * 2.0, 2.0) * 6.0);
    float kh = (uRing > 0.5 ? 0.2 * zone * shimmer + 0.22 * exp(-max(across, 0.0) / 0.4) : 0.6 * zone * shimmer + 0.35 * exp(-max(across, 0.0) / 0.6)) * var;   // a ring's inside: a subtler glow, so the tokens in it stay readable
    float kc = 0.28 * exp(-d / 0.3) * var;
    float k = mix(kc, kh, hs);
    k *= exp(-ex / 0.5) * smoothstep(uW, uW * 0.8, d) * uGrow * uFade;
    if (k < 0.003) discard;
    gl_FragColor = vec4(fireRamp(mix(0.36, 0.44, hs)) * k, k); }`;

// the floor under it charred, embers glowing in the char; soot darkening the cool side (premultiplied over, ground layer)
const CHAR = FIRE_RAMP + COORDS + NOISE + `
  void main() { float along, across, ex; coords(along, across, ex);
    float d = length(vec2(ex, across));
    if (d > 1.6) discard;
    float w = 0.6 + (wn(along, 3.0, 1.0) - 0.5) * 0.4;
    float burnt = smoothstep(w, w * 0.35, d);
    float soot = smoothstep(0.3, -0.4, across) * smoothstep(1.5, 0.3, d) * (0.6 + 0.4 * wn1(along, across * 2.0, 1.5)) * 0.35;
    float a = max(burnt * 0.8, soot) * smoothstep(0.0, 0.8, uT) * uFade;
    float e = smoothstep(0.6, 0.8, wn(along, d * 4.0 + uT * 0.3 + 5.0, 2.5)) * (0.5 + 0.8 * wn1(along, uT * 1.5, 1.7));
    vec3 glow = fireRamp(0.4) * e * burnt * 1.1 * uFade;
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColor * a + glow, a); }`;

export function wallOfFire({ at, to = null, radius = 20, side = 1 }) {
  const ring = !to, L = ring ? sq(radius) : Math.min(distSq(at, to), 12);
  const F = pal(FLAME), E = pal(EMBER);
  /** A random point on the wall, `off` squares to its hot side, with the hot-side direction there. */
  const onWall = (off = 0) => {
    if (ring) { const a = rand(0, TAU), r = L - off * side; return { pos: [Math.cos(a) * r, Math.sin(a) * r], out: [-Math.cos(a) * side, -Math.sin(a) * side] }; }
    return { pos: [rand(0.15, L - 0.15), off * side], out: [0, side] };
  };
  const quad = (frag, opts) => {
    const m = shaderQuad(frag, { ...opts, uniforms: { uLen: { value: L }, uRing: { value: ring ? 1 : 0 }, uSide: { value: side }, uGrow: { value: 0 }, uW: { value: W }, uHeat: { value: 1 }, ...opts.uniforms } });
    if (ring) m.scale.set((L + W) * 2, (L + W) * 2, 1);
    else { m.scale.set(L + 2 * W, W * 2, 1); m.position.x = L / 2; }
    return m;
  };
  return fx({
    at, aim: ring ? 0 : angleDeg(at, to), cap: 2600, lasting: true,
    init(ctx) {
      ctx.char = ctx.add(quad(CHAR, { additive: false, ground: true, color: 0x140b06 }));
      ctx.light = ctx.add(quad(LIGHT, { ground: true }));
      ctx.flames = ctx.add(quad(FLAMES, {}));
      ctx.flames.position.z = 0.25;
      ctx.tips = ctx.add(quad(FLAMES, { uniforms: { uHeat: { value: 0.6 } } }));      // the upper flames, nearer the eye: parallax gives the wall height
      ctx.tips.position.z = 1.1;
      ctx.smokeT = 0;
    },
    tick(ctx) {
      const { p, t, dt, fade, add } = ctx;
      const grow = easeOut(Math.min(1, t / 0.6)) * (0.35 + 0.65 * fade);         // rises from a seam; dies down on end()
      for (const m of [ctx.char, ctx.light, ctx.flames, ctx.tips]) m.material.uniforms.uGrow.value = grow;
      const len = ring ? L * TAU : L, k = fade * Math.min(1, t / 0.4);
      for (let n = rate(len * 14 * k, dt); n-- > 0;) {                             // flame licks thrown loose, spilling to the hot side
        const { pos, out } = onWall(rand(0, 0.3)), sp = ring ? rand(0.2, 0.5) : rand(0.4, 1.2);
        p.emit([pos[0], pos[1], 0.3], [out[0] * sp, out[1] * sp, rand(0.8, 1.6)], pick(F), { size: rand(0.1, 0.2), life: rand(0.15, 0.32), drag: 1.2 });
      }
      for (let n = rate(len * 5 * k, dt); n-- > 0;) {                              // sparks spat up and out over the hot side
        const { pos, out } = onWall(0), sp = rand(0.4, 1.8);
        p.emit([pos[0], pos[1], 0.4], [out[0] * sp + rand(-0.3, 0.3), out[1] * sp + rand(-0.3, 0.3), rand(1.5, 3)], pick(E), { size: rand(0.025, 0.05), life: rand(0.6, 1.3), gravity: 2.2, drag: 0.4, twinkle: true });
      }
      for (let n = rate(len * 6 * k, dt); n-- > 0;) {                              // embers drifting low over the searing zone
        const { pos, out } = onWall(rand(0.2, ZONE)), sp = rand(0.1, 0.4);
        p.emit([pos[0], pos[1], rand(0.05, 0.3)], [out[0] * sp + rand(-0.15, 0.15), out[1] * sp + rand(-0.15, 0.15), rand(0.15, 0.5)], pick(E), { size: rand(0.025, 0.05), life: rand(0.6, 1.4), twinkle: true });
      }
      for (let n = rate(len * 10 * k, dt); n-- > 0;) {                             // heat shimmer: faint warm specks wavering over it
        const { pos } = onWall(rand(0.3, ZONE));
        p.emit([pos[0], pos[1], rand(0.05, 0.4)], [rand(-0.2, 0.2), rand(-0.2, 0.2), rand(0.2, 0.5)], F[2].map(v => v * 0.35), { size: rand(0.1, 0.22), life: rand(0.3, 0.6) });
      }
      ctx.smokeT += dt * Math.min(18, len * 0.9) * k;                              // dark smoke rolling off the cool side
      for (; ctx.smokeT > 1; ctx.smokeT--) {
        const { pos, out } = onWall(-rand(0.15, 0.5));
        add(smokePuff([pos[0], pos[1], 0.8], { size: 0.5, grow: 2.6, life: 2.2, vel: [-out[0] * rand(0.2, 0.5), -out[1] * rand(0.2, 0.5), 0.45], opacity: 0.26 }));
      }
    }
  });
}

defineEffect("wallOfFire", wallOfFire, {
  title: "Wall of Fire", group: "Fenwick", lasting: true,
  demos: [
    { label: "line", args: lab => ({ at: lab.at("target", -1.5, -2.5), to: lab.at("target", -1.5, 3) }) },   // burns toward the target
    { label: "ring", args: lab => ({ at: lab.at("target", 0.5, 0.5), radius: 10 }) }                         // burns inside
  ]
});
