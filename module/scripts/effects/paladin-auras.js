/**
 * Marxim's paladin auras, 30 ft around him while he concentrates (lasting, following him). His colours: silver and
 * gold, runes glowing yellow-gold. Nothing was said at the table about either look; these are proposals.
 *
 *   auraOfPurity   a cleansing presence, soft and edgeless: a breath of silver light spreads out from him, then stays as
 *                  a cool sheen on the ground (brightest at his feet, gone by the edge), low mist slowly pushed outward
 *                  (the air cleared), and pale motes settling down through it like clean snow
 *   circleOfPower  a ward, hard and geometric: a gold rune circle scribes itself on the ground at the 30 ft edge (a
 *                  double ring and a turning band of angular runes), a knee-high curtain of light rises from its rim,
 *                  and stray motes of magic drifting in are turned aside at the boundary in a spray of sparks
 */
import { area } from "../engine/kit.js";
import { shaderMesh } from "../engine/meshes.js";
import { TAU, rand, pal, pick, rate, easeOut } from "../engine/math.js";
import { defineEffect } from "./registry.js";

const SILVER = [0xffffff, 0xe8eef8, 0xc9d6ea, 0xa9b8d4];
const GOLD = [0xfff2c0, 0xffd36b, 0xffb347, 0xffffff];

/* ---------------- Aura of Purity ---------------- */

// The sheen and the mist in one ground quad (the aura's edge at r = 0.83): a silver-white light pooled at Marxim's feet,
// falling off slowly to a faint blue-white brightening at the 30 ft edge (no line), wisps of mist flowing outward
// (noise in polar coordinates, scrolling out), all revealed behind a soft wave of light that rolls out over 1.2 s.
const PURITY = /* glsl */`
  void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q); float ang = atan(q.y, q.x);
    float E = 0.83;
    float front = (E + 0.06) * (1.0 - pow(1.0 - clamp(uT / 1.2, 0.0, 1.0), 3.0));
    float reveal = smoothstep(front + 0.02, front - 0.18, r);
    float breath = 0.9 + 0.1 * sin(uT * 0.9);
    float shimmer = 0.85 + 0.3 * fbm(q * 4.0 + vec2(uT * 0.05, -uT * 0.04));
    float pool = exp(-r * 2.6) * 0.5 + exp(-r * r * 40.0) * 0.12;         // the light at his feet
    float body = smoothstep(E + 0.03, 0.0, r) * 0.18 * shimmer;            // the whole circle, faintly lit
    float rim = exp(-pow((r - E + 0.05) * 7.0, 2.0)) * 0.2 * (0.8 + 0.4 * noise(vec2(ang * 9.0, uT * 0.3)));   // a soft brightening toward the edge
    float outside = smoothstep(E + 0.1, E - 0.02, r);
    vec2 pq = vec2(cos(ang), sin(ang)) * 2.2;                             // seamless round the circle
    float wisp = fbm(pq + vec2(r * 3.0 - uT * 0.18, r * 2.0 - uT * 0.11) + vec2(uSeed));
    float wisp2 = fbm(q * 5.0 - q / max(r, 0.05) * uT * 0.12 + 3.0);
    float mist = smoothstep(0.5, 0.85, wisp * 0.7 + wisp2 * 0.45) * smoothstep(0.08, 0.3, r) * smoothstep(E, E * 0.6, r) * 0.1;
    float wave = (exp(-pow((r - front + 0.05) * 6.0, 2.0)) * 0.26 + exp(-pow((r - front + 0.03) * 18.0, 2.0)) * 0.1)
               * smoothstep(0.05, 0.3, front) * (1.0 - smoothstep(0.6, 1.5, uT)) * (0.8 + 0.4 * fbm(vec2(ang * 3.0, r * 6.0)));   // the first breath, rolling out
    float flash = exp(-r * 5.0) * 0.3 * (1.0 - smoothstep(0.0, 0.6, uT));
    float k = ((pool + body + rim + mist) * breath * reveal * outside + wave + flash) * uFade;
    if (k < 0.002) discard;
    vec3 col = mix(uColor2, uColor, smoothstep(E, E * 0.35, r));          // white-silver within, a faint blue toward the edge
    col = mix(col, vec3(1.0), clamp(pool * 0.8 + wave * 1.5, 0.0, 0.8));
    gl_FragColor = vec4(col * k, min(k, 1.0)); }`;

