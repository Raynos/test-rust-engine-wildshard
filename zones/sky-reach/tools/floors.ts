// Sky Reach's floors, walls, roofs and railings as finished things, as the very last step before a cook, behind tools/cells.ts.
//
//   node zones/sky-reach/tools/floors.ts IN.wspack OUT.wspack [LIST.json [SLIM]]
//
// The zone ends small loose pieces early (src/leave.ts), each by its own size. But thirty planks are a landing stage 17 m long, and from 140 m on nothing was left of it:
// one saw the sky through the town's floor. So here loose pieces that lie in one plane, or climb like a stair, are measured as what they make together:
//
// - A finished thing over LONG metres with a real face (floor, wall, roof, stair) keeps its pieces close by, and from where they begin to go a plain slab of the same
//   material takes over and stays: a few triangles for each, laid through the middle of the pieces' colours.
//   A slab has a top and an underside and no rim, so what is thicker than THICK, such as a tank or a chest, doesn't go under one.
// - Any other finished thing over LONG metres (railing, beam, trunk, rock) has no end at all: it lies in the zone's own shape, which only gets coarser. On a phone a list
//   ends six times nearer than on a large screen, so an end at 400 m was one at 70 m there, and one saw the sky through walls.
// - For computers, SLIM: what is narrow, and what is a little shorter, ends late instead, where it's too small to be seen.
// - What is smaller keeps the end it had. Leaves, cloth, ropes and lamps aren't looked at.
//
// Everything of one cell and material goes in one shape, with a list of its own: see tools/cells.ts. Cook with COOK_ALONE=1, `renew` too.
import { closeSync, openSync, readSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { readPack } from '../../../packages/sdk/src/read.ts';

interface Ref { at: number; n: number }
interface Extra { name: string; size: number; data: Ref }
interface Shape { name: string; pos: Ref; idx: Ref; nrm?: Ref; uv?: Ref; col?: Ref; extra?: Extra[]; leaves?: unknown; foliage?: unknown; panels?: unknown }
interface Thing { mesh: number; material: number; space: number; xf: Ref; tint?: Ref; kind: string; far?: string; gone?: number; thin?: number; starts?: number; mover?: number; rounder?: number; shade?: boolean }
type V3 = [number, number, number];

const [from, to, told, slim] = process.argv.slice(2);
if (!from || !to) throw new Error('Usage: floors.ts IN.wspack OUT.wspack [LIST.json [SLIM]]');
/** m: what is longer than this counts as large, and never ends */
const LONG = 4;
/** m: for computers, whose file has no room for more without an end: a piece no wider than SLIM (a beam, a rail, a plank) still ends, and so does a finished thing between SHORT and LONG.
 *  The end is where what one sees of it is DOTS dots wide on 1,964 rows, from FAR to MOST; at a lower detail the page brings it as much nearer by itself. What ends within LONGER and what ends beyond
 *  it lie in shapes of their own, or one wide piece would keep a whole shape of narrow ones. 0 on phones, where none ends: a list ends six times nearer there */
const SLIM = Number(slim ?? 0), SHORT = 3.8, FAR = 667, MOST = 3000, DOTS = 1.5, LONGER = 1000, slimOf = (q: Piece): number => q.lo.map((l, k) => q.hi[k]! - l).sort((a, b) => b - a)[1]!;
/** m: how wide a piece is seen: its own box, or what it makes together with others if they fill it, as planks do */
const wide = new Map<Piece, number>(), endOf = (w: number): number => Math.min(MOST, Math.max(FAR, w * 1964 / (2 * Math.tan(Math.PI / 6)) / DOTS));
/** m2: so much face, and so large a share of half its surface, makes a slab worth it; wider than this too, or it is a rail */
const FACE = 4, SHARE = .45, BROAD = .6;
/** The pieces have to fill so much of their slab: a lattice, a scaffold or a slatted wall would look shut. Those keep their pieces, like railings */
const FILLS = .6;
/** m: so deep inside its pieces a slab lies, a quarter of their thickness at most. Up to where they go both are there, and two faces in one place would flicker */
const SUNK = .03;
/** m: a piece that reaches so far through its slab's plane keeps its own shape, or its sides would be open */
const THICK = .25;
/** m: so far from the middle of its plane a piece may lie */
const HIGH = .12, LEVEL = .3;
/** Two pieces belong together: so near (m), so alike in turn (cosine), so little out of plane (m); a step of a stair so much higher and so far on */
const NEAR = .3, ALIKE = .978, OFF = .25, STEP = { up: .4, on: .35 };
/** m: a cell, as in tools/cells.ts; from its outermost piece the fine ones begin to go here, as what the room draws only up close (src/leave.ts) */
const WIDE = 40, CLOSE = 105;
/** m: squares in which a slab is laid out; a gap of one square between two planks is closed */
const SQUARE = .25;
/** m: by so much two ends differ at least, or the cook joins their lists */
const APART = .004;
const HARD = new Set(['wood', 'stone', 'metal', 'hide']);

const file = readPack(from) as unknown as { pack: { zone: { slug: string }; meshes: Shape[]; instances: Thing[]; colliders: { mesh: number; instances?: number }[]; fields: { meshes: number[] }[]; shaders: { name: string; wgsl: string }[]; materials: { surface?: { shader: number } }[] }; f32(r: Ref, each: number): Float32Array; u32(r: Ref): Uint32Array };
const { pack } = file;
if (pack.zone.slug !== 'sky-reach') throw new Error(`${from} is the pack of ${pack.zone.slug}`);
const shaderOf = (i: Thing): { name: string; wgsl: string } | undefined => pack.shaders[pack.materials[i.material]?.surface?.shader ?? -1];
const short = (i: Thing): string => pack.meshes[i.mesh]!.name.split('/').at(-1)!;
const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const less = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** A loose piece in the zone's metres: its box, its largest plane, the surface in that plane and in all. */
interface Piece { thing: Thing; tris: number[]; lo: V3; hi: V3; turn: V3; face: number; all: number }
const pieces: Piece[] = [], solid = new Set(pack.colliders.map((c) => c.mesh)), wearers = new Map<number, number>();
for (const i of pack.instances) wearers.set(i.mesh, (wearers.get(i.mesh) ?? 0) + 1);
const placed = (i: Thing): Float64Array => {
  const v = file.f32(pack.meshes[i.mesh]!.pos, 3), x = file.f32(i.xf, 12), out = new Float64Array(v.length);
  for (let k = 0; k < v.length; k += 3) for (let r = 0; r < 3; r++) out[k + r] = x[r * 4]! * v[k]! + x[r * 4 + 1]! * v[k + 1]! + x[r * 4 + 2]! * v[k + 2]! + x[r * 4 + 3]!;
  return out;
};
const world = new Map<Thing, Float64Array>(), later: { thing: Thing; long: number; seen: number }[] = [];
const through = (q: Piece, turn: V3): number => { const at = world.get(q.thing)!, ix = dataOf(pack.meshes[q.thing.mesh]!).ix; let lo = Infinity, hi = -Infinity; for (const t of q.tris) for (let k = 0; k < 3; k++) { const v = dot(at.subarray(ix[t + k]! * 3, ix[t + k]! * 3 + 3), turn); lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi - lo; };
for (const i of pack.instances) {
  const m = pack.meshes[i.mesh]!, code = shaderOf(i);
  if (i.mover !== undefined || i.gone === undefined || i.starts !== undefined || i.kind !== 'static' || !code || !HARD.has(code.name) || short(i).startsWith('fine ') || short(i) === 'posts') continue;
  // What stands many times over, or is what a solid is made of, isn't taken apart: if it is large it ends later as a whole.
  if (i.xf.n !== 1 || solid.has(i.mesh) || wearers.get(i.mesh) !== 1 || i.tint || m.leaves || m.foliage || m.panels || /\.origin|\.seed/.test(code.wgsl)) {
    const v = file.f32(m.pos, 3), x = file.f32(i.xf, 12), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let grown = 0;
    for (let k = 0; k < v.length; k++) { lo[k % 3] = Math.min(lo[k % 3]!, v[k]!); hi[k % 3] = Math.max(hi[k % 3]!, v[k]!); }
    for (let k = 0; k < x.length; k += 12) for (let c = 0; c < 3; c++) grown = Math.max(grown, Math.hypot(x[k + c]!, x[k + c + 4]!, x[k + c + 8]!));
    const [long, seen] = lo.map((l, a) => (hi[a]! - l) * grown).sort((a, b) => b - a) as [number, number]; if (long > LONG) later.push({ thing: i, long, seen });
    continue;
  }
  const at = placed(i), ix = file.u32(m.idx), up = Uint32Array.from({ length: m.pos.n }, (_, k) => k), top = (k: number): number => { while (up[k] !== k) { up[k] = up[up[k]!]!; k = up[k]!; } return k; }, seen = new Map<string, number>(), own = new Map<number, number[]>();
  world.set(i, at);
  for (let k = 0; k < m.pos.n; k++) { const id = `${Math.round(at[k * 3]! * 1e3)} ${Math.round(at[k * 3 + 1]! * 1e3)} ${Math.round(at[k * 3 + 2]! * 1e3)}`, was = seen.get(id); if (was === undefined) seen.set(id, k); else up[top(k)] = top(was); }
  for (let t = 0; t < ix.length; t += 3) { const r = top(ix[t]!); up[top(ix[t + 1]!)] = r; up[top(ix[t + 2]!)] = r; }
  for (let t = 0; t < ix.length; t += 3) { const r = top(ix[t]!), l = own.get(r); if (l) l.push(t); else own.set(r, [t]); }
  for (const tris of own.values()) {
    const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity], turns: { n: V3; a: number }[] = []; let all = 0;
    for (const t of tris) {
      const [a, b, c] = [0, 1, 2].map((k) => { const w = ix[t + k]! * 3; return [at[w]!, at[w + 1]!, at[w + 2]!] as V3; }) as [V3, V3, V3], n = cross(less(b, a), less(c, a)), l = Math.hypot(...n) / 2;
      for (const q of [a, b, c]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, q[k]!); hi[k] = Math.max(hi[k]!, q[k]!); }
      all += l; if (l > 1e-9) turns.push({ n: unit(n), a: l });
    }
    let face = 0, turn: V3 = [0, 1, 0];
    for (const w of [...turns].sort((a, b) => b.a - a.a).slice(0, 3)) { const s = turns.reduce((q, u) => q + (dot(u.n, w.n) > .98 ? u.a : 0), 0); if (s > face) { face = s; turn = w.n; } }
    pieces.push({ thing: i, tris, lo, hi, turn, face, all });
  }
}

