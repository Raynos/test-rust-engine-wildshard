// The same plot as `read.ts` gives, but with its lamps, trees and stalls as things that stand in many places. The built file has all of their triangles
// shuffled. Its shard's own builder puts them down one model after the other, so it runs here once more, and says which model comes when.
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Matrix4 } from 'three';
import type { Corners, Plot, Rgb } from './read.ts';

/** One model of the kit in one light, and where it stands. */
export interface Thing { part: string; shape: Corners; places: { matrix: Matrix4; tint: Rgb }[] }
export interface Placed extends Plot { things: Thing[] }

/** The builder's own library is only asked for reading and writing files. What it would write we take before that. */
const NOTHING = `data:text/javascript,${encodeURIComponent('export const newGlbDocument = null, readGlb = null, writeGlb = null;')}`;
registerHooks({ resolve: (name, context, next) => (name.startsWith('@wildshard/') ? { url: NOTHING, shortCircuit: true } : next(name, context)) });

interface Row { slug: string; layout: string }
/** The builder's shapes for afar and for walls: our own cook makes these. */
const NOT_DRAWN = /^(far|coarse|collide)_/;
/** What is taken in the builder's order. The landmark and the pictures come from the built file. */
const ORDERED = new Set(['Kit', 'Glow', 'Pool', 'Paving', 'Water']);

/** A stand-in for a file's writer: it keeps each shape's lists. */
function writer(keep: (name: string, material: string, lists: Record<string, ArrayLike<number>>) => void): unknown {
  const chain = (own: Record<string, unknown>): any => new Proxy(own, { get: (o, k: string) => (k in o ? o[k] : (): any => chain({})) });
  const list = (): any => { const a: any = { values: null, setType: () => a, setBuffer: () => a, setArray: (v: ArrayLike<number>) => { a.values = v; return a; } }; return a; };
  const shape = (): any => { const p: any = { lists: {}, material: '', setMaterial: (m: any) => { p.material = m.called; return p; }, setIndices: (a: any) => { p.lists.index = a.values; return p; }, setAttribute: (n: string, a: any) => { p.lists[n] = a.values; return p; } }; return p; };
  const mesh = (): any => { const m: any = { addPrimitive: (p: any) => { m.shape = p; return m; } }; return m; };
  const node = (name: string): any => { const n: any = { setMesh: (m: any) => { keep(name, m.shape.material, m.shape.lists); return n; }, addChild: () => n }; return n; };
  const look = (called = ''): any => { const l: any = new Proxy({}, { get: (_o, k: string) => (k === 'then' ? undefined : k === 'called' ? called : k === 'getBaseColorTextureInfo' ? () => null : () => l) }); return l; };
  return chain({ createAccessor: list, createPrimitive: shape, createMesh: mesh, createNode: node, createMaterial: look, createScene: () => node('scene'), createTexture: look, createBuffer: () => ({}) });
}
/** One triangle in place of the landmark: ours comes out of the built file. */
const triangle = { getRoot: () => ({ listNodes: () => [{ getMesh: () => ({ listPrimitives: () => [{ getMaterial: () => ({ getBaseColorTexture: () => ({ getImage: () => new Uint8Array(1) }) }), getIndices: () => null,
  getAttribute: (n: string) => ({ getCount: () => 3, getElement: (i: number, to: number[]) => { const v = n === 'POSITION' ? [[0, 0, 0], [1, 0, 0], [0, 1, 1]][i] : n === 'NORMAL' ? [0, 1, 0] : [0, 0]; for (let k = 0; k < v.length; k++) to[k] = v[k]; } }) }] }), getWorldMatrix: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }] }) };

/** A model's triangles of one material, in the order in which they're put down. */
interface Model { pos: number[]; far: [number, number] }
/** A normal's length says whose it is: a thousandth for each model. Its direction is all that counts later. */
const MARK = 1e-3;

