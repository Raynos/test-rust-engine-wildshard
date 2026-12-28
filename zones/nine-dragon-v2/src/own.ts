// What the room's districts make by hand and what moves there, standing as the room has it when somebody comes: a train at its platform, wheels, a ladle, bells, doors, cranes (tools/pack-own.ts brings it, assets/own.br).
// Handed on as pieces like the districts' other shapes, so convert.ts makes copies of what comes again and joins the rest.
import { existsSync, readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';
import type { Piece } from './dressed.ts';
import type { Mark } from './repeats.ts';

interface Item { district: string; name: string; moves?: true; /** m from the eye: it thins out and is gone */ leaves?: [number, number]; skin?: 'cloth' | 'awning'; city?: true; corners: number; triangles: number; copies: number; pos: Part; nrm: Part; index: Part; tint: Part; surf: Part; uv?: Part; uvs?: string; run?: Part; runs?: string; at: Part; dyes?: Part }
type Part = [at: number, bytes: number];
/** an empty list of the kind that the room had */
const KINDS = { Float32Array, Uint16Array, Int16Array, Uint8Array, Float16Array } as unknown as Record<string, Uint16ArrayConstructor>;
const FILE = new URL('../assets/own.br', import.meta.url);

export function own(wanted: (district: string) => boolean): Piece[] {
  if (!existsSync(FILE)) throw new Error('assets/own.br is missing: run tools/import-things.ts and tools/pack-own.ts');
  const all = brotliDecompressSync(readFileSync(FILE)), n = all.readUInt32LE(0), items = JSON.parse(all.subarray(8, 8 + n).toString()) as Item[], from = 8 + n + (-n & 7), out: Piece[] = [];
  const of = ([at, long]: Part): ArrayBuffer => new Uint8Array(all.subarray(from + at, from + at + long)).buffer as ArrayBuffer;
  for (const o of items) {
    if (!wanted(o.district)) continue; const places = new Float32Array(of(o.at)), pos = new Float32Array(of(o.pos)), nrm = new Float32Array(of(o.nrm)), ix = new Uint32Array(of(o.index)), tint = new Uint8Array(of(o.tint)), surf = new Uint8Array(of(o.surf)), dyes = o.dyes && new Float32Array(of(o.dyes)), c = o.corners, /* (what leaves near by comes in thousands: it is told once, with its places) */ many = o.leaves && o.copies > 1 ? 1 : o.copies, kind = (k: string | undefined): Uint16ArrayConstructor => { const K = KINDS[k!]; if (!K) throw new Error(`own.br: numbers of kind ${k}`); return K; }, uv = o.uv && new (kind(o.uvs))(of(o.uv)), run = o.run && new (kind(o.runs))(of(o.run));
    const P = new Float32Array(c * 3 * many), N = new Float32Array(c * 3 * many), I = new Uint32Array(ix.length * many), C = new Uint8Array(c * 4 * many), S = new Uint8Array(c * 4 * many), U = uv && new (kind(o.uvs))(c * 2 * many), R = run && new (kind(o.runs))(c * 2 * many), marks: Mark[] = [], v = new Vector3();
    for (let k = 0; k < many; k++) {
      const m = new Matrix4().fromArray(places, k * 16), turned = m.determinant() < 0; marks.push({ from: k * ix.length, to: (k + 1) * ix.length, frame: m.clone(), kids: [], key: '', by: 'at' }); S.set(surf, k * c * 4); C.set(tint, k * c * 4); U?.set(uv!, k * c * 2); R?.set(run!, k * c * 2);
      if (dyes && many === o.copies) for (let i = 0; i < c; i++) for (let e = 0; e < 3; e++) { const at = (k * c + i) * 4 + e; C[at] = Math.min(255, Math.round(C[at]! * dyes[k * 3 + e]!)); }
      for (let i = 0; i < c; i++) { v.fromArray(pos, i * 3).applyMatrix4(m).toArray(P, (k * c + i) * 3); v.fromArray(nrm, i * 3).transformDirection(m).toArray(N, (k * c + i) * 3); }
      for (let i = 0; i < ix.length; i += 3) { const a = k * ix.length + i; I[a] = ix[i]! + k * c; I[a + 1] = ix[i + (turned ? 2 : 1)]! + k * c; I[a + 2] = ix[i + (turned ? 1 : 2)]! + k * c; }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('normal', new BufferAttribute(N, 3)); g.setAttribute('aTint', new BufferAttribute(C, 4)); g.setAttribute('aSurf', new BufferAttribute(S, 4)); if (U) g.setAttribute('uv', new BufferAttribute(U, 2)); if (R) g.setAttribute('aRun', new BufferAttribute(R, 2)); g.setIndex(new BufferAttribute(I, 1));
    out.push({ name: `${o.district} own ${o.name}`, district: o.district, leaves: o.leaves, city: o.city, dyes: many < o.copies ? dyes : undefined, places: many < o.copies ? Array.from({ length: o.copies }, (_, k) => new Matrix4().fromArray(places, k * 16)) : undefined, skin: o.skin ?? 'scan', sheet: !!o.skin, geometry: g, marks, laid: [], bars: [], look: (i) => S[i * 4]! * 4 + (S[i * 4 + 2]! > 2 ? 1 : 0) + (S[i * 4 + 3]! > 127 ? 2 : 0), dye: (i) => [C[i * 4]! / 255, C[i * 4 + 1]! / 255, C[i * 4 + 2]! / 255] });
  }
  return out;
}