// Which belong together.
const up = Int32Array.from({ length: pieces.length }, (_, k) => k), top = (k: number): number => { while (up[k] !== k) { up[k] = up[up[k]!]!; k = up[k]!; } return k; }, squares = new Map<string, number[]>();
pieces.forEach((q, k) => {
  const lo = q.lo.map((v) => Math.floor((v - NEAR) / 2)), hi = q.hi.map((v, a) => Math.min(Math.floor((v + NEAR) / 2), lo[a]! + 40));
  for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) { const id = `${x} ${y} ${z}`, l = squares.get(id); if (l) l.push(k); else squares.set(id, [k]); }
});
const together = (a: Piece, b: Piece): boolean => {
  if (a.face < .02 || b.face < .02) return false;
  const gap = a.lo.map((l, k) => Math.max(l, b.lo[k]!) - Math.min(a.hi[k]!, b.hi[k]!)), mid = a.lo.map((l, k) => (l + a.hi[k]! - b.lo[k]! - b.hi[k]!) / 2);
  if (Math.max(...gap) < NEAR && Math.abs(dot(a.turn, b.turn)) > ALIKE && Math.abs(dot(mid, a.turn)) < OFF) return true;
  return a.turn[1] > .95 && b.turn[1] > .95 && Math.abs(a.hi[1] - b.hi[1]) < STEP.up && Math.max(gap[0]!, gap[2]!) < STEP.on;
};
for (const l of squares.values()) for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) { const [i, k] = [top(l[a]!), top(l[b]!)]; if (i !== k && together(pieces[l[a]!]!, pieces[l[b]!]!)) up[k] = i; }
const groups = new Map<number, Piece[]>(); pieces.forEach((q, k) => { const r = top(k), l = groups.get(r); if (l) l.push(q); else groups.set(r, [q]); });

