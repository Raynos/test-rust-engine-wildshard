// Sky Reach for phones: a plainer pack out of the whole one, for a file of its own that phones load, in low and high graphics.
//
//   node zones/sky-reach/tools/lean.ts IN.wspack OUT.wspack [METRES[,UNDER40] [SMALLEST [COARSER [WITHOUT [LEDGES [APART]]]]]]
//
// What the zone gathers as small or near (src/leave.ts) ends at METRES, and pieces under 40 cm at UNDER40. Without them both stay at the zone's own 350 m.
// An iPhone loads a thing to a sixth of its distance, counted from the thing's box, in low and high graphics alike (8,192 pages / 25 = 328 rows):
// 350 m are 58 there, 70 m would be 12. What
// rides on the big ship and the whale can't be told to end, so of that the pieces under half a metre are left out.
//
// COARSER: a phone shows a metre with less than half as many pixels as a computer, so what is drawn may differ by so many metres from the whole pack's shape.
// Islands take five times that on their cliffs, and their lawns, where one stands, no more than that.
//
// Letters on signs are strokes of a few centimetres: COARSER would take them away altogether, the rest end them first, and the board is blank. They
// become blocks of their own, which keep their shape and end where the whole pack ends them.
//
// WITHOUT: names of things, with commas between, that a phone's file does without altogether, such as "leaves up close": the shoots that a crown has only near by.
// Only what ends anyway can be left out, so from afar nothing changes, and nothing solid.
//
// What never changes: whatever stays for good stays (islands, houses, trees, bridges, gates, the wall and the bank round the zone), all that is
// solid, the ground, the paths of what moves, winds, lamps and shaders. Phones and computers walk in one world.
//
// Only the ribbons of wind get more: a row of points along their middle. Low graphics paint with the light at the points even close by, and with points on
// the rims alone a ribbon is either dark or a bar with hard edges. Now its light falls off from the middle to the rims, as the shader has it.
// The ledges under an island's rim are one shape as wide as the island. The room drops them at 205 m; here they end at 85 to 140, where that is a tenth of the picture. So
// a coarse shape of them (LEDGE) takes over there and stays. The cook can't join loose slabs, so whatever has to stay of them is held everywhere.
// It holds nobody: the fine ledges do that, which stand in the same place.
// A thing drawn in two ways (src/pairs.ts) changes over sooner, both halves at once.
//
// Flags are sewn from strips, each too narrow to count for much, so at 70 m a bare mast stood there. Strips that touch, at the top of a mast, are one flag (FLAG).
//
// Then tools/cells.ts, `cook`, `cook renew` and `tables`: docs/low.md says where the file goes.
import { closeSync, openSync, readSync, statSync, writeSync } from 'node:fs';
import { MeshoptSimplifier as Simplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

interface Ref { at: number; n: number }
interface Shape { name: string; pos: Ref; idx: Ref; nrm?: Ref; uv?: Ref; col?: Ref; extra?: { name: string; size: number; data: Ref }[]; leaves?: unknown; foliage?: unknown; panels?: unknown }
interface Pack {
  zone: { slug: string }; meshes: Shape[]; colliders: { mesh?: number; instances?: number }[];
  shaders: { name: string; wgsl: string }[]; materials: { surface?: { shader: number } }[];
  instances: { mesh: number; material: number; xf: Ref; kind: string; far?: string; gone?: number; thin?: number; starts?: number; mover?: number; rounder?: number; shade?: boolean; solid?: boolean }[];
}

const [from, to, metres, smallest, coarser, without, ledges, apart] = process.argv.slice(2);
if (!from || !to) throw new Error('Usage: lean.ts IN.wspack OUT.wspack [METRES[,UNDER40] [SMALLEST [COARSER [WITHOUT [LEDGES [APART]]]]]]');
/** m: small things end here, unless their block is so wide that somebody at its end would see it shrink nearer than half of this */
const [GONE, UNDER40] = (metres ?? '350').split(',').map(Number) as [number, number | undefined];
/** Pieces under so many metres may end sooner still, if UNDER40 says so. Blocks get this only for so many triangles or more */
const TINY = { under: .4, gone: UNDER40 ?? GONE, least: 100 } as const;
/** m: the same for the ledges of an island, which leave a coarse shape behind, and for the pairs, which leave their plain half */
const EARLY = 70;
/** triangles: what a slab of an island's ledges has in the coarse shape that takes over from afar, and what one that is longer than so many metres has */
const LEDGE = { few: 8, more: 12, from: 5 } as const;
/** A flag: strips of cloth of so many metres or more, which touch to so many metres, all in all so large, beside the top of an upright so tall. It ends at so many metres on a screen
 * of 1,964 rows; an iPhone counts 328 rows (8,192 pages / 25) in low and high graphics alike, so it loads that to a sixth, and nearer still where its pages run out. */
const FLAG = { strip: .6, touch: .04, least: 1.5, most: 9, mast: 1.5, gone: 600 } as const;
/** A pair changes over so far from its outermost piece, as a share of EARLY */
const PAIR = .3;
/** m: so far from its own first thinning a stand-in begins, as a share: the page finds a pair from .999 to 1.112 times the start (crates/stream/src/fulls.rs), the cook takes .9 to 1 */
const EVEN = .95;
/** m: of what rides on something that moves, smaller loose pieces are left out */
const LEAST = Number(smallest ?? .5);
/** m: how far a shape may move, see above. 0 leaves all as it is */
const COARSER = Number(coarser ?? 0);
/** A group of trees (src/crowns.ts) has one closed shell from afar, which spans the air between them as well. A computer shows it from 1 km on, a phone from 170 m, and there it was a balloon.
 * So here trees more than APART metres from the others of their group get a shape of their own, unless they have fewer than so many SHOOTS. LINK as in src/crowns.ts */
const CROWNS = { name: 'Wind in the canopy', link: 2, apart: Number(apart ?? 7), shoots: 8, corners: 12 } as const;
/** m: where an island's plain ledges begin to go, and as a share of it, where they are gone. The room lets them shrink into the rock from 205 m on, and an iPhone draws a thing to a
 * sixth of its distance: 1230. What ends can't also wait for the fine ledges to go, so then they are there near by too, a little smaller, inside the fine ones. 0: they stay for good */
const PLAIN = { thin: Number(ledges ?? 0), gone: 1.25, small: .94 } as const;
/** Names of things that are left out, see above */
const WITHOUT = new Set((without ?? '').split(',').filter(Boolean));

const file = openSync(from, 'r'), read = (at: number, n: number): Buffer => {
  const all = Buffer.alloc(n);
  for (let got = 0; got < n;) { const more = readSync(file, all, got, n - got, at + got); if (!more) throw new Error(`${from} ends too early`); got += more; }
  return all;
};
const head = read(0, 16), length = head.readUInt32LE(8), pack: Pack = JSON.parse(read(16, length).toString('utf8')), data = Math.ceil((16 + length) / 16) * 16, size = statSync(from).size - data;
if (head.toString('latin1', 0, 8) !== 'WSPACK1\n') throw new Error(`${from} is no pack`);
if (pack.zone.slug !== 'sky-reach') throw new Error(`${from} is the pack of ${pack.zone.slug}`);
/** What was made here, by where it will stand in the new pack */
const made = new Map<number, Buffer>(), bytes = (at: number, n: number): Buffer => made.get(at)?.subarray(0, n) ?? read(data + at, n);
const floats = (r: Ref, each: number): Float32Array => { const b = bytes(r.at, r.n * each * 4); return new Float32Array(b.buffer, b.byteOffset, r.n * each); };
const numbers = (r: Ref): Uint32Array => { const b = bytes(r.at, r.n * 4); return new Uint32Array(b.buffer, b.byteOffset, r.n); };
let end = Math.ceil(size / 16) * 16;
const put = (list: Float32Array | Uint32Array, each: number): Ref => { const b = Buffer.alloc(Math.ceil(list.byteLength / 16) * 16); Buffer.from(list.buffer, list.byteOffset, list.byteLength).copy(b); const at = end; made.set(at, b); end += b.length; return { at, n: list.length / each }; };
/** the most that a placement makes things larger, of all its copies: three rows of four numbers each */
const grown = (xf: Ref): number => { const m = floats(xf, 12); let most = 0; for (let i = 0; i < m.length; i += 12) for (let k = 0; k < 3; k++) most = Math.max(most, Math.hypot(m[i + k]!, m[i + k + 4]!, m[i + k + 8]!)); return most; };

/** Which loose piece each triangle belongs to: a number of one of its points. */
const loose = (m: Shape): Uint32Array => {
  const p = floats(m.pos, 3), ix = numbers(m.idx), up = Uint32Array.from({ length: m.pos.n }, (_, v) => v), seen = new Map<string, number>();
  const top = (v: number): number => { while (up[v] !== v) { up[v] = up[up[v]!]!; v = up[v]!; } return v; };
  for (let v = 0; v < m.pos.n; v++) { const id = `${Math.round(p[v * 3]! * 1000)} ${Math.round(p[v * 3 + 1]! * 1000)} ${Math.round(p[v * 3 + 2]! * 1000)}`, was = seen.get(id); if (was === undefined) seen.set(id, v); else up[top(v)] = top(was); }
  for (let t = 0; t < ix.length; t += 3) { const r = top(ix[t]!); up[top(ix[t + 1]!)] = r; up[top(ix[t + 2]!)] = r; }
  return Uint32Array.from({ length: ix.length / 3 }, (_, t) => top(ix[t * 3]!));
};
/** The size of the loose piece that each triangle belongs to, in metres of the shape: its longest side. */
const sizes = (m: Shape): Float32Array => {
  const p = floats(m.pos, 3), ix = numbers(m.idx), of = loose(m), box = new Map<number, number[]>();
  for (let n = 0; n < ix.length; n++) { const v = ix[n]!, r = of[Math.floor(n / 3)]!; let q = box.get(r); if (!q) box.set(r, (q = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity])); for (let c = 0; c < 3; c++) { q[c] = Math.min(q[c]!, p[v * 3 + c]!); q[c + 3] = Math.max(q[c + 3]!, p[v * 3 + c]!); } }
  return Float32Array.from(of, (r) => { const q = box.get(r)!; return Math.max(q[3]! - q[0]!, q[4]! - q[1]!, q[5]! - q[2]!); });
};
/** A flat bar, or the front of a thin box, that may be a stroke of a letter. Where it stands is in metres of the world, or of what it rides on. */
interface Bar { mid: number[]; long: number; wide: number; along: number[]; out: number[]; tris: number[] }
const less = (a: number[], b: number[]): number[] => a.map((v, c) => v - b[c]!), dot = (a: number[], b: number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const bars = (m: Shape, xf: Float32Array): Bar[] => {
  const p = floats(m.pos, 3), ix = numbers(m.idx), its = new Map<number, number[]>(), all: Bar[] = []; loose(m).forEach((r, t) => { const l = its.get(r); if (l) l.push(t); else its.set(r, [t]); });
  const point = (v: number): number[] => [0, 4, 8].map((r) => xf[r]! * p[v * 3]! + xf[r + 1]! * p[v * 3 + 1]! + xf[r + 2]! * p[v * 3 + 2]! + xf[r + 3]!);
  for (const tris of its.values()) {
    if (tris.length !== 2 && tris.length !== 12) continue;
    let front: Bar | undefined; const sides = new Set<number>();
    for (const t of tris) {
      const c = [0, 1, 2].map((k) => point(ix[t * 3 + k]!)), e = [0, 1, 2].map((k) => less(c[(k + 1) % 3]!, c[k]!)), l = e.map((v) => Math.hypot(...v)), big = l.indexOf(Math.max(...l)), a = (big + 1) % 3, b = (big + 2) % 3;
      if (Math.abs(dot(e[a]!, e[b]!)) > .02 * l[a]! * l[b]!) { front = undefined; break; }
      const [long, wide] = l[a]! > l[b]! ? [a, b] : [b, a], along = e[long]!.map((v) => v / l[long]!), over = e[wide]!.map((v) => v / l[wide]!); sides.add(l[wide]!);
      if (!front || l[long]! * l[wide]! > front.long * front.wide * 1.001) front = { mid: c[big]!.map((v, k) => (v + c[(big + 1) % 3]![k]!) / 2), long: l[long]!, wide: l[wide]!, along, out: [along[1]! * over[2]! - along[2]! * over[1]!, along[2]! * over[0]! - along[0]! * over[2]!, along[0]! * over[1]! - along[1]! * over[0]!], tris };
    }
    // The room's letters (its lettering.ts): the longest stroke is N's, and a raised one is .575 of its width deep.
    if (front && front.wide > .004 && front.wide < .4 && front.long < 16 * front.wide && (tris.length === 2 || [...sides].some((s) => Math.abs(s - front!.wide * .575) < .03 * front!.wide))) all.push(front);
  }
  return all;
};
/** Whether one is the other's neighbour in a word: of one width, in one plane, close by. */
const beside = (a: Bar, b: Bar): boolean => { const d = less(b.mid, a.mid); return Math.abs(b.wide / a.wide - 1) < .03 && Math.hypot(...d) < 9 * a.wide && Math.abs(dot(a.out, b.out)) > .999 && Math.abs(dot(d, a.out)) < .15 * a.wide; };
/** The words among them. A row of planks has one direction, a ring one length; letters have several of both. */
const words = (all: Bar[]): Bar[][] => {
  const free = new Set(all), found: Bar[][] = [];
  for (const first of all) {
    if (!free.delete(first)) continue;
    const word = [first]; for (const a of word) for (const b of free) if (beside(a, b)) { free.delete(b); word.push(b); }
    const turns = new Set(word.map((b) => Math.round(Math.abs(dot(b.along, first.along)) * 5))), lengths = new Set(word.map((b) => Math.round(b.long / b.wide * 2)));
    if (word.length >= 6 && turns.size >= 2 && lengths.size >= 3) found.push(word);
  }
  return found;
};
/** The same shape with only some of its triangles, and only the points that they use: the cook takes a shape's size from all points. */
const only = (m: Shape, triangle: (t: number) => boolean): Shape => {
  const ix = numbers(m.idx), left: number[] = []; for (let t = 0; t < ix.length; t += 3) if (triangle(t / 3)) left.push(ix[t]!, ix[t + 1]!, ix[t + 2]!);
  const used = [...new Set(left)].sort((x, y) => x - y), number = new Map(used.map((v, n) => [v, n]));
  const some = (r: Ref, each: number): Ref => { const all = floats(r, each), out = new Float32Array(used.length * each); used.forEach((v, n) => out.set(all.subarray(v * each, (v + 1) * each), n * each)); return put(out, each); };
  return { ...m, pos: some(m.pos, 3), idx: put(Uint32Array.from(left, (v) => number.get(v)!), 1), ...(m.nrm && { nrm: some(m.nrm, 3) }), ...(m.uv && { uv: some(m.uv, 2) }), ...(m.col && { col: some(m.col, 4) }), ...(m.extra && { extra: m.extra.map((e) => ({ ...e, data: some(e.data, e.size) })) }) };
};
const solid = new Set(pack.colliders.flatMap((c) => c.mesh ?? [])), wearers = new Map<number, number>(); for (const i of pack.instances) wearers.set(i.mesh, (wearers.get(i.mesh) ?? 0) + 1);
const plain = (k: number): boolean => { const m = pack.meshes[k]!; return !solid.has(k) && !m.leaves && !m.foliage && !m.panels; };

// 0. Groups of trees come apart where there is much air between them.
const woods = { of: 0, into: 0 };
for (const i of [...pack.instances]) {
  const m = pack.meshes[i.mesh]!; if (!CROWNS.apart || m.name.split('/').at(-1) !== CROWNS.name || i.mover !== undefined || !m.leaves) continue;
  if (wearers.get(i.mesh) !== 1 || i.xf.n !== 1 || solid.has(i.mesh) || m.idx.n % CROWNS.corners) throw new Error(`${m.name} isn't one group of whole shoots`);
  interface Tree { shoots: number[]; lo: number[]; hi: number[] }
  const p = floats(m.pos, 3), ix = numbers(m.idx), n = ix.length / CROWNS.corners, up = Array.from({ length: n }, (_, k) => k), top = (k: number): number => { while (up[k] !== k) k = up[k] = up[up[k]!]!; return k; };
  const at = up.map((k) => [0, 1, 2].map((c) => { let sum = 0; for (let q = 0; q < CROWNS.corners; q++) sum += p[ix[k * CROWNS.corners + q]! * 3 + c]!; return sum / CROWNS.corners; }));
  const parts = (): Tree[] => { const by = new Map<number, Tree>(); at.forEach((v, k) => { const id = top(k); let t = by.get(id); if (!t) by.set(id, (t = { shoots: [], lo: [...v], hi: [...v] })); t.shoots.push(k); for (let c = 0; c < 3; c++) { t.lo[c] = Math.min(t.lo[c]!, v[c]!); t.hi[c] = Math.max(t.hi[c]!, v[c]!); } }); return [...by.values()]; };
  const away = (a: Tree, b: Tree): number => Math.hypot(...[0, 1, 2].map((c) => Math.max(0, a.lo[c]! - b.hi[c]!, b.lo[c]! - a.hi[c]!)));
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (Math.hypot(...less(at[a]!, at[b]!)) < CROWNS.link) up[top(a)] = top(b);
  for (;;) {
    const list = parts().sort((a, b) => a.shoots.length - b.shoots.length || a.shoots[0]! - b.shoots[0]!); let joined = false;
    for (const small of list) {
      const near = list.filter((t) => t !== small).sort((a, b) => away(small, a) - away(small, b) || a.shoots[0]! - b.shoots[0]!)[0];
      if (near && (small.shoots.length < CROWNS.shoots || away(small, near) < CROWNS.apart)) { up[top(small.shoots[0]!)] = top(near.shoots[0]!); joined = true; break; }
    }
    if (!joined) break;
  }
  const list = parts(); woods.of++; woods.into += list.length; if (list.length === 1) continue;
  list.forEach((t, k) => {
    const its = new Set(t.shoots), shape = only(m, (q) => its.has(Math.floor(q * 3 / CROWNS.corners)));
    if (!k) { pack.meshes[i.mesh] = shape; return; }
    wearers.set(pack.meshes.length, 1); pack.instances.push({ ...i, mesh: pack.meshes.length }); pack.meshes.push(shape);
  });
}
console.log(`${woods.of} groups of trees became ${woods.into}`);

// 00. What a phone does without.
const gone = { shapes: 0, triangles: 0 };
if (WITHOUT.size) {
  const its = (i: Pack['instances'][number]): boolean => WITHOUT.has(pack.meshes[i.mesh]!.name.split('/').at(-1)!), out = pack.instances.filter(its);
  for (const name of WITHOUT) if (!out.some((i) => pack.meshes[i.mesh]!.name.split('/').at(-1) === name)) throw new Error(`nothing is called ${name}`);
  for (const i of out) if (!i.gone || i.mover !== undefined || solid.has(i.mesh)) throw new Error(`${pack.meshes[i.mesh]!.name} stays or is solid, so it can't be left out`);
  const at = new Map<number, number>(); pack.instances = pack.instances.filter((i, k) => !its(i) && at.set(k, at.size));
  for (const c of pack.colliders) if (c.instances !== undefined) { const now = at.get(c.instances); if (now === undefined) throw new Error('something solid would go'); c.instances = now; }
  // The shapes keep their numbers until the end, as those that nothing is left of.
  for (const k of new Set(out.map((i) => i.mesh))) { gone.shapes++; gone.triangles += pack.meshes[k]!.idx.n / 3; }
}

// 0. Letters. A word may go on in the next block: what stands beside a word and is made like its strokes belongs to it.
const signs = new Set<Pack['instances'][number]>(), written = { words: 0, blocks: 0, triangles: 0 };
{
  const all = pack.instances.filter((i) => i.kind === 'static' && wearers.get(i.mesh) === 1 && plain(i.mesh)).map((i) => ({ i, bars: bars(pack.meshes[i.mesh]!, floats(i.xf, 12)) })), strokes = new Set<Bar>(), at = new Map<string, Bar[]>();
  const cell = (i: Pack['instances'][number], q: number[]): string => `${i.mover} ${q.map((v) => Math.floor(v / 4)).join()}`;
  for (const { i, bars } of all) for (const word of words(bars)) { written.words++; for (const b of word) { strokes.add(b); const k = cell(i, b.mid), l = at.get(k); if (l) l.push(b); else at.set(k, [b]); } }
  for (const { i, bars } of all) for (let more = true; more;) {
    more = false; for (const b of bars) if (!strokes.has(b) && [-1, 0, 1].some((x) => [-1, 0, 1].some((y) => [-1, 0, 1].some((z) => at.get(cell(i, [b.mid[0]! + x * 4, b.mid[1]! + y * 4, b.mid[2]! + z * 4]))?.some((a) => beside(a, b)))))) { strokes.add(b); const k = cell(i, b.mid), l = at.get(k); if (l) l.push(b); else at.set(k, [b]); more = true; }
  }
  for (const { i, bars } of all) {
    const is = new Set(bars.filter((b) => strokes.has(b)).flatMap((b) => b.tris)), m = pack.meshes[i.mesh]!; if (!is.size) continue;
    written.blocks++; written.triangles += is.size; if (is.size === m.idx.n / 3) { signs.add(i); continue; }
    const two: Pack['instances'][number] = { ...i, mesh: pack.meshes.length }; pack.meshes.push({ ...only(m, (t) => is.has(t)), name: `${m.name}, letters` }); pack.instances.push(two); signs.add(two); wearers.set(two.mesh, 1);
    pack.meshes[i.mesh] = only(m, (t) => !is.has(t));
  }
}
const lettered = new Set([...signs].map((i) => i.mesh));

// 0b. Flags: whole, in blocks of their own.
const flags = new Set<Pack['instances'][number]>(), flown = { flags: 0, triangles: 0 };
{
  interface Bit { i: Pack['instances'][number]; tris: number[]; lo: number[]; hi: number[] }
  const bits = (i: Pack['instances'][number]): Bit[] => {
    const m = pack.meshes[i.mesh]!, p = floats(m.pos, 3), ix = numbers(m.idx), xs = floats(i.xf, 12), of = loose(m), out: Bit[] = [];
    for (let k = 0; k < i.xf.n; k++) {
      const its = new Map<number, Bit>();
      for (let n = 0; n < ix.length; n++) {
        const r = of[Math.floor(n / 3)]!, v = ix[n]! * 3; let b = its.get(r); if (!b) { its.set(r, (b = { i, tris: [], lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] })); out.push(b); } if (n % 3 === 0) b.tris.push(n / 3);
        for (let c = 0; c < 3; c++) { const o = k * 12 + c * 4, w = xs[o]! * p[v]! + xs[o + 1]! * p[v + 1]! + xs[o + 2]! * p[v + 2]! + xs[o + 3]!; b.lo[c] = Math.min(b.lo[c]!, w); b.hi[c] = Math.max(b.hi[c]!, w); }
      }
    }
    return out;
  };
  const size = (b: { lo: number[]; hi: number[] }): number => Math.hypot(...less(b.hi, b.lo)), meet = (a: Bit, b: Bit, by: number): boolean => [0, 1, 2].every((c) => a.lo[c]! <= b.hi[c]! + by && b.lo[c]! <= a.hi[c]! + by);
  const still = pack.instances.filter((i) => i.mover === undefined && i.kind === 'static' && i.xf.n <= 200 && !signs.has(i) && pack.meshes[i.mesh]!.idx.n < 900_000), name = (i: Pack['instances'][number]): string => pack.meshes[i.mesh]!.name;
  const masts = still.filter((i) => /wood|metal|copies|post/.test(name(i))).flatMap(bits).filter((b) => { const [x, y, z] = less(b.hi, b.lo) as [number, number, number]; return y >= FLAG.mast && Math.max(x, z) < Math.max(.7, .15 * y); });
  const strips = still.filter((i) => /(^|\/)small cloth/.test(name(i)) && i.far === 'none' && i.xf.n === 1 && wearers.get(i.mesh) === 1 && plain(i.mesh)).flatMap(bits).filter((b) => size(b) >= FLAG.strip).sort((a, b) => a.lo[0]! - b.lo[0]!);
  const up = strips.map((_, k) => k), top = (k: number): number => { while (up[k] !== k) { up[k] = up[up[k]!]!; k = up[k]!; } return k; };
  strips.forEach((a, k) => { for (let n = k + 1; n < strips.length && strips[n]!.lo[0]! <= a.hi[0]! + FLAG.touch; n++) if (meet(a, strips[n]!, FLAG.touch)) up[top(n)] = top(k); });
  const whole = new Map<number, Bit[]>(); strips.forEach((b, k) => { const l = whole.get(top(k)); if (l) l.push(b); else whole.set(top(k), [b]); });
  const its = new Map<Pack['instances'][number], Set<number>>();
  for (const list of whole.values()) {
    const all = { lo: [0, 1, 2].map((c) => Math.min(...list.map((b) => b.lo[c]!))), hi: [0, 1, 2].map((c) => Math.max(...list.map((b) => b.hi[c]!))) }, wide = size(all);
    if (wide < FLAG.least || wide > FLAG.most || all.hi[1]! - all.lo[1]! < .5 || !list.some((b) => masts.some((m) => meet(b, m, .12) && m.hi[1]! < b.hi[1]! + 1.2))) continue;
    flown.flags++; for (const b of list) { const t = its.get(b.i) ?? new Set(); its.set(b.i, t); b.tris.forEach((v) => t.add(v)); flown.triangles += b.tris.length; }
  }
  for (const [i, is] of its) {
    const m = pack.meshes[i.mesh]!; if (is.size === m.idx.n / 3) { flags.add(i); continue; }
    const two: Pack['instances'][number] = { ...i, mesh: pack.meshes.length }; pack.meshes.push({ ...only(m, (t) => is.has(t)), name: `${m.name}, flags` }); pack.instances.push(two); flags.add(two); wearers.set(two.mesh, 1);
    pack.meshes[i.mesh] = only(m, (t) => !is.has(t));
  }
}