/** A model of the kit, as its placer wants it, with its number in the length of each normal. */
function model(bytes: Uint8Array, models: Map<number, Map<string, Model>>): unknown {
  const b = Buffer.from(bytes), length = b.readUInt32LE(12), g = JSON.parse(b.toString('utf8', 20, 20 + length)), bin = b.subarray(28 + length), size: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const read = (i: number): number[] | null => {
    if (i === undefined) return null; const a = g.accessors[i], v = g.bufferViews[a.bufferView], n = size[a.type]!, wide = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[a.componentType as 5121]!, step = v.byteStride ?? n * wide, from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), out: number[] = [];
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) { const at = from + k * step + c * wide, raw = wide === 1 ? bin.readUInt8(at) : wide === 2 ? bin.readUInt16LE(at) : a.componentType === 5126 ? bin.readFloatLE(at) : bin.readUInt32LE(at); out.push(a.normalized ? raw / (wide === 1 ? 255 : 65535) : raw); }
    return out;
  };
  const numbers = new Map<string, number>(), number = (name: string): number => { const own = name.split('.')[0]!; let n = numbers.get(own); if (n === undefined) { numbers.set(own, (n = models.size + 1)); models.set(n, new Map()); } return n; };
  const known = (name: string, pos: number[], index: number[]): number => { const n = number(name), role = name.split('.')[1]!, all = models.get(n)!; let m = all.get(role); if (!m) all.set(role, (m = { pos: [], far: [0, 0] })); for (const i of index) m.pos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); return 1 + n * MARK; };
  return { static: g.nodes.filter((n: any) => n.mesh !== undefined).flatMap((n: any) => {
    if (n.matrix || n.rotation || n.scale || n.translation) throw new Error(`${n.name}: a kit model that is moved, which none was so far`);
    return g.meshes[n.mesh].primitives.map((p: any) => { const positions = read(p.attributes.POSITION)!, indices = read(p.indices)!, by = known(n.name, positions, indices); return { node: n.name, positions, normals: read(p.attributes.NORMAL)!.map((v) => v * by), uv: read(p.attributes.TEXCOORD_0), colours: read(p.attributes.COLOR_0), indices }; });
  }) };
}

const pick = (c: Corners, from: number, to: number): Corners => ({ pos: c.pos.slice(from * 3, to * 3), nrm: c.nrm.slice(from * 3, to * 3), col: c.col.slice(from * 3, to * 3), uv: c.uv.slice(from * 2, to * 2) });
const join2 = (a: Corners, b: Corners): void => { for (const k of ['pos', 'nrm', 'col', 'uv'] as const) for (const v of b[k]) a[k].push(v); };
/** How far a corner's colour may be from the thing's times the place's tint: a share of the brighter of its own colour and `DARK`. */
const SHADE = 0.2, DARK = 0.05;

/** The place's tint, if the thing in this light can stand for the other. */
function tintOf(a: number[], b: number[]): Rgb | null {
  const tint = [0, 1, 2].map((k) => { let x = 0, y = 0; for (let i = k; i < a.length; i += 3) { x += a[i]; y += b[i]; } return x > 1e-6 ? y / x : 1; }) as Rgb;
  for (let i = 0; i < a.length; i += 3) { const most = SHADE * Math.max(DARK, b[i], b[i + 1], b[i + 2]); for (let k = 0; k < 3; k++) if (Math.abs(a[i + k] * tint[k] - b[i + k]) > most) return null; }
  return tint;
}

