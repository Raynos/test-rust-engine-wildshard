// Which machines `web/phone.js` takes for phones and tablets. They get low graphics. The engine has a rule of its own for
// all else, `is_phone` in `params.rs`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

const script = readFileSync(join(import.meta.dirname, '../../web/phone.js'), 'utf8');
const KIT = 'AppleWebKit/605.1.15 (KHTML, like Gecko)', MAC = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${KIT} Version/27.2 Safari/605.1.15`;

/** What `phone.js` leaves on the page. `kept` is what was picked before, and `high` the switch in the script. */
function reads(userAgent: string, maxTouchPoints: number, coarse: boolean, kept: Record<string, string> = {}, high?: boolean): any {
  const window: any = {}, style = { textContent: '' }, line = /HIGH_ON_IPHONES = (true|false);/;
  assert.match(script, line);
  class ResizeObserver { observe() {} }
  runInNewContext(high === undefined ? script : script.replace(line, `HIGH_ON_IPHONES = ${high};`), {
    window, ResizeObserver, navigator: { userAgent, maxTouchPoints }, matchMedia: () => ({ matches: coarse }),
    localStorage: { getItem: (name: string) => kept[name] ?? null, setItem() {}, removeItem() {} },
    document: { createElement: () => style, head: { append() {} }, addEventListener() {} }, addEventListener() {}, setInterval: () => 0, clearInterval() {},
  });
  return window;
}

function isPhone(userAgent: string, maxTouchPoints: number, coarse: boolean): boolean {
  const window = reads(userAgent, maxTouchPoints, coarse);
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

test('without High an iPhone or iPad starts from Low, whatever was picked before, and nobody else', () => {
  const iphone = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${KIT} Version/27.2 Mobile/15E148 Safari/604.1`;
  const android = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';
  const of = (browser: string, touch: number, coarse: boolean, own: object, high: boolean) => {
    const w = reads(browser, touch, coarse, { 'engine2.graphics': 'full', 'engine2.graphics.own': JSON.stringify(own) }, high);
    return [w.graphics.high, w.lowGraphics, w.pickedGraphics];
  };
  for (const [browser, touch] of [[iphone, 5], [MAC, 5]] as const) {
    assert.deepEqual(of(browser, touch, true, {}, false), [false, true, '']);
    assert.deepEqual(of(browser, touch, true, { sun: false, density: 1.5 }, false), [false, true, 'density=1.5']);
    assert.deepEqual(of(browser, touch, true, { sun: false }, true), [true, false, 'density=2&sun=0']);
  }
  for (const high of [true, false]) {
    assert.deepEqual(of(android, 5, true, { sun: false }, high), [true, false, 'density=2&sun=0']);
    assert.deepEqual(of(MAC, 0, false, { sun: false }, high), [true, false, 'sun=0']);
  }
});
