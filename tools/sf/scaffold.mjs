// sf new: start an effect file from a template of its kind, registered in effects/index.js, with a demo, ready for the lab.
import fs from 'node:fs';
import path from 'node:path';
import { moduleDir, usage } from './lib.mjs';

const camel = (id) => id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const head = (title, what) => `/**\n * ${title}: ${what}\n * TODO: describe the look (what was said at the table, the palette, what makes it its own and not a recolour).\n */\n`;

const KINDS = {
  projectile: {
    about: 'something flies from the caster to a point, then hits (a bolt, an orb, a thrown thing)',
    code: (fn, title) => `${head(title, 'flies from the caster and bursts on the target.')}import { fx } from "../engine/fx.js";
import { projectile, emit } from "../engine/kit.js";
import { ring } from "../engine/meshes.js";
import { defineEffect } from "./registry.js";

const COLORS = [0xffffff, 0xbfe8ff, 0x6fc3ff];

export function ${fn}({ from, to, hit = true }) {
  projectile({ from, to, colors: COLORS, speed: 16, size: 0.24, arc: 0.4, trail: 12,
    onArrive: () => fx({ at: to, cap: 400, duration: 0.05, init({ p, add }) {
      if (!hit) return emit.burst(p, { count: 30, colors: COLORS, speed: [1, 3], life: [0.2, 0.4], drag: 3 });
      emit.flash(p, { size: 2, life: 0.2 });
      emit.sphere(p, { count: 120, speed: [2, 5], colors: COLORS, size: [0.06, 0.14], life: [0.3, 0.7], drag: 2.5, twinkle: true });
      add(ring({ radius: 1.2, width: 0.05, life: 0.4, color: COLORS[1] }));
    } }) });
}
`,
    demos: `[{ label: "hit", args: lab => ({ from: lab.at("caster"), to: lab.at("target") }) },
    { label: "miss", args: lab => ({ from: lab.at("caster"), to: lab.at("target", 0.8, 0.6), hit: false }) }]`,
    bind: (id) => `{ attack: projectile("${id}") }`
  },
  burst: {
    about: 'a blast at a point or template (an explosion, a pillar of light called down)',
    code: (fn, title) => `${head(title, 'bursts at a point.')}import { shake } from "../engine/engine.js";
import { fx } from "../engine/fx.js";
import { emit } from "../engine/kit.js";
import { decal, ring } from "../engine/meshes.js";
import { sq } from "../engine/math.js";
import { defineEffect } from "./registry.js";

export function ${fn}({ at, radius = 10 }) {
  const R = sq(radius);
  shake(5, 300);
  return fx({ at, cap: 1200, duration: 0.6,
    init({ p, add }) {
      emit.flash(p, { size: R * 1.5, life: 0.2 });
      add(decal("scorch", { size: R * 2, color: 0x1a120c, life: 3 }));
      add(ring({ radius: R, width: 0.08, life: 0.6, color: 0xffd36b }));
    },
    tick({ p, dt }) { emit.disc(p, { perSec: 200, dt, radius: R, vel: [0, 0, [1, 3]], colors: [0xffd36b, 0xff6a2a], size: [0.08, 0.16], life: [0.3, 0.8] }); }
  });
}
`,
    demos: `[{ args: lab => ({ at: lab.at("target") }) }]`,
    bind: (id) => `{ use: atTemplate("${id}") }`
  },
  target: {
    about: 'something happens on a creature and follows it (a curse, a smite, a buff)',
    code: (fn, title) => `${head(title, 'lands on a creature and follows it.')}import { fx } from "../engine/fx.js";
import { emit, orbit } from "../engine/kit.js";
import { pt } from "../engine/math.js";
import { defineEffect } from "./registry.js";

const COLORS = [0x9bff7a, 0xd8ffb0];

export function ${fn}({ target }) {
  return fx({ at: pt(target), follow: target.w ? target : null, cap: 400, duration: 2,
    init({ p }) { emit.gather(p, { count: 80, colors: COLORS, size: [0.1, 0.2], time: 0.4 }); },
    tick({ p, t }) {
      for (let i = 0; i < 6; i++) { const { pos } = orbit(i, 6, t, { radius: 0.5, speed: 2.5 });
        p.emit(pos, [0, 0, 0], COLORS[i % 2], { size: 0.16, life: 0.05 }); }
    } });
}
`,
    demos: `[{ args: lab => ({ target: lab.token("target") }) }]`,
    bind: (id) => `{ use: onTargets("${id}", { range: 60 }) }`
  },
  aura: {
    about: 'a lasting zone around the caster while they concentrate (spirit guardians, an aura)',
    code: (fn, title) => `${head(title, 'an aura round the caster while they concentrate. Lasting.')}import { area, orbit } from "../engine/kit.js";
import { defineEffect } from "./registry.js";

const COLORS = [0xffd36b, 0xfff2c0, 0xffffff];

export function ${fn}({ token, radius = 15 }) {
  return area({ token, radius, colors: COLORS, edge: 40, decal: { kind: "sigil", color: 0xffe9a8, color2: 0xffb347 },
    tick({ p, t, R, fade }) {
      for (let i = 0; i < 8; i++) { const { pos } = orbit(i, 8, t, { radius: R * 0.7, speed: 0.8 });
        p.emit(pos, [0, 0, 0], [1, 0.85, 0.5], { size: 0.25 * fade, life: 0.05 }); }
    } });
}
`,
    demos: `[{ args: lab => ({ token: lab.token("caster") }) }]`,
    lasting: true,
    bind: (id) => `{ use: aura("${id}", { radius: 15 }) }`
  },
  weapon: {
    about: 'a spectral weapon swung at the target (a model + moves; the strike effect plays it)',
    code: (fn, title, id) => `${head(title, 'a spectral weapon.')}import { defineWeapon, MOVE } from "./weapons.js";

// The model: tools/blender/models.py makes assets/models/${id}.glb (a "body" mesh and "detail*" meshes); or reuse one
// (model: "staff"). Moves: reuse MOVE.* (the move library in weapons.js), or write your own with choreo() from engine/kit.js.
defineWeapon("${id}", {
  model: "staff", color: 0x9f8cff, detail: 0xe8dcff, reach: 0.85,
  tip: { colors: [0xffffff, 0xd8ccff], rate: 60, size: [0.04, 0.08], life: [0.2, 0.4], gravity: 0, drag: 3, fastOnly: true },
  moves: [MOVE.risingSlash, MOVE.downcut]
});
`,
    weapon: true,
    bind: (id) => `{ attack: weapon("${id}", { impact: "force" }) }`
  }
};

