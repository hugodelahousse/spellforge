/**
 * Spellforge: spells, weapons and abilities in live 3D for Foundry VTT + dnd5e. No JB2A, no Sequencer.
 *
 * An item used or attacked with on a sheet fires the effect bound to its name (foundry/moves.js) on the user's client,
 * which broadcasts it so every client viewing the scene plays it. Lasting spells ride on the caster's concentration
 * effect (foundry/lasting.js); Fenwick's hovering fireworks follow the spell's uses (foundry/fireworks.js).
 *
 * Layout: engine/ (the 3D engine and authoring kit, no Foundry), effects/ (one file per effect, each registering itself
 * with lab demos), foundry/ (everything that touches Foundry or dnd5e).
 */
import "./foundry/ground.js";
import "./effects/index.js";
import { preload, teardown } from "./engine/engine.js";
import { EFFECTS } from "./effects/registry.js";
import { WEAPONS } from "./effects/weapons.js";
import { MODULE, log, norm, tokenFor, targets, isHit, reachOf, nearestEnemy, frontPoint } from "./foundry/context.js";
import { play, listen, turnChanged } from "./foundry/socket.js";
import { MOVES, moveFor } from "./foundry/moves.js";
import * as Lasting from "./foundry/lasting.js";
import * as Fireworks from "./foundry/fireworks.js";

async function run(fn, ctx) {
  try { await fn(ctx); }
  catch (err) { console.error(`${MODULE} | effect failed for ${ctx.activity?.item?.name}`, err); }
}

Hooks.once("ready", () => {
  listen();
  try { preload([...new Set(Object.values(WEAPONS).map(w => w.model)), "rocket", "fist_real"]); }
  catch (err) { console.error(`${MODULE} | preload failed`, err); }
  log("ready");
});

// Fireworks and lasting spells follow the world's state on every client
for (const hook of ["updateItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect", "createToken", "deleteToken", "updateActor"])
  Hooks.on(hook, () => { Fireworks.schedule(); Lasting.schedule(); });
Hooks.on("canvasReady", () => { Fireworks.reconcile(); Lasting.reconcile(); });
Hooks.on("canvasTearDown", () => { Lasting.reset(); Fireworks.reset(); turnChanged(); teardown(); });
// "until the start of your next turn" (Shield): ends when the combat reaches that token, or when the combat ends
Hooks.on("updateCombat", (combat, change) => { if ("turn" in change || "round" in change) turnChanged(combat); });
Hooks.on("deleteCombat", () => turnChanged());

// Spells and features: when used
Hooks.on("dnd5e.postUseActivity", (activity, usageConfig, results) => {
  const item = activity?.item, token = tokenFor(item?.actor);
  if (!token) return;
  if (norm(item.name) === Fireworks.NAME) return void run(Fireworks.onUse, { activity, token, results });
  const move = moveFor(item);
  if (move?.use && !(move.attack && activity.type === "attack")) run(move.use, { activity, token, results });
});

// Weapons and attack spells: per attack roll, toward each target, hit/miss aware
Hooks.on("dnd5e.rollAttackV2", (rolls, data) => {
  const activity = data?.subject, item = activity?.item, move = moveFor(item);
  if (!move?.attack) return;
  const token = tokenFor(item.actor);
  if (!token) return;
  const roll = rolls?.[0], ctx = { activity, token, roll };
  if (move.attack.volley) return void run(move.attack, ctx);
  const tgts = targets();
  if (tgts.length) { for (const target of tgts) run(move.attack, { ...ctx, target, hit: isHit(roll, target) }); return; }
  // no declared target: the nearest enemy in reach / range, else a swing at a point in front (shown as a miss)
  const range = reachOf(activity), enemy = nearestEnemy(token, range);
  run(move.attack, enemy ? { ...ctx, target: enemy, hit: isHit(roll, enemy) } : { ...ctx, target: frontPoint(token, Math.min(range, 30)), hit: false });
});

/** The public API: game.modules.get("spellforge").api, or globalThis.Spellforge. */
const api = {
  /** Effect ids you can play. */
  effects: () => [...EFFECTS.keys()],
  /** Item names that fire something. */
  moves: () => Object.keys(MOVES),
  /** Play an effect for everyone without rolling: Spellforge.play("fireball", { from, to, element: "cold" }). Tokens may be placeables. */
  play: (effect, data, opts) => play(effect, data, opts),
  /** Run an item's move without rolling (previews): Spellforge.move("lunar rapier", { token, target, hit: true }). */
  move: (name, ctx) => { const m = MOVES[norm(name)]; return (m?.attack ?? m?.use)?.(ctx); },
  /** Throw one of Fenwick's hovering fireworks at a point (no roll, nothing spent). */
  previewThrow: (token, to) => Fireworks.previewThrow(token, to),
  resync: () => { Fireworks.reconcile(); Lasting.reset(); Lasting.reconcile(); }
};
globalThis.Spellforge = api;
Hooks.once("init", () => { const mod = game.modules.get(MODULE); if (mod) mod.api = api; });
