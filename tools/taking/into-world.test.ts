// Putting a zone that was taken in into a world, with stand-ins for our cook and tables.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { cellsOf, intoWorld, settle } from './into-world.ts';
import { asTaken, record } from './taken.ts';
import { joinGrain, readGrain, readWays, TILES, writeGrain, writeWays, type Row } from './world-files.ts';

const made: string[] = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** Seven by seven cells of three zones, the first in the middle. */
const layout = (): { half: number; shards: string[]; cells: { shard: number }[] } => ({ half: 3, shards: ['pier.wshard', 'fell.wshard', 'moor.wshard'], cells: Array.from({ length: 49 }, (_, i) => ({ shard: i % 3 })) });

/** As take.ts leaves it: with the sums of what is in there now. */
const seal = (taken: string, slug = 'mill'): void => record(taken, { slug, parcel: 'a'.repeat(64), cook: '', sdk: '' });

function place(cook = 'printf new > "$3"', tables = 'if [ "$1" = check ]; then echo "WARNING: it is dear"; else printf made > "${1%.*}.tables"; fi') {
  const at = mkdtempSync(join(tmpdir(), 'into-')), world = join(at, 'world'), taken = join(at, 'taken/mill'); made.push(at);
  const put = (dir: string, files: Record<string, string>): void => { mkdirSync(dir, { recursive: true }); for (const [n, t] of Object.entries(files)) writeFileSync(join(dir, n), t); };
  put(world, { 'world.json': JSON.stringify(layout()), 'world.head': 'world 1\nhome pier\nhero spirit\nhero rook\n', 'world.folk': 'pier voice\n', 'world.wsworld': 'old', 'world.traits': 'old', 'pier.wshard': 'pier', 'rook.wshero': 'rook' });
  put(taken, { 'mill.wshard': 'mill', 'mill.traits': 'traits 1\nhero miller The Miller\nmount dragon like ship\n', 'mill.wslife': 'people', 'mill.wslite': 'few', 'mill.wspack': 'large', 'music-mill.m4a': 'tune', 'credits.txt': 'thanks', 'miller.wshero': 'miller', 'dragon.wshero': 'dragon' });
  put(join(taken, 'menu'), { 'card.webp': 'card' }); put(join(taken, 'cook'), { held: 'for the cook' }); seal(taken);
  const script = (name: string, body: string): string => { const p = join(at, name); writeFileSync(p, `#!/bin/sh\necho "${name} $*" >> "${at}/log"\n${body}\n`); chmodSync(p, 0o755); return p; };
  return { at, world, taken, to: join(at, 'new'), programs: { cook: script('cook', cook), tables: script('tables', tables), ways: script('ways', 'printf ways > mill.wsways') } };
}
type Place = ReturnType<typeof place>;
/** With whatever a test has put into the taken zone, as if it had come so. */
const go = (p: Place, at: [number, number][] = [[2, -2]], slug = 'mill'): ReturnType<typeof intoWorld> => { if (existsSync(join(p.taken, 'taken.json'))) seal(p.taken, slug); return intoWorld(p.taken, p.world, p.to, at, p.programs); };
const text = (p: Place, name: string): string => readFileSync(join(p.to, name), 'utf8');

