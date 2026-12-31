// Pictures of the clean room itself, for comparing. Never an input to the zone.
//   node tools/room-pictures.ts <built room folder> <output folder> [camera,camera|all]
// SOFT=1 draws on Chrome's software adapters, without the graphics card, and refuses to draw on any other.
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { Chrome, sleep } from '../../../tools/flight/src/chrome.ts';

const [dist, out, only = 'all'] = process.argv.slice(2);
const cameras = JSON.parse(readFileSync(new URL('room-cameras.json', import.meta.url), 'utf8'));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.jpg': 'image/jpeg' };
const server = createServer((q, r) => {
  if (q.url === '/blank.html') { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<title>blank</title>'); return; }
  try {
    const p = join(dist, new URL(q.url!, 'http://x').pathname.replace(/\/$/, '/index.html')), data = readFileSync(p);
    r.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); r.end(data);
  } catch { r.writeHead(404); r.end(); }
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
mkdirSync(out, { recursive: true });

const chrome = await Chrome.start({ headed: false, width: 1280, height: 720, flags: ['--enable-unsafe-webgpu', ...(process.env.SOFT ? ['--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader'] : ['--use-angle=metal']), '--hide-scrollbars'] });
try {
  await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  if (process.env.SOFT) {
    await chrome.goto(`http://127.0.0.1:${(server.address() as any).port}/blank.html`);
    const made = await chrome.evaluate<string>(`(async () => { const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }), g = document.createElement('canvas').getContext('webgl2'), e = g?.getExtension('WEBGL_debug_renderer_info'); return (a?.info.architecture ?? 'none') + ' ' + (g ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'none'); })()`);
    if (!/^(swiftshader|none) (none|.*SwiftShader)/.test(made)) throw new Error(`SOFT=1 was asked for, and the page gets '${made}'`);
    console.log(made);
  }
  await chrome.goto(`http://127.0.0.1:${(server.address() as any).port}/?new&peace&fly=250,300,250,0,0,50`);
  // In software a frame takes seconds, and nothing answers meanwhile.
  if (process.env.SOFT) { const send = chrome.send.bind(chrome); chrome.send = (m, p, t) => send(m, p, t ?? 900_000); }
  if (!await chrome.waitFor('!!(window.__bc && __bc.game && __bc.game.frames > 3 && __bc.game.horse)', process.env.SOFT ? 1_500_000 : 400_000)) throw new Error('the room did not start: ' + JSON.stringify(chrome.console.slice(0, 5)));
  await chrome.evaluate(`(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { opacity: 0 !important } canvas { opacity: 1 !important }'; document.head.append(s); })()`);
  // The town as the zone has it (src/build-room.ts LAST), and not as it is before the first deed.
  await chrome.evaluate(`(() => { const t = __bc.game.townStage; t.due = () => 4; t.cut(4); })()`);
  for (const [name, c] of Object.entries<any>(cameras)) {
    if (only !== 'all' && !only.split(',').includes(name)) continue;
    const e = c.eye.map((v: number) => v + 250), a = c.at.map((v: number) => v + 250), d = a.map((v: number, i: number) => v - e[i]), deg = 180 / Math.PI;
    // The room's near shadows and its nearest lamps follow the drifter, so they stand under the lens, unseen.
    const hold = `(() => {
      const g = __bc.game; g.fly = [${e}, ${Math.atan2(d[0], d[2]) * deg}, ${Math.atan2(d[1], Math.hypot(d[0], d[2])) * deg}, ${c.fov}];
      const x = ${e[0]} + ${d[0]} * .2, z = ${e[2]} + ${d[2]} * .2, top = g.terrain.heightAt(x, z);
      g.player.pos.set(x, ${e[1]} < top ? ${e[1]} : top + .1, z); g.player.vel.set(0, 0, 0); g.state.hp = g.state.maxHp;
      g.player.human.root.visible = false; if (g.horse.body) g.horse.body.root.visible = false;
    })()`;
    for (const until = Date.now() + (process.env.SOFT ? 45_000 : 9000); Date.now() < until;) { await chrome.evaluate(hold); await sleep(50); }
    const seen = await chrome.evaluate(`(() => { const g = __bc.game, c = g.gfx.camera; return JSON.stringify({ frames: g.frames, time: +g.time.toFixed(1), eye: +g.gfx.eye?.toFixed(3), at: c.position.toArray().map((v) => +v.toFixed(1)), fov: c.fov, ms: +g.ms.toFixed(1), tri: g.gfx.renderer.info.render.triangles, calls: g.gfx.renderer.info.render.calls, train: +g.train.s.toFixed(1) }); })()`);
    const { data } = await chrome.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64')); console.log(name, seen);
  }
  if (chrome.console.length) console.log(chrome.console.slice(0, 5));
} finally { await chrome.close(); server.close(); }
