/**
 * Storm of Radiance (Legoless; S39: "a very sparkly starlight kind of light that looks like a moonbeam coming from the
 * sky… searing light and raising thunder"; 10 ft radius, lasting while she concentrates). A churning cloud vortex
 * overhead, a moonbeam of starlight pouring through its eye, starlight lightning striking inside the circle with
 * thunder, sparkling rain and wind. Lasting.
 */
import { shake } from "../engine/engine.js";
import { emit, area } from "../engine/kit.js";
import { lightning, stormClouds, pillar } from "../engine/meshes.js";
import { TAU, rand, rgb, pal, pick, rate } from "../engine/math.js";
import { STARLIGHT } from "./palettes.js";
import { defineEffect } from "./registry.js";

export function stormOfRadiance({ at, radius = 10 }) {
  const P = pal(STARLIGHT);
  let nextStrike = 0.35;
  return area({
    at, radius, cap: 2600, decal: { kind: "starfield", color: 0xffffff, color2: 0x5a6fd8 },   // the lit ground under it
    init(ctx) {
      const { R } = ctx;
      ctx.clouds = ctx.add(stormClouds({ radius: R * 1.12, z: 2.4, color: 0x8f9cff, color2: 0xffffff, radiant: true }));
      ctx.beam = ctx.add(pillar({ radius: R * 0.3, height: 2.3, color: 0xffffff, color2: 0x9fb8ff, life: 1e9, intensity: 1.1 }));
    },
    tick(ctx) {
      const { p, t, dt, fade, add, clouds, beam, R } = ctx;
      for (let k = 0; k < rate(300 * fade, dt); k++) {                                         // sparkling rain
        const a = rand(0, TAU), r = R * 0.95 * Math.sqrt(Math.random());
        p.emit([Math.cos(a) * r, Math.sin(a) * r, rand(1.6, 2.3)], [0, 0, -rand(6, 9)], pick(P), { size: rand(0.05, 0.1), life: 0.3, star: k % 4 === 0 });
      }
      emit.ring(p, { perSec: 90 * fade, dt, radius: [R * 0.85, R], z: [0.1, 1], swirl: [3, 5], up: 0,   // wind circling the edge
        colors: 0xcfd8ff, size: [0.04, 0.07], life: [0.2, 0.4] });
      if (t > nextStrike && fade > 0.5) {                                                         // a strike of starlight, and thunder
        nextStrike = t + rand(0.35, 0.85);
        const a = rand(0, TAU), r = R * 0.85 * Math.sqrt(Math.random()), x = Math.cos(a) * r, y = Math.sin(a) * r;
        add(lightning({ from: [x * 1.1 + rand(-0.2, 0.2), y * 1.1 + rand(-0.2, 0.2), 2.3], to: [x, y, 0.03], width: 0.07, life: 0.3, color: 0xe0e8ff, branches: 2, jag: 0.4 }));
        emit.flash(p, { at: [x, y, 0.1], size: 1.6, life: 0.16, star: true });
        emit.burst(p, { count: 40, at: [x, y, 0.1], speed: [1.5, 3.5], up: [0, 1.5], colors: STARLIGHT, size: [0.06, 0.12], life: [0.2, 0.45], drag: 3, star: true });
        clouds.userData.flash(1); beam.userData.flicker(1);
        if (Math.random() < 0.5) shake(2, 160);
      }
    }
  });
}

defineEffect("stormOfRadiance", stormOfRadiance, { title: "Storm of Radiance", group: "Legoless", lasting: true, demos: [{ args: lab => ({ at: lab.at("target") }) }] });
