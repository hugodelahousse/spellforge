// sf serve: the lab locally, uncached, with live reload. Listens on $PORT / $HOST when set (portless sets them).
import { startServer } from './lib.mjs';

export async function serve({ opt, log }) {
  const port = +(opt.port || process.env.PORT || 8812), hostname = opt.host || process.env.HOST || '127.0.0.1';
  const live = opt.live !== false;
  const s = await startServer({ port, hostname, live });
  if (opt.json) console.log(JSON.stringify({ url: s.url + '/lab/', port: s.port, live }));
  else log(`Spellforge lab: ${s.url}/lab/${live ? '  (live reload: pages reload when lab/ or module/ change)' : ''}\n  Ctrl-C to stop`);
  await new Promise((done) => { process.once('SIGINT', done); process.once('SIGTERM', done); });
  s.stop();
}
