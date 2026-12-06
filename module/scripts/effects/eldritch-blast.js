/**
 * Eldritch Blast (Legoless): never described at the table; her night-sky palette, not lightning. A volley: one beam
 * per cantrip tier (3 at levels 11-16), charged in her hand, fired in quick succession on fanned arcs, each a heavy orb
 * of force with a starlight lance behind it that punches through the target.
 * data: { from, beams: [{ to, hit }] }  (or { from, to, hit } for a single beam)
 */
import { shake, later } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { decal, ring } from "../engine/meshes.js";
import { TAU, rand, rgb, pal, pick, rate, randomUnit, angleDeg, distSq } from "../engine/math.js";
import { defineEffect } from "./registry.js";

const SKY = [0xffffff, 0xd8ccff, 0x9f8cff, 0x6a4fd8];
const CHARGE = 0.32, GAP = 0.17;   // s: charging before the first beam, between beams

export function eldritchBlast({ from, beams, to, hit = true }) {
  beams ??= [{ to, hit }];
  const P = pal(SKY);

  // the charge: night sky gathering into her hand, then a flare as the first beam leaves
  fx({ at: from, aim: angleDeg(from, beams[0].to), cap: 500, duration: CHARGE + GAP * beams.length,
    init({ p, add }) {
      for (let k = 0; k < 90; k++) { const v = randomUnit(), r = rand(0.9, 1.4);
        p.emit([0.35 + v[0] * r, v[1] * r, 0.45 + v[2] * r * 0.6], [-v[0] * r / CHARGE, -v[1] * r / CHARGE, -v[2] * r * 0.6 / CHARGE], pick(P), { size: rand(0.07, 0.14), life: CHARGE, star: k % 3 === 0 }); }
      add(decal("starfield", { size: 1.6, color: 0xffffff, color2: 0x3a2a8a, life: CHARGE + GAP * beams.length + 0.3 }));   // her patron's sky opens under her
    },
    tick({ p, t }) {
      const glow = Math.min(1, t / CHARGE);
      p.emit([0.35, 0, 0.45], [0, 0, 0], rgb(0x5a3fc8), { size: 0.5 + glow * 0.6, life: 0.05 });
      p.emit([0.35, 0, 0.45], [0, 0, 0], [1, 1, 1], { size: 0.15 + glow * 0.3, life: 0.05, star: true });
    } });

  beams.forEach((beam, i) => later(CHARGE + GAP * i, () => fire(beam, i)));

  function fire({ to, hit }, i) {
    const d = distSq(from, to), aim = angleDeg(from, to);
    const side = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.min(1.1, 0.25 + d * 0.06);   // fan the volley: centre, left, right…
    const T = Math.max(0.1, d / 26);
    shake(2, 90);
    fx({ at: from, aim, cap: 1600, duration: T + 0.05,
      init({ p, add }) {                                                                       // muzzle flare
        emit.flash(p, { at: [0.4, 0, 0.45], size: 1.3, life: 0.1, star: true });
        add(ring({ radius: 0.7, width: 0.03, life: 0.18, color: 0xd8ccff }));
      },
      tick({ p, t, dt }) {
        const u = Math.min(1, t / T), x = 0.4 + (d - 0.4) * u, y = side * Math.sin(Math.PI * u), z = 0.45 + 0.25 * Math.sin(Math.PI * u);
        p.emit([x, y, z], [0, 0, 0], rgb(0x5a3fc8), { size: 1.05, life: 0.05 });                // the orb of force
        p.emit([x, y, z], [0, 0, 0], rgb(0xb9a8ff), { size: 0.6, life: 0.05 });
        p.emit([x, y, z], [0, 0, 0], [1, 1, 1], { size: 0.42, life: 0.05, star: true });           // white-hot starlight core
        for (let k = 0; k < 3; k++) {                                                             // three spiralling strands
          const ph = t * 60 + k * TAU / 3, r = 0.24;
          p.emit([x - 0.05, y + Math.cos(ph) * r, z + Math.sin(ph) * r], [0, 0, 0], P[k], { size: rand(0.09, 0.15), life: 0.28, star: k === 0 });
        }
        for (let k = 0; k < rate(900, dt); k++) {                                                 // the lance: a streak that hangs a moment
          const back = rand(0, 0.6), uu = Math.max(0, u - back / Math.max(d, 0.5));
          p.emit([0.4 + (d - 0.4) * uu, side * Math.sin(Math.PI * uu) + rand(-0.04, 0.04), 0.45 + 0.25 * Math.sin(Math.PI * uu) + rand(-0.04, 0.04)],
            [rand(-0.4, 0), rand(-0.2, 0.2), rand(-0.2, 0.2)], pick(P), { size: rand(0.05, 0.13), life: rand(0.2, 0.45), drag: 2, star: k % 5 === 0 });
        }
      } });
    later(T, () => hit ? blast(to, aim, i) : fizzle(to, aim));
  }

  // the hit: force driven *through* the target, aimed along the beam
  function blast(to, aim, i) {
    shake(i === beams.length - 1 ? 9 : 6, 260);
    fx({ at: to, aim, cap: 700, duration: 0.05, init({ add, p }) {
      emit.flash(p, { at: [0, 0, 0.45], size: 3.4, life: 0.16, star: true });
      emit.flash(p, { at: [0, 0, 0.4], color: 0x7a5cff, size: 2.4, life: 0.4 });
      emit.flash(p, { at: [0, 0, 0.4], color: 0x2a1a6a, size: 3.0, life: 0.55 });
      add(ring({ radius: 1.7, width: 0.05, life: 0.32, color: 0xffffff }));
      add(ring({ radius: 2.6, width: 0.035, life: 0.5, color: 0x9f8cff }), 0.06);
      add(decal("starfield", { size: 2.8, color: 0xffffff, color2: 0x3a2a8a, life: 1.1 }), 0.04);      // a tear into her patron's night sky
      for (let k = 0; k < 190; k++) {                                                                   // starlight shrapnel blown out behind
        const a = rand(-0.6, 0.6) * (k % 3 ? 1 : 0.4), sp = rand(3.5, 10);
        p.emit([0.15, 0, 0.4], [Math.cos(a) * sp, Math.sin(a) * sp, rand(-0.5, 1.6)], rgb(pick([0xffffff, 0xd8ccff, 0x9fc2ff, 0xb9a8ff])),
          { size: rand(0.08, 0.22), life: rand(0.3, 0.7), drag: 2.4, star: k % 2 === 0 });
      }
      emit.burst(p, { count: 40, at: [0, 0, 0.05], speed: [1.5, 3], up: [0, 0.4], colors: 0x6a5a9a, size: [0.12, 0.25], life: [0.4, 0.8], drag: 3 });   // dust kicked up
    } });
  }

  // a miss: the beam tears past and bursts harmlessly beyond
  function fizzle(to, aim) {
    fx({ at: to, aim, cap: 200, duration: 0.05, init({ p }) {
      emit.flash(p, { at: [0, 0, 0.45], color: 0x9f8cff, size: 1.2, life: 0.15 });
      emit.cone(p, { count: 60, at: [0, 0, 0.45], spread: 23, speed: [2, 5], up: [-0.3, 0.6], colors: SKY, size: [0.05, 0.12], life: [0.2, 0.4], drag: 3, star: 1 / 3 });
    } });
  }
}

/** How many beams Eldritch Blast fires at a character level (the cantrip's tiers). */
export const beamCount = level => level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1;

defineEffect("eldritchBlast", eldritchBlast, {
  title: "Eldritch Blast", group: "Legoless",
  demos: [
    { label: "1 beam", args: lab => ({ from: lab.at("caster"), beams: [{ to: lab.at("target"), hit: true }] }) },
    { label: "3 beams", args: lab => ({ from: lab.at("caster"), beams: [{ to: lab.at("target"), hit: true }, { to: lab.at("target"), hit: true }, { to: lab.at("target"), hit: true }] }) },
    { label: "split + miss", args: lab => ({ from: lab.at("caster"), beams: [{ to: lab.at("target"), hit: true }, { to: lab.at("target2"), hit: true }, { to: lab.at("target", 1.5, 1), hit: false }] }) }
  ]
});
