/**
 * Spectral weapons: a 3D model (assets/models/<model>.glb) swung through a choreographed move, with afterimages,
 * particles shed by its striking end, and an impact on the frame the blow lands.
 *
 * Add a weapon with defineWeapon(id, { model, color, detail, reach, tip, moves }):
 *   model     glb name in assets/models (two meshes: "body" spectral, "detail*" brighter); see tools/blender/models.py
 *   reach     hands → striking end, in squares (the end lands on the target)
 *   moves     [{ pose, frames, impact }]: attacks rotate through them. pose = choreo({...}) from kit.js; frames at 30 fps;
 *             impact = the frame the blow lands (the impact effect plays then)
 *   tip       particles shed by the striking end while it moves: { colors, rate, size, life, gravity, drag, spread,
 *             twinkle, fastOnly }
 * Then bind it to an item in foundry/moves.js: weapon("staff", { impact: "force" }).
 */
import { getEngine, clock, shake, Particles, THREE } from "../engine/engine.js";
import { spectralMaterial } from "../engine/materials.js";
import { choreo } from "../engine/kit.js";
import { D2R, rand, rgb, seg, smooth, easeIn, easeOut } from "../engine/math.js";
import { defineEffect, impact } from "./registry.js";

export const FPS = 30;
export const WEAPONS = {};

export function defineWeapon(id, { model = id, color, detail, reach = 0.85, gain = 1, tip = null, moves }) {
  WEAPONS[id] = { id, model, color, detail, reach, gain, tip, moves };
  return WEAPONS[id];
}

/** The move a strike uses: variant n of the weapon's moves (wraps around). */
const moveOf = (weapon, variant = 0) => {
  const W = WEAPONS[weapon];
  if (!W) throw new Error(`unknown weapon "${weapon}" (one of ${Object.keys(WEAPONS).join(", ")})`);
  return { ...W, ...W.moves[((variant % W.moves.length) + W.moves.length) % W.moves.length] };
};
export const moveCount = weapon => WEAPONS[weapon].moves.length;
/** When (ms after the start) variant `variant` of `weapon` lands. */
export const impactMs = (weapon, variant = 0) => Math.round(moveOf(weapon, variant).impact / FPS * 1000);

/* ---------------- moves (shared by weapons of a kind) ---------------- */

