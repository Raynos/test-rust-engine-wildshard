// Reads a scene pack back and checks it as strictly as the cook will.
import { readFileSync } from 'node:fs';
import { MAGIC, type Gate, type Pack, type Ref } from './pack.ts';

export interface OpenPack {
  pack: Pack;
  f32(ref: Ref, per: number): Float32Array;
  u32(ref: Ref): Uint32Array;
  u8(ref: Ref, per: number): Uint8Array;
  bytes: number;
  json: number;
}

export function openPack(file: Uint8Array): OpenPack {
  const buf = Buffer.from(file.buffer, file.byteOffset, file.byteLength);
  if (buf.length < 16 || buf.toString('latin1', 0, 8) !== MAGIC) throw new Error('This is not a scene pack: it does not start with WSPACK1');
  const json = buf.readUInt32LE(8), start = Math.ceil((16 + json) / 16) * 16;
  if (buf.readUInt32LE(12) !== 0 || start > buf.length) throw new Error('This scene pack has a damaged header');
  const data = buf.subarray(start);
  const cut = (ref: Ref, size: number): ArrayBuffer => {
    const end = ref.at + ref.n * size;
    if (!Number.isInteger(ref.at) || !Number.isInteger(ref.n) || ref.at < 0 || ref.n < 0 || ref.at % 16 !== 0 || end > data.length) throw new Error(`An array at ${ref.at} with ${ref.n} elements does not fit the ${data.length} bytes of data`);
    const out = new Uint8Array(end - ref.at);
    out.set(data.subarray(ref.at, end));
    return out.buffer;
  };
  return {
    pack: JSON.parse(buf.toString('utf8', 16, 16 + json)) as Pack, bytes: buf.length, json,
    f32: (ref, per) => new Float32Array(cut(ref, per * 4)), u32: (ref) => new Uint32Array(cut(ref, 4)), u8: (ref, per) => new Uint8Array(cut(ref, per)),
  };
}
export const readPack = (path: string): OpenPack => openPack(readFileSync(path));

// ---- The shape of the JSON. '?' marks a field that may be missing. ----
type Shape = 'string' | 'number' | 'whole' | 'boolean' | 'ref' | 'vec3' | 'box' | readonly string[] | { list: Shape } | { either: null; or: Shape } | { [field: string]: Shape };
const list = (of: Shape): { list: Shape } => ({ list: of });
const GATES = ['north', 'south', 'east', 'west', 'middle'] as const;
const PACK: Shape = {
  zone: { slug: 'string', name: 'string', variant: ['full', 'travel'], seed: 'number', source: 'string', bounds: 'box', ground: 'number' },
  meshes: list({ name: 'string', pos: 'ref', idx: 'ref', 'nrm?': 'ref', 'uv?': 'ref', 'col?': 'ref', 'extra?': list({ name: 'string', size: 'whole', data: 'ref' }), 'leaves?': { each: 'whole', steps: list(list('number')) } }),
  materials: list({
    name: 'string', side: ['front', 'double'], alpha: ['opaque', 'mask', 'blend', 'add'], 'cutoff?': 'number', 'screen?': ['refract', 'mirror'], 'fog?': 'boolean', 'takesShade?': 'boolean',
    'standard?': { color: 'vec3', rough: 'number', metal: 'number', emissive: 'vec3', 'map?': 'whole', 'normal?': 'whole', vertexColor: 'boolean' },
    'surface?': { shader: 'whole', params: list('number'), textures: list('whole') },
    'far?': { look: 'string', turns: list('number') },
  }),
  textures: list({ name: 'string', w: 'whole', h: 'whole', layers: 'whole', srgb: 'boolean', wrap: ['repeat', 'clamp'], rgba: 'ref', 'exact?': 'boolean' }),
  shaders: list({ name: 'string', wgsl: 'string', hash: 'string', nodes: 'whole', textures: 'whole', maxOffset: 'number', usesExtra: list('string'), animated: 'boolean' }),
  instances: list({ mesh: 'whole', material: 'whole', space: 'whole', xf: 'ref', 'tint?': 'ref', kind: ['static', 'plant', 'tree', 'rock'], 'far?': ['auto', 'none', 'card', 'keep'], 'gone?': 'number', 'thin?': 'number', 'shade?': 'boolean', 'casts?': 'boolean', 'mover?': 'whole' }),
  spaces: list({
    name: 'string', sun: { either: null, or: { dir: 'vec3', color: 'vec3', 'offset?': { normal: 'number', along: 'number' }, 'reach?': 'number' } }, sky: { zenith: 'vec3', horizon: 'vec3', ground: 'vec3', 'material?': 'whole' },
    ambient: { up: 'vec3', down: 'vec3' }, fog: { color: 'vec3', density: 'number', start: 'number', 'low?': { density: 'number', height: 'number' }, 'most?': 'number', 'sun?': { color: 'vec3', power: 'number' } }, halo: 'vec3', exposure: 'number', 'glow?': 'number', 'grade?': 'ref', 'mist?': list('number'), 'faceLight?': 'boolean', box: 'box',
  }),
  openings: list({ from: 'whole', to: 'whole', quad: list('vec3') }),
  movers: list({
    name: 'string', kind: ['track', 'switch', 'craft'], parent: 'whole', period: 'number', phase: 'number', keys: 'ref', ease: ['linear', 'smooth'],
    'spin?': { axis: 'vec3', turnsPerPeriod: 'number' }, 'wave?': { axis: 'vec3', metres: 'number', times: 'number' },
  }),
  lights: list({ space: 'whole', pos: 'vec3', color: 'vec3', range: 'number', 'cone?': { dir: 'vec3', inner: 'number', outer: 'number' }, 'pulse?': { period: 'number', min: 'number' }, 'mover?': 'whole', 'live?': 'whole' }),
  live: list({ name: 'string', value: 'number' }),
  colliders: list({ mesh: 'whole', 'instances?': 'whole', 'mover?': 'whole', surface: 'string', 'always?': 'boolean' }),
  spawns: list({ pos: 'vec3', facing: 'number' }),
  fields: list({
    name: 'string', meshes: list('whole'), material: 'whole', space: 'whole', origin: list('number'), step: 'number', w: 'whole', h: 'whole', height: 'ref', density: 'ref', 'tint?': 'ref', 'tall?': 'ref',
    perM2: 'number', size: list('number'), upright: 'number', reach: 'number', 'whole?': 'number', 'casts?': 'boolean',
  }),
  rides: list({ name: 'string', kind: ['board', 'animal', 'boat', 'flyer', 'swimmer'], pos: 'vec3', facing: 'number', mover: 'whole', cruise: 'number', boost: 'number' }),
  routes: list({ name: 'string', pts: 'ref', width: 'number', from: GATES, to: GATES }),
  losses: list('string'),
};

