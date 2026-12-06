// Shared plumbing for the sf commands: paths, errors, the local file server and the headless browser on the lab.
// Runs on Bun (preferred) and on Node 22+.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const moduleDir = path.join(root, 'module');
export const isBun = typeof Bun !== 'undefined';
export const manifest = () => JSON.parse(fs.readFileSync(path.join(moduleDir, 'module.json'), 'utf8'));

// ---------- errors: exit codes are part of the CLI contract (see `sf help`) ----------
/** Bad arguments, an unknown effect: exit 2. `hint` says what to do instead. */
export class UsageError extends Error { constructor(message, hint) { super(message); this.hint = hint; this.exit = 2; } }
/** Something missing on this machine (browser, port, ffmpeg, gh): exit 3. */
export class EnvError extends Error { constructor(message, hint) { super(message); this.hint = hint; this.exit = 3; } }
export const usage = (message, hint) => { throw new UsageError(message, hint); };

/** Output path: --out if given, else <--dir or ./sf-out>/<name><ext>; its folder is created. */
export function outFile(opt, name, ext) {
  const f = path.resolve(opt.out || path.join(opt.dir || 'sf-out', name + ext));
  fs.mkdirSync(path.dirname(f), { recursive: true });
  return f;
}

// ---------- local file server ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.txt': 'text/plain', '.zip': 'application/zip' };
const LIVE = `<script>new EventSource('/@live').onmessage = () => location.reload();</script>`;

/**
 * Serve the repo, uncached: / is the lab (lab/), and any path containing modules/spellforge/ is the module (module/),
 * as Foundry would serve it (the engine loads its models from there). live: pages reload when lab/ or module/ change.
 * Returns { url, port, stop }.
 */
