// Turns what the room draws into the zone's meshes: things that come again and again as copies, all the rest cut into blocks, each triangle with the
// numbers its shader reads. The pictures on it are laid by where it stands (shaders/stuff.ts), so a flat face needs no place on a picture, and a box is eight points.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Color, InstancedMesh, Matrix4, Mesh, Vector3, type BufferGeometry, type Group, type Material } from 'three';
import { castsShadow, far, foliage, stems, throwsShade, type LeafRow, type StemRow } from '@engine2/sdk';
import { Bin, WIDE } from './bin.ts';
import { bunches, bySize, sorted } from './little.ts';
import { gates } from './gates.ts';
import { copyStays, LARGE_OF, largeGoes, largeOf } from './large.ts';
import { blockGoes, GOODS, goneFor, NARROW, NEAR, thinGoes } from './leaves.ts';
import { isOpen, type Dressed, type Piece } from './dressed.ts';
import { forms, rowOf, stemOf } from './foliage.ts';
import { Boxes } from './hidden.ts';
import { share, type Copy, type Thing } from './repeats.ts';
import { SCANS } from '../shaders/scans.ts';
import { bar, box, goesInDistrict, isSimple, stand, type Simple } from './simple.ts';
import { simpler } from './simpler.ts';

export type Stuff = 'stuff' | 'paved' | 'glow' | 'leaf' | 'cloth' | 'awning' | 'goods' | 'rock';
/** What each of them hands its shader beside place, normal and colour. */
export const NUMBERS: Record<Stuff, readonly string[]> = { stuff: ['aCode', 'aTop', 'aFoot', 'aYaw'], paved: ['aCode', 'aTop', 'aFoot', 'aYaw'], glow: ['aGlow'], leaf: [], cloth: [], awning: ['aThin', 'aLot'], goods: [], rock: [] };
export const PICTURED: ReadonlySet<Stuff> = new Set(['leaf', 'cloth', 'awning', 'goods', 'rock']);
/** Bits over the scan's number (0 to 23; 24 paint, 25 bare metal) in `aCode`. */
/** How much of a leaf's fourth colour number tells how much of the open air it has; what is over says that it belongs to a round bush */
export const LEAF = { open: .498 } as const;
/** The room opens a district only close by: from across the river it shows the plain city's form of these, pale boards of cast concrete, and close by their own, stained nearly black. Ours stand at every distance, so their concrete goes from the one to the other on the way (CODE.pale: shaders/things.ts) */
const PALE: ReadonlySet<string> = new Set(['temple-stair the western stair']);
/** Its parapets and pillars wear two scans nearly as black as tar (8, and 19 where it stands upright: on the ground that one is what he walks on), and are pale from afar too: so they get the stained concrete (2), and a paint that much darker that they look the same close by */
export function cast(p: Piece): Piece {
  if (!PALE.has(p.name)) return p; const S = p.geometry.getAttribute('aSurf'), C = p.geometry.getAttribute('aTint'), N = p.geometry.getAttribute('normal'), g = p.geometry.clone(), s = S.clone(), c = C.clone();
  for (let i = 0; i < S.count; i++) { const was = S.array[i * 4]!; if (was !== 8 && (was !== 19 || Math.abs(N.getY(i)) > .5)) continue; s.array[i * 4] = 2; for (let e = 0; e < 3; e++) c.array[i * 4 + e] = Math.round(C.array[i * 4 + e]! * SCANS[was]!.mean[e]! / SCANS[2]!.mean[e]!); }
  g.setAttribute('aSurf', s); g.setAttribute('aTint', c); return { ...p, geometry: g };
}
export const CODE = { paint: 24, metal: 25, /** the stained concrete that is pale from afar */ pale: 31, wet: 32, turned: 128, round: 256, askew: 512, /* two bits: how damp a level face is kept (0 to 3); of all others how brightly they shine by themselves, in 255ths of what a tube gives (0 to 3): a wall under eaves, a lamp's back. It is no light, and no step of a shape is kept for it */ more: 1024 } as const;
/** m: dirt runs down so far from an edge at most, and climbs so far from a foot */
const TOP = 4, FOOT = 2;
/** in the name of paving in which lamps lie as long lines: it has a shader of its own */
const LINED = '.lined';
/** m: the side of a block of what stands once */
const BLOCK = 50;
/** and of plants: smaller, so that those farther off are coarser */
const LEAFY = 25;
/** leaves in a block at most: a quarter of them, which is what its last step keeps, has to fit one group */
const MANY = 3000, STEMS = 1400;
/** m from the middle: here the zone ends */
export const EDGE = 250;
const FLAT = .9994, MIDDLE = 250;
export interface LeafPicture { at(u: number, v: number): readonly [number, number, number] }

const stuffOf = (p: Piece, corner: number): Stuff => {
  if (p.skin === 'leaf' || p.skin === 'cloth' || p.skin === 'awning' || p.skin === 'goods' || p.skin === 'rock') return p.skin; return p.geometry.getAttribute('aSurf').array[corner * 4 + 2]! > 4 ? 'glow' : 'stuff';
};
const v = [new Vector3(), new Vector3(), new Vector3()] as const, e1 = new Vector3(), e2 = new Vector3(), face = new Vector3(), across = new Vector3(), over = new Vector3(), way = new Vector3(), m3 = new Vector3();

