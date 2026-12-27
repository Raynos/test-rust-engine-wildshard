// What helps the cook with far shapes: trees in two halves, and the small loose pieces of merged scenery in blocks that leave with distance.
// (`part` and `apart` are driftwood's.) The engine thins such blocks out one by one from 175 m on, and they are gone at 500 m, where a piece is a
// pixel or two.
import { BufferAttribute, BufferGeometry } from 'three';

/** Metres across a block. Blocks this wide stay whole until they go. */
const BLOCK = 24;

/** The part of `g` with only these triangles, and only the points they use. */
export function part(g: BufferGeometry, tris: readonly number[]): BufferGeometry {
  const from = g.index!, seen = new Map<number, number>(), index = new Uint32Array(tris.length * 3); let n = 0;
  for (const t of tris) for (let k = 0; k < 3; k++) { const i = from.getX(t + k); let to = seen.get(i); if (to === undefined) seen.set(i, (to = seen.size)); index[n++] = to; }
  const out = new BufferGeometry(), used = [...seen.keys()];
  for (const [name, a] of Object.entries(g.attributes)) { const w = a.itemSize, d = new Float32Array(used.length * w); used.forEach((i, o) => { for (let k = 0; k < w; k++) d[o * w + k] = (a.array as Float32Array)[i * w + k]; }); out.setAttribute(name, new BufferAttribute(d, w)); }
  out.setIndex(new BufferAttribute(index, 1)); return out;
}

/** Trunk and crown of a tree. Whole pieces go to one side or the other: leaf is what the wind moves (`aSway` over .2 somewhere in the piece). */
export function trunkAndCrown(g: BufferGeometry): { trunk: BufferGeometry; crown: BufferGeometry } {
  const I = g.index!, S = g.attributes.aSway, n = S.count, up = Int32Array.from({ length: n }, (_, i) => i), root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let t = 0; t < I.count; t += 3) for (const k of [1, 2]) up[root(I.getX(t + k))] = root(I.getX(t));
  const loose = new Float32Array(n); for (let i = 0; i < n; i++) { const r = root(i); loose[r] = Math.max(loose[r], S.getX(i)); }
  const wood: number[] = [], leaf: number[] = []; for (let t = 0; t < I.count; t += 3) (loose[root(I.getX(t))] > .2 ? leaf : wood).push(t);
  return { trunk: part(g, wood), crown: part(g, leaf) };
}

/**
 * The shape without the triangles that lie wholly inside another closed piece of it. A crown is a heap of leaf masses pushed into one another, and
 * nearly half of an oak's lies inside its neighbours. `margin`: metres a triangle must lie under the surface, since the wind moves the masses apart a little.
 */
