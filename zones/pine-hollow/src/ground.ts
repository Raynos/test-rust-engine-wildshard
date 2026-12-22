// The four numbers the forest floor's shader mixes by: moss, trodden, rocky and wet. The room works them out for each point of its ground.
import { BufferAttribute, type BufferGeometry } from 'three';
import { GRID_HALF } from './room/world/layout.ts';
import { Terrain } from './room/world/terrain.ts';

type Vertex = (i: number, j: number, pos: Float32Array, nor: Float32Array, splat: Float32Array, at: number) => void;
export function dress(g: BufferGeometry): BufferGeometry {
  const p = g.getAttribute('position'), n = p.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), splat = new Float32Array(n * 4), vertex = (Terrain as unknown as { vertex: Vertex }).vertex;
  for (let i = 0; i < n; i++) vertex(Math.round((p.getX(i) + GRID_HALF) / Terrain.STEP), Math.round((p.getZ(i) + GRID_HALF) / Terrain.STEP), pos, nor, splat, i);
  g.setAttribute('splat', new BufferAttribute(splat, 4)); g.setAttribute('normal', new BufferAttribute(nor, 3));
  return g;
}