// 1. Blocks of small things: their smallest pieces become a block of their own, at the very same place, which ends much sooner.
const parted = { blocks: 0, triangles: 0 }, tiny = new Set<Pack['instances'][number]>();
for (const i of [...pack.instances]) {
  if (signs.has(i) || flags.has(i) || i.far !== 'none' || i.mover !== undefined || i.kind !== 'static' || i.xf.n !== 1 || wearers.get(i.mesh) !== 1 || !/(^|\/)small /.test(pack.meshes[i.mesh]!.name) || !plain(i.mesh)) continue;
  const m = pack.meshes[i.mesh]!, scale = grown(i.xf), size = sizes(m), few = size.reduce((n, s) => n + Number(s * scale < TINY.under), 0);
  if (TINY.gone >= GONE) break;
  if (few < TINY.least || size.length - few < TINY.least) { if (few >= TINY.least) tiny.add(i); continue; }
  const two: Pack['instances'][number] = { ...i, mesh: pack.meshes.length }; pack.meshes.push({ ...only(m, (t) => size[t]! * scale < TINY.under), name: `${m.name}, smallest` }); pack.instances.push(two); tiny.add(two);
  pack.meshes[i.mesh] = only(m, (t) => size[t]! * scale >= TINY.under); parted.blocks++; parted.triangles += few;
}

