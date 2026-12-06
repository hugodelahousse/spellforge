/**
 * Fire Bolt (Fenwick, cantrip): never described at the table, so plain fire, but its own thing, not a small Fireball.
 * A heavy hurled mote: a dense white-hot ember wrapped in licking flame, thrown on a low arc, shedding sparks and
 * leaving a trail of dark smoke behind it. On a hit it splashes like burning oil and the flame CLINGS to the target:
 * it burns on them for about a second (a quick cantrip), a thin wisp of smoke and embers rising, the ground scorched under them.
 * A miss hits the floor past them, skids and gutters out.
 * data: { from, to, hit, target }  (target: the token-like hit, so the burn follows it)
 *
 * Also exports the fire kit the other fire effects (scorching ray, wall of fire) share: FIRE_RAMP (GLSL heat → colour),
 * smokePuff() (dark, normally-blended smoke) and flames() (a top-down patch of burning flame).
 */
import { shake } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { decal, ring, shaderQuad } from "../engine/meshes.js";
import { TAU, rand, pal, pick, rate, angleDeg, distSq } from "../engine/math.js";
import { defineEffect } from "./registry.js";

export const FLAME = [0xfff2c0, 0xffc060, 0xff7a2a, 0xd9401a];
export const EMBER = [0xffd38a, 0xff8a3a, 0xff5a1a];
const rgbPick = hexes => pal([pick(hexes)])[0];

/** GLSL: heat 0..1 → fire colour, deep red through orange and yellow to white-hot. */
export const FIRE_RAMP = `vec3 fireRamp(float h) { h = clamp(h, 0.0, 1.0);
  vec3 c0 = vec3(0.30, 0.04, 0.01), c1 = vec3(0.80, 0.20, 0.04), c2 = vec3(1.0, 0.50, 0.12), c3 = vec3(1.0, 0.82, 0.48), c4 = vec3(1.0, 0.97, 0.88);
  return h < 0.25 ? mix(c0, c1, h / 0.25) : h < 0.5 ? mix(c1, c2, (h - 0.25) / 0.25) : h < 0.75 ? mix(c2, c3, (h - 0.5) / 0.25) : mix(c3, c4, (h - 0.75) / 0.25); }
`;

const SMOKE = `uniform float uK;
  void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q); float p = life();
    float n = fbm(q * 2.2 + vec2(uSeed, uT * 0.5));
    float a = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.8) * smoothstep(0.0, 0.12, p) * (1.0 - p) * uK * uFade;
    a *= smoothstep(1.0, 0.85, r);
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColor * (0.7 + 0.5 * n) * a, a); }`;

/**
 * A puff of dark smoke at `pos` (move space), normally blended above the tokens: it swells from `size` to `size * grow`,
 * drifts with `vel` (squares/s) and thins out over `life`. Add with ctx.add().
 */
export function smokePuff(pos, { size = 0.5, grow = 2.2, life = 1.4, vel = [0, 0, 0.4], color = 0x1e1a18, opacity = 0.5 } = {}) {
  const m = shaderQuad(SMOKE, { additive: false, air: true, life, color, uniforms: { uK: { value: opacity } } });
  const base = m.userData.tick, rot = rand(0, TAU);
  m.position.set(...pos); m.rotation.z = rot;
  m.userData.tick = (t, fade) => {
    const s = size * (1 + (grow - 1) * (1 - Math.exp(-2.2 * t / life)));
    m.scale.set(s, s, 1);
    m.position.set(pos[0] + vel[0] * t, pos[1] + vel[1] * t, pos[2] + vel[2] * t);
    m.rotation.z = rot + t * 0.3;
    return base(t, fade);
  };
  return m;
}

/**
 * A patch of flame seen from above, `size` squares across: tongues licking outward from a white-hot heart, flickering.
 * Drive its strength with mesh.material.uniforms.uK (0..1+).
 */
