// What stands for the trees from about 400 m on, when the full ones leave: a crown that fits one cluster, and from 1.5 km on one
// sheet over all of them. And a plain rock for each cliff. The shapes come from zones/pine-hollow/src/middle.ts.
import { BufferAttribute, BufferGeometry, Vector3, type Matrix4 } from 'three';
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js';

const TURN = 0.381966;

function built(pos: number[], nor: number[], uv: number[], col: number[], wind: number[], index: number[]): BufferGeometry {
  const g = new BufferGeometry(), set = (name: string, list: number[], size: number): void => { g.setAttribute(name, new BufferAttribute(new Float32Array(list), size)); };
  set('position', pos, 3); set('normal', nor, 3); set('uv', uv, 2); set('color', col, 4); set('aTree', wind, 4); g.setIndex(index);
  return g;
}

/** What a stand-in is fitted to: a full crown's middle, size, outline and colours. */
function crownOf(near: BufferGeometry) {
  const p = near.getAttribute('position'), c = near.getAttribute('color'), n = p.count;
  near.computeBoundingBox();
  const { min, max } = near.boundingBox!, mid = [(min.x + max.x) / 2, (min.z + max.z) / 2], half = [(max.x - min.x) / 2, (max.z - min.z) / 2], tall = max.y - min.y;
  const high = Float64Array.from({ length: n }, (_, i) => (p.getY(i) - min.y) / tall), out = Float64Array.from({ length: n }, (_, i) => Math.hypot((p.getX(i) - mid[0]) / half[0], (p.getZ(i) - mid[1]) / half[1]));
  /** How far the crown reaches at a height: past nine tenths of its points. */
  const radius = (h: number): number => { const r = [...out].filter((_, i) => Math.abs(high[i] - h) < 0.06).sort((a, b) => a - b); return Math.min(1.1, Math.max(0.08, r[Math.floor(r.length * 0.9)] ?? 0.5)); };
  /** The mean colour of the outer boughs round a place. */
  const colour = (x: number, y: number, z: number): number[] => {
    const close = Array.from({ length: n }, (_, i) => ({ i, d: ((p.getX(i) - x) ** 2 + (p.getZ(i) - z) ** 2) / half[0] ** 2 + (4 * (p.getY(i) - y) / tall) ** 2 })).sort((a, b) => a.d - b.d || a.i - b.i).slice(0, 48);
    return [0, 1, 2].map((k) => close.reduce((s, { i }) => s + c.getComponent(i, k), 0) / close.length);
  };
  return { min, mid, half, tall, radius, colour };
}

/** Rings of boughs in a far tree and sprays round each, and how blunt its tip is: 0.7 for a spruce, less for a round crown. */
export interface Rings { rings: number; round: number; blunt: number; /** Its share of the full crown's width. */ wide?: number }
/**
 * A tree for 500 m and more: rings of boughs, one above the other. Eight rings of six are 56 points and 55
 * triangles, so the whole crown fits one cluster, which holds 64 points; separate sprays take seven. The rings have to hang
 * together: the cook puts loose pieces in one cluster only within 10 m of each other.
 */