// 2. What ends, ends sooner.
const shelves: Pack['instances'] = [], told = { sooner: 0, asBefore: 0, copies: 0, pairs: 0 }, far = new Map<number, number>();
const longest = (k: number): number => { let reach = far.get(k); if (reach === undefined) { reach = 0; const p = floats(pack.meshes[k]!.pos, 3); for (let n = 0; n < p.length; n += 3) reach = Math.max(reach, Math.hypot(p[n]!, p[n + 1]!, p[n + 2]!)); far.set(k, reach); } return reach; };
// The two halves of a pair stand in the very same place. Both know one distance: the fine one is thinned from there, the plain one begins a little before.
const half = (i: Pack['instances'][number], which: string): boolean => !signs.has(i) && i.mover === undefined && pack.meshes[i.mesh]!.name.split('/').at(-1)!.startsWith(`${which} `), place = (i: Pack['instances'][number]): string => floats(i.xf, 12).join();
const pairs = new Map<string, { fine: Pack['instances']; plain: Pack['instances'] }>(), paired = new Set<Pack['instances'][number]>();
for (const i of pack.instances) for (const which of ['fine', 'plain'] as const) if (half(i, which) && (which === 'fine' ? i.far === 'none' && i.gone : i.starts)) { const k = place(i), p = pairs.get(k) ?? { fine: [], plain: [] }; p[which].push(i); pairs.set(k, p); }
for (const { fine, plain } of pairs.values()) {
  for (const i of [...fine, ...plain]) paired.add(i);
  if (!fine.length || !plain.length) continue;
  if ([...fine, ...plain].some((i) => solid.has(i.mesh) || wearers.get(i.mesh) !== 1)) throw new Error('a pair is solid, or its shape stands elsewhere too');
  const thin = Math.ceil(Math.max(...fine.map((i) => longest(i.mesh) * grown(i.xf))) + EARLY * PAIR), was = Math.min(...fine.map((i) => i.thin ?? i.gone! * .8));
  if (thin >= was) continue;
  for (const i of fine) { i.thin = thin; i.gone = thin / .8; } for (const i of plain) i.starts = thin * EVEN; told.pairs++;
}
for (const i of pack.instances) {
  // The lawns' grass gets its distance from tools/cells.ts, for both packs.
  if (i.kind === 'tree' && i.gone && i.mover === undefined && pack.meshes[i.mesh]!.name.split('/').at(-1) === 'grass') continue;
  // Posts (src/posts.ts) end where the zone is a speck, here too: under .6 m they would be gone from the roof they carry at 17 m otherwise.
  if (flags.has(i)) { i.gone = FLAG.gone; i.thin = FLAG.gone * .8; told.sooner++; continue; }
  if (signs.has(i) || paired.has(i) || pack.meshes[i.mesh]!.name.endsWith('/posts') || i.far !== 'none' || i.mover !== undefined || i.kind === 'plant' || i.kind === 'tree' && i.gone) continue;
  const reach = longest(i.mesh), ledge = pack.meshes[i.mesh]!.name.endsWith('/ledges');
  const from = ledge ? EARLY : tiny.has(i) ? TINY.gone : GONE, whole = reach * grown(i.xf) + from / 2, gone = Math.ceil(Math.max(from, whole / .8));
  if (gone >= (i.gone ?? 500)) { told.asBefore++; continue; }
  i.gone = gone; i.thin = Math.min(Math.floor(gone * .8), Math.max(Math.ceil(whole), i.thin ?? 0)); told.sooner++; told.copies += i.xf.n;
  if (ledge) shelves.push(i);
}
// The coarse shapes that take over from ledges. Points at one place are one here, or nothing could be joined.
const coarse = { of: 0, into: 0 };
await Simplifier.ready;
for (const i of shelves) {
  const m = pack.meshes[i.mesh]!, p = floats(m.pos, 3), first = new Map<string, number>(), same = Uint32Array.from({ length: m.pos.n }, (_, v) => { const k = `${Math.round(p[v * 3]! * 1000)} ${Math.round(p[v * 3 + 1]! * 1000)} ${Math.round(p[v * 3 + 2]! * 1000)}`, was = first.get(k); if (was === undefined) first.set(k, v); return was ?? v; });
  const up = Uint32Array.from({ length: m.pos.n }, (_, k) => k), top = (k: number): number => { while (up[k] !== k) { up[k] = up[up[k]!]!; k = up[k]!; } return k; }, all = numbers(m.idx).map((v) => same[v]!), v = p.slice(); for (let k = 0; k < all.length; k += 3) { const r = top(all[k]!); up[top(all[k + 1]!)] = r; up[top(all[k + 2]!)] = r; }
  // Slab by slab, so that none is lost, and each as large again as it was: made coarser they only shrink, and against the sky the whole ledge would jump.
  const slabs = new Map<number, number[]>(); for (let k = 0; k < all.length; k += 3) { const r = top(all[k]!), three = [all[k]!, all[k + 1]!, all[k + 2]!], l = slabs.get(r); if (l) l.push(...three); else slabs.set(r, three); }
  const less = Uint32Array.from([...slabs.values()].flatMap((l) => {
    const long = Math.max(...[0, 1, 2].map((c) => { let lo = Infinity, hi = -Infinity; for (const k of l) { lo = Math.min(lo, p[k * 3 + c]!); hi = Math.max(hi, p[k * 3 + c]!); } return hi - lo; })), n = (long * grown(i.xf) > LEDGE.from ? LEDGE.more : LEDGE.few) * 3;
    return l.length <= n ? l : [...Simplifier.simplify(new Uint32Array(l), p, 3, n, 1e6, ['ErrorAbsolute'] as never)[0]];
  })); if (less.length < 3) throw new Error(`nothing is left of ${m.name}`);
  const boxes = (l: Uint32Array): Map<number, number[]> => { const its = new Map<number, number[]>(); for (const k of l) { const r = top(k); let q = its.get(r); if (!q) its.set(r, (q = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity])); for (let c = 0; c < 3; c++) { q[c] = Math.min(q[c]!, p[k * 3 + c]!); q[c + 3] = Math.max(q[c + 3]!, p[k * 3 + c]!); } } return its; }, was = boxes(all), is = boxes(less);
  for (const k of new Set(less)) { const a = was.get(top(k))!, b = is.get(top(k))!; for (let c = 0; c < 3; c++) { const wide = b[c + 3]! - b[c]!; if (wide > 1e-4) v[k * 3 + c] = a[c]! + (p[k * 3 + c]! - b[c]!) / wide * (a[c + 3]! - a[c]!); } }
  coarse.of += m.idx.n / 3; coarse.into += less.length / 3; const { gone: _, thin, rounder: __, ...rest } = i;
  if (PLAIN.thin) for (const r of new Set([...less].map(top))) { const b = was.get(r)!; for (const k of new Set(less)) if (top(k) === r) for (let c = 0; c < 3; c++) { const mid = (b[c]! + b[c + 3]!) / 2; v[k * 3 + c] = mid + (v[k * 3 + c]! - mid) * PLAIN.small; } }
  pack.instances.push({ ...rest, mesh: pack.meshes.length, ...(PLAIN.thin ? { far: 'none', thin: PLAIN.thin, gone: Math.ceil(PLAIN.thin * PLAIN.gone) } : { far: 'auto', starts: thin! * EVEN }), shade: false, solid: false }); pack.meshes.push({ ...only({ ...m, pos: put(v, 3), idx: put(less, 1) }, () => true), name: m.name.replace(/ledges$/, 'plain ledges') });
}

