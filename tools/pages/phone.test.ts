// Which machines `web/phone.js` takes for phones and tablets. They get low graphics. The engine has a rule of its own for
// all else, `is_phone` in `params.rs`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

const script = readFileSync(join(import.meta.dirname, '../../web/phone.js'), 'utf8');
const KIT = 'AppleWebKit/605.1.15 (KHTML, like Gecko)', MAC = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${KIT} Version/27.2 Safari/605.1.15`;

function isPhone(userAgent: string, maxTouchPoints: number, coarse: boolean): boolean {
  const window: any = {}, style = { textContent: '' };
  class ResizeObserver { observe() {} }
  runInNewContext(script, {
    window, ResizeObserver, navigator: { userAgent, maxTouchPoints }, matchMedia: () => ({ matches: coarse }),
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: { createElement: () => style, head: { append() {} } }, setInterval: () => 0, clearInterval() {},
  });
  assert.equal(window.lowGraphics, window.graphics.phone);
  return window.graphics.phone;
}

test('an iPad calls itself a Mac, and its touch points tell them apart', () => {
  assert.equal(isPhone(MAC, 5, true), true);
  assert.equal(isPhone(MAC, 0, false), false);
});

test('phones by their names, computers not, with a touch screen beside a mouse neither', () => {
  assert.equal(isPhone(`Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${KIT} Version/27.2 Mobile/15E148 Safari/604.1`, 5, true), true);
  assert.equal(isPhone('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36', 5, true), true);
  const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
  assert.equal(isPhone(windows, 0, false), false);
  assert.equal(isPhone(windows, 10, false), false);
});
