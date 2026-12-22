// The travel version stores each random thing that grows (trees, bushes, hanging roots, boulders) in a few shapes, and stamps those. The room grows every one anew.
// A stamp goes on a builder, and is placed as copies where the builder's leaves are hung (render/canopy.ts, growLeaves).
import { Group, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material, type Mesh, type Object3D } from 'three';
import { growLeaves } from './room/render/canopy.ts';
import { propMaterial } from './room/render/materials.ts';
import { MeshBuilder } from './room/util/meshBuilder.ts';
import { travel } from './travel.ts';

interface Shape { props: BufferGeometry | null; leaves: { geometry: BufferGeometry; material: Material } | null }
const shapes = new Map<string, Shape>(), waiting = new WeakMap<MeshBuilder, Map<string, Matrix4[]>>();

/** A number from 0 to n - 1 that belongs to a place. */
export const pickAt = (x: number, z: number, n: number): number => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return Math.floor((s - Math.floor(s)) * n) % n; };
/** Where a stamp goes: its foot, its turn, and its size along each of its own axes. */
export const stand = (x: number, y: number, z: number, turn: number, sx: number, sy = sx, sz = sx): Matrix4 => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn), new Vector3(sx, sy, sz));

/** In the travel version: puts one more of `key` on the builder and says true. `make` builds it the first time, `at` being where on the x axis it stands, so each key can grow its own way. */
export function stamp(b: MeshBuilder, key: string, matrix: Matrix4, make: (own: MeshBuilder) => void, at = 0): boolean {
  if (!travel.on) return false;
  if (!shapes.has(key)) {
    const own = new MeshBuilder(), hold = new Group(); make(own);
    growLeaves(own, hold, { onView: [] } as never);
    const leaves = hold.children.find((o) => o.name === 'Wind in the canopy') as Mesh | undefined;
    shapes.set(key, { props: own.isEmpty() ? null : own.build(), leaves: leaves ? { geometry: leaves.geometry, material: leaves.material as Material } : null });
  }
  let list = waiting.get(b); if (!list) waiting.set(b, (list = new Map()));
  (list.get(key) ?? list.set(key, []).get(key)!).push(matrix.multiply(new Matrix4().makeTranslation(-at, 0, 0)));
  return true;
}

const later: (() => void)[] = [];
/** Remembers what a builder's stamps hang on: the same as its mesh. */
export function hangStamps(b: MeshBuilder, parent: Object3D): void { const list = waiting.get(b); if (list) { waiting.delete(b); later.push(() => hang(list, parent)); } }
/** Hangs them all. Only after the movers are found: those are looked up by their place among their parent's children. */
export function placeStamps(): void { for (const f of later.splice(0)) f(); }
function hang(list: Map<string, Matrix4[]>, parent: Object3D): void {
  for (const [key, matrices] of list) {
    const { props, leaves } = shapes.get(key)!;
    for (const [geometry, material] of [[props, propMaterial()], [leaves?.geometry, leaves?.material]] as const) {
      if (!geometry || !material) continue;
      const copies = new InstancedMesh(geometry, material, matrices.length); matrices.forEach((m, i) => copies.setMatrixAt(i, m)); copies.name = key.split(' ')[0]; copies.userData.stamp = true; parent.add(copies);
    }
  }
}
