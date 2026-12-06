/** Misty Step / the rapier's teleport (Legoless): "in a puff of starlight", gone, and appearing again in starlight. */
import { later } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { STARLIGHT } from "./palettes.js";
import { defineEffect } from "./registry.js";

const puff = (at, inward) => fx({ at, cap: 400, duration: 0.05, init({ p }) {
  emit.flash(p, { at: [0, 0, 0.4], size: 1.6, life: 0.2 });
  emit.sphere(p, { count: 220, at: [0, 0, 0.4], radius: inward ? 0.9 : 0.05, speed: inward ? [-3.2, -1.5] : [1.5, 3.2], flatten: 0.5,
    colors: STARLIGHT, size: [0.14, 0.26], life: [0.4, 0.8], drag: 2.5, twinkle: true });
} });

export function mistyStep({ from, to }) {
  puff(from, true);
  later(0.26, () => puff(to, false));
}

defineEffect("mistyStep", mistyStep, { title: "Misty Step", group: "Legoless", demos: [{ args: lab => ({ from: lab.at("caster"), to: lab.at("caster", 2, 2) }) }] });
