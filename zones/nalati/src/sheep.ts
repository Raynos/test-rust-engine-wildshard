// A sheep of the flocks (the room: public/bodies/sheep-mid.glb with its fleeces in actors/beast-body.ts), standing still.
// The room draws her fleece with cards of fur. Here only her hide is taken, pushed out to where the fur's tips are.
import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { BufferAttribute, BufferGeometry, Color, Matrix4, Object3D, Vector3 } from 'three';

/** The fleeces: the wool, the bare head and legs, the weathered tips along the back, the soiled wool low on her. */
const COATS = { cream: [0xcfc6ae, 0x2c2622, 0xece6d4, 0xa89068], rust: [0xc8bc9f, 0x6a4630, 0xe6dcc4, 0xa0825a], russet: [0x8a6244, 0x2e1e16, 0xb08c66, 0x70482c], black: [0x3a322d, 0x151211, 0x5c5148, 0x4b3b2c] } as const;
export type Coat = keyof typeof COATS;
/** A fleece by her own number: most of a flock is pale, with brown and black ones through it. */
export const coatOf = (n: number): Coat => { const r = Math.abs(Math.sin(n * 91.7 + 3.1) * 43758.5453) % 1; return r < .46 ? 'cream' : r < .7 ? 'rust' : r < .88 ? 'russet' : 'black'; };
/** How far each bone of the neck bends to bring her mouth to the grass, radians. */
const GRAZES = { neck1: 1.3, neck2: .5, head: -.8 } as const;
/** How far the fleece stands off the hide, metres. */
const WOOL = .022;

