#!/usr/bin/env bun
// Spellforge CLI. `bun sf help` lists the commands, `bun sf help <command>` (or `<command> --help`) documents one.
// The COMMANDS table is the single source of truth: argument parsing, validation and help all come from it.
// Runs on Bun (preferred: `bun sf …`) and on Node 22+ (`node tools/sf.mjs …`).
import { EnvError, UsageError } from './sf/lib.mjs';
import * as views from './sf/views.mjs';
import * as checks from './sf/checks.mjs';
import { serve } from './sf/serve.mjs';
import { build, release } from './sf/build.mjs';
import { newEffect } from './sf/scaffold.mjs';
import { site } from './sf/site.mjs';
import { session, openLab, effectsOf } from './sf/lib.mjs';

const o = (type, arg, help, def) => ({ type, arg, help, def });
const SHOT = {
  size: o('size', 'WxH', 'viewport in CSS pixels'),
  scale: o('number', 'n', 'device pixel ratio'),
  try: o('string', 'js', 'JavaScript run in the lab page before playing (window.lab, globalThis.canvas in scope): try a change without editing'),
  out: o('string', 'file', 'output file', './sf-out/<name>'),
  dir: o('string', 'folder', 'output folder (when --out is not given)', './sf-out'),
};

async function list({ log }) {
  const s = await session();
  try {
    const page = await openLab(s);
    const effects = await effectsOf(page);
    for (const group of new Set(effects.map((e) => e.group))) {
      log(`\n${group}`);
      for (const e of effects.filter((x) => x.group === group))
        log(`  ${e.id.padEnd(20)} ${e.title}${e.lasting ? ' (lasting)' : ''}  · demos: ${e.demos.map((d) => `${d.i} ${d.label}`).join(', ')}`);
    }
    return effects;
  } finally { await s.close(); }
}