/** Two-handed hammers: wound back overhead, then brought down onto the target. */
const overheadSmash = choreo({
  loc: (t, reach) => seg(t, [[0, [-0.10, 0.10, 0.42], smooth], [16, [-0.20, 0.06, 0.70], easeOut], [22, [-0.20, 0.06, 0.72], smooth],
    [28, [1 - reach * Math.cos(10 * D2R), 0, 0.24], easeIn], [36, [1 - reach, 0, 0.22], easeOut]]),
  pitch: [[0, -140, smooth], [16, -205, easeOut], [22, -210, smooth], [28, 10, easeIn], [32, 4, easeOut], [36, 6, smooth]],
  yaw: [[0, 25, smooth], [16, 18, easeOut], [22, 16, smooth], [28, 0, easeIn]],
  roll: [[0, 0, smooth], [16, -10, easeOut], [28, 0, easeIn]]
});
/** Two-handed: a horizontal sweep from the right, through the target. */
const sweep = choreo({
  loc: [[0, [0.05, 0.1, 0.42], smooth], [16, [-0.05, 0.18, 0.48], easeOut], [20, [-0.05, 0.18, 0.48], smooth], [26, [0.12, -0.05, 0.42], easeIn], [34, [0.1, -0.08, 0.42], easeOut]],
  yaw: [[0, -60, smooth], [16, -130, easeOut], [20, -132, smooth], [26, 50, easeIn], [31, 38, easeOut], [40, 40, smooth]],
  pitch: [[0, -25, smooth], [16, -18, easeOut], [26, -10, easeIn], [40, -8, smooth]],
  roll: [[0, 0, smooth], [16, 25, easeOut], [26, -15, easeIn], [40, -8, smooth]]
});
/** Two-handed: a rising uppercut, "from the bottom to the top" (Marxim's finisher). */
const uppercut = choreo({
  loc: [[0, [0.0, 0.05, 0.5], smooth], [14, [-0.12, 0.1, 0.62], easeOut], [18, [-0.12, 0.1, 0.64], smooth], [25, [0.18, 0, 0.62], easeIn], [34, [0.15, -0.02, 0.62], easeOut]],
  pitch: [[0, 120, smooth], [14, 140, easeOut], [18, 142, smooth], [25, -28, easeIn], [29, -38, easeOut], [44, -34, smooth]],
  yaw: [[0, 25, smooth], [14, 38, easeOut], [25, 0, easeIn], [34, -8, easeOut]],
  roll: [[0, 0, smooth], [14, -15, easeOut], [25, 0, easeIn]]
});
/** Rapier: a rising slash from low on the right. */
const risingSlash = choreo({
  loc: [[0, [0.05, -0.12, 0.38], smooth], [12, [-0.02, -0.18, 0.42], easeOut], [18, [0.16, 0.06, 0.34], easeIn], [26, [0.12, 0.08, 0.34], easeOut]],
  yaw: [[0, -70, smooth], [12, -100, easeOut], [14, -98, smooth], [18, 42, easeIn], [22, 34, easeOut], [30, 36, smooth]],
  pitch: [[0, -25, smooth], [12, -30, easeOut], [18, 4, easeIn], [26, 6, smooth]],
  roll: [[0, 30, smooth], [12, 50, easeOut], [18, -15, easeIn], [26, -5, smooth]]
});
/** Rapier: a fencer's lunge, straight through. */
const lunge = choreo({
  loc: [[0, [0, -0.05, 0.38], smooth], [10, [-0.18, -0.08, 0.4], easeOut], [14, [0.3, 0, 0.36], easeIn], [20, [0.3, 0, 0.36], smooth], [30, [0.05, -0.05, 0.38], smooth]],
  pitch: [[0, -10, smooth], [10, -12, easeOut], [14, 2, easeIn], [30, -5, smooth]],
  yaw: [[0, -15, smooth], [10, -10, easeOut], [14, 0, easeIn], [30, -10, smooth]],
  roll: [[0, 0, smooth], [10, -40, easeOut], [14, 0, easeIn], [20, 10, smooth], [30, 0, smooth]]
});
/** Rapier: a falling diagonal cut from high on the left. */
const downcut = choreo({
  loc: [[0, [0.05, 0.15, 0.45], smooth], [12, [0, 0.2, 0.5], easeOut], [19, [0.15, -0.08, 0.34], easeIn], [28, [0.12, -0.1, 0.34], easeOut]],
  yaw: [[0, 60, smooth], [12, 95, easeOut], [14, 93, smooth], [19, -40, easeIn], [24, -32, easeOut], [32, -34, smooth]],
  pitch: [[0, -35, smooth], [12, -55, easeOut], [19, 6, easeIn], [28, 8, smooth]],
  roll: [[0, -30, smooth], [12, -50, easeOut], [19, 20, easeIn], [28, 8, smooth]]
});
/** Staff: twirled in front of the body (spinning round its middle), then a sweeping strike with the far end. */
const twirlStrike = choreo({
  loc: (t, reach) => seg(t, [[0, [-0.05, 0, 0.40], smooth], [24, [0, 0.05, 0.44], smooth], [31, [1 - reach, 0, 0.30], easeIn], [40, [1 - reach, 0, 0.30], smooth]]),
  pitch: [[0, -12, smooth], [12, 14, smooth], [24, -10, smooth], [31, 3, easeIn], [40, 2, smooth]],
  yaw: [[0, -60, smooth], [24, -600, u => u ** 1.6], [31, -730, easeIn], [36, -712, easeOut], [44, -716, smooth]]
});
/** Staff: a straight jab with the end, spinning in the hands as it shoots out. */
const jab = choreo({
  loc: [[0, [-0.05, 0, 0.4], smooth], [10, [-0.25, 0, 0.42], easeOut], [14, [0.22, 0, 0.38], easeIn], [19, [0.22, 0, 0.38], smooth], [28, [0, 0, 0.4], smooth]],
  yaw: [[0, -6, smooth], [10, -4, easeOut], [14, 0, easeIn], [28, -4, smooth]],
  pitch: [[0, -6, smooth], [10, -8, easeOut], [14, 2, easeIn], [28, -4, smooth]],
  roll: [[0, 0, smooth], [10, -90, easeOut], [14, 0, easeIn], [28, 0, smooth]]
});
/** Staff: raised high overhead, then a downward crack onto the target. */
const overheadCrack = choreo({
  loc: (t, r) => seg(t, [[0, [0, 0, 0.45], smooth], [14, [-0.1, 0, 0.7], easeOut], [18, [-0.12, 0, 0.72], smooth], [24, [1 - r, 0, 0.35], easeIn], [36, [1 - r, 0, 0.35], smooth]]),
  pitch: [[0, -20, smooth], [14, -165, easeOut], [18, -170, smooth], [24, 4, easeIn], [28, -2, easeOut], [36, 0, smooth]],
  yaw: [[0, 15, smooth], [14, 10, easeOut], [24, 0, easeIn]]
});

