/**
 * Chain Lightning (Fenwick): never described at the table. A linked sequence, unlike Fireball's lightning element
 * (forks radiating from one point): charge crackles over his hand, one thick bolt slams into the primary target with a
 * white-out, then the arc LEAPS from creature to creature, each hop thinner and bluer. Every creature struck is left
 * with small arcs crawling over it and a faint scorch under it; a thin residual crackle hangs along the path a beat.
 * data: { from, targets: [token-like or point, …] }  (the first is the primary target)
 */
import { shake, later } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { decal, ring, lightning } from "../engine/meshes.js";
import { TAU, rand, pick, pal, rate, pt, angleDeg, distSq } from "../engine/math.js";
import { defineEffect } from "./registry.js";

const CHARGE = 0.32, HOP = 0.13;                                     // s: charging, between leaps
const HUES = [0xf4fbff, 0xd8efff, 0xaed8ff, 0x86bfff, 0x6aa4ff];     // white-hot first, bluer each hop
const SPARK = [0xffffff, 0xd8efff, 0x9fd0ff];

export function chainLightning({ from, targets = [] }) {
  if (!targets.length) return;
  const pts = targets.map(pt), P = pal(SPARK);

  // the charge: arcs snapping over his hand, light drawn in
  fx({ at: from, aim: angleDeg(from, pts[0]), cap: 300, duration: CHARGE,
    init({ p }) { emit.gather(p, { count: 130, to: [0.35, 0, 0.5], radius: [0.6, 1.1], time: CHARGE, colors: SPARK, size: [0.04, 0.09] }); },
    tick({ p, t, add }) {
      const k = Math.min(1, t / CHARGE);
      p.emit([0.35, 0, 0.5], [0, 0, 0], P[2].map(c => c * 0.9), { size: 0.9 + k * 1.1, life: 0.05 });
      p.emit([0.35, 0, 0.5], [0, 0, 0], P[0], { size: 0.2 + k * 0.35, life: 0.05, star: true });
      if (Math.random() < 0.8) { const a = rand(0, TAU), r = rand(0.15, 0.4);
        add(lightning({ from: [0.35, 0, 0.5], to: [0.35 + Math.cos(a) * r, Math.sin(a) * r, 0.5 + rand(-0.1, 0.2)], width: 0.025, life: 0.09, color: HUES[1], branches: 0, jag: 0.8 })); }
    } });

  // the leaps: caster → primary, then primary → next → …
  const chain = [from, ...pts];
  for (let i = 0; i < pts.length; i++) later(CHARGE + i * HOP, () => leap(chain[i], chain[i + 1], i, targets[i]));

  function leap(a, b, i, who) {
    const d = distSq(a, b), hue = HUES[Math.min(i, HUES.length - 1)], w = 0.19 * Math.pow(0.7, i), z0 = i ? 0.45 : 0.5;
    const start = i ? 0.25 : 0.35;
    shake(i ? 5 : 11, i ? 160 : 320);
    fx({ at: a, aim: angleDeg(a, b), cap: 500, duration: 0.05,
      init({ p, add }) {
        add(lightning({ from: [start, 0, z0], to: [d - 0.15, 0, 0.45], width: w, life: i ? 0.45 : 0.65, color: hue, branches: i ? 1 : 3, jag: 0.5 }));
        add(lightning({ from: [start, 0, z0], to: [d - 0.15, 0, 0.45], width: w * 0.4, life: 0.35, color: 0xffffff, branches: 0, jag: 0.3 }));
        add(lightning({ from: [start, 0, z0], to: [d - 0.15, 0, 0.45], width: 0.022, life: 1.1, color: HUES[3], branches: 0, jag: 0.6 }), 0.35);   // the residual crackle
        if (!i) { emit.flash(p, { at: [0.35, 0, 0.5], size: 1.6, life: 0.1, star: true }); }
        for (let k = 0; k < 40; k++) { const u = rand(0.1, 0.95);                                      // ionised motes hanging on the path
          p.emit([d * u, rand(-0.12, 0.12), 0.45 + rand(-0.05, 0.1)], [rand(-0.15, 0.15), rand(-0.15, 0.15), rand(0, 0.25)], pick(P), { size: rand(0.03, 0.07), life: rand(0.4, 1.1), twinkle: true }); }
      } });
    struck(b, who, i);
  }

  function struck(at, who, i) {
    const big = i === 0, hue = HUES[Math.min(i + 1, HUES.length - 1)];
    fx({ at, follow: who?.w ? who : null, cap: 500, duration: 1.1,
      init({ p, add }) {
        emit.flash(p, { at: [0, 0, 0.45], size: big ? 4.5 : 2.4, life: big ? 0.14 : 0.1 });                  // white-out
        emit.flash(p, { at: [0, 0, 0.4], color: 0x4a7ad8, size: big ? 2.6 : 1.6, life: 0.35 });
        add(ring({ radius: big ? 1.3 : 0.8, width: 0.02, life: 0.2, color: 0x6a8ac8 }));
        add(decal("scorch", { size: big ? 1.5 : 1.1, color: 0x10131a, life: 2.6 }));
        emit.sphere(p, { count: big ? 90 : 45, at: [0, 0, 0.45], radius: 0.1, speed: [2, 5.5], colors: SPARK, size: [0.03, 0.07], life: [0.2, 0.55], drag: 2, gravity: 4, star: 0.25 });
      },
      tick({ p, t, dt, add }) {
        const k = Math.max(0, 1 - t / 1.1);
        if (Math.random() < 0.55 * k + 0.1) {                                                                  // arcs crawling over them
          const a = rand(0, TAU), b = a + rand(0.6, 1.6), r = rand(0.3, 0.45);
          add(lightning({ from: [Math.cos(a) * r, Math.sin(a) * r, rand(0.2, 0.7)], to: [Math.cos(b) * r, Math.sin(b) * r, rand(0.2, 0.7)], width: 0.02 + 0.012 * k, life: 0.1, color: hue, branches: 0, jag: 0.9 }));
        }
        for (let n = rate(25 * k, dt); n-- > 0;) { const a = rand(0, TAU);
          p.emit([Math.cos(a) * 0.4, Math.sin(a) * 0.4, rand(0.2, 0.6)], [Math.cos(a) * 0.6, Math.sin(a) * 0.6, rand(0, 0.5)], pick(P), { size: rand(0.03, 0.06), life: rand(0.15, 0.35), gravity: 3 }); }
      } });
  }
}

defineEffect("chainLightning", chainLightning, {
  title: "Chain Lightning", group: "Fenwick",
  demos: [
    { label: "3 targets", args: lab => ({ from: lab.at("caster"), targets: [lab.token("target"), lab.token("target2"), lab.token("ally2")] }) },
    { label: "1 target", args: lab => ({ from: lab.at("caster"), targets: [lab.token("target")] }) }
  ]
});
