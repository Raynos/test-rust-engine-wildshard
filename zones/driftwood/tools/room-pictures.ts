// Pictures of the clean room itself, for comparing. Never an input to the zone.
//   node tools/room-pictures.ts <built room folder> <output folder> [camera,camera|all]
// INK=0 leaves the room's ink lines out.
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { Chrome, sleep } from '../../../tools/flight/src/chrome.ts';
import { DAY_PHASE, SEA } from '../shaders/common.ts';

const [dist, out, only = 'all'] = process.argv.slice(2);
const cameras = JSON.parse(readFileSync(process.env.CAMERAS ?? new URL('room-cameras.json', import.meta.url), 'utf8'));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const server = createServer((q, r) => {
  try {
    const p = join(dist, new URL(q.url!, 'http://x').pathname.replace(/\/$/, '/index.html')), data = readFileSync(p);
    r.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); r.end(data);
  } catch { r.writeHead(404); r.end(); }
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
// Each picture at each of SIZES, as PNG, with the size in its name. SIZES= (empty) gives one JPEG of 1280 x 720.
const sizes = (process.env.SIZES ?? '3456x2234,1920x1080').split(',').filter(Boolean).map((s) => s.split('x').map(Number));
mkdirSync(out, { recursive: true });
const chrome = await Chrome.start({ headed: false, width: 1280, height: 720, flags: ['--enable-unsafe-webgpu', '--use-angle=metal', '--hide-scrollbars', '--mute-audio', '--use-mock-keychain', '--password-store=basic'] });
try {
  await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await chrome.goto(`http://127.0.0.1:${(server.address() as any).port}/?nt&new&tier=desktop&res=1&sitefar=0${process.env.INK === '0' ? '&ink=0' : ''}`);
  if (!await chrome.waitFor('!!(window.__dw && __dw.game && window.__dwKit && window.__dwTiles)', 400_000)) throw new Error('the room did not start: ' + JSON.stringify(chrome.console.slice(0, 5)));
  await chrome.evaluate(`(() => { const s = document.createElement('style'); s.textContent = 'body *:not(canvas):not(:has(canvas)) { opacity: 0 !important }'; document.head.append(s); })()`);
  await sleep(4000);
  // the tide at the zone's height, on its way down
  const phase = await chrome.evaluate(`(() => { const e = __dw.world.env; let p = .2; for (e.tidePhase = p; e.tide > ${SEA} && p < .6;) e.tidePhase = p += .0005; return p; })()`);
  for (const [name, c] of Object.entries<any>(cameras)) {
    if (only !== 'all' && !only.split(',').includes(name)) continue;
    const hold = `(() => { const { world, game } = __dw; world.env.dayPhase = ${DAY_PHASE}; world.env.tidePhase = ${phase}; if (world.env.storm) { world.env.storm.active = false; } game.heroHidden = true; __dw.shot(${[...c.eye, ...c.at, c.fov]}); })()`;
    for (const until = Date.now() + 5000; Date.now() < until;) { await chrome.evaluate(hold); await sleep(60); }
    const seen = await chrome.evaluate(`(() => { const e = __dw.world.env; return JSON.stringify({ tide: +e.tide.toFixed(2), day: +e.dayPhase.toFixed(3), time: +e.time.toFixed(1), stats: __dw.stats?.() }); })()`);
    for (const size of sizes.length ? sizes : [null]) {
      if (size) { await chrome.send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false }); for (const until = Date.now() + 2500; Date.now() < until;) { await chrome.evaluate(hold); await sleep(60); } }
      const { data } = await chrome.send('Page.captureScreenshot', size ? { format: 'png' } : { format: 'jpeg', quality: 92 });
      writeFileSync(join(out, size ? `${name}-${size.join('x')}.png` : `${name}.jpg`), Buffer.from(data, 'base64')); console.log(name, String(seen).slice(0, 300), await chrome.evaluate(`(() => { const c = document.querySelector('canvas'); return c ? c.width + 'x' + c.height : ''; })()`));
    }
  }
  if (chrome.console.length) console.log(chrome.console.slice(0, 5));
} finally { await chrome.close(); server.close(); }
