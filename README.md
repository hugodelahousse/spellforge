# Spellforge

Spells, weapon attacks and abilities in live 3D for [Foundry VTT](https://foundryvtt.com) and the dnd5e system.
Spectral weapons swung through real choreography, fireballs that change with their element, eldritch volleys, auras
that follow concentration, ground marks that sit under the tokens. Everything is drawn live with three.js: no JB2A, no
Sequencer, no other module needed.

It plays automatically when an item is used or attacks, for everyone viewing the scene, and is aware of hits and
misses. Lasting spells (Wall of Force, Spirit Guardians, Hex…) last exactly as long as the caster's concentration.

## Install

In Foundry: **Add-on Modules → Install Module**, paste this manifest URL, install, then enable **Spellforge** in your
world:

```
https://github.com/hugodelahousse/spellforge/releases/latest/download/module.json
```

Requires Foundry v13 or later and dnd5e 5.x. Updates arrive through Foundry's normal module updates.

## What it animates

Items are matched by name (`module/scripts/foundry/moves.js`), so it does nothing for items it doesn't know.

| Item | Effect |
| --- | --- |
| Fireball | an ember shot to the point, then a blast that differs by damage type: fire, cold (frost and snow), thunder (pressure rings, cracks), lightning (forks) |
| Wall of Force | a shimmering dome, or a standing panel along a line template, while concentrating |
| Eldritch Blast | a volley, one beam per cantrip tier, fanned out and punching through the target |
| Hex, Storm of Radiance, Misty Step, Suggestion | a curse mark; a storm of starlight; a teleport in a puff of starlight (click where to appear); a spiral into the mind |
| Unarmed Strike, Flurry of Blows, Step of the Wind | a spectral fist; left-right-left; air tearing around the monk |
| Quarterstaff, Staff of Striking, Lunar Rapier, Holy Avenger, Crashing Tide | spectral weapons, each with three moves and its own impact |
| Divine / Blinding / Shining Smite | a pillar of holy fire; glowing blind eyes; a target shining from its wounds |
| Guiding Bolt, Sacred Flame, Mass Healing Word / Mass Cure Wounds, Spirit Guardians | golden bolts, falling flame, shafts of light, flying books |
| Fenwick's Festive Fireworks (homebrew) | rockets hovering round the caster, thrown to burst over points |

API for macros: `Spellforge.play("fireball", { from, to, element: "cold" })` plays any effect for everyone
(`Spellforge.effects()` lists them), `Spellforge.move("lunar rapier", { token, target, hit: true })` runs an item's
binding without rolling.

## Making effects

```bash
bun install
bun sf serve                       # the lab: every effect's demos as buttons, freeze / step / slow motion
bun sf new moon-beam --kind burst  # a new effect from a template (projectile, burst, target, aura, weapon)
bun sf film fireball:cold          # an effect over time, as one contact sheet
bun sf test                        # every demo played headless: errors, blank effects, leaks, bindings
```

An effect is one file in `module/scripts/effects/` that calls `defineEffect(id, play, { demos })`. The authoring kit
(`module/scripts/engine/kit.js`) has the shapes most effects are made of: particle emitters (`emit.burst`, `cone`,
`sphere`, `gather`, `fall`…), `projectile()`, `area()` for auras and zones, `orbit()`, and `choreo()` for weapon
moves; `engine/meshes.js` has shader meshes (ground decals, fire, rings, lightning, pillars, storm clouds). To fire it
from an item, add a line to `module/scripts/foundry/moves.js` with a binding helper (`weapon`, `projectile`,
`onTargets`, `atTemplate`, `aura`…). `bun sf help` lists every command.

`bun sf serve` listens on `$PORT` / `$HOST` when set, so it runs under portless to open it from other devices:
`portless spellforge --tailscale bun sf serve`.

## Licence

MIT (see [LICENSE](LICENSE)). Bundles three.js (MIT); the fist model comes from Blender Studio's CC0 Human Base
Meshes. See [module/THIRD-PARTY-NOTICES.txt](module/THIRD-PARTY-NOTICES.txt).
