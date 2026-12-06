/**
 * Wall of Force (Fenwick): invisible by the rules, shown as a shimmering purple barrier (the user's call). Lasting.
 *   shape "dome"   radius ft around `at`: a force dome with a rim of light and glints running over it
 *   shape "panel"  from `at` to `to`, 10 ft high: a standing sheet of force on a glowing band
 */
import { THREE } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { spectralMaterial } from "../engine/materials.js";
import { domeGeo } from "../engine/geometry.js";
import { ring, forceSheet, groundBand } from "../engine/meshes.js";
import { TAU, sq, rand, rgb, pick, rate, easeOut, angleDeg, distSq } from "../engine/math.js";
import { defineEffect } from "./registry.js";

export function wallOfForce({ at, to = null, radius = 10, shape = "dome" }) {
  const color = 0xa874ff;
  return fx({
    at, aim: to ? angleDeg(at, to) : 0, cap: 600, lasting: true,
    init(ctx) {
      if (shape === "dome") {
        const R = sq(radius), geo = domeGeo(R), mat = spectralMaterial(color, 0.3, { edge: 4, core: 0.04 });
        ctx.mesh = new THREE.Mesh(geo, mat); ctx.inner.add(ctx.mesh); ctx.mats.push(mat); ctx.geos.push(geo); ctx.R = R;
        ctx.add(ring({ radius: R * 1.05, width: 0.03, life: 0.5, color: 0xd9c2ff }));
      } else {
        const L = distSq(at, to);
        ctx.add(forceSheet({ length: L, height: 2, color, color2: 0xe8dcff }));
        ctx.add(groundBand({ length: L, width: 0.7, color }));
      }
    },
    tick({ p, t, dt, fade, mesh, mats, R }) {
      if (shape !== "dome") return;
      const grow = easeOut(Math.min(1, t / 0.6));
      mesh.scale.set(grow, grow, grow);
      mats[0].uniforms.uOpacity.value = fade * (0.75 + 0.25 * Math.sin(t * 3.1)) * (1 + 1.5 * Math.max(0, 1 - t / 0.8));
      for (let k = 0; k < rate(30 * fade, dt); k++) { const a = rand(0, TAU), v = rand(0, Math.PI / 2);   // glints running over it
        p.emit([Math.cos(a) * Math.cos(v) * R, Math.sin(a) * Math.cos(v) * R, Math.sin(v) * R], [0, 0, 0], rgb(pick([0xd9c2ff, 0xffffff])), { size: rand(0.06, 0.1), life: rand(0.3, 0.6), star: true }); }
    }
  });
}

defineEffect("wallOfForce", wallOfForce, {
  title: "Wall of Force", group: "Fenwick", lasting: true,
  demos: [
    { label: "dome", args: lab => ({ at: lab.at("target") }) },
    { label: "panel", args: lab => ({ at: lab.at("target", -0.5, -2), to: lab.at("target", -0.5, 2), shape: "panel" }) }
  ]
});
