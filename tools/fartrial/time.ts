// GPU time for a whole world of one zone: node tools/fartrial/time.ts village [w] [h]
// Every zone has pages of its own, as near as it needs them. Turn about, all zones read one shared set instead.
// THIN=1: solid things as triangles first, then leaves from <zone>-leaves up to them. Needs solid.ts and a THIN=1 bake.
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
// One zone alone: from 650 m beyond its edge, level and from above, filling much of the screen.
if (process.env.SIDE === '1') for (const k of Object.keys(views)) delete views[k];
if (process.env.SIDE === '1') Object.assign(views, { 'alone, side, 650 m': { eye: [-931, 30, -300], way: [931, -10, 300] }, 'alone, above, 650 m': { eye: [-600, 800, -200], way: [600, -780, 200] }, 'alone, side, 2 km': { eye: [-2281, 30, -700], way: [2281, -10, 700] } });
try {
  await chrome.goto(`http://127.0.0.1:${port}/world.html?tree=${zone}${process.env.THIN ? `-leaves&solid=${zone}` : ''}&w=${w}&h=${h}&pixels=${process.env.PIXELS ?? 0}${process.env.ROOM ? `&room=${process.env.ROOM}` : ''}${process.env.SIDE ? `&side=${process.env.SIDE}` : ''}`);
  if (!await chrome.waitFor('!!window.__ready || !!window.__error', 20_000)) throw new Error('the page did not start: ' + JSON.stringify(chrome.console));
  console.log(zone, `${w} x ${h}, load`, loadavg().map((v) => v.toFixed(0)).join(' '), await chrome.evaluate('window.__error ?? ""'));
  for (const [name, view] of Object.entries(views)) {
    const pool = await chrome.evaluate(`__fill(${JSON.stringify((view as any).eye)})`);
    if (process.env.THIN) {
      const t = await chrome.evaluate(`__both(${JSON.stringify({ ...view, times: 24, show: true })})`) as Record<string, number[]> & { triangles: number }, say = (l: number[]) => { const s = l.sort((a, b) => a - b); return `${s[0]!.toFixed(2)} (${s[12]!.toFixed(2)})`; };
      console.log(name.padEnd(32), 'least (middle) ms: triangles alone', say(t.alone!), ' both', say(t.total!), ' leaf pass by itself', say(t.leaf!), ` ${(t.triangles / 1e6).toFixed(2)}M triangles `, pool, await chrome.evaluate('window.__error ?? ""'));
    } else {
    const t = await chrome.evaluate(`__run(${JSON.stringify({ ...view, times: 24, show: true, both: true })})`) as { own: number[]; same: number[] }, say = (l: number[]) => { const s = l.sort((a, b) => a - b); return `least ${s[0]!.toFixed(2)} middle ${s[12]!.toFixed(2)}`; };
    console.log(name.padEnd(32), 'own', say(t.own), ' shared', say(t.same), 'ms ', pool, await chrome.evaluate('window.__error ?? ""'));
    }
    if (process.env.PICTURES) { const { data } = await chrome.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }); writeFileSync(join(out, `world-${zone}${process.env.THIN ? '-both' : ''}-${name.replace(/[ ,]+/g, '-')}.jpg`), Buffer.from(data, 'base64')); }
  }
} finally { await chrome.close(); close(); }
