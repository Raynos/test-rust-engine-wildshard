import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { Zone } from '../src/author.ts';

/** The rows of a zone's water, by their number from north to south. */
const rows = (zone: Zone): Map<number, string[]> => {
  const out = new Map<number, string[]>();
  for (const line of zone.water.text()!.trimEnd().split('\n').slice(2)) { const z = Number(line.split(' ')[2]); out.set(z, [...(out.get(z) ?? []), line]); }
  return out;
};

test('water becomes rows of heights, one cell onto the shore, and a zone without any says nothing', () => {
  const zone = new Zone('wet', 1);
  assert.equal(zone.water.text(), undefined);
  // A pool of 3 by 3 cells, 4 m deep, in ground at 0.
  zone.water.add({ high: (x, z) => (Math.abs(x) < 3 && Math.abs(z) < 3 ? -0.5 : undefined), bed: (x, z) => (Math.abs(x) < 3 && Math.abs(z) < 3 ? -4.5 : 0) });
  assert.deepEqual(zone.water.text()!.split('\n').slice(0, 2), ['water 1', 'cell 2']);
  const all = rows(zone);
  assert.deepEqual([...all.keys()], [-2, -1, 0, 1, 2]);
  assert.deepEqual(all.get(-2), ['row -2 -2 -6.5 -0.5*5']);
  assert.deepEqual(all.get(0), ['row -2 0 -6.5 -0.5*5']);
});

test('shallow water is left out, and below a dam it stays dry', () => {
  const zone = new Zone('dam', 1);
  zone.water.add({ high: (x) => (x < 0 ? 5 : x > 20 ? 0.5 : -Infinity), bed: () => 0, low: () => -1 });
  assert.deepEqual(rows(zone).get(0), ['row -125 0 -1 5*125']);
});

test('no water stands in the air behind the crest of a dam', () => {
  // A lake up to x -10, 5 m deep, a crest of 4 m that it covers by 0.2 m, and behind it a valley 8 m lower.
  const bed = (x: number): number => (x < -10 ? -5 : x <= -6 ? -.2 : -8), zone = new Zone('crest', 1);
  zone.water.add({ high: (x) => (x <= -6 ? 0 : undefined), bed, low: bed });
  // Cell -5 lies on the crest and has the lake beside it, and the crest goes on: water. With a crest of one cell there is none on it.
  assert.deepEqual(rows(zone).get(0), ['row -125 0 -5 0*121']);
  const thin = (x: number): number => (x < -10 ? -5 : x <= -9 ? -.2 : -8), other = new Zone('thin', 1);
  other.water.add({ high: (x) => (x <= -9 ? 0 : undefined), bed: thin, low: thin });
  assert.deepEqual(rows(other).get(0), ['row -125 0 -5 0*120']);
});

test('nobody swims in a brook that falls like a stair', () => {
  // 1.6 m of water on a slope between two level pools: steep, and as a stream runs.
  const brook = (fall: number): string[] => {
    const land = (x: number): number => (x < 0 ? 0 : x > 20 ? -20 * fall : -x * fall), zone = new Zone('brook', 1);
    zone.water.add({ high: (x) => land(x) + 1.6, bed: land, low: land }); return rows(zone).get(0)!;
  };
  const cells = (list: string[]): number => list.flatMap((l) => l.split(' ').slice(4)).reduce((n, h) => n + +(h.split('*')[1] ?? 1), 0);
  assert.equal(cells(brook(.1)), 251);
  assert.ok(cells(brook(1.3)) < 251 - 8, `${cells(brook(1.3))}`);
});