export function unburied(g: BufferGeometry, margin = .04): BufferGeometry {
  const P = g.attributes.position.array as Float32Array, I = g.index!.array, n = P.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), spot = new Map<string, number>(), weld = new Int32Array(n);
  const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < n; i++) { const k = `${Math.round(P[i * 3] * 2000)} ${Math.round(P[i * 3 + 1] * 2000)} ${Math.round(P[i * 3 + 2] * 2000)}`, o = spot.get(k); if (o === undefined) spot.set(k, i); weld[i] = o ?? i; up[root(i)] = root(weld[i]); }
  for (let t = 0; t < I.length; t += 3) for (const k of [1, 2]) up[root(I[t + k])] = root(I[t]);
  const pieces = new Map<number, number[]>(); for (let t = 0; t < I.length; t += 3) { const r = root(I[t]), l = pieces.get(r); if (l) l.push(t); else pieces.set(r, [t]); }
  // Only a closed piece has an inside: each of its edges is used once each way.
  const closed = [...pieces].flatMap(([id, tris]) => {
    const edges = new Map<number, number>(), box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const v = I[t + k], a = weld[v], b = weld[I[t + (k + 1) % 3]]; if (a !== b) { const e = Math.min(a, b) * n + Math.max(a, b); edges.set(e, (edges.get(e) ?? 0) + (a < b ? 1 : -1)); }
      for (let c = 0; c < 3; c++) { box[c] = Math.min(box[c], P[v * 3 + c]); box[c + 3] = Math.max(box[c + 3], P[v * 3 + c]); }
    }
    return [...edges.values()].every((v) => v === 0) ? [{ id, tris, box }] : [];
  });
  const D = [.5773, .5774, .5772];
  const inside = (x: number, y: number, z: number, c: (typeof closed)[number]): boolean => {
    const b = c.box; if (x <= b[0] || y <= b[1] || z <= b[2] || x >= b[3] || y >= b[4] || z >= b[5]) return false;
    let hits = 0;
    for (const t of c.tris) {
      const a = I[t] * 3, q = I[t + 1] * 3, r = I[t + 2] * 3, e0 = P[q] - P[a], e1 = P[q + 1] - P[a + 1], e2 = P[q + 2] - P[a + 2], f0 = P[r] - P[a], f1 = P[r + 1] - P[a + 1], f2 = P[r + 2] - P[a + 2];
      const h0 = D[1] * f2 - D[2] * f1, h1 = D[2] * f0 - D[0] * f2, h2 = D[0] * f1 - D[1] * f0, det = e0 * h0 + e1 * h1 + e2 * h2; if (Math.abs(det) < 1e-12) continue;
      const s0 = x - P[a], s1 = y - P[a + 1], s2 = z - P[a + 2], u = (s0 * h0 + s1 * h1 + s2 * h2) / det; if (u < 0 || u > 1) continue;
      const c0 = s1 * e2 - s2 * e1, c1 = s2 * e0 - s0 * e2, c2 = s0 * e1 - s1 * e0, v = (D[0] * c0 + D[1] * c1 + D[2] * c2) / det; if (v < 0 || u + v > 1) continue;
      if ((f0 * c0 + f1 * c1 + f2 * c2) / det > 0) hits++;
    }
    return hits % 2 === 1;
  };
  const m = margin, ways = [[0, 0, 0], [m, 0, 0], [-m, 0, 0], [0, m, 0], [0, -m, 0], [0, 0, m], [0, 0, -m]], keep: number[] = [];
  for (const [id, tris] of pieces) for (const t of tris) {
    const at = [0, 1, 2].map((k) => [0, 1, 2].map((c) => P[I[t + k] * 3 + c])); at.unshift([0, 1, 2].map((c) => (at[0][c] + at[1][c] + at[2][c]) / 3));
    if (!closed.some((c) => c.id !== id && at.every((q) => ways.every((w) => inside(q[0] + w[0], q[1] + w[1], q[2] + w[2], c))))) keep.push(t);
  }
  return keep.length * 3 < I.length ? part(g, keep.sort((a, b) => a - b)) : g;
}

/** What stays in the shape, and its pieces that are no longer than `size` from corner to corner, in blocks. No piece is cut, so no slit opens. */
export function apart(g: BufferGeometry, size: number, block = BLOCK): { rest: BufferGeometry; blocks: BufferGeometry[] } {
  const P = g.attributes.position.array as Float32Array, I = g.index!.array, count = P.length / 3, up = Int32Array.from({ length: count }, (_, i) => i), same = new Map<string, number>();
  const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < count; i++) { const k = `${Math.round(P[i * 3] * 500)} ${Math.round(P[i * 3 + 1] * 500)} ${Math.round(P[i * 3 + 2] * 500)}`, j = same.get(k); if (j === undefined) same.set(k, i); else up[root(i)] = root(j); }
  for (let t = 0; t < I.length; t += 3) for (const k of [1, 2]) up[root(I[t + k])] = root(I[t]);
  const box = new Map<number, number[]>();
  for (const i of I) { const r = root(i); let b = box.get(r); if (!b) box.set(r, (b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity])); for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], P[i * 3 + k]); b[k + 3] = Math.max(b[k + 3], P[i * 3 + k]); } }
  const rest: number[] = [], blocks = new Map<string, number[]>();
  for (let t = 0; t < I.length; t += 3) {
    const b = box.get(root(I[t]))!; if (Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) > size) { rest.push(t); continue; }
    const key = [0, 1, 2].map((k) => Math.floor((b[k] + b[k + 3]) / 2 / block)).join(' '), list = blocks.get(key); if (list) list.push(t); else blocks.set(key, [t]);
  }
  return blocks.size ? { rest: part(g, rest), blocks: [...blocks.values()].map((l) => part(g, l)) } : { rest: g, blocks: [] };
}