/** Takes the models out of a part, thing by thing. What stays was drawn by the builder itself. */
function apart(slug: string, part: string, c: Corners, models: Map<number, Map<string, Model>>): Thing[] {
  const n = c.pos.length / 3, stays: Corners = { pos: [], nrm: [], col: [], uv: [] }, found = new Map<string, { one: Corners; matrix: Matrix4 }[]>(); let from = 0;
  for (let i = 0; i < n;) {
    const length = Math.hypot(c.nrm[i * 3], c.nrm[i * 3 + 1], c.nrm[i * 3 + 2]), id = Math.round((length - 1) / MARK), m = models.get(id)?.get(part);
    if (id < 1) { i += 3; continue; }
    if (!m) throw new Error(`${slug}: ${part} has a triangle of model ${id}, which has none`);
    join2(stays, pick(c, from, i)); const size = m.pos.length / 3, one = pick(c, i, i + size), key: number[] = [id]; from = i = i + size;
    // Two corners that lie far from each other on the ground say how it is turned and how large it is.
    if (!m.far[1]) { let best = -1; for (let a = 0; a < size; a++) { const d = Math.hypot(m.pos[a * 3] - m.pos[0], m.pos[a * 3 + 2] - m.pos[2]); if (d > best) { best = d; m.far = [0, a]; } } }
    const [a, b] = m.far, x = m.pos[b * 3] - m.pos[a * 3], z = m.pos[b * 3 + 2] - m.pos[a * 3 + 2], X = one.pos[b * 3] - one.pos[a * 3], Z = one.pos[b * 3 + 2] - one.pos[a * 3 + 2], l = x * x + z * z, cos = (x * X + z * Z) / l, sin = (z * X - x * Z) / l, scale = Math.hypot(cos, sin);
    // A post may be stretched: then its height makes it another thing.
    let low = Infinity, high = -Infinity, foot = Infinity; for (let k = 1; k < one.pos.length; k += 3) { low = Math.min(low, one.pos[k]); high = Math.max(high, one.pos[k]); foot = Math.min(foot, m.pos[k]); }
    key.push(Math.round(((high - low) / scale) * 200));
    const tx = one.pos[a * 3] - (cos * m.pos[a * 3] + sin * m.pos[a * 3 + 2]), tz = one.pos[a * 3 + 2] - (-sin * m.pos[a * 3] + cos * m.pos[a * 3 + 2]);
    const matrix = new Matrix4().set(cos, 0, sin, tx, 0, scale, 0, low - scale * foot, -sin, 0, cos, tz, 0, 0, 0, 1), k = key.join(); let list = found.get(k); if (!list) found.set(k, (list = [])); list.push({ one, matrix });
  }
  join2(stays, pick(c, from, n)); Object.assign(c, stays);
  const things: Thing[] = [];
  for (const list of found.values()) for (let left = list; left.length;) {
    const lead = left[0], back = lead.matrix.clone().invert(), e = back.elements, scale = Math.hypot(e[0], e[2]), own = lead.one, rest: typeof left = [], places: Thing['places'] = [];
    for (const t of left) { const tint = tintOf(own.col, t.one.col); if (tint) places.push({ matrix: t.matrix, tint }); else rest.push(t); }
    // Copies can only dim: the thing takes the brightest one's colour.
    const most = [0, 1, 2].map((k) => Math.max(...places.map((p) => p.tint[k]))); for (const p of places) p.tint = p.tint.map((v, k) => v / most[k]) as Rgb;
    const turned = (v: number[], move: number, by: number): number[] => { const out: number[] = []; for (let i = 0; i < v.length; i += 3) out.push((e[0] * v[i] + e[8] * v[i + 2]) * by + e[12] * move, e[5] * v[i + 1] * by + e[13] * move, (e[2] * v[i] + e[10] * v[i + 2]) * by + e[14] * move); return out; };
    things.push({ part, shape: { pos: turned(own.pos, 1, 1), nrm: turned(own.nrm, 0, 1 / scale), col: own.col.map((v, i) => Math.min(1, v * most[i % 3])), uv: own.uv }, places }); left = rest;
  }
  return things;
}

