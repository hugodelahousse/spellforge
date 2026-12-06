/**
 * Yashid, cleric of Ioun: everything in "the yellow light of Ioun" (IOUN), each spell its own shape.
 *   guidingBolt      "golden energy guiding bolts"; the target glimmers until the next attack
 *   sacredFlame      called down from his raised hands onto the target, flames rolling up them
 *   massHealing      holy script writes itself in gold around him, a shaft of light pours onto each ally, a halo turning
 *                    over them and motes rising ("a glowy golden Yashid", S18)
 *   spiritGuardians  "my books that are flying around me" (S48), 15 ft radius, following him (lasting)
 */
import { THREE, later } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { spectralMaterial } from "../engine/materials.js";
import { boxGeo } from "../engine/geometry.js";
import { projectile, emit, area, orbit } from "../engine/kit.js";
import { decal, pillar } from "../engine/meshes.js";
import { TAU, rand, pal, pick, rate, pt, easeOut } from "../engine/math.js";
import { IOUN } from "./palettes.js";
import { defineEffect, impact } from "./registry.js";

export function guidingBolt({ from, to, target = null, hit = true }) {
  projectile({ from, to, colors: IOUN, speed: 18, size: 0.3, arc: 0.5, trail: 18,
    onArrive: () => {
      if (!hit) return;
      impact({ kind: "radiant", at: to, size: 0.8 });
      fx({ at: to, follow: target?.w ? target : null, cap: 200, duration: 6, tick({ p, dt }) {    // the glimmer
        for (let k = 0; k < rate(14, dt); k++) { const a = rand(0, TAU), r = rand(0.3, 0.55);
          p.emit([Math.cos(a) * r, Math.sin(a) * r, rand(0.2, 0.7)], [0, 0, 0.2], pal(IOUN)[k % 4], { size: rand(0.08, 0.14), life: rand(0.5, 1), twinkle: true }); }
      } });
    } });
}

export function sacredFlame({ to }) {
  const G = [0xffffff, 0xfff2c0, 0xffd36b, 0xffb347];
  return fx({
    at: to, cap: 900, duration: 0.9,
    tick({ p, t, dt }) {
      if (t < 0.25) emit.fall(p, { perSec: 500, dt, radius: 0.35, height: 3, speed: 12, colors: G, size: [0.12, 0.22], life: 0.25 });   // falling from above
      else emit.disc(p, { perSec: 260, dt, radius: 0.45, z: 0.1, vel: [[-0.3, 0.3], [-0.3, 0.3], [1, 2.5]], colors: G, size: [0.14, 0.26], life: [0.3, 0.6], drag: 1 });   // flames rolling up
      if (t > 0.24 && t < 0.27) emit.flash(p, { at: [0, 0, 0.3], color: G[0], size: 1.8, life: 0.2 });
    }
  });
}

export function massHealing({ caster, targets = [] }) {
  const G = pal(IOUN);
  fx({ at: pt(caster), follow: caster.w ? caster : null, cap: 600, duration: 2.2,
    init({ add }) {
      add(decal("script", { size: 3.6, color: 0xffe9a8, color2: 0xffb347, life: 2.8 }));
      add(pillar({ radius: 0.7, height: 4, color: 0xfff6d8, color2: 0xffc75a, life: 1.8, intensity: 1.2 }));
    },
    tick({ p, t, dt }) {
      p.emit([0, 0, 0.3], [0, 0, 0], G[0], { size: 1.6 + 0.3 * Math.sin(t * 6), life: 0.05 });
      emit.disc(p, { perSec: 30, dt, radius: 1.2, z: 0.1, vel: [0, 0, [0.4, 0.9]], colors: IOUN, size: [0.06, 0.12], life: [0.8, 1.4], twinkle: true });
    } });
  targets.forEach((tg, i) => later(0.25 + i * 0.16, () => fx({ at: pt(tg), follow: tg.w ? tg : null, cap: 400, duration: 1.6,
    init({ add }) { add(pillar({ radius: 0.5, height: 5, color: 0xfff6d8, color2: 0xffc75a, life: 1.5, intensity: 1.4 })); },
    tick({ p, t, dt }) {
      for (let k = 0; k < 12; k++) { const a = t * 2.5 + k / 12 * TAU;                         // a halo turning over them
        p.emit([Math.cos(a) * 0.38, Math.sin(a) * 0.38, 0.95], [0, 0, 0], G[k % 2 ? 1 : 0], { size: 0.09, life: 0.05 }); }
      for (let k = 0; k < rate(40, dt); k++) { const a = rand(0, TAU), r = rand(0.1, 0.5);          // motes drifting up like down feathers
        p.emit([Math.cos(a) * r, Math.sin(a) * r, 0.1], [Math.sin(t * 3 + k) * 0.2, Math.cos(t * 3 + k) * 0.2, rand(0.5, 1.1)], pick(G), { size: rand(0.06, 0.11), life: rand(0.8, 1.3), twinkle: true }); }
    } })));
}