/** Rings of points round a far crown, and points in each: with the two poles 56 points and 108 triangles, which fits one cluster. */
const RINGS = 6, ROUND = 9;
/** A shape seen from a middle and scaled to a ball: how far out its surface lies in LOOKS directions, and the nearest corner there. */
function looked(g: BufferGeometry, mid: readonly number[], half: readonly number[]): { w: number[]; far: number; i: number }[] {
  const P = g.attributes.position, ix = g.index!.array;
  const v = Float64Array.from({ length: ix.length * 3 }, (_, i) => { const p = ix[(i / 3) | 0], k = i % 3; return ((k === 0 ? P.getX(p) : k === 1 ? P.getY(p) : P.getZ(p)) - mid[k]) / half[k]; });
  const looks = Array.from({ length: LOOKS }, (_, i) => { const y = 1 - 2 * (i + .5) / LOOKS, r = Math.sqrt(1 - y * y), a = i * 2.39996323; return { w: [r * Math.cos(a), y, r * Math.sin(a)], far: 0, i: ix[0] }; });
  for (let t = 0; t < v.length; t += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = v.subarray(t, t + 9), ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    for (const l of looks) {
      const [x, y, z] = l.w, px = y * vz - z * vy, py = z * vx - x * vz, pz = x * vy - y * vx, det = ux * px + uy * py + uz * pz; if (Math.abs(det) < 1e-12) continue;
      const m = -(ax * px + ay * py + az * pz) / det; if (m < 0 || m > 1) continue;
      const qx = -(ay * uz - az * uy), qy = -(az * ux - ax * uz), qz = -(ax * uy - ay * ux), n = (x * qx + y * qy + z * qz) / det; if (n < 0 || m + n > 1) continue;
      const far = (vx * qx + vy * qy + vz * qz) / det; if (far > l.far) { l.far = far; l.i = ix[t / 3 + (m > .5 ? 1 : n > .5 ? 2 : 0)]; }
    }
  }
  return looks;
}
/** How much of a skin lies outside its crown, as a share, and how large it is beside the crown. */
export function outside(skin: BufferGeometry, crown: BufferGeometry): { shows: number; size: number } {
  crown.computeBoundingBox(); const { min, max } = crown.boundingBox!, mid = [(min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2], half = [(max.x - min.x) / 2, (max.y - min.y) / 2, (max.z - min.z) / 2];
  const a = looked(skin, mid, half), b = looked(crown, mid, half), sum = (l: { far: number }[]): number => l.reduce((v, q) => v + q.far, 0);
  return { shows: a.filter((q, i) => q.far > b[i].far + 1e-3).length / a.length, size: sum(a) / sum(b) };
}

/** How far to each side of a corner the crown is looked at, as a cosine: to the middle of the faces round it. Of what is there, the skin stays under all but `BARE`, and by `UNDER` of its reach. */
const ASIDE = Math.cos(.3), BARE = .3, UNDER = .97, LOOKS = 700;
/**
 * A crown from afar: one closed skin inside its leaf masses, for the engine draws it near by as well, and there it may not show.
 * So it goes by the crown's outer surface, looked for from the middle in all directions, and not by its corners, which are the tips of the masses.
 * The cook simplifies each mass by itself, so a heap of thirty stayed at 575 triangles 1 km away.
 */
export function crownSkin(g: BufferGeometry, bare = BARE, under = UNDER): BufferGeometry {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!, mid = [(min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2], half = [(max.x - min.x) / 2, (max.y - min.y) / 2, (max.z - min.z) / 2];
  const looks = looked(g, mid, half);
  const ways = [[0, -1, 0]]; for (let j = 0; j < RINGS; j++) for (let k = 0; k < ROUND; k++) { const a = Math.PI * ((j + 1) / (RINGS + 1) - .5), b = 2 * Math.PI * (k + (j % 2) / 2) / ROUND; ways.push([Math.cos(a) * Math.cos(b), Math.sin(a), Math.cos(a) * Math.sin(b)]); } ways.push([0, 1, 0]);
  const index: number[] = [], top = ways.length - 1, id = (j: number, k: number): number => 1 + j * ROUND + (k + ROUND) % ROUND;
  for (let k = 0; k < ROUND; k++) {
    index.push(0, id(0, k), id(0, k + 1), top, id(RINGS - 1, k + 1), id(RINGS - 1, k));
    for (let j = 0; j + 1 < RINGS; j++) { const o = j % 2; index.push(id(j, k), id(j + 1, k + o), id(j, k + 1), id(j, k + 1), id(j + 1, k + o), id(j + 1, k + o + 1)); }
  }
  const from: number[] = [], pos: number[] = [];
  for (const w of ways) {
    const near = looks.map((l) => ({ ...l, dot: l.w[0] * w[0] + l.w[1] * w[1] + l.w[2] * w[2] })).filter((l) => l.dot > ASIDE).sort((a, b) => a.far - b.far), pick = near[Math.floor(near.length * bare)];
    from.push(near[near.length >> 1].i); w.forEach((d, k) => pos.push(mid[k] + half[k] * d * pick.far * under));
  }
  const out = new BufferGeometry(); out.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); out.setIndex(index); out.computeVertexNormals();
  for (const [name, a] of Object.entries(g.attributes)) if (name !== 'position' && name !== 'normal') { const v = new Float32Array(from.length * a.itemSize); from.forEach((i, k) => { for (let c = 0; c < a.itemSize; c++) v[k * a.itemSize + c] = a.getComponent(i, c); }); out.setAttribute(name, new BufferAttribute(v, a.itemSize)); }
  return out;
}
