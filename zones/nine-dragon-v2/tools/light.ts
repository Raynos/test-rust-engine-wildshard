// Works out the light of the whole city with every district dressed, in the two halves that the room keeps apart: what falls on the plain city, and what falls on the districts.
// The room's own sums (its src/look/light/bake.ts) do the work, every 2 m, in blocks of 8 x 8 x 8 cells near a surface. A district's lamps are reckoned one by one near the eye, as the room does (its near.ts):
// for that every place of 7 m has a list of those that light something in it, and every lamp a small picture of how far it sees (its round.ts). Farther off the cells have them.
//   node --max-old-space-size=60000 tools/light.ts [folder for what was worked out, so that a change of strength needs no new sums]
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { brotliCompressSync, constants } from 'node:zlib';
import { createCanvas } from '@napi-rs/canvas';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { BRICK, DISTRICT, HOUR, LAMPS, OWN } from '../shaders/common.ts';
import { FORM, kept as inBytes } from '../src/cells.ts';
import { dress } from '../src/dressed.ts';
import { found, noted } from '../src/lists.ts';
import { plainCity, room } from '../src/room.ts';
import { stands as counts, unlike, type Stood } from '../src/whole.ts';

const here = new URL('..', import.meta.url).pathname, keep = process.argv[2], N = 512 / BRICK.cell, n = N * N * N, half = -N / 2, block = { cell: BRICK.cell, nx: N, ny: N, nz: N }, low: [number, number, number] = [half, 0, half];
// (git holds the things of a part of the city only: THINGS=<file> names the full assets/things.json. Light is kept where they stand, so all of them have to be there)
const set = JSON.parse(readFileSync(process.env.THINGS ?? `${here}assets/things.json`, 'utf8')) as { name: string; reach: number; at: [string, ...number[]][] }[], from = { things: found().lists.things };
{ const is: Stood = {}; for (const k of set) for (const [d, ...m] of k.at) counts(is, d, k.name, 0, (m as number[]).slice(12, 15)); const off = unlike(found().things, is); if (off.length) throw new Error(`these are not all things of the city: ${off.length} kinds differ, ${off.slice(0, 5).join('; ')}`); }
const checks: Record<string, string> = {}, store = (file: string, f: Uint8Array): void => { writeFileSync(`${here}assets/${file}`, f); checks[file] = createHash('sha256').update(f).digest('hex'); };
const clock = Date.now(), say = (...a: unknown[]): void => console.log(((Date.now() - clock) / 1000).toFixed(0), 's', ...a);
const city = await plainCity(), all = dress(), at = (i: number, j: number, k: number): number => ((((k + half) % N + N) % N) * N + j) * N + (((i + half) % N + N) % N), cell = (i: number, j: number, k: number): number => (j * N + k) * N + i;
const number = (h: number): number => { const e = (h >> 10) & 31, m = h & 1023; return e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024); };
// What of the plain city stops light, by the room's own rule (its src/zone/city/open.ts): not the small pieces that are only drawn from near by, such as bars and rods. And without what these districts draw in their own way
const cards = room.EVERY as any[], stands = [...city.solids, ...city.under, /* (a house in whose place a district draws nothing: from a street far from that district it still stands there, before the low sun) */ ...city.hidden].filter((s) => !(s as { near?: boolean }).near), spreads = stands.map((s) => room.spread(s));
const without = (on: any[]): object[] => { const covers = on.flatMap((c) => [...c.covers ?? [], ...c.gone ?? []]); return stands.filter((_, i) => !covers.some((k: any) => room.inside(spreads[i], k))); };
interface Raw { /** what comes straight from the lamps, and what the walls throw back of it */ lamps: Float32Array; bounce: Float32Array; sky: Float32Array; near: Uint8Array; /** the way it all comes from, 127.5 is none */ way: Uint8Array }
let boxes: any; const maps = new Map<number, Float32Array>(), two = Float32Array.from(all.lamps.flatMap((l) => [...l.at, l.reach, ...l.colour.map((c) => c * l.power), 0]));
/** two sums: what burns in the plain city, with the last sun on its walls, and the districts' own lamps with the sun of their hour */
function work(): Raw[] {
  // (the room's light is stopped by the city's solids and by each district's own list, and by nothing else that is drawn)
  const solids: object[] = [...without(cards), ...all.stops]; say(solids.length, 'solids,', all.stops.length, 'of them in the districts');
  boxes = new room.Upright(room.upright(solids)); const one = Float32Array.from(city.lamps()), power = new Float32Array(256).fill(1), baker = new room.Baker(block, boxes, new Map()); say(one.length / 8, 'lamps in the city,', two.length / 8, 'in the districts');
  const near = new Uint8Array(n); let raw: Raw[] = [];
  for (const [lamps, sun, dir] of [[one, room.SUNS.evening.colour, room.SUNS.evening.dir], [two, DISTRICT.sunk, DISTRICT.towards]] as const) {
    baker.round.clear(); const b = baker.bake(low, lamps, power, { dir, colour: sun }), lit = new Float32Array(n * 3), bounce = new Float32Array(n * 3), sky = new Float32Array(n), way = new Uint8Array(n * 3);
    for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) { const o = at(i, j, k) * 4, to = cell(i, j, k); for (let c = 0; c < 3; c++) { lit[to * 3 + c] = number(b.lamps[o + c]); bounce[to * 3 + c] = number(b.bounce[o + c]); way[to * 3 + c] = b.way[o + c]; } sky[to] = number(b.bounce[o + 3]); if (baker.full[(k * N + j) * N + i] > .01) near[to] = 1; }
    raw.push({ lamps: lit, bounce, sky, near, way }); say('worked out');
  }
  for (const [q, map] of baker.round) maps.set(q, map);
  // where a cell of 1 m has its middle in something solid
  const F = N * 2; solid = new Uint8Array(F * F * F); const a = boxes.at as Float32Array;
  for (let o = 0; o < a.length; o += 6) { const r = [0, 1, 2].map((c) => { const from = c === 1 ? 0 : N; return [Math.max(0, Math.ceil(a[o + c]! + from - .5)), Math.min(F - 1, Math.floor(a[o + c + 3]! + from - .5))] as const; }); for (let j = r[1]![0]; j <= r[1]![1]; j++) for (let k = r[2]![0]; k <= r[2]![1]; k++) for (let i = r[0]![0]; i <= r[0]![1]; i++) solid[(j * F + k) * F + i] = 1; }
  if (keep) { raw.forEach((r, i) => { for (const k of ['lamps', 'bounce', 'sky', 'near', 'way'] as const) writeFileSync(`${keep}/light-${i}-${k}.bin`, new Uint8Array(r[k].buffer)); }); const flat = new Float32Array(two.length / 8 * 576); for (const [q, map] of maps) flat.set(map, q * 576); writeFileSync(`${keep}/maps.bin`, new Uint8Array(flat.buffer)); writeFileSync(`${keep}/solid.bin`, solid); }
  return raw;
}
let solid = new Uint8Array(0);
const file = (k: string): ArrayBuffer => { const b = readFileSync(`${keep}/${k}.bin`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const had = keep && existsSync(`${keep}/light-1-way.bin`);
// (each lamp has 576 numbers of four bytes there, by its place in the list: after another count of lamps every one would get another one's light)
if (had && statSync(`${keep}/maps.bin`).size !== two.length / 8 * 576 * 4) throw new Error(`the sums in ${keep} were made with ${statSync(`${keep}/maps.bin`).size / 2304} lamps, and there are ${two.length / 8} now: take a new folder (light-1-sun.bin may go along)`);
const load = (i: number): Raw => { const f = (k: string): ArrayBuffer => file(`light-${i}-${k}`); return { lamps: new Float32Array(f('lamps')), bounce: new Float32Array(f('bounce')), sky: new Float32Array(f('sky')), near: new Uint8Array(f('near')), way: new Uint8Array(f('way')) }; };
if (had) { solid = new Uint8Array(file('solid')); const flat = new Float32Array(file('maps')); for (let q = 0; q < two.length / 8; q++) maps.set(q, flat.subarray(q * 576, q * 576 + 576)); }
const [, own] = (had ? [load(0), load(1)] : work()) as [Raw, Raw];
if (process.env.SHARE === 'raw') { say('without the sun'); process.exit(0); }
// ---- the lists: which lamps light a face in a place of 7 m or the metre beside it, those first that do most there. What gives less than a fiftieth of the light in every cell there is left out ----
const F = N * 2, count = two.length / 8, lampAt = (q: number): number[] => [...two.subarray(q * 8, q * 8 + 7)], P = LAMPS.places, lists = new Map<number, Map<number, number>>(), G = (r: number, g: number, b: number): number => r * .3 + g * .55 + b * .15;
// (where something of a district is: its faces, and the things that are set out; and a metre round it)
const there = new Int32Array(F * F * F), used = new Uint8Array(P * P * P), spots: number[] = [], room1 = (v: number): number => Math.floor(v / LAMPS.side), touch = (x: number, y: number, z: number, nx: number, ny: number, nz: number): void => {
  const X = x + N + nx * .5, Y = y + ny * .5, Z = z + N + nz * .5, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z); if (i < 1 || j < 1 || k < 1 || i > F - 2 || j > F - 2 || k > F - 2) return; used[(room1(Y) * P + room1(Z)) * P + room1(X)] = 1;
  // (each cell keeps a few real places on its faces: a lamp may see one and not the cell's middle)
  const o = (j * F + k) * F + i, had = there[o]!; if (had && spots[had - 1] === 6) return; let at = had; if (!at) { at = spots.length + 1; spots.push(0); for (let q = 0; q < 18; q++) spots.push(0); there[o] = at; } const n = spots[at - 1]!; spots[at - 1] = n + 1; spots[at + n * 3] = x + nx * .06; spots[at + n * 3 + 1] = y + ny * .06; spots[at + n * 3 + 2] = z + nz * .06; };
for (const p of all.pieces) { const at = p.geometry.getAttribute('position').array, ix = p.geometry.index!.array, a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), v = new Vector3(); for (let t = 0; t < ix.length; t += 3) {
  a.fromArray(at, ix[t]! * 3); b.fromArray(at, ix[t + 1]! * 3).sub(a); c.fromArray(at, ix[t + 2]! * 3).sub(a); n.crossVectors(b, c); if (n.lengthSq() < 1e-14) continue; n.normalize(); const m = Math.max(1, Math.ceil(Math.max(b.length(), c.length(), v.subVectors(b, c).length()) / .7)); for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) { v.copy(a).addScaledVector(b, i / m).addScaledVector(c, j / m); touch(v.x, v.y, v.z, n.x, n.y, n.z); touch(v.x, v.y, v.z, -n.x, -n.y, -n.z); } } }
