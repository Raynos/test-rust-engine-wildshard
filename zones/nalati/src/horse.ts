// The rider's horse, standing at rest: one shape for coats of every colour (the room: public/horse/horse.glb and its coat in actors/horse-body.ts).
import { readFileSync } from 'node:fs';
import { BufferAttribute, BufferGeometry } from 'three';

const PARTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
export function horse(mark = .5): BufferGeometry {
  const file = readFileSync(new URL('../assets/horse/horse.glb', import.meta.url)), long = file.readUInt32LE(12), json = JSON.parse(file.toString('utf8', 20, 20 + long)), bin = 28 + long;
  const read = (i: number): { n: number; k: number; v: number[] } => {
    const a = json.accessors[i], w = json.bufferViews[a.bufferView], k = PARTS[a.type], [size, get, most] = ({ 5121: [1, (o: number) => file.readUInt8(o), 255], 5120: [1, (o: number) => file.readInt8(o), 127], 5122: [2, (o: number) => file.readInt16LE(o), 32767], 5123: [2, (o: number) => file.readUInt16LE(o), 65535], 5125: [4, (o: number) => file.readUInt32LE(o), 1], 5126: [4, (o: number) => file.readFloatLE(o), 1] } as Record<number, [number, (o: number) => number, number]>)[a.componentType];
    const from = bin + (w.byteOffset ?? 0) + (a.byteOffset ?? 0), step = w.byteStride ?? size * k, v: number[] = [];
    for (let j = 0; j < a.count; j++) for (let c = 0; c < k; c++) v.push(get(from + j * step + c * size) / (a.normalized ? most : 1));
    return { n: a.count, k, v };
  };
  const p = json.meshes[0].primitives[0], mask = read(p.attributes.COLOR_0), col: number[] = [];
  for (let i = 0; i < mask.n; i++) {
    // The file's colour is not a colour: r coat, g points, b white, a the kind. Below .7 it is: hooves, eyes and tack. The shader (hide) puts the coat on.
    const [r, g, b, kind] = mask.v.slice(i * 4, i * 4 + 4), t = b > .001 ? Math.min(1, Math.max(0, (b - mark + .025) / .05)) : 0;
    col.push(...(kind < .7 ? [r, g, b, 0] : kind < .9 ? [0, 1, 0, 1] : [r * (1 - t), g * (1 - t), t, 1]));
  }
  const g = new BufferGeometry(), put = (name: string, v: number[], k: number): void => void g.setAttribute(name, new BufferAttribute(Float32Array.from(v), k));
  put('position', read(p.attributes.POSITION).v, 3); put('normal', read(p.attributes.NORMAL).v, 3); put('color', col, 4); put('aData', new Array(mask.n * 2).fill(0), 2);
  g.setIndex(read(p.indices).v); g.rotateY(Math.PI); g.name = 'horse';      // its nose looks to +z there, and to -z here
  return g;
}
