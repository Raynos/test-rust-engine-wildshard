// The windrider's colours, as a picture. Their game has none: a shader works out linen, leather, hair and brass from a
// few numbers a corner. This does the same sums once, for each point of a picture that is laid over them.
//
// Their body is made of some 1,700 pieces. Most of the surface is grids, woven by the game's `patch()`, and each lies in
// the picture as a rectangle. Small pieces of one colour, such as studs and stitches, share a spot of that colour.
import type { BufferAttribute, BufferGeometry, DataTexture } from 'three';
import { Vector3 } from 'three';
import type { Pixels } from '@engine2/sdk/png';

/** The game's names for its surfaces (its shape.ts and meshBuilder.ts). */
const CLOTH = 16, SKIN = 17, HAIR = 18, EYE = 19, LEATHER = 20, LIP = 21, CORNEA = 22, LENS = 23, SCARF = 29, METAL = 7;
/** Points of the picture round each rectangle, for the smaller copies of the picture, and the size of a spot. */
const ROUND = 2, SPOT = 6;
/** Square metres from which even a piece of one colour gets a rectangle: hide and linen have a pattern. */
const PLAIN = 0.0006;
/** Metres of them that one point covers, before all of it is made to fit. */
const FINE: Record<number, number> = { [EYE]: 0.0004, [CORNEA]: 0.00025, [LIP]: 0.0004, [SKIN]: 0.0011, [HAIR]: 0.0019, [SCARF]: 0.0011, [LENS]: 0.0008 }, ELSE = 0.0015, FACE = 0.0006;

type Four = [number, number, number, number];
type Three = [number, number, number];
/** A piece of the mesh. As a grid it has `wide` corners in a row, and goes `round` if the last one is sewn to the first. */
export interface Piece { corners: number[]; triangles: number[]; wide: number; round: boolean; area: number; kind: number }
export interface Painted {
  picture: Pixels;
  /** Corners as they are now: the game's number of each, and its place in the picture. */
  from: number[]; uv: number[]; index: number[]; piece: number[];
  /** The middle of a white spot that takes paint. */
  white: [number, number];
  /** Metres that a point covers on their coat. */
  fine: number;
}

const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v)), mix = (a: number, b: number, t: number): number => a + (b - a) * t, fract = (v: number): number => v - Math.floor(v);
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const blend = (a: Three, b: readonly number[], t: number): Three => [mix(a[0], b[0]!, t), mix(a[1], b[1]!, t), mix(a[2], b[2]!, t)];

/** The mesh in pieces that hang together. */
export function pieces(g: BufferGeometry): Piece[] {
  const n = g.getAttribute('position').count, index = g.index!.array, up = Array.from({ length: n }, (_, i) => i);
  const top = (i: number): number => { while (up[i] !== i) { up[i] = up[up[i]!]!; i = up[i]!; } return i; };
  for (let t = 0; t < index.length; t += 3) for (let k = 1; k < 3; k++) up[top(index[t + k]!)] = top(index[t]!);
  const all = new Map<number, Piece>(), mat = g.getAttribute('aMat'), p = [new Vector3(), new Vector3(), new Vector3()] as const, at = g.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < n; i++) { const r = top(i); let piece = all.get(r); if (!piece) all.set(r, piece = { corners: [], triangles: [], wide: 0, round: false, area: 0, kind: Math.round(mat.getX(i) * 255) }); piece.corners.push(i); }
  for (let t = 0; t < index.length; t += 3) {
    const piece = all.get(top(index[t]!))!;
    p.forEach((v, k) => v.fromBufferAttribute(at, index[t + k]!));
    piece.triangles.push(t);
    piece.area += p[1].sub(p[0]).cross(p[2].sub(p[0])).length() / 2;
  }
  for (const piece of all.values()) {
    const { corners, triangles } = piece, first = corners[0]!, many = corners.length;
    if (!triangles.length || corners[many - 1]! - first !== many - 1) continue;
    // Its first two triangles lie between corner 0, its neighbour, and the row above.
    const seen = [0, 1, 2].map((k) => index[triangles[0]! + k]! - first), wide = Math.max(...seen), high = many / wide - 1;
    if (!seen.includes(0) || !seen.includes(1) || !Number.isInteger(high) || high < 1) continue;
    if (triangles.length === 2 * high * (wide - 1)) piece.wide = wide;
    else if (triangles.length === 2 * high * wide) { piece.wide = wide; piece.round = true; }
  }
  return [...all.values()].filter((o) => o.triangles.length);
}

