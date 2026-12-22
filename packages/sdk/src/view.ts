// The pack as a GLB, for Blender or any viewer. It doesn't run the zone's shaders, so those show a stand-in colour.
import { Matrix4, Vector3 } from 'three';
import { moverMatrix, type RunningMover } from './movers.ts';
import type { Material, Vec3 } from './pack.ts';
import { encodePng } from './png.ts';
import type { OpenPack } from './read.ts';

/** Shaders can't run here, so each gets a steady grey-ish colour from its name. */
function standIn(material: Material, open: OpenPack): { color: Vec3; emissive: Vec3 } {
  if (material.standard) return material.standard;
  const name = open.pack.shaders[material.surface!.shader].name;
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { color: [0.15 + (h % 7) * 0.03, 0.15 + ((h >> 3) % 7) * 0.03, 0.15 + ((h >> 6) % 7) * 0.03], emissive: [0, 0, 0] };
}
const running = (open: OpenPack): RunningMover[] => open.pack.movers.map((m) => ({ ...m, keys: open.f32(m.keys, 8) }));

/** The pack as a GLB. Copies use EXT_mesh_gpu_instancing, which Blender 3.6+ and three.js can read. Movers stand still. */
export function toGlb(open: OpenPack): Buffer {
  const { pack } = open, parts: Buffer[] = [], views: object[] = [], accessors: object[] = [], movers = running(open);
  let length = 0;
  const view = (bytes: Uint8Array, target?: number): number => {
    const pad = (4 - (bytes.length % 4)) % 4;
    parts.push(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), Buffer.alloc(pad));
    views.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, ...(target ? { target } : {}) });
    length += bytes.length + pad;
    return views.length - 1;
  };
  const accessor = (a: Float32Array | Uint32Array, type: string, per: number, target?: number, range = false): number => {
    const min = Array.from({ length: per }, () => Infinity), max = min.map(() => -Infinity);
    if (range) for (let i = 0; i < a.length; i++) { min[i % per] = Math.min(min[i % per], a[i]); max[i % per] = Math.max(max[i % per], a[i]); }
    accessors.push({ bufferView: view(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), target), componentType: a instanceof Uint32Array ? 5125 : 5126, count: a.length / per, type, ...(range ? { min, max } : {}) });
    return accessors.length - 1;
  };
  const images = pack.textures.map((t) => ({ name: t.name, mimeType: 'image/png', bufferView: view(encodePng({ data: open.u8(t.rgba, 4).subarray(0, t.w * t.h * 4), width: t.w, height: t.h })) }));
  const materials = pack.materials.map((m) => {
    const look = standIn(m, open), top = Math.max(1, ...look.emissive);
    return {
      name: m.name, doubleSided: m.side === 'double', alphaMode: { opaque: 'OPAQUE', mask: 'MASK', blend: 'BLEND', add: 'BLEND' }[m.alpha], ...(m.cutoff !== undefined ? { alphaCutoff: m.cutoff } : {}),
      pbrMetallicRoughness: { baseColorFactor: [...look.color.map((c) => Math.min(1, c)), 1], roughnessFactor: m.standard?.rough ?? 1, metallicFactor: m.standard?.metal ?? 0, ...(m.standard?.map !== undefined ? { baseColorTexture: { index: m.standard.map } } : {}) },
      emissiveFactor: look.emissive.map((e) => e / top), ...(top > 1 ? { extensions: { KHR_materials_emissive_strength: { emissiveStrength: top } } } : {}),
      ...(m.standard?.normal !== undefined ? { normalTexture: { index: m.standard.normal } } : {}),
    };
  });
  const attributes = new Map<string, { attributes: object; indices: number }>(), meshes: object[] = [], nodes: object[] = [];
  const spaces = pack.spaces.map((s) => ({ name: s.name, children: [] as number[] }));
  for (const g of pack.instances) {
    const m = pack.meshes[g.mesh], coloured = m.col !== undefined && (pack.materials[g.material].standard?.vertexColor ?? true), key = `${g.mesh}/${coloured}`;
    let shape = attributes.get(key);
    if (!shape) {
      shape = {
        attributes: { POSITION: accessor(open.f32(m.pos, 3), 'VEC3', 3, 34962, true), ...(m.nrm ? { NORMAL: accessor(open.f32(m.nrm, 3), 'VEC3', 3, 34962) } : {}), ...(m.uv ? { TEXCOORD_0: accessor(open.f32(m.uv, 2), 'VEC2', 2, 34962) } : {}), ...(coloured ? { COLOR_0: accessor(open.f32(m.col!, 4), 'VEC4', 4, 34962) } : {}) },
        indices: accessor(open.u32(m.idx), 'SCALAR', 1, 34963),
      };
      attributes.set(key, shape);
    }
    meshes.push({ name: m.name, primitives: [{ ...shape, material: g.material }] });
    const xf = open.f32(g.xf, 12), pose = g.mover === undefined ? null : moverMatrix(movers, g.mover, 0);
    const matrices = Array.from({ length: g.xf.n }, (_, k) => {
      const x = xf.subarray(k * 12, k * 12 + 12), one = new Matrix4().set(x[0], x[1], x[2], x[3], x[4], x[5], x[6], x[7], x[8], x[9], x[10], x[11], 0, 0, 0, 1);
      return pose ? one.premultiply(pose) : one;
    });
    const node: Record<string, unknown> = { name: m.name, mesh: meshes.length - 1 };
    if (matrices.length === 1) node.matrix = [...matrices[0].elements];
    else {
      const t = new Float32Array(matrices.length * 3), r = new Float32Array(matrices.length * 4), s = new Float32Array(matrices.length * 3);
      matrices.forEach((one, k) => {
        const p = new Vector3(), scale = new Vector3(), x = new Vector3(), y = new Vector3(), z = new Vector3();
        p.setFromMatrixPosition(one); one.extractBasis(x, y, z); scale.set(x.length(), y.length(), z.length());
        p.toArray(t, k * 3); scale.toArray(s, k * 3); quaternionOf(x.normalize(), y.normalize(), z.normalize()).forEach((v, i) => { r[k * 4 + i] = v; });
      });
      node.extensions = { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: accessor(t, 'VEC3', 3), ROTATION: accessor(r, 'VEC4', 4), SCALE: accessor(s, 'VEC3', 3) } } };
    }
    spaces[g.space].children.push(nodes.push(node) - 1);
  }
  const roots = spaces.map((s) => nodes.push(s.children.length ? s : { name: s.name }) - 1);
  const json = Buffer.from(JSON.stringify({
    asset: { version: '2.0', generator: 'wshard inspect' }, extensionsUsed: ['EXT_mesh_gpu_instancing', 'KHR_materials_emissive_strength'], scene: 0, scenes: [{ nodes: roots }], nodes, meshes, materials, accessors, bufferViews: views,
    ...(images.length ? { images, textures: images.map((_i, k) => ({ source: k, sampler: 0 })), samplers: [{}] } : {}), buffers: [{ byteLength: length }],
  }));
  const jsonPad = (4 - (json.length % 4)) % 4, head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + jsonPad + length, 8); head.writeUInt32LE(json.length + jsonPad, 12); head.write('JSON', 16, 'latin1');
  mid.writeUInt32LE(length, 0); mid.write('BIN\0', 4, 'latin1');
  return Buffer.concat([head, json, Buffer.alloc(jsonPad, ' '), mid, ...parts]);
}

function quaternionOf(x: Vector3, y: Vector3, z: Vector3): number[] {
  const trace = x.x + y.y + z.z;
  let q: number[];
  if (trace > 0) { const s = 2 * Math.sqrt(trace + 1); q = [(y.z - z.y) / s, (z.x - x.z) / s, (x.y - y.x) / s, s / 4]; }
  else if (x.x > y.y && x.x > z.z) { const s = 2 * Math.sqrt(1 + x.x - y.y - z.z); q = [s / 4, (y.x + x.y) / s, (z.x + x.z) / s, (y.z - z.y) / s]; }
  else if (y.y > z.z) { const s = 2 * Math.sqrt(1 + y.y - x.x - z.z); q = [(y.x + x.y) / s, s / 4, (z.y + y.z) / s, (z.x - x.z) / s]; }
  else { const s = 2 * Math.sqrt(1 + z.z - x.x - y.y); q = [(z.x + x.z) / s, (z.y + y.z) / s, s / 4, (x.y - y.x) / s]; }
  const l = Math.sqrt(q.reduce((sum, v) => sum + v * v, 0));
  return q.map((v) => v / l);
}
