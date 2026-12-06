# The authoring kit

Everything an effect is made of, by file. Read the source for the full options; this is the map.

## effects/registry.js

```js
defineEffect("moonBeam", moonBeam, {
  title: "Moonbeam", group: "Legoless",          // the lab lists it under its group (a character, or a kind)
  lasting: true,                                  // play() returns a handle with end()
  demos: [{ label: "on target", args: lab => ({ at: lab.at("target") }) }]   // lab.token(role), lab.at(role, dx, dy), lab.aim(a, b)
});
impact({ kind: "stars" | "force" | "radiant" | "water", at, size })   // a blow landing; defineImpact(kind, fn) adds one
```

## engine/fx.js: the frame of every effect

```js
fx({ at, aim, follow, cap, duration | lasting: true,
  init(ctx) { … },                 // once
  tick(ctx) { … } })               // every frame while running
// ctx: p (particle pool), t (s), dt, fade (1, then 1→0 over 0.7 s after end()), add(mesh, delay),
//      inner / ground / air (move-space groups per layer), mats, geos (disposed for you)
```
One-shots stop ticking after `duration` and end when their particles and meshes are gone. `follow: token` keeps it on
a moving token.

Particles: `p.emit(pos, vel, color, { size, life, drag, gravity, twinkle, star })` for anything that moves or fades;
`p.hold(pos, color, { size, star })` every tick for a light that stays put (glowing eyes, a halo, a lamp). Don't fake a
steady glow by re-emitting points with a tiny `life`: they fade in and out within the frame, so they look half as
bright in films (30 fps) as in Foundry (60 fps).

## engine/kit.js: the common shapes

| helper | for |
| --- | --- |
| `emit.burst(p, { count, at, speed, up, from })` | a flat radial burst (sparks, debris, dust) |
| `emit.cone(p, { dir, spread, speed })` | a spray in one direction (out the back of a hit) |
| `emit.sphere(p, { radius, speed, flatten })` | a shell, out or (negative speed) in |
| `emit.disc(p, { radius, z, vel })` | random points in a disc (motes rising, flames rolling up) |
| `emit.ring(p, { radius, out, swirl, up })` | on a circle's edge (wind, an aura's rim) |
| `emit.gather(p, { to, radius, time })` | converging on a point (a charge-up) |
| `emit.fall(p, { radius, height, speed })` | falling from above (rain, light called down) |
| `emit.flash(p, { at, color, size, life, star })` | one big soft flash |
| `projectile({ from, to, colors, speed, arc, trail, onArrive })` | a bolt with a head and trail; returns flight time |
| `area({ token \| at, radius, decal, edge, lasting, init, tick })` | an aura that follows a token, or a zone; `ctx.R` |
| `orbit(i, n, t, { radius, speed, z, bob })` | where the i-th of n circling things is: `{ pos, heading, phase }` |
| `choreo({ loc, roll, pitch, yaw })` | a weapon pose from keyframes (30 fps) |

Emitter options everywhere: `count` (or `perSec` + `dt` for a steady stream), `colors` (hex or list), `size`, `life`,
`drag`, `gravity`, `twinkle`, `star` (true or a 0–1 chance). A `[min, max]` is drawn at random per particle.

## engine/meshes.js: shader meshes (pass to ctx.add)

- `decal(kind, { size, color, color2, life })` on the ground, under tokens: `sunburst`, `ripples`, `cracks`, `scorch`,
  `embers`, `frost`, `sigil`, `starfield`, `brand`, `script`, `wet`
- `fire({ size, life, colors })` a billowing fireball that burns out from inside
- `ring({ radius, width, life, color, dust })` an expanding shock ring (`dust`: dark, normal-blended)
- `lightning({ from, to, width, branches, jag })` a forked bolt (`jag: 0` = a straight beam)
- `pillar({ radius, height, intensity })` a shaft of light from above; `userData.flicker()`
- `stormClouds({ radius, z, radiant })` a cloud vortex overhead; `userData.flash()`
- `forceSheet({ length, height })`, `groundBand({ length, width })` a standing wall of force and its base

## Weapons (effects/weapons.js)

```js
defineWeapon("frostAxe", { model: "hammer", color: 0x8fd8ff, detail: 0xffffff, reach: 0.85,
  tip: { colors: [0xffffff, 0xbfe8ff], rate: 80, size: [0.04, 0.08], life: [0.3, 0.6], drag: 2, fastOnly: true },
  moves: [MOVE.overheadSmash, MOVE.sweep] });
```
`MOVE` has `overheadSmash`, `sweep`, `uppercut`, `risingSlash`, `lunge`, `downcut`, `twirlStrike`, `jab`,
`overheadCrack`. Attacks rotate through the moves. The "strike" effect plays it; its demos list every weapon's moves.
Bind with `weapon("frostAxe", { impact: "force", shake: 6, dizzy: true })`.

## Elsewhere

- `engine/engine.js`: `later(s, fn)`, `shake(strength, ms)`, `getEngine().model(name)` (a .glb's `{ body, detail }`),
  `clock`
- `engine/materials.js`: `spectralMaterial(color, gain, { edge, core })` (the rim-lit ghost look)
- `engine/math.js`: `sq`, `lerp`, `smooth`, `easeIn`, `easeOut`, `seg` (keyframes), `rand`, `pick`, `rgb`, `pal`,
  `angleDeg`, `distSq`, `pt`, `centerOf`
- `effects/palettes.js`: `STARLIGHT`, `IOUN`, `ELEMENT[damageType]`

## Bindings (foundry/bindings.js, used in foundry/moves.js)

| helper | trigger | plays |
| --- | --- | --- |
| `weapon(id, { impact, shake, size, dizzy })` | attack | the spectral weapon at each target |
| `projectile(effect)` | attack | `{ from, to, hit, target }`; a miss flies past |
| `onTargets(effect, { range, as, fallback })` | use | `{ from, target }` per target (or nearest enemy) |
| `atTemplate(effect, { more })` | use | `{ from, to, at, radius }` per placed template |
| `onSelf(effect)` | use | `{ token }` |
| `aura(effect, { radius })` | use | lasting `{ token, radius }` while concentrating |
| `concentration(effect, ctx => data)` | use | lasting, any data |