/** The game's plate of noise, with smaller copies, so that what is finer than a point of our picture evens out. */
class Plate {
  readonly #levels: { size: number; data: Float32Array }[] = [];
  constructor(plate: DataTexture) {
    let size = plate.image.width, data = Float32Array.from(plate.image.data as Uint8Array, (v) => v / 255);
    for (;;) {
      this.#levels.push({ size, data });
      if (size === 1) return;
      const half = size / 2, less = new Float32Array(half * half * 4);
      for (let y = 0; y < half; y++) for (let x = 0; x < half; x++) for (let k = 0; k < 4; k++) less[(y * half + x) * 4 + k] = (data[(y * 2 * size + x * 2) * 4 + k]! + data[(y * 2 * size + x * 2 + 1) * 4 + k]! + data[((y * 2 + 1) * size + x * 2) * 4 + k]! + data[((y * 2 + 1) * size + x * 2 + 1) * 4 + k]!) / 4;
      size = half; data = less;
    }
  }
  /** `wide`: how much of the plate one point covers. */
  at(u: number, v: number, wide: number): Four {
    const level = clamp(Math.log2(wide * this.#levels[0]!.size), 0, this.#levels.length - 1), low = Math.floor(level), a = this.#one(low, u, v);
    if (level === low) return a;
    const b = this.#one(low + 1, u, v), t = level - low;
    return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t)];
  }
  #one(level: number, u: number, v: number): Four {
    const { size, data } = this.#levels[level]!, x = fract(u) * size - 0.5, y = fract(v) * size - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), s = x - x0, t = y - y0, wrap = (i: number): number => (i + size) % size;
    const a = (wrap(y0) * size + wrap(x0)) * 4, b = (wrap(y0) * size + wrap(x0 + 1)) * 4, c = (wrap(y0 + 1) * size + wrap(x0)) * 4, d = (wrap(y0 + 1) * size + wrap(x0 + 1)) * 4;
    const one = (k: number): number => mix(mix(data[a + k]!, data[b + k]!, s), mix(data[c + k]!, data[d + k]!, s), t);
    return [one(0), one(1), one(2), one(3)];
  }
}

const hash = (x: number, y: number, z: number): number => { let a = fract(x * 0.1031), b = fract(y * 0.1031), c = fract(z * 0.1031); const d = a * (c + 31.32) + b * (b + 31.32) + c * (a + 31.32); a += d; b += d; c += d; return fract((a + b) * c); };
/** `vnoise3` of the game's shared.ts. */
function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), e = (v: number): number => v * v * (3 - 2 * v), u = e(x - i), v = e(y - j), w = e(z - k);
  const flat = (l: number): number => mix(mix(hash(i, j, l), hash(i + 1, j, l), u), mix(hash(i, j + 1, l), hash(i + 1, j + 1, l), u), v);
  return mix(flat(k), flat(k + 1), w);
}
/** The scarf's embroidery: the ribbon of the game's needlework.ts. `u` across and `v` along it, `aa` as there. */
function ribbon(dye: Three, u: number, v: number, aa: number, yarn: number): Three {
  const stitch = (d: number, band: number): number => 1 - smooth(band - aa, band + aa, Math.abs(d)), x = Math.abs(u - 0.5), wide = 0.167;
  const fine = 1 - smooth(0.002, 0.011, aa), body = 1 - smooth(0.018, 0.055, aa), seam = Math.min((0.5 - x) * wide, 1 - v), border = 0.005;
  const threads = 1 - smooth(border - aa, border + aa, seam), piping = stitch(seam, 0.002), inner = stitch(seam - border * 2.25, 0.00185);
  const brass: Three = [0.96, 0.54, 0.172], lit: Three = [1, 0.792, 0.423], dark: Three = [0.048, 0.017, 0.043], teal: Three = [0.04, 0.356, 0.387];
  const zig = v - 0.86 + x * 0.121, hem = stitch(zig, 0.018) + stitch(zig + 0.046, 0.003) * fine, gem = Math.abs(v - 0.719) * 0.68 + x * wide, wire = stitch(gem - 0.035, 0.0045), diamond = 1 - smooth(0.018 - aa, 0.018 + aa, gem);
  const tail = stitch(x * wide, 0.0017) * (1 - smooth(0.664, 0.679, v)) * smooth(0.38, 0.615, v), star = stitch(Math.abs(v - 0.578) * 0.56 + x * 0.167, 0.01), gilded = clamp(hem + wire + star + diamond + tail * fine);
  let ink = blend(dye, [0, 1, 2].map((k) => dye[k]! * 0.55 + 0.45 * dark[k]!), 1 - smooth(0.021, 0.027, Math.abs(zig - 0.009)));
  ink = blend(ink, teal, 1 - smooth(0.031 - aa, 0.031 + aa, gem));
  ink = blend(ink, blend(brass, lit, clamp(wire + diamond)), gilded);
  ink = blend(ink, brass, 0.76 * stitch(v - 0.943, 0.009));
  ink = blend(ink, blend(dark, brass, piping), threads);
  ink = blend(ink, lit, 0.74 * inner * fine);
  return blend(dye, ink.map((c) => c * (0.94 + 0.15 * yarn)), body);
}