const COMMANDS = {
  list: {
    group: 'design', args: '', min: 0, max: 0, run: list,
    summary: 'every effect, by group, with its demos',
    about: 'Loads the lab and lists the registry: effect id, title, whether it is lasting, and its demos (index and label).',
    options: {}, prints: 'one line per effect. --json: [{ id, title, group, lasting, demos: [{ i, label, lasting }] }]',
    examples: ['bun sf list'],
  },
  new: {
    group: 'design', args: '<id>', min: 1, max: 1, run: newEffect,
    summary: 'start a new effect from a template of its kind, registered and ready in the lab',
    about: `Writes module/scripts/effects/<id>.js from a template and imports it in effects/index.js. Kinds:
  projectile  flies from the caster and hits (kit: projectile, emit)
  burst       a blast at a point / template (fx, decal, ring, emit)
  target      lands on a creature and follows it (fx with follow, orbit)
  aura        a lasting zone round the caster while concentrating (kit: area, orbit)
  weapon      a spectral weapon: model + moves (defineWeapon, choreo); plays through the "strike" effect
Then prints the line to add to foundry/moves.js to fire it from an item.`,
    options: { kind: o('enum:projectile,burst,target,aura,weapon', 'kind', 'what kind of effect', 'projectile'), title: o('string', 'text', 'display name', 'from the id'),
      group: o('string', 'name', 'lab group (a character, or a kind)', 'New'), item: o('string', 'name', 'item name for the suggested binding', 'the title, lower-case') },
    prints: 'the file, then the next steps. --json: { file, kind, id, binding }',
    examples: ['bun sf new moon-beam --kind burst --group Legoless', 'bun sf new frost-axe --kind weapon'],
  },
  render: {
    group: 'design', args: '<effect>[:<demo>]', min: 1, max: 1, run: views.render,
    summary: 'one frame of an effect, at an exact time',
    about: `Plays the demo in the lab (headless Chromium, SwiftShader) on a stepped clock and saves the frame --at ms in.
<demo> is a demo index or label (\`bun sf list\`); without one, the effect's first demo.`,
    options: { at: o('number', 'ms', 'time into the effect', '600'), ...SHOT, size: o('size', 'WxH', 'viewport', '960x600'), scale: o('number', 'n', 'device pixel ratio', '2') },
    prints: 'the PNG path. --json: { file, effect, demo, at, pageErrors }',
    examples: ['bun sf render fireball:cold --at 900', 'bun sf render strike:"rapier 2" --at 700'],
  },
  film: {
    group: 'design', args: '<effect>[:<demo>]', min: 1, max: 1, run: views.film,
    summary: 'an effect over time, as one contact sheet of labelled frames',
    about: 'Steps the clock to each of --times and shoots it: the whole effect in one image, each frame exactly at its label.',
    options: { times: o('list', 'ms,ms…', 'frame times', '100,250,400,600,900,1300,1800,2600'), cols: o('number', 'n', 'frames per row', '4'), ...SHOT, size: o('size', 'WxH', 'one frame', '640x400') },
    prints: 'the PNG path. --json: { file, effect, demo, frames, pageErrors }',
    examples: ['bun sf film eldritchBlast:"3 beams"', 'bun sf film divineSmite --times 100,300,350,500,900,1500'],
  },
  clip: {
    group: 'design', args: '<effect>[:<demo>]', min: 1, max: 1, run: views.clip,
    summary: 'a video of an effect (mp4, or an animated WebP with an .webp --out)',
    about: 'Stepped frames at --fps for --duration, encoded with ffmpeg (H.264 .mp4) or img2webp (.webp, plays inline on GitHub).',
    options: { fps: o('number', 'n', 'frames per second', '30'), duration: o('number', 'ms', 'length', '2500'), quality: o('number', '0-1', 'WebP quality (dark gradients like scorch marks block up below ~0.9)', '0.92'), ...SHOT, size: o('size', 'WxH', 'viewport', '800x500') },
    prints: 'the file, frames and size. --json: { file, effect, demo, frames, bytes, pageErrors }',
    examples: ['bun sf clip fireball:fire', 'bun sf clip stormOfRadiance --duration 4000 --out media/storm.webp'],
  },
  test: {
    group: 'verify', args: '[<effect>[:<demo>] …]', min: 0, run: checks.test,
    summary: 'play every demo and check the bindings; fails on errors, blank effects and leaks',
    about: `Source rules: engine/ and effects/ never touch Foundry, and use later() instead of setTimeout (so the lab can
step them). Bindings: every item in foundry/moves.js plays effects that exist, swings weapons that exist, and every
effect has a demo. Then each demo is played on a stepped clock: it fails on any page error, if it draws nothing on any
3D layer, or if it is still running 10 s in (lasting demos: 4 s after end()).`,
    options: { only: o('list', 'id,id…', 'same as listing them as arguments') },
    prints: 'PASS/FAIL per case with its errors, then "N/M passed". Exit 1 if any fails. --json: { ok, passed, total, results: [{ label, ok, errors, coverage?, ms? }] }',
    examples: ['bun sf test', 'bun sf test fireball eldritchBlast:"3 beams"'],
  },
  perf: {
    group: 'verify', args: '[<effect>[:<demo>] …]', min: 0, run: checks.perf,
    summary: 'what each frame of each demo costs (CPU + GPU), against a share of the 60 fps budget',
    about: 'A laptop-sized window at retina density on the real GPU. Steps each demo frame by frame over its whole life and waits for the GPU after each frame, so it times the work, not vsync. Fails a demo whose p95 frame is over --budget (Foundry needs the rest of the 16.7 ms). Numbers vary between machines: compare against a known-cheap effect in the same run.',
    options: { budget: o('number', 'ms', 'max p95 frame cost of the 3D layers', '6'), size: o('size', 'WxH', 'window', '1440x900'), scale: o('number', 'n', 'device pixel ratio', '2') },
    prints: '✓/✗ per demo with median, p95 and max frame cost. Exit 1 if any is over budget. --json: { ok, budget, results }',
    examples: ['bun sf perf stormOfRadiance fireball'],
  },
  build: {
    group: 'ship', args: '', min: 0, max: 0, run: build,
    summary: 'the Foundry module: dist/spellforge.zip + dist/module.json (cache-busted, date version)',
    about: 'Copies module/, stamps every relative import with ?v=<version> and renames the entry to scripts/main-<version>.js (Foundry and Cloudflare cache scripts for hours), points the manifest at this repo\'s releases, and zips it.',
    options: { version: o('string', 'v', 'version', 'date-based, e.g. 2026.12.5.1432'), dir: o('string', 'folder', 'output folder', './dist') },
    prints: 'the zip. --json: { version, zip, manifest, bytes }',
    examples: ['bun sf build'],
  },
  release: {
    group: 'ship', args: '', min: 0, max: 0, run: release,
    summary: 'build, then publish a GitHub release (installs update from releases/latest)',
    about: 'Needs the gh CLI with push access. CI runs this on every push to main (.github/workflows/release.yml), so you rarely run it yourself.\n\n'
      + '--pre: a pre-release for this workspace (branch), to try a build in Foundry before it ships. It lives under its own tag (pre-<branch>) '
      + 'and installs from its own manifest URL; releases/latest skips pre-releases, so no user gets it. Running it again replaces the build in place, '
      + 'and a world that installed it updates to it. Delete it when the branch is merged: gh release delete pre-<branch> --cleanup-tag.',
    options: { notes: o('string', 'text', 'release notes'), target: o('string', 'ref', 'commit or branch the tag points at', 'main'), 'dry-run': o('bool', null, 'build, say what would be released, publish nothing'),
      pre: o('bool', null, 'a pre-release for this workspace, not a release'), name: o('string', 'name', 'the pre-release\'s workspace name', 'the git branch') },
    prints: 'the release URL and manifest URL. --json: { version, tag, url, manifestUrl, released }',
    examples: ['bun sf release --dry-run', 'bun sf release --pre'],
  },
  site: {
    group: 'ship', args: '', min: 0, max: 0, run: site,
    summary: 'the lab as a static site (the online preview, deployed to GitHub Pages by CI)',
    about: 'Writes the lab at the root of --dir and the module beside it, so it runs from any static host. .github/workflows/pages.yml deploys it on push to main.',
    options: { dir: o('string', 'folder', 'output folder', './_site') },
    prints: 'the folder. --json: { dir }',
    examples: ['bun sf site && bunx serve _site'],
  },
  serve: {
    group: 'run', args: '', min: 0, max: 0, run: serve,
    summary: 'the lab locally, uncached, with live reload',
    about: `Serves the lab (every effect's demos as buttons, freeze / step / slow motion) at /lab/ until Ctrl-C; reloads when lab/
or module/ change. Listens on $PORT / $HOST when set, so it runs under portless: \`portless spellforge --tailscale bun sf serve\`.`,
    options: { port: o('number', 'n', 'port', '$PORT or 8812'), host: o('string', 'addr', 'address', '$HOST or 127.0.0.1'), live: o('bool', null, 'live reload (--no-live turns it off)', 'on') },
    prints: 'the URL, then runs until stopped. --json: one line { url, port, live } once it listens',
    examples: ['bun sf serve', 'portless spellforge --tailscale bun sf serve'],
  },
  help: {
    group: 'run', args: '[<command>]', min: 0, max: 1, run: null,
    summary: 'this list, or one command\'s flags, output and examples',
    about: 'Every command also takes --help. `help --json` prints the whole command table as JSON.',
    options: {}, prints: 'help text. --json: the command table', examples: ['bun sf help film'],
  },
};
const GLOBAL = { json: o('bool', null, 'machine-readable: one JSON document on stdout, human text on stderr'), help: o('bool', null, 'this help') };

