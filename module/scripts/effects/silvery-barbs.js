/**
 * Silvery Barbs (Fenwick, reaction): "no, roll that again." The target's luck, shown as a spectral silver d20 tumbling
 * up over them as if they had just rolled it. Time catches on it: it stops dead mid-tumble, a cold silver haze around
 * it and the dust in the air hanging still. A thin silver barb streaks in from Fenwick and runs it through; the die
 * shudders, then bursts apart into its twenty faces, which rain down and lie glinting on the floor. With an ally, the
 * stolen luck streams over to them and a fresh die forms above their head, turns once and settles with a gleam.
 * data: { from, target, ally? }  (target / ally: token-likes or canvas points)
 */
import { THREE, later, shake } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { ring, decal } from "../engine/meshes.js";
import { spectralMaterial } from "../engine/materials.js";
import { TAU, rand, pal, pick, rate, pt, angleDeg, distSq, easeOut, easeIn, smooth } from "../engine/math.js";
import { defineEffect } from "./registry.js";

const SILVER = [0xffffff, 0xe8eef8, 0xc8d4e8, 0x9fb0cc];
const SIZE = 0.48, Z = 1.1, HX = -0.8;     // the die: radius (squares), height, and how far in front of the target (toward the caster)
const FREEZE = 0.55, HOLD = 0.42, GAP = 0.26;   // s: the die stops dead; it hangs frozen before the barb; the shudder before it bursts

/** A canvas point in the move space of an effect at `o` aimed `aim` degrees: [x, y]. */
function local(o, aim, p) { const d = distSq(o, p), a = (angleDeg(o, p) - aim) * Math.PI / 180; return [d * Math.cos(a), -d * Math.sin(a)]; }

/** A spectral d20: a rim-lit icosahedron with bright edges. */
function die(ctx) {
  const geo = new THREE.IcosahedronGeometry(SIZE, 0), edges = new THREE.EdgesGeometry(geo);
  const body = spectralMaterial(0xa8bad8, 0.4, { edge: 3.0, core: 0.1 });
  const line = new THREE.LineBasicMaterial({ color: 0xe4ecfa, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false });
  ctx.geos.push(geo, edges); ctx.mats.push(body, line);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geo, body), new THREE.LineSegments(edges, line));
  g.userData = { geo, body, line };
  return g;
}

/** The die's twenty faces as loose shards, placed where they sit on the die (world transform of `d`). */
function shards(ctx, d) {
  const pos = d.userData.geo.attributes.position.array, mat = spectralMaterial(0xb8c8e4, 0.4, { edge: 2.4, core: 0.22 });
  ctx.mats.push(mat);
  const out = [], v = new THREE.Vector3();
  for (let f = 0; f < pos.length / 9; f++) {
    const c = new THREE.Vector3();
    for (let k = 0; k < 3; k++) c.add(v.fromArray(pos, f * 9 + k * 3));
    c.divideScalar(3);
    const tri = [];
    for (let k = 0; k < 3; k++) { v.fromArray(pos, f * 9 + k * 3).sub(c).multiplyScalar(1.05); tri.push(v.x, v.y, v.z); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(tri, 3)); geo.computeVertexNormals();
    ctx.geos.push(geo);
    const m = new THREE.Mesh(geo, mat);
    const w = c.clone().applyQuaternion(d.quaternion).multiplyScalar(d.scale.x).add(d.position);
    m.position.copy(w); m.quaternion.copy(d.quaternion);
    const out0 = c.clone().applyQuaternion(d.quaternion).normalize();
    m.userData = { vel: [out0.x * rand(0.8, 1.8) + rand(0.3, 1.0), out0.y * rand(0.8, 1.8), out0.z * rand(0.5, 1.2) + rand(0.3, 0.9)],
      spin: new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(), rate: rand(6, 14), down: false };
    ctx.inner.add(m); out.push(m);
  }
  return { mat, list: out };
}

