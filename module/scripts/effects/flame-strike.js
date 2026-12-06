/**
 * Flame Strike (Yashid, cleric of Ioun): "a vertical column of divine fire roars down from the heavens", a 10 ft radius,
 * 40 ft high cylinder, half fire and half radiant. Nothing was said at the table about its look; this is a proposal in
 * his yellow light of Ioun, with the fire in orange.
 *
 * What makes it its own: it POURS. A ring of gold script opens high overhead while light gathers into it; a torrent of
 * white-gold fire falls through it and fills the cylinder; on the landing the fire floods out to the edge and climbs
 * it, a crown of flame tongues standing on the rim (the column seen from above), radiant sparks among the flames and
 * dark smoke rolling off the top. It leaves scorched ground ringed with cooling script, and embers.
 */
import { shake } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { decal, fire, ring, pillar, shaderMesh } from "../engine/meshes.js";
import { TAU, sq, rand, pal, pick, rate } from "../engine/math.js";
import { defineEffect } from "./registry.js";

const FIRE = [0xfff2c0, 0xffb347, 0xff6a2a, 0xd9381e];
const GOLD = [0xffffff, 0xfff2c0, 0xffd36b];
const POUR = 0.45, TOP = 3.2, FALL = 13, LAND = POUR + TOP / FALL;

/** The ring of gold script opening overhead: two bright circles with runes writing themselves between, turning. */
const scriptRing = (size, life) => shaderMesh(`void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q), ang = atan(q.y, q.x);
    float open = smoothstep(0.0, 0.4, uT);
    float rot = fract(ang / 6.28318 + uT * 0.06);
    float cell = floor(rot * 54.0), f = fract(rot * 54.0), rv = (r - 0.74) / 0.11;
    float g = 0.0;
    for (int j = 0; j < 3; j++) { float fj = float(j);
      vec2 A = vec2(hash(vec2(cell, fj)), hash(vec2(cell, fj + 0.5))) * 0.8 + 0.1, B = vec2(hash(vec2(cell, fj + 0.2)), hash(vec2(cell, fj + 0.7))) * 0.8 + 0.1;
      g = max(g, smoothstep(0.07, 0.02, seg(vec2(f, rv), A, B))); }
    g *= step(0.0, rv) * step(rv, 1.0) * step(fract(ang / 6.28318 + 0.25), open);
    float rings = exp(-abs(r - 0.66 * (0.7 + 0.3 * open)) * 150.0) + exp(-abs(r - 0.9 * (0.7 + 0.3 * open)) * 150.0);
    float gone = 1.0 - smoothstep(0.55, 1.0, uT / uLife);
    float k = (rings * 0.8 + g * 0.75) * open * gone * uFade;
    if (k < 0.002) discard;
    gl_FragColor = vec4(mix(uColor2, uColor, g) * k, min(k, 1.0)); }`,
  { size, z: TOP, life, color: 0xfff2c0, color2: 0xffb347 });

/** One layer of the column's wall: a ring of flame, ragged and licking, brightest near the ground. */
const wallLayer = (size, z, f, life) => shaderMesh(`uniform float uF;
  // noise round the ring with no seam: blend the pattern at s with the one a full turn back (s in 0..1 round the circle)
  float ringFbm(float s, float k, vec2 o) { return mix(fbm(vec2(s * k, 0.0) + o), fbm(vec2((s - 1.0) * k, 0.0) + o), s); }
  float ringNoise(float s, float k, vec2 o) { return mix(noise(vec2(s * k, 0.0) + o), noise(vec2((s - 1.0) * k, 0.0) + o), s); }
  void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q), s = atan(q.y, q.x) / 6.28318 + 0.5;
    float n = ringFbm(s, 18.85, vec2(uSeed, uT * 2.2 - uF * 3.0));
    float n2 = ringNoise(s, 56.5, vec2(-uSeed, uT * 4.0 - uF * 5.0)) * 0.6 + ringNoise(s, 144.5, vec2(0.0, uT * 7.0 - uF * 4.0)) * 0.4;
    float rise = smoothstep(uF * 0.25, uF * 0.25 + 0.15, uT);                      // the flames climb the wall
    if (abs(r - 0.72) > 0.2) discard;
    float band = exp(-pow((r - 0.72 - (n - 0.5) * 0.06) / (0.045 + 0.05 * n2), 2.0));
    float tongue = smoothstep(0.38 + uF * 0.35, 0.6 + uF * 0.35, n * 0.6 + n2 * 0.55);   // tongues: higher layers only where the flame reaches
    float gone = 1.0 - smoothstep(0.45, 1.0, uT / uLife);
    float k = band * tongue * rise * gone * (1.0 - uF * 0.6) * uFade * 0.9;
    if (k < 0.002) discard;
    vec3 col = mix(uColor2, uColor, clamp((n2 - 0.45) * 2.5 - uF * 0.8, 0.0, 1.0));
    gl_FragColor = vec4(col * k, min(k, 1.0)); }`,
  { size, z, life, color: 0xfff2c0, color2: 0xff5a1f, uniforms: { uF: { value: f } } });

