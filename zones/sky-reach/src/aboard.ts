// The whale and the great ship, lighter where nobody can tell. Wherever one stands under their way they are asked for whole, since the box that says how near they are
// goes round the way as well: 460,000 triangles of 600,000 on everything that moves. The kit takes no distance for what moves, so the shapes themselves have to be lighter.
import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Matrix4, Quaternion, Vector3, type Mesh, type Object3D } from 'three';
import type { SurfaceMaterial } from '@engine2/sdk';
import { chosen, piecesOf } from './leave.ts';
import type { Loop } from './motion.ts';
import { simplified } from './slim.ts';
import { allRound, shows } from './unseen.ts';

/** Only what holds more triangles than this: the two of them. */
const HEAVY = 100_000;
/** The four gates, the town and the market's floor, in metres of the zone, at the height of an eye. */
const EYES = [[-236, 2.2, 0], [236, 2.7, 0], [0, 2.4, -236], [0, 1.8, 236], [-133, 16, 44], [-150, 8, 10]].map(([x, y, z]) => new Vector3(x, y, z));
/** What those eyes see may be this share of the nearest way to them off the room's shape, half a dot on a screen of 2234 rows, and loose bits of two dots go. */
const HALF_A_DOT = 1 / 4000, BITS = 1 / 1000;
/** What only somebody sees who flies up to it may be so many metres off, and loose bits shorter than this go: rivets, handles, hoops. */
const FLOWN_TO = .15, BIT_FLOWN_TO = .5;
/** What a point carries, its place on the picture and its colour, counts for so little beside its place. */
const DRAWN = .15;
/** On the whale's back one blade of grass of so many stays where only somebody sees it who flies over. */
const BLADES = 2;
/** These hide nothing behind them, bend in the wind, or are single blades that can't get plainer. */
const SOFT = new Set(['foliage', 'canopy', 'grass', 'cloth', 'lamp', 'glow', 'wind', 'flame']), KEPT = new Set(['canopy', 'grass', 'cloth', 'lamp', 'glow', 'wind', 'flame']);

const shaderOf = (m: Mesh): string => (m.material as SurfaceMaterial).shader?.module.name ?? '';
const placesOf = (mesh: Mesh, home: Matrix4): Matrix4[] => {
  const to = new Matrix4().multiplyMatrices(home, mesh.matrixWorld), many = (mesh as InstancedMesh).isInstancedMesh ? mesh as InstancedMesh : null;
  return many ? Array.from({ length: many.count }, (_, i) => { const at = new Matrix4(); many.getMatrixAt(i, at); return at.premultiply(to); }) : [to];
};

/** `road`: metres of the room under the zone's ground. `moves`: a loop for each thing that moves. */
export function lightenMovers(root: Object3D, loops: ReadonlyMap<Object3D, Loop>, road: number): { things: number; before: number; after: number; by: Record<string, number[]> } {
  root.updateMatrixWorld(true); const out = { things: 0, before: 0, after: 0, by: {} as Record<string, number[]> };
  for (const [thing, loop] of loops) {
    const list: Mesh[] = []; const walk = (o: Object3D): void => { if (!o.visible || (o !== thing && loops.has(o))) return; if ((o as Mesh).isMesh && (o as Mesh).geometry.index) list.push(o as Mesh); o.children.forEach(walk); }; walk(thing);
    const size = (m: Mesh): number => m.geometry.index!.count / 3 * ((m as InstancedMesh).isInstancedMesh ? (m as InstancedMesh).count : 1), all = list.reduce((s, m) => s + size(m), 0); if (all < HEAVY) continue;
    out.things++; out.before += all;
    const home = thing.matrixWorld.clone().invert(), at = new Float32Array(all * 9), hides = new Uint8Array(all), places = list.map((m) => placesOf(m, home)), v = new Vector3(); let n = 0;
    const from = list.map((mesh, i) => { const first = n, p = mesh.geometry.attributes.position, ix = mesh.geometry.index!.array, hard = SOFT.has(shaderOf(mesh)) ? 0 : 1; for (const to of places[i]!) for (let k = 0; k < ix.length; k++) { if (k % 3 === 0) hides[n / 3 | 0] = hard; v.fromBufferAttribute(p, ix[k]!).applyMatrix4(to).toArray(at, n * 3); n++; } return first / 3; });
    const eyes: Vector3[] = [], stands: Vector3[] = [], some = Math.max(1, Math.ceil(loop.keys.length / 96));
    for (let i = 0; i < loop.keys.length; i += some) {
      const [, x, y, z, ...q] = loop.keys[i]!, back = new Quaternion(...q as [number, number, number, number]).normalize().invert();
      for (const e of EYES) {
        const to = new Vector3(e.x - x!, e.y + road - y!, e.z - z!).applyQuaternion(back); stands.push(to); if (i / some % 4 === 0) eyes.push(to.clone().normalize());
      }
    }
    const ever = shows(at, hides, allRound(96), .12, .06), there = shows(at, hides, eyes, .12, .06);
    list.forEach((mesh, i) => {
      const many = (mesh as InstancedMesh).isInstancedMesh ? mesh as InstancedMesh : null, tris = mesh.geometry.index!.count / 3, copies = places[i]!.map((_, c) => c), seen = (of: Uint16Array, c: number): boolean => { for (let t = 0; t < tris; t++) if (of[from[i]! + c * tris + t]) return true; return false; };
      const row = (out.by[`${many ? 'copies of ' : ''}${shaderOf(mesh)}`] ??= [0, 0]), put = (m: Mesh, which: number[]): void => { const n = m.geometry.index!.count / 3 * which.length; out.after += n; row[1]! += n; }; row[0]! += tris * copies.length;
      // Of what stands many times over, the copies that those eyes see at some time keep a shape of their own.
      const parts = many ? [copies.filter((c) => seen(there, c)), copies.filter((c) => !seen(there, c) && seen(ever, c))].filter((w) => w.length) : [copies], made: [Mesh, number[]][] = [];
      for (const which of parts) {
        const g = plainer(mesh, tris, which, (c) => from[i]! + c * tris, ever, there, stands, which.map((c) => places[i]![c]!)); if (!g) continue;
        if (!many || which.length === copies.length) { made.push([mesh, which]); mesh.geometry = g; continue; }
        const some = new InstancedMesh(g, many.material, which.length), at = new Matrix4(), tint = new Color(); some.name = many.name; some.userData = { ...many.userData }; some.position.copy(many.position); some.quaternion.copy(many.quaternion); some.scale.copy(many.scale); some.matrix.copy(many.matrix); some.matrixAutoUpdate = many.matrixAutoUpdate;
        which.forEach((c, k) => { many.getMatrixAt(c, at); some.setMatrixAt(k, at); if (many.instanceColor) { many.getColorAt(c, tint); some.setColorAt(k, tint); } }); mesh.parent!.add(some); made.push([some, which]);
      }
      if (!made.some(([m]) => m === mesh)) away(mesh); for (const [m, which] of made) put(m, which);
    });
  }
  return out;
}