export function silveryBarbs({ from, target, ally = null }) {
  const T = pt(target), aim = angleDeg(from, T), P = pal(SILVER), D = distSq(from, T);
  const L = Math.max(0.5, D + HX);                                                     // how far the barb flies (to the die, not the target)
  const fly = Math.min(0.4, Math.max(0.2, L / 16)), LAUNCH = FREEZE + HOLD, PIERCE = LAUNCH + fly, BURST = PIERCE + GAP;
  const C = [HX, 0, Z];                                                                // where the die hangs
  const spin0 = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
  const q = new THREE.Quaternion(), dq = new THREE.Quaternion();
  let frozen = false, pierced = false, burst = false, held = [];

  fx({
    at: T, aim, cap: 1800, duration: BURST + 1.8,
    init(ctx) {
      ctx.die = die(ctx); ctx.inner.add(ctx.die); ctx.die.scale.setScalar(0.001);
      emit.burst(ctx.p, { count: 40, at: [0, 0, 0.1], speed: [0.4, 1.2], up: [0.6, 1.6], colors: SILVER, size: [0.04, 0.08], life: [0.4, 0.7], drag: 2 });   // it comes up off them
    },
    tick(ctx) {
      const { p, t, dt, add, die: d } = ctx;
      // the roll: tossed up off the target, tumbling fast, slowing
      if (!frozen) {
        const grow = easeOut(Math.min(1, t / 0.3)), up = easeOut(Math.min(1, t / 0.45));
        d.scale.setScalar(Math.max(0.001, grow));
        d.position.set(HX * up, 0, 0.3 + (Z - 0.3) * up);
        dq.setFromAxisAngle(spin0, dt * (26 * Math.exp(-t * 2.2) + 3)); q.premultiply(dq); d.quaternion.copy(q);
        for (let k = 0; k < rate(70, dt); k++) p.emit([d.position.x + rand(-0.3, 0.3), rand(-0.3, 0.3), d.position.z + rand(-0.3, 0.3)], [rand(-0.3, 0.3), rand(-0.3, 0.3), rand(-0.3, 0.3)], pick(P), { size: rand(0.04, 0.07), life: rand(0.2, 0.4) });
      }
      if (t >= FREEZE && !frozen) {                                                  // time catches on it
        frozen = true;
        shake(2, 90);
        emit.flash(p, { at: C, color: 0x8a9ab8, size: 2.4, life: 0.35 });
        emit.flash(p, { at: C, size: 1.0, life: 0.12, star: true });
        add(ring({ radius: 1.3, width: 0.025, life: 0.6, color: 0xdfe8f6 }));
        add(decal("frost", { size: 2.4, color: 0xeaf2ff, color2: 0x6a7c9c, life: BURST - FREEZE + 0.8 }));   // the cold of stopped time, under it
        for (let k = 0; k < 90; k++) { const a = rand(0, TAU), r = rand(0.5, 1.4);  // dust hanging still in the air
          held.push([HX + Math.cos(a) * r, Math.sin(a) * r, Z + rand(-0.6, 0.4), pick(P), rand(0.05, 0.09)]); }
      }
      if (frozen && !burst) {
        const k = Math.min(1, (t - FREEZE) / 0.15);
        d.userData.body.uniforms.uGain.value = 0.4 + 0.15 * k + (pierced ? 0.3 * Math.sin(t * 90) : 0);
        p.hold(C, [0.1, 0.11, 0.14], { size: 2.6 });                                 // a cold silver haze around it
        p.hold(C, [0.12, 0.13, 0.16], { size: 1.4 });
        for (let i = 0; i < 36; i++) { const a = i / 36 * TAU + t * 0.2;              // a ring of frozen light under it
          p.hold([HX + Math.cos(a) * 0.75, Math.sin(a) * 0.75, Z - 0.55], [0.75, 0.8, 0.9], { size: 0.07 }); }
        for (const h of held) p.hold(h.slice(0, 3), h[3], { size: h[4] });
        if (pierced) d.position.x = HX + 0.08 * Math.exp(-(t - PIERCE) * 14) * Math.cos((t - PIERCE) * 70);   // the shudder
      }
      // the barb: a silver needle from Fenwick, leaving a bright streak
      if (t >= LAUNCH && !pierced) {
        const u = easeIn(Math.min(1, (t - LAUNCH) / fly)), x = -D + L * u, z = 0.5 + (Z - 0.5) * u;
        const zAt = xx => 0.5 + (Z - 0.5) * Math.max(0, (xx + D) / L);
        for (let k = 0; k < 30; k++) { const b = Math.min(k / 30 * 1.2, x + D);
          p.emit([x - b, 0, zAt(x - b)], [0, 0, 0], k ? P[1] : [1, 1, 1], { size: k ? 0.12 * (1 - k / 34) : 0.32, life: k ? 0.05 : 0.04, star: !k }); }
        for (let k = 0; k < rate(1400, dt); k++) { const xx = x - rand(0, 1.4);       // the streak it leaves, hanging a moment
          if (xx > -D) p.emit([xx, rand(-0.025, 0.025), zAt(xx)], [rand(-0.3, 0), rand(-0.1, 0.1), rand(-0.1, 0.1)], pick(P), { size: rand(0.04, 0.08), life: rand(0.25, 0.5), drag: 2, star: k % 12 === 0 }); }
      }
      if (t >= PIERCE && !pierced) {                                                 // run through
        pierced = true;
        shake(4, 140);
        emit.flash(p, { at: [HX - 0.3, 0, Z], size: 1.4, life: 0.14, star: true });
        emit.cone(p, { count: 60, at: [HX + 0.4, 0, Z], dir: 0, spread: 16, speed: [3, 8], up: [-0.4, 0.4], colors: SILVER, size: [0.04, 0.08], life: [0.2, 0.4], drag: 3 });   // the needle out the far side
      }
      if (t >= BURST && !burst) {                                                    // shatter into its twenty faces
        burst = true;
        d.updateMatrix();
        ctx.sh = shards(ctx, d);
        d.visible = false;
        shake(7, 220);
        emit.flash(p, { at: C, size: 2.2, life: 0.14 });
        emit.flash(p, { at: C, color: 0x8a9ab8, size: 3.6, life: 0.4 });
        add(ring({ radius: 1.8, width: 0.035, life: 0.45, color: 0xffffff }));
        emit.sphere(p, { count: 200, at: C, speed: [1.5, 5], colors: SILVER, size: [0.04, 0.09], life: [0.3, 0.9], drag: 2.5, gravity: 2.5, star: 0.15 });
        for (const h of held) p.emit(h.slice(0, 3), [rand(-0.3, 0.3), rand(-0.3, 0.3), -rand(0.2, 0.6)], h[3], { size: h[4], life: rand(0.4, 0.9) });   // the hanging dust lets go
        held = [];
      }
      if (ctx.sh) {
        const ts = t - BURST, fadeOut = 1 - smooth(Math.min(1, Math.max(0, ts - 1.0) / 0.7));
        ctx.sh.mat.uniforms.uOpacity.value = fadeOut;
        for (const m of ctx.sh.list) {
          const u = m.userData;
          if (!u.down) {
            u.vel[2] -= 7 * dt; for (let i = 0; i < 2; i++) u.vel[i] *= 1 - 0.8 * dt;
            m.position.x += u.vel[0] * dt; m.position.y += u.vel[1] * dt; m.position.z += u.vel[2] * dt;
            dq.setFromAxisAngle(u.spin, u.rate * dt); m.quaternion.premultiply(dq);
            if (m.position.z <= 0.03) {                                              // lands and lies there, glinting
              u.down = true; m.position.z = 0.03; m.rotation.set(0, 0, rand(0, TAU));
              p.emit([m.position.x, m.position.y, 0.05], [0, 0, 0.2], [1, 1, 1], { size: 0.12, life: 0.2, star: true });
            }
          } else if (Math.random() < dt * 1.2 * fadeOut) p.emit([m.position.x, m.position.y, 0.06], [0, 0, 0], [1, 1, 1], { size: 0.12, life: 0.25, star: true });
        }
      }
    }
  });

  if (ally) later(BURST + 0.05, () => reroll(pt(ally), T, aim));
}

