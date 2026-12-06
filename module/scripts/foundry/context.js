/**
 * Reading the table: who cast it, at whom, did it hit, where's the template. Everything an item binding
 * (bindings.js) needs from Foundry and dnd5e, in one place.
 */
export const MODULE = "spellforge";
export const log = (...a) => console.log(`${MODULE} |`, ...a);

/** Item names compare lower-case, with curly apostrophes straightened. */
export const norm = s => (s ?? "").toLowerCase().replace(/[’']/g, "'").trim();
export const gridDist = () => canvas.scene?.grid.distance || 5;
export const xy = p => ({ x: p.x, y: p.y });
/** A token's centre, or a point as is. */
export const centerOf = o => xy(o?.center ?? o);

/** The actor's token on this scene (a controlled one first). */
export function tokenFor(actor) {
  if (!actor) return null;
  return canvas.tokens.controlled.find(t => t.actor === actor) ?? actor.getActiveTokens()[0] ?? null;
}

/** This user's targets, as tokens. */
export const targets = () => [...game.user.targets];

function enemiesOf(token) {
  const D = CONST.TOKEN_DISPOSITIONS, mine = token.document.disposition;
  const foe = mine === D.HOSTILE ? D.FRIENDLY : D.HOSTILE;
  return canvas.tokens.placeables.filter(t => t !== token && t.actor && !t.document.hidden && t.document.disposition === foe);
}
const distanceFt = (a, b) => canvas.grid.measurePath([a.center, b.center]).distance;

/** The nearest enemy of `token` within `maxFt` feet, or null. */
export function nearestEnemy(token, maxFt) {
  let best = null, bestD = Infinity;
  for (const t of enemiesOf(token)) { const d = distanceFt(token, t); if (d <= maxFt + 0.1 && d < bestD) { best = t; bestD = d; } }
  return best;
}

/** Reach for melee attacks, (long) range for ranged ones, in feet. */
export function reachOf(activity) {
  const sys = activity?.item?.system;
  if (activity?.attack?.type?.value === "melee") return Number(activity?.range?.reach ?? sys?.range?.reach) || 5;
  return Number(activity?.range?.long || activity?.range?.value || sys?.range?.long || sys?.range?.value) || 60;
}

/** A point `ft` feet in front of the token, following its facing. */
export function frontPoint(token, ft = 5) {
  const a = Math.toRadians((token.document.rotation ?? 0) + 90), px = (ft / gridDist()) * canvas.grid.size;
  return { x: token.center.x + Math.cos(a) * px, y: token.center.y + Math.sin(a) * px };
}

/** Declared targets, else the nearest enemy within `ft` (empty if none). */
export function targetsOr(token, ft) {
  const declared = targets();
  if (declared.length) return declared;
  const t = nearestEnemy(token, ft);
  return t ? [t] : [];
}

/** The templates an activity placed (dnd5e nests them per placement), as documents with coordinates. */
export const templatesOf = results => (results?.templates ?? []).flat().filter(t => Number.isFinite(t?.x));

/** The far end of a line / ray / wall template. */
export function templateEnd(t) {
  const px = (t.distance / gridDist()) * canvas.grid.size, rad = Math.toRadians(t.direction ?? 0);
  return { x: t.x + Math.cos(rad) * px, y: t.y + Math.sin(rad) * px };
}

/** The concentration effect this activity just started (if any). */
export function concentrationFor(activity, results) {
  return results?.effects?.find(e => e.statuses?.has("concentrating"))
    ?? activity.actor?.effects.find(e => e.statuses?.has("concentrating") && e.getFlag("dnd5e", "item.id") === activity.item.id);
}

/** Did this attack roll beat the target's AC? (an unknown AC counts as a hit) */
export function isHit(roll, target) {
  if (roll?.isCritical) return true;
  if (roll?.isFumble) return false;
  const ac = target?.actor?.system.attributes?.ac?.value;
  return !Number.isFinite(ac) || roll?.total >= ac;
}

/** The activity's first damage type ("fire" if none). */
export function damageTypeOf(activity) {
  const part = activity?.damage?.parts?.[0];
  const types = part?.types instanceof Set ? [...part.types] : (part?.types ?? []);
  return types[0] ?? "fire";
}

/** A point beside and beyond `to`, for a ranged attack that misses. */
export function missPoint(from, to) {
  const a = Math.atan2(to.y - from.y, to.x - from.x) + (Math.random() < 0.5 ? -1 : 1) * 0.35;
  const d = Math.hypot(to.x - from.x, to.y - from.y) + canvas.grid.size;
  return { x: from.x + Math.cos(a) * d, y: from.y + Math.sin(a) * d };
}

/** A character's level (or a monster's CR), for cantrip scaling. */
export function levelOf(actor) {
  const d = actor?.system?.details ?? {};
  return Number(d.level ?? d.spellLevel ?? d.cr) || 1;
}

/** The slot level a spell was cast at: its base level (from the actor's own copy of the item, which upcasting never
 *  changes) plus the levels it was scaled up by (dnd5e's flags.dnd5e.scaling on the cast copy). */
export function castLevelOf(activity) {
  const item = activity?.item, base = item?.actor?.items.get(item.id) ?? item;
  return (Number(base?.system?.level) || 1) + (Number(item?.getFlag?.("dnd5e", "scaling")) || 0);
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));