const READ = { 5121: [1, 'readUInt8'], 5123: [2, 'readUInt16LE'], 5126: [4, 'readFloatLE'] } as const, PARTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export async function sheep(coat: Coat, grazes: boolean): Promise<BufferGeometry> {
  const file = readFileSync(new URL('../assets/bodies/sheep-mid.glb', import.meta.url)), long = file.readUInt32LE(12), json = JSON.parse(file.toString('utf8', 20, 20 + long)), bin = 28 + long;
  const read = (i: number): { k: number; n: number; v: number[] } => {
    const a = json.accessors[i], w = json.bufferViews[a.bufferView], k = PARTS[a.type], [size, how] = READ[a.componentType as keyof typeof READ], step = w.byteStride ?? size * k, from = bin + (w.byteOffset ?? 0) + (a.byteOffset ?? 0), v: number[] = [];
    for (let j = 0; j < a.count; j++) for (let c = 0; c < k; c++) v.push(file[how](from + j * step + c * size) / (a.normalized ? 255 : 1));
    return { k, n: a.count, v };
  };
  const p = json.meshes[0].primitives[0], at = (name: string) => read(p.attributes[name]).v, place = at('POSITION'), normal = at('NORMAL'), look = at('COLOR_0'), uv = at('TEXCOORD_1'), joints = at('JOINTS_0'), weights = at('WEIGHTS_0'), index = read(p.indices).v;

  // Her bones, with the neck bent down if she grazes.
  const bones = json.nodes.map((n: any) => { const o = new Object3D(); if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); if (n.scale) o.scale.fromArray(n.scale); if (grazes && n.name in GRAZES) o.rotateX(GRAZES[n.name as keyof typeof GRAZES]); return o; }) as Object3D[], root = new Object3D();
  json.nodes.forEach((n: any, i: number) => { for (const c of n.children ?? []) bones[i].add(bones[c]); });
  for (const b of bones) if (!b.parent) root.add(b);
  root.updateMatrixWorld(true);
  const skin = json.skins[0], rest = read(skin.inverseBindMatrices).v, moves = skin.joints.map((j: number, i: number) => new Matrix4().multiplyMatrices(bones[j].matrixWorld, new Matrix4().fromArray(rest, i * 16))) as Matrix4[];

  // The coat as shares of the four colours, painted in a map: red the dark, green the pale, blue the soiled, alpha the tone.
  const im = await loadImage(readFileSync(new URL('../assets/bodies/sheep/sheep-c-512.webp', import.meta.url))), ctx = createCanvas(im.width, im.height).getContext('2d'); ctx.drawImage(im, 0, 0);
  const map = ctx.getImageData(0, 0, im.width, im.height).data, [wool, points, tips, soiled] = COATS[coat].map((c) => new Color(c));
  const kept = new Map<number, number>(), pos: number[] = [], nor: number[] = [], col: number[] = [], tris: number[] = [], v = new Vector3(), q = new Vector3(), sum = new Vector3(), c = new Color();
  const point = (i: number): number => {
    let to = kept.get(i); if (to !== undefined) return to;
    kept.set(i, (to = pos.length / 3));
    const hide = look[i * 4 + 3] > .95;
    c.setRGB(look[i * 4], look[i * 4 + 1], look[i * 4 + 2]);
    let deep = 0;
    if (hide) {
      const x = Math.min(im.width - 1, Math.floor(uv[i * 2] * im.width)), y = Math.min(im.height - 1, Math.floor(uv[i * 2 + 1] * im.height)), o = (y * im.width + x) * 4, [dark, pale, warm, tone] = [0, 1, 2, 3].map((k) => map[o + k] / 255), rest = Math.max(0, 1 - dark - pale - warm);
      deep = look[i * 4 + 1];
      for (const k of ['r', 'g', 'b'] as const) c[k] = (wool[k] * rest + points[k] * dark + tips[k] * pale + soiled[k] * warm) * (.3 + 1.4 * tone);
    }
    for (const [from, push, out] of [[place, deep * WOOL, pos], [normal, 0, nor]] as const) {
      v.fromArray(from, i * 3); if (push) v.addScaledVector(q.fromArray(normal, i * 3), push);
      sum.set(0, 0, 0);
      for (let k = 0; k < 4; k++) { const w = weights[i * 4 + k]; if (w) { q.copy(v); if (from === normal) q.transformDirection(moves[joints[i * 4 + k]]); else q.applyMatrix4(moves[joints[i * 4 + k]]); sum.addScaledVector(q, w); } }
      if (from === normal) sum.normalize();
      out.push(sum.x, sum.y, sum.z);
    }
    col.push(c.r, c.g, c.b);
    return to;
  };
  for (let t = 0; t < index.length; t += 3) if (Math.abs(look[index[t] * 4 + 3] - .8) > .05) tris.push(point(index[t]), point(index[t + 1]), point(index[t + 2]));
  const g = new BufferGeometry(), put = (name: string, a: number[], k: number): void => void g.setAttribute(name, new BufferAttribute(Float32Array.from(a), k));
  put('position', pos, 3); put('normal', nor, 3); put('color', col, 3); put('aData', new Array(kept.size * 2).fill(0), 2); g.setIndex(tris); g.name = `sheep ${coat}${grazes ? ', grazing' : ''}`;
  return g;
}

/** Two flocks, as the room's own game leaves them after 1 seconds of grazing with nobody near (play/skylife.ts): no two touch then. x, z, and where she looks. */
export const FLOCKS: readonly (readonly [number, number, number])[] = [
  // round the camp's corral
  [69.62, 102.77, 0.68], [69.69, 106.08, 0.19], [70.83, 101.44, -0.5], [72.85, 109.78, -1.41], [68.56, 105.71, 0.61], [64.64, 111.61, 1.69],
  [71.71, 107.98, 1.51], [74.94, 111.76, -0.96], [67.75, 109.54, 2.2], [70.32, 109.97, 2.14], [75.06, 107.35, 1.47], [71.34, 112.61, 0.85],
  [70.9, 103.82, -2.84], [66.06, 108.23, 0.34], [71.88, 109.18, 1.48], [73.24, 104.99, 2.75], [73.67, 102.15, 0.55], [69.94, 107.34, 2.39],
  // in the meadow over the river
  [-44.4, 71.79, 1.54], [-42.56, 74.63, 0.77], [-48.9, 65.97, 0.66], [-50.63, 66.81, 2.78], [-41.42, 74.1, 2.97], [-41.42, 65.86, 0.97],
  [-50.08, 67.88, 0.8], [-43.81, 69.47, 0.34], [-52.18, 73.17, 1.57], [-50.46, 73.25, -1.89], [-45.85, 65.54, 0.03], [-42.17, 76.53, 0.71],
];
