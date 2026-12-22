// Pictures of the original game, for comparing. Also saves its sign picture, which the zone does use.
//   node tools/shoot-room.ts <built game folder> <output folder> [camera,camera|all|signs]
// People, rain and effects are hidden, because the zone is the world only.
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { Chrome, sleep } from '../../../tools/flight/src/chrome.ts';
const [dist, out, only = 'all'] = process.argv.slice(2);
const cameras = JSON.parse(readFileSync(new URL('cameras.json', import.meta.url), 'utf8'));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
const server = createServer((q, r) => {
  try { const p = join(dist, new URL(q.url!, 'http://x').pathname.replace(/\/$/, '/index.html')); const body = readFileSync(p); r.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); r.end(body); } catch { r.writeHead(404); r.end(); }
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
mkdirSync(out, { recursive: true });
const chrome = await Chrome.start({ headed: false, width: 1280, height: 720, flags: ['--use-angle=metal', '--hide-scrollbars'] });
try {
  await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await chrome.goto(`http://127.0.0.1:${(server.address() as any).port}/?notitle`);
  if (!await chrome.waitFor('!!window.__dbg', 180_000)) throw new Error('the game did not start: ' + JSON.stringify(chrome.console.slice(0, 5)));
  await chrome.evaluate(`(() => {
    const s = document.createElement('style'); s.textContent = 'body *{visibility:hidden!important} #gl{visibility:visible!important}'; document.head.append(s);
    const d = __dbg, p = d.pipe, draw = p.render.bind(p), r = d.game.rides;
    const ours = new Set([...(r?.train?.cars ?? []).map((c) => c.group), ...(r?.cable?.cars ?? []).flatMap((c) => [c.group, ...c.line]), r?.lift?.group]);
    p.adapt = () => {};
    p.render = () => {
      const put = [];
      for (const o of p.scene.children) if (!(/^(level-|shaft-|skeleton)/.test(o.name) || ours.has(o)) && o.visible) { o.visible = false; put.push(o); }
      d.shared.uWorldFx.value.set(1, 1, 0.5, 0);           // lamps on, wet streets, drizzle, no lightning
      for (const v of d.shared.uPLCol.value) v.set(0, 0, 0);
      p.comp.uniforms.uDamage.value = 0; p.comp.uniforms.uSpeed.value = 0; p.comp.uniforms.uFade.value = 0;
      draw(); for (const o of put) o.visible = true;
    };
  })()`);
  if (only === 'signs' || only === 'all') {
    const png = await chrome.evaluate<string>(`__dbg.city.atlas.texture.image.toDataURL('image/png').split(',')[1]`);
    writeFileSync(join(out, 'signs.png'), Buffer.from(png, 'base64')); console.log('signs.png', png.length * .75 | 0, 'bytes');
  }
  let level = 0;
  for (const [name, c] of Object.entries<any>(cameras).filter(([, c]: any) => !c.travel).sort((a: any, b: any) => (a[1].all ? 1 : 0) - (b[1].all ? 1 : 0))) {
    if (only !== 'all' && !only.split(',').includes(name)) continue;
    if (level !== c.level) { await chrome.evaluate(`(async () => { await __dbg.go(${c.level}, 30, 60); })()`); level = c.level; }
    await chrome.evaluate(`__dbg.game.city.setActive(${c.level}, true)`);
    if (c.all) await chrome.evaluate(`(async () => { const city = __dbg.city; city.drop = () => {}; for (let L = 1; L <= 9; L++) { const b = await city.ensure(L); b.group.visible = true; city.shafts.lod[L].visible = false; } })()`);
    await chrome.evaluate(`__dbg.look(${[...c.eye, ...c.at, c.fov].join(',')})`);
    await sleep(3000);
    const seen = await chrome.evaluate(`JSON.stringify({ level: __dbg.game.level, frames: __dbg.frames, ms: Math.round(__dbg.ms), tris: __dbg.pipe.renderer.info.render.triangles, calls: __dbg.pipe.renderer.info.render.calls })`);
    const { data } = await chrome.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64')); console.log(name, seen);
  }
  if (chrome.console.length) console.log(chrome.console.slice(0, 5));
} finally { await chrome.close(); server.close(); }
