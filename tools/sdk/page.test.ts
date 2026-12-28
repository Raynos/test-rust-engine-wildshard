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

test('a page that changed, or that has a new address, is refused', () => {
  within((from, to) => { writeFileSync(join(from, 'loading.js'), 'let a;'); assert.throws(() => pageForAuthors(from, to, ''), /loading\.js has .* 0 times, and not once/); });
  within((from, to) => { writeFileSync(join(from, 'touch.js'), 'fetch("https://mill.example/x")'); assert.throws(() => pageForAuthors(from, to, ''), /touch\.js: https:\/\/mill\.example\/x/); });
});
