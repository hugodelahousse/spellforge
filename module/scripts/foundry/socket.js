/**
 * Every effect plays on every client viewing the scene: play(effect, data) runs it here and sends it over the module
 * socket. Tokens travel as { tokenId } and become the live token on each client, so effects follow it as it moves.
 */
import { EFFECTS } from "../effects/registry.js";
import { MODULE, xy } from "./context.js";

export const SOCKET = `module.${MODULE}`;
const listeners = new Map();   // effect → [fn(data)]: bookkeeping to do on every client when it plays

/** A token (placeable or document) → { tokenId }; anything else (points, numbers, strings, plain objects) as is. */
export const ref = v => v?.document ? { tokenId: v.id } : v?.documentName === "Token" ? { tokenId: v.id } : v;
const deref = v => v?.tokenId ? canvas.tokens.get(v.tokenId) ?? null : v;
/** Every token in `data` (or in an array in it) → { tokenId }. */
export const refAll = data => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, Array.isArray(v) ? v.map(ref) : ref(v)]));

/**
 * Play `effect` (an id from the registry) for everyone. data: what the effect takes (tokens may be passed as
 * placeables). ttl: end a lasting effect after that many seconds. untilTurnOf: a token; end the lasting effect when
 * its next turn starts in the combat ("until the start of your next turn"), or after `ttl` outside combat.
 */
export function play(effect, data = {}, { ttl = 0, untilTurnOf = null } = {}) {
  if (!EFFECTS.has(effect)) throw new Error(`${MODULE} | no effect "${effect}"`);
  const msg = { effect, data: refAll(data), ttl, untilTurn: untilTurnOf?.id ?? null, scene: canvas.scene?.id };
  game.socket.emit(SOCKET, msg);
  return receive(msg);
}

/** Do `fn(data)` on every client whenever `effect` plays (before it plays). */
export const onPlay = (effect, fn) => listeners.set(effect, [...(listeners.get(effect) ?? []), fn]);

/** Run an effect on this client only (tokens already resolved, or { tokenId } refs). Returns its handle, if any. */
export function playLocal(effect, data, ttl = 0) {
  const E = EFFECTS.get(effect);
  if (!E) return null;
  const args = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, Array.isArray(v) ? v.map(deref).filter(Boolean) : deref(v)]));
  if (Object.entries(data).some(([k, v]) => v?.tokenId && !args[k])) return null;   // its token isn't on this scene
  for (const fn of listeners.get(effect) ?? []) fn(args, data);
  const handle = E.play(args);
  if (ttl && handle?.end) setTimeout(() => handle.end(), ttl * 1000);
  return handle;
}

export function receive(msg) {
  if (!canvas.ready || msg.scene !== canvas.scene?.id) return null;
  try {
    const inCombat = msg.untilTurn && game.combat?.combatants.some(c => c.tokenId === msg.untilTurn);
    const handle = playLocal(msg.effect, msg.data, inCombat ? 0 : msg.ttl);
    if (inCombat && handle?.end) untilTurn.push({ tokenId: msg.untilTurn, handle });
    return handle;
  }
  catch (err) { console.error(`${MODULE} | effect ${msg.effect} failed`, err); return null; }
}

/** Lasting effects that end when a token's next turn starts (play's untilTurnOf), on this client. */
let untilTurn = [];
/** The combat moved on: end those whose token's turn it now is (or all of them when the combat is gone). */
export function turnChanged(combat = null) {
  const now = combat?.combatant?.tokenId;
  untilTurn = untilTurn.filter(({ tokenId, handle }) => {
    if (combat && tokenId !== now) return true;
    handle.end(); return false;
  });
}

export const listen = () => game.socket.on(SOCKET, receive);
export { xy };
