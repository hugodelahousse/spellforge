/** Suggestion (Legoless): a soft violet-pink spiral settling into the target's mind (not described at the table). */
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { TAU, pal, lerp, pt } from "../engine/math.js";
import { defineEffect } from "./registry.js";

export function suggestion({ target }) {
  const P = pal([0xff9be6, 0xd8b4ff, 0xffffff]);
  return fx({
    at: pt(target), follow: target.w ? target : null, cap: 600, duration: 1.3,
    tick({ p, t }) {
      const r = lerp(1.4, 0.1, t / 1.3);
      for (let k = 0; k < 3; k++) { const a = t * 9 + k / 3 * TAU;
        p.emit([Math.cos(a) * r, Math.sin(a) * r, 0.5], [0, 0, 0], P[k], { size: 0.26, life: 0.6 }); }
      if (t > 1.25) emit.flash(p, { color: P[0], size: 1.5, life: 0.3 });
    }
  });
}

defineEffect("suggestion", suggestion, { title: "Suggestion", group: "Legoless", demos: [{ args: lab => ({ target: lab.token("target") }) }] });
