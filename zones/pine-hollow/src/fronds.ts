// The giant tree's sprays are cards of 5 to 38 m with a picture of a fir bough on them. From 240 m on (nearer on a small screen) the
// engine draws only painted points, and a card without its picture is a sheet of green paper. So each card is cut along the outline of
// the bough in its picture: near by nothing changes, and far away it is still a bough with twigs.
import { BufferAttribute, BufferGeometry } from 'three';

/** Going round the bough in boughs.webp (`CELL.spruce`, in 512ths, from its top left): tips of the big twigs and the gaps between. */
const EDGE: [x: number, y: number][] = [
  [100, 512], [0, 422], [0, 342], [72, 340], [28, 250], [100, 258], [86, 176], [168, 62],
  [290, 0], [368, 40], [400, 160], [352, 224], [442, 242], [418, 330], [512, 376], [470, 505],
];
/** From side to side up the bough, so that a bent card stays bent. */
const strip = (edge: readonly (readonly number[])[]): number[] => {
  const out: number[] = [], n = edge.length; let l = 0, r = n - 1;
  while (l + 1 < r) { const up = (i: number): number => edge[i][1]; if (up(l + 1) >= up(r - 1) || r - 1 === l + 1) { out.push(l, r, l + 1); l++; } else { out.push(l, r, r - 1); r--; } }
  return out;
};
const TRIS = strip(EDGE);
/** Triangles of one bough. */
export const FROND = TRIS.length / 3;

/** Cards of three rows of three points, as the room's `card` makes them, turned into boughs. */
export function fronds(g: BufferGeometry): BufferGeometry {
  const names = Object.keys(g.attributes).filter((n) => n !== 'outline'), n = g.getAttribute('position').count / 9, m = EDGE.length, out = new BufferGeometry(); if (!Number.isInteger(n)) throw new Error('these are not cards of nine points');
  const at = EDGE.map(([x, y]) => [x / 512 * 2, (1 - y / 512) * 2]);
  for (const name of names) {
    const a = g.getAttribute(name) as BufferAttribute, size = a.itemSize, v = new Float32Array(n * m * size);
    for (let c = 0; c < n; c++) for (let i = 0; i < m; i++) for (let k = 0; k < size; k++) {
      const [x, y] = at[i], q = Math.min(1, Math.floor(x)), row = (j: number): number => { const p = (s: number): number => a.getComponent(c * 9 + j * 3 + s, k); return p(q) + (p(q + 1) - p(q)) * (x - q); };
      const [r0, r1, r2] = [row(0), row(1), row(2)];
      // A card's bend is a parabola through its rows; everything else runs straight from row to row.
      v[(c * m + i) * size + k] = name === 'position' ? r0 + (r1 - r0) * y + (r2 - 2 * r1 + r0) * y * (y - 1) / 2 : y < 1 ? r0 + (r1 - r0) * y : r1 + (r2 - r1) * (y - 1);
    }
    out.setAttribute(name, new BufferAttribute(v, size));
  }
  const index: number[] = []; for (let c = 0; c < n; c++) for (const i of TRIS) index.push(c * m + i); out.setIndex(index); out.name = g.name; return out;
}

/**
 * The other giants' sprays: ten points and eight triangles each, as many as the card had. `tight` goes along the needles, fitted to the picture so that it
 * covers what they cover, and is what stands there without a picture. `roomy` holds every twig: near by the shader opens the bough up to it (`outline` in
 * src/forest.ts). A tree's top is a card that gets narrower, so its picture is cut off at the sides: it has a pair of its own.
 */
const BOUGH = {
  tight: [[180, 505], [89, 486], [43, 317], [87, 294], [149, 180], [150, 100], [298, 3], [393, 264], [467, 399], [464, 512]],
  roomy: [[144, 512], [1, 463], [0, 360], [34, 263], [167, 79], [230, 21], [330, 6], [451, 293], [512, 390], [476, 512]],
}, TOP = {
  tight: [[61, 486], [104, 401], [38, 383], [150, 181], [150, 102], [308, 0], [353, 186], [364, 189], [464, 399], [460, 512]],
  roomy: [[101, 512], [20, 450], [51, 339], [117, 146], [204, 36], [318, 2], [401, 165], [383, 190], [481, 394], [482, 512]],
};
/** Triangles of one such bough. */
export const SPRAY = BOUGH.tight.length - 2;
/** Of each two sprays in one place the first lies flat and the second hangs down from it. From far away some do for all: this many of each, so much bigger. The hanging ones show from the side, the flat ones from the air. */
const FEW = { flat: { share: 0.37, grow: 1.25 }, hanging: { share: 0.4, grow: 1 } };