/**
 * The move library: each pose with its length and landing frame (30 fps). Reuse them in defineWeapon, override a
 * number ({ ...MOVE.overheadSmash, frames: 48 }), or write a new pose with choreo().
 */
export const MOVE = {
  overheadSmash: { pose: overheadSmash, frames: 46, impact: 28 },   // two-handed, wound back overhead and brought down
  sweep:         { pose: sweep, frames: 42, impact: 25 },           // two-handed, horizontal, from the right
  uppercut:      { pose: uppercut, frames: 44, impact: 25 },        // two-handed, rising, bottom to top
  risingSlash:   { pose: risingSlash, frames: 34, impact: 17 },     // one-handed blade, low right to high left
  lunge:         { pose: lunge, frames: 32, impact: 13 },           // a fencer's thrust
  downcut:       { pose: downcut, frames: 34, impact: 18 },         // one-handed blade, high left to low right
  twirlStrike:   { pose: twirlStrike, frames: 48, impact: 31 },     // a staff twirled, then swept with its far end
  jab:           { pose: jab, frames: 30, impact: 13 },             // a staff's end jabbed straight out
  overheadCrack: { pose: overheadCrack, frames: 40, impact: 24 }    // raised high, cracked down
};

/* ---------------- the weapons ---------------- */

// Marxim's Holy Avenger: a silver-and-gold warhammer that hums, its runes shedding gold motes
defineWeapon("hammer", { reach: 0.80, color: 0xffc75a, detail: 0xfff0c0,
  moves: [MOVE.overheadSmash, MOVE.sweep, MOVE.uppercut],
  tip: { colors: [0xffd36b, 0xfff2c0], rate: 45, size: [0.05, 0.09], life: [0.5, 0.9], gravity: -0.4, drag: 1.2 } });
// Crashing Tide: a hammer with a head of churning seawater, water streaming off it
defineWeapon("tide", { reach: 0.88, color: 0x4ff0e0, detail: 0xc0ffff,
  moves: [{ ...MOVE.overheadSmash, frames: 48 }, MOVE.sweep, MOVE.uppercut],
  tip: { colors: [0x4ff0e0, 0xbff7ff, 0x2aa7d8], rate: 110, size: [0.05, 0.1], life: [0.4, 0.8], gravity: 3.5, drag: 0.6, spread: 0.6 } });
// Legoless' Lunar Rapier: a blade of starlight leaving a trail of stars
defineWeapon("rapier", { reach: 1.00, color: 0xb4ccff, detail: 0xf4f8ff, gain: 1.9,
  moves: [MOVE.risingSlash, MOVE.lunge, MOVE.downcut],
  tip: { colors: [0xdfe9ff, 0xffffff, 0x9fc2ff], rate: 260, size: [0.08, 0.16], life: [0.8, 1.5], gravity: 0.1, drag: 2, twinkle: true, fastOnly: true } });
// Elandar's staff: dark wood, iron bands, faint violet engravings; air torn by the spin
defineWeapon("staff", { reach: 0.85, color: 0xb488ff, detail: 0xece0ff,
  moves: [MOVE.twirlStrike, MOVE.jab, MOVE.overheadCrack],
  tip: { colors: [0xffffff, 0xe6dcff], rate: 70, size: [0.04, 0.07], life: [0.2, 0.35], gravity: 0, drag: 4, fastOnly: true } });

/* ---------------- the strike ---------------- */

const GHOSTS = 7, GHOST_LAG = 0.5;   // afterimages: count, and lag between them in frames

/**
 * A spectral weapon blow from `from` toward `to` (canvas points). `aim` overrides the direction (a miss swings wide).
 * The striking end lands on `to`; the whole move is scaled up a little for targets further than a square.
 * impact: the impact kind played on the landing frame (null: none, e.g. a miss); shake: view shake then.
 */
