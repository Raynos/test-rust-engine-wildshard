// Pictures of the clean room itself, for comparing. Never an input to the zone.
//   node tools/room-pictures.ts <built room folder> <output folder> [camera,camera|all] [hour]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chrome, sleep } from '../../../tools/flight/src/chrome.ts';
import { HOUR } from '../shaders/common.ts';
import { serveRoom } from './serve-room.ts';

const [dist, out, only = 'all', hour = String(HOUR)] = process.argv.slice(2);
const cameras = JSON.parse(readFileSync(process.env.CAMERAS ?? new URL('room-cameras.json', import.meta.url), 'utf8'));
const { port, close } = await serveRoom(dist);
// Each picture at each of SIZES, as PNG, with the size in its name. SIZES= (empty) gives one JPEG of 1280 x 720.
const sizes = (process.env.SIZES ?? '3456x2234,1920x1080').split(',').filter(Boolean).map((s) => s.split('x').map(Number));
mkdirSync(out, { recursive: true });

// Clear weather, no fights, no talk, no screen furniture, and no hole cut through the trees to the hidden rider.
const STAGE = `(() => {
  const g = __game, s = document.createElement('style'); s.textContent = '#ui{opacity:0!important}'; document.head.append(s);
  // Under load the room draws fewer pixels, down to 0.55 of its size. Not in a picture to compare with.
  g.engine.dynamicRes = false; g.engine.renderScale = 1; g.engine.buildTargets();
  g.menus.close(); g.combat.enc.clear(); g.combat.enc.scan = () => {}; g.weather.force('clear', { x: 0, z: 0, r: 10 }, 1e9); g.world.sky.rate = 0;
  let u = null; g.world.flora.group.traverse((o) => { if (!u && o.material?.uniforms?.uFocus) u = o.material.uniforms.uFocus; });
  if (u) { const v = u.value, set = v.set.bind(v); v.set = (x, y, z) => set(x, y, z, 0); v.w = 0; }
})()`;
const chrome = await Chrome.start({ headed: false, width: 1280, height: 720, flags: ['--use-angle=metal', '--hide-scrollbars'] });
try {
  await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await chrome.goto(`http://127.0.0.1:${port}/?q=high&shots&nohud&nosave&hour=${hour}&freeze`);
  if (!await chrome.waitFor('!!(window.__game && __game.hud && __game.hud.mapImage && __game.world.cliffs)', 180_000)) throw new Error('the room did not start: ' + JSON.stringify(chrome.console.slice(0, 5)));
  await chrome.evaluate(STAGE);
  for (const [name, c] of Object.entries<any>(cameras)) {
    if (only !== 'all' && !only.split(',').includes(name)) continue;
    // The room's shadows and near grass follow the lens, and the rider has to be close: stand them there, unseen.
    const hold = `(() => {
      const g = __game, r = g.rig, V = r.cam.position.constructor;
      g.director.queue.length = 0; if (g.director.session || g.director.dialogue) g.director.close();
      g.world.sky.hour = ${hour}; g.player.teleport(${c.eye[0]}, ${c.under ? c.eye[1] - 1.7 : `g.world.ground(${c.eye[0]}, ${c.eye[2]}) + .1`}, ${c.eye[2]}, 0);
      if (g.player.room !== '${c.under ?? ''}') { g.player.room = '${c.under ?? ''}'; g.player.setUnderground(${!!c.under}); }
      g.player.human.root.visible = false; g.steed.visible = false; r.trauma = 0; r.recoil = 0;
      r.cine = { pos: new V(${c.eye}), look: new V(${c.at}), fov: ${c.fov}, blend: 1, raw: true }; r.cineW = 1;
    })()`;
    for (const until = Date.now() + 6000; Date.now() < until;) { await chrome.evaluate(hold); await sleep(60); }
    const seen = await chrome.evaluate(`(() => { const e = __game.engine, c = e.camera; let u = null; e.scene.traverse((o) => { u ??= o.material?.uniforms?.uCloud?.value; }); return JSON.stringify({ cloud: u?.toArray().map((v) => +v.toFixed(3)), weather: +__game.weather.cloud.toFixed(3), at: c.position.toArray().map((v) => +v.toFixed(1)), fov: +c.fov.toFixed(1), hour: __game.world.sky.hour, calls: e.drawCalls, triangles: e.triangles }); })()`);
    for (const size of sizes.length ? sizes : [null]) {
      if (size) { await chrome.send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false }); for (const until = Date.now() + 2500; Date.now() < until;) { await chrome.evaluate(hold); await sleep(60); } }
      const { data } = await chrome.send('Page.captureScreenshot', size ? { format: 'png' } : { format: 'jpeg', quality: 92 });
      writeFileSync(join(out, size ? `${name}-${size.join('x')}.png` : `${name}.jpg`), Buffer.from(data, 'base64')); console.log(name, seen, await chrome.evaluate(`(() => { const e = __game.engine; return e.quality.name + ' ' + e.sceneRT.width + 'x' + e.sceneRT.height; })()`));
    }
  }
  if (chrome.console.length) console.log(chrome.console.slice(0, 5));
} finally { await chrome.close(); close(); }