function shapeFaults(value: unknown, shape: Shape, at: string, out: string[]): void {
  if (out.length > 50) return;
  const numbers = (n: number): void => { if (!Array.isArray(value) || value.length !== n || !value.every((v) => Number.isFinite(v))) out.push(`${at} should be ${n} ordinary numbers`); };
  if (typeof shape === 'string') {
    if (shape === 'vec3') numbers(3);
    else if (shape === 'box') numbers(6);
    else if (shape === 'ref') shapeFaults(value, { at: 'whole', n: 'whole' }, at, out);
    else if (shape === 'number' || shape === 'whole') { if (typeof value !== 'number' || !Number.isFinite(value) || (shape === 'whole' && !Number.isInteger(value))) out.push(`${at} should be ${shape === 'whole' ? 'a whole' : 'an ordinary'} number, and is ${JSON.stringify(value)}`); }
    else if (typeof value !== shape) out.push(`${at} should be a ${shape}`);
  } else if (Array.isArray(shape)) { if (!shape.includes(value as string)) out.push(`${at} is ${JSON.stringify(value)}, not one of ${shape.join(', ')}`); }
  else if ('list' in shape) { if (Array.isArray(value)) value.forEach((v, i) => shapeFaults(v, shape.list as Shape, `${at}[${i}]`, out)); else out.push(`${at} should be a list`); }
  else if ('either' in shape) { if (value !== null) shapeFaults(value, shape.or as Shape, at, out); }
  else if (typeof value !== 'object' || value === null) out.push(`${at} should be an object`);
  else {
    const fields = shape as Record<string, Shape>, known = new Set(Object.keys(fields).map((k) => k.replace('?', '')));
    for (const key of Object.keys(value)) if (!known.has(key)) out.push(`${at}.${key} is not in the contract`);
    for (const [key, inner] of Object.entries(fields)) {
      const name = key.replace('?', ''), v = (value as Record<string, unknown>)[name];
      if (v === undefined) { if (!key.endsWith('?')) out.push(`${at}.${name} is missing`); } else shapeFaults(v, inner, at ? `${at}.${name}` : name, out);
    }
  }
}

