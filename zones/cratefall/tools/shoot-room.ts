// Pictures of the clean room itself, for comparing. Never an input to the zone.
//   node tools/shoot-room.ts <built room folder> <output folder> [camera,camera|all] [hour]
// SIZE=3456x2234 and CAMERAS=<other file> in the environment, as in Signal Dunes' tool.
import { HOUR } from '../src/hour.ts';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { Chrome, sleep } from '../../../tools/flight/src/chrome.ts';

const [dist, out, only = 'all', hour = `${HOUR}`] = process.argv.slice(2);
const cameras = JSON.parse(readFileSync(process.env.CAMERAS ?? new URL('cameras.json', import.meta.url), 'utf8')) as Record<string, { eye: number[]; at: number[]; fov: number; inside?: string }>;
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png' };
const server = createServer((q, r) => {
  try { const p = join(dist, new URL(q.url!, 'http://x').pathname.replace(/\/$/, '/index.html')), body = readFileSync(p); r.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); r.end(body); } catch { r.writeHead(404); r.end(); }
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
mkdirSync(out, { recursive: true });
const [W, H] = (process.env.SIZE ?? '1280x720').split('x').map(Number) as [number, number];
const chrome = await Chrome.start({ headed: false, width: W, height: H, flags: ['--use-angle=metal', '--hide-scrollbars', '--mute-audio'] });
try {
  await chrome.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await chrome.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/?dev`);
  if (!await chrome.waitFor('!!(window.game && game.started && game.cameraRig && game.chunks)', 300_000)) throw new Error('the room did not start: ' + JSON.stringify(chrome.console.slice(0, 5)));
  await sleep(6000);
  // One hour, clear weather, an eye that doesn't adapt, nobody about and no interface.
  await chrome.evaluate(`(() => {
    const s = document.createElement('style'); s.textContent = 'body *{visibility:hidden!important} canvas#c{visibility:visible!important}'; document.head.append(s);
    const g = game, e = g.env; e.clockRunning = false; e.hour = e.forcedHour = ${hour}; e.forcedWeather = 'clear'; g.renderer.meter.lock = 1; g.renderer.autoRes = false; g.hideHud = true;
    window.__view = { eye: [0, 5, 0], at: [-50, 5, 0] };
    const V = g.camera.position.constructor, p = new V(), l = new V();
    window.__film = () => g.cameraRig.startCine({ pos: () => p.set(...__view.eye), look: () => l.set(...__view.at), fov: 60, letterbox: false }, true); __film();
    const draw = g.renderer.render.bind(g.renderer);
    g.renderer.render = (scene, camera, dt) => {
      g.renderer.post.letterbox = 0; const c = g.cameraRig.cine; if (c) c.fov = __view.fov ?? 60;
      for (const m of g.mobs.list) (m.root ?? m.group ?? m.rig?.root ?? {}).visible = false;
      for (const n of g.npcs?.list ?? []) (n.root ?? n.group ?? n.rig?.root ?? {}).visible = false;
      if (g.player.root) g.player.root.visible = false;
      // The room cuts the leaves that stand between the camera and its hero, however far the hero is: from an eye of its own that empties every crown in the middle.
      scene.traverse((o) => { if (o.isSkinnedMesh) o.visible = false; for (const m of [o.material].flat()) { const u = m && g.renderer.gl.properties.get(m)?.uniforms; if (u?.uHero && u.uHeroV) { u.uHero.value = 0; u.uHeroV.value.w = 0; } } });
      draw(scene, camera, dt);
    };
    for (let i = 0; i < 200; i++) e.update(.25, g.camera, g.player.pos, g.renderer);
  })()`);
  let inside = '';
  for (const [name, c] of Object.entries(cameras)) {
    if (only !== 'all' && !only.split(',').includes(name)) continue;
    if ((c.inside ?? '') !== inside && c.inside) { await chrome.evaluate(`(() => { const n = ${JSON.stringify(c.inside)}, h = game.hooks[n]; if (h) h(); else { const i = game.interact.list.find((q) => q.label === n); if (!i) throw new Error('no way in: ' + n); i.onUse(); } })()`); inside = c.inside; await sleep(9000); await chrome.evaluate('__film()'); await sleep(1500); }
    await chrome.evaluate(`Object.assign(__view, ${JSON.stringify(c)})`);
    await sleep(4000);
    const seen = await chrome.evaluate<string>(`JSON.stringify({ at: game.camera.position.toArray().map((v) => +v.toFixed(1)), fov: game.camera.fov, hour: +game.env.hour.toFixed(2), exposure: game.renderer.post.exposure, sun: game.env.sun.intensity, triangles: game.renderer.gl.info.render.triangles })`);
    const { data } = await chrome.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 }) as { data: string };
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64')); console.log(name, seen);
  }
  if (chrome.console.length) console.log(chrome.console.slice(0, 5));
} finally { await chrome.close(); server.close(); }