export const hid = { faces: 0 };
/** Which way the world's x runs for the shape at hand: the shader lays pictures on level faces by the world, and a copy may stand turned. */
const EAST = new Vector3(1, 0, 0), ROOF = SCANS.findIndex((s) => s.id === 'roof-tiles');
/** Has a thing level faces of roof tiles? They run down its slope, so copies that look another way are a shape of their own. */
function roofed({ copies: [lead] }: Thing): boolean {
  const { of, mark } = lead!, g = of.geometry, ix = g.index!.array, S = g.getAttribute('aSurf')?.array, P = g.getAttribute('position').array; if (!S) return false;
  for (let i = mark.from; i < mark.to; i += 3) { if (S[ix[i]! * 4] !== ROOF) continue; for (let k = 0; k < 3; k++) v[k]!.fromArray(P, ix[i + k]! * 3); if (Math.abs(face.crossVectors(e1.subVectors(v[1], v[0]), e2.subVectors(v[2], v[0])).normalize().y) > .7) return true; }
  return false;
}
/** the world's x as such a copy's own shape has it (`back`: from that shape to the box of its thing) */
const eastOf = (c: Copy, back: Matrix4, to: Vector3): Vector3 => { const e = new Matrix4().multiplyMatrices(c.matrix, back).elements; return to.set(e[0]!, e[4]!, e[8]!).normalize(); };
/** One thing for each way that its copies look, a half turn counting as none. */
function byTurn(t: Thing): Thing[] {
  if (t.copies.length < 2 || !roofed(t)) return [t]; const lead = t.copies[0]!, back = lead.mark.frame.clone().invert().multiply(lead.matrix).invert(), at = new Vector3(), ways = new Map<number, Copy[]>();
  for (const c of t.copies) { eastOf(c, back, at); const k = Math.round((Math.atan2(at.z, at.x) + Math.PI) / (Math.PI / 36)) % 36, l = ways.get(k); if (l) l.push(c); else ways.set(k, [c]); }
  return [...ways.values()].map((copies) => ({ triangles: t.triangles, copies }));
}
/** The number of what a triangle is made of and how its picture lies, for the one that stands in `v`, `face`, `e1` and `e2`. */
function codeOf(p: Piece, c: readonly [number, number, number], round: boolean): { code: number; yaw: number } {
  const g = p.geometry, C = g.getAttribute('aTint')?.array, S = g.getAttribute('aSurf')?.array, U = g.getAttribute('uv')?.array, level = Math.abs(face.y) > .7, layer = S ? S[c[0] * 4]! : 255, metal = S ? S[c[0] * 4 + 3]! : 0; let yaw = 0, code: number = layer === 2 && PALE.has(p.name) ? CODE.pale : layer < 24 ? layer : metal > 45 ? CODE.metal + Math.min(5, Math.round((1 - metal / 255) / .15)) : CODE.paint;
  if (C) code += Math.round(C[c[0] * 4 + 3]! / 85) * CODE.wet;
  code += (level && !round ? p.damp ?? 0 : S ? Math.min(3, S[c[0] * 4 + 2]!) : 0) * CODE.more;
  if (round) code += CODE.round;
  else if (U && layer < 24) {
    // Which way the picture lies on it: along the wall (or along x on level ones), a quarter turned, or askew
    const s = U instanceof Uint16Array ? 1 / 65535 : 1, du1 = (U[c[1] * 2]! - U[c[0] * 2]!) * s, du2 = (U[c[2] * 2]! - U[c[0] * 2]!) * s, dv1 = (U[c[1] * 2 + 1]! - U[c[0] * 2 + 1]!) * s, dv2 = (U[c[2] * 2 + 1]! - U[c[0] * 2 + 1]!) * s, det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) > 1e-9) {
      way.copy(e1).multiplyScalar(dv2 / det).addScaledVector(e2, -dv1 / det);
      if (level) across.copy(EAST).addScaledVector(face, -face.dot(EAST)).normalize(); else across.set(face.z, 0, -face.x).normalize();
      over.crossVectors(face, across); const a = Math.atan2(way.dot(over), way.dot(across)), half = ((a % Math.PI) + Math.PI) % Math.PI, quarter = Math.abs(half - Math.PI / 2) < Math.PI / 4;
      const off = quarter ? half - Math.PI / 2 : half > Math.PI / 2 ? half - Math.PI : half; if (quarter) code += CODE.turned;
      if (Math.abs(off) > .01) { yaw = off; if (!level) code += CODE.askew; }
    }
  }
  // (it reaches the shader as a half float, and those tell whole numbers apart from -2048 to 2048 only: the upper half goes below 0)
  if (code >= 4096) throw new Error(`a piece has number ${code}, and 4095 is the last that arrives whole`);
  return { code: code < 2048 ? code : code - 4096, yaw };
}
/** The small boxes and straight bars among what is left, as copies; `left` says which triangles nobody has taken yet, and loses theirs. */
export function simples(p: Piece, left: Uint8Array, boxes: Boxes): Simple[] {
  if (p.skin !== 'scan') return []; const g = p.geometry, ix = g.index!.array, P = g.getAttribute('position').array, C = g.getAttribute('aTint').array, S = g.getAttribute('aSurf').array, out: Simple[] = [], x = new Vector3(), y = new Vector3(), z = new Vector3(), mid = new Vector3(), one = new Matrix4();
  const load = (i: number): readonly [number, number, number] => { const c = [ix[i]!, ix[i + 1]!, ix[i + 2]!] as const; for (let k = 0; k < 3; k++) v[k]!.set(P[c[k]! * 3]!, P[c[k]! * 3 + 1]!, P[c[k]! * 3 + 2]!); face.crossVectors(e1.subVectors(v[1], v[0]), e2.subVectors(v[2], v[0])).normalize(); return c; };
  const free = (from: number, to: number): boolean => { if (to <= from) return false; for (let i = from; i < to; i += 3) if (!left[i / 3]) return false; return true; }, take = (from: number, to: number): void => { left.fill(0, from / 3, to / 3); }, backs = (from: number, to: number) => (): void => { left.fill(1, from / 3, to / 3); };
  for (const l of p.laid) {
    const size = [0, 1, 2].map((a) => Math.abs(l.hi[a]! - l.lo[a]!)) as [number, number, number]; if (!isSimple(size) || l.to - l.from > 36 || !free(l.from, l.to)) continue;
    l.frame.extractBasis(x, y, z); const side: ({ code: number; colour: [number, number, number, number]; glow: number } | null)[] = [null, null, null, null, null, null]; let seen = 0, stuff: Stuff = 'stuff';
    for (let i = l.from; i < l.to; i += 3) {
      const c = load(i); if (!boxes.covers(v, face)) seen++; stuff = stuffOf(p, c[0]); const d = [face.dot(x), face.dot(y), face.dot(z)], a = Math.abs(d[0]!) > .7 ? 0 : Math.abs(d[1]!) > .7 ? 1 : 2, f = a * 2 + (d[a]! < 0 ? 1 : 0); if (side[f]) continue;
      let dirt = 0; for (const q of c) dirt += S[q * 4 + 1]! / 765; side[f] = { code: stuff === 'stuff' ? codeOf(p, c, false).code & ~CODE.askew : 0, colour: [C[c[0] * 4]! / 255, C[c[0] * 4 + 1]! / 255, C[c[0] * 4 + 2]! / 255, dirt], glow: S[c[0] * 4 + 2]! / 255 };
    }
    if (seen < 6) { if (!seen) { take(l.from, l.to); hid.faces += (l.to - l.from) / 3; } continue; }
    const some = side.find((q) => q)!, all = side.map((q) => q ?? some), tint = [0, 1, 2].map((a) => Math.max(1e-3, ...all.map((q) => q.colour[a]!))) as [number, number, number], step = (q: number): number => Math.round(q * 2), high = size[1];
    mid.set((l.lo[0] + l.hi[0]) / 2, (l.lo[1] + l.hi[1]) / 2, (l.lo[2] + l.hi[2]) / 2); one.makeScale(...size).setPosition(mid);
    out.push({ key: `${stuff} box ${all.map((q) => (stuff === 'stuff' ? `${q.code}.${step(q.colour[3])}` : Math.round(q.glow * 8))).join(',')} ${all.map((q) => q.colour.slice(0, 3).map((w, a) => step(w / tint[a]!)).join('')).join(',')} ${stuff === 'stuff' ? high < .5 ? 0 : high < 1.5 ? 1 : 2 : ''}`, size, tint, matrix: l.frame.clone().multiply(one),
      shape: () => box(NUMBERS[stuff], (f, at) => { const q = all[f]!; return { colour: [...q.colour.slice(0, 3).map((w, a) => w / tint[a]!), stuff === 'stuff' ? q.colour[3] : q.colour[3]], numbers: stuff === 'stuff' ? [q.code, Math.min(TOP, (.5 - at.y) * high), Math.min(FOOT, (at.y + .5) * high), 0] : [q.glow] }; }), back: backs(l.from, l.to) });
    take(l.from, l.to);
  }
  for (const b of p.bars) {
    y.set(b.b[0] - b.a[0], b.b[1] - b.a[1], b.b[2] - b.a[2]); const long = y.length(), size = [b.r * 2, long, b.r * 2] as const; if (long < .01 || !isSimple(size) || !free(b.from, b.to)) continue;
    const c = load(b.from), stuff = stuffOf(p, c[0]), code = stuff === 'stuff' ? codeOf(p, c, true).code : 0, dirt = S[c[0] * 4 + 1]! / 255, glow = S[c[0] * 4 + 2]! / 255, tint = [0, 1, 2].map((a) => Math.max(1e-3, C[c[0] * 4 + a]! / 255)) as [number, number, number], ends = b.to - b.from > b.sides * 6; if (ends && b.r > .05) continue;
    y.divideScalar(long); x.set(Math.abs(y.y) > .9 ? 1 : 0, Math.abs(y.y) > .9 ? 0 : 1, 0); z.crossVectors(x, y).normalize(); x.crossVectors(y, z);
    one.makeBasis(x.multiplyScalar(size[0]), mid.copy(y).multiplyScalar(long), z.multiplyScalar(size[2])).setPosition((b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2, (b.a[2] + b.b[2]) / 2);
    out.push({ key: `${stuff} bar ${b.sides} ${code} ${Math.round(dirt * 2)} ${stuff === 'glow' ? Math.round(glow * 8) : ''}`, size, tint, matrix: b.frame.clone().multiply(one), shape: () => bar(b.sides, NUMBERS[stuff], [1, 1, 1, dirt], stuff === 'stuff' ? [code, TOP, FOOT, /* (each copy is as thick as its place asks: the shader finds it by itself) */ -1] : [glow]), back: backs(b.from, b.to) }); take(b.from, b.to);
  }
  return out;
}
/** m: how round the triangle in `v` is, by how fast its corners' normals turn. In steps of 2, so that neighbours stay one point; what is wider than 2 m counts as flat. */
function bentBy(n: readonly Vector3[]): number {
  let most = 0; for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) most = Math.max(most, n[a]!.distanceTo(n[b]!) / Math.max(1e-4, v[a]!.distanceTo(v[b]!)));
  return 2 ** Math.max(-8, Math.min(1, Math.round(-Math.log2(Math.max(1e-3, most)))));
}
/** Puts one triangle of the room into the bin its stuff asks for. `turn` moves it (for a thing that is copied), or nothing. */
/** Colours go by the square root in 64 steps: like corners become one point, and the file packs better. */
const step = (v: number): number => (Math.round(Math.sqrt(Math.max(0, v)) * 64) / 64) ** 2;
function put(p: Piece, i0: number, bin: (s: Stuff, round: boolean) => Bin, leaves: LeafPicture, turn: Matrix4 | null, boxes: Boxes): void {
  const g = p.geometry, ix = g.index!.array, P = g.getAttribute('position').array, N = g.getAttribute('normal').array, Nw = g.getAttribute('normal').itemSize, C = g.getAttribute('aTint')?.array, S = g.getAttribute('aSurf')?.array, R = g.getAttribute('aRun')?.array, U = g.getAttribute('uv')?.array, W = stuffOf(p, ix[i0]!) === 'awning' || stuffOf(p, ix[i0]!) === 'leaf' ? g.getAttribute('aWind') : undefined, scale = N instanceof Float32Array ? 1 : 1 / 127;
  const c = [ix[i0]!, ix[i0 + 1]!, ix[i0 + 2]!] as const, stuff = stuffOf(p, c[0]);
  for (let k = 0; k < 3; k++) { v[k]!.set(P[c[k]! * 3]!, P[c[k]! * 3 + 1]!, P[c[k]! * 3 + 2]!); }
  face.crossVectors(e1.subVectors(v[1], v[0]), e2.subVectors(v[2], v[0])).normalize(); if (stuff !== 'cloth' && boxes.covers(v, face)) { hid.faces++; return; } if (turn) for (const q of v) q.applyMatrix4(turn); else for (const q of v) { q.x = Math.max(-EDGE, Math.min(EDGE, q.x)); q.z = Math.max(-EDGE, Math.min(EDGE, q.z)); }
  face.crossVectors(e1.subVectors(v[1], v[0]), e2.subVectors(v[2], v[0])); if (face.lengthSq() < 1e-14) return; face.normalize();
  const n = c.map((i) => { const q = new Vector3(N[i * Nw]! * scale, N[i * Nw + 1]! * scale, N[i * Nw + 2]! * scale); if (turn) q.transformDirection(turn); return q.normalize(); });
  const round = !n.every((q) => q.dot(face) > FLAT), b = bin(stuff, round);
  const told = stuff === 'stuff' ? codeOf(p, c, round) : { code: 0, yaw: 0 }, code = told.code, yaw = round && stuff === 'stuff' ? bentBy(n) : told.yaw;
  for (let k = 0; k < 3; k++) {
    const i = c[k]!, o = b.rows.next(), d = b.rows.data, q = v[k]!, f = round ? n[k]! : face; let r = .5, gr = .5, bl = .5, al = 1;
    if (C) { r = C[i * 4]! / 255; gr = C[i * 4 + 1]! / 255; bl = C[i * 4 + 2]! / 255; al = C[i * 4 + 3]! / 255; }
    if (stuff === 'leaf') { al = al * LEAF.open + (W && W.getZ(i) > .4 ? 1 - LEAF.open : 0); }
    else if (stuff === 'stuff' || stuff === 'glow') al = S ? S[i * 4 + 1]! / 255 : .6;
    d[o] = Math.fround(Math.round(q.x * 2048) / 2048); d[o + 1] = Math.fround(Math.round(q.y * 2048) / 2048); d[o + 2] = Math.fround(Math.round(q.z * 2048) / 2048);
    d[o + 3] = Math.round(f.x * 512) / 512; d[o + 4] = Math.round(f.y * 512) / 512; d[o + 5] = Math.round(f.z * 512) / 512; d[o + 6] = step(r); d[o + 7] = step(gr); d[o + 8] = step(bl); d[o + 9] = al;
    d[o + 10] = d[o + 11] = d[o + 12] = d[o + 13] = 0;
    if (stuff === 'glow') d[o + 10] = S![i * 4 + 2]! / 255;
    if (stuff === 'stuff') { d[o + 10] = code; const upright = Math.abs(face.y) < .5; d[o + 11] = R && upright ? Math.min(TOP, R[i * 2]!) : NaN; d[o + 12] = R && upright ? Math.min(FOOT, R[i * 2 + 1]!) : NaN; d[o + 13] = yaw; }
    // (an awning's canvas: 1, heavy canvas: .5; and which part of the sheet of old cloth it lies on, src/look/green/leaf-material.ts)
    if (!W && stuff === 'awning' && R) { d[o + 10] = Math.round(R[i * 2]! * 64) / 64; d[o + 11] = R[i * 2 + 1]!; } // (the city's own, tools/the-city.ts)
    if (W && stuff === 'awning') { d[o + 10] = W.getZ(i) > .75 ? 1 : 0; d[o + 11] = Math.round(W.getW(i) * 255) / 255; }
    if (PICTURED.has(stuff)) { const s = U instanceof Uint16Array ? 1 / 65535 : 1, w = (b.uv ??= new (b.rows.constructor as any)(2)) as Bin['rows'], j = w.next(); w.data[j] = Math.round(U![i * 2]! * s * 4096) / 4096; w.data[j + 1] = Math.round(U![i * 2 + 1]! * s * 4096) / 4096; }
  }
}
/** A level face takes over how far its edges are from the top and the foot of the upright faces that meet it there, so that a corner of a box is one point. The two kinds of face never read each other's. */
function joinRuns(b: Bin): void {
  const d = b.rows.data, n = b.rows.length, known = new Map<string, number>(), key = (o: number): string => `${d[o]} ${d[o + 1]} ${d[o + 2]} ${d[o + 10]! & 31}`;
  let open = false; for (let o = 0; o < n; o += WIDE) if (Number.isNaN(d[o + 11]!)) open = true; if (!open) return;
  for (let o = 0; o < n; o += WIDE) if (!Number.isNaN(d[o + 11]!)) known.set(key(o), o);
  for (let o = 0; o < n; o += WIDE) if (Number.isNaN(d[o + 11]!)) { const u = known.get(key(o)); d[o + 11] = u === undefined ? TOP : d[u + 11]!; d[o + 12] = u === undefined ? FOOT : d[u + 12]!; if (u !== undefined && Math.abs(d[o + 13]!) < 1e-6 && !(d[u + 10]! & CODE.askew)) d[o + 13] = d[u + 13]!; }
}

