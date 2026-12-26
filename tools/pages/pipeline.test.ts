// A page online that goes on without a pipeline which the browser refused reports it once, as `pipeline`, with nothing about whoever is there. In Chrome
// without a window and without a graphics card, with a stand-in for the engine. No report leaves this computer. What a trial does instead, and that the
// engine says it at all, tools/shaders/pipelines.ts shows.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const HEARS = `<head><script>{ const was = fetch; window.fetch = (to, how) => String(to).includes("workers.dev") ? was("/report?" + String(to).split("?")[1], { method: "POST", body: how.body }) : was(to, how); }</script>`;
const WHY = 'The browser refuses a pipeline: far trees: not in the binding visibility';

test('a page online reports a refused pipeline once and goes on', async () => {
  const reports: { kind: string; text: string }[] = [];
  const server = createServer(async (ask, answer) => {
    const url = new URL(ask.url!, 'http://x'), file = url.pathname === '/' ? '/index.html' : url.pathname;
    if (file === '/report') {
      let text = '';
      for await (const part of ask) text += part;
      reports.push({ kind: url.searchParams.get('kind') ?? '', text });
      return void answer.end('1');
    }
    answer.setHeader('cross-origin-opener-policy', 'same-origin').setHeader('cross-origin-embedder-policy', 'require-corp').setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    if (file === '/client.js') return void answer.end('export default () => new Promise(() => {}); export const page_main = () => {};');
    try {
      const body = readFileSync(join(WEB, file));
      answer.end(file === '/index.html' ? String(body).replace('<head>', HEARS) : body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
  const chrome = await Chrome.start({ headed: false, width: 800, height: 600, flags: ['--disable-gpu'] });
  try {
    await chrome.goto(`http://demo.localhost:${(server.address() as AddressInfo).port}/?menu=0&x=somebody`);
    for (const until = Date.now() + 10_000; Date.now() < until && !(await chrome.evaluate('!!window.loadingScreen?.port').catch(() => false)); ) await sleep(50);
    for (const why of [WHY, `${WHY} once more`]) await chrome.evaluate(`loadingScreen({ no_pipeline: ${JSON.stringify(why)} }); 1`);
    await sleep(500);
    assert.deepEqual(reports.map((r) => r.kind), ['pipeline']);
    assert.ok(reports[0]!.text.startsWith(`${WHY}\nbuild `), reports[0]!.text.slice(0, 200));
    assert.doesNotMatch(reports[0]!.text, /somebody/);
    assert.doesNotMatch(await chrome.evaluate<string>('document.body.innerText'), /The engine stopped/, 'one flies on');
  } finally {
    await chrome.close();
    server.close();
  }
});
