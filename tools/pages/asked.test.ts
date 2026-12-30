//   node --test tools/pages/asked.test.ts
import assert from 'node:assert/strict';
import { renameSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { zstdCompressSync, zstdDecompressSync } from 'node:zlib';
import { inBytes, check, inEngine, inPage, lives, spelled, zonesIn } from './asked.ts';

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
  put(join(page, 'music.js'), "const path = `data/music-${name}.m4a`;");
  put(join(page, 'menu.css'), 'a { background: url(./menu/village.webp) }');
  put(join(page, 'engine_bg.wasm'), Buffer.from('\0\x01./data/horse.wshero./data/moves.wshero\x02'));
  for (const f of ['worker.js', 'menu/village.webp', 'menu/village-wide.webp', 'menu/dunes.webp', 'menu/dunes-wide.webp']) put(join(page, f), '');
  put(join(data, 'world.wsworld'), world(['village', 'dunes']));
  for (const f of ['village.wshard', 'dunes.wshard', 'rook.wshero', 'horse.wshero', 'moves.wshero', 'music-roads.m4a']) put(join(data, f), '');
  put(join(data, 'world.traits'), 'world 1\nhome village\nmusic roads 12.5\nhero rook\nzone dunes\ntraits 1\nhero other Other\n');
  put(join(crates, 'client/src/who.rs'), 'fn url() { format!("./data/{}.wshero", self.name()) }\n');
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

test('a page may ask for page.html and its service worker before it is laid out to go online', () => {
  const r = release();
  put(join(r.page, 'states.js'), 'made("page.html"); all.register("./isolate.js")');
  assert.deepEqual(r.wrong(), []);
});

test('each file that is taken away is missed, and nothing else', () => {
  for (const [where, name] of [
    ['data', 'horse.wshero'], ['data', 'moves.wshero'], ['data', 'rook.wshero'], ['data', 'dunes.wshard'], ['data', 'music-roads.m4a'],
    ['page', 'worker.js'], ['page', 'menu/dunes-wide.webp'], ['page', 'menu/village.webp'], ['page', 'menu/village-wide.webp'],
  ] as const) {
    const r = release(), { [where]: folder } = r;
    rmSync(join(folder, name));
    const wrong = r.wrong();
    assert.equal(wrong.length, 1, `${name}: ${wrong}`);
    assert.ok(wrong[0]!.includes(`${name} is missing`), wrong[0]);
  }
});

test('only a zone that calls itself early may lack its pictures', () => {
  const r = release(), said = readFileSync(join(r.data, 'world.traits'), 'utf8');
  for (const name of ['dunes.webp', 'dunes-wide.webp']) rmSync(join(r.page, 'menu', name));
  assert.equal(r.wrong().length, 2);
  put(join(r.data, 'world.traits'), `${said}menu early\n`);
  assert.deepEqual(r.wrong(), []);
  put(join(r.data, 'world.traits'), `${said}zone hills\ntraits 1\nmenu early\n`);
  assert.equal(r.wrong().length, 2, 'that is another zone');
});

test('a name that only the built engine has is missed', () => {
  const r = release();
  put(join(r.page, 'engine_bg.wasm'), Buffer.from('./data/horse.wshero./data/elk.wshero./data/moves.wshero'));
  assert.deepEqual(r.wrong(), ['data/elk.wshero is missing. It stands in engine_bg.wasm']);
});

test("names that stand side by side in the engine's bytes are told apart", () => {
  assert.deepEqual(inBytes('horse./data/horse.wsherocamel./data/camel.wsheroboat./data/x.wshard./data/world.ways, ./data/a.txt2'), ['data/horse.wshero', 'data/camel.wshero', 'data/x.wshard', 'data/world.ways']);
});

test("a whole name in the page has to be today's", () => {
  const r = release(), today = 'world-520917355.kinds', old = 'world-50.kinds', page = join(r.page, 'page.html');
  put(join(r.data, today), ''); put(join(r.data, old), ''); renameSync(join(r.data, 'world.wsworld'), join(r.data, 'world-114906633.wsworld'));
  put(join(r.data, 'names.txt'), `${today}\nworld-114906633.wsworld\n`);
  const says = (name: string) => { put(page, `<script id="files">["data/${name}"]</script>`); return r.wrong().filter((w) => /-\d+\.kinds/.test(w)); };
  assert.deepEqual(says(today), []);
  assert.deepEqual(says(old), [`data/${old} is missing. It stands in page.html`]);
});

test('a text that the engine only looks for in a script is no file it asks for', () => {
  assert.deepEqual(inEngine('let own = t.contains("from \\"./client.js\\""); open("./worker.js");'), ['worker.js']);
});

test('a new way to put a name together is an error until somebody says which names it makes', () => {
  const r = release();
  put(join(r.crates, 'bots/src/new.rs'), 'let url = format!("./data/{name}.moods");');
  assert.match(r.wrong().join('\n'), /^data\/\*\.moods in bots\/src\/new\.rs: nobody has told/);
});

test('an empty list of heroes, zones or music is no pass', () => {
  const r = release();
  put(join(r.data, 'world.traits'), 'zone dunes\ntraits 1\nhero rook Rook\n');
  put(join(r.page, 'music.js'), 'const path = `data/music-${name}.m4a`;');
  assert.deepEqual(r.wrong().map((w) => w.split(':')[0]), ['no heroes found', 'no home found', 'no music found']);
});

test("the repo's own page and engine: every way to put a name together is known, and the known ones are found", () => {
  const found: string[] = [], known = { world: 'world', home: 'village', zones: ['dunes'], heroes: ['rook'], music: ['roads'], folk: ['dunes'], voices: ['dunes'], phones: ['dunes'] };
  for (const folder of ['web', 'web/life']) for (const f of readdirSync(join(repo, folder))) if (/\.(js|css|html)$/.test(f)) found.push(...inPage(readFileSync(join(repo, folder, f), 'utf8')));
  for (const f of readdirSync(join(repo, 'crates/client/src'))) if (f.endsWith('.rs')) found.push(...inEngine(readFileSync(join(repo, 'crates/client/src', f), 'utf8')));
  const { files, unknown } = spelled(found, known);
  assert.deepEqual(unknown, []);
  for (const f of ['wsworld', 'kinds', 'traits', 'map', 'ways', 'winds', 'water', 'carries'].map((e) => `data/world.${e}`)) assert.ok(files.has(f), f);
  for (const f of ['data/world.folk', 'data/dunes.wslife', 'data/dunes.wslite', 'data/dunes.wsvoice', 'data/dunes.wshard', 'data/dunes.tables', 'data/rook.wshero', 'data/elk.wshero', 'data/moves.wshero', 'data/music-roads.m4a', 'menu/above-dunes.webp', 'folk.js', 'credits.txt', 'map.css']) assert.ok(files.has(f), f);
});

test('a file that is no world is refused', () => assert.throws(() => zonesIn(Buffer.alloc(200)), /no world file/));

/** A page's program for the inhabitants, made up: it takes only a plain world file, as release 38's did. */
const program = (people: number) => `
  const wasm_bindgen = async () => {};
  wasm_bindgen.Folk = class {
    constructor(world, traits, began) { if (world[0] !== 87) throw new Error('the world file'); if (!traits.startsWith('world 1') || began !== 0) throw new Error('the traits'); }
    open(zone, root, winds, water, carries, movers, keys, ways) { return root.length === 16 && ways[0] === 7 ? 0 : -1; }
    notes() { return ['its ways are those of another file']; }
    should_be() {} go() {} wants() {} bring() {} tell() {}
    people() { return ${people}; }
  };`;
test('somebody has to live in the world with the very files that go online', async () => {
  const r = release(), data = r.data, world = readFileSync(join(data, 'world.wsworld')), plain = world.readUInt32LE(0) === 0xfd2fb528 ? zstdDecompressSync(world) : world;
  put(join(r.page, 'life_bg.wasm'), 'code');
  for (const z of zonesIn(plain)) put(join(data, `${z.replace(/\.wshard$/, '')}.wshard`), Buffer.alloc(256));
  const say = async (people: number, file: Buffer, ways: number) => {
    put(join(r.page, 'folk.js'), program(people)); put(join(data, 'world.wsworld'), file); put(join(data, 'world.ways'), Buffer.from([ways]));
    return (await lives(r.page, data, 'world')).join('\n');
  };
  assert.equal(await say(20, plain, 7), '');
  assert.match(await say(20, zstdCompressSync(plain), 7), /program ends, so nobody would live in the world: Error: the world file/);
  assert.match(await say(20, plain, 8), /nobody would live in .*: its ways are those of another file/);
  assert.match(await say(0, plain, 7), /nobody is alive/);
  // A phone that packs its shapes takes a zone's own file for it, else the plainer one, else the one for everybody: whose ways are tried goes by the same order.
  const first = zonesIn(plain)[0]!.replace(/\.wshard$/, ''), file = (sum: number) => { const b = Buffer.alloc(256); b.fill(sum, 224, 240); return b; };
  for (const v of ['lean_', 'phone_']) { put(join(data, `${v}world.wsworld`), plain); put(join(data, `${v}world.ways`), Buffer.from([7])); }
  const met = async (people: string) => { put(join(r.page, 'folk.js'), people); return (await lives(r.page, data, 'world')).join('\n'); };
  const only = (sum: number) => program(20).replace("ways[0] === 7 ?", `ways[0] === 7 && (zone !== ${JSON.stringify(first)} || [0, ${sum}].includes(root[0])) ?`);
  put(join(data, `lean_${first}.wshard`), file(5));
  assert.equal(await met(only(5)), '', 'without a phone_ file the plainer one counts');
  assert.match(await met(only(4)), /on phones that pack their shapes: its ways are those of another file/);
  put(join(data, `phone_${first}.wshard`), file(4));
  assert.match(await met(only(5)), /on phones that pack their shapes: its ways are those of another file/, 'its own file comes first');
});
