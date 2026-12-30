// Where the room spends more triangles than a shape of that size can show. The room's own
// generators ask these questions as they build. SKY_REACH_SLIM=0 builds the room's exact triangles.
import { BufferAttribute, BufferGeometry, Triangle, Vector3 } from 'three';
import { MeshoptSimplifier as Simplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
export const SLIM = process.env.SKY_REACH_SLIM !== '0';
/** The most a round thing's edge may cut inside the true circle, in metres. */
const CHORD = 0.012;

/** Roots and vines are rough and hang out of reach, so their edge may cut deeper. */
export const ROUGH = 0.04;
/** The strands of the hanging gardens are 20 m long and hang in the air under the cliffs: 7,000 of them were a tenth of the zone's triangles. Longer than this, in
 * metres, a stem's edge may cut twice as deep and its bends four times. */
const LONG = 10;
export const long = (points: readonly Vector3[], grown: number): boolean => SLIM && points.reduce((s, p, i) => (i ? s + p.distanceTo(points[i - 1]) : 0), 0) * grown > LONG;

/** Sides for a round thing of this radius in metres: as asked, or fewer when nobody can tell. */
export function sides(asked: number, radius: number, chord = CHORD): number {
  if (!SLIM || asked <= 3) return asked;
  if (radius <= chord) return 3;
  return Math.min(asked, Math.max(3, Math.ceil(Math.PI / Math.acos(1 - chord / radius))));
}
/** Steps round a ring or a turned shape, by the same rule as a drum's sides, but never fewer than eight to a full turn: a ring shows its corners sooner. */
export const turns = (asked: number, radius: number, arc = Math.PI * 2): number => {
  const part = arc / (Math.PI * 2);
  return SLIM ? Math.min(asked, Math.max(2, Math.ceil(Math.max(8, sides(4096, radius)) * part - 1e-6))) : asked;
};
/** The room makes each point a little lighter or darker by chance, from -1 to 1. Three steps with the same spread look alike, and a file holds them in a third of
 * the bytes: chance can't be packed, and this one is stored for red, green and blue. */
export const chance = (x: number): number => (SLIM ? Math.sign(Math.trunc(x * 1.5)) : x);
/** A pole this thin needs no lids. */
export const openEnds = (radius: number): boolean => SLIM && radius < 0.03;
/** Detail for a blob: -1 is an octahedron. */
export const blobDetail = (asked: number, radius: number): number =>
  !SLIM ? asked : asked === 0 && radius < 0.08 ? -1 : asked === 1 && radius < 0.06 ? 0 : asked;

/** The lids of a drum as fans from their rim, without a point in the middle: the same flat lids with two triangles fewer each. */
export function flatLids(g: BufferGeometry, seg: number): void {
  if (!SLIM || g.groups.length < 2 || seg < 3) return;
  const all = Array.from(g.index!.array), out = all.slice(0, g.groups[0].count);
  for (const lid of g.groups.slice(1)) { const t = all.slice(lid.start, lid.start + lid.count), middle = new Set(t.filter((_, i) => i % 3 === 2)); if (t.length !== seg * 3 || middle.size !== seg) return;
    // Each triangle is (rim, rim, middle), and the middle is stored once for each. Turned round, all start from the first one's rim.
    const first = t[0]; for (let i = 3; i < t.length; i += 3) if (t[i] !== first && t[i + 1] !== first && !same(g, t[i], first) && !same(g, t[i + 1], first)) out.push(first, t[i], t[i + 1]); }
  g.setIndex(out); g.clearGroups();
}
const same = (g: BufferGeometry, a: number, b: number): boolean => { const p = g.attributes.position; return Math.hypot(p.getX(a) - p.getX(b), p.getY(a) - p.getY(b), p.getZ(a) - p.getZ(b)) < 1e-6; };

/** The points of a bending stem that matter. The rest lie on the line between their neighbours, to 25% of its radius (2 to 10 cm). */
export function bends(points: readonly Vector3[], radius: (i: number) => number, slack = 1): number[] {
  const end = points.length - 1;
  if (!SLIM || end < 2) return points.map((_, i) => i);
  const keep = [0];
  const fits = (a: number, b: number): boolean => {
    const p = points[a], d = points[b].clone().sub(p), len = d.length();
    for (let i = a + 1; i < b; i++) {
      const t = (i - a) / (b - a), v = points[i].clone().sub(p), along = v.dot(d) / (len || 1), off = Math.sqrt(Math.max(0, v.lengthSq() - along * along));
      const thick = Math.abs(radius(i) - (radius(a) + (radius(b) - radius(a)) * t));
      if (off + thick > slack * Math.min(0.1, Math.max(0.02, radius(i) * 0.25))) return false;
    }
    return true;
  };
  for (let a = 0; a < end;) { let b = a + 1; while (b < end && fits(a, b + 1)) b++; keep.push(b); a = b; }
  return keep;
}

await Simplifier.ready;
/** Fewer triangles where the surface moves less than `error` metres. The named point data is respected and kept. `drawn`: how much a point's data counts, 1 as
 * much as its place. Below 1, for what is only seen from afar, loose pieces smaller than the error go as well. */
export function simplified(g: BufferGeometry, error: number, keep: readonly string[], drawn = 1): BufferGeometry {
  const pos = new Float32Array(g.attributes.position.array), n = pos.length / 3, size = keep.reduce((s, k) => s + g.attributes[k].itemSize, 0), extra = new Float32Array(n * size);
  let at = 0;
  for (const k of keep) { const a = g.attributes[k]; for (let i = 0; i < n; i++) for (let j = 0; j < a.itemSize; j++) extra[i * size + at + j] = a.getComponent(i, j); at += a.itemSize; }
  let index: Uint32Array = Uint32Array.from(g.index!.array);
  if (SLIM) index = Simplifier.simplifyWithAttributes(index, pos, 3, extra, size, new Array(size).fill(error * drawn), null, 0, error, (drawn < 1 ? ['ErrorAbsolute', 'Prune'] : ['ErrorAbsolute']) as never)[0];
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(pos, 3)); out.setIndex(new BufferAttribute(index, 1));
  const nor = g.attributes.normal, normal = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) normal.set([nor.getX(i), nor.getY(i), nor.getZ(i)], i * 3);
  out.setAttribute('normal', new BufferAttribute(normal, 3));
  for (const k of keep) out.setAttribute(k, g.attributes[k]);
  return out;
}