/** Everything wrong with a pack, in plain words. An empty list means the cook should accept it. */
export function checkPack(open: OpenPack): string[] {
  const { pack: p } = open, out: string[] = [];
  shapeFaults(p, PACK, '', out);
  if (out.length) return out;
  const say = (text: string): void => { if (out.length < 50) out.push(text); };
  const link = (at: string, i: number | undefined, to: readonly unknown[], none = false): void => { if (i !== undefined && !(none && i === -1) && (i < 0 || i >= to.length)) say(`${at} is ${i}, and there are ${to.length}`); };
  const floats = (at: string, ref: Ref, per: number, n?: number): Float32Array => {
    if (n !== undefined && ref.n !== n) say(`${at} has ${ref.n} entries and should have ${n}`);
    const list = open.f32(ref, per), bad = list.findIndex((v) => !Number.isFinite(v));
    if (bad >= 0) say(`${at} holds ${list[bad]} at number ${bad}`);
    return list;
  };
  try {
    if (p.spaces[0]?.name !== 'outside') say('spaces[0] should be the outside');
    p.meshes.forEach((m, i) => {
      const at = `meshes[${i}] ${m.name}`, n = m.pos.n, idx = open.u32(m.idx);
      floats(`${at} pos`, m.pos, 3);
      if (m.nrm) floats(`${at} nrm`, m.nrm, 3, n);
      if (m.uv) floats(`${at} uv`, m.uv, 2, n);
      if (m.col) floats(`${at} col`, m.col, 4, n);
      for (const e of m.extra ?? []) { if (e.size < 1 || e.size > 4) say(`${at} ${e.name} has size ${e.size}`); else floats(`${at} ${e.name}`, e.data, e.size, n); }
      if (idx.length === 0 || idx.length % 3 !== 0) say(`${at} has ${idx.length} indices, not whole triangles`);
      if (m.leaves && !(m.leaves.each === 0 && m.leaves.steps.length === 0)) {
        const { each, steps } = m.leaves, count = idx.length / 3 / each;
        if (!(each >= 1) || steps[0]?.[0] !== count || steps[0][1] !== 1) say(`${at} has leaves whose first step is not all ${count} of them at scale 1`);
        // The area of the first leaves, measured, since leaves of one crown differ in size.
        const pos = open.f32(m.pos, 3), sums = new Float64Array(count + 1), covers = (keep: number): number => sums[Math.min(keep, count)] || 1;
        for (let t = 0; t < idx.length / 3; t++) {
          const [a, b, c] = [idx[t * 3] * 3, idx[t * 3 + 1] * 3, idx[t * 3 + 2] * 3], u = [0, 1, 2].map((k) => pos[b + k] - pos[a + k]), v = [0, 1, 2].map((k) => pos[c + k] - pos[a + k]);
          sums[Math.floor(t / each) + 1] += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
        }
        for (let l = 1; l <= count; l++) sums[l] += sums[l - 1];
        steps.forEach(([keep, scale], k) => { if (k > 0 && (!(keep >= 1) || keep >= steps[k - 1][0] || scale < steps[k - 1][1])) say(`${at} leaf step ${k} should keep fewer leaves and make them bigger`); else if (Math.abs((covers(keep) * scale * scale) / covers(count) - 1) > 0.15) say(`${at} leaf step ${k} changes the leaf area by more than 15%`); });
      }
      if (idx.some((v) => v >= n)) say(`${at} has an index past its ${n} points`);
    });
    p.textures.forEach((t, i) => { if (t.w < 1 || t.h < 1 || t.layers < 1 || t.rgba.n !== t.w * t.h * t.layers) say(`textures[${i}] ${t.name} has ${t.rgba.n} pixels for ${t.w} x ${t.h} x ${t.layers}`); const rgba = open.u8(t.rgba, 4); if (t.exact && (t.srgb || t.layers !== 1 || rgba.some((v, k) => v !== (k % 4 === 3 ? 255 : rgba[k - (k % 4)])))) say(`textures[${i}] ${t.name} is exact, but is sRGB, has layers or has more than one channel`); });
    p.materials.forEach((m, i) => {
      const at = `materials[${i}] ${m.name}`;
      if (Boolean(m.standard) === Boolean(m.surface)) say(`${at} should have one of standard and surface`);
      if ((m.alpha === 'mask') !== (m.cutoff !== undefined)) say(`${at} should have a cutoff only with alpha mask`);
      link(`${at} map`, m.standard?.map, p.textures); link(`${at} normal`, m.standard?.normal, p.textures);
      if (m.far && (!m.surface || m.alpha !== 'opaque' || m.far.turns.length !== m.surface.textures.length)) say(`${at} keeps its picture far away, and should be an opaque surface with a number of turns for each texture`);
      if (m.surface) {
        link(`${at} shader`, m.surface.shader, p.shaders);
        for (const t of m.surface.textures) link(`${at} texture`, t, p.textures);
        if (m.surface.params.length > 32) say(`${at} has ${m.surface.params.length} params; the most is 32`);
        const wants = p.shaders[m.surface.shader]?.textures;
        if (wants !== undefined && wants !== m.surface.textures.length) say(`${at} gives ${m.surface.textures.length} textures to a shader that reads ${wants}`);
      }
    });
    const kept = new Set(p.materials.flatMap((m) => m.far?.look ?? [])); if (kept.size > 2) say(`it has ${kept.size} looks that keep their picture far away; the most is 2`);
    const names = new Set<string>();
    p.shaders.forEach((s, i) => { if (names.has(s.name)) say(`shaders[${i}] repeats the name ${s.name}`); names.add(s.name); if (s.maxOffset < 0 || s.maxOffset > 2) say(`shaders[${i}] ${s.name} moves points ${s.maxOffset} m; the most is 2`); });
    p.instances.forEach((g, i) => {
      const at = `instances[${i}]`, xf = floats(`${at} xf`, g.xf, 12);
      link(`${at} mesh`, g.mesh, p.meshes); link(`${at} material`, g.material, p.materials); link(`${at} space`, g.space, p.spaces); link(`${at} mover`, g.mover, p.movers);
      if (g.tint) floats(`${at} tint`, g.tint, 4, g.xf.n);
      for (let k = 0; k < xf.length; k += 12) {
        const d = xf[k] * (xf[k + 5] * xf[k + 10] - xf[k + 6] * xf[k + 9]) - xf[k + 1] * (xf[k + 4] * xf[k + 10] - xf[k + 6] * xf[k + 8]) + xf[k + 2] * (xf[k + 4] * xf[k + 9] - xf[k + 5] * xf[k + 8]);
        if (!(d > 0)) { say(`${at} copy ${k / 12} is mirrored or flat`); break; }
      }
      const extra = p.shaders[p.materials[g.material]?.surface?.shader ?? -1]?.usesExtra ?? [], has = p.meshes[g.mesh]?.extra ?? [];
      for (const name of extra) if (!has.some((e) => e.name === name)) say(`${at}: its shader needs '${name}', which mesh ${p.meshes[g.mesh]?.name} lacks`);
      const sum = extra.reduce((n, name) => n + (has.find((e) => e.name === name)?.size ?? 0), 0);
      if (sum > 4) say(`${at}: its shader's extra point data takes ${sum} numbers, and only four fit`);
    });
    p.movers.forEach((m, i) => {
      const at = `movers[${i}] ${m.name}`, k = floats(`${at} keys`, m.keys, 8);
      if (m.parent < -1 || m.parent >= i) say(`${at} should come after its parent`);
      if (m.keys.n < 1) say(`${at} has no keys`);
      if (m.kind !== 'craft' && !(m.period > 0)) say(`${at} has a period of ${m.period}`);
      for (let j = 0; j < k.length; j += 8) {
        if (k[j] < 0 || k[j] > 1 || (j > 0 && k[j] < k[j - 8])) { say(`${at} has its key times out of order`); break; }
        if (Math.abs(Math.hypot(k[j + 4], k[j + 5], k[j + 6], k[j + 7]) - 1) > 1e-3) { say(`${at} key ${j / 8} has a turn that is not a unit quaternion`); break; }
      }
    });
    p.lights.forEach((l, i) => { link(`lights[${i}] space`, l.space, p.spaces); link(`lights[${i}] mover`, l.mover, p.movers); link(`lights[${i}] live`, l.live, p.live); if (!(l.range > 0)) say(`lights[${i}] reaches ${l.range} m`); });
    p.colliders.forEach((c, i) => {
      link(`colliders[${i}] mesh`, c.mesh, p.meshes); link(`colliders[${i}] instances`, c.instances, p.instances); link(`colliders[${i}] mover`, c.mover, p.movers);
      if (c.instances !== undefined && p.instances[c.instances]?.mesh !== c.mesh) say(`colliders[${i}] names copies of another mesh`);
    });
    p.spaces.forEach((s, i) => {
      if (s.grade) { if (s.grade.n !== 32 ** 3) say(`spaces[${i}] ${s.name} has a grade of ${s.grade.n} colours, not 32 x 32 x 32`); open.u8(s.grade, 4); }
      if (s.sun && Math.abs(Math.hypot(...s.sun.dir) - 1) > 1e-3) say(`spaces[${i}] ${s.name} has a sun direction that is not one long`);
      if (s.sun?.offset && !Object.values(s.sun.offset).every((v) => v >= 0 && v <= 5)) say(`spaces[${i}] ${s.name} has a sun offset that is not 0 to 5 metres`);
      if (s.sun?.reach !== undefined && !(s.sun.reach >= 10 && s.sun.reach <= 2000)) say(`spaces[${i}] ${s.name} has a sun whose shadows reach ${s.sun.reach} m, not 10 to 2000`);
      link(`spaces[${i}] sky material`, s.sky.material, p.materials);
      const above = s.sky.material === undefined ? undefined : p.materials[s.sky.material];
      if (above && (!above.surface || above.alpha !== 'opaque' || above.screen)) say(`spaces[${i}] ${s.name} has a sky material that is not an opaque surface shader`);
      for (const [what, v] of [['fog.most', s.fog.most], ['glow', s.glow]] as const) if (v !== undefined && !(v >= 0 && v <= 1)) say(`spaces[${i}] ${s.name} has ${what} ${v}, not 0 to 1`);
      if (!(s.exposure > 0) || s.fog.density < 0 || (s.fog.low && !(s.fog.low.density >= 0 && s.fog.low.height > 0))) say(`spaces[${i}] ${s.name} has a wrong exposure or fog`);
      if (s.fog.sun && !(s.fog.sun.power > 0 && s.sun)) say(`spaces[${i}] ${s.name} has fog towards the sun that needs ${s.sun ? 'a power over 0' : 'a sun'}`);
    });
    p.openings.forEach((o, i) => { link(`openings[${i}] from`, o.from, p.spaces); link(`openings[${i}] to`, o.to, p.spaces); if (o.quad.length !== 4 || o.from === o.to) say(`openings[${i}] should join two spaces with four corners`); });
    p.fields.forEach((f, i) => {
      const at = `fields[${i}] ${f.name}`, n = f.w * f.h;
      for (const m of f.meshes) link(`${at} mesh`, m, p.meshes);
      link(`${at} material`, f.material, p.materials); link(`${at} space`, f.space, p.spaces);
      if (f.meshes.length < 1 || f.meshes.length > 4) say(`${at} has ${f.meshes.length} shapes, and one to four fit`);
      if (f.origin.length !== 2 || f.size.length !== 2 || !(f.size[0] > 0) || f.size[1] < f.size[0]) say(`${at} has an odd origin or size`);
      if (f.w < 2 || f.h < 2 || !(f.step > 0) || !(f.perM2 > 0) || !(f.reach > 0) || f.whole !== undefined && !(f.whole > 0 && f.whole <= f.reach * 0.8001) || f.upright < 0 || f.upright > 1) say(`${at} has a setting out of range`);
      floats(`${at} height`, f.height, 1, n);
      for (const [name, ref, per] of [['density', f.density, 1], ['tint', f.tint, 4], ['tall', f.tall, 1]] as const) if (ref) { open.u8(ref, per); if (ref.n !== n) say(`${at} ${name} has ${ref.n} entries and should have ${n}`); }
    });
    p.rides.forEach((r, i) => { link(`rides[${i}] mover`, r.mover, p.movers, true); if (!(r.cruise > 0) || r.boost < r.cruise) say(`rides[${i}] ${r.name} has odd speeds`); });
    p.routes.forEach((r, i) => { floats(`routes[${i}]`, r.pts, 3); if (r.pts.n < 2) say(`routes[${i}] ${r.name} has fewer than two points`); });
  } catch (error) { say((error as Error).message); }
  return out;
}

