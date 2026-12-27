// The four numbers the forest floor's shader mixes by: moss, trodden, rocky and wet. The room works them out for each point of its ground.
import { BufferAttribute, type BufferGeometry } from 'three';
import type { Mesh } from 'three';
import type { Zone } from '@engine2/sdk';
import { GRID_HALF } from './room/world/layout.ts';
import { Terrain } from './room/world/terrain.ts';

type Vertex = (i: number, j: number, pos: Float32Array, nor: Float32Array, splat: Float32Array, at: number) => void;
export function dress(zone: Zone): void {
  const pieces = zone.scene.children.filter((o) => (o as Mesh).isMesh && (o as Mesh).geometry.getAttribute('uv')) as Mesh[];
  for (const piece of pieces) one(piece.geometry);
}
function one(g: BufferGeometry): void {
  const p = g.getAttribute('position'), n = p.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), splat = new Float32Array(n * 4), vertex = (Terrain as unknown as { vertex: Vertex }).vertex;
  for (let i = 0; i < n; i++) vertex(Math.round((p.getX(i) + GRID_HALF) / Terrain.STEP), Math.round((p.getZ(i) + GRID_HALF) / Terrain.STEP), pos, nor, splat, i);
  // How far each point lies above the water beside it, up to where that no longer shows.
  for (let i = 0; i < n; i++) splat[i * 4 + 3] = Math.min(1.5, Math.max(-1.5, pos[i * 3 + 1] - splat[i * 4 + 3]));
  g.setAttribute('splat', new BufferAttribute(splat, 4)); g.setAttribute('normal', new BufferAttribute(nor, 3));
}