test('a new zone, its hero and its people are in the new folder, and the old one is as it was', () => {
  const p = place(); for (const n of readdirSync(p.world)) chmodSync(join(p.world, n), 0o444);     // as finished worlds are kept
  const was = readdirSync(p.world).map((n) => [n, readFileSync(join(p.world, n), 'utf8')]), got = go(p);
  assert.deepEqual(got.faults, []);
  assert.deepEqual(readdirSync(p.to).sort(), ['dragon.wshero', 'mill.tables', 'mill.traits', 'mill.wshard', 'mill.wslife', 'mill.wslite', 'miller.wshero', 'music-mill.m4a', 'pier.wshard', 'rook.wshero', 'world.folk', 'world.head', 'world.json', 'world.tables', 'world.wsworld']);
  assert.equal(text(p, 'world.wsworld'), 'new'); assert.equal(text(p, 'world.folk'), 'pier voice\nmill phones\n');
  assert.equal(text(p, 'world.head'), 'world 1\nhome pier\nhero spirit\nhero rook\nhero miller\nmount dragon\n');
  const now = JSON.parse(text(p, 'world.json')) as ReturnType<typeof layout>;
  assert.equal(now.shards[3], 'mill.wshard'); assert.deepEqual(now.cells.flatMap((c, i) => (c.shard === 3 ? [i] : [])), [(-2 + 3) * 7 + 2 + 3]);
  assert.ok(got.notes.some((n) => /New in this world: hero miller, mount dragon\. The server needs/.test(n))); assert.ok(got.notes.includes('it is dear'));
  assert.deepEqual(readFileSync(join(p.at, 'log'), 'utf8').trim().split('\n'), ['cook world world.json world.wsworld', 'tables mill.wshard', 'tables world.wsworld', 'tables check pier.wshard fell.wshard moor.wshard mill.wshard world.wsworld']);
  assert.deepEqual(readdirSync(p.world).map((n) => [n, readFileSync(join(p.world, n), 'utf8')]), was);
  assert.match(go(p).faults[0]!, /is there already/);
});

test('a newer version keeps its cells, and nothing of the older one stays', () => {
  const p = place(); assert.deepEqual(go(p).faults, []);
  for (const n of ['mill.wslife', 'mill.wslite', 'music-mill.m4a']) rmSync(join(p.taken, n)); writeFileSync(join(p.taken, 'mill.wshard'), 'newer'); seal(p.taken);
  const to = join(p.at, 'newer'), got = intoWorld(p.taken, p.to, to, [], p.programs);
  assert.deepEqual(got, { faults: [], notes: ['it is dear'] }, 'and its hero is no new one');
  assert.equal(readFileSync(join(to, 'mill.wshard'), 'utf8'), 'newer'); assert.ok(!readdirSync(to).some((n) => /^(mill\.wsli|music)/.test(n)));
  assert.equal(readFileSync(join(to, 'world.folk'), 'utf8'), 'pier voice\n');
});

test('what was changed after a zone was taken in goes nowhere', () => {
  for (const [change, why] of [
    [(d: string): void => writeFileSync(join(d, 'mill.wshard'), 'another'), /mill\.wshard in .* was changed after/], [(d: string): void => rmSync(join(d, 'miller.wshero')), /miller\.wshero is gone from/], [(d: string): void => writeFileSync(join(d, 'menu/more.webp'), 'x'), /menu\/more\.webp in .* came there after/],
  ] as const) { const p = place(); change(p.taken); assert.match(intoWorld(p.taken, p.world, p.to, [[2, -2]], p.programs).faults.join(), why); assert.ok(!existsSync(p.to)); }
  const p = place(), other = join(p.at, 'taken/moor'); writeFileSync(join(p.taken, 'menu/.DS_Store'), 'x'); writeFileSync(join(p.taken, '.DS_Store'), 'x'); assert.deepEqual(asTaken(p.taken).faults, [], 'a Mac does that when somebody looks');
  assert.deepEqual(go(p).faults, []); assert.ok(!existsSync(join(p.to, '.DS_Store')));
  renameSync(p.taken, other); assert.match(asTaken(other).faults.join(), /holds the zone mill, and has to be called so/);
});

