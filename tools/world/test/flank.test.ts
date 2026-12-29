// The shaped face of a tall side: its rim stays point for point, both sides meet at a corner, it is one closed sheet, and it keeps off the road.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SIDE } from '../../../zones/roads/bend.ts';
import { bankFor, type Bank } from '../src/bank.ts';
import type { OpenPack } from '../../../packages/sdk/src/read.ts';
import { round, wornBy } from '../src/clad.ts';
import { facets, flankFor, MOST } from '../src/flank.ts';
import type { Side } from '../src/solid.ts';

const TOP = (a: number): number => Math.max(12, 118 + 22 * Math.sin((a - 250) / 23) - 0.0016 * (a - 250) ** 2);
const make = (side: Side, shaped: boolean, shell = false): Bank => {
  const wide = side === 'west', at = (s: number): number => (wide ? round(-SIDE, s) : round(s, -SIDE)), edge = Array.from({ length: 251 }, (_, i): [number, number] => [-SIDE + i * 2, 12]);
  return bankFor(side, edge, { ground: () => null, wall: () => false, below: () => null, flat: true, cliff: (s) => ({ top: TOP(at(s)), back: .02 }), shell, ...(shaped ? { shape: (ups) => flankFor(ups, at, (e) => e < 0, [.67, .55]) } : {}) });
};
const key = (p: readonly number[], i: number): string => [0, 1, 2].map((k) => p[i * 3 + k]!.toFixed(4)).join(' ');
/** The points on edges that only one triangle has, by their places. */
const rim = ({ pos, tris }: Bank['cliff']): Set<string> => { const n = new Map<string, number>(); for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) { const e = [key(pos, tris[t + k]!), key(pos, tris[t + (k + 1) % 3]!)].sort().join('|'); n.set(e, (n.get(e) ?? 0) + 1); } assert.ok([...n.values()].every((v) => v <= 2), 'an edge has more than two faces'); return new Set([...n].filter(([, v]) => v === 1).flatMap(([e]) => e.split('|'))); };

