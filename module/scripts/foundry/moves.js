/**
 * Which items fire which effects. Keys are item names, lower-case; an item matches its exact name first, then any
 * name containing a key ("Crashing Tide (Warhammer)" → "crashing tide") unless it is in EXACT. Nothing
 * happens for items not listed.
 *
 *   attack  fires once per attack roll, per target, hit/miss aware (weapons, attack spells)
 *   use     fires when the item is used (spells, features); for an item with `attack` too, only non-attack uses
 *
 * Most lines are a binding helper from bindings.js. A move needing more (a volley, a teleport) is a function of the
 * same context: { token, activity, results, target, hit, roll, targets }.
 */
import { weapon, projectile, onTargets, atTemplate, onSelf, aura, concentration } from "./bindings.js";
import { centerOf, frontPoint, targetsOr, templatesOf, templateEnd, isHit, missPoint, damageTypeOf, levelOf, castLevelOf, nearestEnemy, reachOf, xy, sleep, norm } from "./context.js";
import { pickPoint, snappedCentre } from "./picker.js";
import { play } from "./socket.js";
import { beamCount } from "../effects/eldritch-blast.js";
import { rayCount } from "../effects/scorching-ray.js";

const tag = (fn, effects) => Object.assign(fn, { effects });

/**
 * A spell that fires several bolts per cast (Eldritch Blast's beams, Scorching Ray's rays): one volley per cast, the
 * bolts shared out over the targets. The rolled attack decides the first bolt; players who roll each bolt separately
 * still get one volley (6 s dedupe per caster and spell), not one per roll. Plays effect with { from, [key]: [{ to, hit }] }.
 */
function volley(effect, key, countOf) {
  const firedAt = new Map();
  return Object.assign(tag(ctx => {
    const { token, activity, roll } = ctx, now = Date.now();
    if (now - (firedAt.get(token.id) ?? 0) < 6000) return;
    firedAt.set(token.id, now);
    let ts = [...game.user.targets];
    if (!ts.length) { const range = reachOf(activity); ts = [nearestEnemy(token, range) ?? frontPoint(token, Math.min(range, 30))]; }
    const from = centerOf(token);
    const bolts = Array.from({ length: countOf(ctx) }, (_, i) => {
      const target = ts[i % ts.length], to = centerOf(target);
      const hit = target.document ? (i === 0 ? isHit(roll, target) : true) : false;
      return { to: hit ? to : missPoint(from, to), hit };
    });
    play(effect, { from, [key]: bolts });
  }, [effect]), { volley: true });   // fires once per roll, not once per target
}
const eldritchVolley = volley("eldritchBlast", "beams", ({ token }) => beamCount(levelOf(token.actor)));
const scorchingRay = volley("scorchingRay", "rays", ({ activity }) => rayCount(castLevelOf(activity)));

/** Misty Step: click where to appear, puff out, puff in, and the token is there. */
const mistyStep = tag(async ({ token }) => {
  const pos = await pickPoint(token, 30, "Misty Step: click where to appear (right-click or Esc to stay).");
  if (!pos) return;
  const { dest, centre } = snappedCentre(token, pos);
  play("mistyStep", { from: centerOf(token), to: centre });
  await sleep(250);
  await token.document.update(dest, { animate: false, teleport: true });
}, ["mistyStep"]);

/** Wall of Force from its template: a dome for a circle, a panel for a line / wall; a dome in front without one. */
const wallOfForce = concentration("wallOfForce", ({ token, results }) => {
  const t = templatesOf(results)[0];
  if (!t) return { at: frontPoint(token, 15), radius: 10, shape: "dome" };
  return ["ray", "line", "wall", "rect"].includes(t.t) ? { at: xy(t), to: templateEnd(t), shape: "panel" } : { at: xy(t), radius: t.distance, shape: "dome" };
});

const stormOfRadiance = concentration("stormOfRadiance", ({ token, results }) => {
  const t = templatesOf(results)[0];
  return { at: t ? xy(t) : centerOf(targetsOr(token, 120)[0] ?? frontPoint(token, 30)), radius: t?.distance || 10 };
});

/** Crashing Tide used without an attack: seawater bursts at its template, or around Marxim. */
const seawater = tag(({ token, results }) => play("seawaterBurst", { at: xy(templatesOf(results)[0] ?? centerOf(token)) }), ["seawaterBurst"]);
/** Yashid's mass heals: whoever the player targeted (else himself). Mass Cure Wounds swells from its template's centre, or from him. */
const healed = token => game.user.targets.size ? [...game.user.targets] : [token];
const massHealingWord = tag(({ token }) => play("massHealingWord", { caster: token, targets: healed(token) }), ["massHealingWord"]);
const massCureWounds = tag(({ token, results }) => {
  const t = templatesOf(results)[0];
  play("massCureWounds", { caster: token, at: t ? xy(t) : centerOf(token), radius: t?.distance || 30, targets: healed(token) });
}, ["massCureWounds"]);

/** A spell aimed from the caster along its template (a cone or a line): { from, to } at the template's far end; without
 *  a template, toward the first target or straight ahead. */
const alongTemplate = (effect, ft) => tag(({ token, results }) => {
  const t = templatesOf(results)[0];
  if (t) return play(effect, { from: xy(t), to: templateEnd(t) });
  const tg = targetsOr(token, ft)[0];
  play(effect, { from: centerOf(token), to: tg ? centerOf(tg) : frontPoint(token, ft) });
}, [effect]);

