// sf render / film / clip: pictures of effects, from the lab with a stepped clock (each frame is exactly the moment
// on its label, however slow the software renderer is).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { session, openLab, effectsOf, resolveDemos, outFile, usage, EnvError } from './lib.mjs';

const slug = (d) => `${d.id}-${String(d.label).replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;

/** Open the lab, resolve the one demo asked for, play it. Returns { s, page, demo }. */
async function start(ref, opt, { scale = 1 } = {}) {
  const s = await session();
  try {
    const page = await openLab(s, { size: opt.size || '960x600', scale: Number(opt.scale || scale) });
    const demos = resolveDemos(await effectsOf(page), [ref]);
    if (demos.length > 1 && !ref.includes(':')) demos.splice(1);   // "<effect>" alone: its first demo
    const demo = demos[0];
    if (opt.try) await page.evaluate(opt.try);
    await page.evaluate(([id, i]) => lab.play(id, i), [demo.id, demo.demo]);
    await page.evaluate(() => lab.settle());
    return { s, page, demo };
  } catch (e) { await s.close(); throw e; }
}
const errorsOf = (page) => page.evaluate(() => [...new Set(lab.errors)]);

export async function render({ pos, opt, log }) {
  const { s, page, demo } = await start(pos[0], opt, { scale: 2 });
  try {
    const at = Number(opt.at ?? 600);
    await page.evaluate((ms) => lab.step(ms), at);
    const file = outFile(opt, `${slug(demo)}-${at}ms`, '.png');
    await page.screenshot({ path: file });
    const pageErrors = await errorsOf(page);
    log(file);
    if (pageErrors.length) console.warn('page errors:\n  ' + pageErrors.slice(0, 8).join('\n  '));
    return { file, effect: demo.id, demo: demo.label, at, pageErrors };
  } finally { await s.close(); }
}

export async function film({ pos, opt, log }) {
  const times = (opt.times || '100,250,400,600,900,1300,1800,2600').split(',').map(Number).sort((a, b) => a - b);
  if (times.some((t) => !Number.isFinite(t))) usage('--times must be numbers (ms), comma-separated');
  const { s, page, demo } = await start(pos[0], { ...opt, size: opt.size || '640x400' }, { scale: 1 });
  try {
    const frames = [];
    let now = 0;
    for (const t of times) {
      await page.evaluate((ms) => lab.step(ms), t - now); now = t;
      frames.push({ ms: t, png: (await page.screenshot()).toString('base64') });
    }
    const cols = Number(opt.cols || 4);
    const sheet = await s.browser.newPage({ viewport: { width: 400, height: 60 } });
    const [w] = (opt.size || '640x400').split('x').map(Number);
    await sheet.setContent(`<body style="margin:0;background:#0d0c12;font:600 13px system-ui;color:#ddd">
      <div style="padding:8px 10px">${demo.id} · ${demo.label}</div>
      <div style="display:grid;grid-template-columns:repeat(${cols},${w / 2}px);gap:4px;padding:0 4px 4px">
      ${frames.map((f) => `<figure style="margin:0;position:relative"><img style="width:100%;display:block" src="data:image/png;base64,${f.png}">
        <figcaption style="position:absolute;left:6px;top:4px;background:#000a;padding:1px 6px;border-radius:4px">${f.ms} ms</figcaption></figure>`).join('')}
      </div></body>`);
    const file = outFile(opt, `${slug(demo)}-film`, '.png');
    await sheet.screenshot({ path: file, fullPage: true });
    const pageErrors = await errorsOf(page);
    log(file);
    if (pageErrors.length) console.warn('page errors:\n  ' + pageErrors.slice(0, 8).join('\n  '));
    return { file, effect: demo.id, demo: demo.label, frames: times, pageErrors };
  } finally { await s.close(); }
}

export async function clip({ pos, opt, log }) {
  const fps = Number(opt.fps || 30), duration = Number(opt.duration || 2500);
  const out = outFile(opt, slug({ id: pos[0].split(':')[0], label: pos[0].split(':')[1] ?? 'clip' }), '.mp4');
  const webp = out.endsWith('.webp');
  const tool = webp ? 'img2webp' : 'ffmpeg';
  try { execFileSync(tool, webp ? ['-version'] : ['-version'], { stdio: 'ignore' }); }
  catch { throw new EnvError(`${tool} is not installed`, webp ? 'brew install webp (or use an .mp4 --out)' : 'brew install ffmpeg'); }
  const { s, page, demo } = await start(pos[0], { ...opt, size: opt.size || '800x500' }, { scale: 1 });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-clip-'));
  try {
    const n = Math.round(duration / 1000 * fps);
    for (let i = 0; i < n; i++) {
      if (i) await page.evaluate((ms) => lab.step(ms), 1000 / fps);
      await page.screenshot({ path: path.join(tmp, `f${String(i).padStart(4, '0')}.png`) });
    }
    if (webp) execFileSync('img2webp', ['-loop', '0', '-lossy', '-q', String(Math.round(Number(opt.quality || 0.92) * 100)), '-d', String(Math.round(1000 / fps)), ...fs.readdirSync(tmp).sort().map((f) => path.join(tmp, f)), '-o', out], { stdio: 'ignore' });
    else execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(tmp, 'f%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', out]);
    const pageErrors = await errorsOf(page);
    log(`${out}  (${n} frames, ${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
    return { file: out, effect: demo.id, demo: demo.label, frames: n, bytes: fs.statSync(out).size, pageErrors };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); await s.close(); }
}