export async function newEffect({ pos, opt, log }) {
  const id = pos[0];
  if (!/^[a-z][a-z0-9-]*$/.test(id)) usage(`"${id}" is not a good id`, 'use lower-case words joined by dashes: "moon-beam"');
  const kind = opt.kind || 'projectile';
  const K = KINDS[kind];
  if (!K) usage(`no kind "${kind}"`, `one of: ${Object.entries(KINDS).map(([k, v]) => `${k} (${v.about})`).join('; ')}`);
  const file = path.join(moduleDir, 'scripts/effects', `${id}.js`);
  if (fs.existsSync(file)) usage(`${path.relative(process.cwd(), file)} already exists`);
  const fn = camel(id), title = opt.title || id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' '), group = opt.group || 'New';
  let src = K.code(fn, title, id);
  if (!K.weapon) src += `\ndefineEffect("${fn}", ${fn}, {\n  title: "${title}", group: "${group}",${K.lasting ? ' lasting: true,' : ''}\n  demos: ${K.demos}\n});\n`;
  fs.writeFileSync(file, src);
  const index = path.join(moduleDir, 'scripts/effects/index.js');
  fs.writeFileSync(index, fs.readFileSync(index, 'utf8').replace(/(\nexport \{)/, `import "./${id}.js";\n$1`));
  const binding = `  "${opt.item || title.toLowerCase()}": ${K.bind(K.weapon ? id : fn)},`;
  log(`created ${path.relative(process.cwd(), file)} (${kind}) and registered it in effects/index.js
next:
  1. bun sf serve   → the lab: it's under "${K.weapon ? 'Weapons' : group}"; edit the file and the page reloads
  2. bun sf film ${K.weapon ? 'strike' : fn}   → a contact sheet of it over time
  3. to fire it from an item, add to MOVES in module/scripts/foundry/moves.js:
${binding}
  4. bun sf test${K.weapon ? '   (the strike effect gets a demo per move of every weapon)' : ''}`);
  return { file, kind, id: K.weapon ? id : fn, binding: binding.trim() };
}
