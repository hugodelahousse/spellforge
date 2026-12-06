/**
 * Binding helpers: how an item on a sheet fires an effect. moves.js maps item names to these, so wiring a new effect
 * to an item is one line. Each returns a handler for a trigger:
 *
 *   attack handlers  ({ token, target, hit, roll, activity }): once per attack roll, per target (dnd5e.rollAttackV2);
 *                    `target` is a token, or a point in front of the attacker when nobody is in reach (then hit=false)
 *   use handlers     ({ token, activity, results }): when the spell or feature is used (dnd5e.postUseActivity)
 *
 *   weapon(id, opts)             attack: swing spectral weapon `id` (effects/weapons.js) at the target; on a hit the
 *                                impact kind lands. opts: impact, shake, size, dizzy (stars over the target on a hit)
 *   projectile(effect, opts)     attack: an effect taking { from, to, hit, target } that flies from the caster; a miss
 *                                flies past the target
 *   onTargets(effect, opts)      use: play on each target ({ from, target }), or the nearest enemy in `range` ft. opts.as
 *                                renames the key (e.g. "to" for a point), opts.fallback plays in front when nobody's there
 *   atTemplate(effect, opts)     use: play at each placed template ({ from, to, at, radius, ...opts.more(ctx) }), else
 *                                at a target / in front
 *   onSelf(effect, opts)         use: play on the caster ({ token })
 *   aura(effect, opts)           use: a lasting effect around the caster while they concentrate ({ token, radius })
 *   concentration(effect, fn)    use: a lasting effect; fn(ctx) → its data (or null to skip)
 *
 * Every handler lists the effects it plays on `.effects`, so `bun sf test` can check that each binding's effect exists.
 */
import { centerOf, xy, frontPoint, targetsOr, templatesOf, missPoint, sleep } from "./context.js";
import { play } from "./socket.js";
import * as Lasting from "./lasting.js";
import { WEAPONS, moveCount, impactMs } from "../effects/weapons.js";

const tag = (fn, effects, extra = {}) => Object.assign(fn, { effects }, extra);
const moveCounter = {};   // weapon → attacks so far: each attack uses the next of its moves

export function weapon(id, { impact = null, shake = 0, size = 1, dizzy = false } = {}) {
  return tag(({ token, target, hit }) => {
    if (!target) return;
    const from = centerOf(token), to = centerOf(target);
    const aim = Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI + (hit ? 0 : (Math.random() < 0.5 ? -28 : 28));   // a miss swings wide
    const variant = moveCounter[id] = ((moveCounter[id] ?? -1) + 1) % moveCount(id);
    play("strike", { weapon: id, from, to, aim, impact: hit ? impact : null, shake: hit ? shake : 0, impactSize: size, variant });
    if (dizzy && hit && target.document) sleep(impactMs(id, variant) + 150).then(() => play("dizzy", { token: target }));
  }, ["strike", ...(dizzy ? ["dizzy"] : [])], { weapon: id });
}

export function projectile(effect, extra = {}) {
  return tag(({ token, target, hit }) => {
    if (!target) return;
    const from = centerOf(token), to = centerOf(target);
    play(effect, { from, to: hit ? to : missPoint(from, to), hit, target: target.document ? target : null, ...extra });
  }, [effect]);
}

export function onTargets(effect, { range = 5, as = "target", fallback = false, extra = {} } = {}) {
  return tag(({ token }) => {
    const ts = targetsOr(token, range);
    const from = centerOf(token);
    if (!ts.length && fallback) return play(effect, { from, [as]: frontPoint(token, Math.min(range, 30)), ...extra });
    for (const t of ts) play(effect, { from, [as]: as === "target" ? t : centerOf(t), ...extra });
  }, [effect]);
}

export function atTemplate(effect, { range = 150, fallbackFt = 30, radius = null, more = () => ({}) } = {}) {
  return tag(ctx => {
    const { activity, token, results } = ctx;
    const r = radius ?? (Number(activity.target?.template?.size) || 20);
    const spots = templatesOf(results).map(xy);
    if (!spots.length) spots.push(centerOf(targetsOr(token, range)[0] ?? frontPoint(token, fallbackFt)));
    for (const to of spots) play(effect, { from: centerOf(token), to, at: to, radius: r, ...more(ctx) });
  }, [effect]);
}

export function onSelf(effect, extra = {}) {
  return tag(({ token }) => play(effect, { token, ...extra }), [effect]);
}

export function aura(effect, { radius = 15 } = {}) {
  return concentration(effect, ({ activity, token }) => ({ token, radius: Number(activity.target?.template?.size) || radius }));
}

export function concentration(effect, dataFn) {
  return tag(async ctx => {
    const data = await dataFn(ctx);
    if (data) return Lasting.start(ctx.activity, ctx.results, effect, data);
  }, [effect]);
}

/** A handler that is several handlers in a row (e.g. a weapon swing plus a spell flash). */
export const both = (...fns) => tag(async ctx => { for (const f of fns) await f(ctx); }, fns.flatMap(f => f.effects ?? []));

export { WEAPONS };
