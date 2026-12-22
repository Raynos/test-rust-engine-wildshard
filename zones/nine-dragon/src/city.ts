// Builds the nine levels and what joins them, and paints the picture of all their neon light.
import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, Mesh, type Group, type Texture } from 'three';
import { solid } from '@engine2/sdk';
import { GRID, TILES } from '../shaders/common.ts';
import type { BoxCol, TriCol } from './room/world/ctx.ts';
import { buildLevel } from './room/world/level.ts';
import { buildShafts } from './room/world/shaft.ts';
import { signAtlas } from './room/world/signs.ts';
import { levelAt, LEVEL_COUNT } from './room/core/constants.ts';

export interface City { levels: { level: number; groups: Group[]; solids: Mesh }[]; neon: Texture }

export async function buildCity(letters: Texture, only?: readonly number[]): Promise<City> {
  const atlas = signAtlas(letters), shafts = buildShafts(atlas), size = GRID * TILES, light = new Uint8Array(size * size * 4);
  // A level that isn't built gives no light.
  for (let i = 3; i < light.length; i += 4) light[i] = 255;
  const levels: City['levels'] = [];
  for (let level = 1; level <= LEVEL_COUNT; level++) {
    if (only && !only.includes(level)) continue;
    const built = await buildLevel(level, atlas, async () => {});
    paintLight(light, level, built.light);
    const boxes = [...built.colliders, ...shafts.colliders.filter((c) => levelAt(c.y) === level)];
    levels.push({ level, groups: [built.group, shafts.groups[level]!], solids: solids(level, boxes, built.tris, shafts.tris) });
  }
  const neon = new DataTexture(light, size, size);
  neon.name = 'neon';
  neon.wrapS = neon.wrapT = ClampToEdgeWrapping;
  return { levels, neon };
}

/** As the original did it: one soft pass, then the square root, so faint light keeps its steps. */
function paintLight(out: Uint8Array, level: number, light: Float32Array): void {
  const R = GRID, N = R * TILES, tx = (level - 1) % TILES, ty = Math.floor((level - 1) / TILES);
  for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) for (let k = 0; k < 3; k++) {
    let sum = 0, weight = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const a = i + di, b = j + dj, w = di === 0 && dj === 0 ? 2 : 1;
      if (a < 0 || b < 0 || a >= R || b >= R) continue;
      sum += light[(b * R + a) * 3 + k] * w; weight += w;
    }
    out[((ty * R + j) * N + tx * R + i) * 4 + k] = Math.min(255, Math.round(Math.sqrt(Math.min(1, (sum / weight) * 0.017)) * 255));
  }
}

/** What people stand on and bump into: the original's own boxes and slopes, as one hidden shape for each level. */
function solids(level: number, boxes: readonly BoxCol[], ...slopes: TriCol[]): Mesh {
  const pos: number[] = [], idx: number[] = [];
  for (const b of boxes) {
    const at = pos.length / 3, c = Math.cos(b.rotY), s = Math.sin(b.rotY);
    for (let i = 0; i < 8; i++) { const x = i & 1 ? b.hx : -b.hx, y = i & 2 ? b.hy : -b.hy, z = i & 4 ? b.hz : -b.hz; pos.push(b.x + x * c + z * s, b.y + y, b.z - x * s + z * c); }
    for (const f of [[0, 4, 6, 2], [1, 3, 7, 5], [2, 6, 7, 3], [0, 1, 5, 4], [0, 2, 3, 1], [4, 5, 7, 6]]) idx.push(at + f[0], at + f[1], at + f[2], at + f[0], at + f[2], at + f[3]);
  }
  for (const t of slopes) for (let i = 0; i < t.idx.length; i += 3) {
    const corner = [t.idx[i], t.idx[i + 1], t.idx[i + 2]];
    if (levelAt((t.verts[corner[0] * 3 + 1] + t.verts[corner[1] * 3 + 1] + t.verts[corner[2] * 3 + 1]) / 3) !== level) continue;
    for (const v of corner) { idx.push(pos.length / 3); pos.push(t.verts[v * 3], t.verts[v * 3 + 1], t.verts[v * 3 + 2]); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3));
  g.setIndex(new BufferAttribute(Uint32Array.from(idx), 1));
  g.computeVertexNormals();
  const mesh = solid(new Mesh(g), { surface: 'stone' });
  mesh.name = `level ${level} solid`; mesh.visible = false;
  return mesh;
}