/** Cards of three rows of three points turned into boughs, with the tight place of each point as `outline`. With `few` only as many as do far away, each `sink` metres lower. */
export function boughs(g: BufferGeometry, few = false, sink = 0): BufferGeometry {
  const p = g.getAttribute('position'), uv = g.getAttribute('uv'), n = p.count / 9; if (!Number.isInteger(n)) throw new Error('these are not cards of nine points');
  const gap = (a: number, b: number): number => Math.hypot(p.getX(a) - p.getX(b), p.getY(a) - p.getY(b), p.getZ(a) - p.getZ(b)), seen = [0, 0], cards: { c: number; top: boolean; grow: number }[] = [];
  for (let c = 0; c < n; c++) {
    const o = c * 9, top = Math.abs(uv.getX(o + 8) - uv.getX(o + 6)) < 0.6 * Math.abs(uv.getX(o + 2) - uv.getX(o)), hangs = gap(o, o + 2) < 0.785 * gap(o + 1, o + 7), { share, grow } = hangs ? FEW.hanging : FEW.flat;
    const before = seen[+hangs]; if (!top) seen[+hangs] += share;
    if (top || !few || Math.floor(seen[+hangs] + 1e-6) > Math.floor(before + 1e-6)) cards.push({ c, top, grow: few && !top ? grow : 1 });
  }
  const m = BOUGH.tight.length, out = new BufferGeometry(), names = Object.keys(g.attributes).filter((k) => k !== 'outline'), index: number[] = [], made = new Map(names.map((k) => [k, new Float32Array(cards.length * m * g.getAttribute(k).itemSize)])), ends = new Float32Array(cards.length * m * 3);
  for (const [b, { c, top, grow }] of cards.entries()) {
    const shape = top ? TOP : BOUGH, wide = [0, 1, 2].map((j) => (uv.getX(c * 9 + j * 3 + 2) - uv.getX(c * 9 + j * 3)) / (uv.getX(c * 9 + 2) - uv.getX(c * 9)));
    const read = (a: BufferGeometry['attributes'][string], k: number, [px, py]: readonly number[], bent: boolean): number => {
      const y = (1 - py / 512) * 2, j = Math.min(1, Math.floor(y)), x = Math.min(2, Math.max(0, 1 + (px / 256 - 1) / (wide[j] + (wide[j + 1] - wide[j]) * (y - j)))), q = Math.min(1, Math.floor(x)), row = (i: number): number => { const v = (s: number): number => a.getComponent(c * 9 + i * 3 + s, k); return v(q) + (v(q + 1) - v(q)) * (x - q); };
      // A card's bend is a parabola through its rows; everything else runs straight from row to row.
      return bent ? row(0) + (row(1) - row(0)) * y + (row(2) - 2 * row(1) + row(0)) * y * (y - 1) / 2 : row(j) + (row(j + 1) - row(j)) * (y - j);
    };
    const place = (at: readonly number[], k: number): number => { const mid = p.getComponent(c * 9 + 4, k); return mid + (read(p, k, at, true) - mid) * grow - (k === 1 ? sink : 0); };
    for (let i = 0; i < m; i++) {
      for (const name of names) { const a = g.getAttribute(name), v = made.get(name)!; for (let k = 0; k < a.itemSize; k++) v[(b * m + i) * a.itemSize + k] = name === 'position' ? place(shape.roomy[i], k) : read(a, k, shape.roomy[i], false); }
      for (let k = 0; k < 3; k++) ends[(b * m + i) * 3 + k] = place(shape.tight[i], k);
    }
    for (const i of strip(shape.tight)) index.push(b * m + i);
  }
  for (const [name, v] of made) out.setAttribute(name, new BufferAttribute(v, g.getAttribute(name).itemSize));
  out.setAttribute('outline', new BufferAttribute(ends, 3)); out.setIndex(index); out.name = g.name; return out;
}

/**
 * What is left of a giant past 1 km: `keep` of its sprays, half of them flat ones and half hanging, the long ones more often, each one triangle along the spray.
 * It is wider than the spray and starts well before it, but ends at its tip, so it hides in the finer crowns. All of it lies `sink` metres lower.
 * Neighbours are joined, so that all are one piece: the cook makes that simpler far away, while a tall tree of many loose pieces gets wider sprays of its own there.
 */
