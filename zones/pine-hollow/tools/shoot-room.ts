// Pictures of the clean room itself, for comparing. Never an input to the zone.
//   node tools/shoot-room.ts <built room folder> <output folder> [camera,camera|all]
// SOFT=1 draws on Chrome's software renderer, without the graphics card, and refuses to draw on any other.
// The room must be built from the pinned commit with one line added in main.ts, so a camera can be set from outside:
//   free = globalThis.__free ?? free;   just before `if (free) {`, and free[5] as the field of view
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { Chrome, sleep } from '../../../tools/flight/src/chrome.ts';

const [dist, out, only = 'all'] = process.argv.slice(2);
const cameras = JSON.parse(readFileSync(new URL('cameras.json', import.meta.url), 'utf8')) as Record<string, { eye: number[]; at: number[]; fov: number; clear?: boolean }>;
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
const server = createServer((q, r) => {
  if (q.url === '/blank.html') { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<title>blank</title>'); return; }
  try { const p = join(dist, new URL(q.url!, 'http://x').pathname.replace(/\/$/, '/index.html')), body = readFileSync(p); r.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); r.end(body); } catch { r.writeHead(404); r.end(); }
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
mkdirSync(out, { recursive: true });
const chrome = await Chrome.start({ headed: false, width: 1280, height: 720, flags: [...(process.env.SOFT ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader'] : ['--use-angle=metal']), '--hide-scrollbars'] });
try {
  await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  if (process.env.SOFT) {
    await chrome.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/blank.html`);
    const made = await chrome.evaluate<string>(`(() => { const g = document.createElement('canvas').getContext('webgl2'), e = g?.getExtension('WEBGL_debug_renderer_info'); return g ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'none'; })()`);
    if (!made.includes('SwiftShader')) throw new Error(`SOFT=1 was asked for, and the page gets '${made}'`);
    console.log(made);
  }
  await chrome.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/?new&nohud&ui=desktop&abs&cam=0,20,60,0,0`);
  if (!await chrome.waitFor('!!(window.__ph && window.__ph.director)', 240_000)) throw new Error('the room did not start: ' + JSON.stringify(chrome.console.slice(0, 5)));
  await chrome.evaluate(`(() => { const s = document.createElement('style'); s.textContent = 'body *{visibility:hidden!important} #game{visibility:visible!important}'; document.head.append(s); })()`);
  // Its weather adds mist as it likes: hold the haze at the forest's own, or at none for the pictures that say `clear`.
  await chrome.evaluate(`(() => { const f = __ph.gfx.fog; Object.defineProperty(f, 'far', { get: () => (window.__clear ? 0 : 0.00435), set() {} }); Object.defineProperty(f, 'near', { get: () => (window.__clear ? 0 : 1.15), set() {} }); })()`);
  // Its story is told, as in the zone, and its weather stands still: damp ground, a little cloud, no rain.
  await chrome.evaluate(`(() => { const p = __ph, q = p.game.quests; q.isDone = () => true; q.isStepReached = () => true; p.game.home.ridden.add('whisper_lift'); for (const [k, v] of Object.entries({ rain: 0, cloud: 0.18, soil: 0.55, needles: 0 })) Object.defineProperty(p.wx, k, { get: () => v, set() {} }); })()`);
  // Once its hunter has been below or in the tree, the room draws no more of the forest: those pictures come last.
  const realmOf = (name: string): string => cameras[name].eye[1] < -15 ? 'mines' : /^hollow-(?!door)/.test(name) ? 'heartwood' : '';
  const list = Object.keys(cameras).filter((n) => only === 'all' || only.split(',').includes(n)).sort((a, b) => Number(!!realmOf(a)) - Number(!!realmOf(b)));
  for (const name of list) {
    const c = cameras[name];
    const d = c.at.map((v, i) => v - c.eye[i]), yaw = Math.atan2(-d[0], -d[2]), pitch = Math.atan2(d[1], Math.hypot(d[0], d[2]));
    await chrome.evaluate(`(() => { window.__clear = ${!!c.clear}; window.__free = ${JSON.stringify([...c.eye, yaw, pitch, c.fov])}; const a = __ph.avatar; a.group.visible = false; __ph.creatures.group.visible = false; __ph.actors.group.visible = false; })()`);
    // Under the ground, and in the giant tree, the room only shows the realm its hunter is in.
    const realm = realmOf(name);
    if (realm) {
      await chrome.evaluate(`__ph.world.ensureRealm('${realm}')`, 120_000);
      await chrome.evaluate(`(() => { clearInterval(window.__hold); window.__hold = setInterval(() => __ph.player.teleport(${c.eye[0]}, ${c.eye[1] - 1.6}, ${c.eye[2]}), 100); })()`);
      await sleep(4000);
    } else await chrome.evaluate(`clearInterval(window.__hold)`);
    await sleep(process.env.SOFT ? 25_000 : 5000);
    const seen = await chrome.evaluate<string>(`(() => { const g = __ph.gfx, i = g.renderer.info.render; __ph.avatar.group.visible = false; return JSON.stringify({ at: g.camera.position.toArray().map((v) => +v.toFixed(1)), fov: g.camera.fov, exposure: +g.exposure.toFixed(2), haze: +g.fog.far.toFixed(4), tris: i.triangles, calls: i.calls }); })()`);
    const { data } = await chrome.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 }) as { data: string };
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64')); console.log(name, seen);
  }
  if (chrome.console.length) console.log(chrome.console.slice(0, 5));
} finally { await chrome.close(); server.close(); }