/** How many metres of error a point is worth whose path or rock is wholly wrong. */
const WEAR = .25;
/** The lawns' solid shape: feet stand on it, so it keeps to 10 cm, and what nobody walks on to 90. Once only: a second pass moved the cliffs so far that the ground
 * stood open below the road at the east and south borders. */
export const ground = (verts: Float32Array, index: Uint32Array): Uint32Array => (SLIM ? land(verts, index, .1, .9) : index);
/** A solid shape with fewer triangles: nobody feels a few cm underfoot on a hillside. Unused points are dropped. */
export function coarser(verts: Float32Array, index: Uint32Array, error: number): { verts: Float32Array; index: Uint32Array } {
  if (!SLIM || index.length < 600) return { verts, index };
  const less = Simplifier.simplify(index, verts, 3, 0, error, ['ErrorAbsolute'] as never)[0], to = new Int32Array(verts.length / 3).fill(-1), kept: number[] = [];
  const out = less.map((i) => { if (to[i] < 0) { to[i] = kept.length / 3; kept.push(verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2]); } return to[i]; });
  return { verts: Float32Array.from(kept), index: out };
}

/**
 * The islands: lawns keep their shape to `top` metres, since feet and plants stand on them, cliffs and undersides to `side`. The edges
 * between the two stay as they are, so nothing can open there. `wears`: rock and path of each point, which the shader paints from. Without it a
 * path over flat ground went with the points that carried it: half of all paths, and the one at the west gate.
 */