// 3. The smallest loose pieces of what rides are left out.
const riders = new Map<number, number>(), cut = { shapes: 0, triangles: 0, of: 0, whole: 0 }, empty = new Set<number>(), stays = new Set(pack.instances.filter((i) => i.mover === undefined || i.far !== 'none').map((i) => i.mesh));
for (const i of pack.instances) if (i.mover !== undefined && i.far === 'none' && i.kind === 'static') riders.set(i.mesh, Math.max(riders.get(i.mesh) ?? 0, grown(i.xf)));
for (const [k, scale] of riders) {
  if (stays.has(k) || lettered.has(k) || !plain(k)) continue;
  const m = pack.meshes[k]!, size = sizes(m), few = size.reduce((n, s) => n + Number(s * scale < LEAST), 0); cut.of += size.length; if (!few) continue;
  cut.triangles += few; cut.shapes++; if (few === size.length) { empty.add(k); cut.whole++; } else pack.meshes[k] = only(m, (t) => size[t]! * scale >= LEAST);
}
// The ribbons of wind, see above: two triangles between two pairs of points become four.
const LOOK = ', 0.298, smoothstep(150.0, 240.0, p.dist))', SOFT = ', 0.596 * (1.0 - x * x), smoothstep(150.0, 240.0, p.dist))', ribbons = { shapes: 0, triangles: 0 };
{
  const shader = pack.shaders.findIndex((s) => s.name === 'wind'), text = pack.shaders[shader]!; if (text.wgsl.split(LOOK).length !== 2) throw new Error('the shader of the wind is another');
  text.wgsl = text.wgsl.replace(LOOK, SOFT);
  for (const k of new Set(pack.instances.filter((i) => pack.materials[i.material]!.surface?.shader === shader).map((i) => i.mesh))) {
    const m = pack.meshes[k]!, ix = numbers(m.idx), n = m.pos.n, now: number[] = []; if (n % 2 || ix.length % 6 || !m.nrm || !m.uv) throw new Error(`${m.name} is no ribbon`);
    const uv = floats(m.uv, 2); for (let v = 0; v < n; v += 2) if (uv[v * 2 + 1] !== -uv[v * 2 + 3]!) throw new Error(`${m.name}: ${v} and ${v + 1} are no pair`);
    for (let t = 0; t < ix.length; t += 6) {
      const a = ix[t]!, b = ix[t + 2]!, c = n + a / 2, d = n + b / 2; if (a % 2 || b % 2 || [a, a + 1, b, a + 1, b + 1, b].some((v, q) => ix[t + q] !== v)) throw new Error(`${m.name}: other triangles than expected`);
      now.push(a, c, b, c, d, b, c, a + 1, d, a + 1, b + 1, d);
    }
    const rows = (r: Ref, each: number): Ref => { const was = floats(r, each), out = new Float32Array(n * 1.5 * each); out.set(was); for (let v = 0; v < n; v += 2) for (let q = 0; q < each; q++) out[(n + v / 2) * each + q] = (was[v * each + q]! + was[(v + 1) * each + q]!) / 2; return put(out, each); };
    pack.meshes[k] = { ...m, pos: rows(m.pos, 3), idx: put(Uint32Array.from(now), 1), nrm: rows(m.nrm, 3), uv: rows(m.uv, 2), ...(m.col && { col: rows(m.col, 4) }), ...(m.extra && { extra: m.extra.map((e) => ({ ...e, data: rows(e.data, e.size) })) }) };
    ribbons.shapes++; ribbons.triangles += now.length / 3;
  }
}

