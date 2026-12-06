/**
 * The effect framework every effect is written in.
 *
 * fx({ at, aim, init, tick, duration | lasting }) puts a move-space group at `at` (a canvas point, aimed `aim` degrees),
 * gives it a particle pool and a way to add shader meshes (meshes.js), and runs tick(ctx) every frame:
 *   ctx: { p (particles), t (s since start), dt, fade (1, then 1→0 over 0.7 s once ended), add(mesh, delay),
 *          inner / ground / air (the move-space groups of each layer), mats, geos (disposed with the effect) }
 * One-shots stop ticking after `duration` seconds and end once their particles and meshes are gone.
 * Lasting effects (lasting: true) run until handle.end() and render at half rate while nothing else plays.
 */
import { getEngine, clock, Particles } from "./engine.js";
import { centerOf } from "./math.js";

export function fx({ at, aim = 0, cap = 1500, follow = null, duration = Infinity, init, tick, lasting = false }) {
  const E = getEngine();
  const { root, inner, ground, air } = E.moveSpace(at, aim);
  const p = new Particles(cap, E); inner.add(p.points);
  const ctx = { E, root, inner, ground, air, p, t: 0, dt: 0, fade: 1, ended: null, mats: [], geos: [], meshes: [] };
  /** Add a shader mesh (meshes.js) `delay` seconds from now: ground markings go under the tokens, the rest in the air. */
  ctx.add = (mesh, delay = 0) => { (mesh.userData.ground ? ground : mesh.userData.air ? air : inner).add(mesh); mesh.visible = false; ctx.meshes.push({ mesh, t0: ctx.t + delay }); return mesh; };
  const dropMesh = m => { m.mesh.parent?.remove(m.mesh); m.mesh.material.dispose(); m.mesh.userData.dispose?.(); };
  const t0 = clock.now();
  init?.(ctx);
  E.add({
    root, ambient: lasting,
    update(now, dt) {
      ctx.t = (now - t0) / 1000; ctx.dt = dt;
      if (follow) { const c = centerOf(follow); root.position.set(c.x, c.y, 0); root.visible = follow.visible !== false; }
      ctx.fade = ctx.ended ? Math.max(0, 1 - (now - ctx.ended) / 700) : 1;
      const running = ctx.ended ? ctx.fade > 0 : ctx.t < duration;
      if (running) tick?.(ctx);
      const alive = p.update(dt);
      ctx.meshes = ctx.meshes.filter(m => {
        const mt = ctx.t - m.t0;
        if (mt < 0) return true;
        m.mesh.visible = true;
        if (m.mesh.userData.tick(mt, ctx.fade) && ctx.fade > 0) return true;
        dropMesh(m); return false;
      });
      return running || alive > 0 || ctx.meshes.length > 0;
    },
    dispose() { p.dispose(); ctx.meshes.forEach(dropMesh); ctx.mats.forEach(m => m.dispose()); ctx.geos.forEach(g => g.dispose()); }
  });
  return { end() { ctx.ended ??= clock.now(); }, ctx };
}