export function land(verts: Float32Array, index: Uint32Array, top: number, side: number, wears?: BufferAttribute): Uint32Array {
  const lawn: number[] = [], cliff: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3], ux = verts[b] - verts[a], uy = verts[b + 1] - verts[a + 1], uz = verts[b + 2] - verts[a + 2], vx = verts[c] - verts[a], vy = verts[c + 1] - verts[a + 1], vz = verts[c + 2] - verts[a + 2];
    const y = uz * vx - ux * vz, size = Math.hypot(uy * vz - uz * vy, y, ux * vy - uy * vx); (y > .72 * size ? lawn : cliff).push(index[i], index[i + 1], index[i + 2]);
  }
  const less = (list: number[], error: number): Uint32Array => (list.length ? Simplifier.simplify(Uint32Array.from(list), verts, 3, 0, error, ['ErrorAbsolute', 'LockBorder'] as never)[0] : new Uint32Array(0));
  const worn = (list: number[]): Uint32Array => { if (!list.length || !wears) return less(list, top); const n = verts.length / 3, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = wears.getX(i); a[i * 2 + 1] = wears.getY(i); }
    return Simplifier.simplifyWithAttributes(Uint32Array.from(list), verts, 3, a, 2, [WEAR, WEAR], null, 0, top, ['ErrorAbsolute', 'LockBorder'] as never)[0]; };
  const parts = [worn(lawn), less(cliff, side)], out = new Uint32Array(parts.reduce((s, p) => s + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** How far below an island's rim its underside begins, and to how many metres that keeps its shape: one passes there in the air. */
const UNDER = 8, KEEL = .5;
const upward = (v: Float32Array, a: number, b: number, c: number): [number, number] => {
  const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], vx = v[c] - v[a], vy = v[c + 1] - v[a + 1], vz = v[c + 2] - v[a + 2], y = uz * vx - ux * vz;
  return [y, Math.hypot(uy * vz - uz * vy, y, ux * vy - uy * vx)];
};
/** The height of an island's rim: a tenth of its lawns lie lower. */
export function rimOf(verts: Float32Array, index: Uint32Array): number {
  const lawns: [number, number][] = []; let all = 0, sum = 0;
  for (let i = 0; i < index.length; i += 3) { const [y, size] = upward(verts, index[i] * 3, index[i + 1] * 3, index[i + 2] * 3); if (y > .72 * size) { lawns.push([verts[index[i] * 3 + 1], size]); all += size; } }
  for (const [h, size] of lawns.sort((a, b) => a[0] - b[0])) if ((sum += size) > all * .1) return h;
  return -Infinity;
}
/** An island in two: what lies near its rim as `land` thins it, its underside coarser. The edge between the two stays, so nothing opens. */
export function island(verts: Float32Array, index: Uint32Array, rim: number, top: number, side: number, wears?: BufferAttribute): Uint32Array {
  if (!SLIM) return index;
  const near: number[] = [], under: number[] = [];
  for (let i = 0; i < index.length; i += 3) (Math.max(...[0, 1, 2].map((k) => verts[index[i + k] * 3 + 1])) < rim - UNDER ? under : near).push(index[i], index[i + 1], index[i + 2]);
  const parts = [near.length ? land(verts, Uint32Array.from(near), top, side, wears) : new Uint32Array(0), under.length ? Simplifier.simplify(Uint32Array.from(under), verts, 3, 0, KEEL, ['ErrorAbsolute', 'LockBorder'] as never)[0] : new Uint32Array(0)];
  const out = new Uint32Array(parts[0].length + parts[1].length); out.set(parts[0]); out.set(parts[1], parts[0].length); return out;
}

/** An islet, up to `wide` metres, is seen whole and from close by. It gets the coarsest shape that no point of the room's lies further from than `off` metres. The errors
 * a simplifier is given are no such promise: at 20 and 50 cm, in two pieces as `island` cuts, some islets lost 1.8 m at a corner. */
const ISLET = { wide: 32, off: .3, errors: [.3, .2, .15, .1, .07, .05] };
/** What hangs together, by place: one shape may hold dozens of islets. */
function pieces(verts: Float32Array, index: Uint32Array): number[][] {
  const at = new Map<string, number>(), of = new Map<number, number>(), up: number[] = [], top = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (const i of index) if (!of.has(i)) { const key = [0, 1, 2].map((c) => verts[i * 3 + c].toFixed(3)).join(); let k = at.get(key); if (k === undefined) { k = up.length; up.push(k); at.set(key, k); } of.set(i, k); }
  for (let i = 0; i < index.length; i += 3) { const k = top(of.get(index[i])!); up[top(of.get(index[i + 1])!)] = k; up[top(of.get(index[i + 2])!)] = k; }
  const all = new Map<number, number[]>(); for (let i = 0; i < index.length; i += 3) { const k = top(of.get(index[i])!), l = all.get(k) ?? []; if (!l.length) all.set(k, l); l.push(index[i], index[i + 1], index[i + 2]); }
  return [...all.values()];
}
/** How far the furthest of the points `index` uses lies from the shape `less`. */
function off(verts: Float32Array, index: ArrayLike<number>, less: Uint32Array): number {
  const at = (i: number): Vector3 => new Vector3(verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2]), faces: Triangle[] = [], near = new Vector3(); let most = 0;
  for (let i = 0; i < less.length; i += 3) faces.push(new Triangle(at(less[i]), at(less[i + 1]), at(less[i + 2])));
  for (const i of new Set(Array.from(index))) { const p = at(i); let d = Infinity; for (const f of faces) { d = Math.min(d, f.closestPointToPoint(p, near).distanceToSquared(p)); if (d < most) break; } most = Math.max(most, d); }
  return Math.sqrt(most);
}
/** The shell of an island, or of islets, without ledges. */
export function shell(verts: Float32Array, index: Uint32Array, rim: number, top: number, side: number, wears: BufferAttribute): Uint32Array {
  if (!SLIM) return index;
  const large: number[] = [], out: number[] = [];
  for (const part of pieces(verts, index)) {
    const wide = Math.max(...[0, 2].map((c) => { let lo = Infinity, hi = -Infinity; for (const i of part) { lo = Math.min(lo, verts[i * 3 + c]); hi = Math.max(hi, verts[i * 3 + c]); } return hi - lo; }));
    if (wide > ISLET.wide) { for (const i of part) large.push(i); continue; }
    const whole = Uint32Array.from(part), path = part.some((i) => wears.getY(i) > .02); let best: Uint32Array = whole;
    if (path) best = land(verts, whole, .1, .1, wears);
    else for (const e of ISLET.errors) { const less = Simplifier.simplify(whole, verts, 3, 0, e, ['ErrorAbsolute', 'LockBorder'] as never)[0]; if (less.length && off(verts, part, less) <= ISLET.off) { best = less; break; } }
    for (const i of best) out.push(i);
  }
  if (large.length) for (const i of island(verts, Uint32Array.from(large), rim, top, side, wears)) out.push(i);
  return Uint32Array.from(out);
}