// 4. Shapes as coarse as a phone can show them. Paint counts in full on lawns, since paths are painted there, and little on small things.
const thinner = { triangles: 0, of: 0, by: new Map<string, number[]>() };
if (COARSER > 0) {
  await Simplifier.ready; const scale = new Map<number, number>(); for (const i of pack.instances) scale.set(i.mesh, Math.max(scale.get(i.mesh) ?? 0, grown(i.xf)));
  for (const [k, by] of scale) {
    const m = pack.meshes[k]!, n = m.idx.n / 3, name = m.name.split('/').at(-1)!; if (solid.has(k) || lettered.has(k) || name === 'posts' || m.leaves || m.panels || n < 60 || !m.nrm) continue;
    const land = name === 'island' || name === 'ledges', error = COARSER / by, p = floats(m.pos, 3), nrm = floats(m.nrm, 3), col = m.col ? floats(m.col, 4) : undefined, uv = m.uv ? floats(m.uv, 2) : undefined, each = 3 + (col ? 4 : 0) + (uv ? 2 : 0);
    const a = new Float32Array(m.pos.n * each); for (let v = 0; v < m.pos.n; v++) { for (let c = 0; c < 3; c++) a[v * each + c] = nrm[v * 3 + c]!; if (col) for (let c = 0; c < 4; c++) a[v * each + 3 + c] = col[v * 4 + c]!; if (uv) for (let c = 0; c < 2; c++) a[v * each + (col ? 7 : 3) + c] = uv[v * 2 + c]!; }
    const paint = land ? 1 : .05, weights = [...new Array(3).fill(error * (land ? .4 : .02)), ...(col ? new Array(4).fill(error * paint) : []), ...(uv ? new Array(2).fill(error * paint) : [])], ix = numbers(m.idx);
    let less: Uint32Array;
    if (land) {   // Lawns, where one stands, and cliffs apart, with the edge between them held.
      const lawn: number[] = [], cliff: number[] = []; for (let t = 0; t < ix.length; t += 3) { const [x, y, z] = [ix[t]! * 3, ix[t + 1]! * 3, ix[t + 2]! * 3], u = [0, 1, 2].map((c) => p[y + c]! - p[x + c]!), w = [0, 1, 2].map((c) => p[z + c]! - p[x + c]!), up = u[2]! * w[0]! - u[0]! * w[2]!; (up > .72 * Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, up, u[0]! * w[1]! - u[1]! * w[0]!) ? lawn : cliff).push(ix[t]!, ix[t + 1]!, ix[t + 2]!); }
      const one = (l: number[], e: number, w: number[]): Uint32Array => l.length ? Simplifier.simplifyWithAttributes(Uint32Array.from(l), p, 3, a, each, w, null, 0, e, ['ErrorAbsolute', 'LockBorder'] as never)[0] : new Uint32Array(0), parts = [one(lawn, error, weights), one(cliff, error * 5, weights.map(() => 0))]; less = new Uint32Array(parts[0]!.length + parts[1]!.length); less.set(parts[0]!); less.set(parts[1]!, parts[0]!.length);
    } else less = Simplifier.simplifyWithAttributes(ix, p, 3, a, each, weights, null, 0, error, ['ErrorAbsolute'] as never)[0];
    if (less.length < 3) continue; const t = thinner.by.get(name) ?? [0, 0]; t[0]! += n; t[1]! += less.length / 3; thinner.by.set(name, t); thinner.of += n; thinner.triangles += n - less.length / 3;
    if (less.length < ix.length) pack.meshes[k] = only({ ...m, idx: put(less, 1) }, () => true);
  }
}
// Shapes that nothing is left of, and who wears them.
if (WITHOUT.size) { const worn = new Set(pack.instances.map((i) => i.mesh)), needed = new Set(pack.colliders.flatMap((c) => c.mesh ?? [])); pack.meshes.forEach((_, k) => { if (!worn.has(k) && !needed.has(k)) empty.add(k); }); }
const at = new Map<number, number>(), kept = pack.instances.filter((i, k) => !empty.has(i.mesh) && at.set(k, at.size)), number = new Map<number, number>();
pack.instances = kept; pack.meshes = pack.meshes.filter((_, k) => !empty.has(k) && number.set(k, number.size));
for (const i of kept) i.mesh = number.get(i.mesh)!;
for (const c of pack.colliders) { if (c.mesh !== undefined) c.mesh = number.get(c.mesh)!; if (c.instances !== undefined) { const now = at.get(c.instances); if (now === undefined) throw new Error('something solid would go'); c.instances = now; } }