/** One flapping book: two covers with a page each, hinged at the spine. */
function book(geos, mats) {
  const [cover, page] = geos, [body, leaf] = mats;
  const g = new THREE.Group(), left = new THREE.Group(), right = new THREE.Group();
  for (const [side, s] of [[left, -1], [right, 1]]) {
    const c = new THREE.Mesh(cover, body); c.position.x = 0.17 * s; side.add(c);
    const p = new THREE.Mesh(page, leaf); p.position.set(0.16 * s, 0, 0.02); side.add(p);
  }
  g.add(left, right);
  return { g, left, right, flap: rand(5, 7) };
}

export function spiritGuardians({ token, radius = 15, count = 8 }) {
  const G = pal(IOUN);
  return area({
    token, radius, colors: IOUN, edge: 40, cap: 1200,                                          // motes on the edge of the 15 ft circle
    init(ctx) {
      const geos = [boxGeo(0.34, 0.26, 0.03), boxGeo(0.3, 0.24, 0.015)];
      ctx.geos.push(...geos);
      ctx.books = Array.from({ length: count }, () => {
        const mats = [spectralMaterial(0xffb347, 0.5, { edge: 3, core: 0.12 }), spectralMaterial(0xffe6a0, 0.55, { edge: 2.4, core: 0.25 })];
        ctx.mats.push(...mats);
        const b = book(geos, mats); ctx.inner.add(b.g); return b;
      });
    },
    tick({ p, t, dt, fade, books, mats, R }) {
      const grow = easeOut(Math.min(1, t / 0.8)) * fade;
      books.forEach((b, i) => {
        const { pos, heading, phase } = orbit(i, books.length, t, { radius: R * 0.75 * grow, speed: 0.9, z: 0.6, bob: 0.12, bobSpeed: 2 });
        b.g.position.set(...pos);
        b.g.rotation.set(0.9, 0, heading);                                                   // tilted up, so you see them fly open like wings
        const open = 0.5 + 0.45 * Math.sin(t * b.flap + phase);                              // pages flapping like wings
        b.left.rotation.y = -open; b.right.rotation.y = open;
        b.g.scale.setScalar(Math.max(0.001, grow * 1.1));
        if (Math.random() < dt * 25) p.emit(pos, [0, 0, -0.2], pick(G), { size: rand(0.06, 0.12), life: rand(0.5, 1), twinkle: true });
      });
      for (const m of mats) m.uniforms.uOpacity.value = fade;
    }
  });
}

defineEffect("guidingBolt", guidingBolt, {
  title: "Guiding Bolt", group: "Yashid",
  demos: [{ label: "hit", args: lab => ({ from: lab.at("caster"), to: lab.at("target"), target: lab.token("target") }) },
    { label: "miss", args: lab => ({ from: lab.at("caster"), to: lab.at("target", 0.6, 0.5), hit: false }) }]
});
defineEffect("sacredFlame", sacredFlame, { title: "Sacred Flame", group: "Yashid", demos: [{ args: lab => ({ to: lab.at("target") }) }] });
defineEffect("massHealing", massHealing, {
  title: "Mass Healing", group: "Yashid",
  demos: [{ args: lab => ({ caster: lab.token("caster"), targets: [lab.token("ally"), lab.token("ally2")] }) }]
});
defineEffect("spiritGuardians", spiritGuardians, { title: "Spirit Guardians", group: "Yashid", lasting: true, demos: [{ args: lab => ({ token: lab.token("caster") }) }] });
