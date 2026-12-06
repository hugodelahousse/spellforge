/**
 * Prismatic Spray (Fenwick): never described at the table. The one spell that IS a rainbow, so it gets the whole
 * spectrum, but as light, not candy: white light gathers at his hand and splits as through a prism into seven thin rays
 * stabbing out across the 60 ft cone in a fast stagger, each with a white-hot core, a saturated edge and its own nature,
 * and each leaving its own mark where it ends:
 *   red fire (embers, a scorch)   orange acid (dripping, a sizzling stain)   yellow lightning (a jagged arc, a burn)
 *   green poison (a sinking mist)  blue frost (ice glints, rime)   indigo stone (crystal shards, cracked ground)
 *   violet planar (a shimmer, a tear into another sky)
 * data: { from, to, length = 60 }  (the cone points from `from` toward `to`, `length` ft long)
 */
import { shake } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { decal, fire, lightning, shaderQuad } from "../engine/meshes.js";
import { sq, rand, rgb, rate, angleDeg } from "../engine/math.js";
import { defineEffect } from "./registry.js";

const HAND = [0.35, 0, 0.5], SPLIT = 0.22, STAGGER = 0.055, STAB = 0.11;   // s: the gather, between rays, a ray reaching full length

/** Seven rays: colour, a lighter edge, and where in the cone (−1 left … 1 right, shuffled so they don't fire in order). */
const RAYS = [
  { kind: "fire",      color: 0xff3a24, color2: 0xffb080, at: -0.95, order: 2 },
  { kind: "acid",      color: 0xff8a12, color2: 0xffd27a, at: -0.63, order: 5 },
  { kind: "lightning", color: 0xffd83a, color2: 0xfff6c0, at: -0.32, order: 0 },
  { kind: "poison",    color: 0x46d050, color2: 0xb8f5a8, at: 0.0,   order: 3 },
  { kind: "frost",     color: 0x3c9cff, color2: 0xc8e8ff, at: 0.31,  order: 6 },
  { kind: "stone",     color: 0x5a46ff, color2: 0xb8b0ff, at: 0.62,  order: 1 },
  { kind: "planar",    color: 0xc040ff, color2: 0xf0c8ff, at: 0.94,  order: 4 }
];

/** One ray: a thin quad along +x that stabs out to full length, white core, coloured edge, striations racing outward. */
function beam(L, W, color, color2, life) {
  const m = shaderQuad(`uniform float uStab;
    void main() { float u = vUv.x, v = abs(vUv.y - 0.5) * 2.0;
      float head = clamp(uT / uStab, 0.0, 1.0);
      float reach = smoothstep(head, head - 0.04, u) * smoothstep(0.0, 0.02, u);
      float str = 0.65 + 0.35 * fbm(vec2(u * 40.0 - uT * 26.0, v * 3.0));
      float core = exp(-v * 14.0), glow = exp(-v * 4.0) * 0.7 + exp(-v * 1.5) * 0.18;
      float tip = exp(-pow((u - head) * 30.0, 2.0)) * (1.0 - head * 0.6) * 1.5;        // a bright point leading it out
      float dying = 1.0 - smoothstep(0.35, 1.0, uT / uLife);
      float thin = mix(1.0, 0.35, smoothstep(0.2, 0.8, uT / uLife));                    // it narrows as it dies
      float k = (core * 1.4 * str + glow) * step(v, thin) * reach * dying * uFade + tip * exp(-v * 4.0) * dying;
      k *= smoothstep(1.0, thin * 0.8, v);
      if (k < 0.003) discard;
      vec3 col = mix(uColor, mix(uColor2, vec3(1.0), 0.6), core);
      gl_FragColor = vec4(col * k, min(k, 1.0)); }`, { life, color, color2, uniforms: { uStab: { value: STAB } } });
  m.scale.set(L, W, 1);
  return m;
}

