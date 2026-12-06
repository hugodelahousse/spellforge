/**
 * Yashid, cleric of Ioun: everything in "the yellow light of Ioun" (IOUN), each spell its own shape.
 *   guidingBolt      "golden energy guiding bolts"; the target glimmers until the next attack
 *   sacredFlame      called down from his raised hands onto the target, flames rolling up them
 *   massHealingWord  a word spoken ("please, Ioun, save us", S37): a ring of script flares off him, and a ribbon of gold
 *                    script streaks to each ally like a swift, wraps once round them, tightening, and sinks in as a glow
 *   massCureWounds   script writes itself under him, "a glowy golden Yashid" (S18); then a slow, heavy wave of warm light
 *                    swells across the 30 ft sphere and each target blooms from inside as it reaches them; gold dust settles
 *   spiritGuardians  "my books that are flying around me" (S48), 15 ft radius, following him (lasting)
 */
import { THREE, later } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { spectralMaterial } from "../engine/materials.js";
import { boxGeo } from "../engine/geometry.js";
import { projectile, emit, area, orbit } from "../engine/kit.js";
import { decal, ring, shaderMesh } from "../engine/meshes.js";
import { TAU, rand, pal, pick, rate, pt, sq, distSq, angleDeg, easeOut } from "../engine/math.js";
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

const dim = (c, a) => c.map(v => v * a);

/** A ring of gold script flaring out from him as he speaks the word (air, above the tokens). */
const GLYPH_FLARE = /* glsl */`
  void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q); float ang = atan(q.y, q.x); float p = life();
    float rr = 0.32 + 0.48 * (1.0 - pow(1.0 - p, 3.0));                                  // spreading as the word leaves him
    float rot = fract(ang / 6.28318 + uT * 0.12);
    float cell = floor(rot * 30.0), f = fract(rot * 30.0);
    float rv = (r - rr) / 0.11 + 0.5;
    float g = 0.0;
    for (int j = 0; j < 2; j++) { float fj = float(j);
      vec2 A = vec2(hash(vec2(cell, fj)), hash(vec2(cell, fj + 0.5))) * 0.8 + 0.1;
      vec2 B = vec2(hash(vec2(cell, fj + 0.2)), hash(vec2(cell, fj + 0.7))) * 0.8 + 0.1;
      g = max(g, smoothstep(0.11, 0.04, seg(vec2(f, rv), A, B))); }
    g *= step(0.0, rv) * step(rv, 1.0) * step(0.25, hash(vec2(cell, 9.0)));
    float lines = exp(-abs(r - rr + 0.07) * 170.0) * 0.55 + exp(-abs(r - rr - 0.07) * 170.0) * 0.35;
    float k = (g * 1.25 + lines) * (1.0 - smoothstep(0.35, 1.0, p)) * smoothstep(0.0, 0.05, uT) * uFade * smoothstep(1.0, 0.9, r);
    if (k < 0.002) discard;
    gl_FragColor = vec4(mix(uColor2, uColor, g) * k, min(k, 1.0)); }`;

/**
 * Mass Healing Word: he speaks, a ring of script flares off him, and a ribbon of gold script streaks to each ally like a
 * swift, wraps once round them, tightening, and sinks in as a warm glow.
 */
