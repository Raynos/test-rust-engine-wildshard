// Turns what the room built into what the engine can carry: its packed cells, sorted by paint; its loose parts; its stones, cloth and water.
import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, Color, Group, InstancedMesh, Matrix4, Mesh, Object3D, Vector3, type Material, type Texture } from 'three';
import { around, far, kind, leaves, shareRepeats, solid, surface, type Shader, type Space, type SurfaceMaterial, throwsShade } from '@engine2/sdk';
import { WIDE, blocks, rows, sift, type Goes } from './petty.ts';
import { airOf } from './air.ts';
import * as W from '../shaders/world.ts';
import * as things from '../shaders/things.ts';
import { land } from '../shaders/land.ts';
import { HAZE } from '../shaders/common.ts';
import { GU } from './room/gfx/material.ts';
import { T } from './room/gfx/textures.ts';
import { BLAST_WALL, WORKINGS } from './room/world/layout.ts';
import { plainPicture, type Maps } from './maps.ts';
import type { buildRoom } from './build-room.ts';

type Room = Awaited<ReturnType<typeof buildRoom>>;
export type Place = 'outside' | 'vault' | 'locks' | 'workings' | 'arena';
export const PLACES: readonly Place[] = ['outside', 'vault', 'locks', 'workings', 'arena'];
export interface Report { [what: string]: { stored: number; placed: number; shapes: number } }

/** Which of the room's five places a point is in. */
export function placeOf(x: number, y: number, z: number): Place {
  if (y < -100) return 'arena';
  if (WORKINGS.y < 0 && y < -20 && x > 108 && x < 148 && z < 104) return 'workings';
  if (y < -35) return x > 135 ? 'vault' : 'locks';
  return y > 135 && x > 108 && x < 148 && z > -4 && z < 108 ? 'workings' : 'outside';
}
/** The great wall's outer face is a skin of stones, 5 to 11 cm before its core, and in their shade the core is all but black. From afar the cook leaves some stones out, and a phone doesn't
 * load the small ones past 100 m: there black holes stood in the wall. So the core glows by about half of what a stone has in the sun. Between the stones it still is the darker one. */
const CORE = .3;
const inCore = (x: number, z: number, nx: number): boolean => nx > .95 && Math.abs(x - BLAST_WALL.x1) < .012 && Math.abs(z) < 88;
/**
 * Pavers and freestone that lie on the land are materials of their own, by these numbers. Low graphics take all floors from one picture, and a material shares
 * its fine part only if it lies flat on the rest of it: with the terraces and wall tops that wear the same stone, the lane in the middle of the road got a
 * coarse part, and white rims. Both or neither: with the pavers alone, freestone takes the part that the vault's and the arena's floors need.
 */
const LAID: Record<number, number> = { [T.PAVER]: 63, [T.FREESTONE]: 62 }, FLUSH = .3;
const layerOf = (given: number): number => Number(Object.keys(LAID).find((l) => LAID[Number(l)] === given) ?? given);
const PAINT: Record<number, [Shader, Record<string, number>?]> = {
  [T.METAL]: [W.metal], [T.CONCRETE]: [W.concrete], [T.COBBLE]: [W.paving, { ruts: 1 }], [T.ROOF]: [W.worn, { kind: 2 }], [T.STRIPE]: [W.worn, { kind: 1 }], [T.ROCK]: [W.rock], [T.GRASS]: [W.paving], [T.DIRT]: [W.paving, { ruts: 1 }], [T.PLATE]: [W.plate], [T.GRAVEL]: [W.paving, { ruts: 1 }],
  [T.TILE]: [W.paving], [T.PAVER]: [W.paving], [T.PLASTER]: [W.worn], [T.PANEL]: [W.plate], [T.SAND]: [W.paving], [T.LITTER]: [W.paving], [T.BRASS]: [W.brass], [T.FREESTONE]: [W.paving], [T.YARD_CONCRETE]: [W.paving],
};
/** Under the yard nothing is seen from farther than across the largest hall. */
export const INDOORS = { gone: 260, thin: 180 };
/** Across the arena one sees 115 m. A phone in Low draws 390 rows and loads up to a fifth of these metres, 52 of 260: the far windows had no glass there, and
 * the neighbours' red cliffs stood in them. So the arena loads further than it is drawn. The other halls are short enough. */
export const leavesIn = (at: string): typeof INDOORS & { loads?: number } => (at === 'arena' ? { ...INDOORS, loads: 640 } : INDOORS);
/** Points of one paint in one place, gathered from many of the room's cells. */
class Heap { P: number[] = []; N: number[] = []; U: number[] = []; C: number[] = []; E: number[] = []; I: number[] = []; }
type Row = readonly [number, number, number];

