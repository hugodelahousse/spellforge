/**
 * Lasting spells follow concentration. start() writes { effect, data, scene } on the caster's concentration effect
 * (flags.spellforge.lasting); every client runs the ones whose concentration is live on its scene and ends them when
 * it goes. So they last exactly as long as concentration, survive reloads, and follow their token.
 */
import { MODULE, concentrationFor } from "./context.js";
import { play, playLocal, refAll } from "./socket.js";

const running = new Map();   // active effect uuid → handle
let timer = null;

export async function start(activity, results, effect, data) {
  const conc = concentrationFor(activity, results);
  if (!conc) return play(effect, data, { ttl: 60 });   // no concentration (rules off?): a minute, then fade
  await conc.setFlag(MODULE, "lasting", { effect, data: refAll(data), scene: canvas.scene.id });
}

export function reconcile() {
  if (!canvas.ready) return;
  const want = new Map();
  const actors = new Set(canvas.tokens.placeables.map(t => t.actor).filter(Boolean));
  for (const actor of actors) for (const e of actor.effects) {
    const L = e.getFlag(MODULE, "lasting");
    if (L && L.scene === canvas.scene.id && !e.disabled) want.set(e.uuid, L);
  }
  for (const [uuid, h] of running) if (!want.has(uuid)) { h?.end?.(); running.delete(uuid); }
  for (const [uuid, L] of want) if (!running.has(uuid)) {
    try { const h = playLocal(L.effect, L.data); if (h) running.set(uuid, h); }
    catch (err) { console.error(`${MODULE} | lasting ${L.effect} failed`, err); }
  }
}
export function reset() { for (const h of running.values()) h?.end?.(); running.clear(); }
export function schedule() { clearTimeout(timer); timer = setTimeout(reconcile, 80); }