export function boughRings(near: BufferGeometry, cell: readonly number[], { rings, round, blunt, wide = 1 }: Rings, stem: readonly number[] | null = null): BufferGeometry {
  const { min, mid, half, tall, radius, colour } = crownOf(near), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], wind: number[] = [], index: number[] = [];
  if (stem) {
    // A broad tree's trunk shows under its crown: three sides, in the bark's mean colour. Point alpha 0 is wood.
    const thick = 0.018 * tall / 0.8, up = min.y + tall * 0.35;
    for (let k = 0; k < 6; k++) { const a = Math.PI * 2 * (k % 3) / 3, d = [Math.cos(a), Math.sin(a)]; pos.push(d[0] * thick, k < 3 ? 0 : up, d[1] * thick); nor.push(d[0], 0, d[1]); uv.push(0, 0); col.push(...stem, 0); wind.push(0, 0, 0, 1); }
    for (let k = 0; k < 3; k++) { const n = (k + 1) % 3; index.push(k, k + 3, n + 3, k, n + 3, n); }
  }
  for (let j = 0; j < rings; j++) {
    const h = (j + 0.1) / rings, reach = Math.min(radius(h + 0.02), 1.15 * (1 - h) ** blunt) * wide, top = Math.min(1, h + 1.45 / rings), first = pos.length / 3;
    const at = (dx: number, dz: number, size: number, y: number, u: number, v: number, sway: number): void => {
      const x = mid[0] + half[0] * dx * size, z = mid[1] + half[1] * dz * size, up = min.y + tall * y, l = Math.hypot(0.6 * Math.hypot(dx, dz), 0.8);
      pos.push(x, up, z); nor.push(dx * 0.6 / l, 0.8 / l, dz * 0.6 / l); uv.push(cell[0] + cell[2] * u, cell[1] + cell[3] * v); col.push(...colour(x, up, z), 1); wind.push(0, 0, 0, 0.55 + 0.4 * sway);
    };
    at(0, 0, 0, top, 0.5, 0.02, 0.2);
    // Every other point lies further out and lower, or the rim would be a plain hexagon.
    for (let k = 0; k < round; k++) { const a = Math.PI * 2 * (k / round + TURN * j), out = k % 2 === 0; at(Math.cos(a), Math.sin(a), reach * (out ? 1.08 : 0.84), h + (out ? 0 : 0.03), out ? 0.02 : 0.98, 0.94, 1); }
    for (let k = 0; k < round; k++) index.push(first, first + 1 + (k + 1) % round, first + 1 + k);
    // A fin from this ring's middle to the one below, out of sight.
    if (j) index.push(first, first - round - 1, first + 1);
  }
  return built(pos, nor, uv, col, wind, index);
}

/** Metres between the points of the distant forest. The trees stand about 8 m apart. */
const GRID = 5.5;
/** `leaf` is the mean colour of its leaves in the picture, `tint` each tree's own. */
export interface Stand { crown: BufferGeometry; leaf: readonly number[]; at: readonly Matrix4[]; tint: (i: number) => readonly number[] }
/** The sheet lies inside the crowns, lower and narrower: from 240 m on the engine draws baked points, and no shader can hide it there. */
const LOWER = 0.06, NARROW = 0.82;
/**
 * All trees from about 1.5 km on, in one sheet over the crowns: a point on every tree's tip that it can hold, the crowns' flanks
 * between them, down to the ground where nothing grows. Loose trees can't be made simpler together, a sheet can: 34,000
 * triangles in cones stayed 950 clusters out to 4 km.
 */