/** Their goggles: dark glass with clouds over a band of evening light, as the game mirrors them to someone who stands before them. */
function glass(own: Three, n: Vector3): Three {
  const to = new Vector3(0, 0.1, 1).normalize(), nv = clamp(n.dot(to)), r = n.clone().multiplyScalar(2 * n.dot(to)).sub(to), shine = 0.3 + 0.7 * (1 - nv) ** 3;
  const horizon = 1 - smooth(0.012, 0.07, Math.abs(r.y - 0.16)), cloud = smooth(0.37, 0.59, noise(r.x * 3.2 + 0.44, r.y * 3.2 + 0.44, r.z * 3.2 + 0.44)) * smooth(0.13, 0.22, r.y), sky = blend([0.025, 0.057, 0.095], [0.15, 0.57, 0.88], smooth(-0.1, 0.85, r.y)), extra = [[0.46, 1.05], [0.64, 0.51], [0.66, 0.275]] as const;
  return [0, 1, 2].map((k) => own[k]! * 0.31 + (sky[k]! + extra[k]![0] * cloud + extra[k]![1] * horizon) * shine * 1.7) as Three;
}

/** What the game's shader takes for the colour of a point at rest, as light. `tint` is the corner's, with how open it lies. */
function colourAt(plate: Plate, kind: number, p: Vector3, n: Vector3, tint: Four, across: number, along: number, size: number, aa: number): Three {
  const k = kind >> 5, finish = kind & 31, [x, y, z] = [p.x, p.y, p.z], ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
  let c: Three = [clamp(tint[0]) ** 2.2, clamp(tint[1]) ** 2.2, clamp(tint[2]) ** 2.2];
  const by = (v: number): void => { c = [c[0] * v, c[1] * v, c[2] * v]; }, wide = size * 0.37;
  const [fx, fy] = k === 0 && finish === SCARF ? [across * 0.13, along * 0.86] : ay > Math.max(ax, az) ? [x, z] : ax > az ? [z, y] : [x, y];
  const detail = plate.at(fx * 0.37, fy * 0.37, wide);
  if (k === 0 && (finish === CLOTH || finish === SCARF)) {
    if (finish === SCARF) c = ribbon(c, across, along, aa, detail[0]);
    const seen = 1 - smooth(0.2, 0.49, size * 246), thread = (v: number): number => Math.sin(6.283185 * (v * 246 + detail[0] * 0.24)) * seen;
    by(1 + (detail[1] * 0.48 + detail[3] * 0.52 - 0.5) * 0.36 + 0.055 * thread(fx) + 0.045 * thread(fy));
  } else if (k === 0 && (finish === SKIN || finish === LIP)) by(1 + 0.067 * (plate.at(fx * 2.1, fy * 2.1, size * 2.1)[1] - 0.5) + 0.058 * (plate.at(fx * 0.62 + 0.08, fy * 0.62 + 0.08, size * 0.62)[0] - 0.5));
  else if (k === 0 && finish === HAIR) by(1 + (plate.at((y + 0.21 * z) * 0.57, (x + z * 0.42 + 0.006 * Math.sin(y * 43 + x * 23)) * 6.54, size * 2)[3] - 0.49) * 0.97 + (detail[1] - 0.5) * 0.16);
  else if (k === 0 && finish === LEATHER) by(1 + (detail[1] - 0.5) * 0.55 + (detail[0] - 0.5) * 0.57);
  else if (k === 0 && finish < 16) by(1 + (detail[0] - 0.54) * 0.28 + (detail[1] - 0.5) * 0.36);
  else if (k === METAL) by(1 - 0.22 * smooth(0.45, 0.82, detail[1] + detail[0] * 0.21));
  if (k === 0) by(0.93 + 0.14 * noise(x * 2.2, y * 2.2, z * 2.2));
  if (k === 0 && finish === LENS) c = glass(c, n);
  // The sky on a wet eye.
  if (k === 0 && finish === CORNEA) c = [c[0] + 0.022, c[1] + 0.03, c[2] + 0.035];
  by(0.4 + 0.6 * clamp(tint[3]));
  return c;
}

