// Triangles and tree from the same places, at the real size of a pixel (3456 x 2234, 60 degrees).
//   node tools/fartrial/shoot.ts village [name,name|all]      pictures go to <store>/pictures
// BOTH=1 shows the backs of one-sided triangles: a zone alone in the air is open at its sides, one in a world is not.
// TRUE=4 draws the triangles at four times the size each way, then averages: what they'd look like without shimmer.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chrome } from '../flight/src/chrome.ts';
import { here, serve, store } from './serve.ts';
const [zone = 'village', only = 'all'] = process.argv.slice(2), W = Number(process.env.W ?? 1000), H = Number(process.env.H ?? 420), FOCAL = 1934.7, fov = 2 * Math.atan(H / 2 / FOCAL) * 180 / Math.PI;
const shots = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8'))[zone] as Record<string, { eye: number[]; at: number[] }>, big = Number(process.env.TRUE ?? 1);
const out = join(store, 'pictures'); mkdirSync(out, { recursive: true });
const { port, close } = await serve(), chrome = await Chrome.start({ headed: false, width: W, height: H, flags: ['--enable-unsafe-webgpu', '--hide-scrollbars'] });
try {
  const size = (deviceScaleFactor: number) => chrome.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor, mobile: false });
  await size(1);
  await chrome.goto(`http://127.0.0.1:${port}/?zone=${zone}&pack=${zone}.travel&tree=${zone}${process.env.THIN ? '-leaves' : ''}&still&time=10&pixels=${process.env.PIXELS ?? 0}${process.env.BOTH ? '&both' : ''}`);
  if (!await chrome.waitFor('!!window.__ready || !!window.__error', 300_000)) throw new Error('the viewer did not start: ' + JSON.stringify(chrome.console));
  const error = await chrome.evaluate('window.__error ?? ""'); if (error) throw new Error(String(error));
  for (const [name, c] of Object.entries(shots)) {
    if (only !== 'all' && !only.split(',').includes(name)) continue;
    for (const far of [false, process.env.THIN ? 'leaves' as const : true]) {
      await size(far ? 1 : big);
      await chrome.evaluate(`(async () => { Object.assign(__cam, ${JSON.stringify({ ...c, fov, far })}); await __draw(); await __draw(); })()`);
      const { data } = await chrome.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(out, `${zone}-${name}-${far === 'leaves' ? 'leaves' : far ? 'tree' : 'triangles'}.png`), Buffer.from(data, 'base64'));
    }
    console.log(name, await chrome.evaluate('window.__error ?? "ok"'));
  }
} finally { await chrome.close(); close(); }
