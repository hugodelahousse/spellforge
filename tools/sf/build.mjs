// sf build / release: the Foundry module as dist/spellforge.zip + dist/module.json, and a GitHub release of them.
//
// Cache-busting: Foundry (and Cloudflare in front of it) cache module scripts for hours, so an update could run a mix of
// old and new files. The build stamps every relative import with ?v=<version> and renames the entry script
// (scripts/main-<version>.js), so each release is a fresh set of URLs. Every importer of a file uses the same
// stamped URL, so modules are still shared (one engine).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { root, moduleDir, manifest, usage, EnvError } from './lib.mjs';

export const REPO = 'hugodelahousse/spellforge';
const LATEST = `https://github.com/${REPO}/releases/latest/download/`;

/** Date-based: 2026.12.5.1432 (UTC), so every release sorts after the last. */
export function versionNow(d = new Date()) {
  return `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()}.${d.getUTCHours() * 100 + d.getUTCMinutes()}`;
}

export async function build({ opt, log }) {
  const version = opt.version || versionNow();
  const dist = path.resolve(opt.dir || path.join(root, 'dist'));
  const stage = path.join(dist, 'spellforge');
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  fs.cpSync(moduleDir, stage, { recursive: true, filter: (f) => !path.basename(f).startsWith('.') });

  // stamp relative imports, rename the entry
  const stamp = (src) => src.replace(/((?:import|export)\s[^'"]*?from\s*|import\s*\(\s*|import\s+)(["'])(\.{1,2}\/[^"'?]+\.js)\2/g, (_, a, q, p) => `${a}${q}${p}?v=${version}${q}`);
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  for (const f of walk(path.join(stage, 'scripts'))) if (f.endsWith('.js') && !f.includes(`${path.sep}vendor${path.sep}`)) fs.writeFileSync(f, stamp(fs.readFileSync(f, 'utf8')));
  const entry = `scripts/main-${version}.js`;
  fs.renameSync(path.join(stage, 'scripts/main.js'), path.join(stage, entry));

  const m = { ...manifest(), version, esmodules: [entry], manifest: `${LATEST}module.json`, download: `https://github.com/${REPO}/releases/download/v${version}/spellforge.zip` };
  fs.writeFileSync(path.join(stage, 'module.json'), JSON.stringify(m, null, 2) + '\n');
  fs.writeFileSync(path.join(dist, 'module.json'), JSON.stringify(m, null, 2) + '\n');

  // Foundry wants module.json at the root of the zip
  const zip = path.join(dist, 'spellforge.zip');
  fs.rmSync(zip, { force: true });
  try { execFileSync('zip', ['-qr', '-X', zip, '.'], { cwd: stage }); }
  catch (e) { throw new EnvError(`zip failed: ${e.message.split('\n')[0]}`, 'install zip (apt install zip / it ships with macOS)'); }
  const bytes = fs.statSync(zip).size;
  log(`built spellforge ${version}: ${path.relative(process.cwd(), zip)} (${(bytes / 1024).toFixed(0)} KB) + module.json`);
  return { version, zip, manifest: path.join(dist, 'module.json'), bytes };
}

export async function release({ opt, log }) {
  try { execFileSync('gh', ['auth', 'status'], { stdio: 'ignore' }); }
  catch { usage(`release needs the gh CLI, logged in with push access to ${REPO}`, 'run `gh auth login`, or use `sf build` to only build'); }
  const b = await build({ opt, log });
  const tag = `v${b.version}`;
  const notes = opt.notes || `Install in Foundry with the manifest URL:\n\n${LATEST}module.json`;
  if (opt['dry-run']) { log(`would release ${tag} on ${REPO} with ${b.zip} and ${b.manifest}`); return { ...b, tag, released: false }; }
  execFileSync('gh', ['release', 'create', tag, b.zip, b.manifest, '--repo', REPO, '--title', `Spellforge ${b.version}`, '--notes', notes, '--target', opt.target || 'main'], { stdio: ['ignore', 'ignore', 'inherit'] });
  const url = `https://github.com/${REPO}/releases/tag/${tag}`;
  log(`released ${url}\n  manifest: ${LATEST}module.json`);
  return { ...b, tag, url, released: true };
}
