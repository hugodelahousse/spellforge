# Spellforge

Spells, weapon attacks and abilities in live 3D for [Foundry VTT](https://foundryvtt.com) and the dnd5e system.
Everything is drawn live with three.js, on top of the map, for everyone at the table: no JB2A, no Sequencer.
The look is cinematic high fantasy, not cartoon: real light and glow, fine embers and smoke, restrained colour, and
motion with weight.

**[▶ Try every effect in your browser](https://hugodelahousse.github.io/spellforge/)**: the module's real code
running on a stand-in for Foundry's canvas.

<table>
<tr>
<td><img src="media/eldritch-blast.webp" alt="Eldritch Blast: three beams of starlight force punching through a target" width="100%"><br><b>Eldritch Blast</b>: a volley, one beam per cantrip tier</td>
<td><img src="media/fireball.webp" alt="Fireball: a billowing blast leaving charred ground and embers" width="100%"><br><b>Fireball</b>: burns out from inside, leaves scorched ground</td>
<td><img src="media/fireball-thunder.webp" alt="Fireball as thunder: pressure rings and cracked ground" width="100%"><br><b>…as thunder</b>: each damage type its own blast</td>
</tr>
<tr>
<td><img src="media/holy-avenger.webp" alt="A spectral golden warhammer brought down overhead onto a foe" width="100%"><br><b>Spectral weapons</b>: real choreography, three moves each</td>
<td><img src="media/lunar-rapier.webp" alt="A starlight rapier slashing, leaving a trail of stars" width="100%"><br><b>Lunar Rapier</b>: a blade of starlight, a star bursting on the hit</td>
<td><img src="media/spirit-guardians.webp" alt="Glowing books flying in a circle around the caster" width="100%"><br><b>Spirit Guardians</b>: lasts as long as concentration</td>
</tr>
</table>

It plays automatically when an item is used or attacks, aware of hits and misses, for everyone viewing the scene.
Lasting spells (Wall of Force, Spirit Guardians, Hex…) last exactly as long as the caster's concentration. Ground
marks sit under the tokens; light and weapons above them.

## Install

In Foundry: **Add-on Modules → Install Module**, paste this manifest URL, install, then enable **Spellforge** in your
world:

```
https://github.com/hugodelahousse/spellforge/releases/latest/download/module.json
```

Requires Foundry v13 or later and dnd5e 5.x. Updates arrive through Foundry's normal module updates. three.js
loads from the jsDelivr CDN, so clients need internet access.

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
bun sf serve                       # the lab locally (the online preview, with live reload)
bun sf new moon-beam --kind burst  # a new effect from a template (projectile, burst, target, aura, weapon)
bun sf film fireball:cold          # an effect over time, as one contact sheet
bun sf test                        # every demo played headless: errors, blank effects, leaks, bindings
bun sf clip fireball:fire --out media/fireball.webp   # the clips above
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

MIT (see [LICENSE](LICENSE)). Uses three.js (MIT) from its CDN; the fist model comes from Blender Studio's CC0
Human Base Meshes. See [module/THIRD-PARTY-NOTICES.txt](module/THIRD-PARTY-NOTICES.txt).
