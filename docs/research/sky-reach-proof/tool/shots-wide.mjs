// node shots.mjs orig|view : the same lenses in the original room and in the plain viewer
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const { connect } = await import('/Users/raynos/projects/games/wildshard/shard-showcase/tmp/mmo-trailer/rooms/pine-hollow-clean-room/tools/media/cdp.mjs');
const O = '/private/tmp/claude-501/s/418837297372/scratchpad/out/sky/shots'; mkdirSync(O, { recursive: true });
const d1 = 1000, dir = [0.68, 0.26, 0.685];
export const LENS = {
  air: { pos: [330, 530, 330], at: [0, 235, 0], fov: 60, thin: 1 },
  km: { pos: [dir[0] * d1, 250 + dir[1] * d1, dir[2] * d1], at: [0, 235, 0], fov: 32, thin: -1 },
  mid: { pos: [-20, 300, 150], at: [-60, 262, 10], fov: 58, thin: 1 },
  under: { pos: [60, 160, 130], at: [0, 235, 20], fov: 58, thin: 1 },
  near: { pos: [-133, 266, 44], at: [-150, 258, 10], fov: 58, thin: 1 },
};
const P = await connect((await (await fetch('http://127.0.0.1:9377/json/version')).json()).webSocketDebuggerUrl);
const shot = async (n) => { const r = await P.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${O}/${n}.png`, Buffer.from(r.data, 'base64')); };
const mode = process.argv[2], only = process.argv[3]?.split(',');
if (mode === 'orig') {
  console.log(await P.eval(`(async () => { if (!TRAILER.booted) await TRAILER.boot({ name: 'x' }); const A = MEDIA_ADAPTER; A.clean && A.clean(true); if (TRAILER && A.trailer.hud) A.trailer.hud(false); A.clear(); __media.real = 3; __media.fast = true; MMO_ZONES[ZONE].origin;
    const st = document.createElement('style'); st.textContent = 'body *{visibility:hidden!important} canvas{visibility:visible!important}'; document.head.append(st);
    [...document.querySelectorAll('canvas')].forEach((c) => { if (c !== X.renderers[0].domElement) c.style.cssText += ';display:none!important'; }); return 'ok'; })()`));
  for (const [n, L] of Object.entries(LENS)) { if (only && !only.includes(n)) continue;
    for (const sky of [true, false]) {
      const r = await P.eval(`(async () => { __media.thaw(); const g = MEDIA_ADAPTER.g; g.sky.group.visible = ${sky}; const L = ${JSON.stringify(L)}; g.engine.camera.far = 9000; BK.set(g.engine.renderer.getContext(), L.thin < 0 ? -1 : 0); MEDIA.cam({ pos: () => L.pos, at: () => L.at, fov: L.fov }); await MEDIA.frames(100); g.engine.camera.far = 9000; g.sky.group.visible = ${sky}; await MEDIA.frames(4); __media.real = 3; await MEDIA.frames(4); __media.freeze(); const c = g.engine.camera; return JSON.stringify({ p: c.position.toArray(), fov: c.fov, near: c.near, far: c.far, calls: X.last.calls, tris: X.last.tris, sky: g.sky.group.visible }); })()`, 120000);
      console.log(n, r); await shot(`wide-${n}${sky ? '-sky' : ''}`); } }
} else {
  const sets = (process.argv[4] ?? 'solid+leaf').split(',');
  for (const s of sets) { const names = s.split('+'); await P.eval(`(async () => { while (!window.V?.ready) await new Promise((r) => setTimeout(r, 100)); for (const n of ${JSON.stringify(names)}) await V.load(n); })()`);
    for (const [n, L] of Object.entries(LENS)) { if (only && only[0] !== 'all' && !only.includes(n)) continue; console.log(s, n, JSON.stringify(await P.eval(`V.draw(${JSON.stringify(names)}, ${JSON.stringify({ ...L, thin: L.thin < 0 ? 0.1 : 1 })})`))); await shot(`${names[0]}-${n}`); } }
}
P.close(); process.exit(0);
