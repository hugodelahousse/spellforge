/**
 * Marxim's smites, each its own look:
 *   divineSmite    light gathers above the target, then a pillar of white holy fire slams down: a white-out flash, a heavy
 *                  shake, white embers, and "a huge burn mark… that is not healing" seared into the ground (S29)
 *   blindingSmite  a flash of yellow-gold light, then "glowing eyes, but… he cannot see anymore" (lasting: blinded until the spell ends)
 *   shiningSmite   the target "starts to shine from its wounds", lit up from inside while he concentrates (lasting)
 */
import { shake } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { ring, decal, pillar } from "../engine/meshes.js";
import { TAU, rand, pal, pick, rate, pt } from "../engine/math.js";
import { defineEffect, impact } from "./registry.js";

const GOLD = [0xffd36b, 0xfff2c0, 0xffffff];

export function divineSmite({ target }) {
  const W = [0xffffff, 0xfff8e8, 0xfff2c0], SLAM = 0.32;
  let slammed = false;
  return fx({
    at: pt(target), follow: target.w ? target : null, cap: 1400, duration: 2.4,
    tick({ p, t, dt, add }) {
      if (t < SLAM) for (let k = 0; k < rate(260, dt); k++) {                                  // the light gathering above, sweeping down and in
        const a = rand(0, TAU), r = rand(0.9, 1.6), z = rand(1.5, 2.8);
        p.emit([Math.cos(a) * r, Math.sin(a) * r, z], [-Math.cos(a) * r * 3, -Math.sin(a) * r * 3, -z * 1.2], pal(W)[k % 3], { size: rand(0.06, 0.12), life: 0.3 });
      }
      if (t >= SLAM && !slammed) {                                                            // SLAM
        slammed = true;
        shake(14, 520);
        add(pillar({ radius: 0.75, height: 4.5, color: 0xffffff, color2: 0xfff2c0, life: 0.7, intensity: 2.4 }));
        emit.flash(p, { size: 9, life: 0.16 });                                               // white-out
        emit.flash(p, { size: 5, life: 0.3, star: true });
        add(ring({ radius: 2.8, width: 0.05, life: 0.45, color: 0xffffff }));
        add(ring({ radius: 2.4, width: 0.22, life: 0.9, color: 0x9a8f80, dust: true }));
        add(decal("brand", { size: 2.4, color: 0xffffff, color2: 0xffe6b0, life: 5 }));
        emit.burst(p, { count: 220, at: [0, 0, 0.3], speed: [2, 6.5], up: [0.5, 3], colors: W, size: [0.08, 0.18], life: [0.35, 0.9], drag: 2.6, gravity: 2 });
      }
      if (t > SLAM + 0.2) for (let k = 0; k < rate(45, dt); k++)                               // white burns smouldering on them
        p.emit([rand(-0.35, 0.35), rand(-0.35, 0.35), 0.45], [0, 0, rand(0.3, 0.9)], pal(W)[k % 3], { size: rand(0.07, 0.13), life: rand(0.4, 0.9), twinkle: true });
    }
  });
}

export function blindingSmite({ target }) {
  const G = pal(GOLD);
  impact({ kind: "radiant", at: pt(target), size: 0.8 });
  return fx({
    at: pt(target), follow: target.w ? target : null, cap: 200, lasting: true,   // blinded until the spell ends (concentration)
    tick({ p, t, dt, fade }) {
      if (t < 0.3) return;
      const k = Math.min(1, (t - 0.3) / 0.6) * fade;                       // the eyes kindle after the flash
      const glow = k * (0.85 + 0.15 * Math.sin(t * 2.2));                  // a slow breath, not a flicker
      const dim = (c, a) => c.map(v => v * a);
      p.hold([0, 0.16, 0.5], dim(G[0], 0.18 * k), { size: 1.4 });                  // a gold haze over the brow
      for (const x of [-0.15, 0.15]) {
        p.hold([x, 0.18, 0.55], dim(G[0], 0.55 * glow), { size: 0.6 * glow });     // bloom
        p.hold([x, 0.18, 0.56], dim(G[2], glow), { size: 0.22 });                   // white-hot core
        for (let n = 0; n < rate(6 * k, dt); n++)                                                       // light rising off them like tears
          p.emit([x + rand(-0.03, 0.03), 0.18, 0.56], [rand(-0.04, 0.04), rand(-0.03, 0.03), rand(0.15, 0.28)], dim(G[1], 0.9), { size: rand(0.09, 0.14), life: rand(0.9, 1.4), drag: 0.6 });
      }
    }
  });
}

export function shiningSmite({ target }) {
  const G = pal(GOLD);
  impact({ kind: "radiant", at: pt(target), size: 0.7 });
  return fx({
    at: pt(target), follow: target.w ? target : null, cap: 400, lasting: true,
    tick({ p, t, dt, fade }) {
      p.emit([0, 0, 0.1], [0, 0, 0], G[0], { size: (1.6 + 0.2 * Math.sin(t * 3)) * fade, life: 0.05 });   // 5 ft of bright light around it
      for (let k = 0; k < rate(30 * fade, dt); k++) { const a = rand(0, TAU), r = rand(0, 0.4);             // light leaking from the wounds
        p.emit([Math.cos(a) * r, Math.sin(a) * r, 0.45], [Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.3], pick(G), { size: rand(0.06, 0.12), life: rand(0.4, 0.8) }); }
    }
  });
}

const onTarget = [{ args: lab => ({ target: lab.token("target") }) }];
defineEffect("divineSmite", divineSmite, { title: "Divine Smite", group: "Marxim", demos: onTarget });
defineEffect("blindingSmite", blindingSmite, { title: "Blinding Smite", group: "Marxim", lasting: true, demos: onTarget });
defineEffect("shiningSmite", shiningSmite, { title: "Shining Smite", group: "Marxim", lasting: true, demos: onTarget });
