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
  for (const f of walk(path.join(stage, 'scripts'))) if (f.endsWith('.js')) fs.writeFileSync(f, stamp(fs.readFileSync(f, 'utf8')));
  const entry = `scripts/main-${version}.js`;
  fs.renameSync(path.join(stage, 'scripts/main.js'), path.join(stage, entry));

  // a release: updates come from releases/latest. A workspace pre-release (opt.preTag): everything from its own tag.
  const own = opt.preTag ? `https://github.com/${REPO}/releases/download/${opt.preTag}/` : null;
  const m = { ...manifest(), version, esmodules: [entry], manifest: own ? `${own}module.json` : `${LATEST}module.json`,
    download: own ? `${own}spellforge.zip` : `https://github.com/${REPO}/releases/download/v${version}/spellforge.zip` };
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
  if (opt.pre) return preRelease({ opt, log });
  const b = await build({ opt, log });
  const tag = `v${b.version}`;
  const notes = opt.notes || `Install in Foundry with the manifest URL:\n\n${LATEST}module.json`;
  if (opt['dry-run']) { log(`would release ${tag} on ${REPO} with ${b.zip} and ${b.manifest}`); return { ...b, tag, released: false }; }
  execFileSync('gh', ['release', 'create', tag, b.zip, b.manifest, '--repo', REPO, '--title', `Spellforge ${b.version}`, '--notes', notes, '--target', opt.target || 'main'], { stdio: ['ignore', 'ignore', 'inherit'] });
  const url = `https://github.com/${REPO}/releases/tag/${tag}`;
  log(`released ${url}\n  manifest: ${LATEST}module.json`);
  return { ...b, tag, url, released: true };
}

/** A workspace's pre-release: tag pre-<branch>, its own manifest URL, replaced in place on every run (see `sf help release`). */
async function preRelease({ opt, log }) {
  const branch = opt.name || execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const slug = branch.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '');
  if (!slug || slug === 'head') usage('can\'t name the pre-release from a detached HEAD', 'pass --name <workspace>');
  if (slug === 'main') usage('main ships real releases', 'run it from a branch, or pass --name <workspace>');
  const tag = `pre-${slug}`;
  const b = await build({ opt: { ...opt, preTag: tag }, log });
  const manifestUrl = `https://github.com/${REPO}/releases/download/${tag}/module.json`, url = `https://github.com/${REPO}/releases/tag/${tag}`;
  if (opt['dry-run']) { log(`would pre-release ${b.version} as ${tag} on ${REPO}\n  manifest: ${manifestUrl}`); return { ...b, tag, url, manifestUrl, released: false }; }
  const gh = (...a) => execFileSync('gh', [...a, '--repo', REPO], { stdio: ['ignore', 'ignore', 'inherit'] });
  let exists = true;
  try { execFileSync('gh', ['release', 'view', tag, '--repo', REPO], { stdio: 'ignore' }); } catch { exists = false; }
  const notes = opt.notes || `Pre-release of the \`${branch}\` workspace, for testing; no user gets it from releases/latest.\n\nInstall in Foundry with the manifest URL:\n\n${manifestUrl}`;
  if (exists) {
    gh('release', 'upload', tag, b.zip, b.manifest, '--clobber');
    gh('release', 'edit', tag, '--title', `Spellforge ${b.version} (${branch})`, '--notes', notes);
  } else {
    gh('release', 'create', tag, b.zip, b.manifest, '--prerelease', '--latest=false', '--title', `Spellforge ${b.version} (${branch})`, '--notes', notes, '--target', opt.target || 'main');
  }
  log(`pre-released ${b.version}: ${url}\n  manifest: ${manifestUrl}`);
  return { ...b, tag, url, manifestUrl, released: true };
}
