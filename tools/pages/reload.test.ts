// A page that loads itself again tells the next one why: that one says it on the screen and reports it once, as `reload`, with nothing about whoever is
// there. In Chrome without a window and without a graphics card, with a stand-in for the engine. No report leaves this computer.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const HEARS = `<head><script>{ const was = fetch; window.fetch = (to, how) => String(to).includes("workers.dev") ? was("/report?" + String(to).split("?")[1], { method: "POST", body: how.body }) : was(to, how); }</script>`;
const WHY = 'This page came to a standstill while it was loading: for a minute there was no new picture, and no shader was finished';

test('a page that loads itself again says why on the next one, and reports it once', async () => {
  const reports: { kind: string; text: string }[] = [];
  const server = createServer(async (ask, answer) => {
    const url = new URL(ask.url!, 'http://x'), file = url.pathname === '/' ? '/index.html' : url.pathname;
    if (file === '/report') {
      let text = '';
      for await (const part of ask) text += part;
      reports.push({ kind: url.searchParams.get('kind') ?? '', text });
      return void answer.end('1');
    }
    answer.setHeader('cross-origin-opener-policy', 'same-origin').setHeader('cross-origin-embedder-policy', 'require-corp').setHeader('cache-control', 'no-store');
    answer.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    if (file === '/client.js') return void answer.end('export default () => new Promise(() => {}); export const page_main = () => {};');
    try {
      const body = readFileSync(join(WEB, file));
      answer.end(file === '/index.html' ? String(body).replace('<head>', HEARS) : body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  const chrome = await Chrome.start({ headed: false, width: 800, height: 600, flags: ['--disable-gpu'] });
  const opens = async () => { for (const until = Date.now() + 10_000; Date.now() < until && !(await chrome.evaluate('!window.old && !!window.loadingScreen?.port').catch(() => false)); ) await sleep(50); };
  const again = async (before: string) => { await chrome.evaluate(`window.old = true; ${before}; setTimeout(() => location.reload(), 0); 1`); await sleep(300); await opens(); await sleep(1000); };
  const sent = () => reports.filter((r) => r.kind === 'reload'), shown = () => chrome.evaluate<string>('document.body.innerText');
  try {
    await chrome.goto(`http://demo.localhost:${(server.address() as AddressInfo).port}/?menu=0&x=somebody`);
    await opens();
    await again('1');
    assert.equal(sent().length, 0, 'whoever loads the page again is no report');
    await again(`loadingScreen.reloads(${JSON.stringify(WHY)})`);
    assert.equal(sent().length, 1, `reports: ${reports.map((r) => r.kind).join(', ') || 'none'}`);
    assert.match(sent()[0]!.text, /^The page loaded itself again at \d+ %\. This page came to a standstill while it was loading/);
    assert.doesNotMatch(sent()[0]!.text, /somebody/);
    assert.ok((await shown()).includes(WHY), 'the next page says why');
    await again('1');
    assert.equal(sent().length, 1, 'it was reported a second time');
    assert.ok(!(await shown()).includes(WHY), 'it is said a second time');
    // The third time was the last. Then the reason stands above the details, and it isn't the graphics card.
    await chrome.evaluate(`loadingScreen({ error: ${JSON.stringify(WHY)} })`);
    assert.match(await shown(), /Loading came to a standstill/i);
    assert.doesNotMatch(await shown(), /graphics card (went|was)/i);
  } finally {
    await chrome.close();
    server.close();
  }
});