/** Marks and leaves on the ground outside: in blocks, since a thing's distance counts from its middle. A small phone loads a sixth as far, 107 m, and their shader has faded them out by 95 m. */
const MARKS = { block: 40, gone: 240, thin: 192, loads: 640 };
/** What dresses the streets (Geo.dress: flowers, bunting, casks and tables by the inn, stains on the plaster): small blocks of its own, so that a small phone does without it from 60 m, a sixth of `loads`. */
const DRESS = { block: 24, gone: 300, thin: 160, loads: 360 };
/** Part of a place the room shows only to those who go in: what of it isn't in there waits, unplaced, at the zone's middle. */
const indoors = (o: Object3D | null): boolean => !!o && (!!o.userData.indoors || indoors(o.parent));

export function convert(room: Room, maps: Maps, worlds: Record<Place, Object3D>, spaces: Record<Place, Space>): { report: Report; land: Mesh[]; loose: Map<Object3D, Object3D>; dress: (g: BufferGeometry, at: Place) => Mesh[]; material: (s: Shader, settings?: Record<string, any>, look?: object) => SurfaceMaterial; picture: (t: Texture | null) => Texture; board: () => Object3D } {
  const report: Report = {}, tell = (what: string, tris: number, copies: number, fresh = true): void => { const r = (report[what] ??= { stored: 0, placed: 0, shapes: 0 }); if (fresh) { r.stored += tris; r.shapes++; } r.placed += tris * copies; };
  const terrain = room.terrain as any, made = new Map<string, SurfaceMaterial>(), light = room.light.spaces;
  const material = (s: Shader, settings: Record<string, any> = {}, look: object = {}): SurfaceMaterial => {
    const key = `${s.module.name} ${Object.entries(settings).map(([k, v]) => `${k}=${v?.isTexture ? v.uuid : v}`).join(' ')} ${JSON.stringify(look)}`; let m = made.get(key);
    if (!m) made.set(key, (m = surface(s, { ...Object.fromEntries(s.textures.filter((t) => t in maps.world && !(t in settings)).map((t) => [t, maps.world[t]])), ...settings } as any, look as any)));
    return m;
  };
  /** The room's lamps and glow as they are in one place. */
  const lamps = (at: Place): Record<string, any> => ({ lamp: maps.lamps[at], lamps: light[at].lamps, slag: light[at].slag, glow: light[at].glow, stray: at === 'arena' ? .45 / 2.35 : 0, under: { outside: -12, vault: -80, locks: -80, workings: WORKINGS.y < 0 ? -80 : 100, arena: -190 }[at] });
  /** How wet a place's floors are, as the room says for each, and the lamps they mirror. */
  const wet = (at: Place): Record<string, any> => (at === 'outside' ? { streak: maps.white } : { ...maps.streaks[at], gloss: { vault: .1, locks: 1, workings: 1, arena: .16 }[at] });
  const DOUBLE = { side: 'double' }, CUT = { ...DOUBLE, alpha: 'mask' };
  const paint = (given: number, at: Place, sides: 1 | 2, sways: boolean): SurfaceMaterial => {
    // (the centimetre is there only so that it isn't one material with the same stone elsewhere: nothing lies at that depth)
    const layer = layerOf(given), apart = layer === given ? {} : { under: -12.01 };
    if (layer >= 100) return material(W.leaf, { base: maps.leafSheet }, { ...CUT, cutoff: .42 });
    if (sways) return material(W.bough, { base: maps.base(layer), detail: maps.detail(layer), glow: light[at].glow }, DOUBLE);
    if (layer >= 80) return material(W.litter, { base: maps.base(T.LITTER), glow: light[at].glow }, { ...CUT, cutoff: .5 });
    if (layer >= 64) return material(W.decal, { base: maps.decalSheet, glow: light[at].glow }, { ...CUT, cutoff: .5 });
    // (in the halls even plain things may be a wet floor: planks, gratings, the bilge's water)
    // Low graphics paints everything built in one colour a point. The outside walls and chimneys keep their bricks and blocks there: without them they
    // were bare brown pipes. Both wear one shader, which the zone has anyway, so it needs no more than before.
    // The quarry's rock keeps its beds there in the same way: the material with the look from afar, all of it large rock but for 57 blocks.
    const walls = at === 'outside' && (layer === T.REDBRICK || layer === T.BRICK) ? { painted: false } : {};
    const [own, more] = PAINT[layer] ?? [W.plain], s = own === W.plain && at !== 'outside' ? W.paving : own; return material(s, { base: maps.base(layer), detail: maps.detail(layer), ...lamps(at), ...(s === W.paving ? wet(at) : {}), ...more, ...apart }, sides === 2 ? { ...DOUBLE, ...walls } : own === W.rock && at === 'outside' ? { painted: false, far: { look: 'rock', turns: { noise: .03 } } } : walls);
  };
  const NAMES = Object.fromEntries(Object.entries(T).map(([k, v]) => [v, k.toLowerCase()])), nameOf = (l: number): string => (l >= 100 ? 'leaves' : l >= 80 ? 'fallen leaves' : l >= 64 ? 'marks' : NAMES[layerOf(l)] ?? `layer ${l}`);
  const setUv = (h: Heap, layer: number, u: number, v: number): void => { if (layer >= 64 && layer < 80) { const d = layer - 64; h.U.push((d % 4 + u) / 4, (Math.floor(d / 4) + 1 - v) / 4); } else { const k = layer === T.BRICK ? .52 : 1; h.U.push(u * k, v * k); } };
  const shape = (h: Heap): BufferGeometry => {
    const g = new BufferGeometry(), n = h.P.length / 3, put = (k: string, a: number[], size: number): void => void g.setAttribute(k, new BufferAttribute(Float32Array.from(a), size));
    put('position', h.P, 3); put('normal', h.N, 3); put('uv', h.U, 2); put('color', h.C, 3);
    ['aGlow', 'aFoot', 'aEave', 'aKind'].forEach((k, j) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = h.E[i * 4 + j]; g.setAttribute(k, new BufferAttribute(a, 1)); });
    g.setIndex(new BufferAttribute(Uint32Array.from(h.I), 1)); return g;
  };

  // ---- everything built or planted that stays where it is, in the order it was built ----
  const heaps = new Map<string, Heap>(), chunks = room.chunks as any, gone = { under: 0, flat: 0, small: 0 }, q = new Vector3(), n3 = new Vector3();
  for (const part of chunks.parts as { st?: any; from: number; count: number; run?: any[]; size: number; name?: string; lit: boolean; dress?: boolean }[]) {
    const to = new Map<string, Map<number, number>>();
    if (part.st) {
      for (let t = part.from; t < part.from + part.count; t += 3) triangle(part, part.st, t, to, part.st.I[t], part.st.I[t + 1], part.st.I[t + 2]);
    } else for (let r = 0; r < part.run!.length; r += 5) { const [st, t, a, b, c] = part.run!.slice(r, r + 5); triangle(part, st, t, to, a, b, c); }
  }
  /** Whether a triangle looks up and lies on the land. */
  function lies({ P, NL }: any, ...of: [number, number, number]): boolean {
    return of.every((i) => { const x = NL[i * 4], y = NL[i * 4 + 1], z = NL[i * 4 + 2], on = P[i * 3 + 1] - terrain.h(P[i * 3], P[i * 3 + 2]); return y > .8 * Math.hypot(x, y, z) && Math.abs(on) < FLUSH; });
  }
  /** One triangle to the heap of its paint. `ids` are its points as the builder knew them, so that what was joined stays joined. */
  function triangle(part: { name?: string; dress?: boolean }, st: any, t: number, to: Map<string, Map<number, number>>, ...ids: [number, number, number]): void {
    const { P, U, NL, CE, AO, SW, I } = st, a = I[t], b = I[t + 1], c = I[t + 2], w = NL[a * 4 + 3], layer = w < 0 ? -1 - w : w, at = part.name ? placeOf((P[a * 3] + P[b * 3] + P[c * 3]) / 3, (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3, (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3) : 'outside', shown = layer in LAID && at === 'outside' && lies(st, a, b, c) ? LAID[layer]! : layer, key = `${at} ${shown} ${SW ? 1 : 0}${part.dress && at === 'outside' ? ' 0 dress' : ''}`;
    let h = heaps.get(key), m = to.get(key); if (!h) heaps.set(key, (h = new Heap())); if (!m) to.set(key, (m = new Map()));
    for (let n = 0; n < 3; n++) {
      const i = I[t + n]; let k = m.get(ids[n]);
      if (k === undefined) {
        m.set(ids[n], (k = h.P.length / 3)); h.P.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); n3.set(NL[i * 4], NL[i * 4 + 1], NL[i * 4 + 2]).normalize(); h.N.push(n3.x, n3.y, n3.z); setUv(h, layer, U[i * 2], U[i * 2 + 1]);
        for (let j = 0; j < 3; j++) h.C.push((CE[i * 4 + j] / 255) ** 2 * 2);
        const glow = (CE[i * 4 + 3] / 255) ** 2 * 6.25 * (NL[i * 4 + 3] < 0 ? -1 : 1);
        h.E.push(layer === T.BRICK && at === 'outside' && inCore(P[i * 3], P[i * 3 + 2], n3.x) ? Math.max(glow, CORE) : glow, Math.min(4, AO[i * 2] / 256), Math.min(4, AO[i * 2 + 1] / 256), SW ? SW[i * 4] / 255 : layer >= 80 ? layer - 80 : 0);
      }
      h.I.push(k);
    }
  }
  const under = (x: number, y: number, z: number): boolean => y > -30 && Math.abs(x) < 249 && Math.abs(z) < 249 && y < terrain.h(x, z) - .12;
  /** Leaves out the triangles that are under the land wherever the shape stands, `each` by `each`: a leaf's card goes whole or stays whole. */
  const above = (g: BufferGeometry, places: readonly Matrix4[], each = 1): void => {
    const P = g.attributes.position, I = g.index!.array, low = new Uint8Array(P.count).fill(1), keep: number[] = [];
    for (const m of places) for (let i = 0; i < P.count; i++) if (low[i]) { q.fromBufferAttribute(P, i).applyMatrix4(m); if (!under(q.x, q.y, q.z)) low[i] = 0; }
    for (let t = 0; t < I.length; t += 3 * each) { const card = Array.from(I.slice(t, t + 3 * each)); if (card.every((i) => low[i])) gone.under += each; else keep.push(...card); }
    if (keep.length < I.length) g.setIndex(keep);
  };
  const HOME = new Matrix4();
  // A hall's walls and roof throw no shade in the room: its key light stands above the roof and lights the floor all the same.
  // The arena's do here, so that the sun comes in by the windows; on its floor and walls the shader works those patches out, as in the room.
  const shadeless = (m: Mesh): void => { m.userData.shadeless = true; throwsShade(m, false); };
  for (const [key, h] of [...heaps].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const [at, l, s, way, dress] = key.split(' ') as [Place, string, string, string, string?], layer = Number(l), name = `${way === '1' ? 'way ' : ''}${nameOf(layer)}${s === '1' && layer < 100 ? ' that sways' : ''}${dress ? ', dressing' : ''}`, own = new Group(); heaps.delete(key);
    const whole = shape(h), air = airOf(whole);
    if (air) {
      const mesh = solid(Object.assign(new Mesh(air, paint(layer, at, 1, s === '1')), { name: `${name}, air` }), false);
      if (at !== 'outside') { far(mesh, 'none', { ...leavesIn(at), from: 'own middle' }); if (at !== 'arena') shadeless(mesh); }
      worlds[at].add(mesh); tell(`${at}, air`, air.index!.count / 3, 1);
    }
    own.add(Object.assign(new Mesh(whole, paint(layer, at, 1, s === '1')), { name }));
    // What the room built again and again is stored once. A copy shows the first one's shade in its creases, and its place in the paint.
    // (A way down is seen from the air as well, straight down its open shaft: it stays in one piece at every distance, and gets coarser as the yard does.)
    if (way === '1') { const mesh = own.children[0] as Mesh; if (at !== 'arena') shadeless(mesh); worlds[at].add(mesh); tell(`${at} ${name}`, h.I.length / 3, 1); continue; }
    const found = shareRepeats(own, { ignore: layer < 64 ? ['aFoot', 'aEave', 'uv'] : ['aFoot', 'aEave'], shade: .16, error: .01 });
    const open = at === 'outside' && s !== '1' && layer < 64, stood = ([...own.children] as Mesh[]).map((mesh) => {
      const many = (mesh as InstancedMesh).isInstancedMesh ? (mesh as InstancedMesh) : null, x = new Matrix4(), places = many ? Array.from({ length: many.count }, (_, i) => { many.getMatrixAt(i, x); return x.clone(); }) : [HOME];
      if (at === 'outside') { above(mesh.geometry, places, layer >= 100 ? 2 : 1); if (many) places.forEach((m, i) => { inward(mesh.geometry, m); many.setMatrixAt(i, m); }); else mesh.geometry = pressed(mesh.geometry, HOME, nameOf(layer) === 'rock' ? shell : side); }
      return { mesh, many, places };
    }).filter(({ mesh }) => mesh.geometry.index!.count), held = open ? rows(stood.map(({ mesh, places }) => ({ g: mesh.geometry, places }))) : [];
    for (const [n, { mesh, many, places }] of stood.entries()) {
      if (s === '1') kind(mesh, 'static'); const what = `${at === 'outside' ? 'built' : at} ${name}${many ? ', copies' : ''}`;
      if (dress) {
        if (many) { if (s === '1') kind(mesh, 'static'); worlds[at].add(far(mesh, 'none', { gone: DRESS.gone, thin: DRESS.thin, loads: DRESS.loads })); tell(`${what}`, mesh.geometry.index!.count / 3, places.length); continue; }
        for (const g of blocks(mesh.geometry, DRESS.block)) { g.computeBoundingBox(); const mid = g.boundingBox!.getCenter(new Vector3()), own = new Mesh(g.translate(-mid.x, -mid.y, -mid.z), mesh.material); own.position.copy(mid); own.name = mesh.name; if (s === '1') kind(own, 'static'); worlds[at].add(far(own, 'none', { gone: DRESS.gone, thin: DRESS.thin, loads: DRESS.loads })); tell(what, g.index!.count / 3, 1); }
        continue;
      }
      // Of what is built in the open, small and thin pieces go their own way: by 500 m they are gone.
      const { stays, goes } = open ? sift(mesh.geometry, many ? places.length : 0, held[n]) : { stays: mesh.geometry, goes: [] as Goes[] };
      for (const { g, wide } of goes) {
        let small: Mesh; if (many) { const set = new InstancedMesh(g, mesh.material, many.count); set.instanceMatrix.copy(many.instanceMatrix); set.instanceColor = many.instanceColor; small = set; }
        else { g.computeBoundingBox(); const mid = g.boundingBox!.getCenter(new Vector3()); small = new Mesh(g.translate(-mid.x, -mid.y, -mid.z), mesh.material); small.position.copy(mid); }
        small.name = `small ${mesh.name}`; far(small, 'none', wide ? { gone: WIDE.gone, thin: WIDE.thin } : undefined); worlds[at].add(small); tell(`${what}, small`, g.index!.count / 3, places.length);
      }
      // Painted marks and drifts of fallen leaves are cards with holes, which only their shader can cut, and by 95 m it has faded them out, where the room stops drawing them.
      // The painted steps of the cook know no holes: there each drift was a full red square. So they are gone before the first of those steps, 250 m.
      if (at === 'outside' && layer >= 64 && layer < 100 && s !== '1') {
        const parts = many ? [mesh.geometry] : blocks(mesh.geometry, MARKS.block);
        for (const g of parts) {
          let mark: Mesh = mesh; if (!many) { g.computeBoundingBox(); const mid = g.boundingBox!.getCenter(new Vector3()); mark = new Mesh(g.translate(-mid.x, -mid.y, -mid.z), mesh.material); mark.position.copy(mid); mark.name = mesh.name; }
          worlds[at].add(far(mark, 'none', { gone: MARKS.gone, thin: MARKS.thin, loads: MARKS.loads })); tell(what, g.index!.count / 3, places.length);
        }
        continue;
      }
      // A crown is loose cards. The cook drops only what is closed, so without steps of their own every card would stay as far as 16 km.
      if (stays && layer >= 100) { const cards = stays.index!.count / 6; if (cards >= 8) leaves(stays, { each: 2, last: many ? 5 : Math.max(8, Math.round(cards / 40)) }); }
      if (stays) { mesh.geometry = stays; if (at !== 'outside' && at !== 'arena') shadeless(mesh); if (at !== 'outside') far(mesh, 'none', s === '1' || layer >= 100 ? leavesIn(at) : { ...leavesIn(at), from: 'own middle' }); worlds[at].add(mesh); tell(what, stays.index!.count / 3, places.length); }
    }
    if (process.env.CRATEFALL_TELL && found.before > 9000) console.log(`${at} ${name}: ${found.before} triangles, ${found.things} things in ${found.copies} copies, ${found.after} stored`);
  }

  // ---- the land ----
  // (its index holds a coarser set and one for shadows as well, behind the one that is drawn)
  const lands: Mesh[] = [];
  /** Cuts the land away where a shaft comes up. */
  terrain.group.traverse((o: any) => { if (!o.isMesh) return; const g = new BufferGeometry(); for (const k of ['position', 'normal']) g.setAttribute(k, floats(o.geometry.attributes[k])); g.setIndex(new BufferAttribute(Uint32Array.from(o.geometry.index.array.subarray(0, o.geometry.drawRange.count)), 1)); g.applyMatrix4(o.matrixWorld); const m = new Mesh(g, material(land, { lamp: maps.lamps.outside, lamps: light.outside.lamps, slag: light.outside.slag }, { far: { look: 'land', turns: { noise: .011, rock: .0126 } } })); m.name = 'land'; worlds.outside.add(m); lands.push(m); tell('land', g.index!.count / 3, 1); });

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
  /** Loose stones and small plants lie on the ground in the open; far away nobody misses them. */
  const LEAVES: Record<string, { gone: number; thin: number }> = { herbs: { gone: 500, thin: 250 }, stones: { gone: 500, thin: 250 } };
  const seen = new Set<BufferGeometry>();
  const put = (from: Mesh, at: Place, name: string, g: BufferGeometry, m: Material): void => {
    const im = from as InstancedMesh, stand: number[] = []; if (im.isInstancedMesh) { const x = new Matrix4(); for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, x); x.premultiply(from.matrixWorld); stand.push(i); } }
    const copies = im.isInstancedMesh ? stand.length : 1; if (!copies || !g.index!.count) return;
    let mesh: Mesh;
    if (im.isInstancedMesh) { const many = new InstancedMesh(g, m, copies), x = new Matrix4(), c = new Color(); for (let i = 0; i < copies; i++) { im.getMatrixAt(stand[i], x); x.premultiply(from.matrixWorld); if (at === 'outside') inward(g, x); many.setMatrixAt(i, x); if (im.instanceColor) { im.getColorAt(stand[i], c); many.setColorAt(i, c); } } mesh = many; }
    else { mesh = new Mesh(at === 'outside' ? pressed(g, from.matrixWorld) : g, m); mesh.matrixAutoUpdate = false; mesh.matrix.copy(from.matrixWorld); mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale); mesh.matrixAutoUpdate = true; }
    if (at === 'outside' && name in LEAVES) far(mesh, 'none', { ...LEAVES[name], from: 'own middle' });
    if (at !== 'outside') far(mesh, 'none', { ...leavesIn(at), from: 'own middle' });
    if (at !== 'outside' && !from.castShadow) shadeless(mesh);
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
    const at = placeOf(box.x, box.y, box.z); if (!shown || (at === 'outside' && indoors(o))) return;
    if (Math.max(Math.abs(box.x), Math.abs(box.z)) > 252 || m.isMeshDepthMaterial) return;
    const key = String(m.customProgramCacheKey?.() ?? '');
    if (g.attributes.aLayer) { const basic = m.type === 'MeshBasicMaterial'; for (const s of split(g)) put(o, at, basic ? 'glow' : 'parts', s.g, basic ? material(things.glow, { base: maps.base(s.layer) }) : paint(s.layer, at, m.side === 2 ? 2 : 1, false)); return; }
    if (g.attributes.aFlutter) return put(o, at, 'standards', plain(g, m.color, ['aFlutter']), material(things.cloth, { base: picture(m.map) }, DOUBLE));
    if (g.attributes.aMRE) return put(o, at, 'hoverboards', dyed(g, m), material(things.board, { base: picture(m.map2.value) }));
    if (m.type === 'MeshStandardMaterial' && m.normalMap && m.roughnessMap) { const p = plain(g, m.color); return put(o, at, 'stones', p, material(things.stone, { base: picture(m.map), detail: picture(m.normalMap), arm: picture(m.roughnessMap) }, m.side === 2 ? DOUBLE : {})); }
    if (m.type === 'MeshStandardMaterial' && m.alphaTest > 0 && m.side === 2) return put(o, at, 'herbs', plain(g, m.color), material(things.herb, { base: picture(m.map) }, { ...CUT, cutoff: m.alphaTest, name: 'herb leaves' }));
    if (m.type === 'MeshStandardMaterial' && at === 'outside' && within(o, 'Mainspring')) {
      const hex = m.color.getHex(); if (hex === 0xa7c0b9 || hex === 0x60827e) return put(o, at, 'fountain', plain(g, m.color), material(things.fountain, { pool: hex === 0x60827e ? 1 : 0 }, hex === 0x60827e ? {} : { alpha: 'blend' }));
      return put(o, at, 'fountain', plain(g, m.color), material(things.casting, { base: picture(m.map), rough: m.roughness, metal: m.metalness }));
    }
    if (m.type === 'MeshStandardMaterial') {
      const hot = m.emissive.r + m.emissive.g + m.emissive.b, look = m.alphaTest > 0 ? { ...(m.side === 2 ? DOUBLE : {}), alpha: 'mask', cutoff: m.alphaTest } : m.side === 2 ? DOUBLE : {};
      // (a belt's picture runs on with the clock: a tenth of a second says how fast)
      let flow = 0; if (/offset\.x/.test(String(m.onBeforeRender))) { const was = GU.uTime.value; GU.uTime.value = .1; m.onBeforeRender(); flow = -m.map.offset.x / .1; GU.uTime.value = was; }
      // (Low keeps the pictures: painted at their points the signs were blank and the square had no slabs)
      return put(o, at, m.map ? 'signs and pictures' : 'fittings', plain(g, m.color, [], m.map), material(things.thing, { flow: +flow.toFixed(3), base: picture(m.map), rough: +m.roughness.toFixed(2), metal: +m.metalness.toFixed(2), shine: hot > 0 ? +(m.emissiveIntensity * Math.max(m.emissive.r, m.emissive.g, m.emissive.b)).toFixed(3) : 0 }, m.map ? { ...look, painted: false } : look));
    }
    if (m.type === 'MeshBasicMaterial' && m.blending === 1 && !m.transparent) return put(o, at, 'glow', plain(g, m.color), material(things.glow, { base: picture(m.map) }, m.side === 2 ? DOUBLE : {}));
    if (m.type === 'ShaderMaterial' && Object.keys(m.uniforms).join() === 'uTime,uNoise') return put(o, at, 'falling slag', plain(g, new Color(1, 1, 1)), material(things.slagfall, {}, { ...DOUBLE, alpha: 'mask', cutoff: .5 }));
    if (m.uniforms?.uHorizon) return put(o, at, 'quarry windows', plain(g, new Color(1, 1, 1)), material(things.pane, { horizon: picture(m.uniforms.uHorizon.value) }, { ...DOUBLE, fog: false }));
    // The room hazes its walls, and not the light that stands in the air before them.
    if (m.uniforms?.uFlip) return put(o, at, 'beams of light', plain(g, m.uniforms.uColor.value), material(things.beam, { strength: m.uniforms.uK.value, flip: m.uniforms.uFlip.value }, { ...DOUBLE, alpha: 'add', fog: false }));
    if (m.uniforms?.uAbsorb) return void waters.push([o, at]);
    odd[`${m.type} ${m.name} ${Math.round((g.index?.count ?? g.attributes.position.count) / 3)}t ${key.slice(0, 20)}`] = (odd[`${m.type} ${m.name} ${Math.round((g.index?.count ?? g.attributes.position.count) / 3)}t ${key.slice(0, 20)}`] ?? 0) + 1;
  };
  const waters: [Mesh, Place][] = [];
  walk(room.scene, true); room.water.updateMatrixWorld(true); walk(room.water, true);

  // ---- water: a sheet of 2 m squares where there is some, each point knowing how deep it is ----
  for (const [o, at] of waters) {
    const u = (o.material as any).uniforms; if (u.uMode.value > .5) continue;
    o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox!.clone().applyMatrix4(o.matrixWorld), y = b.max.y, P: number[] = [], D: number[] = [], F: number[] = [], I: number[] = [], ids = new Map<string, number>(), bed = u.uShore.value.w > .5 && at === 'outside', step = bed ? 2 : 4;
    const mid = b.getCenter(new Vector3()), r = Math.min(b.max.x - b.min.x, b.max.z - b.min.z) / 2, round = o.geometry.type === 'CircleGeometry';
    const id = (x: number, z: number): number => { const k = `${x} ${z}`; let i = ids.get(k); if (i === undefined) { ids.set(k, (i = P.length / 3)); P.push(x, y, z); D.push(bed ? Math.min(8, y - terrain.h(x, z)) : u.uBedDepth.value); F.push(...(bed ? [(terrain.h(x - 2, z) - terrain.h(x + 2, z)) / 4, (terrain.h(x, z - 2) - terrain.h(x, z + 2)) / 4] : [0, 0])); } return i; };
    const edges = (lo: number, hi: number): number[] => { const n = Math.max(1, Math.ceil((hi - lo) / step)); return Array.from({ length: n + 1 }, (_, i) => lo + (hi - lo) * i / n); }, xs = edges(b.min.x, b.max.x), zs = edges(b.min.z, b.max.z);
    for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < xs.length; i++) {
      if (round && Math.hypot((xs[i] + xs[i + 1]) / 2 - mid.x, (zs[j] + zs[j + 1]) / 2 - mid.z) > r) continue;
      if (bed && Math.min(terrain.h(xs[i], zs[j]), terrain.h(xs[i + 1], zs[j]), terrain.h(xs[i], zs[j + 1]), terrain.h(xs[i + 1], zs[j + 1])) > y + .06) continue;
      const a = id(xs[i], zs[j]), c = id(xs[i + 1], zs[j]), d = id(xs[i], zs[j + 1]), e = id(xs[i + 1], zs[j + 1]); I.push(a, d, c, c, d, e);
    }
    if (bed) {
      // Low ground beside the lake, as the ditch along the race track, lies under its level too, but behind the bank. Only the largest piece is the lake.
      const up = D.map((_, i) => i), top = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, size = new Map<number, number>();
      for (let k = 0; k < I.length; k += 3) { up[top(I[k + 1])] = top(I[k]); up[top(I[k + 2])] = top(I[k]); }
      for (let k = 0; k < I.length; k += 3) size.set(top(I[k]), (size.get(top(I[k])) ?? 0) + 1);
      const lake = [...size].sort((q, r) => r[1] - q[1])[0]?.[0], kept = I.filter((_, k) => top(I[k - (k % 3)]) === lake); I.length = 0; for (const i of kept) I.push(i);
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(P), 3)); g.setAttribute('aDeep', new BufferAttribute(Float32Array.from(D), 1)); g.setAttribute('aFall', new BufferAttribute(Float32Array.from(F), 2)); g.setAttribute('uv', new BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I); g.computeVertexNormals();
    // What stands round it, for it to mirror. The lake's wall stands where the rock behind it rises, a basin's just past its corners.
    const half = b.getSize(new Vector3()), wide = bed ? 50 : Math.hypot(half.x, half.z) / 2 + 2, tall = bed ? 40 : Math.max(8, wide);
    const bank = around(spaces[at], worlds[at], { name: `bank of ${o.name || (bed ? 'the lake' : 'a basin')}`, from: [mid.x, y + .02, mid.z], radius: wide, low: y, high: y + tall, width: bed ? 2048 : 512, height: bed ? 256 : 128, near: .2, reach: bed ? 160 : 60, leave: (m) => m.name === 'water' });
    // A picture that repeats is loaded for a hundred texels a metre, and from 40 m off a phone had only its last ones, half empty: where a ripple met the
    // rock it mirrored nothing but bright haze, and the lake was full of white flecks. This one is laid once round the lake, so it says so.
    bank.picture.wrapS = bank.picture.wrapT = ClampToEdgeWrapping;
    const mesh = new Mesh(g, material(things.water, { shallow: tuple(u.uA.value), bed: tuple(u.uB.value), dye: u.uAbsorb.value.toArray(), shore: bed ? 1 : 0, deepest: I.reduce((m, i) => Math.max(m, D[i]!), 0), round: bank.picture, wall: bank.wall, tall: bank.tall, air: [...room.light.spaces[at]!.fog], thin: room.light.spaces[at]!.fogDensity, warm: at === 'outside' ? [...HAZE.sun, HAZE.power] : [0, 0, 0, 0] }, { alpha: 'blend' })); mesh.name = 'water'; worlds[at].add(mesh); tell('water', I.length / 3, 1);
  }
  if (process.env.CRATEFALL_TELL) { console.log('triangles left out:', gone); console.log('not carried over:', odd); }
  /** One of the room's packed shapes, ready to be hung on something that moves. */
  const dress = (g: BufferGeometry, at: Place): Mesh[] => split(g).map((s) => { const m = new Mesh(s.g, paint(s.layer, at, 1, false)); m.name = 'moving parts'; tell('moving parts', s.g.index!.count / 3, 1); return m; });
  /** The room's own hoverboard, looking to -z, as something to ride. */
  const board = (): Object3D => { const craft = new Group(), o = room.board!; o.updateMatrixWorld(true); o.traverse((c: any) => { if (!c.isMesh) return; const m = new Mesh(dyed(c.geometry, c.material), material(things.board, { base: picture(c.material.map2.value) })); c.matrixWorld.decompose(m.position, m.quaternion, m.scale); m.name = 'hoverboard'; craft.add(m); }); const turned = new Group(); craft.rotation.y = Math.PI; turned.add(craft); return turned; };
  return { report, land: lands, loose, dress, material, picture, board };
}
/** Only the land ends on the line itself. All else, the paving at the gates too, stops 2 cm before it: the cook holds
 *  what is on the line in place however far away, and a thing's edge there would count as the top of the land. */
