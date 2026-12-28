// The country past the edge, which the room has as land: four ranks of mesas, the canyon running on both ways and the plain out to the horizon. Other
// zones stand there in this world, so here it is a picture round the sky (shaders/sky.ts), seen only by who is in this zone. The sky moves it as one
// walks, as if it stood 2,700 m off, where the great mesas are; the low knobs before them stand nearer, and move a little too little.
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { BufferAttribute, BufferGeometry, Mesh, type Texture } from 'three';
import { around, pixels, surface, type Around, type Space } from '@engine2/sdk';
import { MIDDLE } from '../shaders/common.ts';
import { beyond as land } from '../shaders/beyond.ts';

/** How high it is seen from: somebody on the mesa, by the edge. */
const EYE = 6, MAP = 1024;
const open = (name: string): Uint8Array => new Uint8Array(brotliDecompressSync(readFileSync(new URL(`../assets/world/${name}.br`, import.meta.url))));
interface Far { verts: number; indices: number; pieces: { v: number; i: number; vo: number; io: number }[]; plain: { v: number; sectors: { io: number; i: number }[] } }

export function beyond(space: Space, T: Record<string, Texture>): Around {
  const far = (JSON.parse(new TextDecoder().decode(open('manifest.json'))) as { far: Far }).far, pos = new Float32Array(open('far.pos.bin').buffer), att = open('far.att.bin'), idx = new Uint16Array(open('far.idx.bin').buffer);
  const map = pixels(open('far.map.bin'), MAP, MAP, { name: 'the plain', srgb: false }), wear = (plain: number) => surface(land, { noise: T.noise, strata: T.strata, map, plain });
  /** The room lights these by their facets, so no two triangles share a point. */
  const facets = (list: readonly number[], at: (i: number) => [number, number, number], tell: (i: number) => [number, number, number, number, number]): BufferGeometry => {
    const P = new Float32Array(list.length * 3), C = new Float32Array(list.length * 3), A = new Float32Array(list.length * 4), g = new BufferGeometry();
    list.forEach((i, n) => { const [x, y, z] = at(i), [bed, ...rest] = tell(i); P.set([x - MIDDLE, y - MIDDLE, z - MIDDLE], n * 3); C[n * 3] = bed; A.set(rest, n * 4); });
    g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('color', new BufferAttribute(C, 3)); g.setAttribute('aFar', new BufferAttribute(A, 4)); g.computeVertexNormals(); return g;
  };
  const rocks: number[] = [], plain: number[] = [], from = far.verts * 4;
  for (const p of far.pieces) for (let k = 0; k < p.i; k++) rocks.push(idx[p.io + k]! + p.vo);
  for (const s of far.plain.sectors) for (let k = 0; k < s.i; k++) plain.push(idx[far.indices + s.io + k]!);
  const rock = new Mesh(facets(rocks, (i) => [pos[i * 4]!, pos[i * 4 + 1]!, pos[i * 4 + 2]!], (i) => [pos[i * 4 + 3]!, att[i * 4]! / 255, att[i * 4 + 1]! / 255, att[i * 4 + 2]! / 255, att[i * 4 + 3]! / 255]), wear(0));
  const floor = new Mesh(facets(plain, (i) => [pos[from + i * 3]!, pos[from + i * 3 + 1]!, pos[from + i * 3 + 2]!], () => [0, 1, 1, 1, .5]), wear(1));
  rock.name = 'mesas'; floor.name = 'plain';
  return around(space, [rock, floor], { name: 'the country past the edge', from: [0, EYE, 0], radius: 2700, low: -24, high: 312, width: 4096, height: 208, smooth: 3, near: 100, reach: 40000, air: false, outline: true, land: () => true });
}