test('a height that is no number is refused', () => {
  const zone = new Zone('odd', 1); zone.water.add({ high: () => 1, bed: () => Number.NaN });
  assert.throws(() => zone.water.text(), /isn't a number/);
});

test('a zone may say once where its water ends in the open', () => {
  const zone = new Zone('throat', 1); zone.water.add({ high: (x) => (x < 0 ? 5 : undefined), bed: () => 0 });
  const before = zone.water.text()!; zone.water.open({ x: 140, z: -145, r: 32 });
  assert.equal(zone.water.text(), before.replace('cell 2\n', 'cell 2\nopen 140 -145 32\n'));
  assert.throws(() => zone.water.open({ x: 0, z: 0, r: 5 }), /one already/);
  assert.throws(() => new Zone('odd', 1).water.open({ x: 0, z: 0, r: Number.NaN }), /no number/);
});

/** A sea with an island on the square's edge, a hole and a deep place, and a second water over it. */
const sea = (past?: number): Zone => {
  const zone = new Zone('sea', 1), more = past === undefined ? {} : { past };
  zone.water.add({ high: (x, z) => (Math.hypot(x - 140, z + 145) < 32 ? undefined : -1.25 - Math.max(0, 5 - Math.hypot(x, z - 90) / 10)), bed: (x, z) => Math.max(-80, 12 - Math.hypot(x + 230, z) * .6), low: (x) => (x > 100 ? -249 : -80), ...more });
  zone.water.add({ high: (x) => (x < -240 ? 9 : undefined), bed: () => 4 });
  return zone;
};

test('water that doesn\'t go past the square is written as before there was a word for it, to the last byte', () => {
  // (the sum is that of the text which the kit wrote before `past` came)
  for (const past of [undefined, 0]) assert.equal(createHash('sha256').update(sea(past).water.text()!).digest('hex'), '5a11f5b2744b2371272fe563ddc85ac965690b793b7de55501ebd1a5ff410573');
});

test('water goes on past the square as far as it is told, and is the same inside', () => {
  const zone = new Zone('on', 1); zone.water.add({ high: () => 0, bed: (x) => (x > 258 ? 0 : -9), low: () => -9, past: 14 });
  const all = rows(zone);
  // Cells end a metre past their middle: with 131 the last one ends at 263 m, and the shore's own cell, past 258 m, at 261 m.
  assert.deepEqual([Math.min(...all.keys()), Math.max(...all.keys())], [-131, 131]);
  assert.deepEqual(all.get(0), ['row -131 0 -9 0*262']);
  const near = new Zone('near', 1); near.water.add({ high: () => 0, bed: (x) => (x > 258 ? 0 : -9), low: () => -9 });
  assert.deepEqual(rows(near).get(0), ['row -125 0 -9 0*251']);
});

test('past the square a cell over a step is as deep as its deepest place', () => {
  // The step lies in the seaward half of a cell, whose middle is on the ledge: at 251.5 m, and the other way round at a corner.
  const step = 251.5, bed = (x: number, z: number): number => (Math.max(Math.abs(x), Math.abs(z)) < step ? -20 : -2);
  for (const low of [bed, undefined]) {
    const zone = new Zone('step', 1); zone.water.add({ high: () => 0, bed, ...(low ? { low } : {}), past: 14 });
    const lows = new Map<string, number>();
    for (const l of zone.water.text()!.split('\n')) { const w = l.split(' '); if (w[0] !== 'row') continue; let x = +w[1]!; for (const h of w.slice(4)) for (let n = +(h.split('*')[1] ?? 1); n > 0; n--) lows.set(`${x++} ${w[2]}`, +w[3]!); }
    const least = low ? -20 : -22;
    for (const [x, z] of [[126, 0], [-126, 7], [3, 126], [-9, -126], [126, 126], [-126, 126]]) assert.equal(lows.get(`${x} ${z}`), least, `${x} ${z}`);
    for (const [x, z] of [[127, 0], [0, -127], [128, 128]]) assert.equal(lows.get(`${x} ${z}`), low ? -2 : -4, `${x} ${z}`);
    // Wherever somebody may be over the bed, they are in the water: every half metre along a way out.
    for (let x = 245; x < 262; x += .5) assert.ok(lows.get(`${Math.round(x / 2)} 0`)! <= bed(x, 0), `${x}`);
  }
});

test('no water reaches the road round the zone, however far it is told to go', () => {
  for (let past = 0; past <= 24; past += .5) {
    const zone = new Zone('far', 1); zone.water.add({ high: () => 0, bed: () => -9, past });
    const last = Math.max(...rows(zone).keys()) * 2 + 1; assert.ok(last <= Math.max(251, 250 + past) && last > 250 + past - 2, `${past}: ${last}`);
  }
});

test('water that goes further than the road, or backwards, is refused', () => {
  for (const past of [24.5, 31, -1, Number.NaN, Infinity]) assert.throws(() => new Zone('odd', 1).water.add({ high: () => 0, bed: () => -9, past }), /past the zone's square[^]*0 to 24 metres/);
});
