# Lessons

What the user kept and rejected, with their words where we have them. Newest last. Add to it after every round of
feedback.

## Medium

- **2D sprites: rejected** ("terrible"). Swings looked too fast and simple next to JB2A.
- **Pre-rendered spectral clips (Blender → webm): rejected**: the user wanted live 3D, which "opens up more
  possibilities". Everything is now live three.js.
- **Live 3D spectral weapons: kept.** Glowing ghost models, rim-lit, with afterimages while they move fast.

## Effects in general

- **Art direction: prestigious, cinematic, not cartoony** (the user's words: "prestigious rather than cartoony").
  Think film VFX or a AAA game's spells: real light, fine layered detail, restrained colour, motion with weight. The
  sculpted cartoon fist was rejected for exactly this. The full brief is under "The bar" in SKILL.md.

- **"the impacts are def all similar. stop with just reskinning shit."** Every effect needs its own primitives and
  motion grammar, tied to how the table described it. Before building, write the one line on what makes it unlike
  the others; review side by side.
- Wind-up, contact, aftermath: hammers should **strike overhead, not swing** ("hammers should STRIKE").
- Ground marks go **under** the tokens (the ground layer), light above them.
- Wall of Force is invisible by the rules; shown as a **shimmering purple** barrier (dome or panel) by choice.

## By character

- **Legoless** (warlock): her palette is the night sky / starlight, not lightning. Lunar Rapier: shiny silver, a blade
  of starlight leaving a trail of stars; on a hit "a star races around it, and explodes at the face". Eldritch Blast
  **should be a strong blast, and shoots 3 beams at her level** (one per cantrip tier, as a volley).
- **Elandar** (monk): no coloured ki on record; his hits are sound and feel ("crack", "crunch"). Unarmed strike =
  **spectral fist** (a ghostly realistic hand). Rejected: a sculpted cartoon fist ("a foot", "bad") and a solid
  realistic fist.
- **Marxim** (paladin): Holy Avenger is silver and gold and hums, runes glowing yellow-gold. Crashing Tide stays the
  intricate two-handed hammer with a seawater head (the user's reference wins over the record's water-on-a-rod).
- **Yashid** (cleric of Ioun): "the yellow light of Ioun". Spirit Guardians = **his books flying around him**.
- **Fenwick** (wizard): Fireball stays fire by default (he changes element at the table by saying so). Festive
  Fireworks: purple-leaning, but multicoloured bursts.

- **Fenwick's spell batch** (Dec 2026, first pass on 12 spells; the table had described none of them):
  - Kept on first look: Chain Lightning, Delayed Blast Fireball, Gravity Sinkhole and Fissure, Silvery Barbs (once
    the d20 was big enough to read at map zoom: a joke that's too small to see is lost).
  - **Shield:** "we won't really know where we're blocking from", and it lasts until his next turn. So no
    directional pane: a ward all round him, lasting, ended at the start of his next turn.
  - **Globe of Invulnerability:** the lattice should be faintly visible and pulsing; "remove a bit of the soap bubble
    effect" (no rainbow film, no specular highlight blob).
  - **Fire Bolt** "lasts too long": a cantrip's aftermath is short (about a second).
  - **Scorching Ray** has more rays when upcast: one cast plays the whole volley.
  - **Pulse Wave:** "edges a bit too clear cut, and the arcs a bit too clean". Break up geometric shapes with noise,
    ragged crests and soft falloff.
  - **Wall of Fire:** show the damaging side, and "fix the edge" (no hard or clipped edges).
- **Get the rules right in the look:** the duration (until next turn, concentration), which side hurts, upcast
  counts. The user notices when an effect contradicts how the spell plays.

## Demos and tests

- Never aim demos at a friendly NPC the user likes (in their world: Queen Clara). The lab's roles are generic: aim at
  `target` / `target2`.
