# Spellforge

A Foundry VTT module (dnd5e) that plays spells, weapon attacks and abilities as live 3D effects (three.js), plus a lab
to design them in and a CLI (`bun sf`) to preview, test and release them. `bun sf help <command>` documents each
command.

**Designing, changing or previewing an effect:** use the `effect-designer` skill (`.claude/skills/effect-designer/`).
It holds the workflow, the authoring kit, and the lessons from every effect so far.
**Trying it in a real Foundry world:** use the `foundry-testing` skill.

## Layout

```
module/                    the Foundry module, shipped as-is (module.json, assets/models/*.glb, scripts/)
  scripts/engine/          the 3D engine and the authoring kit. No Foundry: runs in the lab too. three.js comes from
                           a CDN (engine/three.js), never bundled
  scripts/effects/         one file per effect (or per small family), each registering itself with defineEffect()
  scripts/foundry/         everything that touches Foundry or dnd5e: hooks glue, socket, concentration, item bindings
  scripts/main.js          the entry: hooks and the public API (globalThis.Spellforge)
lab/                       a fake Foundry canvas that plays every effect's demos (bun sf serve)
tools/sf.mjs, tools/sf/    the CLI
tools/blender/             the scripts that make assets/models/*.glb
```

## Invariants

- **engine/ and effects/ never touch Foundry** (`game`, `Hooks`, `ui`, `CONST`). They take plain data: canvas points,
  token-likes (`{ x, y, w, h, visible }`), numbers, strings. Foundry lookups live in `foundry/`. `bun sf test` checks.
- **Delays use `later()` from engine.js, never `setTimeout`**, so the lab can freeze and step them. `bun sf test` checks.
- **Every effect has at least one demo** (`defineEffect(id, play, { demos })`); the lab, `film` and `test` play them.
- **Every effect is its own design**: its own shape, motion and what it leaves behind, never a recoloured copy of
  another. See the effect-designer skill.
- **The look is cinematic, never cartoon**: real light, fine layered detail, restrained colour, motion with weight.
  See "The bar" in the effect-designer skill.
- **Every item binding plays effects that exist** (foundry/moves.js; `bun sf test` checks).
- **Verify with the harness, not by guessing.** `bun sf render`, `film` and `test` run the real module code headless.
  When a bug shows up in Foundry that the lab didn't show, also close the gap in `bun sf test` (tools/sf/checks.mjs).
- **Pushing to `main` releases** the module to every user (`.github/workflows/release.yml`). Work on a branch; push or
  merge to `main` only when the user says so.
- `bun sf test` must pass before a commit that touches `module/`, `lab/` or `tools/`.
- **Never commit a Foundry server URL, invite link, password or token.** Testing against a live world reads them from
  `.env.local` (gitignored); see the foundry-testing skill.
- Edit files with your editing tools, not ad-hoc python or sed scripts.

## Releases

`bun sf build` makes `dist/spellforge.zip` + `dist/module.json` (date version, cache-busted script URLs).
`bun sf release` publishes them as a GitHub release; CI does this on push to `main` (after `bun sf test` passes).
The lab is also the online preview: `bun sf site` builds it, and `.github/workflows/pages.yml` deploys it to
https://hugodelahousse.github.io/spellforge/ on push to `main`. The README's clips are `bun sf clip … --out media/<name>.webp`. Foundry installs from
`https://github.com/hugodelahousse/spellforge/releases/latest/download/module.json`, so every release reaches it as an
update.