/** What a new shape is made of: whole pieces, or triangles that are given point by point. */
interface Made { pos: number[]; nrm: number[]; uv: number[]; col: number[]; extra: number[][]; idx: number[] }
const like = (i: Thing): string => { const m = pack.meshes[i.mesh]!; return `${i.material} ${i.space} ${i.shade} ${['nrm', 'uv', 'col'].filter((q) => m[q as 'nrm']).join()} ${(m.extra ?? []).map((e) => `${e.name}${e.size}`).join()}`; };
const empty = (i: Thing): Made => ({ pos: [], nrm: [], uv: [], col: [], extra: (pack.meshes[i.mesh]!.extra ?? []).map(() => []), idx: [] });
const data = new Map<Shape, { ns?: Float32Array; us?: Float32Array; cs?: Float32Array; es: { v: Float32Array; size: number }[]; ix: Uint32Array }>();
const dataOf = (m: Shape) => { let d = data.get(m); if (!d) data.set(m, (d = { ...(m.nrm && { ns: file.f32(m.nrm, 3) }), ...(m.uv && { us: file.f32(m.uv, 2) }), ...(m.col && { cs: file.f32(m.col, 4) }), es: (m.extra ?? []).map((e) => ({ v: file.f32(e.data, e.size), size: e.size })), ix: file.u32(m.idx) })); return d; };
function addPiece(out: Made, q: Piece): void {
  const d = dataOf(pack.meshes[q.thing.mesh]!), at = world.get(q.thing)!, x = file.f32(q.thing.xf, 12), number = new Map<number, number>();
  const rows: [V3, V3, V3] = [[x[0]!, x[1]!, x[2]!], [x[4]!, x[5]!, x[6]!], [x[8]!, x[9]!, x[10]!]], turn = [cross(rows[1], rows[2]), cross(rows[2], rows[0]), cross(rows[0], rows[1])];
  for (const t of q.tris) for (let k = 0; k < 3; k++) {
    const w = d.ix[t + k]!; let n = number.get(w);
    if (n === undefined) {
      number.set(w, (n = out.pos.length / 3)); out.pos.push(at[w * 3]!, at[w * 3 + 1]!, at[w * 3 + 2]!);
      if (d.ns) out.nrm.push(...unit(turn.map((r) => dot(r, d.ns!.subarray(w * 3, w * 3 + 3))) as V3));
      if (d.us) out.uv.push(d.us[w * 2]!, d.us[w * 2 + 1]!); if (d.cs) for (let c = 0; c < 4; c++) out.col.push(d.cs[w * 4 + c]!);
      d.es.forEach((e, c) => { for (let s = 0; s < e.size; s++) out.extra[c]!.push(e.v[w * e.size + s]!); });
    }
    out.idx.push(n);
  }
}
/** What stays, by cubes of FOUR metres, only where something finished is: a slab mustn't lie in one plane with it. */
const FOUR = 4, about = new Map<string, V3[][]>(), cubes = (lo: V3, hi: V3, go: (id: string) => void): void => { for (let x = Math.floor(lo[0] / FOUR); x <= hi[0] / FOUR; x++) for (let y = Math.floor(lo[1] / FOUR); y <= hi[1] / FOUR; y++) for (let z = Math.floor(lo[2] / FOUR); z <= hi[2] / FOUR; z++) go(`${x} ${y} ${z}`); };
for (const g of groups.values()) if (g.reduce((s, q) => s + q.face, 0) >= FACE) for (const q of g) cubes(q.lo, q.hi, (id) => about.set(id, []));
for (const i of pack.instances) {
  if (i.mover !== undefined || i.gone !== undefined || i.starts !== undefined || i.kind !== 'static') continue;
  const v = file.f32(pack.meshes[i.mesh]!.pos, 3), x = file.f32(i.xf, 12), ix = file.u32(pack.meshes[i.mesh]!.idx), lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity]; for (let k = 0; k < v.length; k++) { lo[k % 3] = Math.min(lo[k % 3]!, v[k]!); hi[k % 3] = Math.max(hi[k % 3]!, v[k]!); }
  for (let o = 0; o < x.length; o += 12) {
    const to_ = (a: ArrayLike<number>): V3 => [0, 1, 2].map((r) => x[o + r * 4]! * a[0]! + x[o + r * 4 + 1]! * a[1]! + x[o + r * 4 + 2]! * a[2]! + x[o + r * 4 + 3]!) as V3, L: V3 = [Infinity, Infinity, Infinity], H: V3 = [-Infinity, -Infinity, -Infinity];
    for (let c = 0; c < 8; c++) to_([c & 1 ? lo[0] : hi[0], c & 2 ? lo[1] : hi[1], c & 4 ? lo[2] : hi[2]]).forEach((q, k) => { L[k] = Math.min(L[k]!, q); H[k] = Math.max(H[k]!, q); });
    let near = false; cubes(L, H, (id) => { near ||= about.has(id); }); if (!near) continue;
    for (let t = 0; t < ix.length; t += 3) { const q = [0, 1, 2].map((k) => to_(v.subarray(ix[t + k]! * 3, ix[t + k]! * 3 + 3))) as [V3, V3, V3]; cubes([0, 1, 2].map((k) => Math.min(q[0][k]!, q[1][k]!, q[2][k]!)) as V3, [0, 1, 2].map((k) => Math.max(q[0][k]!, q[1][k]!, q[2][k]!)) as V3, (id) => about.get(id)?.push(q)); }
  }
}
/** Lays plain faces of the first piece's material where the group's own are: its squares in the plane `turn`, as few rectangles as they make, seen from both sides and as thick as the pieces are. */
const sums_ = { flush: 0 }, BITS = Uint8Array.from({ length: 512 }, (_, n) => n.toString(2).replaceAll('0', '').length);
function addSlab(out: Made, list: Piece[], turn: V3, at0: number, real = false): { triangles: number; area: number; bare: Piece[] } {
  const u = unit(Math.abs(turn[1]) > .9 ? cross([0, 0, 1], turn) : cross([0, 1, 0], turn)), w = cross(turn, u), on = new Map<string, number>(), over: { q: Piece; id: string; a: number; t: number }[] = [], heights = { sum: 0, a: 0 }, back = { sum: 0, a: 0 }, spans: { a: number; b: number; t: number }[] = []; let [a0, b0, a1, b1, low, high] = [Infinity, Infinity, -Infinity, -Infinity, Infinity, -Infinity];
  // The mean of what the pieces carry, by surface, for each side of its own from the faces that look that way: a board is painted darker on its edges and below, and with all of it in the mean a deck lost a third of its light where
  // the slab took over. The third is of all faces, for a side that has none. The picture's place on it as on the largest piece.
  const means = [0, 1, 2].map(() => ({ col: [0, 0, 0, 0], extra: out.extra.map((_, c) => new Array<number>(pack.meshes[list[0]!.thing.mesh]!.extra![c]!.size).fill(0)), sum: 0 })); let best = { l: 0, q: [] as { a: number; b: number; uv: [number, number] }[] }; const beside = new Map<Piece, number>();
  const sort = like(list[0]!.thing);
  for (const q of list) {
    const d = dataOf(pack.meshes[q.thing.mesh]!), at = world.get(q.thing)!, own = like(q.thing) === sort;
    for (const t of q.tris) {
      const k = [0, 1, 2].map((n) => d.ix[t + n]!), p = k.map((n) => [at[n * 3]!, at[n * 3 + 1]!, at[n * 3 + 2]!] as V3) as [V3, V3, V3], n = cross(less(p[1], p[0]), less(p[2], p[0])), l = Math.hypot(...n) / 2; if (l < 1e-9) continue;
      const s = p.map((v) => ({ a: dot(v, u), b: dot(v, w), t: dot(v, turn) })); for (const v of s) { if (Math.abs(v.t - at0) < LEVEL) { low = Math.min(low, v.t); high = Math.max(high, v.t); } }
      const way = dot(unit(n), turn); if (own) for (const mean of [means[2]!, ...(way > .5 ? [means[0]!] : way < -.5 ? [means[1]!] : [])]) { mean.sum += l; for (const n of k) { if (d.cs) for (let c = 0; c < 4; c++) mean.col[c]! += d.cs[n * 4 + c]! * l / 3; d.es.forEach((e, c) => { for (let z = 0; z < e.size; z++) mean.extra[c]![z]! += e.v[n * e.size + z]! * l / 3; }); } }
      if (dot(unit(n), turn) < -.9) { const h = (s[0]!.t + s[1]!.t + s[2]!.t) / 3; if (Math.abs(h - at0) <= LEVEL) { back.sum += h * l; back.a += l; } }
      if (dot(unit(n), turn) < .9) continue;
      // A face of the same piece on another level, such as the top of a box, isn't of this plane.
      if (Math.abs((s[0]!.t + s[1]!.t + s[2]!.t) / 3 - at0) > LEVEL) { beside.set(q, (beside.get(q) ?? 0) + l); continue; }
      if (own && d.us && l > best.l) best = { l, q: s.map((v, c) => ({ a: v.a, b: v.b, uv: [d.us![k[c]! * 2]!, d.us![k[c]! * 2 + 1]!] })) };
      for (const v of s) { spans.push(v); a0 = Math.min(a0, v.a); a1 = Math.max(a1, v.a); b0 = Math.min(b0, v.b); b1 = Math.max(b1, v.b); }
      // Of nine points in every square those that lie in the triangle, one bit each.
      const [A, B, C] = s as [typeof s[0], typeof s[0], typeof s[0]], det = (B.a - A.a) * (C.b - A.b) - (C.a - A.a) * (B.b - A.b); if (Math.abs(det) < 1e-12) continue;
      for (let i = Math.floor(Math.min(A.a, B.a, C.a) / SQUARE); i <= Math.max(A.a, B.a, C.a) / SQUARE; i++) for (let j = Math.floor(Math.min(A.b, B.b, C.b) / SQUARE); j <= Math.max(A.b, B.b, C.b) / SQUARE; j++) {
        let bits = 0; for (let n = 0; n < 9; n++) { const x = (i + (n % 3 + .5) / 3) * SQUARE - A.a, y = (j + (Math.floor(n / 3) + .5) / 3) * SQUARE - A.b, f = (x * (C.b - A.b) - y * (C.a - A.a)) / det, g = (y * (B.a - A.a) - x * (B.b - A.b)) / det; if (f >= -1e-4 && g >= -1e-4 && f + g <= 1.0001) bits |= 1 << n; }
        if (bits) { const id = `${i} ${j}`; on.set(id, (on.get(id) ?? 0) | bits); over.push({ q, id, a: BITS[bits]!, t: (s[0]!.t + s[1]!.t + s[2]!.t) / 3 }); }
      }
    }
  }
  if (!spans.length) return { triangles: 0, area: 0, bare: list };
  const I0 = Math.floor(a0 / SQUARE), J0 = Math.floor(b0 / SQUARE), W = Math.floor(a1 / SQUARE) - I0 + 1, H = Math.floor(b1 / SQUARE) - J0 + 1; const some = new Uint8Array(W * H), map = new Uint8Array(W * H), at_ = (id: string): number => { const [i, j] = id.split(' ').map(Number) as [number, number]; return (j - J0) * W + i - I0; }; for (const [id, bits] of on) some[at_(id)] = BITS[bits]!;
  // Where the ground bends and the boards go with it, the slab would stand in the air: no slab on squares whose pieces lie off its height.
  const tall = new Float64Array(W * H), many = new Float64Array(W * H); for (const o of over) { const k = at_(o.id); tall[k] = tall[k]! + o.t * o.a; many[k] = many[k]! + o.a; heights.sum += o.t * o.a; heights.a += o.a; }
  const face = heights.a ? heights.sum / heights.a : at0; for (let k = 0; k < some.length; k++) if (many[k] && Math.abs(tall[k]! / many[k]! - face) > LEVEL / 2) some[k] = 0;
  // Slab only where at least four of nine points are covered, or where there is something and slab on both sides: a gap between two planks, never open air.
  for (let k = 0; k < map.length; k++) map[k] = some[k]! >= 4 ? 1 : 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; if (some[k] && some[k]! < 4 && ((i > 0 && i < W - 1 && some[k - 1]! >= 4 && some[k + 1]! >= 4) || (j > 0 && j < H - 1 && some[k - W]! >= 4 && some[k + W]! >= 4))) map[k] = 1; }
  // Pieces that lie for the most part where no slab is: they keep their own shape.
  const lies = new Map<Piece, [number, number]>([...beside].map(([q, l]) => [q, [0, l / (SQUARE * SQUARE / 9)]])); for (const { q, id, a } of over) { const l = lies.get(q) ?? [0, 0]; l[map[at_(id)] ? 0 : 1] += a; lies.set(q, l); }
  const bare = list.filter((q) => { const l = lies.get(q); return l && l[1] > l[0]; });
  const thick = Math.max(.01, Math.min(back.a ? face - back.sum / back.a : .05, high - low, .4)), deep = Math.min(SUNK, thick / 4);
  // How much of what stays lies at a depth, facing the same way: of several depths the one with the least of it, the usual one first.
  const found = [new Map<number, number>(), new Map<number, number>()], there = new Set<V3[]>(); if (real) for (const q of list) cubes(q.lo, q.hi, (id) => about.get(id)?.forEach((q) => there.add(q)));
  for (const q of there) {
    const n = cross(less(q[1]!, q[0]!), less(q[2]!, q[0]!)), l = Math.hypot(...n) / 2; if (l < 1e-6) continue; const c = dot(n, turn) / (2 * l); if (Math.abs(c) < .99) continue;
    const parts = Math.min(24, Math.max(1, Math.ceil(Math.sqrt(l) / .3))), each = l / (parts * (parts + 1) / 2);
    for (let f = 0; f < parts; f++) for (let g = 0; g < parts - f; g++) { const F = (f + 1 / 3) / parts, G = (g + 1 / 3) / parts, v = [0, 1, 2].map((k) => q[0]![k]! + F * (q[1]![k]! - q[0]![k]!) + G * (q[2]![k]! - q[0]![k]!)), i = Math.floor(dot(v, u) / SQUARE) - I0, j = Math.floor(dot(v, w) / SQUARE) - J0; if (i < 0 || j < 0 || i >= W || j >= H || !map[j * W + i]) continue; const d = Math.round((dot(v, turn) - face) * 1e3), into_ = found[c > 0 ? 0 : 1]!; if (Math.abs(d) < 600) into_.set(d, (into_.get(d) ?? 0) + each); }
  }
  const levels = [0, 1].map((side) => { let best_ = { t: 0, a: Infinity }; for (const f of [deep, deep / 2, deep * 1.5, 0, deep * 2, .02, .035, -.015, .05, -.03, .07, -.045]) { const t = side ? face - thick + f : face - f; let a = 0; for (const [d, s] of found[side]!) if (Math.abs(face + d / 1e3 - t) < .013) a += s; if (a < best_.a - .02) best_ = { t, a }; } if (real) sums_.flush += best_.a; return best_.t; });
  const uvAt = (a: number, b: number): [number, number] => { if (best.q.length < 3) return [0, 0]; const [A, B, C] = best.q as [typeof best.q[0], typeof best.q[0], typeof best.q[0]], det = (B.a - A.a) * (C.b - A.b) - (C.a - A.a) * (B.b - A.b), x = a - A.a, y = b - A.b, f = (x * (C.b - A.b) - y * (C.a - A.a)) / det, g = (y * (B.a - A.a) - x * (B.b - A.b)) / det; return [0, 1].map((k) => A.uv[k]! + f * (B.uv[k]! - A.uv[k]!) + g * (C.uv[k]! - A.uv[k]!)) as [number, number]; };
  let triangles = 0, area = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (!map[j * W + i]) continue; let e = i; while (e + 1 < W && map[j * W + e + 1]) e++; let f = j; for (; f + 1 < H; f++) { let whole = true; for (let k = i; k <= e && whole; k++) whole = !!map[(f + 1) * W + k]; if (!whole) break; }
    for (let y = j; y <= f; y++) for (let k = i; k <= e; k++) map[y * W + k] = 0;
    const A = [Math.max(a0, (i + I0) * SQUARE), Math.min(a1, (e + 1 + I0) * SQUARE)] as const, B = [Math.max(b0, (j + J0) * SQUARE), Math.min(b1, (f + 1 + J0) * SQUARE)] as const; if (A[1] - A[0] < .02 || B[1] - B[0] < .02) continue; area += (A[1] - A[0]) * (B[1] - B[0]);
    levels.forEach((t, side) => {
      const n = out.pos.length / 3, way = side ? -1 : 1, mean = means[side]!.sum > .01 * means[2]!.sum ? means[side]! : means[2]!;
      for (const [a, b] of [[A[0], B[0]], [A[1], B[0]], [A[1], B[1]], [A[0], B[1]]] as const) {
        for (let k = 0; k < 3; k++) out.pos.push(u[k]! * a + w[k]! * b + turn[k]! * t); const m = pack.meshes[list[0]!.thing.mesh]!;
        if (m.nrm) out.nrm.push(turn[0] * way, turn[1] * way, turn[2] * way); if (m.uv) out.uv.push(...uvAt(a, b)); if (m.col) out.col.push(...mean.col.map((c) => c / mean.sum)); mean.extra.forEach((l, c) => out.extra[c]!.push(...l.map((z) => z / mean.sum)));
      }
      // u, w and turn are a right-handed set, so this way round is seen from the side of `turn`.
      out.idx.push(...(side ? [n, n + 2, n + 1, n, n + 3, n + 2] : [n, n + 1, n + 2, n, n + 2, n + 3])); triangles += 2;
    });
  }
  return { triangles, area, bare };
}