/** Rectangles side by side in rows of `wide` points. Returns how high they get. */
function pack(sizes: readonly (readonly [number, number])[], wide: number): { at: [number, number][]; high: number } {
  // The skyline: how high it is already, over each point of the width.
  const sky = new Uint16Array(wide), at: [number, number][] = [], order = sizes.map((_, i) => i).sort((a, b) => sizes[b]![1] - sizes[a]![1] || sizes[b]![0] - sizes[a]![0]);
  let high = 0;
  for (const i of order) {
    const [w, h] = sizes[i]!;
    let best = Infinity, x = 0;
    for (let from = 0; from + w <= wide; from++) {
      let top = 0;
      for (let k = from; k < from + w; k++) if (sky[k]! > top) { top = sky[k]!; if (top >= best) { from = k; break; } }
      if (top < best) { best = top; x = from; }
    }
    if (best === Infinity) return { at, high: Infinity };
    sky.fill(best + h, x, x + w);
    at[i] = [x, best]; high = Math.max(high, best + h);
  }
  return { at, high };
}

interface Sheet { piece: Piece; no: number; /** The column at which it is cut open. */ cut: number; columns: number[]; rows: number[]; x: Float64Array; y: Float64Array; fine: number }

/** Lays them out in a picture of that size, and paints it. `seen` says which triangles (by their place in the index) are worth it. */
export function paint(g: BufferGeometry, all: readonly Piece[], plate: DataTexture, seen: (triangle: number) => boolean, [wide, high]: readonly [number, number]): Painted {
  const position = g.getAttribute('position') as BufferAttribute, normal = g.getAttribute('normal') as BufferAttribute, colour = g.getAttribute('color') as BufferAttribute, index = g.index!.array;
  const P = (v: number): Vector3 => new Vector3().fromBufferAttribute(position, v), tint = (v: number): Four => [colour.getX(v), colour.getY(v), colour.getZ(v), colour.getW(v)], noise = new Plate(plate);
  const sheets: Sheet[] = [], spots = new Map<string, { kind: number; tint: Four; p: Vector3; n: Vector3 }>(), spotOf = new Map<number, string>();
  all.forEach((piece, no) => {
    const shown = piece.triangles.filter((t) => seen(t));
    if (!shown.length) return;
    const { corners, round } = piece, w = piece.wide, first = corners[0]!, tints = corners.map(tint), many = new Set(tints.map((c) => c.slice(0, 3).map((v) => Math.round(v * 255)).join())).size;
    if (!w || (many < 2 && piece.area < PLAIN)) {
      const mean = tints.reduce<Four>((s, c) => [s[0] + c[0] / tints.length, s[1] + c[1] / tints.length, s[2] + c[2] / tints.length, s[3] + c[3] / tints.length], [0, 0, 0, 0]);
      const key = `${piece.kind} ${mean.map((v, i) => Math.round(v * (i === 3 ? 12 : 48))).join()}`;
      if (!spots.has(key)) spots.set(key, { kind: piece.kind, tint: mean, p: P(first), n: new Vector3().fromBufferAttribute(normal, first) });
      spotOf.set(no, key);
      return;
    }
    // Which columns and rows of cells are seen. A piece that goes round is cut open where nobody looks, or least.
    const h = corners.length / w - 1, cells = round ? w : w - 1, looks = new Float64Array(cells), up = new Float64Array(h);
    piece.triangles.forEach((t, i) => { if (seen(t)) { const at = i >> 1; looks[at % cells]++; up[Math.floor(at / cells)]++; } });
    let cut = 0;
    if (round) for (let i = 1, least = looks[0]! + looks[w - 1]!; i < w; i++) { const now = looks[i]! + looks[i - 1]!; if (now < least) { least = now; cut = i; } }
    const across = Array.from({ length: cells }, (_, i) => (i + cut) % cells).map((c, i) => ({ c, i })).filter((o) => looks[o.c]! > 0), rows = [...up.keys()].filter((j) => up[j]! > 0);
    const from = across[0]!.i, to = across.at(-1)!.i, low = rows[0]!, top = rows.at(-1)!;
    const columns = Array.from({ length: to - from + 2 }, (_, i) => (from + cut + i) % w), lines = Array.from({ length: top - low + 2 }, (_, j) => low + j);
    const finish = piece.kind & 31, fine = piece.kind >> 5 ? ELSE : finish === SKIN && corners.length > 4000 ? FACE : FINE[finish] ?? ELSE;
    // Places by length, on average over the other direction. Where the colour changes there is at least most of a point.
    const v = (i: number, j: number): number => first + j * w + columns[i]!, step = (n: number, m: number, a: (i: number, k: number) => number, b: (i: number, k: number) => number): Float64Array => {
      const out = new Float64Array(n);
      for (let i = 1; i < n; i++) {
        let long = 0, change = 0;
        for (let k = 0; k < m; k++) { const p = a(i, k), q = b(i, k), c = tint(p), d = tint(q); long += P(p).distanceTo(P(q)) / m; change = Math.max(change, ...[0, 1, 2, 3].map((c4) => Math.abs(c[c4]! - d[c4]!))); }
        out[i] = out[i - 1]! + Math.max(long / fine, change > 0.03 ? 0.9 : 0.02);
      }
      return out;
    };
    sheets.push({ piece, no, cut, columns, rows: lines, fine, x: step(columns.length, lines.length, (i, k) => v(i, lines[k]!), (i, k) => v(i - 1, lines[k]!)), y: step(lines.length, columns.length, (j, k) => v(k, lines[j]!), (j, k) => v(k, lines[j - 1]!)) });
  });

  // As large as fits.
  const list = [...spots.keys()], sizesAt = (scale: number): [number, number][] => [...sheets.map((s): [number, number] => [Math.min(wide, Math.ceil(s.x.at(-1)! * scale) + 1 + 2 * ROUND), Math.ceil(s.y.at(-1)! * scale) + 1 + 2 * ROUND]), ...list.map((): [number, number] => [SPOT, SPOT]), [SPOT, SPOT]];
  let scale = 0.3;
  for (let step = 0.8; step > 0.01; step /= 2) if (pack(sizesAt(scale + step), wide).high <= high) scale += step;
  const sizes = sizesAt(scale), { at, high: used } = pack(sizes, wide);
  if (used > high) throw new Error(`The windrider doesn't fit into a picture of ${wide} x ${high}`);

  const data = new Uint8Array(wide * high * 4), shown = (v: number): number => Math.round(255 * clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055)), put = (x: number, y: number, c: Three): void => { data.set([shown(c[0]), shown(c[1]), shown(c[2]), 255], (y * wide + x) * 4); };
  data.fill(255);
  list.forEach((key, i) => {
    const s = spots.get(key)!, [x0, y0] = at[sheets.length + i]!, c = colourAt(noise, s.kind, s.p, s.n, s.tint, 0, 0, 0.05, 1);
    for (let y = 0; y < SPOT; y++) for (let x = 0; x < SPOT; x++) put(x0 + x, y0 + y, c);
  });
  const out: Painted = { picture: { data, width: wide, height: high }, from: [], uv: [], index: [], piece: [], white: [0, 0], fine: ELSE / scale }, middle = (i: number): [number, number] => [(at[i]![0] + SPOT / 2) / wide, (at[i]![1] + SPOT / 2) / high];
  out.white = middle(sheets.length + list.length);

  const p = new Vector3(), n = new Vector3(), q = new Vector3();
  sheets.forEach((s, no) => {
    const [x0, y0] = at[no]!, [w, h] = sizes[no]!, first = s.piece.corners[0]!, inside = [w - 1 - 2 * ROUND, h - 1 - 2 * ROUND] as const, kx = inside[0] / s.x.at(-1)!, ky = inside[1] / s.y.at(-1)!;
    const corner = (i: number, j: number): number => first + s.rows[j]! * s.piece.wide + s.columns[i]!, size = s.fine / scale / 2, high2 = s.piece.corners.length / s.piece.wide - 1, cells = s.piece.round ? s.piece.wide : s.piece.wide - 1;
    // Across and along the whole cloth, a half point further.
    const aa = Math.max(0.00048, 0.57 * Math.max((s.columns.length - 1) / cells / Math.max(1, inside[0]) / 2 * 0.167, (s.rows.length - 1) / high2 / Math.max(1, inside[1]) / 2));
    const find = (list: Float64Array, v: number): [number, number] => { let i = 0; while (i < list.length - 2 && list[i + 1]! < v) i++; return [i, clamp((v - list[i]!) / (list[i + 1]! - list[i]!))]; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sum: Three = [0, 0, 0];
      for (const dy of [-0.25, 0.25]) for (const dx of [-0.25, 0.25]) {
        const [i, u] = find(s.x, clamp((x - ROUND + dx) / kx, 0, s.x.at(-1)!)), [j, t] = find(s.y, clamp((y - ROUND + dy) / ky, 0, s.y.at(-1)!)), four = [[corner(i, j), (1 - u) * (1 - t)], [corner(i + 1, j), u * (1 - t)], [corner(i, j + 1), (1 - u) * t], [corner(i + 1, j + 1), u * t]] as const, c: Four = [0, 0, 0, 0];
        p.set(0, 0, 0); n.set(0, 0, 0);
        for (const [v, part] of four) { p.addScaledVector(q.fromBufferAttribute(position, v), part); n.addScaledVector(q.fromBufferAttribute(normal, v), part); const one = tint(v); for (let k = 0; k < 4; k++) c[k]! += one[k]! * part; }
        const got = colourAt(noise, s.piece.kind, p, n.normalize(), c, (s.columns[i]! + u) / cells, (s.rows[j]! + t) / high2, size, aa);
        for (let k = 0; k < 3; k++) sum[k]! += got[k]! / 4;
      }
      put(x0 + x, y0 + y, sum);
    }
  });

  // The corners: a cut leaves two in one place.
  const own = new Map<string, number>(), add = (v: number, u: number, t: number, piece: number): number => { const key = `${v} ${u} ${t}`; let i = own.get(key); if (i === undefined) { own.set(key, i = out.from.length); out.from.push(v); out.uv.push(u, t); out.piece.push(piece); } return i; };
  sheets.forEach((s, no) => {
    const [x0, y0] = at[no]!, [w, h] = sizes[no]!, first = s.piece.corners[0]!, wideIn = s.piece.wide, cells = s.piece.round ? wideIn : wideIn - 1, U = (i: number): number => (x0 + ROUND + 0.5 + s.x[i]! / s.x.at(-1)! * (w - 1 - 2 * ROUND)) / wide, V = (j: number): number => (y0 + ROUND + 0.5 + s.y[j]! / s.y.at(-1)! * (h - 1 - 2 * ROUND)) / high;
    s.piece.triangles.forEach((t, k) => {
      if (!seen(t)) return;
      const cell = Math.floor(k / 2) % cells, i = s.columns.findIndex((c, m) => c === cell && m < s.columns.length - 1), j = Math.floor(Math.floor(k / 2) / cells) - s.rows[0]!;
      for (let m = 0; m < 3; m++) { const v = index[t + m]!, column = (v - first) % wideIn, row = Math.floor((v - first) / wideIn) - s.rows[0]!; out.index.push(add(v, U(column === cell ? i : i + 1), V(row), s.no)); if (row < j || row > j + 1) throw new Error('A cell of their cloth has a corner somewhere else'); }
    });
  });
  all.forEach((piece, no) => {
    const key = spotOf.get(no);
    if (key === undefined) return;
    const [u, v] = middle(sheets.length + list.indexOf(key));
    for (const t of piece.triangles) if (seen(t)) for (let m = 0; m < 3; m++) out.index.push(add(index[t + m]!, u, v, no));
  });
  return out;
}

/** Metal, roughness and light of its own, as the page's shader wants them. */
export function finishOf(kind: number, glow: number): Three {
  const finish = kind & 31, rough: Record<number, number> = { [CLOTH]: 0.81, [SCARF]: 0.78, [SKIN]: 0.55, [HAIR]: 0.45, [EYE]: 0.25, [LEATHER]: 0.56, [LIP]: 0.42, [CORNEA]: 0.2, [LENS]: 0.2 };
  return kind >> 5 === METAL ? [1, 0.4, 0] : [finish === LENS ? 0.55 : 0, rough[finish] ?? 0.79, clamp(glow * 8)];
}
