// sf site: the lab as a static site (the online preview on GitHub Pages): the lab at the root, the module beside it.
import fs from 'node:fs';
import path from 'node:path';
import { root } from './lib.mjs';

export async function site({ opt, log }) {
  const out = path.resolve(opt.dir || path.join(root, '_site'));
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  fs.cpSync(path.join(root, 'module'), path.join(out, 'module'), { recursive: true });
  for (const f of fs.readdirSync(path.join(root, 'lab'))) {
    // the lab sits one level up here: its ../module/ is ./module/
    fs.writeFileSync(path.join(out, f), fs.readFileSync(path.join(root, 'lab', f), 'utf8').replaceAll('../module/', './module/'));
  }
  fs.writeFileSync(path.join(out, '.nojekyll'), '');
  log(`${path.relative(process.cwd(), out)}/: the lab at index.html, the module in module/ (serve it with any static server)`);
  return { dir: out };
}