export function massHealingWord({ caster, targets = [] }) {
  const G = pal(IOUN), from = pt(caster);
  fx({ at: from, follow: caster.w ? caster : null, cap: 300, duration: 0.6,                   // the word spoken
    init({ p, add }) {
      add(shaderMesh(GLYPH_FLARE, { size: 3.2, z: 0.55, life: 0.75, color: 0xfff2c0, color2: 0xffb347 }));
      emit.flash(p, { at: [0, 0, 0.5], color: 0xfff2c0, size: 1.6, life: 0.22 });
    },
    tick({ p, t }) {
      const k = Math.max(0, 1 - t / 0.55);
      p.hold([0, 0, 0.45], dim(G[0], 0.35 * k), { size: 1.5 });
      p.hold([0, 0, 0.5], dim(G[1], 0.6 * k), { size: 0.45 });
    } });
  targets.forEach((tg, i) => {
    const to = pt(tg), d = distSq(from, to);
    if (d < 0.3) return later(0.2, () => wordSinksIn(tg, G));                                  // himself: no flight
    const side = i % 2 ? -1 : 1, T = Math.min(0.75, Math.max(0.32, d / 6.5)), W = 0.4, r0 = 0.55;
    const a0 = Math.PI - side * 0.9, end = [d + Math.cos(a0) * r0, Math.sin(a0) * r0];
    const head = s => {                                                                         // where the ribbon's head is, s seconds in
      if (s <= T) { const x = s / T, u = 1 - (1 - x) ** 1.5, b = Math.sin(Math.PI * u);           // a curving flight, launched fast
        return [end[0] * u, end[1] * u + side * b * Math.min(1.4, d * 0.32), 0.5 + b * 0.45]; }
      const x = Math.min(1, (s - T) / W), e = 1 - (1 - x) ** 1.4, a = a0 - side * TAU * e, r = r0 * (1 - 0.6 * e);   // one tightening turn
      return [d + Math.cos(a) * r, Math.sin(a) * r, 0.5 + 0.08 * e];
    };
    let last = head(0), sunk = false;
    later(0.16 + i * 0.07, () => fx({ at: from, aim: angleDeg(from, to), cap: 2400, duration: T + W + 0.05,
      tick({ p, t }) {
        const now = head(Math.min(t, T + W)), dx = now[0] - last[0], dy = now[1] - last[1], len = Math.hypot(dx, dy) || 1e-6;
        const nx = -dy / len, ny = dx / len, n = Math.ceil(len / 0.012), wrap = t > T;
        for (let k = 0; k < n; k++) {                                                          // the script: two strands twisting round a hot thread, in "words"
          const u = (k + Math.random()) / n, s = (t + u * 0.03) * 30, word = Math.sin(s * 0.9) > -0.35;
          const at = (o, dz = 0) => [last[0] + dx * u + nx * o, last[1] + dy * u + ny * o, last[2] + (now[2] - last[2]) * u + dz];
          p.emit(at(rand(-0.01, 0.01)), [0, 0, rand(0, 0.08)], k % 2 ? G[2] : G[1], { size: rand(0.03, 0.05), life: rand(0.35, 0.55) * (wrap ? 1.6 : 1), drag: 2 });   // the thread
          if (!word && Math.random() < 0.85) continue;
          const tw = Math.cos(s * 1.7) * 0.08 * (1 - Math.min(1, Math.max(0, t - T) / W) * 0.5), jit = rand(-0.025, 0.025);
          for (const sgn of [1, -1])
            p.emit(at(sgn * tw + jit, rand(-0.02, 0.02)), [rand(-0.1, 0.1), rand(-0.1, 0.1), rand(0, 0.15)], k % 3 ? G[0] : G[1],
              { size: rand(0.055, 0.1), life: rand(0.6, 0.95) * (wrap ? 1.3 : 1), drag: 1.5, star: Math.random() < 0.04 });
        }
        p.emit(now, [0, 0, 0], G[2], { size: 0.3, life: 0.05 });                                // the hot white-gold head
        p.emit(now, [0, 0, 0], dim(G[1], 0.8), { size: 0.55, life: 0.07 });
        p.emit(now, [0, 0, 0], dim(G[0], 0.45), { size: 0.9, life: 0.35 });                      // a soft sheath of light trailing
        last = now;
        if (t >= T + W && !sunk) { sunk = true; wordSinksIn(tg, G); }
      } }));
  });
}

/** The word arriving: its ring of light sinks into them, then a warm glow that holds ~0.5 s and ebbs, motes drifting up. */
function wordSinksIn(tg, G) {
  fx({ at: pt(tg), follow: tg.w ? tg : null, cap: 400, duration: 1.5,
    init({ p }) {
      emit.gather(p, { count: 60, to: [0, 0, 0.5], radius: [0.3, 0.55], time: 0.22, colors: [0xffffff, 0xfff2c0, 0xffd36b], size: [0.05, 0.09] });
      emit.flash(p, { at: [0, 0, 0.5], color: 0xfff2c0, size: 1.4, life: 0.18 });
    },
    tick({ p, t, dt }) {
      const k = Math.min(1, t / 0.1) * (t < 0.55 ? 1 : Math.max(0, 1 - (t - 0.55) / 0.85) ** 1.5);   // holds, then ebbs
      const rr = 0.38 - 0.2 * Math.min(1, t / 0.6), rk = Math.max(0, 1 - t / 0.7);              // the wrap's ring, tightening and sinking in
      for (let j = 0; j < 20; j++) { const a = j / 20 * TAU - t * 3;
        p.hold([Math.cos(a) * rr, Math.sin(a) * rr, 0.55 - 0.2 * Math.min(1, t / 0.6)], dim(j % 2 ? G[1] : G[0], 0.9 * rk), { size: 0.08 }); }
      p.hold([0, 0, 0.4], dim(G[3], 0.3 * k), { size: 2.3 });
      p.hold([0, 0, 0.45], dim(G[0], 0.75 * k), { size: 1.3 });
      p.hold([0, 0, 0.5], dim(G[2], 0.9 * k), { size: 0.45 });
      for (let n = rate(30 * k, dt); n-- > 0;) { const a = rand(0, TAU), r = rand(0.05, 0.4);
        p.emit([Math.cos(a) * r, Math.sin(a) * r, 0.3], [0, 0, rand(0.3, 0.7)], pick(G), { size: rand(0.04, 0.08), life: rand(0.6, 1), twinkle: true }); }
    } });
}

