// Pictures of the clean room itself, for comparing. Never an input to the zone.
//   node tools/shoot-room.ts <built room folder> <output folder> [camera,camera] [query]
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { Chrome, sleep } from '../../../tools/flight/src/chrome.ts';
const [dist, out, only, query = ''] = process.argv.slice(2);
const cameras = JSON.parse(readFileSync(new URL('cameras.json', import.meta.url), 'utf8'));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
const server = createServer((q, r) => {
  try { const p = join(dist, new URL(q.url!, 'http://x').pathname.replace(/\/$/, '/index.html')); r.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); r.end(readFileSync(p)); } catch { r.writeHead(404); r.end(); }
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
mkdirSync(out, { recursive: true });
const times = new URL('times.json', import.meta.url), clock: Record<string, number | null> = existsSync(times) ? JSON.parse(readFileSync(times, 'utf8')) : {};
const chrome = await Chrome.start({ headed: false, width: 1280, height: 720, flags: ['--use-angle=metal', '--hide-scrollbars'] });
try {
  await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await chrome.goto(`http://127.0.0.1:${(server.address() as any).port}/?media&nogov&tier=desktop&fresh${query}`);
  if (!await chrome.waitFor('!!window.__dbg', 120_000)) throw new Error('the room did not start: ' + JSON.stringify(chrome.console.slice(0, 5)));
  await chrome.evaluate(`(() => { const s = document.createElement('style'); s.textContent = 'body *{visibility:hidden!important} #gl{visibility:visible!important}'; document.head.append(s); __dbg.game.holdCombat = true; })()`);
  for (const [name, c] of Object.entries<any>(cameras)) {
    if (only && only !== 'all' && !only.split(',').includes(name)) continue;
    // The room's shadows and near detail follow the player, so stand them where the camera looks from.
    const [x, y, z] = c.eye, [lx, ly, lz] = c.at;
    await chrome.evaluate(`(() => { __dbg.fly(${x},${y},${z},${lx},${ly},${lz}); })()`);
    const until = Date.now() + 2500;
    while (Date.now() < until) { await chrome.evaluate(`(() => { const g = __dbg.game, p = g.player; p.pos.set(${x},${y},${z}); p.vel.set(0,0,0); if (p.root) p.root.visible = false; if (p.viewmodel) p.viewmodel.visible = false; })()`); await sleep(40); }
    const seen = await chrome.evaluate(`(() => { const c = __dbg.game.engine.camera; return JSON.stringify({ time: __dbg.game.engine.time, at: c.position.toArray().map(v => +v.toFixed(1)), fov: +c.fov.toFixed(1), ...__dbg.stats() }); })()`);
    const { data } = await chrome.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64')); clock[name] = JSON.parse(seen as string).time; console.log(name, seen);
  }
  writeFileSync(times, JSON.stringify(clock, null, 1) + '\n'); // the room's clock at each picture, so ours can show the same moment
  if (chrome.console.length) console.log(chrome.console.slice(0, 5));
} finally { await chrome.close(); server.close(); }