export function flames({ size = 1.2, z = 0.45, life = 1e9 } = {}) {
  const m = shaderQuad(FIRE_RAMP + `uniform float uK;
    void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q);
      vec2 dir = q / max(r, 0.001);
      float n = fbm(q * 3.2 - dir * uT * 2.4 + uSeed), n2 = fbm(q * 7.0 - dir * uT * 4.0 + uSeed * 2.0);
      float heat = (1.0 - r / 0.7) * uK * 0.8 + (n - 0.5) * 0.9 + (n2 - 0.5) * 0.35;
      float a = smoothstep(0.02, 0.3, heat) * smoothstep(1.0, 0.8, r) * uFade;
      float flick = 0.85 + 0.15 * noise(vec2(uT * 9.0, uSeed));
      if (a < 0.003) discard;
      gl_FragColor = vec4(fireRamp(heat * 0.95) * a * flick * 1.3, a); }`, { life, uniforms: { uK: { value: 1 } } });
  m.scale.set(size, size, 1); m.position.z = z;
  return m;
}

/** The flame clinging to whatever was hit: burning on it, smoke and embers rising off it. */
function cling({ at, target, aim }) {
  const F = pal(FLAME);
  return fx({
    at, aim, follow: target?.w ? target : null, cap: 700, duration: 1.2,
    init(ctx) {
      const { p, add } = ctx;
      shake(3, 160);
      emit.flash(p, { at: [0, 0, 0.45], color: 0xfff2c0, size: 1.6, life: 0.12 });
      emit.flash(p, { at: [0, 0, 0.4], color: 0xff6a2a, size: 2.4, life: 0.3 });
      add(ring({ radius: 0.9, width: 0.05, life: 0.3, color: 0xffb060 }));
      add(decal("scorch", { size: 1.1, color: 0x160e08, life: 1.8 }), 0.05);
      ctx.burn = add(flames({ size: 1.2, z: 0.45, life: 1.25 }));
      // the splash: burning droplets thrown on through the target, falling
      emit.cone(p, { count: 80, at: [0, 0, 0.45], dir: 0, spread: 55, speed: [1.5, 4.5], up: [0.5, 2.2], colors: FLAME, size: [0.05, 0.12], life: [0.35, 0.8], drag: 1.5, gravity: 5 });
      for (let k = 0; k < 3; k++) add(smokePuff([rand(-0.2, 0.3), rand(-0.2, 0.2), 0.6], { size: 0.45, grow: 2.2, life: 0.8, vel: [rand(0.1, 0.4), rand(-0.2, 0.2), 0.3], opacity: 0.4 }), 0.05 + k * 0.05);
    },
    tick({ p, t, dt, add, burn }) {
      const k = Math.max(0, 1 - Math.max(0, t - 0.6) / 0.6);                                  // burns on, then gutters
      burn.material.uniforms.uK.value = (t < 0.2 ? 1.5 - t * 3.5 : 0.8) * k;                     // a flare on the splash, then a steady burn
      const flick = 0.85 + 0.15 * Math.sin(t * 23) * Math.sin(t * 7.3);
      p.hold([0, 0, 0.3], F[2].map(v => v * 0.28 * k * flick), { size: 2.4 });                // firelight around them
      for (let n = rate(40 * k, dt); n-- > 0;) {                                                // loose tongues
        const a = rand(0, TAU), r = rand(0.1, 0.35);
        p.emit([Math.cos(a) * r, Math.sin(a) * r, 0.5], [Math.cos(a) * 0.4, Math.sin(a) * 0.4, rand(0.8, 1.4)], pick(F), { size: rand(0.1, 0.18), life: rand(0.15, 0.3), drag: 1 });
      }
      for (let n = rate(18 * k, dt); n-- > 0;)                                                  // embers carried up
        p.emit([rand(-0.25, 0.25), rand(-0.25, 0.25), 0.6], [rand(-0.3, 0.3), rand(-0.3, 0.3), rand(0.8, 1.6)], rgbPick(EMBER), { size: rand(0.03, 0.06), life: rand(0.6, 1.2), twinkle: true });
      if (k > 0.3 && Math.random() < dt * 5)                                                    // a thin column of smoke
        add(smokePuff([rand(-0.1, 0.1), rand(-0.1, 0.1), 0.8], { size: 0.3, grow: 2.6, life: 0.9, vel: [rand(0.05, 0.25), rand(-0.1, 0.1), 0.7], opacity: 0.35 * k }));
    }
  });
}