/** A broad, soft wave of warm light rolling out across the ground (Mass Cure Wounds). uDur: seconds to reach the edge. */
const HEALING_SWELL = /* glsl */`uniform float uDur;
  void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q); float ang = atan(q.y, q.x);
    float u = clamp(uT / uDur, 0.0, 1.0);
    float fr = 0.85 * (1.0 - (1.0 - u) * (1.0 - u));                                     // swells out, slowing, to the edge (r = 0.85)
    float d = r - fr + (fbm(vec2(ang * 2.5, uT * 0.4)) - 0.5) * 0.05;
    float w = 0.07 + 0.09 * u;                                                            // broadening as it travels
    float band = d > 0.0 ? exp(-pow(d / (w * 0.4), 2.0)) : exp(-pow(d / w, 2.0));        // a firm leading edge, a long soft back
    float tail = smoothstep(0.02, -0.35, d) * 0.22;                                       // the light left behind it
    float tex = 0.6 + 0.4 * fbm(q * 5.0 + vec2(uT * 0.25, -uT * 0.18));
    float fil = pow(1.0 - abs(noise(q * 11.0 + vec2(fbm(q * 3.0) * 2.0, uT * 0.3)) * 2.0 - 1.0), 18.0);   // fine light filaments
    float ebb = 1.0 - smoothstep(0.5, 1.0, uT / uLife);
    float k = (band * (0.95 - 0.35 * u) * (0.8 + 0.5 * fil) + tail * tex + fil * 0.12 * step(d, 0.0) * (1.0 - u * 0.5)) * tex;
    k *= ebb * uFade * smoothstep(0.98, 0.86, r) * smoothstep(0.0, 0.12, uT);
    if (k < 0.002) discard;
    gl_FragColor = vec4(mix(uColor2, uColor, clamp(band * 0.8 + fil * 0.3, 0.0, 1.0)) * k, min(k, 1.0)); }`;

/**
 * Mass Cure Wounds: script writes itself under him and he glows; then a slow, heavy wave of warm light swells out
 * across the 30 ft sphere, and each target blooms with light from inside as the wave reaches them. Gold dust settles.
 */
