// sf vendor: rebuild module/scripts/vendor/three-lite.js from tools/three/entry.js (three + esbuild, devDependencies).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { root, EnvError } from './lib.mjs';

export async function vendor({ log }) {
  let esbuild;
  try { esbuild = await import('esbuild'); } catch { throw new EnvError('esbuild is not installed', 'run `bun install`'); }
  const version = JSON.parse(fs.readFileSync(createRequire(import.meta.url).resolve('three/package.json'), 'utf8')).version;
  const out = path.join(root, 'module/scripts/vendor/three-lite.js');
  await esbuild.build({
    entryPoints: [path.join(root, 'tools/three/entry.js')], bundle: true, format: 'esm', minify: true, treeShaking: true, outfile: out,
    banner: { js: `// three.js r${version.split('.')[1]} (MIT, see THIRD-PARTY-NOTICES.txt), tree-shaken: built by \`bun sf vendor\` from tools/three/entry.js` },
    legalComments: 'none'
  });
  const bytes = fs.statSync(out).size;
  log(`${path.relative(process.cwd(), out)}: three ${version}, ${(bytes / 1024).toFixed(0)} KB`);
  return { file: out, three: version, bytes };
}
