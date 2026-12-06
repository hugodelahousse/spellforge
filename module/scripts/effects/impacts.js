/**
 * Where a blow lands, each kind its own look (not a recolour). Weapon strikes and spells call impact({ kind, at, size }).
 *   stars    "a star races around it, and explodes at the face", sparks like a grinder (Legoless' rapier)
 *   force    no glow: the ground cracks and dust rolls out, "crack", "crunch" (Elandar)
 *   radiant  a holy light stamped on the ground as a sunburst (Marxim's Holy Avenger)
 *   water    seawater: ripples, a crown of droplets, the ground left drenched (Crashing Tide)
 * Also here: dizzy stars over a stunned token, and Crashing Tide's seawater burst.
 */
import { getEngine, clock, shake, Particles } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { decal, ring } from "../engine/meshes.js";
import { TAU, rand, rgb, centerOf } from "../engine/math.js";
import { defineEffect, defineImpact, impact } from "./registry.js";

defineImpact("stars", ({ at, size: Z }) => {
  let flared = false;
  return fx({ at, cap: 700, duration: 0.42,
    tick({ p, t, add }) {
      if (t < 0.28) {                                                                         // a star racing round the target
        const u = t / 0.28, a = u * TAU * 1.15, r = (0.62 * (1 - u) + 0.08) * Z;
        p.emit([Math.cos(a) * r, Math.sin(a) * r, 0.5], [0, 0, 0], [1, 1, 1], { size: 0.55 * Z, life: 0.05, star: true });
        p.emit([Math.cos(a) * r, Math.sin(a) * r, 0.5], [0, 0, 0], rgb(0xbcd4ff), { size: rand(0.12, 0.22), life: 0.35, star: true });
      } else if (!flared) {                                                                  // …and exploding at the face
        flared = true;
        emit.flash(p, { color: 0xffffff, size: 3.4 * Z, life: 0.32, star: true });
        emit.flash(p, { color: 0x9fc2ff, size: 1.6 * Z, life: 0.45 });
        emit.burst(p, { count: 80, at: [0, 0, 0.45], speed: [3.5 * Z, 8 * Z], up: [0, 1.5], colors: [0xffffff, 0xffffff, 0xdfe9ff],   // grinder sparks
          size: [0.1, 0.18], life: [0.25, 0.55], drag: 2.8, gravity: 3, star: true });
        add(decal("starfield", { size: 2.6 * Z, color: 0xffffff, color2: 0x6f7fd8, life: 1.3 }));
      }
    } });
});

defineImpact("force", ({ at, size: Z }) => {
  shake(3, 180);
  return fx({ at, cap: 50, duration: 0.05, init({ p, add }) {
    emit.flash(p, { at: [0, 0, 0.4], size: 0.8 * Z, life: 0.07 });                           // the crack of the blow
    add(decal("cracks", { size: 2.8 * Z, color: 0x2a2018, color2: 0xd9c7a0, life: 2.6 }));
    add(ring({ radius: 1.8 * Z, width: 0.16, life: 0.9, color: 0xb8a07a, dust: true }));
    add(ring({ radius: 1.1 * Z, width: 0.1, life: 0.6, color: 0x8f7a5a, dust: true }), 0.06);
  } });
});

defineImpact("radiant", ({ at, size: Z }) => fx({ at, cap: 300, duration: 1.0,
  init({ p, add }) {
    emit.flash(p, { at: [0, 0, 0.6], size: 4.6 * Z, life: 0.3, star: true });                 // a cross of light
    emit.flash(p, { at: [0, 0, 0.6], color: 0xffd36b, size: 2.2 * Z, life: 0.5 });
    add(decal("sunburst", { size: 3.6 * Z, color: 0xfff2c0, color2: 0xffb347, life: 1.7 }));
    add(ring({ radius: 1.9 * Z, width: 0.04, life: 0.5, color: 0xffe09a }));
  },
  tick({ p, dt }) { emit.disc(p, { perSec: 30, dt, radius: 0.9, z: 0.2, vel: [0, 0, [0.2, 0.6]], colors: 0xfff2c0, size: [0.06, 0.12], life: [0.6, 1.1], twinkle: true }); }   // motes drifting up
}));

defineImpact("water", ({ at, size: Z }) => fx({ at, cap: 400, duration: 0.05, init({ p, add }) {
  add(decal("wet", { size: 2.8 * Z, color: 0x0f2a36, life: 3.2 }));
  add(decal("ripples", { size: 4.4 * Z, color: 0xe8fbff, color2: 0x2aa7d8, life: 1.7 }));
  add(ring({ radius: 1.4 * Z, width: 0.09, life: 0.7, color: 0xf0fcff, dust: true }));        // foam
  emit.burst(p, { count: 170, at: [0, 0, 0.15], from: 0.2, speed: [1.2 * Z, 3.4 * Z], up: [2.5, 4.5],   // a crown of droplets
    colors: [0xbff7ff, 0x6fe0ff, 0xffffff], size: [0.06, 0.12], life: [0.5, 0.9], gravity: 10, drag: 0.6 });
} }));

defineEffect("impact", impact, {
  title: "Impacts", group: "Impacts",
  demos: ["stars", "force", "radiant", "water"].map(kind => ({ label: kind, args: lab => ({ kind, at: lab.at("target") }) }))
});

/** Crashing Tide's burst of seawater (any non-attack use of the hammer). */
export const seawaterBurst = defineEffect("seawaterBurst", ({ at }) => { impact({ kind: "water", at, size: 2 }); shake(6, 300); }, {
  title: "Seawater burst", group: "Marxim",
  demos: [{ args: lab => ({ at: lab.at("target") }) }]
});

/** Little stars circling over a stunned or dazed token's head. */
export const dizzy = defineEffect("dizzy", ({ token, duration = 2500 }) => {
  const E = getEngine();
  const { root, inner } = E.moveSpace({ x: 0, y: 0 });
  const parts = new Particles(8, E); inner.add(parts.points);
  for (let k = 0; k < 5; k++) parts.emit([0, 0, 0], [0, 0, 0], k % 2 ? [1, 0.95, 0.6] : [1, 1, 1], { size: 0.16, life: duration / 1000 });
  const t0 = clock.now();
  E.add({
    root,
    update(now, dt) {
      const c = centerOf(token), t = (now - t0) / 1000;
      root.position.set(c.x, c.y, 0);
      for (let k = 0; k < 5; k++) {
        const a = t * 4 + k / 5 * TAU;
        parts.p.set([Math.cos(a) * 0.32, Math.sin(a) * 0.14 + 0.38, 0.5 + 0.04 * Math.sin(t * 6 + k)], k * 3);
      }
      return parts.update(dt) > 0;
    },
    dispose() { parts.dispose(); }
  });
}, { title: "Dizzy", group: "Impacts", demos: [{ args: lab => ({ token: lab.token("target") }) }] });

export { impact };
