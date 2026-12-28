import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { beside, MARKS, marksIn, oldZones, overdue, strangers } from '../src/old.ts';
import { LIST, roomOf, travels, zonesIn, type Room } from '../src/rooms.ts';
import { leftovers } from '../src/ready.ts';

const ZONES = resolve(import.meta.dirname, '../../../zones'), list = JSON.parse(readFileSync(LIST, 'utf8')) as Record<string, Room>;
/** These still have a travel version. The list only gets shorter: a zone that has lost it must leave the list. */
const STILL = ['nine-dragon'];
const again = (z: string): string => `If ${z} was taken anew on purpose: node tools/world/src/rooms.ts --write ${z}`;

test('every zone is the room it was taken from, at the commit that the list names', () => {
  assert.deepEqual(zonesIn(ZONES), Object.keys(list), 'the zones in tools/world/rooms.json');
  for (const [z, told] of Object.entries(list)) {
    const { missing, ...now } = roomOf(join(ZONES, z));
    assert.deepEqual(missing, [], `${z}: its source.json names files of the room that aren't there`);
    assert.deepEqual(now, told, `${z} isn't the room that the list names. A merge may have put it back. ${again(z)}`);
  }
});

test('no zone gets its travel version back', () => {
  for (const z of Object.keys(list)) {
    const found = travels(join(ZONES, z));
    if (STILL.includes(z)) assert.notDeepEqual(found, [], `${z} has no travel version any more: take it off the list in this test`);
    else assert.deepEqual(found, [], `${z} has something of a travel version`);
  }
});

// `tools/whole` compares each cooked file with it, and that check comes at the very end of a release.
test('every zone in the world has the print of its last good build', () => {
  for (const z of Object.keys(list)) {
    const has = (name: string): boolean => beside(z, name) !== undefined; if (!has('whole.txt')) continue;
    assert.ok(has('fingerprint.json') || ((STILL.includes(z) || z in oldZones()) && has('fingerprint.travel.json')), `zones/${z}/fingerprint.json isn't there: wshard build zones/${z} --no-cook writes it, and it is committed with the zone`);
  }
});

// The walks in it need the cooked file; its names don't, and they say whether the list still is of this zone.
test('whole.txt names the spaces and movers of each zone as its last good build had them', () => {
  const plain = (name: string): string => name.replace(/\d+/g, '#'), behind: string[] = [];
  for (const z of Object.keys(list)) {
    const at = beside(z, 'fingerprint.json') ?? (z in oldZones() ? beside(z, 'fingerprint.travel.json') : undefined), told = beside(z, 'whole.txt'); if (!at || !told) continue;
    const print = JSON.parse(String(at)) as Record<'light' | 'movers', Record<string, number[]>>, lines = String(told).split('\n');
    const count = (what: string): Map<string, number> => { const m = new Map<string, number>(); for (const l of lines) if (l.startsWith(`${what} `)) { const n = plain(l.slice(what.length + 1).trim()); m.set(n, (m.get(n) ?? 0) + 1); } return m; };
    const spaces = count('space'), movers = count('mover');
    for (const [what, has, is] of [['space', spaces, Object.fromEntries(Object.keys(print.light).map((n) => [plain(n), 1]))], ['mover', movers, Object.fromEntries(Object.entries(print.movers).map(([n, r]) => [n, r[0]!]))]] as const)
      for (const n of new Set([...has.keys(), ...Object.keys(is)])) if ((has.get(n) ?? 0) !== (is[n] ?? 0)) behind.push(`${z}: ${what} '${n}', ${has.get(n) ?? 0} in whole.txt, ${is[n] ?? 0} in the build`);
  }
  assert.deepEqual(behind, [], 'node tools/whole/names.ts out/<zone>.wspack writes the names anew; walks and places are looked over by hand');
});

/** Their map is still drawn from the travel version. It may only get shorter, and is empty before a release. */
const OLD_MAPS = ['sky-reach'];
test('the map of each zone is drawn from its last good build', () => {
  // (a marked zone's map is the one that was online with its file)
  for (const z of Object.keys(list).filter((z) => !(z in oldZones()))) {
    const map = join(ZONES, z, 'map.txt'), print = join(ZONES, z, 'fingerprint.json'); if (!existsSync(map) || !existsSync(print)) continue;
    const says = /^build (\w+)$/m.exec(readFileSync(map, 'utf8'))?.[1], is = createHash('sha256').update(readFileSync(print)).digest('hex').slice(0, 16);
    if (OLD_MAPS.includes(z)) assert.notEqual(says, is, `the map of ${z} is new: take it off OLD_MAPS`);
    else assert.equal(says, is, `zones/${z}/map.txt shows another build than fingerprint.json: tools/map/README.md says how to draw it`);
  }
});

