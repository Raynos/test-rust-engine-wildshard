import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { deadLinks, privateThings } from './clean.ts';

function folder(files: Record<string, string>, look: (at: string) => void): void {
  const at = mkdtempSync(join(tmpdir(), 'clean-'));
  try { for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(at, name)), { recursive: true }); writeFileSync(join(at, name), text, 'latin1'); } look(at); } finally { rmSync(at, { recursive: true, force: true }); }
}
const of = { folders: ['/srv/ann'], names: ['annabel'] };

test('names, folders and addresses are found, each with its file', () => {
  folder({ 'a.js': 'from "/srv/ann/zones"', 'b/c.md': 'Ask Annabel.', 'd.js': 'write to ann@mill.org', 'e.js': 'fetch("http://10.1.2.3:80")', 'program': '\0\0/srv/ann/cook.rs' }, (at) => {
    assert.deepEqual(privateThings(at, of).sort(), ['a.js holds a folder of this computer: /srv/ann', 'b/c.md holds a name: Annabel', 'd.js holds a mail address: ann@mill.org', 'e.js holds an address of a computer: 10.1.2.3', 'program holds a folder of this computer: /srv/ann']);
  });
});

test('a program or a wasm that somebody else built is looked through too', () => {
  folder({ 'page/client_bg.wasm': '\0asm\x01 panicked at /Users/bob/.cargo/registry/src/x.rs', 'ready/cook': '\0\0/private/tmp/build/main.rs', 'ready/hides': '\0\0/home/.cargo/registry/src/x.rs /engine/crates/cook/src/main.rs' }, (at) => {
    assert.deepEqual(privateThings(at, of).sort(), ["page/client_bg.wasm holds a folder of somebody's computer: /Users/bob/", "ready/cook holds a folder of somebody's computer: /private/tmp/build"]);
  });
});

test('what everybody has is left alone', () => {
  folder({ 'a.js': 'listen("127.0.0.1"); import "@engine2/sdk"; const annabelle = "1.2.3"; // Annabelle, "three@0.187.0"', 'program': '\0 made by zlib 1.2.3.4 of ann@mill.org' }, (at) => assert.deepEqual(privateThings(at, of), []));
});

test('a link has to lead somewhere, and one to the web or within the page always may', () => {
  folder({ 'README.md': '[a](docs/a.md) [b](docs/b.md#top) [c](https://threejs.org/) [d](#here)', 'docs/a.md': '[up](../README.md) [gone](../src/x.ts)' }, (at) => {
    assert.deepEqual(deadLinks(at).sort(), ["README.md points to docs/b.md, which isn't there", "docs/a.md points to ../src/x.ts, which isn't there"]);
  });
});
