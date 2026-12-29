// Reads an open plot as its own shard builds it: tiles as packed GLB files, a look, and which picture belongs to which material.
// Nothing here knows a plot by name.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
// @ts-ignore three.js ships it without types
import { MeshoptDecoder as untyped } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const Meshopt = untyped as { ready: Promise<void>; decodeGltfBuffer(to: Uint8Array, count: number, size: number, from: Uint8Array, mode: string, filter?: string): void };
export type Rgb = [number, number, number];
export interface Look {
  day: { azimuth: number; maxElevation: number; start: number }; dayOverride: number | null;
  keys: { ambient: { sky: Rgb; ground: Rgb; intensity: number }; sun: { colour: Rgb; intensity: number }; fog: { colour: Rgb; near: number; far: number }; sky: { zenith: Rgb; horizon: Rgb } }[];
  materials: Record<string, { family: string; file?: string }>;
  level: { grade: { bloomIntensity: number } };
}
/** Triangles of one material: every three corners are one, nothing is shared. */
export interface Corners { pos: number[]; nrm: number[]; col: number[]; uv: number[] }
export interface Plot {
  look: Look; parts: Map<string, Corners>;
  /** The file of a material's picture. */
  picture(material: string): string | undefined;
  /** A setting of a material's graph, as this plot has it. */
  setting(material: string, name: string): number | Rgb | undefined;
  spawn: { x: number; y: number; z: number; yaw: number };
}

/** Where the built plots lie: a folder with `open-plot-<slug>/` for each. They aren't in this repository. */
export function plotFolder(slug: string): string {
  const all = process.env.OPEN_PLOTS; if (!all) throw new Error('OPEN_PLOTS is not set.\n  Fix: give the folder that holds the built open plots, open-plot-<slug>/ each');
  const own = join(all, `open-plot-${slug}`); if (!existsSync(join(own, 'sections/world/tiles.json'))) throw new Error(`no built plot in ${own}`);
  return own;
}
const PINNED = ['sections/world/props.json', 'sections/look/look.json', 'sections/world/spawn.json'];
/** One sum over what a plot is made of: these lists name every file they use by its own sum. */
export const pinOf = (folder: string): string => { const h = createHash('sha256'); for (const f of PINNED) h.update(readFileSync(join(folder, f))); return h.digest('hex').slice(0, 16); };