/** The stolen luck streams to the ally; a fresh die forms over them, turns once and settles with a soft glow. */
function reroll(A, T, aim) {
  const P = pal(SILVER), FORM = 0.45;
  const [tx, ty] = local(A, 0, T), a = aim * Math.PI / 180, sx = tx + HX * Math.cos(a), sy = ty - HX * Math.sin(a);   // from where the old die burst
  const axis = new THREE.Vector3(0.3, 1, 0.2).normalize(), q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(0, TAU), rand(0, TAU), rand(0, TAU)));
  const q = new THREE.Quaternion(), H = [0, 0.15, Z];                                 // just above and in front of the ally
  fx({
    at: A, cap: 900, duration: 2.1,
    init(ctx) {
      ctx.die = die(ctx); ctx.inner.add(ctx.die); ctx.die.scale.setScalar(0.001);
      ctx.die.userData.body.uniforms.uColor.value.set(0xf2f0ea);
    },
    tick({ p, t, dt, add, die: d }) {
      if (t < FORM) for (let k = 0; k < rate(260, dt); k++) {                         // the luck streaming over, gathering into it
        const u = rand(0, 1), x = sx * (1 - u), y = sy * (1 - u) + H[1] * u, z = Z + Math.sin(Math.PI * u) * 0.7;
        p.emit([x, y, z], [-sx * 1.4, -sy * 1.4, 0], pick(P), { size: rand(0.04, 0.07), life: rand(0.1, 0.25) });
      }
      const g = smooth(Math.min(1, Math.max(0, (t - FORM * 0.6) / 0.35)));
      const out = 1 - smooth(Math.min(1, Math.max(0, (t - 1.55) / 0.5)));
      d.scale.setScalar(Math.max(0.001, g));
      const turn = easeOut(Math.min(1, Math.max(0, (t - FORM * 0.6) / 0.9)));        // one slow turn, settling
      q.setFromAxisAngle(axis, (1 - turn) * Math.PI * 1.5); d.quaternion.copy(q0).premultiply(q);
      d.position.set(H[0], H[1], Z - 0.12 * turn);
      d.userData.body.uniforms.uOpacity.value = out; d.userData.line.opacity = out;
      d.userData.body.uniforms.uGain.value = 0.38 + 0.15 * turn;
      const glow = g * out * (0.6 + 0.4 * turn);                                     // a soft glow behind it, and on the ally
      if (glow > 0) { p.hold([H[0], H[1], Z - 0.12 * turn], [0.12 * glow, 0.12 * glow, 0.11 * glow], { size: 2.0 });
        p.hold([0, 0, 0.1], [0.08 * glow, 0.08 * glow, 0.075 * glow], { size: 1.6 }); }
      if (turn > 0.98 && !d.userData.gleamed) {                                      // the gleam: it's a good roll
        d.userData.gleamed = true;
        emit.flash(p, { at: [H[0] + 0.18, H[1] + 0.18, Z + 0.25], size: 1.3, life: 0.4, star: true });
        add(ring({ radius: 0.9, width: 0.025, life: 0.5, color: 0xf2f0ea }));
      }
      if (t > FORM && Math.random() < dt * 25 * out) p.emit([H[0] + rand(-0.35, 0.35), H[1] + rand(-0.35, 0.35), Z + rand(-0.3, 0.1)], [0, 0, -0.25], pick(P), { size: rand(0.04, 0.06), life: rand(0.4, 0.7), twinkle: true });
    }
  });
}

defineEffect("silveryBarbs", silveryBarbs, {
  title: "Silvery Barbs", group: "Fenwick",
  demos: [
    { label: "reroll, to an ally", args: lab => ({ from: lab.at("caster"), target: lab.token("target"), ally: lab.token("ally") }) },
    { label: "reroll", args: lab => ({ from: lab.at("caster"), target: lab.token("target2") }) }
  ]
});
