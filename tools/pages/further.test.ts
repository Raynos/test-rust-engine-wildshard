// Nobody gets in before the first view is finished, also far off: zones outside the 5 x 5 open last, and only then the picture asks for
// more of them. In 53 all was here at 100 %, one was in, and 11 MB of a city came after that. In Chrome without a window and without a
// graphics card, with a stand-in for the engine.
//   node --test tools/pages/further.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
/** In place of the page's 30 s for a part of the view that never comes. */
const LONG = 1500;

test('one is in once the far part of the first view is here too', async (t) => {
  const server = createServer((ask, answer) => {
    const path = new URL(ask.url!, 'http://x').pathname, file = path === '/' ? '/index.html' : path;
    answer.setHeader('cross-origin-opener-policy', 'same-origin').setHeader('cross-origin-embedder-policy', 'require-corp').setHeader('cache-control', 'no-store');
    answer.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    if (file === '/client.js') return void answer.end('export default () => new Promise(() => {}); export const page_main = () => {};');
    try {
      const body = readFileSync(join(WEB, file));
      answer.end(file === '/loading.js' ? String(body).replace('SHARP_MS = 30_000', `SHARP_MS = ${LONG}`) : body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  const chrome = await Chrome.start({ headed: false, width: 900, height: 700, flags: ['--disable-gpu'] });
  const opens = async () => {
    await chrome.goto(`http://demo.localhost:${(server.address() as AddressInfo).port}/?menu=0`);
    for (const end = Date.now() + 20_000; !(await chrome.evaluate<boolean>('!!window.loadingScreen?.port').catch(() => false)); await sleep(50)) if (Date.now() > end) assert.fail('the page did not open');
    await says({ missing: 9 });
    await chrome.evaluate('loadingScreen({ ready: true, sharp: true }); 1');
  };
  /** What the loader says is still to come, and whether one is in a moment later. */
  const says = async (rest: object) => {
    await chrome.evaluate(`loadingScreen.port.postMessage({ step: "rest", value: { missing: 0, total: 3e8, rate: 0, zones: [], ...${JSON.stringify(rest)} } }); 1`);
    await sleep(300);
    return chrome.evaluate<boolean>('!document.getElementById("loading")');
  };
  try {
    await t.test('it waits for what is missing around, further off, and for the picture to stand', async () => {
      await opens();
      assert.equal(await says({ missing: 5, further: 0, stands: true }), false, 'a part around is missing');
      assert.equal(await says({ further: 0, stands: false }), false, 'a zone far off is still to open');
      assert.equal(await says({ further: 11e6, stands: true }), false, 'the picture has asked for more of it');
      assert.equal(await says({ further: 0, stands: true }), true, 'all is here');
    });
    await t.test('a part that never comes holds nobody for ever, but as long as more comes one waits', async () => {
      await opens();
      for (let left = 9; left > 1; left--) assert.equal(await says({ further: left * 1e6, stands: true }), false, 'it still comes');
      await sleep(LONG);
      assert.equal(await says({ further: 2e6, stands: true }), true, 'nothing has come for long');
    });
  } finally { chrome.close(); server.closeAllConnections(); server.close(); }
});