/** A triangle of 2 mm at a corner of a box, inside it, that carries what the shape's first point carries. */
function speck(out: Made, at: number[], way: number): void {
  const n = out.pos.length / 3, sizes = out.extra.map((l) => l.length / n); for (const [x, z] of [[0, 0], [.002, 0], [0, .002]] as const) { out.pos.push(at[0]! + x * way, at[1]!, at[2]! + z * way); if (out.nrm.length) out.nrm.push(...out.nrm.slice(0, 3)); if (out.uv.length) out.uv.push(...out.uv.slice(0, 2)); if (out.col.length) out.col.push(...out.col.slice(0, 4)); out.extra.forEach((l, c) => l.push(...l.slice(0, sizes[c]!))); }
  out.idx.push(n, n + 1, n + 2);
}

interface Plane { turn: V3; at: number; list: Piece[]; face: number }
const middle = (q: Piece): V3 => q.lo.map((l, k) => (l + q.hi[k]!) / 2) as V3;
/** Each plane of a group for itself: the floors of a stair tower, the two sides of a roof. Boards that lie about, each at its own tilt, take the mean of them, and what is further than HIGH from it makes a plane of its own. */
function planesOf(g: readonly Piece[]): Plane[] {
  const planes: Plane[] = []; let rest = [...g].sort((a, b) => b.face - a.face);
  while (rest.length) {
    const first = rest[0]!; let turn = first.turn, at = dot(middle(first), turn), list = [first];
    for (let round = 0; round < 6; round++) {
      const high = round < 1 ? OFF : HIGH, next = rest.filter((q) => Math.abs(dot(turn, q.turn)) > ALIKE && Math.abs(dot(middle(q), turn) - at) < high); if (!next.length) break; list = next; if (round === 5) break;
      // The plane through their middles with their mean turn, by surface.
      let sum = 0; const n: V3 = [0, 0, 0], m: V3 = [0, 0, 0]; for (const q of list) { const w = Math.max(q.face, 1e-4), way = dot(q.turn, turn) < 0 ? -1 : 1, c = middle(q); sum += w; for (let k = 0; k < 3; k++) { n[k]! += q.turn[k]! * w * way; m[k]! += c[k]! * w; } }
      turn = unit(n); at = dot(m, turn) / sum;
    }
    // Small ones that are only turned another way (nails, edges) go along with the plane they lie in.
    planes.push({ turn, at, list, face: list.reduce((s, q) => s + q.face, 0) }); const has = new Set(list); rest = rest.filter((q) => !has.has(q));
  }
  // The material that has the most of it comes first: the slab is of that one.
  for (const p of planes) { const by = new Map<string, number>(); for (const q of p.list) by.set(like(q.thing), (by.get(like(q.thing)) ?? 0) + q.face); const most = [...by].sort((a, b) => b[1] - a[1])[0]![0]; p.list = [...p.list.filter((q) => like(q.thing) === most), ...p.list.filter((q) => like(q.thing) !== most)]; }
  return planes;
}

