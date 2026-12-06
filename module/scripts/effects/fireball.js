/**
 * Fireball (Fenwick): an ember shot to the point, then a blast filling the radius. `element` changes the whole blast,
 * not just its colour (Fenwick's Elemental Adept swaps the damage type):
 *   fire       a billowing ball that burns out from the inside, charred ground with embers glowing in it
 *   cold       still bursts like fire but icy, frost spreading over the ground, snow falling
 *   thunder    "a big explosion of sound": pressure rings and dust, cracked ground, barely any flame
 *   lightning  forks striking out to the edge of the blast, the ground scorched where they land
 *   others     the fire look in that element's palette
 */
import { shake } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { projectile, emit } from "../engine/kit.js";
import { decal, fire, ring, lightning } from "../engine/meshes.js";
import { TAU, sq, rand, pal } from "../engine/math.js";
import { ELEMENT } from "./palettes.js";
import { defineEffect } from "./registry.js";

export function explosion({ at, radius = 20, element = "fire" }) {
  const C = pal(ELEMENT[element] ?? ELEMENT.fire), R = sq(radius), D = R * 2;
  shake(element === "thunder" ? 11 : 7, 380);
  return fx({
    at, cap: 1600, duration: element === "cold" ? 2.8 : 0.4,
    init({ p, add }) {
      if (element === "cold") {
        add(fire({ size: D * 1.05, life: 0.8, colors: [0xffffff, 0xbfe8ff, 0x6fc3ff, 0x1f4a8a] }));
        add(decal("frost", { size: D * 1.15, color: 0xeaf8ff, color2: 0x5fa8e0, life: 3.6 }), 0.1);
        add(ring({ radius: R * 1.2, width: 0.05, life: 0.6, color: 0xdff4ff }));
      } else if (element === "thunder") {
        add(fire({ size: D * 0.7, life: 0.45, colors: [0xffffff, 0xd0d6ff, 0x9aa8ff, 0x3a2f8a] }));
        for (let w = 0; w < 3; w++) add(ring({ radius: R * (1.35 - w * 0.12), width: 0.045, life: 0.7, color: [0xffffff, 0xd0d6ff, 0x9aa8ff][w] }), w * 0.09);
        add(ring({ radius: R * 1.3, width: 0.2, life: 1.0, color: 0x6a5a48, dust: true }));
        add(decal("cracks", { size: D * 0.8, color: 0x241c16, color2: 0xcdbb94, life: 3 }));
      } else if (element === "lightning") {
        for (let b = 0; b < 7; b++) { const a = b / 7 * TAU + rand(-0.2, 0.2);
          add(lightning({ from: [0, 0, 0.5], to: [Math.cos(a) * R, Math.sin(a) * R, 0.03], width: 0.08, life: 0.55, color: 0xbfe8ff, branches: 2 }), rand(0, 0.12)); }
        add(decal("scorch", { size: D * 0.9, color: 0x14161c, life: 3.5 }));
        emit.flash(p, { at: [0, 0, 0.4], size: R * 1.3, life: 0.12 });
      } else {
        add(fire({ size: D * 1.1, life: 1.25, colors: ELEMENT[element] ?? ELEMENT.fire }));
        add(decal("scorch", { size: D * 1.15, color: 0x1a120c, life: 4.5 }), 0.15);
        add(decal("embers", { size: D * 1.1, color: 0xffd38a, color2: 0xff4a1a, life: 3 }), 0.5);
        add(ring({ radius: R * 1.3, width: 0.22, life: 0.9, color: 0x5a4a3a, dust: true }));
        for (let k = 0; k < 70; k++) { const a = rand(0, TAU), r = R * Math.sqrt(Math.random());      // burning debris thrown up
          p.emit([Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4, 0.3], [Math.cos(a) * rand(1, 3), Math.sin(a) * rand(1, 3), rand(1, 3)], C[k % 3], { size: rand(0.08, 0.14), life: rand(0.6, 1.2), gravity: 3, drag: 0.6 }); }
      }
    },
    tick({ p, dt }) {
      if (element === "cold") emit.disc(p, { perSec: 140, dt, radius: R, z: [1.5, 2.5], vel: [[-0.1, 0.1], [-0.1, 0.1], [-0.8, -0.4]],   // "little snow falls down"
        colors: 0xffffff, size: [0.06, 0.11], life: 2.5, twinkle: true });
    }
  });
}

export function fireball({ from, to, radius = 20, element = "fire" }) {
  const C = ELEMENT[element] ?? ELEMENT.fire;
  projectile({ from, to, colors: C.slice(0, 3), speed: 16, size: 0.26, arc: 0.9, trail: 14, onArrive: () => explosion({ at: to, radius, element }) });
}

const ELEMENTS = ["fire", "cold", "thunder", "lightning", "acid", "necrotic"];
defineEffect("fireball", fireball, {
  title: "Fireball", group: "Fenwick",
  demos: ELEMENTS.map(element => ({ label: element, args: lab => ({ from: lab.at("caster"), to: lab.at("target", 1, 0), element }) }))
});
defineEffect("explosion", explosion, {
  title: "Fireball: blast only", group: "Fenwick",
  demos: [{ label: "fire 20 ft", args: lab => ({ at: lab.at("target", 1, 0) }) }]
});