// ---- Sheets that lie too close over one another ----

/**
 * Large solid sheets that lie within half a metre of another. Far away the cook simplifies each by itself, so the
 * lower one can come through. Looks every 2 m, only at big shapes, and never at see-through or cut-out ones.
 */
export function closeSheets(open: OpenPack): string[] {
  const { pack: p } = open, STEP = 2, NEAR = 0.5, LARGE = 400, columns = new Map<number, [number, number][]>();
  p.instances.forEach((g, group) => {
    const look = p.materials[g.material], m = p.meshes[g.mesh];
    if (g.mover !== undefined || look.alpha !== 'opaque' || look.screen) return;
    const pos = open.f32(m.pos, 3), idx = open.u32(m.idx), xf = open.f32(g.xf, 12), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], w = new Float64Array(pos.length);
    for (let i = 0; i < pos.length; i++) { low[i % 3] = Math.min(low[i % 3], pos[i]); high[i % 3] = Math.max(high[i % 3], pos[i]); }
    for (let k = 0; k < xf.length; k += 12) {
      const wide = (r: number): number => [0, 1, 2].reduce((s, a) => s + Math.abs(xf[k + r * 4 + a]) * (high[a] - low[a]), 0);
      if (wide(0) * wide(2) < LARGE / 4) continue;
      for (let i = 0; i < pos.length; i += 3) for (let r = 0; r < 3; r++) w[i + r] = xf[k + r * 4] * pos[i] + xf[k + r * 4 + 1] * pos[i + 1] + xf[k + r * 4 + 2] * pos[i + 2] + xf[k + r * 4 + 3];
      const top = new Map<number, number>();
      for (let t = 0; t < idx.length; t += 3) {
        const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], bx = w[b] - w[a], by = w[b + 1] - w[a + 1], bz = w[b + 2] - w[a + 2], cx = w[c] - w[a], cy = w[c + 1] - w[a + 1], cz = w[c + 2] - w[a + 2];
        const ny = bz * cx - bx * cz;
        if (!(ny > 0.7 * Math.hypot(by * cz - bz * cy, ny, bx * cy - by * cx))) continue;
        for (let ix = Math.ceil(Math.min(w[a], w[b], w[c]) / STEP); ix * STEP <= Math.max(w[a], w[b], w[c]); ix++) for (let iz = Math.ceil(Math.min(w[a + 2], w[b + 2], w[c + 2]) / STEP); iz * STEP <= Math.max(w[a + 2], w[b + 2], w[c + 2]); iz++) {
          const x = ix * STEP - w[a], z = iz * STEP - w[a + 2], u = (z * cx - x * cz) / ny, v = (x * bz - z * bx) / ny, key = ix * 65536 + iz, y = w[a + 1] + u * by + v * cy;
          if (u >= 0 && v >= 0 && u + v <= 1 && !(top.get(key)! >= y)) top.set(key, y);
        }
      }
      for (const [key, y] of top) { const list = columns.get(key); if (list) list.push([group, y]); else columns.set(key, [[group, y]]); }
    }
  });
  const pairs = new Map<string, { squares: number; least: number; most: number; at: number }>();
  for (const [at, list] of columns) {
    list.sort((a, b) => b[1] - a[1]);
    for (let i = 1; i < list.length; i++) {
      const [[over, y], [under, below]] = [list[i - 1], list[i]], gap = y - below;
      // Ends that meet at the same height are one sheet in two pieces.
      if (over === under || gap > NEAR || gap < 0.002) continue;
      const key = JSON.stringify([over, under].map((g) => p.materials[p.instances[g].material].name)), row = pairs.get(key);
      if (row) { row.squares++; row.least = Math.min(row.least, gap); row.most = Math.max(row.most, gap); } else pairs.set(key, { squares: 1, least: gap, most: gap, at });
    }
  }
  return [...pairs].filter(([, r]) => r.squares * STEP * STEP >= LARGE).sort((a, b) => b[1].squares - a[1].squares).map(([key, r]) => {
    const [over, under] = JSON.parse(key) as [string, string], x = Math.round(r.at / 65536), z = r.at - x * 65536;
    return `'${over}' lies ${(r.least * 100).toFixed(0)} to ${(r.most * 100).toFixed(0)} cm over '${under}' on ${(r.squares * STEP * STEP).toLocaleString('en')} m2, first at x ${x * STEP}, z ${z * STEP}. Far away the lower one can come through: cut it away underneath, or make both one sheet with apart()`;
  });
}