/** Shield: a ward all round the caster (we can't know who attacked) until the start of their next turn; 12 s outside
 *  combat. */
const shield = tag(({ token }) => play("shield", { token }, { untilTurnOf: token, ttl: 12 }), ["shield"]);

/** Chain Lightning: one bolt that leaps over every target in turn (the first is the primary). */
const chainLightning = tag(({ token }) => {
  const ts = targetsOr(token, 150);
  play("chainLightning", { from: centerOf(token), targets: ts.length ? ts : [frontPoint(token, 30)] });
}, ["chainLightning"]);

/** Wall of Fire from its template: a ring for a circle, a line for a line / wall; a line in front without one. */
const wallOfFire = concentration("wallOfFire", ({ token, results }) => {
  const t = templatesOf(results)[0];
  if (!t) return { at: frontPoint(token, 15), to: frontPoint(token, 45) };
  return t.t === "circle" ? { at: xy(t), radius: t.distance } : { at: xy(t), to: templateEnd(t) };
});

/** Delayed Blast Fireball: the bead hangs at its template while he concentrates and bursts when that ends. */
const delayedBlast = concentration("delayedBlastFireball", ({ token, results }) => {
  const t = templatesOf(results)[0];
  return { from: centerOf(token), at: t ? xy(t) : centerOf(targetsOr(token, 150)[0] ?? frontPoint(token, 30)), radius: t?.distance || 20 };
});

const onTarget = (effect, range) => concentration(effect, ({ token }) => { const t = targetsOr(token, range)[0]; return t ? { target: t } : null; });

export const MOVES = {
  // Fenwick (Fenwick's Festive Fireworks is handled on its own: foundry/fireworks.js)
  "fireball":          { use: atTemplate("fireball", { more: ({ activity }) => ({ element: damageTypeOf(activity) }) }) },
  "wall of force":     { use: wallOfForce },
  "dispel magic":      { use: onTargets("dispelMagic", { range: 120, fallback: true }) },
  "fire bolt":         { attack: projectile("fireBolt") },
  "scorching ray":     { attack: scorchingRay },
  "wall of fire":      { use: wallOfFire },
  "delayed blast fireball": { use: delayedBlast },
  "chain lightning":   { use: chainLightning },
  "prismatic spray":   { use: alongTemplate("prismaticSpray", 60) },
  "shield":            { use: shield },   // exact name only (EXACT): not "Shield of Martyrs", not a shield item
  "silvery barbs":     { use: onTargets("silveryBarbs", { range: 60 }) },
  "globe of invulnerability": { use: aura("globeOfInvulnerability", { radius: 10 }) },
  "pulse wave":        { use: alongTemplate("pulseWave", 30) },
  "gravity sinkhole":  { use: atTemplate("gravitySinkhole", { radius: 20 }) },
  "gravity fissure":   { use: alongTemplate("gravityFissure", 100) },

  // Legoless
  "eldritch blast":    { attack: eldritchVolley },
  "hex":               { use: onTarget("hex", 90) },
  "storm of radiance": { use: stormOfRadiance },
  "lunar rapier":      { attack: weapon("rapier", { impact: "stars" }) },
  "misty step":        { use: mistyStep },
  "suggestion":        { use: onTargets("suggestion", { range: 30 }) },

  // Elandar
  "quarterstaff":      { attack: weapon("staff", { impact: "force", size: 0.8 }) },
  "staff of striking": { attack: weapon("staff", { impact: "force", shake: 4, dizzy: true }) },
  "unarmed strike":    { attack: projectile("unarmedStrike") },
  "flurry of blows":   { use: onTargets("flurryOfBlows", { as: "to", fallback: true }) },
  "step of the wind":  { use: onSelf("stepOfTheWind") },

  // Marxim
  "crashing tide":     { attack: weapon("tide", { impact: "water", shake: 8 }), use: seawater },
  "holy avenger":      { attack: weapon("hammer", { impact: "radiant", shake: 9 }) },
  "radiant filigree":  { attack: weapon("hammer", { impact: "radiant", shake: 9 }) },   // "Warhammer of Radiant Filigree"
  "divine smite":      { use: onTargets("divineSmite", { fallback: true }) },
  "blinding smite":    { use: onTarget("blindingSmite", 5) },   // concentration; a save ends the spell (one target)
  "shining smite":     { use: onTarget("shiningSmite", 5) },
  "aura of purity":    { use: aura("auraOfPurity", { radius: 30 }) },
  "circle of power":   { use: aura("circleOfPower", { radius: 30 }) },

  // Yashid
  "spirit guardians":  { use: aura("spiritGuardians", { radius: 15 }) },
  "guiding bolt":      { attack: projectile("guidingBolt") },
  "sacred flame":      { use: onTargets("sacredFlame", { range: 60, as: "to" }) },
  "mass healing word": { use: massHealingWord },
  "mass cure wounds":  { use: massCureWounds },
  "flame strike":      { use: atTemplate("flameStrike") }
};

/** Keys that only match an item of exactly that name (too common a word to match inside other names). */
const EXACT = new Set(["shield"]);

/** The move for an item: exact name first, then a key the name contains. */
export function moveFor(item) {
  const n = norm(item?.name);
  if (!n) return null;
  if (MOVES[n]) return MOVES[n];
  const key = Object.keys(MOVES).find(k => !EXACT.has(k) && n.includes(k));
  return key ? MOVES[key] : null;
}
