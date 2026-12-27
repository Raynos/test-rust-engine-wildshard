// Turns three.js geometry into the pack's plain arrays. Every change the pack needs (mirroring, flat shading, UV moves) happens here.
import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute } from 'three';
import { ZoneError } from './errors.ts';

/** What a material and a placement ask of a shape. Two uses with the same needs share one mesh. */
export interface Need {
  flat: boolean;
  /** Turn it inside out, for materials that draw only their back. */
  back: boolean;
  /** Mirror it, for copies with a negative scale. */
  mirror: boolean;
  /** Which UV set, and a 3 x 3 matrix (column major) to put on it. */
  uv: { channel: number; matrix: readonly number[] } | null;
  extra: readonly string[];
  /** Only the triangles of this material number, for a mesh with several materials. */
  group: number | null;
}
export const needKey = (n: Need): string => JSON.stringify([n.flat, n.back, n.mirror, n.uv, n.extra, n.group]);

export interface RawMesh {
  pos: Float32Array; idx: Uint32Array; nrm: Float32Array; uv?: Float32Array; col?: Float32Array;
  extra: { name: string; size: 1 | 2 | 3 | 4; data: Float32Array }[];
}
type Attribute = BufferAttribute | InterleavedBufferAttribute;

/** An attribute as floats, `size` for each point; missing numbers become `fill`. */
function floats(a: Attribute, size: number, fill = 0): Float32Array {
  const flat = a as BufferAttribute;
  if (!(a as InterleavedBufferAttribute).isInterleavedBufferAttribute && a.itemSize === size && flat.array instanceof Float32Array) return flat.array.slice(0, a.count * size);
  const out = new Float32Array(a.count * size).fill(fill), n = Math.min(size, a.itemSize);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * size + k] = a.getComponent(i, k);
  return out;
}

/** The chosen triangles as indices into the geometry's points. */
function triangles(geometry: BufferGeometry, need: Need, who: string): Uint32Array {
  const count = geometry.index ? geometry.index.count : geometry.getAttribute('position').count;
  const start = Math.max(0, geometry.drawRange.start), end = Math.min(count, start + geometry.drawRange.count);
  const parts: [number, number][] = need.group === null ? [[start, end]]
    : geometry.groups.filter((g) => (g.materialIndex ?? 0) === need.group).map((g) => [Math.max(start, g.start), Math.min(end, g.start + g.count)]);
  const total = parts.reduce((sum, [a, b]) => sum + Math.max(0, b - a), 0);
  if (total % 3 !== 0) throw new ZoneError(who, `it has ${total} corners, which is not a whole number of triangles`, 'check its index, draw range and groups');
  const out = new Uint32Array(total), points = geometry.getAttribute('position').count;
  let o = 0;
  for (const [a, b] of parts) for (let i = a; i < b; i++) {
    const v = geometry.index ? geometry.index.getX(i) : i;
    if (v >= points) throw new ZoneError(who, `its index asks for point ${v}, and there are only ${points}`, 'rebuild its index');
    out[o++] = v;
  }
  return out;
}

const pick = (from: Float32Array, size: number, order: Uint32Array): Float32Array => {
  const out = new Float32Array(order.length * size);
  for (let i = 0; i < order.length; i++) for (let k = 0; k < size; k++) out[i * size + k] = from[order[i] * size + k];
  return out;
};

/** Area-weighted normals; with unshared points this gives one normal for each face. */
function normals(pos: Float32Array, idx: Uint32Array): Float32Array {
  const sum = new Float64Array(pos.length), out = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const p of [a, b, c]) for (let k = 0; k < 3; k++) sum[p + k] += n[k];
  }
  for (let i = 0; i < pos.length; i += 3) {
    const l = Math.sqrt(sum[i] ** 2 + sum[i + 1] ** 2 + sum[i + 2] ** 2);
    if (l > 0) for (let k = 0; k < 3; k++) out[i + k] = sum[i + k] / l; else out[i + 1] = 1;
  }
  return out;
}

/** The file keeps a point's values as 16-bit floats. Those hold every whole number up to 2,048, and above it only each second, fourth and so on. Lengths may be a little off; several numbers packed into one may not. */
function wholes(name: string, size: number, data: Float32Array, who: string, material: string): void {
  for (let k = 0; k < size; k++) {
    let lost: number | undefined, whole = true;
    for (let i = k; whole && i < data.length; i += size) {
      const v = Math.abs(data[i]);
      whole = Number.isInteger(v);
      if (v > 2048 && (v > 65504 || v % 2 ** (Math.floor(Math.log2(v)) - 10))) lost ??= data[i];
    }
    if (whole && lost !== undefined) throw new ZoneError(who, `its data '${name}'${size > 1 ? ` (number ${k + 1} of ${size})` : ''} under the material '${material}' holds whole numbers up to more than 2,048, and the file can't keep ${lost}`, 'pack less into one value, or split it over two');
  }
}

