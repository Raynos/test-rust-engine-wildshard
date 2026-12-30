// What the room's districts set out of its art catalogue: stalls, crates, pots, kites, a fish tank (tools/pack-things.ts wrote it down). Every kind is stored once, and copies of it stand where the room has them.
import { existsSync, readFileSync } from 'node:fs';
import { castsShadow, far } from '@engine2/sdk';
import { BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Vector3, type Group, type Material } from 'three';
import { copyStays } from './large.ts';
import { stands, type Stood } from './whole.ts';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

interface Kind { name: string; corners: number; triangles: number; v: [number, number]; i: [number, number]; reach: number; drop: number; dirt: number; wears: Record<string, [number, number, number, number, /** its colour, where it is paint of one colour */ number?, number?, number?]>; at: [string, ...number[]][] }
const file = (name: string): URL => new URL(`../assets/${name}`, import.meta.url);
/** m: they thin out and are gone, by how large they are. (Ten times and thirty times a thing's own size still shows it as some dots) */
const leaves = (reach: number): { thin: number; gone: number } => { const gone = Math.min(176, Math.max(40, Math.round(reach * 90))); return { thin: Math.round(gone * .78), gone }; };

/** Which triangles belong to a thin sheet and not to a body: in each connected part the faces of a body look all ways and cancel each other out, those of a sheet look one way. The room draws both sides of everything; here only those have two */
const SHEET = .35;
function sheets(place: Float32Array, index: Uint32Array): Uint8Array {
  const n = place.length / 3, up = new Int32Array(n), first = new Map<string, number>(), root = (a: number): number => { while (up[a] !== a) a = up[a] = up[up[a]!]!; return a; }, out = new Uint8Array(index.length / 3), sums = new Map<number, [number, number, number, number]>();
  for (let c = 0; c < n; c++) { const at = `${place[c * 3]} ${place[c * 3 + 1]} ${place[c * 3 + 2]}`, was = first.get(at); up[c] = was === undefined ? c : root(was); if (was === undefined) first.set(at, c); }
  for (let i = 0; i < index.length; i += 3) { const a = root(index[i]!); up[root(index[i + 1]!)] = a; up[root(index[i + 2]!)] = a; }
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let i = 0; i < index.length; i += 3) {
    a.fromArray(place, index[i]! * 3); b.fromArray(place, index[i + 1]! * 3).sub(a); c.fromArray(place, index[i + 2]! * 3).sub(a); b.cross(c); const r = root(index[i]!), s = sums.get(r) ?? [0, 0, 0, 0]; sums.set(r, s); s[0] += b.x; s[1] += b.y; s[2] += b.z; s[3] += b.length();
  }
  for (let i = 0; i < index.length; i += 3) { const s = sums.get(root(index[i]!))!; if (Math.hypot(s[0], s[1], s[2]) > SHEET * s[3]) out[i / 3] = 1; }
  return out;
}
/** the triangles of a shape for which `of` says so, with only the corners that they use */
function part(g: BufferGeometry, index: Uint32Array, of: (triangle: number) => boolean): BufferGeometry | null {
  const to = new Map<number, number>(), ix: number[] = []; for (let i = 0; i < index.length; i++) { if (!of(Math.floor(i / 3))) continue; const c = index[i]!; let k = to.get(c); if (k === undefined) to.set(c, (k = to.size)); ix.push(k); } if (!ix.length) return null;
  const out = new BufferGeometry(), from = [...to.keys()]; for (const [name, a] of Object.entries(g.attributes)) { const s = a.itemSize, was = a.array, now = new Float32Array(from.length * s); from.forEach((c, k) => { for (let e = 0; e < s; e++) now[k * s + e] = was[c * s + e]!; }); out.setAttribute(name, new BufferAttribute(now, s)); }
  out.setIndex(new BufferAttribute(new Uint32Array(ix), 1)); return out;
}

export async function things(into: Group, material: Material, /** the same, seen from both sides */ both: Material, keep: (x: number, y: number, z: number) => boolean, /** by district and kind: what stands (src/whole.ts) */ stood: Stood = {}): Promise<Record<string, number>> {
  const told = { kinds: 0, things: 0, stored: 0, placed: 0 }; if (!existsSync(file('things.json'))) return told;
  await MeshoptDecoder.ready; const kinds = JSON.parse(readFileSync(file('things.json'), 'utf8')) as Kind[], bytes = readFileSync(file('things.bin'));
  for (const k of kinds) {
    const at = k.at.filter(([, ...m]) => keep((m as number[])[12]!, (m as number[])[13]!, (m as number[])[14]!)); if (!at.length) continue; for (const [d, ...m] of at) stands(stood, d, k.name, k.triangles, (m as number[]).slice(12, 15));
    const n = k.corners, raw = new Uint8Array(n * 20), index = new Uint32Array(k.triangles * 3), look = new DataView(raw.buffer); MeshoptDecoder.decodeVertexBuffer(raw, n, 20, bytes.subarray(k.v[0], k.v[0] + k.v[1])); MeshoptDecoder.decodeIndexBuffer(new Uint8Array(index.buffer), index.length, 4, bytes.subarray(k.i[0], k.i[0] + k.i[1]));
    const place = new Float32Array(n * 3), normal = new Float32Array(n * 3), uv = new Float32Array(n * 2), colour = new Float32Array(n * 3), of = [0, 1, 2, 3].map(() => new Float32Array(n));
    for (let c = 0; c < n; c++) {
      const b = c * 20, w = k.wears[raw[b + 6]!]!, own = look.getUint16(b + 18, true), tone = [(own >> 11) / 31, (own >> 5 & 63) / 63, (own & 31) / 31];
      for (let e = 0; e < 3; e++) { place[c * 3 + e] = look.getInt16(b + e * 2, true) * k.reach / 32767 - (e === 1 ? k.drop : 0); normal[c * 3 + e] = look.getInt8(b + 8 + e) / 127; colour[c * 3 + e] = tone[e]! * Math.sqrt(w[4 + e] ?? 1); } // (its root: a corner's colour has 8 bits, too few for dark paint. The shader squares it)
      uv[c * 2] = look.getUint16(b + 12, true) / 65535 * w[0] + w[1]; uv[c * 2 + 1] = look.getUint16(b + 14, true) / 65535 * w[2] + w[3];
      of[0]![c] = raw[b + 7]! / 255; of[1]![c] = raw[b + 16]! / 255; of[2]![c] = raw[b + 17]! / 255 * k.dirt; of[3]![c] = raw[b + 11]! / 255;
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(place, 3)); g.setAttribute('normal', new BufferAttribute(normal, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setAttribute('color', new BufferAttribute(colour, 3));
    ['aRough', 'aMetal', 'aEdge', 'aOpen'].forEach((name, i) => g.setAttribute(name, new BufferAttribute(of[i]!, 1))); const thin = sheets(place, index), m = new Matrix4();
    for (const [name, shape, by] of [['', part(g, index, (t) => !thin[t]), material], [' sheets', part(g, index, (t) => !!thin[t]), both]] as const) {
      if (!shape) continue; const mesh = new InstancedMesh(shape, by, at.length); at.forEach(([, ...q], i) => { mesh.setMatrixAt(i, m.fromArray(q as number[])); });
      mesh.name = `set out ${k.name}${name}`; far(mesh, 'none', leaves(k.reach)); copyStays(mesh); castsShadow(mesh, k.reach > .5); into.add(mesh);
    }
    told.kinds++; told.things += at.length; told.stored += k.triangles; told.placed += k.triangles * at.length;
  }
  return told;
}