const optLine = (k, s) => {
  const flag = s.type === 'bool' ? `--${k}` : `--${k} <${s.arg || s.type.replace(/^enum:/, '').replace(/,/g, '|')}>`;
  return `  ${flag.padEnd(26)} ${s.help}${s.def ? ` [default: ${s.def}]` : ''}`;
};
function helpAll() {
  const lines = ['Spellforge: 3D spell and weapon effects for Foundry VTT (dnd5e). Design them in the lab, check them headless, ship the module.',
    '', 'usage: bun sf <command> [arguments] [--flags]        (also: node tools/sf.mjs …)'];
  for (const g of ['design', 'verify', 'ship', 'run']) {
    lines.push('', g);
    for (const [name, c] of Object.entries(COMMANDS)) if (c.group === g) lines.push(`  ${(name + ' ' + c.args).padEnd(36)} ${c.summary}`);
  }
  lines.push('', '<effect> is an effect id (`bun sf list`); <effect>:<demo> picks one of its demos by index or label.',
    'Every command takes --help and --json. Images and clips go to ./sf-out/ unless --out / --dir say otherwise.',
    '', 'exit codes: 0 ok · 1 a check failed (test, perf) · 2 bad usage · 3 missing setup (browser, port, ffmpeg, gh) · 4 unexpected error',
    '', 'bun sf help <command> for its flags, output and examples.');
  return lines.join('\n');
}
function helpOne(name) {
  const c = COMMANDS[name];
  const lines = [`bun sf ${name}${c.args ? ' ' + c.args : ''}${Object.keys(c.options).length ? ' [flags]' : ''}`, '', c.summary + '.', '', c.about, '', 'flags'];
  for (const [k, s] of Object.entries({ ...c.options, ...GLOBAL })) lines.push(optLine(k, s));
  lines.push('', 'prints', '  ' + c.prints, '', 'examples', ...c.examples.map((e) => '  ' + e));
  return lines.join('\n');
}