export function distantForest(stands: Stand[], ground: (x: number, z: number) => number, half: number): BufferGeometry {
  const n = Math.round(half * 2 / GRID), step = half * 2 / n, row = n + 1, xs = new Float64Array(row * row), zs = new Float64Array(row * row), tip = new Map<number, number>();
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { xs[j * row + i] = i * step - half; zs[j * row + i] = j * step - half; }
  const trees: { x: number; y: number; z: number; top: number; foot: number; wide: number; reach: (h: number) => number; colour: number[] }[] = [];
  for (const { crown, leaf, at, tint } of stands) {
    const { min, mid, half: across, tall, radius, colour } = crownOf(crown);
    const sides = [0, 1, 2, 3].map((k) => colour(mid[0] + across[0] * 0.6 * Math.cos(k * 1.571), min.y + tall * 0.45, mid[1] + across[1] * 0.6 * Math.sin(k * 1.571))), dye = leaf.map((v, k) => v * sides.reduce((q, c) => q + c[k], 0) / 4);
    const table = Array.from({ length: 21 }, (_, i) => Math.min(1.1, radius(i / 20)));
    for (const [i, m] of at.entries()) {
      const own = tint(i);
      const p = new Vector3(mid[0], min.y, mid[1]).applyMatrix4(m), q = new Vector3(mid[0], min.y + tall, mid[1]).applyMatrix4(m), size = m.getMaxScaleOnAxis();
      trees.push({ x: q.x, y: p.y, z: q.z, top: q.y - LOWER * (q.y - p.y), foot: p.y, wide: (across[0] + across[1]) / 2 * size * NARROW, reach: (h) => table[Math.round(Math.min(1, Math.max(0, h)) * 20)] * (1 - h * h * h), colour: dye.map((v, k) => v * own[k]) });
    }
  }
  // The highest trees choose first which point they pull to their tip.
  trees.sort((a, b) => b.top - a.top || a.x - b.x);
  trees.forEach((t, k) => {
    const i = Math.round((t.x + half) / step), j = Math.round((t.z + half) / step), at = j * row + i;
    if (i > 0 && j > 0 && i < n && j < n && !tip.has(at)) { tip.set(at, k); xs[at] = t.x; zs[at] = t.z; }
  });
  const cells = new Map<number, number[]>(), CELLS = 12, cell = (x: number, z: number): number => Math.floor((x + 400) / CELLS) * 1000 + Math.floor((z + 400) / CELLS);
  trees.forEach((t, k) => { const w = t.wide * 1.1; for (let a = Math.floor((t.x - w + 400) / CELLS); a <= Math.floor((t.x + w + 400) / CELLS); a++) for (let b = Math.floor((t.z - w + 400) / CELLS); b <= Math.floor((t.z + w + 400) / CELLS); b++) { const id = a * 1000 + b; if (!cells.has(id)) cells.set(id, []); cells.get(id)!.push(k); } });
  const pos = new Float32Array(row * row * 3), col = new Float32Array(row * row * 3), bare = new Uint8Array(row * row);
  for (let at = 0; at < row * row; at++) {
    const x = xs[at], z = zs[at], low = ground(Math.min(half, Math.max(-half, x)), Math.min(half, Math.max(-half, z))) - 1.5; let y = -Infinity, best: number[] | null = null;
    for (const k of cells.get(cell(x, z)) ?? []) {
      const t = trees[k], off = Math.hypot(x - t.x, z - t.z) / t.wide;
      // The highest part of this crown that reaches out so far.
      for (let h = 1; h >= 0; h -= 0.1) if (off <= t.reach(h) + 1e-6) { const up = t.foot + (t.top - t.foot) * h; if (up > y) { y = up; best = t.colour; } break; }
    }
    if (tip.has(at) && trees[tip.get(at)!].top > y) { y = trees[tip.get(at)!].top; best = trees[tip.get(at)!].colour; }
    // The sheet ends on the ground, inside the zone: a cut edge on the border would stand open.
    const i = at % row, j = (at - i) / row; if (y < low || i === 0 || j === 0 || i === n || j === n) { y = low; best = null; }
    if (!best) bare[at] = 1;
    pos.set([x, y, z], at * 3); col.set(best ?? [0, 0, 0], at * 3);
  }
  // Points on the ground take their colour from the crowns beside them.
  for (let at = 0; at < row * row; at++) if (bare[at]) { const i = at % row, j = (at - i) / row; let c = 0; const sum = [0, 0, 0]; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const o = (j + b) * row + i + a; if (i + a < 0 || i + a > n || j + b < 0 || j + b > n || bare[o]) continue; c++; for (let k = 0; k < 3; k++) sum[k] += col[o * 3 + k]; } if (c) col.set(sum.map((v) => v / c), at * 3); }
  const index: number[] = [], used = new Map<number, number>(), id = (at: number): number => { let k = used.get(at); if (k === undefined) used.set(at, (k = used.size)); return k; };
  const face = (a: number, b: number, c: number): void => { if (!(bare[a] && bare[b] && bare[c])) index.push(id(a), id(b), id(c)); };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * row + i, b = a + 1, c = a + row, d = c + 1, up = (k: number): number => pos[k * 3 + 1]; if (up(a) + up(d) > up(b) + up(c)) { face(a, c, d); face(a, d, b); } else { face(a, c, b); face(b, c, d); } }
  const g = new BufferGeometry(), count = used.size, P = new Float32Array(count * 3), C = new Float32Array(count * 4); g.name = 'distant forest';
  for (const [at, k] of used) { P.set(pos.subarray(at * 3, at * 3 + 3), k * 3); C.set([...col.subarray(at * 3, at * 3 + 3), 1], k * 4); }
  g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('color', new BufferAttribute(C, 4)); g.setIndex(index); g.computeVertexNormals();
  // Boughs look up more than the sheet does.
  const N = g.getAttribute('normal'), v = new Vector3(); for (let k = 0; k < count; k++) { v.fromBufferAttribute(N, k); v.set(v.x * 0.6, Math.max(0.2, v.y) + 0.6, v.z * 0.6).normalize(); N.setXYZ(k, v.x, v.y, v.z); }
  g.setAttribute('uv', new BufferAttribute(new Float32Array(count * 2), 2)); g.setAttribute('aTree', new BufferAttribute(Float32Array.from({ length: count * 4 }, (_, i) => (i % 4 === 3 ? 0.9 : 0)), 4));
  return g;
}