export function auraOfPurity({ token, radius = 30 }) {
  const S = pal(SILVER);
  return area({
    token, radius, cap: 900,
    init(ctx) {
      ctx.add(shaderMesh(PURITY, { size: ctx.R * 2 / 0.83, ground: true, life: 1e9, color: 0xeef4ff, color2: 0x7ea4ff }));
    },
    tick({ p, t, dt, fade, R }) {
      const on = easeOut(Math.min(1, t / 1.2)) * fade, drift = [Math.cos(t * 0.13) * 0.08, Math.sin(t * 0.11) * 0.08];   // a slow shared drift
      for (let k = rate(110 * on, dt); k-- > 0;) {                        // light settling, slowly, like clean snow
        const a = rand(0, TAU), r = R * 0.95 * Math.sqrt(Math.random()) * Math.min(1, t / 1.2 + 0.1);
        p.emit([Math.cos(a) * r, Math.sin(a) * r, rand(0.8, 2.2)], [drift[0] + rand(-0.07, 0.07), drift[1] + rand(-0.07, 0.07), -rand(0.25, 0.42)], pick(S),
          { size: rand(0.1, 0.19), life: rand(2, 3), twinkle: Math.random() < 0.75, star: Math.random() < 0.12 });
      }
      for (let k = rate(14 * on, dt); k-- > 0;) {                        // brighter flakes nearer him
        const a = rand(0, TAU), r = rand(0.4, R * 0.5);
        p.emit([Math.cos(a) * r, Math.sin(a) * r, rand(1, 1.8)], [drift[0], drift[1], -rand(0.2, 0.35)], S[0], { size: rand(0.18, 0.28), life: rand(2.2, 3), twinkle: true, star: Math.random() < 0.3 });
      }
    }
  });
}

/* ---------------- Circle of Power ---------------- */

// The rune circle, in a quad sized so the outer ring lies at r = 0.9. Runes are strokes between points of a 3×3 grid
// in each cell (angular glyphs, not curls); the band turns slowly; at the start it is scribed round from one point.
const CIRCLE = /* glsl */`
  float glyph(vec2 f, float cell) {
    float g = 0.0;
    for (int j = 0; j < 3; j++) { float fj = float(j);
      vec2 A = floor(vec2(hash(vec2(cell, fj)), hash(vec2(cell, fj + 0.5))) * 3.0) / 2.0;
      vec2 B = floor(vec2(hash(vec2(cell, fj + 0.2)), hash(vec2(cell, fj + 0.7))) * 3.0) / 2.0;
      g = max(g, smoothstep(0.06, 0.02, seg(f, A * 0.7 + 0.15, B * 0.7 + 0.15))); }
    return g; }
  void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q); float ang = atan(q.y, q.x);
    float turn = fract(ang / 6.28318 + uT * 0.006);
    float scribe = smoothstep(0.0, 1.6, uT);
    float drawn = step(fract(ang / 6.28318 + 0.25), scribe);
    float N = 110.0, cell = floor(turn * N), fu = fract(turn * N);
    float rv = (r - 0.815) / 0.055;
    float g = glyph(vec2(fu, rv), cell) * step(0.0, rv) * step(rv, 1.0) * step(0.18, hash(vec2(cell, 9.0)));
    float rings = exp(-abs(r - 0.9) * 300.0) * 1.4 + exp(-abs(r - 0.885) * 600.0) * 0.5 + exp(-abs(r - 0.8) * 500.0) * 0.8;
    float ticks = exp(-abs(r - 0.77) * 300.0) * step(0.86, fract(turn * N * 0.5)) * 0.5;
    float hum = 0.85 + 0.15 * sin(uT * 2.4 + ang * 3.0) * (0.6 + 0.4 * noise(vec2(ang * 8.0, uT)));
    float floorGlow = exp(-pow((r - 0.86) * 14.0, 2.0)) * 0.12;
    float k = ((rings + g * 0.85 + ticks) * hum + floorGlow) * drawn * uFade;
    if (k < 0.002) discard;
    gl_FragColor = vec4(mix(uColor2, uColor, clamp(g + rings * 0.6, 0.0, 1.0)) * k, min(k, 1.0)); }`;

// One slice of the standing curtain: a thin ring at r = 0.9 of its quad, flowing upward light (noise), fainter higher.
const CURTAIN = /* glsl */`uniform float uK, uH;
  void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q); float ang = atan(q.y, q.x);
    float band = exp(-pow((r - 0.9) * 170.0, 2.0));
    vec2 pq = vec2(cos(ang), sin(ang)) * 5.0;
    float flow = 0.45 + 0.75 * fbm(pq + vec2(uH * 3.0 - uT * 0.7, uSeed));
    float k = band * flow * uK * uFade;
    if (k < 0.002) discard;
    gl_FragColor = vec4(mix(uColor2, uColor, 1.0 - uH) * k, min(k, 1.0)); }`;

