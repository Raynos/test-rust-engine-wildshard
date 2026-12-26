// Whether a built page writes down its pictures and hands them out, drawn by the processor: it never touches the graphics card.
//
//   node tools/pages/kept.ts <built page>
//
// Opens the made-up test world, as light as it gets, as it is, with `?keep=131072` and with `window.keepFrames`, and
// looks at the size of the table and at the rows of `results()`. On a busy Mac a page drawn this way can lose its
// pictures, whatever it keeps of them: that counts as no answer, and it is tried up to three times.
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Chrome } from '../flight/src/chrome.ts';

const page = process.argv[2];
if (!page || !existsSync(join(page, 'client_bg.wasm'))) { console.error('Usage: kept.ts <built page>'); process.exit(2); }
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
const server = createServer((ask, answer) => {
  const path = normalize(new URL(ask.url!, 'http://x').pathname), file = join(page, path === '/' ? 'index.html' : path), there = existsSync(file);
  answer.writeHead(there ? 200 : 404, { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(there ? readFileSync(file) : '');
});
await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/?menu=0&loading=0&overlay=0&mode=scene&pools=tiny&w=64&h=48&warmup=0&shaders=1&ops=12&props=0&bloom=0`;
const ROW = 25 * 8, WAIT = 90;

interface Seen { state: string; error: string; count: number; rows: number; rising: boolean; tables: number[] }
async function look(query: string, keepFrames: boolean): Promise<Seen | null> {
  const chrome = await Chrome.start({ headed: false, keepFrames, width: 400, height: 300, flags: ['--use-webgpu-adapter=swiftshader', '--enable-unsafe-webgpu', '--use-angle=swiftshader'] });
  try {
    await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: 'const S = SharedArrayBuffer; window.SharedArrayBuffer = new Proxy(S, { construct(t, a) { (window.__shared ??= []).push(a[0]); return new t(...a); } });' });
    await chrome.goto(base + query);
    for (let s = 0; s < WAIT; s++, await sleep(1000)) {
      const seen = await chrome.evaluate<Seen | null>(`(() => {
        const state = window.engine2?.state?.(); if (state !== 'running' && state !== 'error') return null;
        const r = engine2.results(false), at = r.series.raf_ms;
        return { state, error: r.error, count: r.frames.count, rows: at.length, rising: at.every((t, i) => !i || t > at[i - 1]), tables: window.__shared ?? [] };
      })()`, 60_000).catch(() => null);
      if (seen?.error.includes('stopped asking for pictures')) return null;
      if (seen && (seen.state === 'error' || seen.count > 5)) return seen;
    }
    return null;
  } finally { await chrome.close(); }
}

let bad = 0;
for (const [name, query, keepFrames, rows] of [['as it is', '', false, 7_200], ['?keep=131072', '&keep=131072', false, 131_072], ['window.keepFrames', '', true, 131_072], ['?keep=5', '&keep=5', false, 0]] as const) {
  let seen: Seen | null = null, tries = 0;
  while (!seen && tries++ < 3) seen = await look(query, keepFrames);
  const right = !seen ? false : rows === 0 ? seen.error.includes("can't use keep=5")
    : seen.state === 'running' && !seen.error && seen.tables.includes(rows * ROW) && seen.rows === seen.count && seen.rising;
  if (!right) bad++;
  console.log(`${right ? 'good ' : seen ? 'WRONG' : 'NO ANSWER'} ${name}, ${tries} tries: ${JSON.stringify(seen)}`);
}
server.close();
process.exit(bad ? 1 : 0);
