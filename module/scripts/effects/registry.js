/**
 * The effect registry: every effect declares itself here, with its lab demos, so the lab, the CLI (`bun sf`) and
 * Foundry all see the same list.
 *
 *   defineEffect("fireball", play, { title, group, lasting, demos })
 *     play(data)   runs the effect on this client from plain data (canvas points, token-likes, numbers, strings);
 *                  lasting effects return a handle with end()
 *     group        where the lab lists it (a character, or a kind: "Weapons", "Impacts")
 *     demos        [{ label, args: lab => data, lasting? }] (or a function returning them): how the lab (and `bun sf film/test`) plays it. `lab` gives
 *                  lab.token(role) (a token-like) and lab.at(role, dx, dy) (a canvas point, dx/dy in squares) for the
 *                  roles caster, foe (adjacent: melee), target, target2 (at range), ally, ally2. Every effect needs at least one demo: `bun sf test`
 *                  plays them all.
 *
 *   defineImpact("stars", fn)  a kind of blow landing (weapon strikes and spells call impact({ kind, at, size }))
 */
export const EFFECTS = new Map();

export function defineEffect(id, play, { title = id, group = "Other", lasting = false, demos = [] } = {}) {
  if (EFFECTS.has(id)) throw new Error(`effect "${id}" is defined twice`);
  const entry = { id, play, title, group, lasting };
  Object.defineProperty(entry, "demos", { enumerable: true, get: () => typeof demos === "function" ? demos() : demos });   // a function: built when asked
  EFFECTS.set(id, entry);
  return play;
}

export const IMPACTS = new Map();
export function defineImpact(kind, fn) { IMPACTS.set(kind, fn); return fn; }
/** A blow landing at `at` (canvas point); size scales it (1 = a weapon blow). */
export function impact({ kind, at, size = 1 }) {
  const fn = IMPACTS.get(kind);
  if (!fn) throw new Error(`unknown impact "${kind}" (one of ${[...IMPACTS.keys()].join(", ")})`);
  return fn({ at, size });
}
