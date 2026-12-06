---
name: effect-designer
description: Design, build and preview Spellforge's 3D effects (spells, weapon attacks, melee, auras, impacts) for Foundry VTT, using the authoring kit, the lab and the `bun sf` CLI, then bind them to items. Use when the user asks to add, change, fix, animate, tune or preview an effect, a weapon, a spell look, or "make <spell> look like …".
---

# Effect designer

You build effects for **Spellforge**: live three.js effects that the module plays in Foundry when an item is used.
An effect is a function of plain data (canvas points, token-likes, numbers) registered with `defineEffect`, so the
same code runs in Foundry, in the lab, and headless in `bun sf`.

## The bar (read before designing)

The user rejected every draft that broke one of these; the evidence is in
[references/lessons.md](references/lessons.md). Read it before your first effect.

- **Cinematic, not cartoon.** The register is high-budget fantasy: film VFX, a AAA game's spell work, a painted
  book cover. Never a kids' cartoon or a mobile game. Concretely:
  - *Light behaves like light.* White-hot cores fall off into colour, glow blooms, light spills onto the ground. No
    flat fills, outlines or cel shading.
  - *Fine and layered.* Detail at several scales (embers, filaments, dust, smoke, heat shimmer) over a few chunky
    shapes.
  - *Restrained colour.* One or two hues, a hot core and dark smoke. Saturation is the accent, not the whole effect.
    Rainbows only when the spell is about them (fireworks).
  - *Motion with mass.* Anticipation, inertia, drag, settling. No bouncy squash-and-stretch, wobble or overshoot pops.
  - *Crafted forms.* Real models and runes, with no icon shapes like five-point stars, hearts, swirls or comic "pow" bursts.
    The rejected cartoon fist is the cautionary tale.
  - *Test:* would it sit in a fantasy film's trailer? If it would sit in a Saturday-morning cartoon, rework it.
- **Its own design, never a recolour.** Before writing code, write one line on what makes this effect unlike the
  others: its shape, its motion (orbit, implode, fall, spread, linger), and what it leaves behind (a ground mark, a
  glow on the target). A flash + radial burst in a new colour is not an effect.
- **From the table.** Ground the look in how the table describes it (the user's words, the campaign record, the
  character). When nothing was said, say so and propose, rather than inventing lore.
- **Live 3D, spectral.** Real-time three.js, not sprites or pre-rendered clips. Weapons are glowing ghost models with
  afterimages, swung through real choreography, landing on the target.
- **Weight and timing.** Wind-ups, a beat on contact (shake, flash), and an aftermath that lingers and fades. Hammers
  strike overhead; fast things leave trails.
- **Readable on the map.** Ground marks under the tokens, light above them; nothing hides who's who for long.
- **Show, then ask.** Contact sheets and clips you've looked at yourself, and the lab for the user to play with.

## The tool

```bash
bun sf list                                   # every effect and its demos
bun sf new <id> --kind projectile|burst|target|aura|weapon [--group <character>]   # a working skeleton, registered
bun sf serve                                  # the lab (live reload): buttons for every demo, freeze / step / slow-mo
bun sf render <effect>[:<demo>] --at 600      # one exact moment (PNG)
bun sf film <effect>[:<demo>] [--times 100,300,600,1200]   # the effect over time: one contact sheet
bun sf clip <effect>[:<demo>] [--out x.webp]  # a video (mp4, or animated WebP)
bun sf test [<effect> …]                      # play demos headless: errors, blank, leaks; bindings; source rules
bun sf perf [<effect> …]                      # CPU+GPU cost per frame, p95 ≤ 6 ms
```

`<demo>` is an index or a label (`fireball:cold`, `strike:"rapier 2"`). Images go to `./sf-out/`. Films and renders
run on a stepped clock: each frame is exactly the moment on its label. Every call launches a browser (~3 s): batch.
**Look at every image yourself** (Read the PNG) before showing it or calling something done. Exit codes: 1 a check
failed, 2 bad usage, 3 missing setup (`bunx playwright install chromium`).

Give the user the lab to play with: run `bun sf serve` in the background (it listens on `$PORT` / `$HOST`, so it runs
under portless: `portless spellforge --tailscale bun sf serve`, then give both URLs from `portless list`). Stop it
when you're done. Link straight to what you built: `<url>/lab/#<effect>:<demo label>` opens the lab and plays it. The lab
is searchable and filters by group, and `?` lists its keys.

## Workflow

1. **Brief.** What the table said, who uses it, how it's triggered (attack roll per target? on use? concentration?).
   Write the one line that makes it distinct.
2. **Scaffold.** `bun sf new <id> --kind …` (or extend an existing family's file). Add demos for each variant that
   matters (hit and miss, each element, each weapon move) using the lab roles `caster`, `foe` (adjacent: melee), `target`, `target2` (at
   range), `ally`, `ally2`.
3. **Build** with the kit ([references/kit.md](references/kit.md)). Iterate with `film` until it reads well at a glance,
   then `clip` for motion.
4. **Bind** it to the item in `module/scripts/foundry/moves.js` with a helper from `foundry/bindings.js`
   (`weapon`, `projectile`, `onTargets`, `atTemplate`, `onSelf`, `aura`, `concentration`), or a custom handler tagged
   with `.effects`.
5. **Check.** `bun sf test` passes; `bun sf perf <effect>` stays within budget (p95 ≤ 6 ms per frame; today's effects sit at 1.5–3.5 ms). Anything with lots of particles, big additive quads or a full-screen pass: run it. Not in CI: the runners have no GPU.
6. **Show** the film/clip and the lab link; then, if they want it at the table, the foundry-testing skill.

## Rules of the code

- engine/ and effects/ never touch Foundry globals; use `later(seconds, fn)` (engine.js), never `setTimeout`.
- Units in an effect are move space: 1 = one grid square, origin at the effect, +x toward its aim, +z up. Feet → `sq(ft)`.
- Lasting effects return a handle with `end()`; `fx({ lasting: true })` and `area()` do this, and fade over 0.7 s.
- Dispose what you create: add meshes with `ctx.add(mesh)`; push extra materials / geometries to `ctx.mats` / `ctx.geos`.
- A new model: `tools/blender/models.py` (add a `build_<name>` and export to `module/assets/models/<name>.glb`).
- three.js comes from jsDelivr through `engine/three.js` (all of it: import what you need from there). Don't vendor it.

## After the user reacts

Record what they kept and what they rejected, with their words, in [references/lessons.md](references/lessons.md).
That file is how the next effect starts closer to what they want.
