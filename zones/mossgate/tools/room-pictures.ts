// Pictures of the clean room itself, for comparing. Never an input to the zone.
//   node tools/room-pictures.ts <built room folder> <output folder> [camera,camera|all] [hour]
// The room's dist/ can be older than the pinned commit: build that commit in a scratch folder and give that.
// room-cameras.json: eye and at; "over": true means their heights are metres over the land.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chrome, sleep } from '../../../tools/flight/src/chrome.ts';
import { serveRoom } from './serve-room.ts';

const [dist, out, only = 'all', hour = '7.5'] = process.argv.slice(2);
const cameras = JSON.parse(readFileSync(process.env.CAMERAS ?? new URL('room-cameras.json', import.meta.url), 'utf8'));
const { port, close } = await serveRoom(dist);
// Each picture at each of SIZES, as PNG, with the size in its name. SIZES= (empty) gives one JPEG of 1280 x 720.
const sizes = (process.env.SIZES ?? '3456x2234,1920x1080').split(',').filter(Boolean).map((s) => s.split('x').map(Number));
mkdirSync(out, { recursive: true });

// The whole land awake (ASLEEP=1: as a new player finds it), every fire lit, the clock stopped, clear weather, nobody about, and nothing on the screen but the picture.
const STAGE = `(() => {
  const g = __mg, s = document.createElement('style'); s.textContent = '#ui{display:none!important}'; document.head.append(s);
  const sky = g.world.sky, V = g.player.pos.constructor;
  sky.running = false;
  if (!${!!process.env.ASLEEP}) { g.world.map.baseWake = 1; g.world.map.dirty = true; for (const f of g.world.fires.all()) g.world.fires.light(f.id, true); }
  // Everything the game added to the scene after the world: people, beasts, chests, rigs.
  const kids = g.engine.scene.children, last = kids.indexOf(g.world.particles.group);
  window.__added = kids.slice(last + 1).map((o) => (o.name || o.type) + ':' + o.children.length);
  window.__cast = kids.slice(last + 1);
  // Only the world runs; the lens and the "player" (whom shadows and grass follow) are ours. Within 15 m the room
  // cuts trees away between them, so the player stands 16 m ahead.
  // Under load the room draws fewer pixels and thins its grass to half. Not in a picture to compare with.
  const e = g.engine; e.governor = () => {}; e.dynScale = 1; e.detail = 1; e.resize();
  g.systems.length = 0; g.player.update = () => {}; g.hud.update = () => {}; g.audio.update = () => {};
  window.__view = null;
  g.cam.update = () => {
    const c = g.engine.camera, v = window.__view; if (!v) return;
    c.fov = v.fov; c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); c.up.set(0, 1, 0);
    c.position.set(...v.eye); c.lookAt(...v.at); c.updateMatrixWorld();
    const d = new V(...v.at).sub(c.position).normalize();
    g.player.pos.copy(c.position).addScaledVector(d, 16);
    sky.overcast = 0; sky.mistfall = 0; sky.tod = v.hour / 24;
    for (const o of window.__cast) o.visible = false;
  };
  g.cam.frameFall = () => {};
})()`;
const chrome = await Chrome.start({ headed: false, width: 1280, height: 720, flags: ['--use-angle=metal', '--hide-scrollbars'] });
try {
  await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await chrome.goto(`http://127.0.0.1:${port}/?hud=off`);
  if (!await chrome.waitFor('!!window.__mg', 240_000)) throw new Error('the room did not start: ' + JSON.stringify(chrome.console.slice(0, 5)));
  await chrome.evaluate(STAGE);
  console.log('added by the game:', await chrome.evaluate('window.__added.join(" ")'));
  for (const [name, c] of Object.entries<any>(cameras)) {
    if (only !== 'all' && !only.split(',').includes(name)) continue;
    const seen = await chrome.evaluate(`(() => {
      const c = ${JSON.stringify(c)}, H = __mg.world.H, up = (p) => c.over ? [p[0], +(H.h(p[0], p[2]) + p[1]).toFixed(2), p[2]] : p;
      window.__view = { eye: up(c.eye), at: up(c.at), fov: c.fov ?? 56, hour: ${hour} }; return JSON.stringify(window.__view);
    })()`);
    await sleep(c.settle ?? 5000); // the air of each country eases in over seconds
    const live = await chrome.evaluate(`(() => { const s = __mg.world.sky, m = __mg.world.grass.group.children[0].material.uniforms, r = (v) => v?.toArray ? v.toArray().map((x) => +x.toFixed(4)) : v;
      return JSON.stringify(Object.fromEntries(['uSunDir','uSunColor','uSkyColor','uGroundColor','uFogColor','uFogSun','uFog','uLamp','uDawn','uAfterglow','uCloudCover'].map((k) => [k, r(m[k].value)]).concat(Object.entries(s.u).filter(([k]) => /Zenith|Horizon|Disk|Lit|Shade|Stars/.test(k)).map(([k, u]) => [k, r(u.value)])))); })()`);
    for (const size of sizes.length ? sizes : [null]) {
      if (size) { await chrome.send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false }); await sleep(2500); }
      const { data } = await chrome.send('Page.captureScreenshot', size ? { format: 'png' } : { format: 'jpeg', quality: 92 });
      writeFileSync(join(out, size ? `${name}-${size.join('x')}.png` : `${name}.jpg`), Buffer.from(data, 'base64')); console.log(name, seen, await chrome.evaluate(`(() => { const e = __mg.engine, c = e.renderer.domElement; return e.quality.name + ' ' + c.width + 'x' + c.height + ' detail ' + e.detail; })()`), process.env.LIVE ? live : '');
    }
  }
  if (chrome.console.length) console.log(chrome.console.slice(0, 5));
} finally { await chrome.close(); close(); }
