/** Hex (Legoless): "a little green energy is going to get together" on the target, then a curse mark that stays. Lasting. */
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { TAU, rand, pal, pick, rate, pt } from "../engine/math.js";
import { defineEffect } from "./registry.js";

export function hex({ target }) {
  const G = pal([0x9bff7a, 0x5fe36a, 0xd8ffb0]);
  return fx({
    at: pt(target), follow: target.w ? target : null, cap: 500, lasting: true,
    init({ p }) {
      for (let k = 0; k < 120; k++) { const a = rand(0, TAU), r = rand(1.2, 1.8);           // gathering in
        p.emit([Math.cos(a) * r, Math.sin(a) * r, rand(0.2, 0.8)], [-Math.cos(a) * r * 1.9, -Math.sin(a) * r * 1.9, 0], pick(G), { size: rand(0.16, 0.28), life: 0.5, drag: 0.5 }); }
    },
    tick({ p, t, dt, fade }) {
      if (t > 0.45 && t < 0.5) emit.flash(p, { color: G[0], size: 1.6, life: 0.3 });
      if (t < 0.5) return;
      p.emit([0, 0, 0.55], [0, 0, 0], G[1], { size: 1.3 * fade * (0.85 + 0.15 * Math.sin(t * 4)), life: 0.06 });   // a sickly green glow
      for (let k = 0; k < 8; k++) { const a = t * 2.2 + k / 8 * TAU;                         // the mark: motes circling over the head
        p.emit([Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.6], [0, 0, 0], G[k % 2], { size: 0.2 * fade, life: 0.05 }); }
      for (let k = 0; k < rate(10 * fade, dt); k++) p.emit([rand(-0.3, 0.3), rand(-0.3, 0.3), 0.55], [0, 0, -0.4], G[1], { size: 0.07, life: 0.8 });
    }
  });
}

defineEffect("hex", hex, { title: "Hex", group: "Legoless", lasting: true, demos: [{ args: lab => ({ target: lab.token("target") }) }] });