// ---- Travel rules (docs/crossing-zones.md) that shapes alone can show ----
const GATE_AT: Record<Exclude<Gate, 'middle'>, [number, number]> = { north: [0, -250], south: [0, 250], east: [250, 0], west: [-250, 0] };

/** Solid triangles of the still world, sorted into squares, for asking what is under or in front of a point. */
class Solids {
  #cells = new Map<number, number[]>();
  #t: number[] = [];
  constructor(open: OpenPack) {
    const { pack } = open;
    for (const c of pack.colliders) {
      if (c.mover !== undefined) continue;
      const group = c.instances === undefined ? null : pack.instances[c.instances];
      if (group?.mover !== undefined) continue;
      const m = pack.meshes[c.mesh], pos = open.f32(m.pos, 3), idx = open.u32(m.idx), xf = group ? open.f32(group.xf, 12) : Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0);
      for (let k = 0; k < xf.length; k += 12) {
        const world = new Float64Array(pos.length);
        for (let i = 0; i < pos.length; i += 3) for (let r = 0; r < 3; r++) world[i + r] = xf[k + r * 4] * pos[i] + xf[k + r * 4 + 1] * pos[i + 1] + xf[k + r * 4 + 2] * pos[i + 2] + xf[k + r * 4 + 3];
        for (let t = 0; t < idx.length; t += 3) this.#add([0, 1, 2].flatMap((j) => [...world.subarray(idx[t + j] * 3, idx[t + j] * 3 + 3)]));
      }
    }
  }
  #add(v: number[]): void {
    const id = this.#t.length;
    this.#t.push(...v);
    const cell = (a: number): number => Math.floor(a / 4);
    for (let x = cell(Math.min(v[0], v[3], v[6])); x <= cell(Math.max(v[0], v[3], v[6])); x++) for (let z = cell(Math.min(v[2], v[5], v[8])); z <= cell(Math.max(v[2], v[5], v[8])); z++) {
      const key = x * 65536 + z, list = this.#cells.get(key);
      if (list) list.push(id); else this.#cells.set(key, [id]);
    }
  }
  /** Points about 0.4 m apart on every steep solid face, for finding walls that a vertical line would slip past. */
  *walls(): Generator<[number, number, number]> {
    const t = this.#t;
    for (let i = 0; i < t.length; i += 9) {
      const ux = t[i + 3] - t[i], uy = t[i + 4] - t[i + 1], uz = t[i + 5] - t[i + 2], vx = t[i + 6] - t[i], vy = t[i + 7] - t[i + 1], vz = t[i + 8] - t[i + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (Math.abs(ny) > 0.5 * Math.hypot(nx, ny, nz)) continue;
      const n = Math.min(600, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) / 0.4));
      for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) yield [t[i] + (ux * a + vx * b) / n, t[i + 1] + (uy * a + vy * b) / n, t[i + 2] + (uz * a + vz * b) / n];
    }
  }
  /** Heights of every solid surface on the vertical line through x, z. */
  heights(x: number, z: number): number[] {
    const out: number[] = [], t = this.#t;
    for (const i of this.#cells.get(Math.floor(x / 4) * 65536 + Math.floor(z / 4)) ?? []) {
      const ax = t[i], az = t[i + 2], bx = t[i + 3] - ax, bz = t[i + 5] - az, cx = t[i + 6] - ax, cz = t[i + 8] - az, d = bx * cz - cx * bz;
      if (Math.abs(d) < 1e-12) continue;
      const u = ((x - ax) * cz - (z - az) * cx) / d, v = ((z - az) * bx - (x - ax) * bz) / d;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) out.push(t[i + 1] + u * (t[i + 4] - t[i + 1]) + v * (t[i + 7] - t[i + 1]));
    }
    return out;
  }
}