/**
 * A rock in about `points` points, a little inside the full one, which hides it close by. The full one's points are split
 * wherever its colour or normal breaks, and no simplifier crosses such a seam, so this goes by the places alone.
 */
export async function plainRock(full: BufferGeometry, points: number): Promise<BufferGeometry> {
  const p = full.getAttribute('position'), at = new Map<string, number>(), first: number[] = [], to = Array.from({ length: p.count }, (_, i) => { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1000)).join(' '); let n = at.get(k); if (n === undefined) { at.set(k, (n = first.length)); first.push(i); } return n; });
  const c = full.getAttribute('color'), n = full.getAttribute('normal'), mean = (a: typeof c): Float32Array => { const out = new Float32Array(first.length * a.itemSize), many = new Float32Array(first.length); to.forEach((k, i) => { many[k]++; for (let q = 0; q < a.itemSize; q++) out[k * a.itemSize + q] += a.getComponent(i, q); }); return out.map((v, i) => v / many[Math.floor(i / a.itemSize)]); };
  const bare = new BufferGeometry(), places = Float32Array.from(first.flatMap((i) => [p.getX(i), p.getY(i), p.getZ(i)])); bare.setAttribute('position', new BufferAttribute(places, 3));
  const idx = full.index!.array, index: number[] = []; for (let i = 0; i < idx.length; i += 3) { const [a, b, d] = [to[idx[i]], to[idx[i + 1]], to[idx[i + 2]]]; if (a !== b && b !== d && a !== d) index.push(a, b, d); } bare.setIndex(index);
  const g = first.length > points ? await new SimplifyModifier().modify(bare, first.length - points) : bare, q = g.getAttribute('position'), colour = mean(c), normal = mean(n), size = c.itemSize;
  full.computeBoundingSphere(); const inside = full.boundingSphere!.radius * 0.02, pos = new Float32Array(q.count * 3), nor = new Float32Array(q.count * 3), col = new Float32Array(q.count * size), v = new Vector3();
  for (let i = 0; i < q.count; i++) {
    let near = 0, least = Infinity; for (let k = 0; k < first.length; k++) { const d = (places[k * 3] - q.getX(i)) ** 2 + (places[k * 3 + 1] - q.getY(i)) ** 2 + (places[k * 3 + 2] - q.getZ(i)) ** 2; if (d < least) { least = d; near = k; } }
    v.fromArray(normal, near * 3).normalize(); nor.set([v.x, v.y, v.z], i * 3); pos.set([q.getX(i) - v.x * inside, q.getY(i) - v.y * inside, q.getZ(i) - v.z * inside], i * 3); col.set(colour.subarray(near * size, (near + 1) * size), i * size);
  }
  const out = new BufferGeometry(); out.setAttribute('position', new BufferAttribute(pos, 3)); out.setAttribute('normal', new BufferAttribute(nor, 3)); out.setAttribute('color', new BufferAttribute(col, size)); out.setIndex(new BufferAttribute(Uint32Array.from(g.index!.array), 1));
  return out;
}
