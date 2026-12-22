// Pictures of the clean room itself, for comparing. Never an input to the zone.
//   node tools/room-pictures.ts <built room folder> <output folder> [camera,camera|all] [hour]
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { Chrome, sleep } from '../../../tools/flight/src/chrome.ts';

const [dist, out, only = 'all', hour = '17'] = process.argv.slice(2);
const cameras = JSON.parse(readFileSync(new URL('room-cameras.json', import.meta.url), 'utf8'));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.webp': 'image/webp', '.json': 'application/json' };
const server = createServer((q, r) => {
  try {
    const p = join(dist, new URL(q.url!, 'http://x').pathname.replace(/\/$/, '/index.html')), data = readFileSync(p);
    r.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); r.end(data);
  } catch { r.writeHead(404); r.end(); }
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
mkdirSync(out, { recursive: true });

// Clear weather, no fights, no talk, no screen furniture, and no hole cut through the trees to the hidden rider.
const STAGE = `(() => {
  const g = __game, s = document.createElement('style'); s.textContent = '#ui{opacity:0!important}'; document.head.append(s);
  g.menus.close(); g.combat.enc.clear(); g.combat.enc.scan = () => {}; g.weather.force('clear', { x: 0, z: 0, r: 10 }, 1e9); g.world.sky.rate = 0;
  let u = null; g.world.flora.group.traverse((o) => { if (!u && o.material?.uniforms?.uFocus) u = o.material.uniforms.uFocus; });
  if (u) { const v = u.value, set = v.set.bind(v); v.set = (x, y, z) => set(x, y, z, 0); v.w = 0; }
})()`;
const chrome = await Chrome.start({ headed: false, width: 1280, height: 720, flags: ['--use-angle=metal', '--hide-scrollbars'] });
try {
  await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await chrome.goto(`http://127.0.0.1:${(server.address() as any).port}/?q=high&shots&nohud&nosave&hour=${hour}&freeze`);
  if (!await chrome.waitFor('!!(window.__game && __game.hud && __game.hud.mapImage && __game.world.cliffs)', 180_000)) throw new Error('the room did not start: ' + JSON.stringify(chrome.console.slice(0, 5)));
  await chrome.evaluate(STAGE);
  for (const [name, c] of Object.entries<any>(cameras)) {
    if (only !== 'all' && !only.split(',').includes(name)) continue;
    // The room's shadows and near grass follow the lens, and the rider has to be close: stand them there, unseen.
    const hold = `(() => {
      const g = __game, r = g.rig, V = r.cam.position.constructor;
      g.director.queue.length = 0; if (g.director.session || g.director.dialogue) g.director.close();
      g.world.sky.hour = ${hour}; g.player.teleport(${c.eye[0]}, g.world.ground(${c.eye[0]}, ${c.eye[2]}) + .1, ${c.eye[2]}, 0);
      g.player.human.root.visible = false; g.steed.visible = false; r.trauma = 0; r.recoil = 0;
      r.cine = { pos: new V(${c.eye}), look: new V(${c.at}), fov: ${c.fov}, blend: 1, raw: true }; r.cineW = 1;
    })()`;
    for (const until = Date.now() + 6000; Date.now() < until;) { await chrome.evaluate(hold); await sleep(60); }
    const seen = await chrome.evaluate(`(() => { const e = __game.engine, c = e.camera; let u = null; e.scene.traverse((o) => { u ??= o.material?.uniforms?.uCloud?.value; }); return JSON.stringify({ cloud: u?.toArray().map((v) => +v.toFixed(3)), weather: +__game.weather.cloud.toFixed(3), at: c.position.toArray().map((v) => +v.toFixed(1)), fov: +c.fov.toFixed(1), hour: __game.world.sky.hour, calls: e.drawCalls, triangles: e.triangles }); })()`);
    const { data } = await chrome.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64')); console.log(name, seen);
  }
  if (chrome.console.length) console.log(chrome.console.slice(0, 5));
} finally { await chrome.close(); server.close(); }
