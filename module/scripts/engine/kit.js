/**
 * The authoring kit: helpers for the shapes most effects are made of, on top of fx() (fx.js).
 *
 *   emit.*        spray particles in common shapes: burst, cone, sphere, disc, ring, gather, fall, flash
 *   projectile()  something flying from a to b (a head and a trail), with onArrive for the hit
 *   area()        an aura around a token (follows it) or a zone at a point: optional ground decal, motes on its edge
 *   orbit()       where the i-th of n things circling a centre is at time t
 *   choreo()      a weapon pose from keyframes (for defineWeapon in effects/weapons.js)
 *
 * Numbers given as [min, max] are drawn at random per particle. Colours are hex numbers (0xffd36b); a list is picked
 * from at random. Positions are move space: 1 = one grid square, origin at the effect, +x toward its aim, +z up.
 */
import { fx } from "./fx.js";
import { decal as decalMesh } from "./meshes.js";
import { TAU, rand, rgb, rate, sq, pt, distSq, angleDeg, pal, pick, seg, smooth } from "./math.js";

/** A number, or a random one in [min, max]. */
export const val = v => Array.isArray(v) ? rand(v[0], v[1]) : v;
/** A colour as [r, g, b]: a hex, an [r,g,b] triple, or a random pick from a list of hexes. */
const col = c => typeof c === "number" ? rgb(c) : (Array.isArray(c) && typeof c[0] === "number" && c.length === 3 && c.every(x => x <= 1)) ? c : rgb(pick(c));
const opts = o => ({ size: val(o.size ?? 0.1), life: val(o.life ?? 0.5), drag: o.drag ?? 0, gravity: o.gravity ?? 0, twinkle: !!o.twinkle, star: typeof o.star === "number" ? Math.random() < o.star : !!o.star });

/**
 * Particle emitters. Each takes the effect's pool `p` (ctx.p) and options; `count` = how many now, or `perSec` with
 * `dt` for a steady stream (rate-correct at any frame rate). Common options: colors, size, life, drag, gravity,
 * twinkle, star (true, or a 0–1 chance per particle).
 */
