//   node --test tools/pages/asked.test.ts
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { zstdCompressSync } from 'node:zlib';
import { check, inEngine, inPage, spelled, zonesIn } from './asked.ts';

const work = mkdtempSync(join(tmpdir(), 'asked-')), repo = join(import.meta.dirname, '../..');
after(() => rmSync(work, { recursive: true, force: true }));
const put = (path: string, text: string | Buffer) => { mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, text); };

/** A world file with these zones, as far as this check reads it. */
function world(zones: string[]): Buffer {
  const file = Buffer.alloc(160 + zones.length * 128);
  file.write('WSWORLD1');
  file.writeUInt32LE(160, 12);
  file.write('SHRD', 128);
  [128, 160, zones.length].forEach((n, i) => file.writeUInt32LE(n, 132 + i * 4));
  zones.forEach((z, i) => file.write(z, 160 + i * 128 + 40));
  return file;
}

let n = 0;
/** A small page, its engine's source and its files. All is there. */
function release() {
  const at = join(work, String(n++)), page = join(at, 'page'), data = join(at, 'data'), crates = join(at, 'crates');
  put(join(page, 'index.html'), '<script src="./menu.js"></script><script>const w = new Worker("./worker.js"); // not "./gone.js"\n</script>');
  put(join(page, 'menu.js'), 'const p = `./menu/${kind}${wide ? "-wide" : ""}.webp`; fetch(`./data/${file}.wsworld`);');
  put(join(page, 'music.js'), "const LOOPS = {\n 'roads': 12.5,\n}; const path = `data/music-${name}.m4a`;");
  put(join(page, 'menu.css'), 'a { background: url(./menu/village.webp) }');
  put(join(page, 'engine_bg.wasm'), Buffer.from('\0\x01./data/horse.wshero./data/moves.wshero\x02'));
  for (const f of ['worker.js', 'menu/village.webp', 'menu/dunes.webp', 'menu/dunes-wide.webp']) put(join(page, f), '');
  put(join(data, 'world.wsworld'), world(['village', 'dunes']));
  for (const f of ['village.wshard', 'dunes.wshard', 'rook.wshero', 'horse.wshero', 'moves.wshero', 'music-roads.m4a']) put(join(data, f), '');
  put(join(crates, 'client/src/who.rs'), 'const HEROES: [Known; 1] = [\n    hero("rook", "Rook", ["", ""]),\n];\nfn url() { format!("./data/{}.wshero", self.name()) }\n');
  put(join(crates, 'client/src/loader.rs'), '//! `"./data/{name}.old"`\nlet url = format!("./data/{name}.wshard");\n#[cfg(test)]\nmod tests { const A: &str = "./data/made-up.wshero"; }\n');
  for (const c of ['life', 'bots']) mkdirSync(join(crates, c, 'src'), { recursive: true });
  return { page, data, crates, wrong: () => check(page, data, 'world', crates).wrong };
}

test('a release that has everything passes, with a packed world file too', () => {
  const r = release();
  assert.deepEqual(r.wrong(), []);
  put(join(r.data, 'world.wsworld'), zstdCompressSync(world(['village', 'dunes'])));
  assert.deepEqual(r.wrong(), []);
});

test('each file that is taken away is missed, and nothing else', () => {
  for (const [where, name] of [
    ['data', 'horse.wshero'], ['data', 'moves.wshero'], ['data', 'rook.wshero'], ['data', 'dunes.wshard'], ['data', 'music-roads.m4a'],
    ['page', 'worker.js'], ['page', 'menu/dunes-wide.webp'], ['page', 'menu/village.webp'],
  ] as const) {
    const r = release(), { [where]: folder } = r;
    rmSync(join(folder, name));
    const wrong = r.wrong();
    assert.equal(wrong.length, 1, `${name}: ${wrong}`);
    assert.ok(wrong[0]!.includes(`${name} is missing`), wrong[0]);
  }
});

test('a name that only the built engine has is missed', () => {
  const r = release();
  put(join(r.page, 'engine_bg.wasm'), Buffer.from('./data/horse.wshero./data/elk.wshero./data/moves.wshero'));
  assert.deepEqual(r.wrong(), ['data/elk.wshero is missing. It stands in engine_bg.wasm']);
});

test('a new way to put a name together is an error until somebody says which names it makes', () => {
  const r = release();
  put(join(r.crates, 'bots/src/new.rs'), 'let url = format!("./data/{name}.moods");');
  assert.match(r.wrong().join('\n'), /^data\/\*\.moods in bots\/src\/new\.rs: nobody has told/);
});

test('an empty list of heroes, zones or music is no pass', () => {
  const r = release();
  put(join(r.crates, 'client/src/who.rs'), '');
  put(join(r.page, 'music.js'), 'const path = `data/music-${name}.m4a`;');
  assert.deepEqual(r.wrong().map((w) => w.split(':')[0]), ['no heroes found', 'no music found']);
});

test("the repo's own page and engine: every way to put a name together is known, and the known ones are found", () => {
  const found: string[] = [], known = { world: 'world', zones: ['dunes'], heroes: ['rook'], music: ['roads'] };
  for (const folder of ['web', 'web/life']) for (const f of readdirSync(join(repo, folder))) if (/\.(js|css|html)$/.test(f)) found.push(...inPage(readFileSync(join(repo, folder, f), 'utf8')));
  for (const f of readdirSync(join(repo, 'crates/client/src'))) if (f.endsWith('.rs')) found.push(...inEngine(readFileSync(join(repo, 'crates/client/src', f), 'utf8')));
  const { files, unknown } = spelled(found, known);
  assert.deepEqual(unknown, []);
  for (const f of ['wsworld', 'kinds', 'ways', 'winds', 'water', 'carries'].map((e) => `data/world.${e}`)) assert.ok(files.has(f), f);
  for (const f of ['data/dunes.wshard', 'data/dunes.tables', 'data/rook.wshero', 'data/elk.wshero', 'data/moves.wshero', 'data/music-roads.m4a', 'menu/above-dunes.webp', 'village.js', 'credits.txt', 'map.css']) assert.ok(files.has(f), f);
});

test('a file that is no world is refused', () => assert.throws(() => zonesIn(Buffer.alloc(200)), /no world file/));
