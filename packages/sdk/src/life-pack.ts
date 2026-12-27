// Packs the bodies and movements of a `.wslife` for the way to the browser. `crates/format/src/life/body.rs` reads it: whoever
// changes one changes both, and the version. Each number is guessed from what the reader knows by then, and only how
// far off the guess was is written, a byte plane at a time, so that zstd finds little else than zeros.
import { constants, zstdCompressSync } from 'node:zlib';
import type { Corners, Move } from './life.ts';

type Shape = { readonly levels: Uint32Array[] };

export const zip = (b: Uint8Array): Uint8Array => zstdCompressSync(b, { params: { [constants.ZSTD_c_compressionLevel]: 19, [constants.ZSTD_c_contentSizeFlag]: 1 } });
/** Metres of one step of a place, of a bone's shift, and one step of a bone's turn. */
export const STEP = 1 / 4096, SHIFT = 1 / 4096, TURN = 1 / 8192;
/** How often a picture may repeat in each way: a corner's place in it is a short number over this, less a half of it. */
export const UV = 1 / 4096;
/** So many triangles back, one that shares an edge is looked for. */
const BACK = 12;

/** Numbers of up to 32 bits, a plane for each byte. Small ones of either sign come out small. */
class Plane {
  readonly #n: number[] = [];
  put(v: number): void { this.#n.push((v << 1) ^ (v >> 31)); }
  get length(): number { return this.#n.length; }
  bytes(): Uint8Array {
    const n = this.#n, wide = n.some((v) => v >>> 16) ? 4 : n.some((v) => v >>> 8) ? 2 : 1, b = new Uint8Array(8 + n.length * wide), h = new DataView(b.buffer);
    h.setUint32(0, n.length, true); h.setUint32(4, wide, true);
    for (let k = 0; k < wide; k++) for (let i = 0; i < n.length; i++) b[8 + k * n.length + i] = (n[i]! >>> (k * 8)) & 255;
    return b;
  }
}
/** What is written, in this order. */
const PLANES = ['counts', 'corner', 'place', 'x', 'y', 'z', 'bone', 'weight', 'uvs', 'normal', 'red', 'green', 'blue', 'shade', 'stuff', 'kind', 'runs', 'turn', 'shift'] as const;
type Planes = Record<(typeof PLANES)[number], Plane>;

export interface Packed { bytes: Uint8Array; /** Bytes of it before zstd. */ long: number; /** Which of the lists each of them is. */ lists: Map<Uint32Array, number>; said: string }

/** Normals on eight faces, as the shader reads them, in steps of 1/127. */
export function octa(x: number, y: number, z: number): [number, number] {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= l; y /= l;
  if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
  return [Math.round(x * 127), Math.round(y * 127)];
}

/** Triangles so that each shares an edge with one shortly before it, wherever there is one. */
function walked(triangles: number[][], placeOf: Int32Array): number[][] {
  const edges = new Map<number, number[]>(), key = (a: number, b: number): number => { const [p, q] = [placeOf[a]!, placeOf[b]!]; return p < q ? p * 4194304 + q : q * 4194304 + p; };
  triangles.forEach((t, i) => { for (let k = 0; k < 3; k++) { const e = key(t[k]!, t[(k + 1) % 3]!), l = edges.get(e); if (l) l.push(i); else edges.set(e, [i]); } });
  const done = new Uint8Array(triangles.length), out: number[][] = []; let next = 0;
  const line: number[] = [];
  while (out.length < triangles.length) {
    let i = -1;
    while (line.length && i < 0) { const c = line.pop()!; if (!done[c]) i = c; }
    if (i < 0) { while (done[next]) next++; i = next; }
    done[i] = 1; const t = triangles[i]!; out.push(t);
    for (let k = 2; k >= 0; k--) for (const o of edges.get(key(t[k]!, t[(k + 1) % 3]!))!) if (!done[o]) line.push(o);
  }
  return out;
}

/** Bodies that share corners belong together, and nobody else's corners are theirs, even if they are the same: a list counts its corners with
 *  short numbers. The coarse levels look into corners of their own for the same reason. Gives every corner's family, and which corner it was. */
function families(shapes: Shape[], levels: number, many: number): { lists: Uint32Array[]; as: Map<Uint32Array, Uint32Array>; was: number[]; family: number[] } {
  const halves = [0, 1].map((h) => [...new Set(shapes.flatMap((s) => Array.from({ length: levels }, (_, k) => k).filter((k) => k >> 1 === h).map((k) => s.levels[Math.min(k, s.levels.length - 1)]!)))]), had = new Set<Uint32Array>();
  const lists: Uint32Array[] = [], as = new Map<Uint32Array, Uint32Array>(), was: number[] = [], family: number[] = [];
  halves.forEach((half, h) => {
    const up = Int32Array.from({ length: many }, (_, i) => i), top = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; }, number = new Map<number, number>();
    const own = half.filter((l) => !had.has(l)); for (const l of own) { had.add(l); for (const v of l) up[top(v)] = top(l[0]!); }
    for (const l of own) { lists.push(l); as.set(l, l.map((v) => { let n = number.get(v); if (n === undefined) { number.set(v, n = was.length); was.push(v); family.push(top(v) * 2 + h); } return n; })); }
  });
  return { lists, as, was, family };
}

export function pack(all: Corners, shapes: Shape[], levels: number, moves: (Move & { bones: number })[]): Packed {
  const { lists, as, was, family } = families(shapes, levels, all.kind.length), take = <T extends Float32Array | Uint8Array | Uint16Array>(a: T, w: number): T => { const o = new (a.constructor as new (n: number) => T)(was.length * w); was.forEach((v, i) => o.set(a.subarray(v * w, (v + 1) * w), i * w)); return o; };
  const c: Corners = { position: take(all.position, 3), normal: take(all.normal, 3), uv: take(all.uv, 2), bones: take(all.bones, 4), weights: take(all.weights, 4), colour: take(all.colour, 4), stuff: take(all.stuff, 3), kind: take(all.kind, 1) };
  const p = Object.fromEntries(PLANES.map((n) => [n, new Plane()])) as Planes, N = c.kind.length;

  // ---- corners that are the same to the eye are one
  const low = [0, 1, 2].map((k) => { let v = Infinity; for (let i = k; i < N * 3; i += 3) v = Math.min(v, c.position[i]!); return Math.floor(v / STEP) * STEP; });
  const at = new Int32Array(N * 3), uv = new Int32Array(N * 2), normal = new Int32Array(N * 2), colour = new Int32Array(N * 4), stuff = new Int32Array(N * 3), weights = new Int32Array(N * 4), bone = new Int32Array(N * 4), kind = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < 3; k++) { const v = Math.round((c.position[i * 3 + k]! - low[k]!) / STEP); if (v > 65535) throw new Error('A body is larger than its places can say'); at[i * 3 + k] = v; stuff[i * 3 + k] = Math.round(Math.min(1, Math.max(0, c.stuff[i * 3 + k]!)) * 255); }
    if (c.kind[i]! & 1) for (let k = 0; k < 2; k++) uv[i * 2 + k] = Math.round(c.uv[i * 2 + k]! / UV);
    [normal[i * 2], normal[i * 2 + 1]] = octa(c.normal[i * 3]!, c.normal[i * 3 + 1]!, c.normal[i * 3 + 2]!);
    for (let k = 0; k < 4; k++) colour[i * 4 + k] = Math.round(Math.min(1, Math.max(0, c.colour[i * 4 + k]!)) * 255);
    const all = [0, 1, 2, 3].map((k) => [Math.round(c.weights[i * 4 + k]! * 255), c.bones[i * 4 + k]!] as [number, number]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    all[0]![0] += 255 - all.reduce((s, w) => s + w[0], 0);
    all.forEach(([w, b], k) => { weights[i * 4 + k] = w; bone[i * 4 + k] = w ? b : 0; });
    if (c.kind[i]! > 0x7fff) throw new Error('A corner\'s kind has 15 bits'); kind[i] = c.kind[i]!;
  }
  const same = new Map<string, number>(), places = new Map<string, number>(), first: number[] = [], one = new Int32Array(N), placeOf = new Int32Array(N);
  const few = (a: Int32Array, i: number, w: number): string => { let s = ''; for (let k = 0; k < w; k++) s += String.fromCharCode(a[i * w + k]! & 0xffff); return s; };
  for (let i = 0; i < N; i++) {
    const place = few(at, i, 3) + few(bone, i, 4) + few(weights, i, 4), all = place + few(uv, i, 2) + few(normal, i, 2) + few(colour, i, 4) + few(stuff, i, 3) + String.fromCharCode(kind[i]!) + family[i];
    let q = places.get(place); if (q === undefined) places.set(place, q = places.size); placeOf[i] = q;
    let o = same.get(all); if (o === undefined) { same.set(all, o = i); first.push(i); } one[i] = o;
  }