// Each finished thing its way.
interface Cell { spot: string; like: Thing; name: string; slab: boolean; ends: boolean; pieces: Piece[]; planes: Plane[] }
const cells = new Map<string, Cell>(), list: Record<string, unknown>[] = [], out = new Set<Piece>(), counts = { large: 0, slabs: 0, kept: 0, pieces: 0, thick: 0 };
for (const g of groups.values()) {
  const lo = [0, 1, 2].map((k) => Math.min(...g.map((q) => q.lo[k]!))), hi = [0, 1, 2].map((k) => Math.max(...g.map((q) => q.hi[k]!))), size = lo.map((l, k) => hi[k]! - l), sorted = [...size].sort((a, b) => b - a);
  const short_ = sorted[0]! <= LONG; if (short_ && !(SLIM && sorted[0]! > SHORT)) continue;
  const face = g.reduce((s, q) => s + q.face, 0), all = g.reduce((s, q) => s + q.all, 0), up_ = g.reduce((s, q) => s + Math.abs(q.turn[1]) * q.face, 0) / (face || 1), shut: Plane[] = [], planes = !short_ && face >= FACE && face > SHARE * all / 2 && sorted[1]! > BROAD ? planesOf(g) : [], open = new Set<Piece>();
  let airy = 0; for (const p of planes) {
    if (p.face < .3) { if (p.list.some((q) => q.face > .05)) for (const q of p.list) open.add(q); continue; }
    const { area, bare } = addSlab(empty(p.list[0]!.thing), p.list, p.turn, p.at);
    if (area && p.face >= FILLS * area) { shut.push(p); for (const q of bare) open.add(q); for (const q of p.list) if (through(q, p.turn) > THICK) { open.add(q); counts.thick++; }
      const flat = p.list.filter((q) => !open.has(q)); if (flat.length && addSlab(empty(flat[0]!.thing), flat, p.turn, p.at).area) { p.list = flat; p.face = flat.reduce((s, q) => s + q.face, 0); } else { shut.pop(); for (const q of flat) open.add(q); } } else { airy += p.face; for (const q of p.list) open.add(q); }
  }
  const slab = shut.reduce((s, p) => s + p.face, 0) >= FACE;
  const first = Math.min(...g.map((q) => q.thing.gone!)), mid = lo.map((l, k) => (l + hi[k]!) / 2); counts.large++;
  list.push({ kind: slab ? (up_ > .9 ? (size[1]! > 1.2 && g.length > 3 ? 'floors and stairs' : 'floor') : up_ > .35 ? 'roof or slope' : 'wall or side') : sorted[1]! < BROAD || g.length > 1 ? 'railing, beam or row' : 'single large piece', material: shaderOf(g[0]!.thing)!.name, size: size.map((v) => +v.toFixed(1)), at: mid.map((v) => Math.round(v)), face: +face.toFixed(1), pieces: g.length, triangles: g.reduce((s, q) => s + q.tris.length, 0), airy: +airy.toFixed(1), ended: Math.round(first), now: slab ? 'slab stays' : 'no end' });
  // Under a slab go the pieces of the planes that are shut, and the small ones among them. An open plane beside them keeps its pieces. Each material goes by itself.
  counts[slab ? 'slabs' : 'kept']++; counts.pieces += g.length;
  const cellOf = (q: Piece, laid: boolean): Cell => { const seen_ = short_ || face > sorted[0]! * sorted[1]! / 2 ? Math.max(sorted[1]!, slimOf(q)) : slimOf(q), ends_ = laid || short_ || slimOf(q) <= SLIM, bin = ends_ && !laid && endOf(seen_) > LONGER ? 1 : 0, spot = `${laid} ${ends_} ${bin} ${mid.map((v) => Math.floor(v / WIDE)).join()}`, key = `${spot}|${like(q.thing)}`; let c = cells.get(key); if (ends_ && !laid) wide.set(q, seen_); if (!c) cells.set(key, (c = { spot, like: q.thing, name: `world/${laid ? 'laid' : 'large'} ${shaderOf(q.thing)!.name}`, slab: laid, ends: ends_, pieces: [], planes: [] })); return c; };
  for (const q of g) { out.add(q); cellOf(q, slab && !open.has(q)).pieces.push(q); }
  // The slab is of the material of a piece that goes: a cell with nothing that goes has no slab.
  if (slab) for (const p of shut) { const lead = p.list.find((q) => !open.has(q)); if (!lead) continue; const sort = like(lead.thing); p.list = [...p.list.filter((q) => like(q.thing) === sort), ...p.list.filter((q) => like(q.thing) !== sort)]; cellOf(lead, true).planes.push(p); }
}