for (const k of set) for (const [, ...m] of k.at) { const q = m as number[], r = Math.min(3, k.reach); for (let y = -r; y <= r; y += .9) for (let z = -r; z <= r; z += .9) for (let x = -r; x <= r; x += .9) touch(q[12]! + x, q[13]! + y, q[14]! + z, 0, 0, 0); }
/** each such cell that this lamp lights, and by how much */
const lights = (q: number, say: (o: number, i: number, j: number, k: number, e: number) => void): void => {
  const [x, y, z, reach, r, g, b] = lampAt(q) as [number, number, number, number, number, number, number], map = maps.get(q), all = G(r, g, b), span = (at: number, off: number): [number, number] => [Math.max(1, Math.ceil(at - reach + off - .5)), Math.min(F - 2, Math.floor(at + reach + off - .5))]; if (!map) return;
  const [i0, i1] = span(x, N), [j0, j1] = span(y, 0), [k0, k1] = span(z, N);
  for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) { const o = (j * F + k) * F + i; const at = there[o]!; if (!at) continue; let most = 0; for (let m = spots[at - 1]!; m-- > 0;) { const dx = spots[at + m * 3]! - x, dy = spots[at + m * 3 + 1]! - y, dz = spots[at + m * 3 + 2]! - z, dd = dx * dx + dy * dy + dz * dz; if (dd >= reach * reach) continue; const w = dd / (reach * reach), e = all * (1 - w * w) ** 2 / Math.max(dd, 1.3) * room.reaches(map, dx, dy, dz); if (e > most) most = e; } if (most > 0) say(o, i, j, k, most); }
};
// How much of the districts' own sun is seen in each cell: the room asks its cells for it, and not the plain city's, in which the houses stand that a district takes away.
// The room only has the districts within 90 m of the eye. Beyond, the plain city's own pieces stand in their places, and a low sun shines past those far into the streets. So every 32 m it is worked
// out as from an eye there, by the room's own two grids, and between those places it goes over from one to the next.
const suns = ((): Float32Array => {
  if (keep && existsSync(`${keep}/light-1-sun.bin`)) return new Float32Array(file('light-1-sun'));
  const STEP = 32, NEAR = 90, C = { cell: 5.4, nx: 96, ny: 96, nz: 96 }, F = { cell: 1.5, nx: 84, ny: 56, nz: 84 }, dir = DISTRICT.towards.map((v) => -v), out = new Float32Array(n), much = new Float32Array(n);
  const away = (p: readonly number[], b: any): number => Math.hypot(...(['x', 'y', 'z'] as const).map((k, i) => Math.max(b.min[k] - p[i]!, 0, p[i]! - b.max[k])));
  const shine = (b: any, at: number[], outer?: any): void => { b.low = at; b.fill(); for (const _ of b.carry(dir, false, (i: number, j: number, k: number, e: Float32Array) => { e[3] = outer ? outer.sun[b.around(i, j, k)] : 1; }, (v: number, _r: number, _g: number, _b: number, sun: number) => { b.sun[v] = sun; })) void _; };
  // (an eye is only where a district has something: its cells are the only ones that are kept)
  const asked = new Set<string>(); for (let j = 0; j < N * 2; j++) for (let k = 0; k < N * 2; k++) for (let i = 0; i < N * 2; i++) if (there[(j * N * 2 + k) * N * 2 + i]) { const at = [i + .5 - N, j + .5, k + .5 - N].map((v) => Math.floor(v / STEP)); for (let q = 0; q < 8; q++) asked.add(at.map((v, c) => v + ((q >> c) & 1)).join(' ')); }
  // (those with the same districts one after the other. SHARE=0/4 to 3/4: four runs do a quarter each, and the run after them puts the parts together)
  const [share, shares] = (process.env.SHARE ?? '0/1').split('/').map(Number) as [number, number], lists = new Map<string, { on: any[]; eyes: number[][] }>(); let is: any, done = 0;
  for (const place of [...asked].sort()) { const eye = place.split(' ').map((v) => Number(v) * STEP), on = cards.filter((c) => away(eye, c.box) < NEAR), name = on.map((c) => c.id).sort().join(' '), l = lists.get(name); if (l) l.eyes.push(eye); else lists.set(name, { on, eyes: [eye] }); }
  const parts = Array.from({ length: 4 }, (_, k) => `${keep}/sun-part-${k}.bin`), ready = keep && shares === 1 && parts.every((f) => existsSync(f)); say(asked.size, 'places for the sun,', lists.size, 'lists of districts'); const turns = [...lists.values()].filter((_, i) => i % shares === share).flatMap(({ on, eyes }) => eyes.map((eye, i) => ({ on, eye, first: !i })));
  if (ready) for (const f of parts) { const b = readFileSync(f), v = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); for (let o = 0; o < n; o++) { out[o]! += v[o]!; much[o]! += v[n + o]!; } }
  else for (const { on, eye, first } of turns) {
    if (first) { const ids = new Set(on.map((c) => c.id)), boxes = new room.Upright(room.upright([...without(on), ...all.stops.filter((s) => ids.has(s.district))])), co = new room.Baker(C, boxes, new Map()); shine(co, [-48, 0, -48]); is = { co, boxes }; }
    const fine = new room.Baker(F, is.boxes, new Map(), is.co), low = eye.map((v, i) => Math.round(v / 1.5) - [84, 56, 84][i]! / 2); shine(fine, low, is.co);
    const value = (x: number, y: number, z: number): number => { const f = [x, y, z].map((v, i) => v / 1.5 - .5 - low[i]!), a = f.map(Math.floor), t = f.map((v, i) => v - a[i]!); let sum = 0; for (let q = 0; q < 8; q++) { const g = [0, 1, 2].map((c) => (q >> c) & 1), [i, j, k] = g.map((v, c) => Math.min([83, 55, 83][c]!, Math.max(0, a[c]! + v))) as [number, number, number]; sum += fine.sun[(k * F.ny + j) * F.nx + i] * g.reduce((w, v, c) => w * (v ? t[c]! : 1 - t[c]!), 1); } return sum; };
    const from = eye.map((v, c) => Math.max(0, Math.ceil((v - STEP + (c === 1 ? 0 : N)) / 2 - .5))), to = eye.map((v, c) => Math.min(N - 1, Math.floor((v + STEP + (c === 1 ? 0 : N)) / 2 - .5)));
    for (let j = from[1]!; j <= to[1]!; j++) for (let k = from[2]!; k <= to[2]!; k++) for (let i = from[0]!; i <= to[0]!; i++) { const at = [(i + .5) * 2 - N, (j + .5) * 2, (k + .5) * 2 - N] as [number, number, number], w = at.reduce((m, v, c) => m * Math.max(0, 1 - Math.abs(v - eye[c]!) / STEP), 1); if (w <= 0) continue; const o = cell(i, j, k); out[o]! += value(...at) * w; much[o]! += w; }
    if (++done % 50 === 0) say('the sun', done, 'of', turns.length);
  }
  if (shares > 1) { const both = new Float32Array(n * 2); both.set(out); both.set(much, n); writeFileSync(parts[share]!, new Uint8Array(both.buffer)); say('its part is done'); process.exit(0); }
  for (let o = 0; o < n; o++) if (much[o]! > 0) out[o]! /= much[o]!; say('the sun'); if (keep) writeFileSync(`${keep}/light-1-sun.bin`, new Uint8Array(out.buffer)); return out;
})();
const sums = new Float32Array(F * F * F); for (let q = 0; q < count; q++) lights(q, (o, _i, _j, _k, e) => { sums[o]! += e; });
for (let q = 0; q < count; q++) lights(q, (o, i, j, k, e) => { const part = e / (sums[o]! + .3); if (part < LAMPS.least) return; const at = (v: number, by: number): number => Math.floor(Math.min(F - 1, Math.max(0, v + by)) / LAMPS.side), [a0, a1, b0, b1, c0, c1] = [at(i, -1), at(i, 1), at(j, -1), at(j, 1), at(k, -1), at(k, 1)];
  for (let b = b0; b <= b1; b++) for (let c = c0; c <= c1; c++) for (let a = a0; a <= a1; a++) { const n = (b * P + c) * P + a; if (!used[n]) continue; let l = lists.get(n); if (!l) lists.set(n, (l = new Map())); l.set(q, (l.get(q) ?? 0) + part); } });