export function prismaticSpray({ from, to, length = 60 }) {
  const L = sq(length), half = Math.atan(0.5);   // a cone is as wide as it is long: ±26.6°
  shake(4, 200);
  return fx({ at: from, aim: angleDeg(from, to), cap: 2400, duration: SPLIT + STAGGER * 7 + 0.9,
    init({ p }) {
      emit.gather(p, { count: 120, to: HAND, radius: [0.5, 1.0], time: SPLIT, colors: [0xffffff, 0xf0f0ff], size: [0.04, 0.08] });   // white light drawn in
    },
    tick(ctx) {
      const { p, t, dt, add } = ctx;
      const g = Math.min(1, t / SPLIT);
      if (t < SPLIT + STAGGER * 7 + 0.25) {                                                                         // the prism flare in his hand
        const k = t < SPLIT ? g : Math.max(0, 1 - (t - SPLIT - STAGGER * 7) / 0.25);
        p.emit(HAND, [0, 0, 0], [0.9 * k, 0.9 * k, k], { size: 0.35 + 0.55 * k, life: 0.04 });
        p.emit(HAND, [0, 0, 0], [k, k, k], { size: 0.25 + 0.3 * k, life: 0.04, star: true });
        if (t > SPLIT) for (const r of RAYS) { const a = r.at * half, c = rgb(r.color);                           // the split: a tiny spectral fan
          p.emit([HAND[0] + Math.cos(a) * 0.32, Math.sin(a) * 0.32, HAND[2]], [0, 0, 0], c.map(x => x * k), { size: 0.16, life: 0.04 }); }
      }
      ctx.fired ??= new Set();
      for (const r of RAYS) {
        const t0 = SPLIT + r.order * STAGGER, a = r.at * half, end = L * (0.86 + 0.12 * Math.cos(r.order * 1.7));
        const tip = [HAND[0] + Math.cos(a) * end, Math.sin(a) * end, 0.1];
        if (t >= t0 && !ctx.fired.has(r.kind)) { ctx.fired.add(r.kind); fireRay(ctx, r, a, end, tip); }
        const s = t - t0;
        if (s > 0 && s < 0.6) nature(p, r, a, end, s, dt);
      }
    } });

  function fireRay({ p, add }, r, a, end, tip) {
    const W = r.kind === "lightning" ? 0.2 : 0.4;
    if (r.kind === "lightning") {
      add(lightning({ from: HAND, to: [tip[0], tip[1], 0.25], width: 0.07, life: 0.6, color: r.color, branches: 0, jag: 0.1 }));
      add(lightning({ from: HAND, to: [tip[0], tip[1], 0.25], width: 0.025, life: 0.45, color: 0xffffff, branches: 0, jag: 0.06 }));
    }
    const b = add(beam(end, W, r.color, r.color2, 0.75));
    b.position.set(HAND[0] + Math.cos(a) * end / 2, Math.sin(a) * end / 2, 0.4); b.rotation.z = a;
    emit.flash(p, { at: HAND, color: r.color, size: 0.9, life: 0.08 });
    // where it lands, once it has reached out
    const markAt = (m, delay = STAB) => { m.position.x += tip[0]; m.position.y += tip[1]; add(m, delay); };
    switch (r.kind) {
      case "fire":      markAt(decal("scorch", { size: 1.3, color: 0x1a0e08, life: 2.6 })); markAt(fire({ size: 1.3, life: 0.7, colors: [0xfff2b0, 0xff8a3a, 0xff3a24, 0x7a1408] })); break;
      case "acid":      markAt(decal("wet", { size: 1.2, color: 0x2a2408, life: 2.6 })); break;
      case "lightning": markAt(decal("scorch", { size: 1.0, color: 0x12131a, life: 2.4 })); break;
      case "poison":    markAt(decal("embers", { size: 1.3, color: 0x9be36a, color2: 0x2f7a3a, life: 2.0 })); break;
      case "frost":     markAt(decal("frost", { size: 1.4, color: 0xeaf6ff, color2: 0x3c7cd8, life: 2.8 })); break;
      case "stone":     markAt(decal("cracks", { size: 1.4, color: 0x14102a, color2: 0x8a80ff, life: 2.6 })); break;
      case "planar":    markAt(decal("starfield", { size: 1.3, color: 0xffffff, color2: 0x5a1a8a, life: 2.0 })); break;
    }
  }

  /** Each ray's own particles, along it and where it ends, for the first 0.6 s of its life. */
  function nature(p, r, a, end, s, dt) {
    const c = rgb(r.color), c2 = rgb(r.color2), reach = Math.min(1, s / STAB);
    const along = u => [HAND[0] + Math.cos(a) * end * u, Math.sin(a) * end * u];
    const tip = along(1), live = s > STAB;
    const fade = 1 - s / 0.6;
    for (let n = rate(50 * fade, dt); n-- > 0;) { const [x, y] = along(rand(0.05, reach)); p.emit([x, y, 0.4], [0, 0, 0], c.map(v => v * 0.25), { size: rand(0.35, 0.6), life: rand(0.15, 0.3) }); }   // the light the ray throws round itself
    switch (r.kind) {
      case "fire":   for (let n = rate(160 * fade, dt); n-- > 0;) { const [x, y] = along(rand(0, reach)); p.emit([x, y, 0.4], [rand(-0.2, 0.2), rand(-0.2, 0.2), rand(0.4, 1.2)], Math.random() < 0.3 ? c2 : c, { size: rand(0.04, 0.08), life: rand(0.3, 0.7), drag: 1 }); }
        if (live) for (let n = rate(90 * fade, dt); n-- > 0;) p.emit([tip[0] + rand(-0.3, 0.3), tip[1] + rand(-0.3, 0.3), 0.15], [0, 0, rand(0.6, 1.6)], Math.random() < 0.5 ? c2 : c, { size: rand(0.06, 0.12), life: rand(0.3, 0.6), drag: 1 });
        break;
      case "acid":   for (let n = rate(140 * fade, dt); n-- > 0;) { const [x, y] = along(rand(0, reach)); p.emit([x, y, 0.4], [rand(-0.1, 0.1), rand(-0.1, 0.1), rand(-0.5, 0)], c, { size: rand(0.04, 0.07), life: rand(0.3, 0.5), gravity: 4 }); }
        if (live) for (let n = rate(60 * fade, dt); n-- > 0;) p.emit([tip[0] + rand(-0.35, 0.35), tip[1] + rand(-0.35, 0.35), 0.05], [rand(-0.1, 0.1), rand(-0.1, 0.1), rand(0.2, 0.5)], c2.map(x => x * 0.6), { size: rand(0.1, 0.2), life: rand(0.5, 1), drag: 1.5 });   // sizzling fumes
        break;
      case "lightning": if (live) for (let n = rate(80 * fade, dt); n-- > 0;) p.emit([tip[0], tip[1], 0.25], [rand(-3, 3), rand(-3, 3), rand(0, 2)], Math.random() < 0.5 ? c2 : [1, 1, 1], { size: rand(0.03, 0.06), life: rand(0.15, 0.35), gravity: 5, drag: 1.5 });
        break;
      case "poison": for (let n = rate(70 * fade, dt); n-- > 0;) { const [x, y] = along(rand(0.2, reach)); p.emit([x, y, 0.35], [rand(-0.15, 0.15), rand(-0.15, 0.15), rand(-0.25, -0.05)], c.map(x => x * 0.35), { size: rand(0.25, 0.45), life: rand(0.6, 1.1), drag: 0.8 }); }
        if (live) for (let n = rate(50 * fade, dt); n-- > 0;) p.emit([tip[0] + rand(-0.4, 0.4), tip[1] + rand(-0.4, 0.4), 0.1], [rand(-0.2, 0.2), rand(-0.2, 0.2), 0.05], c.map(x => x * 0.3), { size: rand(0.35, 0.6), life: rand(0.8, 1.4), drag: 0.6 });
        break;
      case "frost":  for (let n = rate(90 * fade, dt); n-- > 0;) { const [x, y] = along(rand(0, reach)); p.emit([x + rand(-0.1, 0.1), y + rand(-0.1, 0.1), 0.4], [0, 0, rand(-0.2, 0)], Math.random() < 0.5 ? [1, 1, 1] : c2, { size: rand(0.05, 0.1), life: rand(0.4, 0.9), twinkle: true, star: Math.random() < 0.3 }); }
        break;
      case "stone":  if (live) for (let n = rate(70 * fade, dt); n-- > 0;) p.emit([tip[0] + rand(-0.3, 0.3), tip[1] + rand(-0.3, 0.3), 0.1], [rand(-0.6, 0.6), rand(-0.6, 0.6), rand(0.8, 2)], Math.random() < 0.6 ? c2 : c, { size: rand(0.06, 0.12), life: rand(0.3, 0.6), gravity: 5, star: true });   // crystal shards
        break;
      case "planar": for (let n = rate(60 * fade, dt); n-- > 0;) { const [x, y] = along(rand(0, reach)); const o = rand(-0.25, 0.25); p.emit([x - Math.sin(a) * o, y + Math.cos(a) * o, 0.4], [0, 0, 0], Math.random() < 0.5 ? c2 : c, { size: rand(0.05, 0.1), life: rand(0.2, 0.5), twinkle: true, star: true }); }
        break;
    }
  }
}

defineEffect("prismaticSpray", prismaticSpray, {
  title: "Prismatic Spray", group: "Fenwick",
  demos: [{ args: lab => ({ from: lab.at("caster"), to: lab.at("target") }) }]
});
