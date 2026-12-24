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
export type Few = { flat: { share: number; grow: number }; hanging: { share: number; grow: number } };
export const FEW: Few = { flat: { share: 0.36, grow: 1.2 }, hanging: { share: 0.4, grow: 1.1 } };

/** Cards of three rows of three points turned into boughs, with the tight place of each point as `outline`, or with `plain` that shape for all of them. With `few` only as many as do far away, each `sink` metres lower. */
export function boughs(g: BufferGeometry, few?: Few, sink = 0, plain?: [number, number][]): BufferGeometry {
  const p = g.getAttribute('position'), uv = g.getAttribute('uv'), n = p.count / 9; if (!Number.isInteger(n)) throw new Error('these are not cards of nine points');
  const gap = (a: number, b: number): number => Math.hypot(p.getX(a) - p.getX(b), p.getY(a) - p.getY(b), p.getZ(a) - p.getZ(b)), seen = [0, 0], cards: { c: number; top: boolean; grow: number }[] = [];
  for (let c = 0; c < n; c++) {
    const o = c * 9, top = Math.abs(uv.getX(o + 8) - uv.getX(o + 6)) < 0.6 * Math.abs(uv.getX(o + 2) - uv.getX(o)), hangs = gap(o, o + 2) < 0.785 * gap(o + 1, o + 7), { share, grow } = few ? few[hangs ? 'hanging' : 'flat'] : { share: 1, grow: 1 };
    const before = seen[+hangs]; if (!top) seen[+hangs] += share;
    if (top || !few || Math.floor(seen[+hangs] + 1e-6) > Math.floor(before + 1e-6)) cards.push({ c, top, grow: few && !top ? grow : 1 });
  }
  const m = (plain ?? BOUGH.tight).length, out = new BufferGeometry(), names = Object.keys(g.attributes).filter((k) => k !== 'outline'), index: number[] = [], made = new Map(names.map((k) => [k, new Float32Array(cards.length * m * g.getAttribute(k).itemSize)])), ends = new Float32Array(cards.length * m * 3);
  for (const [b, { c, top, grow }] of cards.entries()) {
    const shape = plain ? { tight: plain, roomy: plain } : top ? TOP : BOUGH, wide = [0, 1, 2].map((j) => (uv.getX(c * 9 + j * 3 + 2) - uv.getX(c * 9 + j * 3)) / (uv.getX(c * 9 + 2) - uv.getX(c * 9)));
    const read = (a: BufferGeometry['attributes'][string], k: number, [px, py]: readonly number[], bent: boolean): number => {
      const y = (1 - py / 512) * 2, j = Math.min(1, Math.max(0, Math.floor(y))), x = Math.min(2, Math.max(0, 1 + (px / 256 - 1) / (wide[j] + (wide[j + 1] - wide[j]) * (y - j)))), q = Math.min(1, Math.floor(x)), row = (i: number): number => { const v = (s: number): number => a.getComponent(c * 9 + i * 3 + s, k); return v(q) + (v(q + 1) - v(q)) * (x - q); };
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

/** A spray as one triangle: it covers 0.96 of the bough it stands for and sticks out by 0.09. */
const SPIKE: [number, number][] = [[2, 474], [261, -63], [510, 530]];
/** The middle crown's own sprays, a little bigger and with one triangle each: what stands from 850 m on, with the crown's own outline. */
const SPIKES: Few = { flat: { share: FEW.flat.share, grow: 1.3 }, hanging: { share: FEW.hanging.share, grow: 1.2 } };
/** Sprays whose tips are further than this many metres from their middle belong to the tree's top. */
const TOP_REACH = 7.5;

/**
 * The last crown in two parts. The cook thins loose sprays, and lets the others grow by as much, once the largest of them is small enough on
 * screen. The few big ones of the tree's top have to stay anyway and would hold up the rest, so they are apart.
 */
export function spikes(g: BufferGeometry, sink = 0): { top: BufferGeometry; rest: BufferGeometry } {
  const all = boughs(g, SPIKES, sink, SPIKE), p = all.getAttribute('position'), index = Array.from(all.index!.array);
  const reach = (b: number): number => {
    const at = [0, 1, 2].map((i) => [p.getX(b * 3 + i), p.getY(b * 3 + i), p.getZ(b * 3 + i)]), mid = [0, 1, 2].map((k) => (at[0][k] + at[1][k] + at[2][k]) / 3);
    return Math.max(...at.map((q) => Math.hypot(q[0] - mid[0], q[1] - mid[1], q[2] - mid[2])));
  };
  const high = Array.from({ length: p.count / 3 }, (_, b) => reach(b) > TOP_REACH);
  return { top: only(all, index.filter((v) => high[Math.floor(v / 3)])), rest: gathered(only(all, index.filter((v) => !high[Math.floor(v / 3)]))) };
}
/** These triangles alone, with the points they use. */
function only(g: BufferGeometry, index: number[]): BufferGeometry {
  const at = [...new Set(index)], to = new Map(at.map((v, i) => [v, i])), out = new BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, new BufferAttribute(Float32Array.from(at.flatMap((v) => Array.from({ length: a.itemSize }, (_, k) => a.getComponent(v, k)))), a.itemSize));
  out.setIndex(index.map((v) => to.get(v)!)); return out;
}

/** No spray of the last crown is further than this many metres from the shape that stands for it later: the giants are up to 1.13 times this size. */
const NEAR_FAR_SHAPE = 8.5;
type P3 = [number, number, number];
const less = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], more = (a: P3, b: P3, f: number): P3 => [a[0] + b[0] * f, a[1] + b[1] * f, a[2] + b[2] * f], dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mean = (l: P3[]): P3 => l.reduce((s, p) => more(s, p, 1 / l.length), [0, 0, 0]);

/** The nearest place on a triangle. */
function nearest(p: P3, [a, b, c]: P3[]): P3 {
  const u = less(b, a), v = less(c, a), q = less(p, a), n: P3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], nn = dot(n, n), [uu, uv, vv, qu, qv] = [dot(u, u), dot(u, v), dot(v, v), dot(q, u), dot(q, v)];
  const s = (vv * qu - uv * qv) / nn, t = (uu * qv - uv * qu) / nn; if (s >= 0 && t >= 0 && s + t <= 1) return more(p, n, -dot(q, n) / nn);
  return ([[a, b], [b, c], [c, a]] as const).map(([d, e]) => { const w = less(e, d); return more(d, w, Math.min(1, Math.max(0, dot(less(p, d), w) / dot(w, w)))); }).reduce((x, y) => (Math.hypot(...less(p, y)) < Math.hypot(...less(p, x)) ? y : x));
}
/** What the cook puts in place of a tall crown of many loose sprays (crates/cook, `island_shell`): seven whorls of fourteen triangles, one above the other. */
function whorls(sprays: P3[][]): P3[][] {
  const all = sprays.flat(), lo = [0, 1, 2].map((k) => Math.min(...all.map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...all.map((p) => p[k]))), mid = lo.map((v, k) => (v + hi[k]) / 2) as P3, half = lo.map((v, k) => (hi[k] - v) / 2), up = (p: P3): number => (p[1] - lo[1]) / (2 * half[1]), middles = sprays.map(mean), out: P3[][] = [];
  const wide = (h: number): number => { const r = all.filter((p) => Math.abs(up(p) - h) < 0.13).map((p) => Math.hypot((p[0] - mid[0]) / half[0], (p[2] - mid[2]) / half[2])).sort((a, b) => a - b); return Math.min(1.1, Math.max(0.1, r[Math.floor(r.length * 9 / 10)] ?? 0.5)); };
  const low = Math.min(0.8, middles.map(up).sort((a, b) => a - b)[Math.floor(middles.length / 40)]), band = (1 - low) / 7;
  for (let j = 0; j < 7; j++) {
    const h = low + band * (j + 0.11), near = middles.filter((p) => Math.abs(up(p) - h) < band * 0.78), axis = more(mid, less(near.length ? mean(near) : mid, mid), 0.36), at = (y: number): P3 => [axis[0], lo[1] + 2 * half[1] * y, axis[2]], top = at(j === 6 ? 1 : h + 0.69 * band), foot = at(h - 0.095 * band);
    const ring = Array.from({ length: 7 }, (_, k): P3 => { const a = (k / 7 + j * 0.381966) * 2 * Math.PI, x = Math.cos(a), z = Math.sin(a), roll = Math.cos(13.1 * j + 8.3 * k), size = (Math.max(0, ...near.map((p) => (p[0] - axis[0]) / half[0] * x + (p[2] - axis[2]) / half[2] * z)) * 0.68 + wide(h) * 0.29) * (0.94 + 0.12 * roll), [px, py, pz] = at(h + band * 0.16 * roll); return [px + x * half[0] * size, py, pz + z * half[2] * size]; });
    for (let k = 0; k < 7; k++) out.push([top, ring[(k + 1) % 7], ring[k]], [foot, ring[k], ring[(k + 1) % 7]]);
  }
  return out;
}
/**
 * The cook changes the last crown for the whorls as soon as no corner has far to go, and all the giants of a kind join the zone's own far shape once that
 * is twice over. If they come too late for its last step, their 3,600 triangles are drawn as far as the zone is. A handful of sprays, the tips that stand out between two whorls, would
 * decide that alone: each goes as far towards the whorls as it takes, 1.3 m in the mean and 5 m at most. This crown is seen from 500 m on.
 */