const EDGE = 249.98, side = (v: number): number => Math.min(EDGE, Math.max(-EDGE, v));
/** The same for boulders, of which several stand in one place on the line: what reaches past becomes a shell of 8 cm, the further out the further out.
 *  Flat, their fronts and backs and those of their neighbours would all lie in one plane, and flicker. */
const shell = (v: number): number => { const d = Math.abs(v) - EDGE + .08; return d > 0 ? Math.sign(v) * (EDGE - .08 + .08 * d / (d + 2)) : v; };
/** What reaches past the square is pressed against it, which keeps every shape closed. */
function pressed(g: BufferGeometry, at: Matrix4, to = side): BufferGeometry {
  const b = (g.boundingBox ?? (g.computeBoundingBox(), g.boundingBox!)).clone().applyMatrix4(at); if (b.max.x <= EDGE && b.max.z <= EDGE && b.min.x >= -EDGE && b.min.z >= -EDGE) return g;
  const out = g.clone(), P = out.attributes.position as BufferAttribute, v = new Vector3(), back = at.clone().invert(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(at); v.set(to(v.x), v.y, to(v.z)).applyMatrix4(back); P.setXYZ(i, v.x, v.y, v.z); } out.boundingBox = null; return out;
}
/** A copy that reaches past the square moves in by as much. */
function inward(g: BufferGeometry, x: Matrix4): void {
  const b = (g.boundingBox ?? (g.computeBoundingBox(), g.boundingBox!)).clone().applyMatrix4(x), e = x.elements;
  e[12] += Math.max(0, -EDGE - b.min.x) - Math.max(0, b.max.x - EDGE); e[14] += Math.max(0, -EDGE - b.min.z) - Math.max(0, b.max.z - EDGE);
}
const within = (o: Object3D, name: string): boolean => { for (let p: Object3D | null = o; p; p = p.parent) if (p.name === name) return true; return false; };
const tuple = (c: Color): Row => [c.r, c.g, c.b];
function floats(a: any): BufferAttribute { const v = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) v[i * a.itemSize + j] = a.getComponent(i, j); return new BufferAttribute(v, a.itemSize); }