function parse(name, argv) {
  const spec = { ...COMMANDS[name].options, ...GLOBAL };
  const pos = [], opt = {};
  const bad = (msg) => { throw new UsageError(`${name}: ${msg}`, `see \`bun sf help ${name}\``); };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h') { opt.help = true; continue; }
    if (!a.startsWith('--') || a === '--') { pos.push(a); continue; }
    let [k, v] = a.slice(2).split(/=(.*)/s);
    let neg = false;
    if (!spec[k] && k.startsWith('no-') && spec[k.slice(3)]?.type === 'bool') { k = k.slice(3); neg = true; }
    const s = spec[k];
    if (!s) { const near = Object.keys(spec).find((x) => x.startsWith(k.slice(0, 3))); bad(`unknown flag --${k}${near ? ` (did you mean --${near}?)` : ''}`); }
    if (s.type === 'bool') { if (v != null) bad(`--${k} takes no value`); opt[k] = !neg; continue; }
    if (v == null) {
      if (i + 1 >= argv.length || (argv[i + 1].startsWith('--') && s.type !== 'string')) bad(`--${k} needs a value <${s.arg || s.type}>`);
      v = argv[++i];
    }
    if (s.type === 'number' && !Number.isFinite(+v)) bad(`--${k} must be a number, got "${v}"`);
    if (s.type === 'size' && !/^\d+x\d+$/.test(v)) bad(`--${k} must look like 960x600, got "${v}"`);
    if (s.type.startsWith('enum:') && !s.type.slice(5).split(',').includes(v)) bad(`--${k} must be one of ${s.type.slice(5).split(',').join(', ')}; got "${v}"`);
    opt[k] = v;
  }
  const { min = 0, max = Infinity } = COMMANDS[name];
  if (!opt.help && pos.length < min) bad(`missing ${COMMANDS[name].args}`);
  if (pos.length > max) bad(`unexpected argument${pos.length - max > 1 ? 's' : ''}: ${pos.slice(max).join(' ')}${max ? '' : ' (this command takes none)'}`);
  return { pos, opt };
}

const [first, ...rest] = process.argv.slice(2);
const wantsJson = process.argv.includes('--json');
const emit = (x) => console.log(JSON.stringify(x, null, 2));
let code = 0;
try {
  if (!first || first === '--help' || first === '-h') console.log(helpAll());
  else if (first === 'help' || first === '--json') {
    const { pos, opt } = parse('help', first === 'help' ? rest : process.argv.slice(2));
    if (pos[0] && !COMMANDS[pos[0]]) throw new UsageError(`no command "${pos[0]}"`, 'run `bun sf help` for the list');
    if (opt.json) emit(Object.fromEntries(Object.entries(pos[0] ? { [pos[0]]: COMMANDS[pos[0]] } : COMMANDS).map(([n, { run, group, min, max, ...c }]) => [n, { ...c, options: { ...c.options, ...GLOBAL } }])));
    else console.log(pos[0] ? helpOne(pos[0]) : helpAll());
  } else if (!COMMANDS[first]) {
    const near = Object.keys(COMMANDS).filter((n) => n[0] === first[0]);
    throw new UsageError(`no command "${first}"${near.length ? ` (did you mean ${near.join(' or ')}?)` : ''}`, 'run `bun sf help` for the list');
  } else {
    const { pos, opt } = parse(first, rest);
    if (opt.help) console.log(helpOne(first));
    else {
      const log = opt.json ? (...a) => console.error(...a) : (...a) => console.log(...a);
      const result = await COMMANDS[first].run({ pos, opt, log });
      if (result && typeof result === 'object' && 'exitCode' in result) { code = result.exitCode; delete result.exitCode; }
      if (opt.json && result !== undefined) emit(result);
    }
  }
} catch (e) {
  const known = e instanceof UsageError || e instanceof EnvError;
  code = known ? e.exit : 4;
  const message = known ? e.message : e?.message?.split('\n')[0] || String(e);
  console.error(`sf: ${message}${e.hint ? `\n  → ${e.hint}` : ''}`);
  if (!known && process.env.SF_DEBUG) console.error(e.stack);
  else if (!known) console.error('  (SF_DEBUG=1 for the stack trace)');
  if (wantsJson) emit({ ok: false, error: message, hint: e.hint ?? null, exitCode: code });
}
process.exitCode = code;
