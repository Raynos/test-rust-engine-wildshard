// A flight at 100 m/s, a picture for every frame of a 60 Hz screen: node tools/fartrial/flight.ts village [far|shell|handover]
//   far       straight at the zone from 1,100 m, where only the tree is drawn
//   shell     sideways, eyes on the middle, at the distance where 1 m words give way to 2 m words
//   handover  from 867 m in to 650 m, where triangles take over from the tree
// Each frame is drawn as the tree, as triangles, and as triangles at four times the size each way (the truth). shimmer.py compares them.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chrome } from '../flight/src/chrome.ts';
import { serve, store } from './serve.ts';
const [zone = 'village', only = 'far,shell,handover'] = process.argv.slice(2), W = 1000, H = 420, FOCAL = 1934.7, fov = 2 * Math.atan(H / 2 / FOCAL) * 180 / Math.PI, STEP = 100 / 60;
const box = JSON.parse(readFileSync(join(store, zone, 'box.json'), 'utf8')) as number[], edge = box[3]!, high = box[4]!, a = 20 * Math.PI / 180;
// Metres from the zone's edge, coming from 20 degrees round, a little above the roofs.
const from = (d: number, side = 0, up = high + 60): { eye: number[]; at: number[] } => ({ eye: [Math.cos(a) * (d + edge) - Math.sin(a) * side, up, Math.sin(a) * (d + edge) + Math.cos(a) * side], at: [0, (box[1]! + high) / 2, 0] });
const flights: Record<string, { eye: number[]; at: number[] }[]> = {
  far: Array.from({ length: 60 }, (_, i) => from(1100 - i * STEP)),
  shell: Array.from({ length: 60 }, (_, i) => from(1733 - edge, i * STEP)),
  handover: Array.from({ length: 66 }, (_, i) => from(867 - i * STEP * 2)),
};
const { port, close } = await serve(), chrome = await Chrome.start({ headed: false, width: W, height: H, flags: ['--enable-unsafe-webgpu', '--hide-scrollbars'] });
try {
  const size = (deviceScaleFactor: number) => chrome.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor, mobile: false });
  await size(1);
  await chrome.goto(`http://127.0.0.1:${port}/?zone=${zone}&pack=${zone}.travel&tree=${zone}&still&time=10&pixels=${process.env.PIXELS ?? 0}`);
  if (!await chrome.waitFor('!!window.__ready || !!window.__error', 300_000)) throw new Error('the viewer did not start: ' + JSON.stringify(chrome.console));
  const error = await chrome.evaluate('window.__error ?? ""'); if (error) throw new Error(String(error));
  for (const name of only.split(',')) {
    const out = join(store, 'flight', `${zone}-${name}`); rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
    // The clock stands still: only the camera moves, so whatever flickers is the drawing's doing.
    for (const [kind, far, big] of [['tree', true, 1], ['triangles', false, 1], ['truth', false, 4]] as const) {
      await size(big);
      for (const [i, c] of flights[name]!.entries()) {
        await chrome.evaluate(`(async () => { Object.assign(__cam, ${JSON.stringify({ ...c, fov, far })}); await __draw(); })()`);
        const { data } = await chrome.send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(join(out, `${kind}-${String(i).padStart(3, '0')}.png`), Buffer.from(data, 'base64'));
      }
    }
    console.log(zone, name, 'done', await chrome.evaluate('window.__error ?? ""'));
  }
} finally { await chrome.close(); close(); }