export const emit = {
  /** How many to emit this call. */
  n: o => o.perSec != null ? rate(o.perSec * (o.k ?? 1), o.dt) : (o.count ?? 1),

  /** A flat radial burst in the ground plane at `at`: speed outward, `up` upward speed. */
  burst(p, o) {
    const [x, y, z] = o.at ?? [0, 0, 0.4];
    for (let i = emit.n(o); i-- > 0;) { const a = rand(0, TAU), sp = val(o.speed ?? [2, 5]), r = val(o.from ?? 0);
      p.emit([x + Math.cos(a) * r, y + Math.sin(a) * r, z], [Math.cos(a) * sp, Math.sin(a) * sp, val(o.up ?? 0)], col(o.colors ?? 0xffffff), opts(o)); }
  },
  /** A spray along `dir` (degrees in move space, 0 = +x: through the target) within ±`spread` degrees. */
  cone(p, o) {
    const [x, y, z] = o.at ?? [0, 0, 0.4], d = (o.dir ?? 0) * Math.PI / 180, s = (o.spread ?? 30) * Math.PI / 180;
    for (let i = emit.n(o); i-- > 0;) { const a = d + rand(-s, s), sp = val(o.speed ?? [3, 8]);
      p.emit([x, y, z], [Math.cos(a) * sp, Math.sin(a) * sp, val(o.up ?? [-0.3, 0.6])], col(o.colors ?? 0xffffff), opts(o)); }
  },
  /** In every direction (a shell), from `radius` out at `speed` (negative speed implodes). */
  sphere(p, o) {
    const [x, y, z] = o.at ?? [0, 0, 0.5];
    for (let i = emit.n(o); i-- > 0;) { const u = rand(-1, 1), t = rand(0, TAU), q = Math.sqrt(1 - u * u), v = [q * Math.cos(t), q * Math.sin(t), u];
      const r = val(o.radius ?? 0), sp = val(o.speed ?? 3);
      p.emit([x + v[0] * r, y + v[1] * r, z + v[2] * r * (o.flatten ?? 1)], [v[0] * sp, v[1] * sp, v[2] * sp * (o.flatten ?? 1)], col(o.colors ?? 0xffffff), opts(o)); }
  },
  /** Random points inside a disc of `radius` at height `z`, each with velocity `vel` ([x, y, z], parts may be ranges). */
  disc(p, o) {
    for (let i = emit.n(o); i-- > 0;) { const a = rand(0, TAU), r = val(o.radius ?? 1) * Math.sqrt(Math.random()), v = o.vel ?? [0, 0, 0.5];
      p.emit([Math.cos(a) * r, Math.sin(a) * r, val(o.z ?? 0.1)], [val(v[0]), val(v[1]), val(v[2])], col(o.colors ?? 0xffffff), opts(o)); }
  },
  /** On the edge of a circle of `radius`: `out` = outward speed, `swirl` = tangential speed, `up` = upward speed. */
  ring(p, o) {
    for (let i = emit.n(o); i-- > 0;) { const a = rand(0, TAU), r = val(o.radius ?? 1), out = val(o.out ?? 0), sw = val(o.swirl ?? 0);
      p.emit([Math.cos(a) * r, Math.sin(a) * r, val(o.z ?? 0.05)],
        [Math.cos(a) * out - Math.sin(a) * sw, Math.sin(a) * out + Math.cos(a) * sw, val(o.up ?? [0.1, 0.3])], col(o.colors ?? 0xffffff), opts(o)); }
  },
  /** Converging on `to` from a shell of `radius`, arriving after `time` seconds (a charge-up, energy gathering). */
  gather(p, o) {
    const [x, y, z] = o.to ?? [0, 0, 0.5], T = o.time ?? 0.4;
    for (let i = emit.n(o); i-- > 0;) { const u = rand(-1, 1), t = rand(0, TAU), q = Math.sqrt(1 - u * u), v = [q * Math.cos(t), q * Math.sin(t), u * (o.flatten ?? 0.6)];
      const r = val(o.radius ?? [0.9, 1.4]);
      p.emit([x + v[0] * r, y + v[1] * r, z + v[2] * r], [-v[0] * r / T, -v[1] * r / T, -v[2] * r / T], col(o.colors ?? 0xffffff), { ...opts(o), life: o.life ? val(o.life) : T }); }
  },
  /** Falling from `height` onto a disc of `radius` at `speed` (rain, light called down from the sky). */
  fall(p, o) {
    for (let i = emit.n(o); i-- > 0;) { const a = rand(0, TAU), r = val(o.radius ?? 0.4) * Math.sqrt(Math.random()), h = val(o.height ?? 3), sp = val(o.speed ?? 12);
      p.emit([Math.cos(a) * r, Math.sin(a) * r, h], [0, 0, -sp], col(o.colors ?? 0xffffff), { ...opts(o), life: o.life ? val(o.life) : h / sp }); }
  },
  /** One big soft flash (a white-out, a muzzle flare): size in squares, short life. */
  flash(p, { at = [0, 0, 0.5], color = 0xffffff, size = 2, life = 0.15, star = false } = {}) {
    p.emit(at, [0, 0, 0], col(color), { size, life, star });
  }
};

/**
 * Something flying from `from` to `to` (canvas points): a bright head with a twinkling trail, arcing `arc` squares up
 * mid-flight. `speed` in squares/s. onArrive() fires on arrival (play the hit there). Returns the flight time in s.
 */