interface View { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; extensions?: { EXT_meshopt_compression?: { byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string } } }
interface Gltf {
  nodes: { mesh?: number; children?: number[]; translation?: Rgb; scale?: Rgb; rotation?: number[]; matrix?: number[] }[]; materials?: { name: string }[];
  meshes: { primitives: { attributes: Record<string, number>; indices?: number; material?: number }[] }[];
  accessors: { bufferView?: number; byteOffset?: number; componentType: number; normalized?: boolean; count: number; type: string }[]; bufferViews: View[]; scenes: { nodes: number[] }[];
}
const TYPES = { 5120: [Int8Array, 127], 5121: [Uint8Array, 255], 5122: [Int16Array, 32767], 5123: [Uint16Array, 65535], 5125: [Uint32Array, 1], 5126: [Float32Array, 1] } as const, SIZES: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/** Adds a file's triangles to the parts of the same material. */
function addGlb(bytes: Buffer, parts: Map<string, Corners>): void {
  if (bytes.readUInt32LE(0) !== 0x46546c67) throw new Error('it is no GLB');
  const length = bytes.readUInt32LE(12), g = JSON.parse(bytes.toString('utf8', 20, 20 + length)) as Gltf, bin = new Uint8Array(bytes.subarray(28 + length)), views = new Map<number, { data: Uint8Array; stride: number }>();
  const view = (i: number): { data: Uint8Array; stride: number } => {
    let v = views.get(i); if (v) return v;
    const row = g.bufferViews[i], packed = row.extensions?.EXT_meshopt_compression;
    if (packed) {
      const data = new Uint8Array(packed.count * packed.byteStride), from = packed.byteOffset ?? 0;
      Meshopt.decodeGltfBuffer(data, packed.count, packed.byteStride, bin.slice(from, from + packed.byteLength), packed.mode, packed.filter); v = { data, stride: packed.byteStride };
    } else v = { data: bin.slice(row.byteOffset ?? 0, (row.byteOffset ?? 0) + row.byteLength), stride: row.byteStride ?? 0 };
    views.set(i, v); return v;
  };
  const read = (i: number): { list: Float64Array; size: number } => {
    const a = g.accessors[i], size = SIZES[a.type], [Type, most] = TYPES[a.componentType as keyof typeof TYPES], { data, stride } = view(a.bufferView!), step = stride || size * Type.BYTES_PER_ELEMENT, list = new Float64Array(a.count * size);
    for (let k = 0; k < a.count; k++) { const at = (a.byteOffset ?? 0) + k * step, row = new Type(data.buffer.slice(at, at + size * Type.BYTES_PER_ELEMENT) as ArrayBuffer); for (let c = 0; c < size; c++) list[k * size + c] = a.normalized ? Math.max(-1, row[c] / most) : row[c]; }
    return { list, size };
  };
  const walk = (i: number): void => {
    const n = g.nodes[i]; if (n.children?.length || n.matrix || n.rotation?.some((v, k) => v !== (k === 3 ? 1 : 0))) throw new Error('a tile with turned or nested nodes, which none had so far');
    if (n.mesh === undefined) return; const t = n.translation ?? [0, 0, 0], s = n.scale ?? [1, 1, 1];
    for (const p of g.meshes[n.mesh].primitives) {
      const name = g.materials?.[p.material ?? -1]?.name ?? 'none', pos = read(p.attributes.POSITION).list, nrm = p.attributes.NORMAL === undefined ? undefined : read(p.attributes.NORMAL).list;
      const col = p.attributes.COLOR_0 === undefined ? undefined : read(p.attributes.COLOR_0), uv = p.attributes.TEXCOORD_0 === undefined ? undefined : read(p.attributes.TEXCOORD_0).list;
      const index = p.indices === undefined ? Float64Array.from({ length: pos.length / 3 }, (_, k) => k) : read(p.indices).list; let to = parts.get(name); if (!to) parts.set(name, (to = { pos: [], nrm: [], col: [], uv: [] }));
      for (const v of index) {
        for (let c = 0; c < 3; c++) { to.pos.push(pos[v * 3 + c] * s[c] + t[c]); to.nrm.push(nrm ? nrm[v * 3 + c] : c === 1 ? 1 : 0); to.col.push(col ? col.list[v * col.size + c] : 1); }
        to.uv.push(uv ? uv[v * 2] : 0, uv ? uv[v * 2 + 1] : 0);
      }
    }
  };
  for (const root of g.scenes[0].nodes) walk(root);
}

export async function readPlot(folder: string): Promise<Plot> {
  await Meshopt.ready;
  const json = (f: string): any => JSON.parse(readFileSync(join(folder, f), 'utf8')), blobs = new Map<string, string>();
  for (const e of readdirSync(join(folder, 'blobs'), { recursive: true, withFileTypes: true })) if (e.isFile()) blobs.set(e.name.split('.')[0], join(e.parentPath, e.name));
  const file = (sum: string): string => { const f = blobs.get(sum); if (!f) throw new Error(`the plot names ${sum.slice(0, 12)}, and no file has that sum`); return f; };
  const { look } = json('sections/look/look.json') as { look: Look }, { props } = json('sections/world/props.json') as { props: { tiles: { file: string; lod: number; x: number; z: number }[]; materials: Record<string, { id: string; colour: { file: string } | null }> } };
  const parts = new Map<string, Corners>(), graphs = new Map<string, any>();
  // The first step of detail only: ours are made by the cook.
  for (const t of props.tiles.filter((q) => q.lod === 0).sort((a, b) => a.z - b.z || a.x - b.x)) addGlb(readFileSync(file(t.file)), parts);
  const graph = (material: string): any => { let g = graphs.get(material); if (!g) { const m = look.materials[props.materials[material]?.id ?? '']; graphs.set(material, (g = m?.file ? JSON.parse(readFileSync(file(m.file), 'utf8')) : {})); } return g; };
  return { look, parts, spawn: json('sections/world/spawn.json').spawn, picture: (m) => { const c = props.materials[m]?.colour; return c ? file(c.file) : undefined; }, setting: (m, name) => graph(m).params?.[name]?.value };
}
