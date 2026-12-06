// sf test / perf: play every effect's demos in the lab and fail on anything wrong; check the Foundry bindings.
import fs from 'node:fs';
import path from 'node:path';
import { root, moduleDir, manifest, session, openLab, effectsOf, resolveDemos } from './lib.mjs';

/** Static checks on the source: the engine and effects stay Foundry-free and lab-steppable. */
function lint() {
  const problems = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  for (const f of walk(path.join(moduleDir, 'scripts'))) {
    if (!f.endsWith('.js')) continue;
    const rel = path.relative(root, f), src = fs.readFileSync(f, 'utf8');
    const layer = rel.split(path.sep)[2];
    if ((layer === 'engine' || layer === 'effects') && /\b(game|Hooks|ui|CONST|foundry)\.\w/.test(src.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')))
      problems.push(`${rel}: engine/ and effects/ must not touch Foundry (game, Hooks, ui, CONST): put that in foundry/`);
    if ((layer === 'engine' || layer === 'effects') && /\bsetTimeout\s*\(/.test(src))
      problems.push(`${rel}: use later() from engine.js, not setTimeout: the lab's frozen / stepped clock can't hold a setTimeout`);
  }
  try {
    const m = manifest();
    if (m.id !== 'spellforge') problems.push('module.json: id must be "spellforge"');
    for (const e of m.esmodules ?? []) if (!fs.existsSync(path.join(moduleDir, e))) problems.push(`module.json: esmodule ${e} does not exist`);
  } catch (e) { problems.push(`module.json: ${e.message}`); }
  return problems;
}

export async function test({ pos, opt, log }) {
  const results = [];
  const lintProblems = lint();
  const report = (r) => { results.push(r); log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.label}${r.errors.length ? '\n      ' + r.errors.join('\n      ') : ''}`); };
  report({ label: 'source rules', ok: !lintProblems.length, errors: lintProblems });
  const s = await session();
  try {
    const page = await openLab(s, { size: '800x500' });
    const list = await effectsOf(page);
    const demos = pos.length || opt.only ? resolveDemos(list, [...pos, ...(opt.only ? opt.only.split(',') : [])]) : resolveDemos(list, list.map((e) => e.id));

    // every effect has a demo; every item binding plays effects (and swings weapons) that exist
    const bind = await page.evaluate(async () => {
      const { MOVES } = await import('/module/scripts/foundry/moves.js');
      const { WEAPONS } = await import('/module/scripts/effects/weapons.js');
      const { EFFECTS } = await import('/module/scripts/effects/registry.js');
      const bad = [];
      for (const [name, m] of Object.entries(MOVES)) for (const [trigger, fn] of Object.entries(m)) {
        if (typeof fn !== 'function') { bad.push(`"${name}".${trigger} is not a handler`); continue; }
        if (!fn.effects) bad.push(`"${name}".${trigger}: handler has no .effects (wrap it with a bindings.js helper, or tag it)`);
        for (const e of fn.effects ?? []) if (!EFFECTS.has(e)) bad.push(`"${name}".${trigger} plays "${e}", which no effect defines`);
        if (fn.weapon && !WEAPONS[fn.weapon]) bad.push(`"${name}" swings weapon "${fn.weapon}", which defineWeapon never made`);
      }
      for (const E of EFFECTS.values()) if (!E.demos.length) bad.push(`effect "${E.id}" has no demos: add one so the lab and tests can play it`);
      return { bad, moves: Object.keys(MOVES).length };
    });
    report({ label: `bindings (${bind.moves} items)`, ok: !bind.bad.length, errors: bind.bad });

    for (const d of demos) {
      const r = await page.evaluate(async ({ id, demo, lasting }) => {
        lab.clear(); lab.errors.length = 0;
        const peak = { ground: 0, air: 0, light: 0 }, take = () => { const c = lab.coverage(); for (const k in c) peak[k] = Math.max(peak[k], c[k]); };
        await lab.play(id, demo);
        await lab.settle();
        let t = 0;
        if (lasting) {
          for (; t < 1500; t += 100) { lab.step(100); take(); }
          await lab.play(id, demo);   // toggles it off
          for (let k = 0; k < 40 && lab.alive(); k++) { lab.step(100); t += 100; }
        } else for (; t < 10000 && lab.alive(); t += 100) { lab.step(100); if (t < 3000) take(); }
        return { peak, alive: lab.alive(), ms: t, errors: [...new Set(lab.errors)] };
      }, d);
      const errors = [...r.errors];
      if (Math.max(r.peak.ground, r.peak.air, r.peak.light) < 0.0005) errors.push('draws nothing (no pixels on any 3D layer)');
      if (r.alive) errors.push(`${r.alive} engine effect(s) still running ${r.ms} ms in${d.lasting ? ' after end()' : ''}: a leak, or a one-shot that never ends`);
      report({ label: `${d.id} · ${d.label}`, ok: !errors.length, errors, coverage: r.peak, ms: r.ms });
    }
  } finally { await s.close(); }
  const passed = results.filter((r) => r.ok).length;
  log(`${passed}/${results.length} passed`);
  return { ok: passed === results.length, passed, total: results.length, results, exitCode: passed === results.length ? 0 : 1 };
}

/**
 * sf perf: what each frame of an effect costs, CPU + GPU, across its whole life. Steps the frozen lab clock one 60 fps
 * frame at a time and blocks on the GPU after each (a 1-pixel readPixels per layer), so the time is the work itself,
 * not the display's vsync. Fails a demo whose p95 frame goes over --budget ms: Foundry needs the rest of the 16.7 ms
 * for itself (the map, tokens, lighting).
 */
export async function perf({ pos, opt, log }) {
  const budget = Number(opt.budget || 6);
  const s = await session({ gpu: true });
  const out = [];
  try {
    const page = await openLab(s, { size: opt.size || '1440x900', scale: Number(opt.scale || 2) });
    await page.evaluate(() => {
      globalThis.__sfFrames = (n, until) => {
        const E = globalThis.__sfEngine, px = new Uint8Array(4), times = [];
        for (let i = 0; i < n && (!until || until()); i++) {
          const t0 = performance.now();
          lab.step(1000 / 60, 1000 / 60);
          for (const L of Object.values(E.layers)) { const gl = L.renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
          times.push(performance.now() - t0);
        }
        return times;
      };
    });
    await page.evaluate(async () => { globalThis.__sfEngine = (await import('/module/scripts/engine/engine.js')).getEngine(); });
    const stats = (t) => { t = [...t].sort((a, b) => a - b); return { median: t[t.length >> 1] ?? 0, p95: t[Math.floor(t.length * 0.95)] ?? 0, max: t[t.length - 1] ?? 0, frames: t.length }; };
    log(`budget ${budget} ms per frame (p95) for the 3D layers · ${opt.size || '1440x900'} @${opt.scale || 2}x`);
    const list = await effectsOf(page);
    const demos = resolveDemos(list, pos.length ? pos : list.map((e) => e.id));
    for (const d of demos) {
      const t = await page.evaluate(async ({ id, demo, lasting }) => {
        lab.clear(); await lab.play(id, demo); await lab.settle();
        __sfFrames(2);                                         // first frames compile shaders: a one-off, not the steady cost
        const times = __sfFrames(lasting ? 180 : 600, () => lab.alive());
        if (lasting) { await lab.play(id, demo); times.push(...__sfFrames(240, () => lab.alive())); }
        lab.clear();
        return times;
      }, d);
      const r = stats(t);
      const ok = r.p95 <= budget;
      out.push({ effect: d.id, demo: d.label, ok, ...r });
      log(`${ok ? '✓' : '✗'} ${`${d.id} · ${d.label}`.padEnd(40)} median ${r.median.toFixed(2).padStart(5)}   p95 ${r.p95.toFixed(2).padStart(5)}   max ${r.max.toFixed(2).padStart(6)} ms  (${r.frames} frames)`);
    }
  } finally { await s.close(); }
  const ok = out.every((r) => r.ok);
  log(`${out.filter((r) => r.ok).length}/${out.length} within ${budget} ms`);
  return { ok, budget, results: out, exitCode: ok ? 0 : 1 };
}