// The new shapes, written behind what was there.
const made: Buffer[] = []; let more = 0;
const put = (l: Float32Array | Uint32Array, each: number): Ref => { const b = Buffer.alloc(Math.ceil(l.byteLength / 16) * 16); Buffer.from(l.buffer, l.byteOffset, l.byteLength).copy(b); const at = more; made.push(b); more += b.length; return { at: -1 - at, n: l.length / each }; };
const boxOf = (m: Made): [number[], number[]] => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let k = 0; k < m.pos.length; k++) { lo[k % 3] = Math.min(lo[k % 3]!, m.pos[k]!); hi[k % 3] = Math.max(hi[k % 3]!, m.pos[k]!); } return [lo, hi]; };
const shape = (m: Made, from_: Thing, name: string, mid: number[]): Shape => {
  const was = pack.meshes[from_.mesh]!, pos = new Float32Array(m.pos.length); for (let k = 0; k < pos.length; k++) pos[k] = m.pos[k]! - mid[k % 3]!;
  return { name, pos: put(pos, 3), idx: put(new Uint32Array(m.idx), 1), ...(was.nrm && { nrm: put(new Float32Array(m.nrm), 3) }), ...(was.uv && { uv: put(new Float32Array(m.uv), 2) }), ...(was.col && { col: put(new Float32Array(m.col), 4) }), ...(was.extra && { extra: was.extra.map((e, c) => ({ ...e, data: put(new Float32Array(m.extra[c]!), e.size) })) }) };
};
const place = (mid: number[]): Ref => put(new Float32Array([1, 0, 0, mid[0]!, 0, 1, 0, mid[1]!, 0, 0, 1, mid[2]!]), 12);
const ends = new Set(pack.instances.map((i) => Math.round((i.gone ?? 0) * 500))), own = (gone: number): number => { while (ends.has(Math.round(gone * 500)) || ends.has(Math.round(gone * 500) + 1) || ends.has(Math.round(gone * 500) - 1)) gone += APART; ends.add(Math.round(gone * 500)); return gone; };
const laid: { c: Cell; m: Made; mid: number[] }[] = [], fresh: Thing[] = [], sums = { fine: 0, slab: 0, kept: 0, slim: 0 }; let specks = 0;
// The cook wants all that stands in one place to leave together with what a slab there stands for. So each of these gets a place that nothing else has, a millimetre aside if need be.
const standsAt = new Set<string>(); for (const i of pack.instances) { const x = file.f32(i.xf, 12); for (let k = 0; k < x.length; k += 12) standsAt.add([x[k + 3], x[k + 7], x[k + 11]].join()); }
const alone = (mid: number[]): number[] => { const to = [...mid]; while (standsAt.has(to.join())) to[0] = Math.fround(to[0]! + .001); standsAt.add(to.join()); return to; };
// A plane may be of two materials, and its slab is of one. So all of one cell go at the same distance, however far apart their middles are: no piece is gone before the slab is there.
const reaches = new Map<string, { reach: number; mids: number[][] }>(), whole = [...cells.values()].map((c) => { const m = empty(c.like); for (const q of c.pieces) addPiece(m, q); return { c, m }; });
for (const { c, m } of whole) {
  const [lo, hi] = boxOf(m), mid = alone(lo.map((l, k) => Math.fround((l + hi[k]!) / 2))); let reach = 0; for (let k = 0; k < m.pos.length; k += 3) reach = Math.max(reach, Math.hypot(m.pos[k]! - mid[0]!, m.pos[k + 1]! - mid[1]!, m.pos[k + 2]! - mid[2]!));
  const spot = reaches.get(c.spot) ?? { reach: 0, mids: [] }; spot.reach = Math.max(spot.reach, reach); spot.mids.push(mid); reaches.set(c.spot, spot); laid.push({ c, m, mid });
}
for (const { c, m, mid } of laid) {
  const { reach, mids } = reaches.get(c.spot)!, apart = Math.max(...mids.map((o) => Math.hypot(o[0]! - mid[0]!, o[1]! - mid[1]!, o[2]! - mid[2]!)));
  const { gone: _, thin: __, far: ___, xf: ____, ...rest } = c.like, xf = place(mid), gone = c.ends ? own((reach + apart + (c.slab ? CLOSE : endOf(Math.max(...c.pieces.map((q) => wide.get(q)!))))) / .8) : 0, thin = gone * .8;
  const s = empty(c.like);
  if (c.planes.length) {
    for (const p of c.planes) sums.slab += addSlab(s, p.list, p.turn, p.at, true).triangles;
    if (!s.idx.length) throw new Error(`no slab for ${c.name} at ${mid.map(Math.round).join()}`);
    // The cook finds what a stand-in stands for by their boxes: no side may be off by more than two fifths, and what they share has to be over half of the larger one. A slab can be smaller than its pieces, whose small parts hang below it,
    // and larger, where some of its plane is of another material and lies in that one's pieces. Then two specks of 2 mm at the corners of the box round both make them alike, in whichever doesn't reach that far.
    const [slo, shi] = boxOf(s), [flo, fhi] = boxOf(m), lo = slo.map((l, k) => Math.min(l, flo[k]!)), hi = shi.map((h, k) => Math.max(h, fhi[k]!));
    const room = (a: number[], b: number[]): number => a.reduce((all, l, k) => all * Math.max(b[k]! - l, .01), 1), off = (a: number[], b: number[]): number => Math.max(...a.map((l, k) => Math.max(l - lo[k]!, hi[k]! - b[k]!) / Math.max(hi[k]! - lo[k]!, 1e-3)));
    if (Math.min(room(slo, shi), room(flo, fhi)) < .6 * room(lo, hi) || Math.max(off(slo, shi), off(flo, fhi)) > .3) { specks++; for (const [out, a, b] of [[s, slo, shi], [m, flo, fhi]] as const) if (off(a, b) > 0) { speck(out, lo, 1); speck(out, hi, -1); } }
  }
  // Coarser shapes of what ends a kilometre away and more come 16 times later: one less of them has to be stored, and it stays finer.
  const { rounder, ...stays } = rest; fresh.push(c.ends ? { ...rest, mesh: pack.meshes.length, far: 'none', gone, thin, rounder: c.slab ? rounder ?? 8 : 16, xf } : { ...stays, mesh: pack.meshes.length, xf }); pack.meshes.push(shape(m, c.like, c.name, mid)); sums[c.slab ? 'fine' : c.ends ? 'slim' : 'kept'] += m.idx.length / 3;
  if (!c.planes.length) continue;
  const { rounder: _____, ...plain } = rest; fresh.push({ ...plain, mesh: pack.meshes.length, starts: thin * .95, shade: false, xf }); pack.meshes.push(shape(s, c.like, c.name.replace('laid', 'slab of'), mid));
}
for (const { thing, long, seen } of later) { if (seen <= SLIM) { thing.gone = own(endOf(seen) + long / 2); thing.thin = thing.gone * .8; } else { delete thing.gone; delete thing.thin; delete thing.far; delete thing.rounder; } }

