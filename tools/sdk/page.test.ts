import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { foreign, pageForAuthors } from './page.ts';

const web = join(import.meta.dirname, '../../web');
/** Today's page, as far as it isn't built. */
function within(look: (from: string, to: string) => void): void {
  const top = mkdtempSync(join(tmpdir(), 'page-')), from = join(top, 'from'), to = join(top, 'to');
  try { mkdirSync(join(from, 'menu'), { recursive: true }); mkdirSync(to); for (const n of readdirSync(web)) if (/\.(js|html|css|txt)$/.test(n)) cpSync(join(web, n), join(from, n)); writeFileSync(join(from, 'menu/mill.webp'), 'x'); look(from, to); } finally { rmSync(top, { recursive: true, force: true }); }
}

test("an author's page knows no address, and has nothing of our zones", () => within((from, to) => {
  assert.ok(foreign(from).length >= 3, 'our own page has some');
  writeFileSync(join(from, 'client.js'), '// See https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/typeof#description\n');
  pageForAuthors(from, to, 'CREDITS\n');
  assert.deepEqual(foreign(to), []);
  assert.ok(!existsSync(join(to, 'menu'))); assert.equal(readFileSync(join(to, 'credits.txt'), 'utf8'), 'CREDITS\n');
  // What is left are whole scripts still.
  for (const n of ['loading.js', 'menu.js']) assert.doesNotThrow(() => new Function(readFileSync(join(to, n), 'utf8')), n);
  for (const [, script] of readFileSync(join(to, 'index.html'), 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(script!));
}));

test('a line that went needs no cut; an address in another spelling, a new one, or a people\'s server in the engine is refused by its name', () => {
  const edit = (from: string, n: string, how: (text: string) => string) => { const was = readFileSync(join(from, n), 'utf8'), is = how(was); assert.notEqual(is, was, `${n} is as it was`); writeFileSync(join(from, n), is); };
  const refused = (from: string, to: string, what: RegExp) => assert.throws(() => pageForAuthors(from, to, ''), what);
  // Whatever lines of today's page have an address: without them it packs, and each in a spelling of its own is found.
  within((from, to) => { for (const n of ['loading.js', 'index.html']) edit(from, n, (t) => t.replace(/https:\/\/[\w.-]+\.(?:dev|com)\/[^\s"'`)<]*/g, '')); pageForAuthors(from, to, ''); assert.deepEqual(foreign(to), []); });
  within((from, to) => { edit(from, 'loading.js', (t) => t.replace('const REPORTS =', 'let REPORTS =')); refused(from, to, /loading\.js: https:\/\/[\w.-]+workers\.dev/); });
  within((from, to) => { edit(from, 'index.html', (t) => t.replaceAll('new XMLHttpRequest()', 'new  XMLHttpRequest()')); refused(from, to, /index\.html: https:\/\/[\w.-]+workers\.dev/); });
  within((from, to) => { writeFileSync(join(from, 'touch.js'), 'fetch("https://mill.example/x")'); refused(from, to, /touch\.js: https:\/\/mill\.example\/x/); });
  within((from, to) => { writeFileSync(join(from, 'client_bg.wasm'), '\0people-server=wss://mill.example/live \0'); refused(from, to, /client_bg\.wasm: wss:\/\/mill\.example\/live/); });
  within((from, to) => { writeFileSync(join(from, 'client_bg.wasm'), '\0people-server= \0'); pageForAuthors(from, to, ''); });
});