  // ---- each triangle once, those together that the same lists want
  const known = new Map<string, number>(), triangles: number[][] = [], wanted: number[][] = [];
  lists.forEach((list, n) => { const l = as.get(list)!; for (let i = 0; i < l.length; i += 3) {
    let t = [one[l[i]!]!, one[l[i + 1]!]!, one[l[i + 2]!]!]; const [a, b, d] = t.map((v) => placeOf[v]!); if (a === b || b === d || d === a) continue;
    const least = t.indexOf(Math.min(...t)); t = [t[least]!, t[(least + 1) % 3]!, t[(least + 2) % 3]!];
    const key = t.join(); let k = known.get(key); if (k === undefined) { known.set(key, k = triangles.length); triangles.push(t); wanted.push([]); }
    if (wanted[k]!.at(-1) !== n) wanted[k]!.push(n);
  } });
  const groups = new Map<string, number[][]>(); triangles.forEach((t, i) => { const k = wanted[i]!.join(), g = groups.get(k); if (g) g.push(t); else groups.set(k, [t]); });
  // Groups in the order in which the lists first want them: a list is then few runs, and its corners lie together.
  const runs: [number, number][][] = lists.map(() => []), ordered: number[][] = [];
  for (const [k, g] of groups) {
    const from = ordered.length; ordered.push(...walked(g, placeOf));
    for (const n of k.split(',').map(Number)) { const r = runs[n]!, end = r.at(-1); if (end && end[0] + end[1] === from) end[1] += g.length; else r.push([from, g.length]); }
  }

