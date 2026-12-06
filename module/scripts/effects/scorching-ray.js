/**
 * Scorching Ray (Fenwick): rays, not orbs. Heat gathers in his hand, then three thin searing lances (one more per
 * slot level above 2nd) fire in quick succession, each there at once from hand to target: a white-hot line that cools
 * along its length, white to orange to a dull red thread, shimmering as it goes, smoke curling off where it was. Where
 * a ray grazes in near the target it sears a line into the ground; at the hit, a hiss of sparks and the target smoulders.
 * A miss streaks past and scores the floor beyond.
 * data: { from, rays: [{ to, hit }] }  (or { from, to, hit } for a single ray)
 */
import { shake, later } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { shaderQuad } from "../engine/meshes.js";
import { rand, pal, pick, rate, angleDeg, distSq } from "../engine/math.js";
import { FIRE_RAMP, FLAME, EMBER, smokePuff } from "./fire-bolt.js";
import { defineEffect } from "./registry.js";

const CHARGE = 0.22, GAP = 0.12, HAND = 0.32, Z = 0.45;

/** The lance itself: a flat quad along +x, `len` long; u = 0 at the hand, 1 at the end. */
function lance(len) {
  const W = 0.6;
  const m = shaderQuad(FIRE_RAMP + `uniform float uLen;
    void main() { float u = vUv.x, v = (vUv.y - 0.5) * 2.0;
      float reach = smoothstep(u - 0.08, u, uT / 0.045);                      // it's there almost at once, hand to target
      float heat = 1.0 - clamp((uT - 0.05 - (1.0 - u) * 0.1) / 0.34, 0.0, 1.0);   // cools from the hand end first
      float shimmer = (noise(vec2(u * uLen * 9.0, uT * 26.0)) - 0.5) * 0.18 * (1.0 - heat);
      float wc = mix(0.035, 0.11, heat);                                         // thins as it cools
      float vv = v + shimmer;
      float core = exp(-pow(vv / wc, 2.0)), glow = exp(-pow(vv / (wc * 5.0), 2.0)) * 0.35 * heat;
      float ends = smoothstep(0.0, 0.03, u) * smoothstep(1.0, 0.985, u);
      float alive = smoothstep(0.0, 0.2, heat + 0.04 - clamp((uT - 0.5) * 0.4, 0.0, 0.04));
      float k = (core + glow) * ends * reach * alive * uFade;
      if (k < 0.003) discard;
      vec3 col = mix(fireRamp(heat * 0.72), vec3(1.0, 0.97, 0.9), core * heat * heat);
      gl_FragColor = vec4(col * k * 1.4, min(k, 1.0)); }`,
  { life: 0.75, uniforms: { uLen: { value: len } } });
  m.scale.set(len, W, 1);
  return m;
}

/** A line seared into the floor where the ray grazed in: char with a glowing seam cooling out. */
function searMark(len, life = 4) {
  const m = shaderQuad(FIRE_RAMP + `
    void main() { float u = vUv.x, v = (vUv.y - 0.5) * 2.0;
      float w = 0.22 * (0.4 + 0.6 * u) * (0.8 + 0.4 * noise(vec2(u * 20.0, uSeed)));
      float ragged = v + (fbm(vec2(u * 14.0, uSeed)) - 0.5) * 0.3;
      float line = smoothstep(w, w * 0.3, abs(ragged)) * smoothstep(0.0, 0.35, u) * smoothstep(1.0, 0.9, u);
      float p = life(), fade = (1.0 - smoothstep(0.6, 1.0, p)) * uFade;
      float hot = exp(-uT * 1.6) * smoothstep(w * 0.6, 0.0, abs(ragged)) * line;
      float a = line * 0.85 * fade;
      vec3 col = mix(uColor, fireRamp(0.55), hot);
      if (a < 0.003) discard;
      gl_FragColor = vec4(col * a + fireRamp(0.5) * hot * fade * 0.8, a); }`,
  { additive: false, ground: true, life, color: 0x120a06 });
  m.scale.set(len, 0.4, 1);
  return m;
}

