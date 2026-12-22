// Turns what the room built into what the engine can carry: its packed cells, sorted by paint; its loose parts; its stones, cloth and water.
import { BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, Object3D, Vector3, type Material, type Texture } from 'three';
import { kind, surface, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import * as W from '../shaders/world.ts';
import * as things from '../shaders/things.ts';
import { land } from '../shaders/land.ts';
import { GU } from './room/gfx/material.ts';
import { T } from './room/gfx/textures.ts';
import { plainPicture, type Maps } from './maps.ts';
import type { buildRoom } from './build-room.ts';

type Room = Awaited<ReturnType<typeof buildRoom>>;
export type Place = 'outside' | 'vault' | 'locks' | 'workings' | 'arena';
export const PLACES: readonly Place[] = ['outside', 'vault', 'locks', 'workings', 'arena'];
export interface Report { [what: string]: { stored: number; placed: number; shapes: number } }

/** Which of the room's five places a point is in. */
export function placeOf(x: number, y: number, z: number): Place {
  if (y < -100) return 'arena';
  if (y < -35) return x > 135 ? 'vault' : 'locks';
  return y > 135 && x > 108 && x < 148 && z > -4 && z < 108 ? 'workings' : 'outside';
}
const PAINT: Record<number, [Shader, Record<string, number>?]> = {
  [T.METAL]: [W.metal], [T.CONCRETE]: [W.concrete], [T.COBBLE]: [W.paving, { ruts: 1 }], [T.ROOF]: [W.roof], [T.STRIPE]: [W.stripe], [T.ROCK]: [W.rock], [T.GRASS]: [W.paving], [T.DIRT]: [W.paving, { ruts: 1 }], [T.PLATE]: [W.plate], [T.GRAVEL]: [W.paving, { ruts: 1 }],
  [T.TILE]: [W.paving], [T.PAVER]: [W.paving], [T.PLASTER]: [W.plaster], [T.PANEL]: [W.plate], [T.SAND]: [W.paving], [T.LITTER]: [W.paving], [T.BRASS]: [W.brass], [T.FREESTONE]: [W.paving], [T.YARD_CONCRETE]: [W.paving],
};
/** Points of one paint in one place, gathered from many of the room's cells. */
class Heap { P: number[] = []; N: number[] = []; U: number[] = []; C: number[] = []; E: number[] = []; I: number[] = []; }
type Row = readonly [number, number, number];

export function convert(room: Room, maps: Maps, worlds: Record<Place, Object3D>): { report: Report; land: Mesh[]; loose: Map<Object3D, Object3D>; dress: (g: BufferGeometry, at: Place) => Mesh[]; material: (s: Shader, settings?: Record<string, any>, look?: object) => SurfaceMaterial; picture: (t: Texture | null) => Texture } {
  const report: Report = {}, tell = (what: string, tris: number, copies: number, fresh = true): void => { const r = (report[what] ??= { stored: 0, placed: 0, shapes: 0 }); if (fresh) { r.stored += tris; r.shapes++; } r.placed += tris * copies; };
  const terrain = room.terrain as any, made = new Map<string, SurfaceMaterial>(), light = room.light.spaces;
  const material = (s: Shader, settings: Record<string, any> = {}, look: object = {}): SurfaceMaterial => {
    const key = `${s.module.name} ${Object.entries(settings).map(([k, v]) => `${k}=${v?.isTexture ? v.uuid : v}`).join(' ')} ${JSON.stringify(look)}`; let m = made.get(key);
    if (!m) made.set(key, (m = surface(s, { ...Object.fromEntries(s.textures.filter((t) => t in maps.world && !(t in settings)).map((t) => [t, maps.world[t]])), ...settings } as any, look as any)));
    return m;
  };
  /** The room's lamps and glow as they are in one place. */
  const lamps = (at: Place): Record<string, any> => ({ lamp: maps.lamps[at], lamps: light[at].lamps, glow: light[at].glow, under: { outside: -12, vault: -80, locks: -80, workings: 100, arena: -190 }[at] });
  const DOUBLE = { side: 'double' }, CUT = { ...DOUBLE, alpha: 'mask' };
  const paint = (layer: number, at: Place, sides: 1 | 2, sways: boolean): SurfaceMaterial => {
    if (layer >= 100) return material(W.leaf, { base: maps.leafSheet }, { ...CUT, cutoff: .42 });
    if (sways) return material(W.bough, { base: maps.base(layer), detail: maps.detail(layer), glow: light[at].glow }, DOUBLE);
    if (layer >= 80) return material(W.litter, { base: maps.base(T.LITTER), glow: light[at].glow }, { ...CUT, cutoff: .5 });
    if (layer >= 64) return material(W.decal, { base: maps.decalSheet, glow: light[at].glow }, { ...CUT, cutoff: .5 });
    const [s, more] = PAINT[layer] ?? [W.plain]; return material(s, { base: maps.base(layer), detail: maps.detail(layer), ...lamps(at), ...more }, sides === 2 ? DOUBLE : {});
  };
  const NAMES = Object.fromEntries(Object.entries(T).map(([k, v]) => [v, k.toLowerCase()])), nameOf = (l: number): string => (l >= 100 ? 'leaves' : l >= 80 ? 'fallen leaves' : l >= 64 ? 'marks' : NAMES[l] ?? `layer ${l}`);
  const setUv = (h: Heap, layer: number, u: number, v: number): void => { if (layer >= 64 && layer < 80) { const d = layer - 64; h.U.push((d % 4 + u) / 4, (Math.floor(d / 4) + 1 - v) / 4); } else { const k = layer === T.BRICK ? .52 : 1; h.U.push(u * k, v * k); } };
  const shape = (h: Heap): BufferGeometry => {
    const g = new BufferGeometry(), n = h.P.length / 3, put = (k: string, a: number[], size: number): void => void g.setAttribute(k, new BufferAttribute(Float32Array.from(a), size));
    put('position', h.P, 3); put('normal', h.N, 3); put('uv', h.U, 2); put('color', h.C, 3);
    ['aGlow', 'aFoot', 'aEave', 'aKind'].forEach((k, j) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = h.E[i * 4 + j]; g.setAttribute(k, new BufferAttribute(a, 1)); });
    g.setIndex(new BufferAttribute(Uint32Array.from(h.I), 1)); return g;
  };

  // ---- the room's packed cells: everything built or planted that stays where it is ----
  const heaps = new Map<string, Heap>(), chunks = room.chunks as any, skip = new Set<Mesh>(chunks.blocks.flatMap((b: any) => b.kids.map((k: any) => k.mesh))), gone = { under: 0, flat: 0 };
  const q = new Vector3(), n3 = new Vector3();
  for (const cell of chunks.cells) {
    const mesh = cell.mesh as Mesh; if (skip.has(mesh)) continue;
    const g = mesh.geometry, P = g.attributes.position, U = g.attributes.uv, NL = g.attributes.aNL.array as Int8Array, CE = g.attributes.aCE.array as Uint8Array, AO = g.attributes.aAO.array as Int16Array, SW = g.attributes.aSway as BufferAttribute | undefined, I = g.index!.array, to = new Map<string, Map<number, number>>();
    const X = new Float32Array(P.count * 3), low = new Uint8Array(P.count);
    for (let i = 0; i < P.count; i++) { q.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld); q.toArray(X, i * 3); if (q.y > -30 && Math.abs(q.x) < 249 && Math.abs(q.z) < 249 && q.y < terrain.h(q.x, q.z) - .12) low[i] = 1; }
    const inside = cell.name ? undefined : 'outside';
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2]; if (low[a] && low[b] && low[c]) { gone.under++; continue; }
      const w = NL[a * 4 + 3], layer = w < 0 ? -1 - w : w, at = inside ?? placeOf((X[a * 3] + X[b * 3] + X[c * 3]) / 3, (X[a * 3 + 1] + X[b * 3 + 1] + X[c * 3 + 1]) / 3, (X[a * 3 + 2] + X[b * 3 + 2] + X[c * 3 + 2]) / 3), key = `${at} ${layer} ${SW ? 1 : 0}`;
      let h = heaps.get(key), m = to.get(key); if (!h) heaps.set(key, (h = new Heap())); if (!m) to.set(key, (m = new Map()));
      for (const i of [a, b, c]) {
        let k = m.get(i);
        if (k === undefined) {
          m.set(i, (k = h.P.length / 3)); h.P.push(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]); n3.set(NL[i * 4], NL[i * 4 + 1], NL[i * 4 + 2]).normalize(); h.N.push(n3.x, n3.y, n3.z); setUv(h, layer, U.getX(i), U.getY(i));
          for (let j = 0; j < 3; j++) h.C.push((CE[i * 4 + j] / 255) ** 2 * 2);
          h.E.push((CE[i * 4 + 3] / 255) ** 2 * 6.25 * (NL[i * 4 + 3] < 0 ? -1 : 1), Math.min(4, AO[i * 2] / 256), Math.min(4, AO[i * 2 + 1] / 256), SW ? SW.getX(i) : layer >= 80 ? layer - 80 : 0);
        }
        h.I.push(k);
      }
    }
  }
  for (const [key, h] of [...heaps].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const [at, l, s] = key.split(' ') as [Place, string, string], layer = Number(l), mesh = new Mesh(shape(h), paint(layer, at, 1, s === '1')); mesh.name = s === '1' && layer < 100 ? `${nameOf(layer)} that sways` : nameOf(layer);
    if (s === '1') kind(mesh, 'static'); worlds[at].add(mesh); tell(`${at === 'outside' ? 'built' : at} ${mesh.name}`, h.I.length / 3, 1);
  }

  // ---- the land ----
  const lands: Mesh[] = [];
  terrain.group.traverse((o: any) => { if (!o.isMesh) return; const g = new BufferGeometry(); for (const k of ['position', 'normal']) g.setAttribute(k, floats(o.geometry.attributes[k])); g.setIndex(new BufferAttribute(Uint32Array.from(o.geometry.index.array), 1)); g.applyMatrix4(o.matrixWorld); const m = new Mesh(g, material(land, { lamp: maps.lamps.outside })); m.name = 'land'; worlds.outside.add(m); lands.push(m); tell('land', g.index!.count / 3, 1); });

  // ---- everything else, by the material it was drawn with ----
  const shapes = new Map<string, { layer: number; g: BufferGeometry }[]>(), plains = new Map<string, BufferGeometry>(), pics = new Map<Texture, Texture>(), loose = new Map<Object3D, Object3D>(), box = new Vector3(), odd: Record<string, number> = {};
  const picture = (t: Texture | null): Texture => { if (!t) return maps.white; let p = pics.get(t); if (!p) { try { p = plainPicture(t, (t.name || (t.image as any)?.src?.split?.('/').at(-1) || 'sign').replace('.webp', '')); } catch { odd['a picture without pixels'] = (odd['a picture without pixels'] ?? 0) + 1; p = maps.white; } pics.set(t, p); } return p; };
  /** One geometry, once for each paint on it. */
  const split = (g: BufferGeometry): { layer: number; g: BufferGeometry }[] => {
    let s = shapes.get(g.uuid); if (s) return s;
    const by = new Map<number, Heap>(), to = new Map<number, Map<number, number>>(), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color, L = g.attributes.aLayer, E = g.attributes.aEmit, idx = g.index?.array ?? Uint32Array.from({ length: P.count }, (_, i) => i);
    for (let t = 0; t < idx.length; t += 3) {
      const layer = Math.round(L.getX(idx[t])); let h = by.get(layer), m = to.get(layer); if (!h) { by.set(layer, (h = new Heap())); to.set(layer, (m = new Map())); }
      for (let c = 0; c < 3; c++) { const i = idx[t + c]; let k = m!.get(i); if (k === undefined) { m!.set(i, (k = h.P.length / 3)); h.P.push(P.getX(i), P.getY(i), P.getZ(i)); h.N.push(N.getX(i), N.getY(i), N.getZ(i)); setUv(h, layer, U.getX(i), U.getY(i)); h.C.push(C.getX(i), C.getY(i), C.getZ(i)); h.E.push(E.getX(i), 4, 4, layer >= 80 ? layer - 80 : 0); } h.I.push(k); }
    }
    shapes.set(g.uuid, (s = [...by].sort((a, b) => a[0] - b[0]).map(([layer, h]) => ({ layer, g: shape(h) })))); return s;
  };
  /** A geometry as ordinary numbers, its point colours multiplied by one more. */
  const plain = (g: BufferGeometry, by: Color, keep: readonly string[] = [], map: Texture | null = null): BufferGeometry => {
    const across = map?.repeat.x ?? 1, up = map?.repeat.y ?? 1, key = `${g.uuid} ${by.getHex()} ${across} ${up}`; let out = plains.get(key); if (out) return out; out = new BufferGeometry();
    const P = g.attributes.position, C = g.attributes.color, n = P.count, c = new Float32Array(n * 3);
    out.setAttribute('position', floats(P)); if (g.attributes.normal) out.setAttribute('normal', floats(g.attributes.normal)); out.setAttribute('uv', g.attributes.uv ? floats(g.attributes.uv) : new BufferAttribute(new Float32Array(n * 2), 2));
    for (let i = 0; i < n; i++) { c[i * 3] = by.r * (C ? C.getX(i) : 1); c[i * 3 + 1] = by.g * (C ? C.getY(i) : 1); c[i * 3 + 2] = by.b * (C ? C.getZ(i) : 1); }
    if (across !== 1 || up !== 1) { const U = out.attributes.uv as BufferAttribute; for (let i = 0; i < n; i++) U.setXY(i, U.getX(i) * across, U.getY(i) * up); }
    out.setAttribute('color', new BufferAttribute(c, 3)); for (const k of keep) out.setAttribute(k, floats(g.attributes[k]));
    out.setIndex(new BufferAttribute(Uint32Array.from(g.index ? g.index.array : [...Array(n).keys()]), 1)); if (!out.attributes.normal) out.computeVertexNormals();
    plains.set(key, out); return out;
  };
  /** The hoverboard, each point in the colour its slot of the palette has. */
  const dyed = (g: BufferGeometry, m: any): BufferGeometry => { const out = plain(g, new Color(1, 1, 1), ['aMRE']), S = g.attributes.aSlot, C = out.attributes.color as BufferAttribute; for (let i = 0; i < S.count; i++) { const p = Math.round(S.getX(i)) % 32 * 3, dye = m.palette.value; C.setXYZ(i, dye[p], dye[p + 1], dye[p + 2]); } return out; };
  const seen = new Set<BufferGeometry>();
  const put = (from: Mesh, at: Place, name: string, g: BufferGeometry, m: Material): void => {
    const im = from as InstancedMesh, copies = im.isInstancedMesh ? im.count : 1; if (!copies || !g.index!.count) return;
    let mesh: Mesh;
    if (im.isInstancedMesh) { const many = new InstancedMesh(g, m, copies), x = new Matrix4(), c = new Color(); for (let i = 0; i < copies; i++) { im.getMatrixAt(i, x); many.setMatrixAt(i, x.premultiply(from.matrixWorld)); if (im.instanceColor) { im.getColorAt(i, c); many.setColorAt(i, c); } } mesh = many; }
    else { mesh = new Mesh(g, m); mesh.matrixAutoUpdate = false; mesh.matrix.copy(from.matrixWorld); mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale); mesh.matrixAutoUpdate = true; }
    mesh.name = name; worlds[at].add(mesh); loose.set(mesh, from); tell(name, g.index!.count / 3, copies, !seen.has(g)); seen.add(g);
  };
  const walk = (o: Object3D, shown: boolean): void => {
    const any = o as any; if (o === chunks.group || o === terrain.group || /^(beyond|far range|weather|traffic|cloud-cards|glow-halos|Crawler tread)/.test(o.name)) return;
    shown &&= o.visible;
    if (any.isMesh) take(any, shown);
    if (any.isLOD) { if (any.levels[0]) walk(any.levels[0].object, shown); return; }
    for (const c of o.children) walk(c, shown);
  };
  const take = (o: Mesh, shown: boolean): void => {
    const g = o.geometry, m = (Array.isArray(o.material) ? o.material[0] : o.material) as any; if (!g.attributes.position?.count) return;
    if (!g.boundingBox) g.computeBoundingBox(); g.boundingBox!.getCenter(box).applyMatrix4(o.matrixWorld);
    if ((o as InstancedMesh).isInstancedMesh) { const x = new Matrix4(); if (!(o as InstancedMesh).count) return; (o as InstancedMesh).getMatrixAt(0, x); box.setFromMatrixPosition(x.premultiply(o.matrixWorld)); }
    const at = placeOf(box.x, box.y, box.z); if (!shown && at === 'outside') return;
    if (Math.max(Math.abs(box.x), Math.abs(box.z)) > 252 || m.isMeshDepthMaterial) return;
    const key = String(m.customProgramCacheKey?.() ?? '');
    if (g.attributes.aLayer) { const basic = m.type === 'MeshBasicMaterial'; for (const s of split(g)) put(o, at, basic ? 'glow' : 'parts', s.g, basic ? material(things.glow, { base: maps.base(s.layer) }) : paint(s.layer, at, m.side === 2 ? 2 : 1, false)); return; }
    if (g.attributes.aFlutter) return put(o, at, 'standards', plain(g, m.color, ['aFlutter']), material(things.cloth, { base: picture(m.map) }, DOUBLE));
    if (g.attributes.aMRE) return put(o, at, 'hoverboards', dyed(g, m), material(things.board, { base: picture(m.map2.value) }));
    if (m.type === 'MeshStandardMaterial' && m.normalMap && m.roughnessMap) { const p = plain(g, m.color); return put(o, at, 'stones', p, material(things.stone, { base: picture(m.map), detail: picture(m.normalMap), arm: picture(m.roughnessMap) }, m.side === 2 ? DOUBLE : {})); }
    if (m.type === 'MeshStandardMaterial' && m.alphaTest > 0 && m.side === 2) return put(o, at, 'herbs', plain(g, m.color), material(things.herb, { base: picture(m.map) }, { ...CUT, cutoff: m.alphaTest }));
    if (m.type === 'MeshStandardMaterial' && at === 'outside' && under(o, 'Mainspring')) {
      const hex = m.color.getHex(); if (hex === 0xa7c0b9 || hex === 0x60827e) return put(o, at, 'fountain', plain(g, m.color), material(things.fountain, { pool: hex === 0x60827e ? 1 : 0 }, hex === 0x60827e ? {} : { alpha: 'blend' }));
      return put(o, at, 'fountain', plain(g, m.color), material(things.casting, { base: picture(m.map), rough: m.roughness, metal: m.metalness }));
    }
    if (m.type === 'MeshStandardMaterial') {
      const hot = m.emissive.r + m.emissive.g + m.emissive.b, look = m.alphaTest > 0 ? { ...(m.side === 2 ? DOUBLE : {}), alpha: 'mask', cutoff: m.alphaTest } : m.side === 2 ? DOUBLE : {};
      // (a belt's picture runs on with the clock: a tenth of a second says how fast)
      let flow = 0; if (/offset\.x/.test(String(m.onBeforeRender))) { const was = GU.uTime.value; GU.uTime.value = .1; m.onBeforeRender(); flow = -m.map.offset.x / .1; GU.uTime.value = was; }
      return put(o, at, m.map ? 'signs and pictures' : 'fittings', plain(g, m.color, [], m.map), material(things.thing, { flow: +flow.toFixed(3), base: picture(m.map), rough: +m.roughness.toFixed(2), metal: +m.metalness.toFixed(2), shine: hot > 0 ? +(m.emissiveIntensity * Math.max(m.emissive.r, m.emissive.g, m.emissive.b)).toFixed(3) : 0 }, look));
    }
    if (m.type === 'MeshBasicMaterial' && m.blending === 1 && !m.transparent) return put(o, at, 'glow', plain(g, m.color), material(things.glow, { base: picture(m.map) }, m.side === 2 ? DOUBLE : {}));
    if (m.uniforms?.uAbsorb) return void waters.push([o, at]);
    odd[`${m.type} ${m.name} ${Math.round((g.index?.count ?? g.attributes.position.count) / 3)}t ${key.slice(0, 20)}`] = (odd[`${m.type} ${m.name} ${Math.round((g.index?.count ?? g.attributes.position.count) / 3)}t ${key.slice(0, 20)}`] ?? 0) + 1;
  };
  const waters: [Mesh, Place][] = [];
  walk(room.scene, true); room.water.updateMatrixWorld(true); walk(room.water, true);

  // ---- water: a sheet of 2 m squares where there is some, each point knowing how deep it is ----
  for (const [o, at] of waters) {
    const u = (o.material as any).uniforms; if (u.uMode.value > .5) continue;
    o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox!.clone().applyMatrix4(o.matrixWorld), y = b.max.y, P: number[] = [], D: number[] = [], I: number[] = [], ids = new Map<string, number>(), bed = u.uShore.value.w > .5 && at === 'outside', step = bed ? 2 : 4;
    const mid = b.getCenter(new Vector3()), r = Math.min(b.max.x - b.min.x, b.max.z - b.min.z) / 2, round = o.geometry.type === 'CircleGeometry';
    const id = (x: number, z: number): number => { const k = `${x} ${z}`; let i = ids.get(k); if (i === undefined) { ids.set(k, (i = P.length / 3)); P.push(x, y, z); D.push(bed ? Math.min(8, y - terrain.h(x, z)) : u.uBedDepth.value); } return i; };
    const edges = (lo: number, hi: number): number[] => { const n = Math.max(1, Math.ceil((hi - lo) / step)); return Array.from({ length: n + 1 }, (_, i) => lo + (hi - lo) * i / n); }, xs = edges(b.min.x, b.max.x), zs = edges(b.min.z, b.max.z);
    for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < xs.length; i++) {
      if (round && Math.hypot((xs[i] + xs[i + 1]) / 2 - mid.x, (zs[j] + zs[j + 1]) / 2 - mid.z) > r) continue;
      if (bed && Math.min(terrain.h(xs[i], zs[j]), terrain.h(xs[i + 1], zs[j]), terrain.h(xs[i], zs[j + 1]), terrain.h(xs[i + 1], zs[j + 1])) > y + .06) continue;
      const a = id(xs[i], zs[j]), c = id(xs[i + 1], zs[j]), d = id(xs[i], zs[j + 1]), e = id(xs[i + 1], zs[j + 1]); I.push(a, d, c, c, d, e);
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(P), 3)); g.setAttribute('aDeep', new BufferAttribute(Float32Array.from(D), 1)); g.setAttribute('uv', new BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I); g.computeVertexNormals();
    const mesh = new Mesh(g, material(things.water, { shallow: tuple(u.uA.value), bed: tuple(u.uB.value), dye: u.uAbsorb.value.toArray(), ...(bed ? { bank: [.3, .25, .17], banks: .46 } : o.name === 'Movers Run coolant' ? { bank: [.2, .22, .19], banks: .3 } : {}) }, { alpha: 'blend' })); mesh.name = 'water'; worlds[at].add(mesh); tell('water', I.length / 3, 1);
  }
  if (process.env.CRATEFALL_TELL) { console.log('buried triangles left out:', gone.under); console.log('not carried over:', odd); }
  /** One of the room's packed shapes, ready to be hung on something that moves. */
  const dress = (g: BufferGeometry, at: Place): Mesh[] => split(g).map((s) => { const m = new Mesh(s.g, paint(s.layer, at, 1, false)); m.name = 'moving parts'; tell('moving parts', s.g.index!.count / 3, 1); return m; });
  return { report, land: lands, loose, dress, material, picture };
}
const under = (o: Object3D, name: string): boolean => { for (let p: Object3D | null = o; p; p = p.parent) if (p.name === name) return true; return false; };
const tuple = (c: Color): Row => [c.r, c.g, c.b];
function floats(a: any): BufferAttribute { const v = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) v[i * a.itemSize + j] = a.getComponent(i, j); return new BufferAttribute(v, a.itemSize); }
