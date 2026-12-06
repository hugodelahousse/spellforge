---
name: foundry-testing
description: Install a Spellforge build in a real Foundry VTT world and try effects there (drive the browser, use items, record clips), without touching anything you shouldn't. Use when the user asks to test in Foundry, deploy to their test server, check an effect "at the table", or record a demo from a live world.
---

# Testing in Foundry

The lab (`bun sf serve`, `bun sf test`) covers how effects look. Foundry adds what the lab can't: dnd5e's hooks,
templates, targeting, concentration, the socket to other clients, and caching. Test there before telling the user a
binding or a lasting spell works.

## Where

The server, world and logins are the user's: read them from `.env.local` (gitignored), never from the repo, and never
write them into a committed file, a commit message or a PR:

```
FOUNDRY_URL=https://…        # the server
FOUNDRY_WORLD=…              # the world id to launch
FOUNDRY_USER=Gamemaster      # the user to join as
FOUNDRY_PASSWORD=…           # that user's password (often empty on a test world)
```

If `.env.local` is missing, ask the user for these. Only use worlds the user has said are theirs to test in; a
world run by another GM is off limits (don't install, enable or change anything there).

## Getting a build there

Release builds install from the manifest
`https://github.com/hugodelahousse/spellforge/releases/latest/download/module.json`. `bun sf release` goes to every
user: only with the user's say-so. For a build that isn't released, publish this workspace's pre-release:
`bun sf release --pre` (tag `pre-<branch>`, never "latest", so no user gets it; the user has allowed this without
asking). Install the manifest URL it prints; running it again replaces the build, and the world updates to it. Delete
it once the branch is merged (`gh release delete pre-<branch> --cleanup-tag`).

Drive the browser (Playwright, or the preview tools) on `FOUNDRY_URL`. From a game page, the flow is:

1. **Back to setup:** `game.shutDown()` (as GM), then wait for a URL containing `/setup`. Run it without awaiting the
   result: the page navigates away mid-call.
2. **Install or update:** on `/setup`,
   `fetch('/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'installPackage', type: 'module', manifest }) })`.
   Foundry skips a manifest whose version it already has: releases are date-versioned, so a new one always installs.
3. **Launch:** same endpoint, `{ action: 'launchWorld', world: FOUNDRY_WORLD }`, then go to `/join`.
4. **Join:** `/join` has a `select[name=userId]` (v14; `userid` on older versions); post
   `{ action: 'join', userId, password }` to `/join` (a 401 `ErrorUserDoesNotExist` means the key name is wrong),
   then load `/game`.
5. **Enable once per world:** `game.settings.set('core', 'moduleConfiguration', { ...game.settings.get('core', 'moduleConfiguration'), spellforge: true })`, then reload.
   If an older module plays the same effects (`sacador-fx`), disable it in the same call so nothing plays twice.

Check it loaded: `game.modules.get('spellforge').version`, `Spellforge.effects()`, no `spellforge |` errors in the
console. Browsers cache module scripts: after an update, reload; the build's versioned script names make that enough.

## Trying effects

- `Spellforge.play(effect, data)` plays any effect for everyone without rolling, e.g.
  `Spellforge.play("eldritchBlast", { from: a.center, beams: [{ to: b.center, hit: true }] })`.
- `Spellforge.move("lunar rapier", { token, target, hit: true })` runs an item's binding.
- To test the real trigger, use the item from its actor (`item.system.activities.contents[0].use()`), with targets set
  (`token.setTarget(true, { releaseOthers: false })`). Close any dialog it opens; a pending dialog blocks everything after.
- Attacks: `activity.rollAttack({}, { configure: false }, { create: false })` fires `dnd5e.rollAttackV2` like a real roll.
- A spell with a template (Spirit Guardians, Fireball…) waits in `use()` for the user to place it, so a scripted
  `use()` never returns and `dnd5e.postUseActivity` never fires. Don't await it: press Escape to cancel the placement,
  then call the binding yourself with the real context, e.g.
  `Spellforge.move("spirit guardians", { activity, token, results: { effects: [concentrationEffect] } })`.
- Lasting spells: check the flag lands (`concentration.getFlag("spellforge", "lasting")`), the effect runs, and it ends
  when concentration does (delete the concentration effect, which also cleans up after your test).
- Don't take control of player-owned tokens or move tokens the user cares about; put test tokens on a test scene.
- Don't aim attacks at friendly NPCs the user likes (see the effect-designer lessons).
- Keep each browser evaluate under ~15 s; long waits time out. Wait in a loop of short calls instead.

## Recording

Record the browser (preview recording, or Playwright video), pan the canvas to frame the action, and trim with
ffmpeg. Show the user the clip, not a description of it.