export function checkTravel(open: OpenPack): string[] {
  const { pack: p } = open, out: string[] = [], solids = new Solids(open);
  const lines = p.routes.map((r) => ({ ...r, pts: open.f32(r.pts, 3) }));
  const near = (a: ArrayLike<number>, x: number, z: number, d: number): boolean => Math.hypot(a[0] - x, a[2] - z) <= d;
  for (const [gate, [x, z]] of Object.entries(GATE_AT)) {
    const ends = lines.flatMap((r) => [...(r.from === gate ? [r.pts.subarray(0, 3)] : []), ...(r.to === gate ? [r.pts.subarray(-3)] : [])]);
    if (ends.length === 0) out.push(`no route reaches the ${gate} gate`);
    for (const e of ends) if (!near(e, x, z, 2) || Math.abs(e[1]) > 0.5) out.push(`a route ends at ${[...e].map((v) => v.toFixed(1)).join(', ')}, not at the ${gate} gate (${x}, 0, ${z})`);
    if (!p.rides.some((r) => near(r.pos, x, z, 30))) out.push(`no ride waits within 30 m of the ${gate} gate`);
  }
  if (!p.rides.some((r) => near(r.pos, 0, 0, 60))) out.push('no ride waits within 60 m of the middle');
  // Which gates can be reached from the north one by following routes?
  const seen = new Set<string>(['north']);
  for (let grew = true; grew;) { grew = false; for (const r of lines) for (const [a, b] of [[r.from, r.to], [r.to, r.from]]) if (seen.has(a) && !seen.has(b)) { seen.add(b); grew = true; } }
  const cross = lines.some((r) => new Set([r.from, r.to]).size === 2 && ['north', 'south'].includes(r.from) && ['north', 'south'].includes(r.to))
    && lines.some((r) => ['east', 'west'].includes(r.from) && ['east', 'west'].includes(r.to));
  if (!cross) for (const gate of Object.keys(GATE_AT)) if (!seen.has(gate)) out.push(`the ${gate} gate is not joined to the others`);

  for (const r of lines) {
    const gaps: string[] = [], blocks: string[] = [], steep: string[] = [], road = new Map<number, number>(), square = (x: number, z: number): number => Math.floor(x * 2) * 65536 + Math.floor(z * 2);
    if (r.width < 12) out.push(`route ${r.name} is ${r.width} m wide; at least 12 m is needed`);
    for (let i = 3; i < r.pts.length; i += 3) {
      const [ax, ay, az, bx, by, bz] = r.pts.subarray(i - 3, i + 3), run = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(run * 2)), lanes = Math.ceil(r.width);
      if (Math.abs(by - ay) > run * Math.tan((20 * Math.PI) / 180) + 1e-6) steep.push(`x ${ax.toFixed(0)}, z ${az.toFixed(0)}`);
      const sx = run > 0 ? -(bz - az) / run : 0, sz = run > 0 ? (bx - ax) / run : 0, half = Math.max(0, r.width / 2 - 0.25);
      for (let k = 0; k <= steps; k++) for (let lane = -lanes; lane <= lanes; lane++) {
        const side = lane / lanes, f = k / steps, x = Math.min(249.99, Math.max(-249.99, ax + (bx - ax) * f + sx * half * side)), z = Math.min(249.99, Math.max(-249.99, az + (bz - az) * f + sz * half * side));
        const y = ay + (by - ay) * f, hits = solids.heights(x, z), where = `x ${x.toFixed(0)}, z ${z.toFixed(0)}`;
        road.set(square(x, z), y);
        if (!hits.some((h) => Math.abs(h - y) <= 0.6)) gaps.push(where);
        if (hits.some((h) => h > y + 0.6 && h < y + 3)) blocks.push(where);
      }
    }
    for (const [x, h, z] of solids.walls()) { const y = road.get(square(x, z)); if (y !== undefined && h > y + 0.6 && h < y + 3) blocks.push(`x ${x.toFixed(0)}, z ${z.toFixed(0)}`); }
    const some = (l: string[]): string => `${l.length} places, first at ${l[0]}`;
    if (steep.length) out.push(`route ${r.name} is steeper than 20 degrees: ${some(steep)}`);
    if (gaps.length) out.push(`route ${r.name} has no solid ground within 0.6 m of its line: ${some(gaps)}`);
    if (blocks.length) out.push(`route ${r.name} has something solid in the way below 3 m: ${some(blocks)}`);
  }
  return out;
}