/** Reads one shape. Returns null when it has nothing to draw. */
export function extract(geometry: BufferGeometry, need: Need, who: string, material = ''): RawMesh | null {
  const position = geometry.getAttribute('position') as Attribute | undefined;
  if (!position || position.count === 0) return null;
  let idx = triangles(geometry, need, who);
  if (idx.length === 0) return null;
  const count = position.count;
  let pos = floats(position, 3);
  const attribute = (name: string): Attribute | null => {
    const a = geometry.getAttribute(name) as (Attribute & { isInstancedBufferAttribute?: boolean }) | undefined;
    if (!a) return null;
    if (a.isInstancedBufferAttribute) throw new ZoneError(who, `its data '${name}' differs for each copy, and copies can only carry a tint`, `put it in the tint: four numbers a copy, which the shader reads as col`);
    if (a.count < count) throw new ZoneError(who, `its data '${name}' covers ${a.count} of ${count} points`, 'give one value for each point');
    return a;
  };
  const given = attribute('normal'), uvs = need.uv ? attribute(need.uv.channel === 0 ? 'uv' : `uv${need.uv.channel}`) : null, colours = attribute('color');
  let nrm = given && !need.flat ? floats(given, 3) : null, uv = uvs ? floats(uvs, 2) : undefined, col = colours ? floats(colours, 4, 1) : undefined;
  let extra = need.extra.map((name) => {
    const a = attribute(name);
    if (!a) throw new ZoneError(who, `its shader needs the point data '${name}', which the shape doesn't have`, `geometry.setAttribute('${name}', ...), or use another shader for it`);
    const size = a.itemSize as 1 | 2 | 3 | 4;
    return { name, size, data: floats(a, size) };
  });

  for (const e of extra) wholes(e.name, e.size, e.data, who, material);
  if (col) wholes('color', 4, col, who, material);

  // Keep only the points in use. Flat shading needs every corner to have its own.
  let order: Uint32Array | null = null;
  if (need.flat) { order = idx; idx = Uint32Array.from(idx, (_v, i) => i); } else {
    const place = new Int32Array(count).fill(-1), used = new Uint32Array(count);
    let n = 0;
    const next = new Uint32Array(idx.length);
    for (let i = 0; i < idx.length; i++) { const v = idx[i]; if (place[v] < 0) { place[v] = n; used[n++] = v; } next[i] = place[v]; }
    if (n < count) { order = used.slice(0, n); idx = next; }
  }
  if (order) {
    pos = pick(pos, 3, order);
    nrm = nrm && pick(nrm, 3, order); uv = uv && pick(uv, 2, order); col = col && pick(col, 4, order);
    extra = extra.map((e) => ({ ...e, data: pick(e.data, e.size, order) }));
  }
  for (const [name, list] of [['position', pos], ['normal', nrm], ['uv', uv], ['color', col], ...extra.map((e) => [e.name, e.data] as const)] as const) {
    const bad = list ? list.findIndex((v) => !Number.isFinite(v)) : -1;
    if (bad >= 0) throw new ZoneError(who, `its ${name} data holds ${String(list![bad])} (number ${bad} of ${list!.length})`, 'look for a division by zero or a square root of a negative number where it is made');
  }
  nrm ??= normals(pos, idx);

  if (need.uv && uv) {
    const m = need.uv.matrix;
    for (let i = 0; i < uv.length; i += 2) { const u = uv[i], v = uv[i + 1]; uv[i] = m[0] * u + m[3] * v + m[6]; uv[i + 1] = m[1] * u + m[4] * v + m[7]; }
  }
  if (need.mirror) for (let i = 0; i < pos.length; i += 3) { pos[i] = -pos[i]; nrm[i] = -nrm[i]; }
  if (need.back) for (let i = 0; i < nrm.length; i++) nrm[i] = -nrm[i];
  if (need.back !== need.mirror) for (let t = 0; t < idx.length; t += 3) { const b = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = b; }
  return { pos, idx, nrm, ...(uv ? { uv } : {}), ...(col ? { col } : {}), extra };
}