/** A miss: it hits the floor past them, skids a little and gutters out. */
function gutter({ at, aim }) {
  return fx({ at, aim, cap: 300, duration: 0.6,
    init(ctx) {
      const { p, add } = ctx;
      emit.flash(p, { at: [0, 0, 0.15], color: 0xff8a3a, size: 1.0, life: 0.15 });
      emit.cone(p, { count: 40, at: [0, 0, 0.1], dir: 0, spread: 30, speed: [1, 3], up: [0.2, 1.2], colors: FLAME, size: [0.04, 0.09], life: [0.3, 0.6], drag: 2, gravity: 4 });
      add(decal("scorch", { size: 0.8, color: 0x160e08, life: 1.4 }));
      ctx.burn = add(flames({ size: 0.6, z: 0.1, life: 0.65 }));
      add(smokePuff([0.2, 0, 0.3], { size: 0.4, grow: 2.2, life: 0.8, vel: [0.3, 0, 0.3], opacity: 0.35 }));
    },
    tick({ t, burn }) { burn.material.uniforms.uK.value = Math.max(0, 1 - t / 0.6); } });
}

export function fireBolt({ from, to, hit = true, target = null }) {
  const d = distSq(from, to), aim = angleDeg(from, to), T = Math.max(0.18, d / 13), F = pal(FLAME);
  const at = t => { const u = Math.min(1, Math.max(0, t) / T); return [0.3 + (d - 0.3) * u, 0, 0.42 + Math.sin(Math.PI * u) * 0.45 - (hit ? 0 : u * 0.35)]; };
  let arrived = false, lastPuff = 0;
  fx({
    at: from, aim, cap: 900, duration: T + 0.05,
    init({ p }) {                                                                              // the flick of the wrist
      emit.flash(p, { at: [0.3, 0, 0.45], color: 0xff8a3a, size: 0.9, life: 0.12 });
      emit.cone(p, { count: 14, at: [0.3, 0, 0.45], dir: 0, spread: 25, speed: [1, 2.5], colors: FLAME, size: [0.04, 0.08], life: [0.15, 0.3], drag: 3 });
    },
    tick({ p, t, dt, add }) {
      const head = at(t);
      p.hold(head, F[3].map(v => v * 0.35), { size: 1.6 });                                       // its light
      p.hold(head, F[1].map(v => v * 0.8), { size: 0.5 });
      p.hold(head, [1, 1, 0.92], { size: 0.22 });                                                 // the dense white-hot ember
      for (let n = rate(900, dt); n-- > 0;) {                                                      // flame licking back off it, spread over the frame
        const s = at(t - rand(0, dt)), a = rand(0, TAU), r = rand(0.02, 0.12);
        p.emit([s[0], s[1] + Math.cos(a) * r, s[2] + Math.sin(a) * r], [rand(-2.5, -0.8), Math.cos(a) * 0.7, Math.sin(a) * 0.7], pick(F), { size: rand(0.1, 0.2), life: rand(0.06, 0.16), drag: 2 });
      }
      for (let n = rate(50, dt); n-- > 0;) {                                                       // sparks shed, falling away
        const s = at(t - rand(0, dt));
        p.emit(s, [rand(-1.5, 0), rand(-0.8, 0.8), rand(-0.2, 0.8)], rgbPick(EMBER), { size: rand(0.025, 0.05), life: rand(0.3, 0.6), gravity: 3, drag: 1, twinkle: true });
      }
      for (; lastPuff < t; lastPuff += 0.02) {                                                     // the smoke trail, evenly spaced
        const s = at(lastPuff - 0.04);
        add(smokePuff([s[0], s[1] + rand(-0.04, 0.04), s[2]], { size: 0.22, grow: 2.8, life: 0.7, vel: [-0.1, rand(-0.12, 0.12), 0.3], opacity: 0.2 }));
      }
      if (t >= T && !arrived) { arrived = true; (hit ? cling : gutter)({ at: to, target, aim }); }
    }
  });
  return T;
}

defineEffect("fireBolt", fireBolt, {
  title: "Fire Bolt", group: "Fenwick",
  demos: [
    { label: "hit", args: lab => ({ from: lab.at("caster"), to: lab.at("target"), target: lab.token("target") }) },
    { label: "miss", args: lab => ({ from: lab.at("caster"), to: lab.at("target", 0.9, 0.6), hit: false }) }
  ]
});
