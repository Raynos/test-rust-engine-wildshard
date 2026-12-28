// What the room's own number makes of a thing on the plain fronts. The room draws every window, cage and balcony anew from its number: that picks which
// parts it has (its build), how long they are to the centimetre, and what it is painted with. Here all copies of a kind and size are drawn once and sorted by
// build. One or a few of each build are kept as forms, and every copy says which form it is, how wide, tall and deep, and what one or two paints it wears.
import { createHash } from 'node:crypto';
import type { Piece } from './dressed.ts';

/** paints that go by the copy and not with the form, at most; the share of a form's face such a paint must have */
const DYES = 2, WORTH = .04;
/** steps of 255 by which a paint may be off when it follows another one; corners whose place is compared */
const NEAR = 3, POINTS = 24;

export interface Look {
  /** the triangles and what they are made of: like ones are one build */
  build: string;
  triangles: number;
  /** min and max of all corners, m */
  box: Float32Array;
  /** where a new paint begins: 65,536 x the piece + the corner, and what it is, as 0xrrggbb */
  from: Uint32Array; paint: Uint32Array;
  /** some corners, as shares of the box */
  points: Float32Array;
}
export interface Sorted {
  /** the copies that are kept as forms */
  forms: number[];
  /** the form of each copy, by its place in `forms` */
  form: Uint8Array;
  /** Which of the paints a corner of a form wears: 0 its own, 1 and on: white, times the copy's */
  dyeOf(piece: number, corner: number): number;
  /** what the form wears there with the brightest of the copies' paints on, of 255 */
  paintOf(piece: number, corner: number): readonly number[];
  /** what each copy has of the brightest, by dye - 1: three shares each */
  share: Float32Array[];
}

export function lookOf(pieces: readonly Piece[]): Look {
  const h = createHash('md5'), box = new Float32Array([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]), from: number[] = [], paint: number[] = []; let triangles = 0, corners = 0;
  pieces.forEach((p, k) => {
    const g = p.geometry, ix = g.index!.array, P = g.getAttribute('position').array, n = P.length / 3, C = g.getAttribute('aTint')?.array, S = g.getAttribute('aSurf')?.array; triangles += ix.length / 3; corners += n;
    h.update(`${p.skin} ${n} `); h.update(new Uint8Array(ix.buffer, ix.byteOffset, ix.byteLength)); if (S) { const s = new Uint8Array(n * 2); for (let i = 0; i < n; i++) { s[i * 2] = S[i * 4]!; s[i * 2 + 1] = S[i * 4 + 2]! >> 4; } h.update(s); }
    for (let i = 0; i < P.length; i += 3) for (let a = 0; a < 3; a++) { box[a] = Math.min(box[a]!, P[i + a]!); box[a + 3] = Math.max(box[a + 3]!, P[i + a]!); }
    let was = -1; if (C) for (let i = 0; i < n; i++) { const c = C[i * 4]! << 16 | C[i * 4 + 1]! << 8 | C[i * 4 + 2]!; if (c !== was) { from.push(k * 65536 + i); paint.push(c); was = c; } }
  });
  const points = new Float32Array(POINTS * 3), all = pieces.map((p) => p.geometry.getAttribute('position').array);
  for (let q = 0; q < POINTS && corners; q++) { let i = Math.floor((q + .5) / POINTS * corners), k = 0; while (i >= all[k]!.length / 3) i -= all[k++]!.length / 3; for (let a = 0; a < 3; a++) points[q * 3 + a] = (all[k]![i * 3 + a]! - box[a]!) / Math.max(.03, box[a + 3]! - box[a]!); }
  return { build: h.digest('hex'), triangles, box, from: Uint32Array.from(from), paint: Uint32Array.from(paint), points };
}

const part = (c: number, a: number): number => c >> 16 - a * 8 & 255;

