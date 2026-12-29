// Cut: how V4 of the room draws many things in one go. Its merged shapes hold every step of detail and the shadow's own set in one list, which only
// its renderer can read. Here each piece stays by itself and shows its fine set, as the converter takes it.
import { BufferAttribute, BufferGeometry, Group, Mesh, type Material } from 'three';

interface Slab { pos: Float32Array; nor: Float32Array; indices: Uint16Array; fine: number }
/** The land in its squares (the room: gfx/terrain-batch.ts). */
export function terrainBatch(slabs: Slab[], material: Material, ..._: unknown[]): Group {
  const all = new Group(); all.name = 'Terrain';
  for (const s of slabs) {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(s.pos, 3)); g.setAttribute('normal', new BufferAttribute(s.nor, 3));
    g.setIndex(new BufferAttribute(s.indices, 1)); g.setDrawRange(0, s.fine); all.add(new Mesh(g, material));
  }
  return all;
}
/** One shadow for many small casters (the room: gfx/rigid-casters.ts). Each throws its own here. */
export const batchRigidCasters = (..._: unknown[]): null => null;
export const looseCasters = (..._: unknown[]): { begin(..._: unknown[]): void; end(): void } => ({ begin() {}, end() {} });