export async function strike({ weapon, from, to, aim = null, impact: kind = null, shake: shakeAmt = 0, impactSize = 1, variant = 0 }) {
  const W = moveOf(weapon, variant), E = getEngine();
  const geo = await E.model(W.model);
  const dist = Math.hypot(to.x - from.x, to.y - from.y) / canvas.grid.size;
  const aimDeg = aim ?? Math.atan2(to.y - from.y, to.x - from.x) / D2R;
  const { root, inner } = E.moveSpace(from, aimDeg, Math.min(1.6, Math.max(1, dist)));
  const rigs = [], mats = [];
  for (let g = 0; g <= GHOSTS; g++) {
    const bright = g ? 0.42 * (1 - g / (GHOSTS + 1)) : 1;
    const body = spectralMaterial(W.color, 0.55 * W.gain * bright, { core: 0.18 * W.gain }), detail = spectralMaterial(W.detail, 1.1 * W.gain * bright, { edge: 2.2, core: 0.55 });
    const rig = new THREE.Group(); rig.rotation.order = "ZYX";
    if (geo.body) rig.add(new THREE.Mesh(geo.body, body));
    if (geo.detail) rig.add(new THREE.Mesh(geo.detail, detail));
    inner.add(rig); rigs.push({ rig, lag: g * GHOST_LAG, ghost: g > 0 }); mats.push(body, detail);
  }
  const fx = new Particles(1200, E); inner.add(fx.points);
  const tip = new THREE.Vector3(), tipPal = (W.tip?.colors ?? []).map(rgb);
  let landed = false;
  const t0 = clock.now(), fade = 8;
  const place = (rig, t) => {
    const [l, r] = W.pose(t, W.reach);
    rig.position.set(l[0], l[1], l[2]);
    rig.rotation.set(r[0] * D2R, r[1] * D2R, r[2] * D2R, "ZYX");
  };
  const speed = t => {
    const [l0, r0] = W.pose(t - 0.5, W.reach), [l1, r1] = W.pose(t + 0.5, W.reach);
    return Math.abs(r0[0] - r1[0]) + Math.abs(r0[1] - r1[1]) + Math.abs(r0[2] - r1[2]) + 60 * Math.hypot(l0[0] - l1[0], l0[1] - l1[1], l0[2] - l1[2]);
  };
  return E.add({
    root,
    update(now, dt) {
      const t = (now - t0) / 1000 * FPS;
      if (!landed && t >= W.impact) {   // the blow lands: impact and shake, in step with the animation on every client
        landed = true;
        if (kind) impact({ kind, at: to, size: impactSize });
        if (shakeAmt) shake(shakeAmt);
      }
      const alive = fx.update(dt);
      if (t > W.frames + fade) return alive > 0;
      const master = Math.min(1, t / 3) * (t > W.frames ? 1 - (t - W.frames) / fade : 1);
      for (let i = 0; i < rigs.length; i++) {
        const { rig, lag, ghost } = rigs[i], tt = t - lag;
        place(rig, tt);
        const k = ghost ? Math.min(1, Math.max(0, (speed(tt) - 6) / 18)) : 1;   // afterimages only while moving fast
        mats[i * 2].uniforms.uOpacity.value = mats[i * 2 + 1].uniforms.uOpacity.value = k * master;
        rig.visible = k * master > 0.01;
      }
      // particles shed by the striking end (stars, seawater, gold motes...)
      const T = W.tip;
      if (T && t < W.impact + 6 && (!T.fastOnly || speed(t) > 14)) {
        root.updateMatrixWorld(true);
        tip.set(W.reach, 0, 0); rigs[0].rig.localToWorld(tip); inner.worldToLocal(tip);
        const n = T.rate * dt + Math.random();
        for (let k = 0; k < Math.floor(n); k++) {
          const sp = T.spread ?? 0.25;
          fx.emit([tip.x + rand(-0.03, 0.03), tip.y + rand(-0.03, 0.03), tip.z], [rand(-sp, sp), rand(-sp, sp), rand(-sp, sp)],
            tipPal[k % tipPal.length], { size: rand(...T.size), life: rand(...T.life), gravity: T.gravity, drag: T.drag, twinkle: T.twinkle });
        }
      }
      return true;
    },
    dispose() { for (const m of mats) m.dispose(); fx.dispose(); }
  });
}

const DEMO_IMPACT = { hammer: "radiant", tide: "water", rapier: "stars", staff: "force" };
defineEffect("strike", strike, {
  title: "Weapon strikes", group: "Weapons",
  // a function: weapons defined in other files (after this one) get demos too
  demos: () => Object.keys(WEAPONS).flatMap(weapon => WEAPONS[weapon].moves.map((_, variant) => ({
    label: `${weapon} ${variant + 1}`,
    args: lab => ({ weapon, variant, from: lab.at("caster"), to: lab.at("target"), impact: DEMO_IMPACT[weapon] ?? "force", shake: 4 })
  })).concat([{ label: `${weapon} miss`, args: lab => ({ weapon, from: lab.at("caster"), to: lab.at("target"), aim: lab.aim("caster", "target") + 28 }) }]))
});