// What was there keeps the rest of its pieces, and where it ends.
const cut = new Map<Thing, Piece[]>(); for (const q of pieces) if (out.has(q)) cut.set(q.thing, []); for (const q of pieces) if (!out.has(q)) cut.get(q.thing)?.push(q);
const none = new Set<Thing>(); let left = 0;
for (const [i, rest] of cut) {
  if (!rest.length) { none.add(i); continue; }
  const m = empty(i); for (const q of rest) addPiece(m, q); left += m.idx.length / 3;
  // Its middle stays where it was, so that its distance is the same.
  const x = file.f32(i.xf, 12), mid = [x[3]!, x[7]!, x[11]!]; pack.meshes.push(shape(m, i, pack.meshes[i.mesh]!.name, mid)); i.mesh = pack.meshes.length - 1; i.xf = place(mid);
}
const at = new Map<number, number>(), kept = pack.instances.filter((i, k) => !none.has(i) && at.set(k, at.size));
for (const c of pack.colliders) if (c.instances !== undefined) { const now = at.get(c.instances); if (now === undefined) throw new Error('something solid would go'); c.instances = now; }
pack.instances = [...kept, ...fresh];
const worn = new Set([...pack.instances.map((i) => i.mesh), ...solid]), number = new Map<number, number>(); for (const f of pack.fields) for (const k of f.meshes) worn.add(k);
pack.meshes = pack.meshes.filter((_, k) => worn.has(k) && number.set(k, number.size)); for (const i of pack.instances) i.mesh = number.get(i.mesh)!; for (const c of pack.colliders) c.mesh = number.get(c.mesh)!; for (const f of pack.fields) f.meshes = f.meshes.map((k) => number.get(k)!);