export function projectile({ from, to, colors, speed = 14, size = 0.22, arc = 0.4, trail = 10, onArrive }) {
  const d = distSq(from, to), T = Math.max(0.15, d / speed), P = pal(colors);
  let arrived = false;
  fx({
    at: from, aim: angleDeg(from, to), cap: 900, duration: T + 0.1,   // a little past T, so the arrival frame runs
    tick({ p, t }) {
      const u = Math.min(1, t / T), x = d * u, z = 0.35 + Math.sin(Math.PI * u) * arc;
      p.emit([x, 0, z], [0, 0, 0], [1, 1, 1], { size: size * 1.4, life: 0.06 });
      for (let k = 0; k < trail; k++) p.emit([x - rand(0, 0.25), rand(-0.04, 0.04), z + rand(-0.04, 0.04)], [rand(-0.3, 0.3), rand(-0.3, 0.3), rand(-0.3, 0.3)],
        pick(P), { size: rand(size * 0.5, size), life: rand(0.15, 0.35), drag: 2, twinkle: true });
      if (u >= 1 && !arrived) { arrived = true; onArrive?.(); }
    }
  });
  return T;
}

/**
 * An aura around `token` (follows it, hides with it) or a zone at `at` (a canvas point). `radius` in feet.
 *   lasting: true      runs until handle.end() (concentration); else `duration` seconds
 *   decal              a ground marking under it: { kind, color, color2 } (meshes.js decal kinds), sized to the radius
 *   edge               motes rising on its edge, per second (scaled by the fade), in `colors`
 *   init(ctx), tick(ctx) as in fx(); ctx.R is the radius in squares
 * Returns the fx handle ({ end }).
 */
export function area({ token = null, at = null, radius = 10, colors = [0xffffff], lasting = true, duration = Infinity, decal = null, edge = 0, cap = 1200, init, tick }) {
  const R = sq(radius), P = pal(colors);
  return fx({
    at: token ? pt(token) : at, follow: token?.w ? token : null, cap, lasting, duration,
    init(ctx) {
      ctx.R = R;
      if (decal) ctx.add(decalMesh(decal.kind, { size: R * 2 * (decal.scale ?? 1.05), color: decal.color ?? 0xffffff, color2: decal.color2 ?? null, life: lasting ? 1e9 : (decal.life ?? duration + 1) }));
      init?.(ctx);
    },
    tick(ctx) {
      const { p, dt, fade } = ctx;
      for (let k = rate(edge * fade, dt); k-- > 0;) { const a = rand(0, TAU);
        p.emit([Math.cos(a) * R, Math.sin(a) * R, 0.05], [0, 0, rand(0.1, 0.3)], pick(P), { size: rand(0.08, 0.14), life: rand(0.5, 1), twinkle: true }); }
      tick?.(ctx);
    }
  });
}

/** Where the i-th of n things circling at `radius` (squares) is at time t (s): [x, y, z] and its heading (radians). */
export function orbit(i, n, t, { radius = 1, speed = 0.9, z = 0.6, bob = 0.12, bobSpeed = 2 } = {}) {
  const phase = i / n * TAU, a = phase + t * speed;
  return { pos: [Math.cos(a) * radius, Math.sin(a) * radius, z + bob * Math.sin(t * bobSpeed + phase)], heading: a + Math.PI / 2, phase };
}

/**
 * A weapon pose from keyframes, for defineWeapon (effects/weapons.js). Each channel is a list of [frame, value, ease]
 * (30 fps; ease from math.js: smooth, easeIn, easeOut; the first key's ease is unused). loc is [x, y, z] in move space
 * (the wielder at the origin, the target at (1, 0, 0)); roll / pitch / yaw in degrees (pitch 0 = flat toward the
 * target, -90 = straight up; yaw = aim). A channel may be a function (t, reach) → value for moves built on the reach.
 */
export function choreo({ loc = [[0, [0, 0, 0.4], smooth]], roll = [[0, 0, smooth]], pitch = [[0, 0, smooth]], yaw = [[0, 0, smooth]] }) {
  const ch = (keys, t, r) => typeof keys === "function" ? keys(t, r) : seg(t, keys);
  return (t, reach) => [ch(loc, t, reach), [ch(roll, t, reach), ch(pitch, t, reach), ch(yaw, t, reach)]];
}
