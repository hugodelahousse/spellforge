/**
 * Small maths shared by the engine and the effects: easing, keyframes, randomness, colours, units.
 *
 * Units: effects work in "move space" (1 = one grid square, +z up toward the camera). Feet become squares with sq().
 */
import * as THREE from "../vendor/three-lite.js";

export const TAU = Math.PI * 2;
export const D2R = Math.PI / 180;

/** Feet → grid squares (5 ft squares). */
export const sq = ft => ft / 5;

export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = t => t * t * (3 - 2 * t);
export const easeIn = t => t ** 3;
export const easeOut = t => 1 - (1 - t) ** 3;

/** Piecewise-eased keyframes: keys = [[frame, value, ease], ...]; each ease applies to the segment ending at its key. */
export function seg(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [f0, v0] = keys[i - 1], [f1, v1, e] = keys[i];
    if (t <= f1) {
      const u = e((t - f0) / (f1 - f0));
      return Array.isArray(v0) ? v0.map((a, k) => lerp(a, v1[k], u)) : lerp(v0, v1, u);
    }
  }
  return keys[keys.length - 1][1];
}

export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
/** A random unit vector [x, y, z]. */
export function randomUnit() {
  const u = rand(-1, 1), t = rand(0, TAU), r = Math.sqrt(1 - u * u);
  return [r * Math.cos(t), r * Math.sin(t), u];
}
/** Emit n particles per second: fractional rates carry over randomly. */
export const rate = (perSec, dt) => Math.floor(perSec * dt + Math.random());

/** 0xrrggbb → [r, g, b] (0–1). */
export const rgb = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
/** A palette of hex colours → [r, g, b] triples. */
export const pal = hexes => hexes.map(rgb);

/** Canvas points: the angle from a to b in degrees, and their distance in grid squares. */
export const angleDeg = (a, b) => Math.atan2(b.y - a.y, b.x - a.x) / D2R;
export const distSq = (a, b) => Math.hypot(b.x - a.x, b.y - a.y) / canvas.grid.size;

/** The rendered (animated) centre of a token-like { x, y, w, h }. */
export const centerOf = t => ({ x: t.x + t.w / 2, y: t.y + t.h / 2 });
/** A token's centre, or a point as is. */
export const pt = o => ("w" in o ? centerOf(o) : o);
