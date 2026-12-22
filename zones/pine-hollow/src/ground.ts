// The four numbers the forest floor's shader mixes by: moss, trodden, rocky and wet. The room works them out for each point of its ground.
import { BufferAttribute, type BufferGeometry } from 'three';
import type { Mesh } from 'three';
import type { Zone } from '@engine2/sdk';
import { GRID_HALF } from './room/world/layout.ts';
import { Terrain } from './room/world/terrain.ts';

type Vertex = (i: number, j: number, pos: Float32Array, nor: Float32Array, splat: Float32Array, at: number) => void;
/** The land and, in the travel version, its roads, which are trodden earth like the room's own tracks. */
export function dress(zone: Zone): void {
  const pieces = zone.scene.children.filter((o) => (o as Mesh).isMesh && (o as Mesh).geometry.getAttribute('uv')) as Mesh[];
  for (const piece of pieces) one(piece.geometry, zone);
}
function one(g: BufferGeometry, zone: Zone): void {
  const p = g.getAttribute('position'), n = p.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), splat = new Float32Array(n * 4), vertex = (Terrain as unknown as { vertex: Vertex }).vertex;
  for (let i = 0; i < n; i++) vertex(Math.round((p.getX(i) + GRID_HALF) / Terrain.STEP), Math.round((p.getZ(i) + GRID_HALF) / Terrain.STEP), pos, nor, splat, i);
  if (zone.roads.length) for (let i = 0; i < n; i++) {
    let far = Infinity; for (const r of zone.roads) { const s = r.at(p.getX(i), p.getZ(i)); if (s) far = Math.min(far, s.far - r.half); }
    // Worn to the edge of the road, then a metre or two of verge; no puddle or bog of the room's stays under it.
    const worn = Math.min(1, Math.max(0, 1 - far / 2.2)); if (worn > 0) { splat[i * 4] *= 1 - worn; splat[i * 4 + 1] = Math.max(splat[i * 4 + 1] * (1 - worn), worn * 0.66); splat[i * 4 + 2] *= 1 - worn; splat[i * 4 + 3] *= 1 - worn; }
  }
  g.setAttribute('splat', new BufferAttribute(splat, 4)); if (!zone.roads.length) g.setAttribute('normal', new BufferAttribute(nor, 3));
}