export function circleOfPower({ token, radius = 30 }) {
  const G = pal(GOLD), LAYERS = 7, HEIGHT = 0.5;
  return area({
    token, radius, cap: 700,
    init(ctx) {
      const { R } = ctx;
      ctx.add(shaderMesh(CIRCLE, { size: R * 2 / 0.9, ground: true, life: 1e9, color: 0xfff2c0, color2: 0xffb347 }));
      ctx.curtain = Array.from({ length: LAYERS }, (_, i) => {
        const h = i / (LAYERS - 1);
        return ctx.add(shaderMesh(CURTAIN, { size: R * 2 / 0.9, z: 0.03 + h * HEIGHT, life: 1e9, color: 0xfff2c0, color2: 0xffc75a,
          uniforms: { uK: { value: 0 }, uH: { value: h } } }));
      });
      ctx.strays = [];
      ctx.nextStray = 1.8;
    },
    tick(ctx) {
      const { p, t, dt, fade, R, curtain, strays } = ctx;
      if (t < 1.6) {                                                       // the point of light scribing the circle (CIRCLE's `drawn` front)
        const u = Math.min(1, t / 1.6), s = u * u * (3 - 2 * u), a = (s - 0.25) * TAU, x = Math.cos(a) * R, y = Math.sin(a) * R;
        p.hold([x, y, 0.06], G[3], { size: 0.35 });
        p.hold([x, y, 0.06], G[1].map(v => v * 0.5), { size: 1.1 });
        for (let k = rate(120, dt); k-- > 0;) p.emit([x, y, 0.06], [rand(-0.6, 0.6), rand(-0.6, 0.6), rand(0.2, 1.2)], pick(G), { size: rand(0.04, 0.08), life: rand(0.25, 0.5), drag: 2.5 });
      }
      curtain.forEach((m, i) => {                                         // the rim rises, layer by layer
        const h = i / (LAYERS - 1), up = easeOut(Math.min(1, Math.max(0, (t - 1.1 - h * 0.5) / 0.6)));
        m.material.uniforms.uK.value = up * (0.9 - 0.7 * h) * (0.9 + 0.1 * Math.sin(t * 2.4 + i));
      });
      if (t > 1.1 && t < 1.8) for (let k = rate(160, dt); k-- > 0;) {     // dust of light lifting off the rim as it rises
        const a = rand(0, TAU);
        p.emit([Math.cos(a) * R, Math.sin(a) * R, 0.05], [0, 0, rand(0.4, 0.9)], pick(G), { size: rand(0.04, 0.08), life: rand(0.4, 0.8), drag: 1 });
      }
      for (let k = rate(14 * fade, dt); k-- > 0;) {                        // embers rising slowly off the curtain
        const a = rand(0, TAU);
        p.emit([Math.cos(a) * R, Math.sin(a) * R, rand(0.05, 0.3)], [0, 0, rand(0.15, 0.35)], pick(G), { size: rand(0.04, 0.07), life: rand(0.8, 1.6), twinkle: true });
      }
      if (t > ctx.nextStray && fade > 0.6) {                               // a stray mote of magic drifts in from outside
        ctx.nextStray = t + rand(0.5, 1.3);
        const a = rand(0, TAU), d0 = R + rand(1.5, 2.5), T = rand(0.7, 1.1), z = rand(0.15, 0.45);
        strays.push({ a, d0, T, t0: t, z, side: Math.random() < 0.5 ? -1 : 1, col: pick([[0.75, 0.6, 1], [0.55, 0.8, 1], [0.9, 0.6, 0.85]]) });
      }
      for (let i = strays.length; i-- > 0;) {
        const s = strays[i], u = (t - s.t0) / s.T, d = s.d0 + (R - s.d0) * u, c = Math.cos(s.a), sn = Math.sin(s.a);
        if (u < 1) { p.emit([c * d, sn * d, s.z], [0, 0, 0], s.col, { size: 0.16, life: 0.12 });                       // its trail
          p.emit([c * d, sn * d, s.z], [rand(-0.1, 0.1), rand(-0.1, 0.1), 0], s.col.map(v => v * 0.6), { size: 0.08, life: 0.4 }); continue; }
        strays.splice(i, 1);                                               // turned aside: sparks glance off along the rim
        const tx = -sn * s.side, ty = c * s.side;
        p.emit([c * R, sn * R, s.z], [0, 0, 0], G[3], { size: 0.9, life: 0.22 });
        p.emit([c * R, sn * R, s.z], [0, 0, 0], s.col, { size: 1.6, life: 0.3 });
        for (let k = 0; k < 26; k++) { const sp = rand(1.5, 4), out = rand(0.2, 1.2);
          p.emit([c * R, sn * R, s.z], [tx * sp + c * out, ty * sp + sn * out, rand(-0.2, 0.9)], k % 3 ? pick(G) : s.col, { size: rand(0.06, 0.12), life: rand(0.25, 0.55), drag: 3 }); }
        for (let k = 0; k < 8; k++) p.emit([c * R, sn * R, s.z], [c * rand(0.5, 1.5), sn * rand(0.5, 1.5), rand(0, 0.5)], s.col, { size: rand(0.04, 0.07), life: rand(0.3, 0.6), drag: 2 });
      }
    }
  });
}

const onCaster = [{ args: lab => ({ token: lab.token("caster"), radius: 30 }) }];
defineEffect("auraOfPurity", auraOfPurity, { title: "Aura of Purity", group: "Marxim", lasting: true, demos: onCaster });
defineEffect("circleOfPower", circleOfPower, { title: "Circle of Power", group: "Marxim", lasting: true, demos: onCaster });
