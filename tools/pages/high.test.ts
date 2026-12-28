// With `HIGH_ON_IPHONES` off in `web/phone.js` the settings of an iPhone have no High, and Custom keeps the low graphics. In Chrome
// without a window and without a graphics card, with a stand-in for the engine.
//   node --test tools/pages/high.test.ts
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { serve } from '../flight/src/serve.ts';

const WEB = join(import.meta.dirname, '../../web'), IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
const ENGINE = 'export default async () => {}; export const page_main = () => { window.engine2 = { state: () => "loading", canFly: () => false, overlay() {}, stop() {}, leave: async () => {} }; };';

for (const high of [false, true]) test(`an iPhone is ${high ? '' : 'not '}offered High`, async () => {
  const dist = mkdtempSync(join(tmpdir(), 'high-'));
  cpSync(WEB, dist, { recursive: true });
  writeFileSync(join(dist, 'client.js'), ENGINE);
  writeFileSync(join(dist, 'worker.js'), 'postMessage({ here: true });');
  writeFileSync(join(dist, 'client_bg.wasm'), '');
  writeFileSync(join(dist, 'phone.js'), readFileSync(join(WEB, 'phone.js'), 'utf8').replace(/HIGH_ON_IPHONES = \w+/, `HIGH_ON_IPHONES = ${high}`));
  const site = await serve(dist), chrome = await Chrome.start({ headed: false, width: 390, height: 844, flags: ['--disable-gpu', `--user-agent=${IPHONE}`] });
  const until = async (expression: string) => {
    for (const end = Date.now() + 15_000; Date.now() < end; await sleep(50)) if (await chrome.evaluate(`!!(${expression})`).catch(() => false)) return;
    assert.fail(`it never came to: ${expression}`);
  };
  const click = (text: string) => until(`(() => { const b = [...document.querySelectorAll("button")].filter((b) => b.textContent.trim() === ${JSON.stringify(text)}).at(-1); b?.click(); return b; })()`);
  const has = (text: string) => chrome.evaluate(`[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === ${JSON.stringify(text)})`);
  try {
    await chrome.goto(`${site.url}?menu=1`);
    await until('window.engine2 && window.menu && document.getElementById("menu")');
    await click('Settings');
    await until('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Custom")');
    assert.deepEqual([await has('Low'), await has('High'), await has('Custom')], [true, high, true]);
    // What the engine never does on a phone isn't offered there.
    const rows = await chrome.evaluate<string[]>('[...document.querySelectorAll(".setting > span")].map((s) => s.textContent)');
    assert.deepEqual(rows.filter((r) => ['Graphics', 'Pixel density', 'Shadows', 'Bloom', 'Smooth edges'].includes(r)), ['Graphics', 'Pixel density', 'Bloom']);
    if (high) return;
    await chrome.evaluate('window.old = true');
    for (const text of ['2×', 'Load the page again']) await click(text);
    await until('!window.old && crossOriginIsolated && window.graphics && window.engine2');
    assert.deepEqual(await chrome.evaluate('[localStorage.getItem("engine2.graphics"), window.lowGraphics, window.pickedGraphics]'), ['low', true, 'density=2']);
  } finally {
    await chrome.close();
    site.close();
    rmSync(dist, { recursive: true, force: true });
  }
});