test('before a release nothing of a travel version may be left, whatever the lists here allow', () => {
  const folder = mkdtempSync(join(tmpdir(), 'ready-')), zone = join(folder, 'one'), print = '{}\n';
  const build = createHash('sha256').update(print).digest('hex').slice(0, 16);
  try {
    mkdirSync(join(zone, 'parts'), { recursive: true });
    writeFileSync(join(zone, 'fingerprint.json'), print); writeFileSync(join(zone, 'map.txt'), `build ${build}\n`); writeFileSync(join(zone, 'parts/trees.ts'), 'export const n = 1;\n');
    assert.deepEqual(leftovers(zone), []);
    writeFileSync(join(zone, 'parts/trees.ts'), 'if (zone.travel) trees.pop();\n'); assert.deepEqual(leftovers(zone), ['of its travel version: parts/trees.ts says zone.travel']);
    writeFileSync(join(zone, 'map.txt'), 'build 0123456789abcdef\n'); assert.equal(leftovers(zone).length, 2);
    rmSync(join(zone, 'fingerprint.json')); assert.match(leftovers(zone)[1]!, /no fingerprint/);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test('the guard sees one changed line, one lost file and one road', () => {
  const folder = mkdtempSync(join(tmpdir(), 'rooms-')), zone = join(folder, 'sky-reach');
  try {
    cpSync(join(ZONES, 'sky-reach'), zone, { recursive: true, filter: (f) => !/node_modules|\/out(\/|$)/.test(f) });
    const first = JSON.parse(readFileSync(join(zone, 'source.json'), 'utf8')).files[0] as string, at = join(zone, 'src/room', first), was = roomOf(zone);
    assert.equal(was.sum, list['sky-reach']!.sum);
    writeFileSync(at, `${readFileSync(at, 'utf8')}\n// older\n`); assert.notEqual(roomOf(zone).sum, was.sum);
    rmSync(at); assert.deepEqual(roomOf(zone).missing, [first]); assert.equal(roomOf(zone).files, was.files - 1);
    writeFileSync(join(zone, 'src/own.ts'), "zone.road('east road', {});\n"); assert.deepEqual(travels(zone), ['src/own.ts says zone.road(']);
    writeFileSync(join(zone, 'src/travel.ts'), ''); assert.equal(travels(zone).length, 2);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

// A zone may go out for one release in the state of an earlier one: tools/world/src/old.ts.
const HASH = 'a'.repeat(40), SUM = createHash('sha256').update('the old file').digest('hex');
test('a mark without its end, its commit or its file is refused', () => {
  const read = (mark: object): unknown => marksIn(JSON.stringify({ mill: mark }), (z) => z === 'mill'), whole = { until: '52.1', from: HASH, file: SUM };
  assert.deepEqual(read(whole), { mill: whole });
  assert.throws(() => read({ ...whole, until: undefined }), /mill has no "until"/);
  assert.throws(() => read({ ...whole, until: '' }), /mill has no "until"/);
  assert.throws(() => read({ ...whole, from: 'dad473ff' }), /mill has no "from"/);
  assert.throws(() => read({ ...whole, file: undefined }), /mill has no "file"/);
  assert.throws(() => marksIn(JSON.stringify({ gone: whole }), () => false), /gone is no zone/);
});

test('a marked zone with another file than the marked one is refused', () => {
  const data = mkdtempSync(join(tmpdir(), 'old-')), marks = { mill: { until: '52.1', from: HASH, file: SUM } };
  try {
    assert.match(strangers(data, marks)[0]!, /isn't there/);
    writeFileSync(join(data, 'mill.wshard'), 'the old file'); assert.deepEqual(strangers(data, marks), []);
    writeFileSync(join(data, 'mill.wshard'), 'a new cook'); assert.match(strangers(data, marks)[0]!, /is another file/);
    assert.deepEqual(strangers(data, {}), [], 'nobody is marked');
  } finally { rmSync(data, { recursive: true, force: true }); }
});

test('a mark ends with its release, and no later one goes out with it', () => {
  const marks = { mill: { until: '53.1', from: HASH, file: SUM } };
  assert.deepEqual(overdue(marks, 53, 52.1), []);
  assert.match(overdue(marks, 53.1, 53)[0]!, /mill is marked as old until 53.1, and this is 53.1/);
  assert.equal(overdue(marks, 54, 53).length, 1);
  // Nobody says which release it is: then the one that is online tells it, one release later.
  assert.deepEqual(overdue(marks, undefined, 53), []); assert.equal(overdue(marks, undefined, 53.1).length, 1);
  assert.deepEqual(overdue({}, 60, 59), []);
});

test('the marks that stand now are whole, and the world here has the marked files', () => {
  const marks = oldZones();
  for (const z of Object.keys(marks)) for (const name of ['whole.txt', 'map.txt', 'menu/card.webp', 'menu/wide.webp', 'menu/above.webp']) assert.ok(beside(z, name, marks), `${z}: ${name} isn't in ${marks[z]!.from}`);
  const folders = process.env.DATA ? [process.env.DATA] : ['out', 'out/play'].map((f) => resolve(MARKS, '../../..', f)).filter((f) => Object.keys(marks).some((z) => existsSync(join(f, `${z}.wshard`))));
  assert.deepEqual(folders.flatMap((f) => strangers(f, marks)), []);
});