/** Dark smoke rolling off the top of the column (normally blended: it darkens what is under it). */
const smoke = (size, life) => shaderMesh(`void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q), ang = atan(q.y, q.x);
    float p = uT / uLife, rc = 0.48 + 0.12 * (1.0 - pow(1.0 - p, 2.0));   // rolls out only a little past the rim
    vec2 w = q * 3.0 + vec2(fbm(q * 2.0 + uT * 0.3), fbm(q * 2.0 - uT * 0.25)) * 1.5;
    float n = fbm(w + uT * 0.2);
    float band = smoothstep(0.26, 0.0, abs(r - rc) - n * 0.1);
    float a = band * smoothstep(0.35, 0.75, n) * smoothstep(0.0, 0.15, p) * (1.0 - smoothstep(0.4, 1.0, p)) * 0.55 * uFade;
    a *= smoothstep(0.98, 0.7, r);   // thins out well inside the quad: never a clipped edge
    if (a < 0.003) discard;
    vec3 col = mix(uColor, uColor2, smoothstep(0.5, 0.9, n) * 0.4);
    gl_FragColor = vec4(col * a, a); }`,
  { size, z: TOP * 0.5, life, additive: false, air: true, color: 0x1a1210, color2: 0x5a3a28 });

export function flameStrike({ at, to, radius = 10 }) {
  const R = sq(radius), D = R * 2, F = pal(FIRE), G = pal(GOLD);
  let landed = false;
  return fx({
    at: at ?? to, cap: 3200, duration: LAND + 2.6,
    init({ add }) {
      add(scriptRing(D * 0.95, LAND + 0.9));
      add(decal("script", { size: D * 1.2, color: 0xfff2c0, color2: 0xffb347, life: 1.2 }), 0.05);   // its shadow on the ground: where it will fall
    },
    tick({ p, t, dt, add }) {
      if (t < POUR) {                                                                      // light gathering into the script
        const u = t / POUR;
        for (let k = rate(140 + 300 * u, dt); k-- > 0;) { const a = rand(0, TAU), r = R * rand(1.1, 1.9);
          p.emit([Math.cos(a) * r, Math.sin(a) * r, TOP + rand(-0.2, 0.3)], [-Math.cos(a) * r * 1.6, -Math.sin(a) * r * 1.6, 0], pick(G), { size: rand(0.05, 0.1), life: 0.35, drag: 1.5 }); }
        p.hold([0, 0, TOP], G[2].map(v => v * 0.25 * u), { size: D * 0.9 * u });
      }
      if (t >= POUR && t < LAND + 0.55) {                                                  // the torrent pouring down through it
        const k0 = t < LAND ? 1 : 1 - (t - LAND) / 0.55;
        for (let k = rate(1500 * k0, dt); k-- > 0;) { const a = rand(0, TAU), r = R * 0.92 * Math.sqrt(Math.random()), h = TOP + rand(-0.1, 0.3);
          const hot = r < R * 0.45;
          p.emit([Math.cos(a) * r, Math.sin(a) * r, h], [0, 0, -FALL * rand(0.9, 1.15)], hot ? pick(G) : F[1 + (k % 2)], { size: rand(0.1, 0.22), life: h / FALL, drag: 0 }); }
        if (t < LAND) p.hold([0, 0, TOP * 0.5], G[1].map(v => v * 0.35), { size: D * 1.1 });
      }
      if (t >= LAND && !landed) {                                                          // it lands
        landed = true;
        shake(12, 600);
        emit.flash(p, { at: [0, 0, 0.3], color: 0xffffff, size: D * 2.2, life: 0.18 });
        emit.flash(p, { at: [0, 0, 0.3], color: 0xffd36b, size: D * 1.4, life: 0.45 });
        add(pillar({ radius: R * 0.85, height: TOP, color: 0xfff6d8, color2: 0xff9a3a, life: 0.8, intensity: 1.8 }));
        add(fire({ size: D * 1.15, life: 1.0, colors: FIRE }));
        for (let i = 0; i < 6; i++) { const f = i / 5;
          add(wallLayer(D * (1.32 + f * 0.25), 0.05 + f * 2.6, f, 2.3 + rand(-0.2, 0.2)), 0.04 + f * 0.12); }
        add(smoke(D * 1.6, 3.0), 0.25);
        add(ring({ radius: R * 1.35, width: 0.05, life: 0.5, color: 0xfff2c0 }));
        add(ring({ radius: R * 1.5, width: 0.22, life: 1.1, color: 0x4a3a2c, dust: true }));
        add(decal("scorch", { size: D * 1.35, color: 0x1a110a, life: 5 }), 0.1);
        add(decal("embers", { size: D * 1.3, color: 0xffd38a, color2: 0xff4a1a, life: 4 }), 0.6);
        add(decal("script", { size: D * 1.2, color: 0xc89a50, color2: 0x8a4a18, life: 4.2 }), 0.3);    // the script burnt into the ground, cooling
        emit.burst(p, { count: 260, at: [0, 0, 0.2], from: [0, R * 0.5], speed: [R * 1.2, R * 2.6], up: [0, 1.2], colors: FIRE.slice(0, 3), size: [0.1, 0.22], life: [0.25, 0.55], drag: 3.5 });
      }
      if (landed) {
        const after = t - LAND, k1 = Math.max(0, 1 - after / 2.2);
        for (let k = rate(260 * k1, dt); k-- > 0;) { const a = rand(0, TAU), r = R * rand(0.85, 1.05);   // flame tongues climbing the rim
          p.emit([Math.cos(a) * r, Math.sin(a) * r, rand(0.05, 0.4)], [Math.cos(a) * 0.3, Math.sin(a) * 0.3, rand(2, 4.5)], F[(k % 3)], { size: rand(0.12, 0.24), life: rand(0.35, 0.7), drag: 1.2 }); }
        for (let k = rate(70 * k1, dt); k-- > 0;) { const a = rand(0, TAU), r = R * Math.sqrt(Math.random());   // radiant sparks rising among them
          p.emit([Math.cos(a) * r, Math.sin(a) * r, rand(0.1, 1.2)], [rand(-0.3, 0.3), rand(-0.3, 0.3), rand(1, 2.6)], pick(G), { size: rand(0.06, 0.12), life: rand(0.6, 1.1), twinkle: true, star: 0.35 }); }
        if (after > 0.8) for (let k = rate(22 * Math.max(0, 1 - (after - 0.8) / 1.8), dt); k-- > 0;) { const a = rand(0, TAU), r = R * Math.sqrt(Math.random());   // embers lifting off the scorch
          p.emit([Math.cos(a) * r, Math.sin(a) * r, 0.05], [rand(-0.15, 0.15), rand(-0.15, 0.15), rand(0.3, 0.8)], F[1 + (k % 2)], { size: rand(0.05, 0.09), life: rand(0.8, 1.5), twinkle: true }); }
      }
    }
  });
}

defineEffect("flameStrike", flameStrike, {
  title: "Flame Strike", group: "Yashid",
  demos: [{ args: lab => ({ from: lab.at("caster"), at: lab.at("target") }) }]
});
