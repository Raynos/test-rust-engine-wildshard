// GPU time for a whole world of one zone: node tools/fartrial/time.ts village [w] [h]
// Every zone has pages of its own, as near as it needs them. SHARED=1 lets all zones read one full set.
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { Chrome } from '../flight/src/chrome.ts';
import { serve, store } from './serve.ts';
const [zone = 'village', w = '3456', h = '2234'] = process.argv.slice(2), { port, close } = await serve(), out = join(store, 'pictures'); mkdirSync(out, { recursive: true });
const chrome = await Chrome.start({ headed: false, width: 1728, height: 1117, flags: ['--enable-unsafe-webgpu', '--hide-scrollbars', '--disable-dawn-features=timestamp_quantization'] });
// Straight ahead a little down, as a player flies; and the look down that fills the screen.
const views: Record<string, object> = {
  '25 m, ahead': { eye: [280, 25, 280], way: [1, -.08, .6] }, '25 m, ahead, beyond 867 m only': { eye: [280, 25, 280], way: [1, -.08, .6], near: 867 },
  '1 km, ahead': { eye: [280, 1000, 280], way: [1, -.35, .6] }, '1 km, down': { eye: [280, 1000, 280], way: [.1, -1, .06] },
  '8 km, ahead': { eye: [280, 8000, 280], way: [1, -.6, .6] }, '8 km, down': { eye: [280, 8000, 280], way: [.1, -1, .06] },
};
try {
  await chrome.goto(`http://127.0.0.1:${port}/world.html?tree=${zone}&w=${w}&h=${h}&pixels=${process.env.PIXELS ?? 0}${process.env.SHARED ? '&shared' : ''}`);
  if (!await chrome.waitFor('!!window.__ready || !!window.__error', 60_000)) throw new Error('the page did not start: ' + JSON.stringify(chrome.console));
  console.log(zone, `${w} x ${h}, load`, loadavg().map((v) => v.toFixed(0)).join(' '), await chrome.evaluate('window.__error ?? ""'));
  for (const [name, view] of Object.entries(views)) {
    const pool = await chrome.evaluate(`__fill(${JSON.stringify((view as any).eye)})`);
    const t = (await chrome.evaluate(`__run(${JSON.stringify({ ...view, times: 24, show: true })})`) as number[]).sort((a, b) => a - b);
    console.log(name.padEnd(34), 'least', t[0]!.toFixed(2), 'middle', t[12]!.toFixed(2), 'most', t[23]!.toFixed(2), 'ms ', pool, await chrome.evaluate('window.__error ?? ""'));
    if (process.env.PICTURES) { const { data } = await chrome.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }); writeFileSync(join(out, `world-${zone}-${name.replace(/[ ,]+/g, '-')}.jpg`), Buffer.from(data, 'base64')); }
  }
} finally { await chrome.close(); close(); }