for (const side of ['west', 'north'] as const) test(`${side}: the shape changes nothing on the line at 250 m`, () => {
  const old = make(side, false), now = make(side, true), c = side === 'west' ? 0 : 2, line = (b: Bank): string[] => [...new Set(Array.from({ length: b.cliff.pos.length / 3 }, (_, i) => i).filter((i) => Math.abs(b.cliff.pos[i * 3 + c]! + SIDE) < .021 && Math.abs(b.cliff.pos[i * 3 + 2 - c]!) < SIDE - .1).map((i) => key(b.cliff.pos, i)))];
  assert.deepEqual(now.stops, old.stops); assert.deepEqual(now.lip, old.lip);
  const before = new Set(line(old)); for (const b of old.stops) if (Math.abs(b) < SIDE - .1) { const mine = line(now).filter((p) => Math.abs(Number(p.split(' ')[2 - c]) - b) < 1e-3); assert.ok(mine.length >= (TOP(side === 'west' ? round(-SIDE, b) : round(b, -SIDE)) > 12.001 ? 2 : 0), `no rim at ${b}`); }
  // Every open edge of the sheet lies at the verge, at the brink, or on a corner's upright.
  for (const p of rim(now.cliff)) { const v = p.split(' ').map(Number), a = v[2 - c]!; assert.ok(before.has(p) || Math.abs(a) >= SIDE - .1, `open at ${p}`); }
});
test('it stays off the road, and out of the square', () => { for (const side of ['west', 'north'] as const) { const { pos } = make(side, true).cliff, c = side === 'west' ? 0 : 2; for (let i = 0; i < pos.length; i += 3) assert.ok(-SIDE - pos[i + c]! <= MOST + .03 && -SIDE - pos[i + c]! >= -.021, `${pos.slice(i, i + 3)}`); } });
test('the two sides of a corner share its upright', () => { const [w, n] = (['west', 'north'] as const).map((s) => { const r = rim(make(s, true).cliff); return new Set([...r].filter((p) => { const [x, , z] = p.split(' ').map(Number); return Math.abs(x! - z!) < 1e-3; })); }); assert.ok(w!.size > 10); assert.deepEqual([...w!].sort(), [...n!].sort()); });
test('its faces look out, and hard edges change no face', () => {
  const { cliff } = make('west', true), h = facets(cliff.pos, cliff.uv, cliff.tris); assert.equal(h.tris.length, cliff.tris.length); h.tris.forEach((i, k) => assert.equal(key(h.pos, i), key(cliff.pos, cliff.tris[k]!)));
  let out = 0, all = 0; for (let t = 0; t < cliff.tris.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => cliff.tris[t + k]! * 3) as [number, number, number], p = cliff.pos, area = ((p[b + 1]! - p[a + 1]!) * (p[c + 2]! - p[a + 2]!) - (p[b + 2]! - p[a + 2]!) * (p[c + 1]! - p[a + 1]!)) / 2; all += Math.abs(area); if (area < 0) out -= area; } assert.ok(out > .85 * all, `${(out / all * 100).toFixed(0)} % look out`);
});
test('a zone says the flank and its pillars itself, and each pillar has its own tone, darker where little sky gets to it', () => {
  const worn = wornBy({ pack: { zone: { cliffs: { rock: 'cliff', flank: true, pillars: { wide: 2.5, colour: [.18, .145, .185], at: 'aRk', stone: 2 } } }, materials: [{ name: 'land/cliff' }], instances: [], meshes: [] } } as unknown as OpenPack)!;
  assert.equal(worn.flank, true); assert.equal(wornBy({ pack: { zone: { cliffs: { rock: 'cliff' } }, materials: [{ name: 'cliff' }], instances: [], meshes: [] } } as unknown as OpenPack)!.paint, undefined);
  for (const [a, y, open, red] of [[3.1, 40, 1, .119207], [612.4, -7.5, .3, .167271], [1888, 118, .72, .107234]] as const) { const p = worn.paint!(a, y, open); assert.ok(Math.abs(p.colour[0]! - red) < 1e-6 && Math.abs(p.colour[1]! / p.colour[0]! - .145 / .18) < 1e-9); assert.deepEqual(p.extra, { aRk: [a, y, 2] }); }
});
for (const side of ['west', 'north'] as const) test(`${side}: behind the shape of a hollow mountain the line is closed too`, () => {
  const plain = make(side, true), { cliff } = make(side, true, true), c = side === 'west' ? 0 : 2, on = (i: number): boolean => Math.abs(cliff.pos[i * 3 + c]! + SIDE) < .05;
  // The shape in front is the same, triangle for triangle, and what comes on top lies on the line and looks out.
  assert.deepEqual(cliff.tris.slice(0, plain.cliff.tris.length), plain.cliff.tris);
  const more = cliff.tris.slice(plain.cliff.tris.length); assert.ok(more.every(on));
  for (let a = -200; a < 200; a += 7.3) {
    const y = 12 + (TOP(side === 'west' ? round(-SIDE, a) : round(a, -SIDE)) - 12) / 2; let shut = 0;
    for (let t = 0; t < more.length; t += 3) { const [p, q, r] = [0, 1, 2].map((k) => [cliff.pos[more[t + k]! * 3 + 2 - c]!, cliff.pos[more[t + k]! * 3 + 1]!]) as [number[], number[], number[]], s = (u: number[], v: number[]): number => (v[0]! - u[0]!) * (y - u[1]!) - (v[1]! - u[1]!) * (a - u[0]!), n = [s(p, q), s(q, r), s(r, p)]; if (n.every((v) => v >= 0) || n.every((v) => v <= 0)) shut++; }
    assert.ok(shut >= 1 || y < 12.5, `open at ${a}`);
  }
});