console.log(`${pieces.length} loose pieces looked at; ${counts.large} finished things over ${LONG} m: ${counts.slabs} get a slab, ${counts.kept} never end, ${counts.pieces} pieces in all, ${counts.thick} of them too thick for their slab; ${later.length} shapes that stand many times or are solid never end either`);
console.log(`triangles: ${sums.fine} fine ones that go, ${sums.slab} in slabs that stay, ${sums.kept} that never end, ${sums.slim} in slim ones that end late, ${specks} slabs with specks at their corners, ${sums_.flush.toFixed(1)} m2 of slab still in one plane with something that stays, ${left} left in the blocks they came from; ${fresh.length} new shapes, ${none.size} blocks gone, ${pack.instances.length} things and ${pack.meshes.length} shapes in all`);
if (told) writeFileSync(told, JSON.stringify({ list, later: later.map(({ thing, long }) => ({ name: thing.xf.n > 1 ? `copies, ${thing.xf.n}` : 'solid itself', long: +long.toFixed(1), now: 'stays' })) }));

// Written as it was, with the new data behind.
const source = openSync(from, 'r'), head = Buffer.alloc(16); readSync(source, head, 0, 16, 0); const start = Math.ceil((16 + head.readUInt32LE(8)) / 16) * 16, size = statSync(from).size - start, behind = Math.ceil(size / 16) * 16;
const settle = (o: unknown): void => { if (Array.isArray(o)) { if (typeof o[0] === 'object') o.forEach(settle); return; } if (o && typeof o === 'object') { const r = o as Partial<Ref>; if (typeof r.at === 'number' && typeof r.n === 'number') { if (r.at < 0) r.at = behind - 1 - r.at; return; } Object.values(o).forEach(settle); } };
settle(pack.meshes); settle(pack.instances);
const text = Buffer.from(JSON.stringify(pack)), first = Buffer.alloc(Math.ceil((16 + text.length) / 16) * 16); first.write('WSPACK1\n', 'latin1'); first.writeUInt32LE(text.length, 8); text.copy(first, 16);
const into = openSync(to, 'w'), write = (b: Buffer): void => { for (let done = 0; done < b.length;) done += writeSync(into, b, done); }; write(first);
for (let o = 0; o < size;) { const b = Buffer.alloc(Math.min(64 << 20, size - o)), got = readSync(source, b, 0, b.length, start + o); if (!got) throw new Error(`${from} ends too early`); write(b.subarray(0, got)); o += got; }
write(Buffer.alloc(behind - size)); for (const b of made) write(b); closeSync(into);