export function gathered(g: BufferGeometry): BufferGeometry {
  const p = g.getAttribute('position') as BufferAttribute, index = Array.from(g.index!.array), sprays = Array.from({ length: index.length / 3 }, (_, b) => [0, 1, 2].map((i): P3 => { const v = index[b * 3 + i]; return [p.getX(v), p.getY(v), p.getZ(v)]; }));
  for (let round = 0, moved = true; moved; round++) {
    if (round > 40) throw new Error('the sprays of a last crown do not come near its far shape');
    const low = [...sprays].sort((a, b) => mean(a)[1] - mean(b)[1]).slice(0, 3), shape = [...whorls(sprays), ...low]; moved = false;
    for (const s of sprays) {
      const [way, off] = s.map((q): [P3, number] => { const w = shape.map((t) => less(nearest(q, t), q)).reduce((x, y) => (dot(y, y) < dot(x, x) ? y : x)); return [w, Math.hypot(...w)]; }).reduce((x, y) => (y[1] > x[1] ? y : x));
      if (off > NEAR_FAR_SHAPE) { moved = true; s.forEach((q, i) => { s[i] = more(q, way, (off - NEAR_FAR_SHAPE + 0.05) / off); }); }
    }
  }
  for (const name of ['position', 'outline']) { const a = g.getAttribute(name); if (a) sprays.flat().forEach((q, i) => a.setXYZ(index[i], ...q)); }
  return g;
}
