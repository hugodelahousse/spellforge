/**
 * Fenwick's Festive Fireworks at the table. The hovering rockets are not stored anywhere: every client derives them from
 * the spell's concentration and remaining uses, so they always match the sheet, survive reloads, and follow the token.
 * Throws are broadcast as one-off launches; each firework rolls its own damage when it bursts (on the thrower's client).
 */
import { hover, hoverTokens, slotPoint, flightMs, resetHovers, FW_COLORS } from "../effects/fireworks.js";
import { norm, templatesOf } from "./context.js";
import { play, onPlay } from "./socket.js";

export const NAME = "fenwick's festive fireworks";

const concentration = item => item.actor.effects.find(e => e.statuses?.has("concentrating") && e.getFlag("dnd5e", "item.id") === item.id);
/** 6 rockets, +2 per slot level above 3rd. */
const slotCount = item => 6 + 2 * Math.max(0, concentration(item)?.getFlag("dnd5e", "scaling") ?? 0);
const itemOf = token => token.actor?.items.find(i => norm(i.name) === NAME);

const launchedAt = new Map();   // token id → Map(slot → time): hide a thrown slot at once, before the uses update arrives
function launchedSet(tokenId) {
  const out = new Set(), m = launchedAt.get(tokenId);
  if (m) for (const [slot, t] of m) Date.now() - t < 4000 ? out.add(slot) : m.delete(slot);
  return out;
}
onPlay("fireworksLaunch", (_, raw) => {
  if (raw.tokenId == null) return;
  const m = launchedAt.get(raw.tokenId) ?? new Map();
  m.set(raw.slot, Date.now()); launchedAt.set(raw.tokenId, m);
  schedule();
});

export function reconcile() {
  if (!canvas.ready) return;
  const seen = new Set();
  for (const token of canvas.tokens.placeables) {
    const item = itemOf(token);
    if (!item) continue;
    seen.add(token.id);
    const n = concentration(item) ? (item.system.uses.value ?? 0) : 0;
    hover(token, n, slotCount(item), launchedSet(token.id));
  }
  for (const id of hoverTokens()) if (!seen.has(id)) hover({ id }, 0);
}
let timer = null;
export function schedule() { clearTimeout(timer); timer = setTimeout(reconcile, 60); }
export const reset = resetHovers;

/** Launch from slot `slot` of the token's ring to `to`, for everyone. Returns the flight time in ms. */
function launchFrom(token, slot, slots, to) {
  const from = slotPoint(token.id, slot, slots, token);
  // tokenId and slot ride along (strings and numbers pass through untouched) for the launched-slot bookkeeping
  play("fireworksLaunch", { from, to, color: FW_COLORS[slot % FW_COLORS.length], tokenId: token.id, slot });
  return flightMs(from, to);
}

/** dnd5e.postUseActivity for the spell: the cast (utility) just resyncs; a throw launches one rocket per template. */
export function onUse({ activity, token, results }) {
  if (activity.type === "utility") return schedule();
  const item = activity.item;
  const count = Number(activity.consumption?.targets?.[0]?.value) || 1;
  const before = (item.actor.items.get(item.id).system.uses.value ?? 0) + count;   // consumption already happened
  const slots = slotCount(item), spots = templatesOf(results).map(t => ({ x: t.x, y: t.y }));
  for (let k = 0; k < count; k++) {
    const roll = () => activity.rollDamage({}, { configure: false }, { data: { "flags.dnd5e.originatingMessage": results.message?.id } });
    const to = spots[k];
    if (!to) { roll(); continue; }
    const slot = Math.max(0, before - 1 - k), stagger = k * 380;
    setTimeout(() => { const flight = launchFrom(token, slot, slots, to); setTimeout(roll, flight); }, stagger);
  }
}

/** Preview a throw from `token`'s top hovering slot to a canvas point (no roll, nothing spent). Returns the flight ms. */
export function previewThrow(token, to) {
  const item = itemOf(token);
  if (!item) return;
  return launchFrom(token, Math.max(0, (item.system.uses.value ?? 1) - 1), slotCount(item), to);
}