/** The shape of a mesh without what nobody ever sees of these copies, and plainer. Null: nothing is left. */
function plainer(mesh: Mesh, tris: number, copies: number[], first: (copy: number) => number, ever: Uint16Array, there: Uint16Array, stands: readonly Vector3[], to: readonly Matrix4[]): BufferGeometry | null {
  const g = mesh.geometry, shader = shaderOf(mesh), any = (of: Uint16Array, t: number): boolean => copies.some((c) => of[first(c) + t]);
  let keep = Array.from({ length: tris }, (_, t) => t).filter((t) => any(ever, t)); if (!keep.length) return null;
  if (shader === 'grass') { let n = 0; keep = keep.filter((t) => any(there, t) || n++ % BLADES === 0); }
  const now = keep.length < tris ? chosen(g, keep) : g; if (KEPT.has(shader)) { now.userData = g.userData; return now; }
  // Whole loose pieces, so that nothing opens between what is plainer and what isn't.
  const parts = new Map<number, number[]>(), grown = Math.max(...to.map((m) => m.getMaxScaleOnAxis())), v = new Vector3(), names = Object.keys(g.attributes).filter((k) => k !== 'position' && k !== 'normal');
  for (const p of piecesOf(now)) {
    let off = FLOWN_TO, bit = BIT_FLOWN_TO;
    if (p.tris.some((t) => any(there, keep[t]!))) {
      let near = Infinity; for (const m of to) { v.copy(p.middle).applyMatrix4(m); for (const e of stands) near = Math.min(near, v.distanceTo(e)); }
      near = Math.max(10, near - p.size * grown / 2); bit = near * BITS; off = 10 * 2 ** Math.floor(Math.log2(near / 10)) * HALF_A_DOT * 1.4;     // in steps, so that few shapes are cut apart
    }
    if (shader !== 'foliage' && p.size * grown < bit) continue; const l = parts.get(off); if (l) l.push(...p.tris); else parts.set(off, [...p.tris]);
  }
  const less = [...parts].sort((a, b) => a[0] - b[0]).map(([error, t]) => simplified(chosen(now, t.sort((a, b) => a - b)), error / grown, names, DRAWN)).filter((x) => x.index!.count > 0); if (!less.length) return null;
  const all = less.reduce(both); all.userData = g.userData; return all;
}

/** Takes a mesh out. Others may hang on it, and stay where they are. */
function away(mesh: Mesh): void {
  if (mesh.children.length) { const g = new Group(); g.name = mesh.name; g.position.copy(mesh.position); g.quaternion.copy(mesh.quaternion); g.scale.copy(mesh.scale); g.matrix.copy(mesh.matrix); g.matrixAutoUpdate = mesh.matrixAutoUpdate; mesh.parent!.add(g); for (const c of [...mesh.children]) g.add(c); }
  mesh.removeFromParent();
}

function both(a: BufferGeometry, b: BufferGeometry): BufferGeometry {
  const g = new BufferGeometry(), n = a.attributes.position!.count;
  for (const k of Object.keys(a.attributes)) { const x = a.attributes[k]!, y = b.attributes[k]!, all = new Float32Array((x.count + y.count) * x.itemSize); for (let i = 0; i < x.count; i++) for (let j = 0; j < x.itemSize; j++) all[i * x.itemSize + j] = x.getComponent(i, j); for (let i = 0; i < y.count; i++) for (let j = 0; j < x.itemSize; j++) all[(x.count + i) * x.itemSize + j] = y.getComponent(i, j); g.setAttribute(k, new BufferAttribute(all, x.itemSize)); }
  g.setIndex([...a.index!.array, ...[...b.index!.array].map((i) => i + n)]); return g;
}