const sorted = [...lists].sort((p, q) => p[0] - q[0]).map(([n, l]) => [n, [...l].sort((p, q) => q[1] - p[1]).map((p) => p[0])] as const), long = sorted.filter((l) => l[1].length > LAMPS.most);
say(sorted.length, 'places have lamps,', sorted.reduce((s, l) => s + l[1].length, 0), 'names in all;', long.length, 'places have more than', LAMPS.most, 'and lose', long.reduce((s, l) => s + l[1].length - LAMPS.most, 0));
// ---- which blocks are kept: those within 2 m of a surface of the districts. (The plain city's light comes out of the room's own file: src/air.ts) ----
const D = BRICK.n, S = BRICK.side, span = (S - 1) * BRICK.cell, wanted = new Uint8Array(D * D * D), mark = (x: number, y: number, z: number, wanted: Uint8Array): void => { for (const [a, b, c] of [[0, 0, 0], [-2, 0, 0], [2, 0, 0], [0, -2, 0], [0, 2, 0], [0, 0, -2], [0, 0, 2]] as const) { const i = Math.floor((x + N + a - 1) / span), j = Math.floor((y + b - 1) / span), k = Math.floor((z + N + c - 1) / span); if (i >= 0 && j >= 0 && k >= 0 && i < D && j < D && k < D) wanted[(j * D + k) * D + i] = 1; } };
for (let j = 0; j < F; j++) for (let k = 0; k < F; k++) for (let i = 0; i < F; i++) if (there[(j * F + k) * F + i]) mark(i + .5 - N, j + .5, k + .5 - N, wanted);
// (the first stands for all that aren't kept: no light, half the sky)
const keep1 = (w: Uint8Array): number[] => { const l = [...w.keys()].filter((q) => w[q]); if (l.length > 65000) throw new Error('too many blocks for two bytes'); return [-1, ...l]; }, owns = keep1(wanted); say(owns.length - 1, 'blocks in the districts');
// ---- the pictures ----
const wide = BRICK.wide, W = wide * S * S / 2, picture = (w: number, h: number, v = 255): Uint8ClampedArray => new Uint8ClampedArray(w * h * 4).fill(v), code = (v: number, most: number): number => 255 * Math.sqrt(Math.min(1, v / most));
const write = (name: string, data: Uint8ClampedArray, w: number, h: number): void => { const c = createCanvas(w, h), g = c.getContext('2d'), d = g.createImageData(w, h); d.data.set(data); g.putImageData(d, 0, 0); const f = c.toBuffer('image/png'); store(`${name}.png`, f); say(name, w, h, f.length); };
/** (four numbers a texel are kept as bytes, one kind after the other: a canvas forgets the colour where its alpha is nought, and a picture file with loss has half as many colours as texels) */
const bytes = (name: string, data: Uint8ClampedArray, w: number, h: number): void => { const n = w * h, flat = new Uint8Array(n * 4); for (let o = 0; o < n; o++) for (let c = 0; c < 4; c++) flat[c * n + o] = data[o * 4 + c]!; const f = brotliCompressSync(flat, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_LGWIN]: 24 } }); store(`${name}.br`, f); say(name, w, h, f.length); };
const cells = (name: string, kept: readonly number[], at: (v: number, c: number) => number, planes = 1): void => { const H = Math.ceil(kept.length / wide) * S * 2, out = picture(W, H); kept.forEach((q, n) => { if (q < 0) { for (let y = 0; y < S * 2; y++) for (let x = 0; x < W / wide; x++) out.set(planes > 1 ? [128, 128, 128, 255] : [0, 0, 0, 128], (y * W + x) * 4); return; } const i0 = q % D * (S - 1), k0 = Math.floor(q / D) % D * (S - 1), j0 = Math.floor(q / D / D) * (S - 1), X = (n % wide) * S * S / 2, Y = Math.floor(n / wide) * S * 2; for (let j = 0; j < S; j++) for (let k = 0; k < S; k++) for (let i = 0; i < S; i++) { const o = ((Y + Math.floor(j / 4) * S + k) * W + X + (j % 4) * S + i) * 4, v = cell(Math.min(N - 1, i0 + i), Math.min(N - 1, j0 + j), Math.min(N - 1, k0 + k)); for (let c = 0; c < 4; c++) out[o + c] = at(v, c); } }); if (planes === 1) bytes(name, out, W, H); else { const all = picture(W, H * planes); for (let c = 0; c < planes; c++) for (let o = 0; o < W * H; o++) all.fill(out[o * 4 + c]!, (c * W * H + o) * 4, (c * W * H + o) * 4 + 3); bytes(name, all, W, H * planes); } };
// the districts': what the walls throw back, with the open sky; their lamps for afar, with the sun; and the way it all comes from
cells('light-back', owns, (v, c) => (c === 3 ? 255 * own.sky[v]! : code(own.bounce[v * 3 + c]!, OWN.back)));
cells('light-far', owns, (v, c) => (c === 3 ? 255 * suns[v]! : inBytes(own.lamps[v * 3]!, own.lamps[v * 3 + 1]!, own.lamps[v * 3 + 2]!)[c]!));
// (its three numbers one under the other, each a grey picture: they have nothing to do with each other, and packed as one colour they came back off by 13 of 255 in a tenth of the places)
cells('light-way', owns, (v, c) => (c === 3 ? 255 : own.way[v * 3 + c]!), 3);
for (const [name, kept] of [['light-ours', owns]] as const) { const no = new Map(kept.map((q, n) => [q, n])), w = BRICK.across * D * 2, h = Math.ceil(D / BRICK.across) * D, index = picture(w, h); for (let q = 0; q < wanted.length; q++) { const n = no.get(q) ?? 0, i = q % D, k = Math.floor(q / D) % D, j = Math.floor(q / D / D), o = ((Math.floor(j / BRICK.across) * D + k) * w + ((j % BRICK.across) * D + i) * 2) * 4; for (let c = 0; c < 3; c++) { index[o + c] = n & 255; index[o + 4 + c] = n >> 8; } } write(name, index, w, h); }
// ---- the lamps. A square of 4 x 4 texels of one colour comes out of the file's packing as it went in, within a step or two of 255: whole numbers in it stand 9 steps apart or more, for it may be off by 5 ----
const square = (to: Uint8ClampedArray, w: number, x: number, y: number, v: readonly number[]): void => { for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) for (let c = 0; c < 4; c++) to[((y * 4 + b) * w + x * 4 + a) * 4 + c] = v[c]!; };
// a list lies in a row: two squares one under the other for each name, first the cell of 2.5 m it hangs in, counted from its place, and how far it reaches, then its number. It ends with an empty one
const ROW = LAMPS.row, starts = new Map<number, number>(), names: { x: number; list: readonly number[]; place: number }[] = []; let next = 0;
for (const [place, l] of sorted) { const list = l.slice(0, LAMPS.most), n = list.length + 1; if (next % ROW + n > ROW) next = Math.ceil(next / ROW) * ROW; next = Math.ceil(next / 4) * 4; names.push({ x: next, list, place }); starts.set(place, next / 4 + 1); next += n; }
const rows = Math.ceil(next / ROW), LW = ROW * 4, LH = rows * 8, listed = new Uint8ClampedArray(LW * LH * 4); if (next / 4 > 65000) throw new Error('too many names for two bytes');
for (const { x, list, place } of names) { const low = [place % P, Math.floor(place / P / P), Math.floor(place / P) % P].map((v, a) => v * LAMPS.side - (a === 1 ? 0 : N)); list.forEach((q, i) => { const l = lampAt(q), X = (x + i) % ROW, Y = Math.floor((x + i) / ROW) * 2; const cellOf = [0, 1, 2].map((a) => Math.floor((l[a]! + (a === 1 ? 0 : N)) / LAMPS.cell) - Math.floor((Math.floor(low[a]! + (a === 1 ? 0 : N)) - LAMPS.before) / LAMPS.cell)); if (cellOf.some((v) => v < 0 || v > LAMPS.steps - 2)) throw new Error(`lamp ${q} hangs too far from a place it lights`); square(listed, LW, X, Y, [...cellOf.map((v) => (v + 1) / LAMPS.steps * 255), Math.ceil(l[3]! / LAMPS.reach * 255)]); square(listed, LW, X, Y + 1, [...[q % 22, Math.floor(q / 22) % 22, Math.floor(q / 484)].map((v) => (v + .5) / 22 * 255), 255]); }); }
// a lamp: where in its cell, and its reach; and its light
if (count > 22 ** 3) throw new Error('too many lamps for three digits'); const TW = LAMPS.wide * 4, TH = Math.ceil(count / LAMPS.wide) * 8, table = new Uint8ClampedArray(TW * TH * 4); for (let q = 0; q < count; q++) { const l = lampAt(q), X = q % LAMPS.wide, Y = Math.floor(q / LAMPS.wide) * 2; square(table, TW, X, Y, [...[0, 1, 2].map((a) => { const v = (l[a]! + (a === 1 ? 0 : N)) / LAMPS.cell; return (v - Math.floor(v)) * 255; }), l[3]! / LAMPS.reach * 255]); square(table, TW, X, Y + 1, [...[4, 5, 6].map((c) => 255 * Math.sqrt(l[c]! / LAMPS.bright)), 255]); }
bytes('light-names', listed, LW, LH); bytes('light-lamps', table, TW, TH);
{ const w = LAMPS.across * P * 2, h = Math.ceil(P / LAMPS.across) * P, index = picture(w, h, 0); for (let o = 3; o < index.length; o += 4) index[o] = 255; for (const [place, n] of starts) { const i = place % P, k = Math.floor(place / P) % P, j = Math.floor(place / P / P), o = ((Math.floor(j / LAMPS.across) * P + k) * w + ((j % LAMPS.across) * P + i) * 2) * 4; for (let c = 0; c < 3; c++) { index[o + c] = n & 255; index[o + 4 + c] = n >> 8; } } write('light-lists', index, w, h); }
// how far each lamp sees, by its reach, in 64 steps; and, every 8 m, how far from an eye there the room's 128 nearest lamps end
{ const T = 24, w = LAMPS.maps * T, r = Math.ceil(count / LAMPS.maps), E = LAMPS.eyes, seen = picture(w, r * T), put = (x: number, y: number, v: number): void => { const o = (y * w + x) * 4; seen[o] = seen[o + 1] = seen[o + 2] = v; };
  for (let q = 0; q < count; q++) { const m = maps.get(q), reach = lampAt(q)[3]!; for (let i = 0; i < T * T; i++) put((q % LAMPS.maps) * T + i % T, Math.floor(q / LAMPS.maps) * T + Math.floor(i / T), m ? Math.round(Math.min(1, m[i]! / reach) * 63) / 63 * 255 : 0); }
  write('light-seen', seen, w, r * T);
  const each = N * 2 / E, d = new Float32Array(count), ends = picture(E * 8, E * E / 8); for (let j = 0; j < E; j++) for (let k = 0; k < E; k++) for (let i = 0; i < E; i++) { d.fill(1e9); let m = 0; for (let q = 0; q < count; q++) { const v = Math.hypot(two[q * 8]! - (i + .5) * each + N, two[q * 8 + 1]! - (j + .5) * each, two[q * 8 + 2]! - (k + .5) * each + N); if (v < 56) d[m++] = v; } d.subarray(0, m).sort(); const o = ((Math.floor(j / 8) * E + k) * E * 8 + (j % 8) * E + i) * 4; ends[o] = ends[o + 1] = ends[o + 2] = (Math.min(56, m > 128 ? d[128]! : 56) - 1.5) / 56 * 255; } write('light-ends', ends, E * 8, E * E / 8); }
writeFileSync(`${here}assets/light.json`, `${JSON.stringify({ rows, lamps: count, form: FORM, sums: checks }, null, 1)}\n`);
noted('light', from);