/** `area`: how much of the first copy's face lies at the corners from one to before another, numbered as in `Look.from`. `most`: forms at most. `at`: where each stands, m. */
export function sorted(looks: readonly Look[], area: (from: number, to: number) => number, most: number, at: (i: number) => readonly [number, number, number]): Sorted {
  // the stretches of corners that have one paint in every copy
  const starts = Uint32Array.from(new Set(looks.flatMap((l) => [...l.from]))).sort(), n = starts.length, m = looks.length, paints = new Uint32Array(n * m);
  looks.forEach((l, c) => { let k = 0; for (let s = 0; s < n; s++) { while (k + 1 < l.from.length && l.from[k + 1]! <= starts[s]!) k++; paints[c * n + s] = l.paint[k]!; } });
  const size = Float64Array.from(starts, (f, s) => area(f, starts[s + 1] ?? Infinity)), whole = size.reduce((a, b) => a + b, 0) || 1, dyeAt = new Uint8Array(n), bright = new Uint8Array(n * 3), share: Float32Array[] = [];
  const varies = [...starts.keys()].filter((s) => { for (let c = 1; c < m; c++) if (paints[c * n + s] !== paints[s]) return true; return false; });
  let left = varies; for (let d = 1; d <= DYES && left.length; d++) {
    // the paint that covers most, with all that is painted by it: a darker edge of the same paint goes with it
    const like = new Map<string, number[]>(); for (const s of left) { let k = ''; for (let c = 0; c < Math.min(m, 64); c++) k += `${paints[Math.floor(c * m / Math.min(m, 64)) * n + s]} `; const l = like.get(k); if (l) l.push(s); else like.set(k, [s]); }
    const lead = [...like.values()].sort((a, b) => b.reduce((v, s) => v + size[s]!, 0) - a.reduce((v, s) => v + size[s]!, 0))[0]![0]!, high = [0, 1, 2].map((a) => { let v = 1; for (let c = 0; c < m; c++) v = Math.max(v, part(paints[c * n + lead]!, a)); return v; }), of = new Float32Array(m * 3);
    for (let c = 0; c < m; c++) for (let a = 0; a < 3; a++) of[c * 3 + a] = part(paints[c * n + lead]!, a) / high[a]!;
    const goes = left.filter((s) => { for (let a = 0; a < 3; a++) { let v = 0, w = 0; for (let c = 0; c < m; c++) { v += part(paints[c * n + s]!, a) * of[c * 3 + a]!; w += of[c * 3 + a]! ** 2; } const own = v / Math.max(w, 1e-9); bright[s * 3 + a] = Math.min(255, Math.round(own)); for (let c = 0; c < m; c++) if (Math.abs(part(paints[c * n + s]!, a) - own * of[c * 3 + a]!) > NEAR) return false; } return true; });
    if (goes.reduce((v, s) => v + size[s]!, 0) < whole * WORTH) break;
    for (const s of goes) dyeAt[s] = d; share.push(of); const gone = new Set(goes); left = left.filter((s) => !gone.has(s));
  }
  // how unlike two copies are in what doesn't go by the copy: the other paints by the face they cover, and where the corners lie in the box
  const rest = left.filter((s) => size[s]! > whole * .002), unlike = (a: number, b: number): number => { let v = 0; for (const s of rest) { const p = paints[a * n + s]!, q = paints[b * n + s]!; if (p !== q) v += size[s]! / whole * (Math.abs(part(p, 0) - part(q, 0)) + Math.abs(part(p, 1) - part(q, 1)) + Math.abs(part(p, 2) - part(q, 2))) / 128; } const P = looks[a]!.points, Q = looks[b]!.points; let w = 0; for (let i = 0; i < P.length; i++) w += Math.abs(P[i]! - Q[i]!); return v + w / P.length * 2; };
  // the first form is the copy that is most like the others, each next one the copy least like all before it
  const some = Array.from({ length: Math.min(m, 40) }, (_, k) => Math.floor((k + .5) * m / Math.min(m, 40))), sum = some.map((a) => some.reduce((v, b) => v + unlike(a, b), 0)), forms = [some[sum.indexOf(Math.min(...sum))]!], off = Float32Array.from({ length: m }, (_, c) => unlike(c, forms[0]!));
  while (forms.length < most) { let far = 0; for (let c = 1; c < m; c++) if (off[c]! > off[far]!) far = c; if (off[far]! < .03) break; forms.push(far); for (let c = 0; c < m; c++) off[c] = Math.min(off[c]!, unlike(c, far)); }
  // each takes the form most like it, unless one just beside it has that
  const form = new Uint8Array(m), stands = new Map<string, number[]>(), cell = (p: readonly number[], x = 0, y = 0, z = 0): string => `${Math.floor(p[0]! / 4) + x} ${Math.floor(p[1]! / 4) + y} ${Math.floor(p[2]! / 4) + z}`;
  for (let c = 0; c < m; c++) {
    const p = at(c), cost = forms.map((f) => unlike(c, f)); if (forms.length > 1) for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const o of stands.get(cell(p, x, y, z)) ?? []) { const q = at(o); if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 4) cost[form[o]!]! += .08; }
    form[c] = cost.indexOf(Math.min(...cost)); const k = cell(p), l = stands.get(k); if (l) l.push(c); else stands.set(k, [c]);
  }
  const last = (key: number): number => { let lo = 0, hi = n; while (lo < hi) { const mid = lo + hi >> 1; if (starts[mid]! <= key) lo = mid + 1; else hi = mid; } return lo - 1; };
  const at_ = (piece: number, corner: number): number => { const s = last(piece * 65536 + corner); return s < 0 || starts[s]! >> 16 !== piece ? -1 : s; };
  return { forms, form, share, dyeOf: (piece, corner) => { const s = at_(piece, corner); return s < 0 ? 0 : dyeAt[s]!; }, paintOf: (piece, corner) => { const s = at_(piece, corner); return bright.subarray(s * 3, s * 3 + 3) as unknown as number[]; } };
}