export async function startServer({ port = 0, hostname = '127.0.0.1', live = false } = {}) {
  const clients = new Set(), watchers = [];
  if (live) {
    let timer;
    for (const d of ['lab', 'module']) watchers.push(fs.watch(path.join(root, d), { recursive: true }, () => {
      clearTimeout(timer);
      timer = setTimeout(() => { for (const c of clients) try { c.enqueue('data: reload\n\n'); } catch { clients.delete(c); } }, 120);
    }));
  }
  const respond = async (req) => {
    let u;
    try { u = decodeURIComponent(new URL(req.url).pathname); } catch { return new Response('bad path', { status: 400 }); }
    if (live && u === '/@live') {
      let me;
      return new Response(new ReadableStream({ start(c) { me = c; clients.add(c); c.enqueue(': live\n\n'); }, cancel() { clients.delete(me); } }),
        { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
    }
    if (u === '/' || u === '') return new Response(null, { status: 302, headers: { location: '/lab/' } });
    const m = u.match(/modules\/spellforge\/(.*)$/);
    let f = m ? path.join(moduleDir, path.normalize(m[1])) : path.join(root, path.normalize(u));
    if (!f.startsWith(root) || /[\\/]\.(git|env)/.test(f)) return new Response('forbidden', { status: 403 });
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) return new Response('not found', { status: 404 });
    const type = MIME[path.extname(f).toLowerCase()] || 'application/octet-stream';
    const headers = { 'content-type': type, 'cache-control': 'no-store', 'access-control-allow-origin': '*' };
    if (live && type.startsWith('text/html')) return new Response(fs.readFileSync(f, 'utf8').replace(/<\/body>/i, LIVE + '</body>'), { headers });
    return new Response(isBun ? Bun.file(f) : fs.readFileSync(f), { headers });
  };
  const stopLive = () => { watchers.forEach(w => w.close()); for (const c of clients) try { c.close(); } catch {} };
  try {
    if (isBun) {
      const s = Bun.serve({ port, hostname, idleTimeout: 0, fetch: respond });
      return { url: `http://${hostname.includes(':') ? `[${hostname}]` : hostname}:${s.port}`, port: s.port, stop: () => { stopLive(); s.stop(true); } };
    }
    const s = http.createServer(async (req, res) => {
      const r = await respond(new Request(`http://x${req.url}`));
      res.writeHead(r.status, Object.fromEntries(r.headers));
      if (r.body) Readable.fromWeb(r.body).pipe(res); else res.end();
    });
    await new Promise((ok, ko) => { s.once('error', ko); s.listen(port, hostname, ok); });
    const p = s.address().port;
    return { url: `http://${hostname.includes(':') ? `[${hostname}]` : hostname}:${p}`, port: p, stop: () => { stopLive(); s.closeAllConnections?.(); s.close(); } };
  } catch (e) {
    if (/EADDRINUSE|in use/i.test(String(e.code || e.message))) throw new EnvError(`port ${port} is already in use`, 'pass --port <n>, or stop the other server');
    throw e;
  }
}

// ---------- headless Chromium (Playwright) on the lab ----------
/**
 * Start the server and Chromium. gpu: the real GPU (fast, real frame times) instead of SwiftShader (deterministic,
 * runs anywhere). PW_CHANNEL=chrome uses an installed Chrome; PW_EXECUTABLE=/path a given binary.
 */
export async function session({ gpu = false } = {}) {
  const pw = await import('playwright').catch(() => import('playwright-core')).catch(() => {
    throw new EnvError('Playwright is not installed', 'run `bun install` in the repo');
  });
  const chromium = pw.chromium || pw.default?.chromium;
  const server = await startServer();
  const args = gpu ? ['--use-angle=' + (process.platform === 'darwin' ? 'metal' : 'default'), '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  let browser;
  try {
    browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined, executablePath: process.env.PW_EXECUTABLE || undefined, args });
  } catch (e) {
    server.stop();
    if (/Executable doesn't exist|playwright install|is not found at|Chromium distribution/i.test(e.message))
      throw new EnvError('no Chromium for Playwright', 'run `bunx playwright install chromium`, or set PW_CHANNEL=chrome to use an installed Google Chrome');
    throw e;
  }
  return { browser, base: server.url, close: async () => { await browser.close().catch(() => {}); server.stop(); } };
}

/** Open the lab in a new page (bare: no panel) at `size` ("WxH"), frozen clock. Returns the page. */
export async function openLab(s, { size = '960x600', scale = 1, bare = true, frozen = true } = {}) {
  const [width, height] = size.split('x').map(Number);
  const page = await s.browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  page.on('pageerror', (e) => console.error(`page error: ${e.message}`));
  await page.goto(`${s.base}/lab/${bare ? '?bare' : ''}`);
  try { await page.waitForSelector('body[data-ready="1"]', { timeout: 60000 }); }
  catch { throw new Error(`the lab never became ready: ${(await page.evaluate(() => globalThis.lab?.errors ?? []).catch(() => [])).slice(0, 3).join(' | ') || 'timeout'}`); }
  if (frozen) await page.evaluate(() => lab.speed(0));
  return page;
}

/** The effect list from the lab page: [{ id, title, group, lasting, demos: [{ i, label, lasting }] }]. */
export const effectsOf = (page) => page.evaluate(() => lab.effects());

/** Resolve "<effect>" or "<effect>:<demo>" (index or label) against the list → [{ id, demo, label }]. */
export function resolveDemos(list, refs) {
  const out = [];
  for (const ref of refs) {
    const [id, d] = ref.split(/:(.*)/s);
    const E = list.find((e) => e.id === id);
    if (!E) usage(`no effect "${id}"`, `one of: ${list.map((e) => e.id).join(', ')}`);
    if (d == null) { out.push(...E.demos.map((x) => ({ id, demo: x.i, label: x.label, lasting: x.lasting }))); continue; }
    const D = E.demos.find((x) => String(x.i) === d || x.label === d);
    if (!D) usage(`effect "${id}" has no demo "${d}"`, `its demos: ${E.demos.map((x) => `${x.i} (${x.label})`).join(', ')}`);
    out.push({ id, demo: D.i, label: D.label, lasting: D.lasting });
  }
  return out;
}