export function scorchingRay({ from, rays, to, hit = true }) {
  rays ??= [{ to, hit }];
  const F = pal(FLAME), aim0 = angleDeg(from, rays[0].to);

  // heat gathering in his hand: a hot point, the air around it wavering with sparks drawn in
  fx({ at: from, aim: aim0, cap: 400, duration: CHARGE + GAP * rays.length + 0.05,
    init({ p }) { emit.gather(p, { count: 40, to: [HAND, 0, Z], radius: [0.5, 0.9], time: CHARGE, colors: EMBER, size: [0.04, 0.08] }); },
    tick({ p, t }) {
      const k = Math.min(1, t / CHARGE), pulse = 0.9 + 0.1 * Math.sin(t * 40);
      p.hold([HAND, 0, Z], F[3].map(v => v * 0.4 * k), { size: 1.4 * pulse });
      p.hold([HAND, 0, Z], F[1].map(v => v * 0.8 * k), { size: 0.45 * pulse });
      p.hold([HAND, 0, Z], [1, 0.97, 0.9].map(v => v * k), { size: 0.2 });
    } });

  // fan the volley: rays leave the hand a little apart and spread wider at the far end, so each lance stays its own
  // line, even 4-5 of them at one target
  const N = rays.length, groups = new Map();
  const slot = rays.map(r => { const key = `${Math.round(r.to.x)},${Math.round(r.to.y)}`; const g = groups.get(key) ?? []; g.push(r); groups.set(key, g); return [key, g.length - 1]; });
  const fan = i => {
    const [key, j] = slot[i], n = groups.get(key).length, step = n > 1 ? Math.min(0.34, 0.85 / (n - 1)) : 0;
    return { s: (i - (N - 1) / 2) * 0.07, e: (j - (n - 1) / 2) * step };
  };

  rays.forEach((ray, i) => later(CHARGE + GAP * i, () => fire(ray, i)));

  function fire({ to, hit }, i) {
    const aim = angleDeg(from, to), d = Math.max(HAND + 0.5, distSq(from, to)), { s, e } = fan(i);
    const len = Math.hypot(d - HAND, e - s), tilt = Math.atan2(e - s, d - HAND);
    const along = u => [HAND + (d - HAND) * u, s + (e - s) * u];               // a point on the lance, u = 0 at the hand
    shake(hit ? 3 : 1.5, 110);
    fx({ at: from, aim, cap: 500, duration: 0.7,
      init({ p, add }) {
        const beam = add(lance(len));
        beam.position.set(...along(0.5), Z); beam.rotation.z = tilt;
        emit.flash(p, { at: [HAND, s, Z], color: 0xfff2c0, size: 0.8, life: 0.08 });
        const sear = Math.min(1.8, len * 0.45);                               // seared in on the last stretch
        const mark = add(searMark(sear), 0.03);
        mark.position.set(...along(1 - (sear / 2 + (hit ? 0.35 : 0)) / len), 0.01); mark.rotation.z = tilt;
        for (let k = 0; k < 5; k++) {                                          // smoke curling off where it was
          const u = rand(0.25, 0.95);
          add(smokePuff([...along(u), Z], { size: 0.18, grow: 3, life: 1.3, vel: [rand(-0.1, 0.1), rand(-0.15, 0.15), 0.35], opacity: 0.18 }), 0.25 + k * 0.04);
        }
      },
      tick({ p, t, dt }) {
        if (t < 0.35) for (let n = rate(160 * (1 - t / 0.35), dt); n-- > 0;) {     // heat shimmer: specks wavering off the line
          const [x, y] = along(rand(0.05, 1));
          p.emit([x, y + rand(-0.05, 0.05), Z], [rand(-0.1, 0.1), rand(-0.25, 0.25), rand(0.1, 0.5)], pick(F.slice(1)), { size: rand(0.03, 0.06), life: rand(0.2, 0.45), twinkle: true });
        }
      } });
    later(0.04, () => hit ? sizzle(to, aim, e) : skid(to, aim, e));
  }

  // a hit: a hiss of sparks off them, the spot smouldering a moment (y: where on them this ray struck, across the aim)
  function sizzle(to, aim, y) {
    fx({ at: to, aim, cap: 400, duration: 1.2,
      init({ p, add }) {
        emit.flash(p, { at: [0, y, Z], color: 0xfff2c0, size: 1.1, life: 0.1 });
        emit.flash(p, { at: [0, y, Z], color: 0xff6a2a, size: 1.5, life: 0.25 });
        emit.cone(p, { count: 50, at: [-0.1, y, Z], dir: 180, spread: 70, speed: [2, 5], up: [0, 1.5], colors: EMBER, size: [0.03, 0.06], life: [0.2, 0.5], drag: 2, gravity: 4 });
        emit.cone(p, { count: 25, at: [0.1, y, Z], dir: 0, spread: 20, speed: [2, 6], colors: FLAME, size: [0.03, 0.07], life: [0.15, 0.3], drag: 3 });
        add(smokePuff([0, y, Z + 0.1], { size: 0.32, grow: 2.6, life: 1.4, vel: [rand(-0.1, 0.2), rand(-0.1, 0.1), 0.4], opacity: 0.28 }), 0.08);
      },
      tick({ p, t, dt }) {
        const k = 1 - t / 1.2;
        p.hold([0, y, Z], F[2].map(v => v * 0.22 * k), { size: 1.0 });
        for (let n = rate(20 * k, dt); n-- > 0;) p.emit([rand(-0.2, 0.2), y + rand(-0.15, 0.15), Z], [0, 0, rand(0.4, 0.9)], pal(EMBER)[n % 3], { size: rand(0.03, 0.06), life: rand(0.4, 0.8), twinkle: true });
      } });
  }

  // a miss: the ray streaks on and scores the floor
  function skid(to, aim, y) {
    fx({ at: to, aim, cap: 150, duration: 0.05, init({ p }) {
      emit.cone(p, { count: 30, at: [0, y, 0.1], dir: 0, spread: 35, speed: [1.5, 4], up: [0.2, 1], colors: EMBER, size: [0.03, 0.06], life: [0.2, 0.45], drag: 2, gravity: 4 });
    } });
  }
}

/** How many rays Scorching Ray fires at a slot level: 3 at 2nd, one more per level above. */
export const rayCount = slot => 3 + Math.max(0, (slot || 2) - 2);

defineEffect("scorchingRay", scorchingRay, {
  title: "Scorching Ray", group: "Fenwick",
  demos: [
    { label: "3 rays", args: lab => ({ from: lab.at("caster"), rays: [0, 1, 2].map(() => ({ to: lab.at("target"), hit: true })) }) },
    { label: "4 rays (upcast)", args: lab => ({ from: lab.at("caster"), rays: [{ to: lab.at("target"), hit: true }, { to: lab.at("target2"), hit: true }, { to: lab.at("target"), hit: true }, { to: lab.at("target2"), hit: true }] }) },
    { label: "5 rays (upcast)", args: lab => ({ from: lab.at("caster"), rays: [0, 1, 2, 3, 4].map(() => ({ to: lab.at("target"), hit: true })) }) },
    { label: "split + miss", args: lab => ({ from: lab.at("caster"), rays: [{ to: lab.at("target"), hit: true }, { to: lab.at("target2"), hit: true }, { to: lab.at("target", 1.4, -0.9), hit: false }] }) }
  ]
});