/** The plot with its kit's models as things, and all else in the order it was put down. */
export async function placed(folder: string, slug: string, plot: Plot): Promise<Placed> {
  const home = resolve(folder, '../..'), repo = resolve(home, '../../..'), core = join(home, 'generators/tiledPlotCore.mjs');
  if (!existsSync(core)) throw new Error(`${core} isn't there: a plot is built by its shard's own builder`);
  const row = (JSON.parse(readFileSync(join(home, 'outputs.json'), 'utf8')) as { outputs: Row[] }).outputs.find((o) => o.slug === `open-plot-${slug}`);
  if (!row) throw new Error(`${slug} isn't among the shard's outputs`);
  const { tiledPlotWorldBytes } = await import(pathToFileURL(core).href), { plotForLayout } = await import(pathToFileURL(join(home, 'generators/tiledPlot.mjs')).href);
  const read = (path: string): Uint8Array => new Uint8Array(readFileSync(join(repo, path))), parts = new Map<string, Corners>(), models = new Map<number, Map<string, Model>>(), grey = { width: 1, height: 1, pixels: new Uint8Array([128, 128, 128, 255]) };
  const keep = (name: string, to: string, l: Record<string, ArrayLike<number>>): void => {
    if (NOT_DRAWN.test(name) || !ORDERED.has(to)) return; let c = parts.get(to); if (!c) parts.set(to, (c = { pos: [], nrm: [], col: [], uv: [] }));
    for (let i = 0; i < l.index.length; i++) { const v = l.index[i]; for (let k = 0; k < 3; k++) { c.pos.push(l.POSITION[v * 3 + k]); c.nrm.push(l.NORMAL ? l.NORMAL[v * 3 + k] : k === 1 ? 1 : 0); c.col.push(l.COLOR_0[v * 3 + k]); } for (let k = 0; k < 2; k++) c.uv.push(l.TEXCOORD_0 ? l.TEXCOORD_0[v * 2 + k] : 0); }
  };
  const said = console.info; console.info = () => {};
  try { await tiledPlotWorldBytes(read, { readImagePixels: async () => grey, writeImagePixels: async () => new Uint8Array(), normalizeWorldGlb: async (b: Uint8Array) => model(b, models) }, row, plotForLayout(JSON.parse(readFileSync(join(home, `data/layouts/${row.layout}.json`), 'utf8'))), { newGlbDocument: () => writer(keep), readGlb: async () => triangle, writeGlb: async () => new Uint8Array() }); }
  finally { console.info = said; }
  // The built file is the measure. A builder that has gone on since then would give another place than the one people know.
  for (const [name, c] of parts) { const was = plot.parts.get(name); if (!was) { if (c.pos.length) throw new Error(`${slug}: the builder makes ${name}, and the built plot has none`); continue; } same(slug, name, was, c); plot.parts.set(name, c); }
  return { ...plot, things: ['Kit', 'Glow'].flatMap((name) => (parts.has(name) ? apart(slug, name, parts.get(name)!, models) : [])) };
}
function same(slug: string, name: string, was: Corners, now: Corners): void {
  const sum = (c: Corners): number[] => { let area = 0; const s = [0, 0, 0]; for (let i = 0; i < c.pos.length; i += 9) { const p = c.pos, a = Math.hypot((p[i + 4] - p[i + 1]) * (p[i + 8] - p[i + 2]) - (p[i + 5] - p[i + 2]) * (p[i + 7] - p[i + 1]), (p[i + 5] - p[i + 2]) * (p[i + 6] - p[i]) - (p[i + 3] - p[i]) * (p[i + 8] - p[i + 2]), (p[i + 3] - p[i]) * (p[i + 7] - p[i + 1]) - (p[i + 4] - p[i + 1]) * (p[i + 6] - p[i])) / 2; area += a; for (let k = 0; k < 3; k++) s[k] += a * (p[i + k] + p[i + 3 + k] + p[i + 6 + k]) / 3; } return [area, ...s.map((v) => v / area)]; };
  const a = sum(was), b = sum(now), off = Math.abs(a[0] / b[0] - 1), moved = Math.hypot(a[1] - b[1], a[2] - b[2], a[3] - b[3]);
  if (off > 0.003 || moved > 0.05) throw new Error(`${slug}: ${name} from the builder isn't the built one: ${was.pos.length / 9} and ${now.pos.length / 9} triangles, ${(off * 100).toFixed(2)} % other area, middle ${moved.toFixed(3)} m off`);
}
