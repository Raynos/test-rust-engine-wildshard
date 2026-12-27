// Pictures of the clean room itself, for comparing. Never an input to the zone.
//   node tools/shoot-room.ts <built room folder> <output folder> [camera,camera|all]
// CAMERAS=<file> takes other eyes than cameras.json, SIZE=1920x1080 another size than 1280x720.
// The room is built from the pinned commit with one thing added in src/stage.ts, beside `__ready`: window.__G = G
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { Chrome, sleep } from '../../../tools/flight/src/chrome.ts';
import { MOOD_NAME } from '../src/hour.ts';

const [dist, out, only = 'all'] = process.argv.slice(2);
const cameras = JSON.parse(readFileSync(process.env.CAMERAS ?? new URL('cameras.json', import.meta.url), 'utf8')) as Record<string, { eye: number[]; at: number[]; fov: number }>;
const [W, H] = (process.env.SIZE ?? '1280x720').split('x').map(Number) as [number, number];
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
const server = createServer((q, r) => {
  try { const p = join(dist, new URL(q.url!, 'http://x').pathname.replace(/\/$/, '/index.html')), body = readFileSync(p); r.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); r.end(body); } catch { r.writeHead(404); r.end(); }
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
mkdirSync(out, { recursive: true });
const chrome = await Chrome.start({ headed: false, width: W, height: H, flags: ['--use-angle=metal', '--hide-scrollbars', '--mute-audio'] });
try {
  await chrome.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await chrome.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/?fresh&tier=desktop&q=3&res=1`);
  if (!await chrome.waitFor('!!(window.__ready && window.__G && __G.camera)', 300_000)) throw new Error('the room did not start: ' + JSON.stringify(chrome.console.slice(0, 5)));
  await sleep(4000);
  // Always the hour that the zone has; no interface, nobody about, no flying sand.
  await chrome.evaluate(`(() => {
    const s = document.createElement('style'); s.textContent = 'body *{visibility:hidden!important} body>canvas:first-of-type,canvas#game,canvas#c{visibility:visible!important}'; document.head.append(s);
    for (const k of Object.keys(__G.MOODS)) if (k !== '${MOOD_NAME}') __G.MOODS[k] = structuredClone(__G.MOODS['${MOOD_NAME}']);
    __G.setMood('${MOOD_NAME}', 0);
  })()`);
  const kids = await chrome.evaluate<string>(`JSON.stringify(__G.scene.children.map((o) => [o.name || o.type, o.visible, o.children.length, !!(() => { let k = false; o.traverse((c) => { k ||= !!c.isSkinnedMesh || !!c.isPoints || !!c.isSprite; }); return k; })()]))`);
  if (process.env.LIST) console.log(kids);
  for (const [name, c] of Object.entries(cameras)) {
    if (only !== 'all' && !only.split(',').includes(name)) continue;
    await chrome.evaluate(`(() => { const e = ${JSON.stringify(c.eye)}, a = ${JSON.stringify(c.at)}; __G.look(e[0], e[2], e[1] - __G.terrain.heightAt(e[0], e[2]), ...a, ${c.fov});
      if (!window.__hide) { window.__hide = () => { __G.setMood('${MOOD_NAME}', 0); for (const o of __G.scene.children) { let k = false; o.traverse((c) => { k ||= !!c.isSkinnedMesh || !!c.isPoints || !!c.isSprite; }); if (k) o.visible = false; } if (__G.playerRig?.group) __G.playerRig.group.visible = false; for (const k of ['cloak', 'scarfA', 'scarfB', 'reins']) if (__G.playerRig?.[k]?.mesh) __G.playerRig[k].mesh.visible = false; }; __G.stage.late.push(window.__hide); } })()`);
    await sleep(5000);
    const seen = await chrome.evaluate<string>(`JSON.stringify({ at: __G.camera.position.toArray().map((v) => +v.toFixed(1)), triangles: __G.renderer.info.render.triangles })`);
    const { data } = await chrome.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 }) as { data: string };
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64')); console.log(name, seen);
  }
  if (chrome.console.length) console.log(chrome.console.slice(0, 5));
} finally { await chrome.close(); server.close(); }