const text = Buffer.from(JSON.stringify(pack)), first = Buffer.alloc(Math.ceil((16 + text.length) / 16) * 16); first.write('WSPACK1\n', 'latin1'); first.writeUInt32LE(text.length, 8); text.copy(first, 16);
const into = openSync(to, 'w'), write = (b: Buffer): void => { for (let done = 0; done < b.length;) done += writeSync(into, b, done); };
write(first); const PIECE = 64 << 20; for (let o = 0; o < size; o += PIECE) write(read(data + o, Math.min(PIECE, size - o))); write(Buffer.alloc(Math.ceil(size / 16) * 16 - size)); made.forEach(write); closeSync(into);
console.log(`${parted.triangles} triangles of ${parted.blocks} blocks are pieces under ${TINY.under} m and end on their own; ${told.sooner} shapes end from ${GONE} m on (${told.copies} copies), ${told.asBefore} as before, ${told.pairs} of ${pairs.size} pairs change over sooner; of what rides ${cut.triangles} of ${cut.of} triangles left out, pieces under ${LEAST} m, in ${cut.shapes} shapes, ${cut.whole} of them whole; ${pack.instances.length} placements, ${pack.meshes.length} shapes, ${pack.colliders.length} solid`);
if (WITHOUT.size) console.log(`${[...WITHOUT].join(', ')}: ${gone.shapes} shapes left out, ${gone.triangles} triangles`);
console.log(`${shelves.length} islands' ledges leave a coarse shape behind, ${coarse.into} triangles for ${coarse.of}`);
console.log(`${flown.flags} flags, ${flown.triangles} triangles in ${flags.size} blocks, end at ${FLAG.gone} m`);
console.log(`${written.words} words on signs, ${written.triangles} triangles in ${written.blocks} blocks, end where they did`);
console.log(`${ribbons.shapes} ribbons of wind have a middle row, ${ribbons.triangles} triangles`);
if (COARSER > 0) { console.log(`${thinner.triangles} of ${thinner.of} triangles left out where a shape moves less than ${COARSER} m`); for (const [n, [a, b]] of [...thinner.by].sort((x, y) => y[1][0]! - x[1][0]!).slice(0, 16)) console.log(`  ${n}: ${a} to ${b}`); }