  // ---- triangles, and with each corner that is new what it is like
  const number = new Int32Array(N).fill(-1), seat = new Int32Array(places.size).fill(-1), seen: number[] = []; let seats = 0;
  const X = new Int32Array(places.size * 3), last: number[][] = [], q = (v: number): number => placeOf[v]!;
  for (const t of ordered) {
    // Which triangle shortly before has two of these places, and what is opposite.
    const fresh = t.map((v) => number[v]! < 0), was: number[] = [];
    t.forEach((v, k) => {
      if (!fresh[k]) { p.corner.put(seen.length - number[v]!); was.push(v); return; }
      if (number[v]! >= 0) { p.corner.put(seen.length - number[v]!); was.push(v); return; }
      p.corner.put(0); number[v] = seen.length;
      const near = was.at(-1) ?? seen.at(-1);
      if (seat[q(v)]! >= 0) p.place.put(seats - seat[q(v)]!);
      else {
        p.place.put(0); seat[q(v)] = seats++;
        const [a, b] = was; let guess = near === undefined ? [0, 0, 0] : [0, 1, 2].map((i) => X[q(near) * 3 + i]!);
        if (a !== undefined && b !== undefined) {
          guess = [0, 1, 2].map((i) => (X[q(a) * 3 + i]! + X[q(b) * 3 + i]!) >> 1);
          for (let n = last.length - 1; n >= 0; n--) { const l = last[n]!; if (!l.includes(q(a)) || !l.includes(q(b))) continue; const d = l.find((o) => o !== q(a) && o !== q(b))!; guess = [0, 1, 2].map((i) => X[q(a) * 3 + i]! + X[q(b) * 3 + i]! - X[d * 3 + i]!); break; }
        }
        [p.x, p.y, p.z].forEach((to, i) => { const own = at[v * 3 + i]!; X[q(v) * 3 + i] = own; to.put(own - guess[i]!); });
        for (let i = 0; i < 4; i++) { p.bone.put(bone[v * 4 + i]! - (near === undefined ? 0 : bone[near * 4 + i]!)); if (i) p.weight.put(weights[v * 4 + i]! - (near === undefined ? 0 : weights[near * 4 + i]!)); }
      }
      const by = (to: Plane, a: Int32Array, w: number, i: number): void => to.put(a[v * w + i]! - (near === undefined ? 0 : a[near * w + i]!));
      p.kind.put(near !== undefined && kind[near] === kind[v] ? 0 : kind[v]! + 1);
      if (kind[v]! & 1) { by(p.uvs, uv, 2, 0); by(p.uvs, uv, 2, 1); }
      [p.red, p.green, p.blue, p.shade].forEach((to, i) => by(to, colour, 4, i)); for (let i = 0; i < 3; i++) by(p.stuff, stuff, 3, i);
      seen.push(v); was.push(v);
    });
    last.push(t.map(q)); if (last.length > BACK) last.shift();
  }

