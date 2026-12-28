// Which machines `web/phone.js` takes for phones and tablets. They get low graphics. All other scripts of the page and the engine ask it,
// and nobody decides that again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

const script = readFileSync(join(import.meta.dirname, '../../web/phone.js'), 'utf8');
const KIT = 'AppleWebKit/605.1.15 (KHTML, like Gecko)', MAC = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${KIT} Version/27.2 Safari/605.1.15`;

/** What `phone.js` leaves on the page. `kept` is what was picked before, and `high` the switch in the script. */
function reads(userAgent: string, maxTouchPoints: number, coarse: boolean, kept: Record<string, string> = {}, high?: boolean, search = ''): any {
  const window: any = {}, style = { textContent: '' }, line = /HIGH_ON_IPHONES = (true|false);/;
  assert.match(script, line);
  class ResizeObserver { observe() {} }
  runInNewContext(high === undefined ? script : script.replace(line, `HIGH_ON_IPHONES = ${high};`), {
    window, ResizeObserver, location: { search }, navigator: { userAgent, maxTouchPoints }, matchMedia: () => ({ matches: coarse }),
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

const web = (file: string): string => readFileSync(join(import.meta.dirname, '../../web', file), 'utf8');
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';

test('a tablet with Windows is one for everybody, and an iPad with a mouse too', () => {
  assert.equal(isPhone(WINDOWS, 10, true), true);
  assert.equal(isPhone(MAC, 5, false), true);
  assert.deepEqual([[WINDOWS, 10, true], [MAC, 5, false], [MAC, 0, false]].map(([n, t, c]) => reads(n as string, t as number, c as boolean).graphics.apple), [false, true, false]);
  // Nobody else looks at the machine by itself: neither the page's other scripts nor the engine, which only does so without a page.
  for (const file of ['menu.js', 'music.js', 'loading.js', 'touch.js', 'states.js']) assert.doesNotMatch(web(file), /maxTouchPoints|iPhone\|/, file);
  assert.match(readFileSync(join(import.meta.dirname, '../../crates/client/src/page.rs'), 'utf8'), /get\(&get\(window, "graphics"\), "phone"\)\.as_bool\(\)/);
  // `index.html` needs one line of it before that script is there, and has the same one.
  const line = (text: string): string => /const apple = (.+);/.exec(text)![1]!;
  assert.equal(line(web('index.html')), line(script));
});

test('whether the graphics are low now: the address goes before what was picked, as in the engine', () => {
  const low = (search: string, picked?: string): boolean => reads(WINDOWS, 0, false, picked ? { 'engine2.graphics': picked } : {}, undefined, search).graphics.isLow();
  assert.deepEqual(['', '?low', '?low=1', '?a=2&low=true', '?low=0', '?low=1&low=0', '?slow=1'].map((s) => low(s)), [false, true, true, true, false, false, false]);
  assert.deepEqual(['', '?low', '?low=0', '?low=false', '?low=1&low=0'].map((s) => low(s, 'low')), [true, true, false, false, false]);
});

test('without High an iPhone or iPad starts from Low, whatever was picked before, and nobody else', () => {
  const iphone = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${KIT} Version/27.2 Mobile/15E148 Safari/604.1`;
  const android = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';
  const of = (browser: string, touch: number, coarse: boolean, own: object, high: boolean) => {
    const w = reads(browser, touch, coarse, { 'engine2.graphics': 'full', 'engine2.graphics.own': JSON.stringify(own) }, high);
    return [w.graphics.high, w.lowGraphics, w.pickedGraphics];
  };
  for (const [browser, touch] of [[iphone, 5], [MAC, 5]] as const) {
    assert.deepEqual(of(browser, touch, true, {}, false), [false, true, 'density=1.5']);
    assert.deepEqual(of(browser, touch, true, { sun: false, density: 1.5 }, false), [false, true, 'density=1.5']);
    assert.deepEqual(of(browser, touch, true, { sun: false }, true), [true, false, 'density=2&sun=0']);
  }
  for (const high of [true, false]) {
    assert.deepEqual(of(android, 5, true, { sun: false }, high), [true, false, 'density=2&sun=0']);
    assert.deepEqual(of(MAC, 0, false, { sun: false }, high), [true, false, 'sun=0']);
  }
});