export function tips(g: BufferGeometry, keep: number, sink = 0): BufferGeometry {
  const WIDE = 3, BEFORE = 0.8, p = g.getAttribute('position'), uv = g.getAttribute('uv'), n = p.count / 9; if (!Number.isInteger(n)) throw new Error('these are not cards of nine points');
  const gap = (a: number, b: number): number => Math.hypot(p.getX(a) - p.getX(b), p.getY(a) - p.getY(b), p.getZ(a) - p.getZ(b));
  const cards = Array.from({ length: n }, (_, c) => { const o = c * 9, long = gap(o + 1, o + 7); return { o, long, top: Math.abs(uv.getX(o + 8) - uv.getX(o + 6)) < 0.6 * Math.abs(uv.getX(o + 2) - uv.getX(o)), hangs: gap(o, o + 2) < 0.785 * long }; });
  const tops = cards.filter((c) => c.top), chosen = [...tops];
  for (const hangs of [true, false]) {
    const some = cards.filter((c) => !c.top && c.hangs === hangs), each = Math.round((keep - tops.length) / 2) / some.reduce((s, c) => s + c.long, 0); let seen = 0.5;
    for (const c of some) { const before = seen; seen += c.long * each; if (Math.floor(seen + 1e-6) > Math.floor(before + 1e-6)) chosen.push(c); }
  }
  const out = new BufferGeometry();
  for (const name of Object.keys(g.attributes).filter((k) => k !== 'outline')) {
    const a = g.getAttribute(name), size = a.itemSize, v = new Float32Array(chosen.length * 3 * size), at = name === 'position';
    chosen.forEach(({ o, top }, b) => { for (let k = 0; k < size; k++) {
      const [left, foot, right, mid, tip] = [0, 1, 2, 4, 7].map((i) => a.getComponent(o + i, k)), start = foot + (at && !top ? (foot - mid) * BEFORE : 0), half = (right - left) / 2 * (at && !top ? WIDE : 1), down = at && k === 1 ? sink : 0;
      [start - half, start + half, tip].forEach((q, i) => { v[(b * 3 + i) * size + k] = q - down; });
    } });
    out.setAttribute(name, new BufferAttribute(v, size));
  }
  const [corner, twigs] = join(out.getAttribute('position') as BufferAttribute), index = [...corner];
  // A twig is a thin triangle from one spray to the next. Its third corner is a new point just above the first.
  const extra = new Map(Object.keys(out.attributes).map((k) => [k, [...out.getAttribute(k).array]]));
  for (const [a, b] of twigs) { for (const [name, list] of extra) { const size = out.getAttribute(name).itemSize, at = list.slice(a * size, (a + 1) * size); if (name === 'position') at[1] += TWIG; list.push(...at); } index.push(a, b, extra.get('position')!.length / 3 - 1); }
  for (const [name, list] of extra) out.setAttribute(name, new BufferAttribute(Float32Array.from(list), out.getAttribute(name).itemSize));
  out.setAttribute('outline', out.getAttribute('position').clone()); out.setIndex(index); out.name = g.name; return out;
}
/** Corners nearer than this become one; further apart a twig this thick goes from one to the other. */
const MEET = 4, TWIG = 0.3;

/** Joins loose triangles into one piece, over the nearest corners first, tips last. Returns which point each corner uses, and the pairs that want a twig. */
function join(p: BufferAttribute): [corner: number[], twigs: [number, number][]] {
  const n = p.count, at = Array.from({ length: n }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]), piece = Array.from({ length: n }, (_, i) => Math.floor(i / 3)), corner = Array.from({ length: n }, (_, i) => i), pairs: [number, number, number][] = [], twigs: [number, number][] = [];
  const gap = (a: number, b: number): number => Math.hypot(at[a][0] - at[b][0], at[a][1] - at[b][1], at[a][2] - at[b][2]);
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (piece[a] !== piece[b]) pairs.push([gap(a, b) * (a % 3 === 2 || b % 3 === 2 ? 3 : 1), a, b]);
  pairs.sort((q, r) => q[0] - r[0] || q[1] - r[1] || q[2] - r[2]);
  for (const [far, a, b] of pairs) {
    if (piece[a] === piece[b]) continue;
    const from = piece[b], to = piece[a], [ca, cb] = [corner[a], corner[b]]; piece.forEach((v, i) => { if (v === from) piece[i] = to; });
    if (far > MEET) { twigs.push([ca, cb]); continue; }
    const all = [...corner.keys()].filter((i) => corner[i] === ca || corner[i] === cb), mid = [0, 1, 2].map((k) => all.reduce((s, i) => s + at[i][k], 0) / all.length);
    for (const i of all) { corner[i] = ca; at[i] = mid; }
    for (const t of twigs) for (const e of [0, 1]) if (t[e] === cb) t[e] = ca;
  }
  at.forEach((v, i) => p.setXYZ(i, v[0], v[1], v[2])); return [corner, twigs];
}