/** One thing by itself, a shape for each stuff it is made of. */
export function shapesOf(pieces: readonly Piece[], leaves: LeafPicture): Map<Stuff, BufferGeometry> {
  const bins = new Map<Stuff, Bin>(), inside = new Boxes(), stay = new Matrix4(), out = new Map<Stuff, BufferGeometry>(); for (const p of pieces) for (const l of p.laid) if (!isOpen(l)) inside.framed(l.frame, l.lo, l.hi, l.cut);
  for (const p of pieces) for (let i = 0; i < p.geometry.index!.count; i += 3) put(p, i, (s) => { let b = bins.get(s); if (!b) bins.set(s, (b = new Bin())); return b; }, leaves, stay, inside);
  for (const [stuff, b] of bins) { if (stuff === 'stuff') joinRuns(b); out.set(stuff, simpler(b.geometry(NUMBERS[stuff]), .004)); } return out;
}
/** m: a district is there up to here, and leaves by there: from 138 m on the plain city stands in for it (src/plain.ts, `standIns`). A copy goes by its own place, a block by its middle */
export const LEAVES = { copy: [140, 176], block: [176, 222] } as const;
/** m: what hangs together and is smaller than this throws no shade. 0: all of it does */
const LITTLE: Record<Stuff, number> = { stuff: 2.4, paved: 2.4, glow: 1, goods: 99, cloth: 3, leaf: 99, awning: 0, rock: 0 };
/** What glows is mostly round, a paper lantern or a bulb, and stands before the dark: there one sees corners from far off */
/** triangles: a shape with no more than these stays as it is until it is gone. Each coarser step of it would take two pages of its own on the card, and a page holds 800 of them */
const PLAIN = 60;
/** Every step of a shape takes a page of its own, and a page holds some 800 triangles. So a shape that fits into one keeps its finest step for four times as long, and two steps do for it, unless its copies come to many triangles. */
export const isPlain = (triangles: number, copies: number): boolean => triangles <= PLAIN || triangles <= 800 && triangles * copies <= 10000;
const ROUNDER = { glow: { rounder: 4 } } as { [s in Stuff]?: { rounder: 4 } };
/** Metres by which a shape may be off once it is made of fewer triangles: flat things, and round ones. Cloth that sags needs least. */
const COARSE: Record<Stuff, readonly [number, number]> = { stuff: [.003, .006], paved: [.003, .006], glow: [.006, .009], leaf: [.001, .001], cloth: [.015, .015], awning: [.018, .018], goods: [.012, .012], rock: [.02, .02] };
/** triangles: from here on a block of thin things is cut into eight */
const MUCH = 1500;
/** Puts up what leaves early: its origin is its middle, and `goes` says when, by how far it reaches from there. */
function little(name: string, parts: BufferGeometry[], material: Material, into: Group, goes: (reach: number) => { thin: number; gone: number }, /** it shrinks to its foot, not to its middle */ foot = false): void {
  const g = parts.length > 1 ? mergeGeometries(parts) : parts[0]!, mesh = new Mesh(g, material); g.computeBoundingBox(); const mid = g.boundingBox!.getCenter(new Vector3()), reach = g.boundingBox!.getSize(new Vector3()).length() / 2, { thin, gone } = goes(reach); if (foot) mid.y = g.boundingBox!.min.y;
  g.translate(-mid.x, -mid.y, -mid.z); mesh.name = name; mesh.position.copy(mid); into.add(mesh); far(mesh, 'none', { gone: Math.ceil(gone), thin: Math.floor(Math.min(thin, Math.ceil(gone) * .8)) }); throwsShade(mesh, false); castsShadow(mesh, false);
}
export interface Told { [what: string]: { shapes: number; copies: number; stored: number; placed: number } }
/** All leaves, each as the numbers that the room drew it from, in blocks of `LEAFY` metres that hold no more than `MANY`. */
/** Leaves, and their stems by how many sides they have: each kind in meshes of its own, a cell of the city at a time */
function plants(from: Dressed, into: Group, material: Material, picture: LeafPicture, tell: (what: string, stored: number, copies: number) => void): void {
  type Row = Omit<LeafRow, 'color' | 'fourth'> | Omit<StemRow, 'color' | 'fourth'>; interface One { p: Piece; from: number; to: number; row: Row }
  const cells = new Map<string, { sides: number; list: One[] }>(), shapes = forms(), half = (l: One[], a: 0 | 1 | 2): number => l.map((o) => o.row.at[a]).sort((x, y) => x - y)[l.length >> 1]!;
  const add = (sides: number, o: One): void => { const id = `${sides ? `stems of ${sides}` : 'leaves'} ${o.row.at.map((q, a) => Math.floor((a === 1 ? q - MIDDLE : q) / LEAFY)).join(' ')}`, c = cells.get(id); if (c) c.list.push(o); else cells.set(id, { sides, list: [o] }); };
  for (const p of from.pieces) { for (const l of p.grown ?? []) add(0, { p, from: l.from, to: l.to, row: rowOf(l) }); for (const l of p.stems ?? []) { const row = stemOf(l); if (row) add(l.sides, { p, from: l.from, to: l.to, row }); } }
  const put1 = (name: string, sides: number, list: One[]): void => {
    if (list.length > (sides ? STEMS : MANY)) {
      const wide = [0, 1, 2].map((a) => Math.max(...list.map((o) => o.row.at[a]!)) - Math.min(...list.map((o) => o.row.at[a]!))), a = wide.indexOf(Math.max(...wide)) as 0 | 1 | 2, at = half(list, a), low = list.filter((o) => o.row.at[a] < at), high = list.filter((o) => o.row.at[a] >= at);
      if (low.length && high.length) { put1(`${name}a`, sides, low); put1(`${name}b`, sides, high); return; }
    }
    const bin = new Bin(), rows: (Row & Pick<LeafRow, 'color' | 'fourth'>)[] = []; let uv: [number, number] = [0, 0];
    for (const { p, from: a, to, row } of list) {
      // (one that a box hides all of isn't there)
      const hidden = hid.faces; for (let i = a; i < to; i += 3) put(p, i, () => bin, picture, null, from.boxes); if (hid.faces - hidden === (to - a) / 3) continue;
      const i = p.geometry.index!.array[a]!, C = p.geometry.getAttribute('aTint').array, W = p.geometry.getAttribute('aWind'), U = p.geometry.getAttribute('uv'); uv = [U.getX(i), U.getY(i)];
      rows.push({ ...row, color: [C[i * 4]! / 255, C[i * 4 + 1]! / 255, C[i * 4 + 2]! / 255], fourth: C[i * 4 + 3]! / 255 * LEAF.open + (W.getZ(i) > .4 ? 1 - LEAF.open : 0) });
    }
    if (!rows.length) return;
    // Its origin is a whole metre near its middle: from there it leaves, and its places keep their last bit
    const g = bin.geometry(NUMBERS.leaf); g.computeBoundingBox(); const mid = g.boundingBox!.getCenter(new Vector3()).round(), /* (and a metre, for the middle is rounded) */ reach = g.boundingBox!.getSize(new Vector3()).length() / 2 + 1; g.translate(-mid.x, -mid.y, -mid.z);
    for (const r of rows) r.at = [r.at[0] - mid.x, r.at[1] - mid.y, r.at[2] - mid.z];
    const mesh = new Mesh(sides ? stems(g, { sides: sides as 3 | 4 | 5, uv, rows: rows as StemRow[] }) : foliage(g, { ...shapes, rows: rows as LeafRow[] }), material), { thin, gone } = blockGoes(reach, LEAVES.block); mesh.name = name; mesh.position.copy(mid); into.add(mesh); far(mesh, 'none', { thin, gone }); throwsShade(mesh, false); castsShadow(mesh, false); tell(sides ? 'stems' : 'leaves', g.index!.count / 3, 1);
  };
  for (const [name, { sides, list }] of cells) put1(name, sides, list);
}
/** What one sees from all over the city never leaves: the studio over Goodnight Bridge with its name, the gate houses, the lit door, the wheel, the chimneys, the cabins on their line. The city's boxes in their place are never drawn (the room: src/zone/city/skyline.ts) */
export const ALWAYS = 'skyline';
/** Where a copy may stand by its middle: the original's own lists have nine copies far outside, 200 m into the neighbours' land or 400 m below everything. */
const isInside = (m: Matrix4): boolean => Math.max(Math.abs(m.elements[12]!), Math.abs(m.elements[14]!)) <= 256 && m.elements[13]! >= -252;
/** Everything the districts draw. `stays`: it is there at every distance, and nothing of it is a copy */
export function convert(from: Dressed, into: Group, materials: Record<Stuff, Material> & { bar?: Material }, leaves: LeafPicture, stays = false, wanted = stays ? { least: Infinity, saves: Infinity, copies: Infinity } : { least: 14, saves: 1500, copies: 2 }): Told {
  from = { ...from, pieces: from.pieces.map(cast) };
  const told: Told = {}, tell = (what: string, stored: number, copies: number): void => { const t = (told[what] ??= { shapes: 0, copies: 0, stored: 0, placed: 0 }); t.shapes++; t.copies += copies; t.stored += stored; t.placed += stored * copies; };
  // (leaves and stems go by themselves, as numbers, and none is a copy. What is left of a plant are a few stems of many points)
  const { things, rest } = share(from.pieces.filter((p) => !p.places && !p.grown), wanted), move = new Matrix4(), back = new Matrix4();
  // (what is told once with all its places needs no search)
  for (const p of from.pieces) if (p.places) { const mark = { from: 0, to: p.geometry.index!.count, frame: p.places[0]!, kids: [], key: '', by: 'at' }; things.push({ triangles: mark.to / 3, copies: p.places.map((matrix, i) => ({ of: p, mark, matrix, tint: p.dyes ? [...p.dyes.subarray(i * 3, i * 3 + 3)] as [number, number, number] : [1, 1, 1] })) }); }
  for (const [n, t] of things.flatMap(byTurn).entries()) {
    const lead = t.copies[0]!, p = lead.of as Piece, bins = new Map<Stuff, Bin>(), own = lead.mark.frame.clone().invert(), fit = own.clone().multiply(lead.matrix), inside = new Boxes(), top = [0, 1, 2].map((a) => Math.max(...t.copies.map((c) => c.tint[a]!), 1e-3));
    for (const l of p.laid) if (l.from >= lead.mark.from && l.to <= lead.mark.to && !isOpen(l)) inside.framed(l.frame, l.lo, l.hi, l.cut);
    back.copy(fit).invert(); if (roofed(t)) eastOf(lead, back, EAST);
    for (let i = lead.mark.from; i < lead.mark.to; i += 3) put(p, i, (s) => { let b = bins.get(s); if (!b) bins.set(s, (b = new Bin())); return b; }, leaves, own, inside);
    EAST.set(1, 0, 0);
    for (const [stuff, b] of bins) {
      if (stuff === 'stuff') joinRuns(b);
      for (let o = 6; o < b.rows.length; o += WIDE) for (let a = 0; a < 3; a++) b.rows.data[o + a]! *= top[a]!;
      const g = simpler(b.geometry(NUMBERS[stuff]), stuff === 'stuff' || stuff === 'glow' ? .004 : COARSE[stuff][1]), dye = new Color();
      // Its origin is its own middle, not that of the frame it was drawn in: by the origin a copy leaves, is kept in a trial's quarter, and gets its size
      g.computeBoundingBox(); const middle = g.boundingBox!.getCenter(new Vector3()), shift = new Matrix4().makeTranslation(middle); g.translate(-middle.x, -middle.y, -middle.z);
      const copies = t.copies.filter((c) => isInside(move.multiplyMatrices(c.matrix, back).multiply(shift))); if (!copies.length) continue;
      const mesh = new InstancedMesh(g, materials[stuff], copies.length);
      copies.forEach((c, i) => { mesh.setMatrixAt(i, move.multiplyMatrices(c.matrix, back).multiply(shift)); mesh.setColorAt(i, dye.setRGB(c.tint[0]! / top[0]!, c.tint[1]! / top[1]!, c.tint[2]! / top[2]!)); });
      // How long it is where it stands says how far off it is still worth a copy. What is as large as a room stays for good.
      g.computeBoundingBox(); const size = g.boundingBox!.getSize(new Vector3()), long = Math.max(...copies.map((_, i) => { mesh.getMatrixAt(i, move); const e = move.elements; return Math.max(size.x * Math.hypot(e[0]!, e[1]!, e[2]!), size.y * Math.hypot(e[4]!, e[5]!, e[6]!), size.z * Math.hypot(e[8]!, e[9]!, e[10]!)); }));
      // (and nothing goes while somebody may still stand at it: 30 m past its own reach, as `wshard check` asks)
      const wide = Math.max(...copies.map((_, i) => { mesh.getMatrixAt(i, move); const e = move.elements; return [size.x * Math.hypot(e[0]!, e[1]!, e[2]!), size.y * Math.hypot(e[4]!, e[5]!, e[6]!), size.z * Math.hypot(e[8]!, e[9]!, e[10]!)].sort((a, b) => a - b)[1]!; }));
      const [starts, least] = p.leaves ? [Math.max(NEAR[0], p.leaves[0]), Math.max(NEAR[1], p.leaves[1])] : [LEAVES.copy[0], thinGoes(wide) ?? LEAVES.copy[1]], gone = Math.max(least, Math.ceil(long * .87) + 31), thin = Math.min(starts, Math.floor(gone * .8)); if (long < 20 || p.leaves) far(mesh, 'none', { thin, gone, ...(isPlain(g.index!.count / 3, copies.length) ? { rounder: 4 as const } : ROUNDER[stuff]) }); else far(mesh, 'none', { thin: Math.round(thin + long / 2), gone: Math.round((thin + long / 2) * 1.27) }); if (long < 1.2) { throwsShade(mesh, false); castsShadow(mesh, false); }
      mesh.name = `thing ${n} ${stuff}`; if (!stays) copyStays(mesh); into.add(mesh); tell(`copies of ${stuff}`, g.index!.count / 3, copies.length);
    }
  }
  plants(from, into, materials.leaf, leaves, tell);
  const blocks = new Map<string, { stuff: Stuff; bins: [Bin | null, Bin | null] }>(), /** what of the small goods is too large to go with them, by the block it stands in */ besides = new Map<string, BufferGeometry[]>();
  const small: Simple[] = [], left = new Map<Piece, Uint8Array>();
  for (const p of from.pieces) if (p.grown) { const t = new Uint8Array(p.geometry.index!.count / 3).fill(1); for (const l of p.grown) t.fill(0, l.from / 3, l.to / 3); for (const l of p.stems ?? []) if (stemOf(l)) t.fill(0, l.from / 3, l.to / 3); left.set(p, t); }
  for (const [d, stretches] of rest) { const p = d as Piece, t = new Uint8Array(p.geometry.index!.count / 3); for (const [a, z] of stretches) t.fill(1, a / 3, z / 3); left.set(p, t); if (!stays) for (const q of simples(p, t, from.boxes)) small.push(q); }
  const stood = stand(small, into, (key) => (key.startsWith('glow') ? materials.glow : key.startsWith('stuff bar') ? materials.bar : undefined) ?? materials.stuff, 'small', 60, LEAVES.copy[1], goesInDistrict); told.small = { shapes: stood.kinds, copies: stood.copies, stored: stood.kinds * 12, placed: stood.copies * 12 }; for (const q of stood.rare) q.back?.();
  for (const [p, mine] of left) {
    const ix = p.geometry.index!.array, P = p.geometry.getAttribute('position').array;
    // Paving stands by itself, one shape for each kind of it: a coarser step of a shape may lay one triangle from a slab to the kerb beside it, and between two numbers of `aCode` lie all the other materials.
    const S = p.geometry.getAttribute('aSurf')?.array, C = p.geometry.getAttribute('aTint')?.array, N = p.geometry.getAttribute('normal'), up = N && N.array instanceof Int8Array ? 89 : .7;
    const paved = (i: number): string => { const q = ix[i]!; return !S || !C || !N || !p.name.endsWith(' wet') || N.array[q * N.itemSize + 1]! < up ? '' : `/${S[q * 4]}.${Math.round(C[q * 4 + 3]! / 85)}${p.damp === 2 ? LINED : ''}`; };
    for (let i = 0; i < ix.length; i += 3) {
      if (!mine[i / 3]) continue;
      const j = ix[i]! * 3;
      put(p, i, (stuff, round) => { const wide = stuff === 'leaf' ? LEAFY : BLOCK, id = p.goods && !stays ? `goods of ${stuff}${paved(i)} ${p.district}` : `${stuff}${paved(i)} ${Math.floor(P[j]! / wide)} ${Math.floor((P[j + 1]! - MIDDLE) / wide)} ${Math.floor(P[j + 2]! / wide)}`; let b = blocks.get(id); if (!b) blocks.set(id, (b = { stuff, bins: [null, null] })); return (b.bins[round ? 1 : 0] ??= new Bin()); }, leaves, null, from.boxes);
    }
  }
  // The small goods first: what is as large as furniture among them goes to the block it stands in, as in the room.
  for (const [id, { stuff, bins }] of blocks) {
    if (!id.startsWith('goods of ')) continue; blocks.delete(id); const small: BufferGeometry[] = [];
    bins.forEach((bin, round) => {
      if (!bin) return; if (stuff === 'stuff') joinRuns(bin); const g = simpler(bin.geometry(NUMBERS[stuff], [0, 0, 0]), COARSE[stuff][round]!); if (!g.index!.count) return;
      for (const [k, part] of sorted(g, (p) => (p.long < GOODS.size ? '' : `${stuff} ${Math.floor(p.at[0] / BLOCK)} ${Math.floor((p.at[1] - MIDDLE) / BLOCK)} ${Math.floor(p.at[2] / BLOCK)}`))) {
        if (!k) { small.push(part); tell(`goods of rooms, ${stuff}`, part.index!.count / 3, 1); continue; }
        const l = besides.get(k); if (l) l.push(part); else besides.set(k, [part]); if (!blocks.has(k)) blocks.set(k, { stuff, bins: [null, null] });
      }
    });
    // Each by itself and from its foot, or a whole room would be there at once.
    if (small.length) bunches(small.length > 1 ? mergeGeometries(small) : small[0]!, GOODS.alone, GOODS.with).forEach((g, n) => little(`${id} ${n}`, [g], materials[stuff], into, (r) => ({ thin: GOODS.thin + r, gone: GOODS.gone + r }), true));
  }
  for (const [id, { stuff, bins }] of blocks) {
    const large: BufferGeometry[] = [], small: BufferGeometry[] = []; bins.forEach((bin, round) => {
      if (!bin) return; if (stuff === 'stuff') joinRuns(bin); const g = simpler(bin.geometry(NUMBERS[stuff], [0, 0, 0]), COARSE[stuff][round]!); if (!g.index!.count) return;
      const [rest, little] = LITTLE[stuff] ? bySize(g, LITTLE[stuff]) : [g, null]; if (rest) { large.push(rest); tell(`once ${stuff}${round ? ', round' : ', flat'}`, rest.index!.count / 3, 1); } if (little) { small.push(little); tell(`little ${stuff}`, little.index!.count / 3, 1); }
    });
    for (const g of besides.get(id) ?? []) { const [rest, little] = bySize(g, LITTLE[stuff]); if (rest) large.push(rest); if (little) small.push(little); }
    // What is thin among the little things goes as early as the room lets it go, in blocks half as wide where there is much of it.
    if (stuff === 'stuff' && !stays && small.length) {
      const all = small.length > 1 ? mergeGeometries(small) : small[0]!, by = sorted(all, (p) => NARROW.findIndex((n) => p.wide < n.wide)); small.length = 0;
      for (const [n, g] of by) {
        if (n < 0) { small.push(g); continue; } const half = BLOCK / 2, cells = g.index!.count / 3 < MUCH ? new Map([['', g]]) : sorted(g, (p) => [p.at[0], p.at[1] - MIDDLE, p.at[2]].map((v) => Math.floor(v / half) & 1).join(''));
        for (const [cell, part] of cells) { little(`thin ${n} ${id}${cell && ` ${cell}`}`, [part], materials.stuff, into, goneFor(NARROW[n]!.wide)); tell(`thin, under ${NARROW[n]!.wide} m`, part.index!.count / 3, 1); }
      }
    }
    // What is large in one of the worst bundles stays longer (src/large.ts)
    const stay: BufferGeometry[] = []; let widest = 0;
    if (!stays && LARGE_OF.has(`once ${id}`)) for (const g of large.splice(0)) { const q = largeOf(g, LEAVES.block[1]); if (q.large) stay.push(q.large); if (q.rest) large.push(q.rest); widest = Math.max(widest, q.widest); }
    for (const [name, parts] of [[`once ${id}`, large], [`once large ${id}`, stay], [`little ${id}`, small]] as const) {
      if (!parts.length) continue; const mesh = new Mesh(parts.length > 1 ? mergeGeometries(parts) : parts[0]!, materials[id.includes(LINED) ? 'paved' : stuff]); mesh.name = stays ? `always ${name}` : name; into.add(mesh); if (stuff === 'rock') mesh.geometry = gates(mesh.geometry);
      // (the rock is ground: people stand on it, and it is there at every distance)
      // (its origin is its own middle, set by hand: `stuff` reads the origin, but only for a bar that is a copy, and those lie round theirs)
      if (stuff !== 'rock' && !stays) { const g = mesh.geometry; g.computeBoundingBox(); const mid = g.boundingBox!.getCenter(new Vector3()), reach = g.boundingBox!.getSize(new Vector3()).length() / 2, { thin, gone } = parts === stay ? largeGoes(widest, reach) : blockGoes(reach, LEAVES.block); g.translate(-mid.x, -mid.y, -mid.z); mesh.position.copy(mid); far(mesh, 'none', { thin, gone, ...(small === parts ? ROUNDER[stuff] : {}) }); } if (small === parts) { throwsShade(mesh, false); castsShadow(mesh, false); }
    }
  }
  void m3; return told;
}