/**
 * What is drawn on the roads of a travel version, solid or not: a tent or a camp fire that nobody bumps into still
 * stands in the way. Things that move, and fields, are left out. Gates and flags are meant to be there from 3 m up.
 */
export function overRoads(open: OpenPack): string[] {
  const { pack: p } = open, solids = new Solids(open), square = (x: number, z: number): number => Math.floor(x * 2) * 65536 + Math.floor(z * 2), cell = (v: number): number => Math.floor(v / 4);
  const floor = new Map<number, [y: number, least: number]>(), cells = new Map<number, [low: number, high: number]>();
  for (const r of p.routes) {
    const pts = open.f32(r.pts, 3), lanes = Math.ceil(r.width * 1.5);
    for (let i = 3; i < pts.length; i += 3) {
      const [ax, ay, az, bx, by, bz] = pts.subarray(i - 3, i + 3), run = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(run * 3));
      if (!(run > 0)) continue;
      for (let k = 0; k <= steps; k++) for (let lane = -lanes; lane <= lanes; lane++) {
        const f = k / steps, side = (lane / lanes) * (r.width / 2 - 0.25), x = ax + (bx - ax) * f - ((bz - az) / run) * side, z = az + (bz - az) * f + ((bx - ax) / run) * side, line = ay + (by - ay) * f;
        if (floor.has(square(x, z))) continue;
        // What carries the road is not on it: measure from the solid ground, allowing for its slope within half a metre.
        const y = Math.max(...solids.heights(x, z).filter((h) => Math.abs(h - line) <= 0.6), -Infinity), base = y === -Infinity ? line : y, key = cell(x) * 65536 + cell(z), box = cells.get(key);
        floor.set(square(x, z), [base, 0.15 + (0.6 * Math.abs(by - ay)) / run]);
        if (box) { box[0] = Math.min(box[0], base); box[1] = Math.max(box[1], base + 3); } else cells.set(key, [base, base + 3]);
      }
    }
  }
  const meets = (lx: number, ly: number, lz: number, hx: number, hy: number, hz: number): boolean => {
    for (let x = cell(lx); x <= cell(hx); x++) for (let z = cell(lz); z <= cell(hz); z++) { const c = cells.get(x * 65536 + z); if (c && ly < c[1] && hy > c[0]) return true; }
    return false;
  };
  const found = new Map<string, { places: Map<number, string>; high: number }>();
  for (const g of p.instances) {
    if (g.mover !== undefined) continue;
    const m = p.meshes[g.mesh], pos = open.f32(m.pos, 3), idx = open.u32(m.idx), xf = open.f32(g.xf, 12), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], w = new Float64Array(pos.length);
    for (let i = 0; i < pos.length; i++) { low[i % 3] = Math.min(low[i % 3], pos[i]); high[i % 3] = Math.max(high[i % 3], pos[i]); }
    for (let k = 0; k < xf.length; k += 12) {
      const mid = [0, 1, 2].map((r) => xf[k + r * 4 + 3] + [0, 1, 2].reduce((s, a) => s + (xf[k + r * 4 + a] * (low[a] + high[a])) / 2, 0)), half = [0, 1, 2].map((r) => [0, 1, 2].reduce((s, a) => s + (Math.abs(xf[k + r * 4 + a]) * (high[a] - low[a])) / 2, 0));
      if (!meets(mid[0] - half[0], mid[1] - half[1], mid[2] - half[2], mid[0] + half[0], mid[1] + half[1], mid[2] + half[2])) continue;
      for (let i = 0; i < pos.length; i += 3) for (let r = 0; r < 3; r++) w[i + r] = xf[k + r * 4] * pos[i] + xf[k + r * 4 + 1] * pos[i + 1] + xf[k + r * 4 + 2] * pos[i + 2] + xf[k + r * 4 + 3];
      for (let t = 0; t < idx.length; t += 3) {
        const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
        if (!meets(Math.min(w[a], w[b], w[c]), Math.min(w[a + 1], w[b + 1], w[c + 1]), Math.min(w[a + 2], w[b + 2], w[c + 2]), Math.max(w[a], w[b], w[c]), Math.max(w[a + 1], w[b + 1], w[c + 1]), Math.max(w[a + 2], w[b + 2], w[c + 2]))) continue;
        const u = [0, 1, 2].map((r) => w[b + r] - w[a + r]), v = [0, 1, 2].map((r) => w[c + r] - w[a + r]), n = Math.min(600, Math.max(1, Math.ceil(Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2])) / 0.4)));
        for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
          const x = w[a] + (u[0] * i + v[0] * j) / n, z = w[a + 2] + (u[2] * i + v[2] * j) / n, on = floor.get(square(x, z)); if (!on) continue;
          const up = w[a + 1] + (u[1] * i + v[1] * j) / n - on[0];
          if (up <= on[1] || up >= 3) continue;
          const name = `'${m.name}' (${p.materials[g.material].name})`, place = cell(x) * 65536 + cell(z);
          let row = found.get(name); if (!row) found.set(name, (row = { places: new Map(), high: 0 }));
          row.high = Math.max(row.high, up); if (!row.places.has(place)) row.places.set(place, `x ${x.toFixed(0)} z ${z.toFixed(0)}`);
        }
      }
    }
  }
  return [...found].sort((a, b) => b[1].places.size - a[1].places.size).map(([name, r]) => `${name} stands on a road or hangs under 3 m over it, up to ${r.high.toFixed(1)} m, in ${r.places.size} ${r.places.size === 1 ? 'square' : 'squares'} of 4 m: ${[...r.places.values()].slice(0, 4).join('; ')}${r.places.size > 4 ? '; ...' : ''}`);
}

/** How many plants a field grows, before any thin out: density adds up over the squares between samples. */
export function plantsIn(open: OpenPack, f: Pack['fields'][number]): number {
  const d = open.u8(f.density, 1);
  let sum = 0;
  for (let j = 0; j + 1 < f.h; j++) for (let i = 0; i + 1 < f.w; i++) sum += d[j * f.w + i] + d[j * f.w + i + 1] + d[(j + 1) * f.w + i] + d[(j + 1) * f.w + i + 1];
  return Math.round((sum / 4 / 255) * f.step * f.step * f.perM2);
}

/** Counts for reports. */
export function countPack(p: Pack): { triangles: number; placed: number; copies: number } {
  const triangles = p.meshes.reduce((n, m) => n + m.idx.n / 3, 0);
  return { triangles, placed: p.instances.reduce((n, g) => n + (g.xf.n * p.meshes[g.mesh].idx.n) / 3, 0), copies: p.instances.reduce((n, g) => n + g.xf.n, 0) };
}