export function massCureWounds({ caster, at = null, radius = 30, targets = [] }) {
  const G = pal(IOUN), R = sq(radius), centre = pt(at ?? caster), START = 0.5, DUR = 2.3;
  fx({ at: pt(caster), follow: caster.w ? caster : null, cap: 300, duration: 1.4,              // the prayer: a glowy golden Yashid
    init({ add }) { add(decal("script", { size: 3, color: 0xffe9a8, color2: 0xffb347, life: 3.2 })); },
    tick({ p, t, dt }) {
      const k = Math.min(1, t / 0.4) * Math.max(0, 1 - Math.max(0, t - 0.7) / 0.7);
      p.hold([0, 0, 0.4], dim(G[0], 0.4 * k), { size: 1.9 });
      p.hold([0, 0, 0.45], dim(G[1], 0.6 * k), { size: 0.55 });
      if (t < START) emit.gather(p, { perSec: 120, dt, to: [0, 0, 0.4], radius: [0.8, 1.3], time: 0.35, colors: IOUN, size: [0.04, 0.08] });
    } });
  later(START, () => fx({ at: centre, cap: 2200, duration: DUR + 2,
    init({ p, add }) {
      add(shaderMesh(HEALING_SWELL, { size: R * 2 / 0.85, ground: true, life: DUR + 1.6, color: 0xfff2c0, color2: 0xffb347, uniforms: { uDur: { value: DUR } } }));
      emit.flash(p, { at: [0, 0, 0.3], color: 0xfff2c0, size: 2.4, life: 0.3 });
    },
    tick({ p, t, dt }) {
      const u = Math.min(1, t / DUR), front = R * (1 - (1 - u) ** 2);
      if (u < 1) for (let n = rate(40 + 260 * front / R, dt); n-- > 0;) {                      // motes lifted off the ground by the passing light
        const a = rand(0, TAU), r = front + rand(-0.35, 0.05);
        p.emit([Math.cos(a) * r, Math.sin(a) * r, rand(0.05, 0.25)], [Math.cos(a) * 0.3, Math.sin(a) * 0.3, rand(0.3, 0.8)], pick(G), { size: rand(0.04, 0.09), life: rand(0.6, 1.2), drag: 1.2, twinkle: true });
      }
      if (t > 0.8) emit.disc(p, { perSec: 70 * Math.max(0, 1 - (t - 0.8) / (DUR + 1)), dt, radius: front * 0.95, z: [0.5, 1.1],   // gold dust settling behind it
        vel: [[-0.05, 0.05], [-0.05, 0.05], [-0.25, -0.1]], colors: [0xffd36b, 0xfff2c0], size: [0.03, 0.06], life: [1.2, 2], twinkle: true });
    } }));
  targets.forEach(tg => {                                                                      // each lit as the front reaches them
    const d = Math.min(R * 0.98, distSq(centre, pt(tg))), arrive = START + (1 - Math.sqrt(1 - d / R)) * DUR;
    later(arrive, () => cureBloom(tg, G));
  });
}

/** Light blooming inside someone the wave reaches: a swell of warm glow, a soft ripple at their feet, motes rising. */
function cureBloom(tg, G) {
  fx({ at: pt(tg), follow: tg.w ? tg : null, cap: 400, duration: 1.8,
    init({ p, add }) {
      add(ring({ radius: 0.9, width: 0.07, life: 0.8, color: 0xffd36b }));
      emit.sphere(p, { count: 50, at: [0, 0, 0.45], radius: 0.15, speed: [0.4, 1.1], colors: IOUN, size: [0.04, 0.08], life: [0.5, 0.9], drag: 1.5 });
    },
    tick({ p, t, dt }) {
      const k = Math.min(1, t / 0.35) ** 2 * Math.max(0, 1 - Math.max(0, t - 0.45) / 1.35);   // swells, holds, ebbs
      p.hold([0, 0, 0.4], dim(G[3], 0.25 * k), { size: 2.0 });
      p.hold([0, 0, 0.45], dim(G[0], 0.5 * k), { size: 1.1 });
      p.hold([0, 0, 0.5], dim(G[2], 0.55 * k), { size: 0.35 });
      for (let n = rate(45 * k, dt); n-- > 0;) { const a = rand(0, TAU), r = rand(0.05, 0.45);
        p.emit([Math.cos(a) * r, Math.sin(a) * r, 0.15], [Math.sin(t * 3 + n) * 0.15, Math.cos(t * 3 + n) * 0.15, rand(0.5, 1.1)], pick(G), { size: rand(0.04, 0.09), life: rand(0.8, 1.3), twinkle: true }); }
    } });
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
defineEffect("massHealingWord", massHealingWord, {
  title: "Mass Healing Word", group: "Yashid",
  demos: [{ label: "2 allies", args: lab => ({ caster: lab.token("caster"), targets: [lab.token("ally"), lab.token("ally2")] }) },
    { label: "3 + himself", args: lab => ({ caster: lab.token("caster"), targets: [lab.token("ally"), lab.token("ally2"), lab.token("foe"), lab.token("caster")] }) }]
});
defineEffect("massCureWounds", massCureWounds, {
  title: "Mass Cure Wounds", group: "Yashid",
  demos: [{ label: "around him", args: lab => ({ caster: lab.token("caster"), at: lab.at("caster"), targets: [lab.token("caster"), lab.token("ally"), lab.token("ally2")] }) },
    { label: "at a point", args: lab => ({ caster: lab.token("caster"), at: lab.at("ally", 1, 0), targets: [lab.token("ally"), lab.token("ally2"), lab.token("caster")] }) }]
});
defineEffect("spiritGuardians", spiritGuardians, { title: "Spirit Guardians", group: "Yashid", lasting: true, demos: [{ args: lab => ({ token: lab.token("caster") }) }] });