  // ---- normals: guessed as the mean of the faces round a corner
  const sum = new Float64Array(N * 3);
  for (const t of ordered) {
    const [a, b, d] = t.map((v) => [0, 1, 2].map((k) => at[v * 3 + k]!)) as [number[], number[], number[]], u = b.map((v, k) => v - a[k]!), w = d.map((v, k) => v - a[k]!);
    const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!]; for (const v of t) for (let k = 0; k < 3; k++) sum[v * 3 + k]! += n[k]!;
  }
  for (const v of seen) { const g = octa(sum[v * 3]!, sum[v * 3 + 1]!, sum[v * 3 + 2]!); for (let k = 0; k < 2; k++) p.normal.put(((normal[v * 2 + k]! - g[k]! + 128) & 255) - 128); }

  // ---- lists as runs of triangles
  const order = new Map(lists.map((l, i) => [l, i]));
  for (const r of runs) { p.runs.put(r.length); let end = 0; for (const [from, n] of r) { p.runs.put(from - end); p.runs.put(n); end = from + n; } }

  // ---- movements: a turn and a shift for each bone, each against the moment before
  let off = 0;
  for (const { bones, ...m } of moves) {
    const were: Int32Array[] = [new Int32Array(bones * 7), new Int32Array(bones * 7)];
    m.moments.forEach((s, n) => {
      if (s.length !== bones * 12) throw new Error(`${m.name}: a moment has ${s.length} numbers for ${bones} bones`);
      const now = new Int32Array(bones * 7);
      for (let b = 0; b < bones; b++) {
        const o = b * 12, r = [0, 1, 2].map((i) => [s[o + i * 4]!, s[o + i * 4 + 1]!, s[o + i * 4 + 2]!]), size = Math.cbrt(r[0]![0]! * (r[1]![1]! * r[2]![2]! - r[1]![2]! * r[2]![1]!) - r[0]![1]! * (r[1]![0]! * r[2]![2]! - r[1]![2]! * r[2]![0]!) + r[0]![2]! * (r[1]![0]! * r[2]![1]! - r[1]![1]! * r[2]![0]!));
        const R = r.map((l) => l.map((v) => (size ? v / size : 0))), T = [1 + R[0]![0]! + R[1]![1]! + R[2]![2]!, 1 + R[0]![0]! - R[1]![1]! - R[2]![2]!, 1 - R[0]![0]! + R[1]![1]! - R[2]![2]!, 1 - R[0]![0]! - R[1]![1]! + R[2]![2]!], k = T.indexOf(Math.max(...T)), h = 2 * Math.sqrt(T[k]!);
        const d = [R[2]![1]! - R[1]![2]!, R[0]![2]! - R[2]![0]!, R[1]![0]! - R[0]![1]!], e = [R[0]![1]! + R[1]![0]!, R[0]![2]! + R[2]![0]!, R[1]![2]! + R[2]![1]!];
        let turn = !size ? [0, 0, 0, 1] : k === 0 ? [d[0]! / h, d[1]! / h, d[2]! / h, h / 4] : k === 1 ? [h / 4, e[0]! / h, e[1]! / h, d[0]! / h] : k === 2 ? [e[0]! / h, h / 4, e[2]! / h, d[1]! / h] : [e[1]! / h, e[2]! / h, h / 4, d[2]! / h];
        // The size goes with the turn: a turn of length 1 makes nothing larger. Of the two turns that are the same, the one nearer to the last.
        const root = Math.sqrt(size), w = were[0]!; turn = turn.map((v) => v * root); if (turn.reduce((a, v, i) => a + v * (n ? w[b * 7 + i]! : i === 3 ? 1 : 0), 0) < 0) turn = turn.map((v) => -v);
        for (let i = 0; i < 4; i++) now[b * 7 + i] = Math.round(turn[i]! / TURN); for (let i = 0; i < 3; i++) now[b * 7 + 4 + i] = Math.round(s[o + i * 4 + 3]! / SHIFT);
        const back = unturned(now, b * 7); for (let i = 0; i < 12; i++) off = Math.max(off, Math.abs(back[i]! - s[o + i]!));
      }
      const [w, v] = were as [Int32Array, Int32Array]; for (let i = 0; i < now.length; i++) (i % 7 < 4 ? p.turn : p.shift).put(now[i]! - (n > 1 ? 2 * w[i]! - v[i]! : n ? w[i]! : 0)); were[1] = w; were[0] = now;
    });
  }

  [ordered.length, seen.length, seats, lists.length, moves.reduce((k, m) => k + m.moments.length, 0)].forEach((v) => p.counts.put(v));
  const raw = PLANES.map((n) => p[n].bytes());
  const whole = new Uint8Array(raw.reduce((k, b) => k + b.length, 12)); let to = 12; low.forEach((v, k) => new DataView(whole.buffer).setFloat32(k * 4, v, true)); for (const b of raw) { whole.set(b, to); to += b.length; }
  const said = `${N} corners are ${seen.length}, on ${seats} places; ${lists.reduce((k, l) => k + l.length / 3, 0)} triangles in lists are ${ordered.length}, in ${runs.reduce((k, r) => k + r.length, 0)} runs; a bone is off by ${off.toFixed(5)} at most\n    ${PLANES.map((n, i) => `${n} ${(zip(raw[i]!).length / 1000).toFixed(0)}`).join(', ')} kB`;
  return { bytes: zip(whole), long: whole.length, lists: order, said };
}

/** Three rows of four from a turn with its size, and a shift: what the reader does. */
function unturned(n: Int32Array, o: number): number[] {
  const [x, y, z, w] = [0, 1, 2, 3].map((k) => n[o + k]! * TURN) as [number, number, number, number], t = (k: number): number => n[o + 4 + k]! * SHIFT;
  return [w * w + x * x - y * y - z * z, 2 * (x * y - w * z), 2 * (x * z + w * y), t(0), 2 * (x * y + w * z), w * w - x * x + y * y - z * z, 2 * (y * z - w * x), t(1), 2 * (x * z - w * y), 2 * (y * z + w * x), w * w - x * x - y * y + z * z, t(2)];
}