test('cells that don\'t do are refused in words', () => {
  for (const [at, why] of [
    [[], /isn't in this world yet/], [[[4, 0]], /4,0 is no cell: they go from -3 to 3/], [[[0.5, 0]], /no cell/], [[[NaN, 1]], /no cell/], [[[0, 0]], /everybody arrives/], [[[1, 1], [2, 2]], /touches itself/],
  ] as [[number, number][], RegExp][]) assert.match(settle(layout(), 'mill', at).join(), why);
  const few = layout(); few.cells = few.cells.map((_, i) => ({ shard: i === 0 ? 2 : i % 2 }));
  assert.match(settle(few, 'mill', [[-3, -3]]).join(), /moor would be nowhere any more/);
  assert.match(settle({ half: 3, shards: [] }, 'mill', [[1, 1]]).join(), /names no zone for each cell/);
});

test('a fault at any step leaves nothing behind', () => {
  for (const [p, why] of [
    [place('echo "too many points" >&2; exit 1'), /world with it can't be made:\ntoo many points/], [place(undefined, 'echo no; exit 1'), /tables can't be made:\nno/],
    [place(undefined, 'if [ "$1" = check ]; then echo older; exit 1; fi'), /finished world isn't right:\nolder/],
  ] as const) { assert.match(go(p).faults.join(), why); assert.deepEqual(readdirSync(p.at).sort(), ['cook', 'log', 'tables', 'taken', 'ways', 'world']); }
  const p = place(); rmSync(join(p.taken, 'taken.json')); assert.match(go(p).faults[0]!, /never taken in/);
  const q = place(); writeFileSync(join(q.taken, 'pier.traits'), 'x'); assert.match(go(q).faults[0]!, /pier\.traits isn't named after mill/);
});

test('cells on the line are read as numbers, and what is none is said', () => {
  assert.deepEqual(cellsOf('3,-2  1,0'), [[3, -2], [1, 0]]); assert.deepEqual(cellsOf(''), []);
  for (const odd of ['3', '3,', 'x,1']) assert.match(settle(layout(), 'mill', cellsOf(odd)).join(), /no cell/, odd);
});

// ---- what holds a part for each zone

/** A zone's file with a sum of its own, as far as anybody here reads it. */
const zoneFile = (sum: number): Buffer => Buffer.alloc(256, sum);
const root = (sum: number): Buffer => Buffer.alloc(32, sum), tile = (n: number): Buffer => Buffer.alloc(128 * 128, n), row = (sum: number, material: number, t: number): Row => ({ of: root(sum), material, tile: t });

test('ways and grain come out as they went in, and cut ones are refused', () => {
  const ways = new Map([['pier', Buffer.from('abc')], ['fell', Buffer.alloc(0)]]), file = writeWays(ways);
  assert.deepEqual(readWays(file), ways); assert.throws(() => readWays(file.subarray(0, 8)), /cut off|whole/); assert.throws(() => readWays(Buffer.concat([file, file])), /twice/);
  const grain = writeGrain([row(1, 7, 0)], [tile(5)]);
  assert.deepEqual(readGrain(grain), { rows: [row(1, 7, 0)], tiles: [tile(5)] }); assert.throws(() => readGrain(grain.subarray(1)), /knows/); assert.throws(() => readGrain(grain.subarray(0, -1)), /whole/);
});

test('grain: the new zone gets tiles behind the others, and what nobody wears goes', () => {
  const world = writeGrain([row(1, 0, 0), row(2, 0, 1), row(1, 4, 2)], [tile(10), tile(20), tile(30)]), own = writeGrain([row(3, 9, 0)], [tile(40)]);
  assert.deepEqual(readGrain(joinGrain(world, own, [root(1), root(3)])!), { rows: [row(1, 0, 0), row(1, 4, 1), row(3, 9, 2)], tiles: [tile(10), tile(30), tile(40)] });
  const full = writeGrain(Array.from({ length: TILES }, (_, i) => row(1, i, i)), Array.from({ length: TILES }, (_, i) => tile(i)));
  assert.equal(joinGrain(full, own, [root(1), root(3)]), undefined, 'no room'); assert.ok(joinGrain(full, own, [root(3)]), 'room, as the others are gone');
});

/** A world with all of it: ways, grain, and a plainer file of the pier for phones. */
function whole(): Place {
  const p = place(undefined, 'if [ "$1" != check ]; then case "$1" in *.wsworld) cat pier.wshard > world.kinds ;; *) printf made > "${1%.*}.tables" ;; esac; fi'), lean = join(p.world, 'lean'); mkdirSync(lean);
  ['pier', 'fell', 'moor'].forEach((z, i) => { writeFileSync(join(p.world, `${z}.wshard`), zoneFile(i + 1)); writeFileSync(join(p.world, `${z}.tables`), z); });
  writeFileSync(join(p.taken, 'mill.wshard'), zoneFile(9)); writeFileSync(join(p.taken, 'mill.grain'), writeGrain([row(9, 3, 0)], [tile(90)]));
  writeFileSync(join(p.world, 'world.ways'), writeWays(new Map(['pier', 'fell', 'moor'].map((z) => [z, Buffer.from(z)])))); writeFileSync(join(p.world, 'world.grain'), writeGrain([row(1, 0, 0), row(8, 0, 1)], [tile(1), tile(8)]));
  writeFileSync(join(lean, 'pier.wshard'), zoneFile(8)); writeFileSync(join(lean, 'pier.tables'), 'plainer'); writeFileSync(join(lean, 'pier.floor'), 'floor');
  writeFileSync(join(lean, 'world.ways'), writeWays(new Map(['pier', 'fell', 'moor'].map((z) => [z, Buffer.from(z === 'pier' ? 'plainer' : z)]))));
  return p;
}

test('somebody can live in the new zone, its ground has grain, and phones get a world with it too', () => {
  const p = whole(); assert.deepEqual(go(p).faults, []);
  const ways = (n: string): Record<string, string> => Object.fromEntries([...readWays(readFileSync(join(p.to, n)))].map(([z, w]) => [z, w.toString()]));
  assert.deepEqual(ways('world.ways'), { pier: 'pier', fell: 'fell', moor: 'moor', mill: 'ways' }); assert.deepEqual(ways('lean/world.ways'), { pier: 'plainer', fell: 'fell', moor: 'moor', mill: 'ways' });
  assert.deepEqual(readGrain(readFileSync(join(p.to, 'world.grain'))).rows, [row(1, 0, 0), row(8, 0, 1), row(9, 3, 2)], 'that of the plainer pier stays');
  assert.deepEqual(readdirSync(join(p.to, 'lean')).sort(), ['pier.floor', 'pier.tables', 'pier.wshard', 'world.kinds', 'world.ways', 'world.wsworld']);
  assert.deepEqual([readFileSync(join(p.to, 'world.kinds')), readFileSync(join(p.to, 'lean/world.kinds'))], [zoneFile(1), zoneFile(8)], 'each made beside its own pier');
  assert.ok(!readdirSync(p.to).some((n) => n.startsWith('lean_')));
});

test('what would leave a zone without anybody, or phones without a world, is refused', () => {
  const lost = whole(); writeFileSync(lost.programs.ways, '#!/bin/sh\nexit 0\n'); assert.match(go(lost).faults.join(), /Nobody finds a way in it/);
  const other = whole(); writeFileSync(join(other.world, 'world.winds'), 'winds 1\nzone pier\nblow 1\n');
  assert.match(go(other).faults.join(), /world\.winds says something else of pier/);
  const heavy = whole(), pier = join(heavy.at, 'taken/pier'); renameSync(heavy.taken, pier); heavy.taken = pier;
  assert.match(go(heavy, [], 'pier').faults.join(), /pier has a plainer file for phones/);
  const none = whole(); writeFileSync(join(none.world, 'lean/world.ways'), writeWays(new Map())); assert.match(go(none).faults.join(), /lean\/world\.ways in .* has none for pier/);
  for (const p of [lost, other, heavy, none]) assert.deepEqual(readdirSync(p.at).sort().filter((n) => n.startsWith('.') || n === 'new'), []);
});
