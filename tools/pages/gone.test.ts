// What the page says of the time left, and what it tells our reports when the server no longer gives a file: once a visit, the files' names and what the
// server said, and nothing about whoever is there. In Chrome without a window and without a graphics card, with a
// stand-in for the engine. No report leaves this computer: the page's `fetch` is a stand-in, too.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const HEARS = `<head><script>{ const was = fetch; window.fetch = (to, how) => String(to).includes("workers.dev") ? was("/report?" + String(to).split("?")[1], { method: "POST", body: how.body }) : was(to, how); }</script>`;

test('files that the server no longer gives are reported once, by name and by what it said, and no time is said before there is a sound one', async () => {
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
  try {
    // On this computer's own name the page sends nothing.
    await chrome.goto(`http://demo.localhost:${(server.address() as AddressInfo).port}/?menu=0&x=somebody`);
    for (const until = Date.now() + 10_000; Date.now() < until && !(await chrome.evaluate('!!window.loadingScreen?.port')); ) await sleep(50);
    const say = (step: string, value: unknown) => chrome.evaluate(`void loadingScreen.port.postMessage(${JSON.stringify({ step, value })})`);
    const lacks = (file: string, why: string) => say('changed', { url: `./data/${file}`, why });
    await lacks('glowfen.wshard', 'status 404 and not a part');
    await lacks('nalati.wshard', 'status 200 and not a part');
    await lacks('nalati.wshard', 'status 200 and not a part');
    await lacks('mossgate.wshard', 'another part than was asked for');
    for (const until = Date.now() + 9000; Date.now() < until && !reports.some((r) => r.kind === 'no-file'); ) await sleep(100);
    await lacks('village.wshard', 'status 404 and not a part');
    await sleep(6000);
    const all = reports.filter((r) => r.kind === 'no-file');
    assert.equal(all.length, 1, `reports: ${reports.map((r) => r.kind).join(', ') || 'none'}`);
    const [head, ...lines] = all[0]!.text.split('\n');
    assert.match(head!, /^build \S*.*, engine/);
    assert.deepEqual(lines, ['glowfen.wshard: the server said 404', 'nalati.wshard: the server said 200', 'mossgate.wshard: another part than asked for']);
    assert.doesNotMatch(all[0]!.text, /Mozilla|Chrome|somebody|localhost/);

    // The same page says how long the rest takes. As on the public page on 2026-12-25, where it said 27 minutes first and
    // 2 minutes half a minute later: the speed only grows at first, and until it stays there is no time.
    const left = async (rate: number) => { await say('rest', { missing: 330e6, total: 380e6, rate, zones: [] }); return await chrome.evaluate('loadingScreen.progress().left') as number | null; };
    for (const rate of [2e5, 4e5, 8e5, 1.6e6, 2.4e6]) { assert.equal(await left(rate), null, `at ${rate} bytes a second`); await sleep(400); }
    let time: number | null = null;
    for (const until = Date.now() + 15_000; Date.now() < until && time === null; await sleep(100)) time = await left(2.5e6);
    assert.ok(time !== null && time > 100 && time < 200, `${time} s`);
  } finally {
    await chrome.close();
    server.close();
  }
});
