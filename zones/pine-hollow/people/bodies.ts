// The room builds its people of numbers: one body, and what they wear, how they are made and their colours by a `Look`. Here
// everybody becomes corners and a row of colours. Whoever has the same trade shares the corners of their clothes, so a
// colour is kept as which of their ten it is and how much of it.
import type { BufferAttribute, BufferGeometry, Matrix4 } from 'three';
import { Color, Vector3 } from 'three';
import type { Corners } from '@engine2/sdk/life';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Room = any;
/** Their colours, in the order of `look.wgsl`. */
export const PALETTE = ['skin', 'hair', 'eyes', 'tunic', 'jerkin', 'trousers', 'boots', 'belt', 'metal', 'cloak'] as const;
/** What a surface is made of (`MAT` in the room's chars/build.ts). */
export const CLOTH = 0, LEATHER = 1, SKIN = 2, METAL = 3, EYE = 4, HAIR = 5, WOOD = 6;
/** A kind: bit 0 = it keeps a place on the face or the cloak, 1 to 3 what it is made of, 4 to 7 which colour and one more, 8 = the cloak. */
export const kindOf = (keeps: boolean, made: number, colour: number, cloak = false): number => +keeps | made << 1 | colour << 4 | +cloak << 8;
/** Units of a place on the face for each metre. Whatever isn't on it lies a metre under it. */
export const FACE = 7;
/** A colour is up to twice as bright as the one in the row. */
export const BRIGHT = 2;
/** A colour's three numbers as light. */
export const light = (hex: number): [number, number, number] => new Color(hex).toArray() as [number, number, number];
const kept = (v: number): number => Math.max(0, Math.min(1, v)) ** (1 / 2.2);

export interface Corner { at: ArrayLike<number>; out: ArrayLike<number>; uv: readonly [number, number]; bones: readonly number[]; weights: readonly number[]; colour: readonly [number, number, number, number]; kind: number }
/** All corners of all bodies. Those of one trade that are the same are one. */
export class Sheet {
  readonly #n = { position: [] as number[], normal: [] as number[], uv: [] as number[], bones: [] as number[], weights: [] as number[], colour: [] as number[], stuff: [] as number[], kind: [] as number[] }; readonly #known = new Map<string, number>();
  /** `trade`: who may share it. */
  add(trade: string, c: Corner): number {
    const key = `${trade}:${[...Array.from(c.at, (v) => Math.round(v * 2e4)), ...Array.from(c.out, (v) => Math.round(v * 200)), ...c.uv.map((v) => Math.round(v * 4096)), ...c.bones, ...c.weights.map((v) => Math.round(v * 255)), ...c.colour.map((v) => Math.round(v * 255)), c.kind].join()}`;
    let k = this.#known.get(key); if (k !== undefined) return k;
    const n = this.#n; for (let i = 0; i < 3; i++) { n.position.push(c.at[i]!); n.normal.push(c.out[i]!); n.stuff.push(0); }
    for (let i = 0; i < 4; i++) { n.bones.push(c.bones[i] ?? 0); n.weights.push(c.weights[i] ?? 0); n.colour.push(c.colour[i]!); }
    n.uv.push(...c.uv); k = n.kind.push(c.kind) - 1; this.#known.set(key, k); return k;
  }
  get length(): number { return this.#n.kind.length; }
  done(): Corners { const n = this.#n, f = (a: number[]): Float32Array => Float32Array.from(a); return { position: f(n.position), normal: f(n.normal), uv: f(n.uv), bones: Uint8Array.from(n.bones), weights: f(n.weights), colour: f(n.colour), stuff: f(n.stuff), kind: Uint16Array.from(n.kind) }; }
}

/** Which bone of ours each bone of the room's is, and how a corner stands on it that was on one we don't have. */
export interface Folded { to: readonly number[]; by: readonly (Matrix4 | undefined)[] }
export interface Stats { corners: number; mixed: number; off: number }

/** Which colour of the row each corner has, and how much of it; 0 where it is a mixture and keeps its own. */
function painted(room: Room, look: any, detail: number): { real: Float32Array; which: Uint8Array; much: Float32Array } {
  const build = (l: any): Float32Array => room.buildPerson(l, detail).mesh.geometry.getAttribute('color').array, dark = Object.fromEntries(PALETTE.map((p) => [p, 0]));
  const real = build(look), none = build({ ...look, ...dark }), n = real.length / 3, which = new Uint8Array(n), much = new Float32Array(n), mixed = new Uint8Array(n);
  PALETTE.forEach((p, k) => {
    const one = build({ ...look, ...dark, [p]: 0xffffff });
    for (let v = 0; v < n; v++) { const f = [0, 1, 2].map((i) => one[v * 3 + i]! - none[v * 3 + i]!), most = Math.max(...f); if (most < 1e-4) continue; if (which[v] || most - Math.min(...f) > most * 0.01) mixed[v] = 1; which[v] = k + 1; }
  });
  // Hair is lighter and darker by a chance that hangs on its colour, so how much of a colour there is comes from the real one.
  const rows = PALETTE.map((p) => light(look[p])), top = rows.map((r) => r.indexOf(Math.max(...r)));
  for (let v = 0; v < n; v++) { const k = which[v]! - 1; if (k >= 0) { much[v] = real[v * 3 + top[k]!]! / Math.max(1e-6, rows[k]![top[k]!]!); if (rows[k]!.some((c, i) => Math.abs(kept(c * much[v]!) - kept(real[v * 3 + i]!)) > 0.008)) mixed[v] = 1; } }
  for (let v = 0; v < n; v++) if (mixed[v] || much[v]! > BRIGHT || none[v * 3]! + none[v * 3 + 1]! + none[v * 3 + 2]! > 1e-3) which[v] = 0;
  return { real, which, much };
}

/** Adds what a body or its gear is made of, and gives its triangles. */
export function dressed(room: Room, sheet: Sheet, trade: string, look: any, detail: number, folded: Folded, worn: readonly BufferGeometry[] = [], stats?: Stats): Uint32Array {
  const body = room.buildPerson(look, detail), p = painted(room, look, detail), out: number[] = [];
  for (const g of [body.mesh.geometry as BufferGeometry, ...worn]) {
    const own = g !== body.mesh.geometry, get = (n: string): BufferAttribute => g.getAttribute(n) as BufferAttribute, [P, N, C, A, M, J, W] = ['position', 'normal', 'color', 'aMat', 'aMsk', 'skinIndex', 'skinWeight'].map(get) as BufferAttribute[];
    const at: Vector3[] = [], up: Vector3[] = [], bones: number[][] = [], weights: number[][] = [], a = new Vector3(), b = new Vector3();
    for (let v = 0; v < P!.count; v++) {
      const q = new Vector3(), n = new Vector3(), sum = new Map<number, number>(), all = [0, 1, 2, 3].map((k) => [J!.getComponent(v, k), W!.getComponent(v, k)] as const).filter(([, w]) => w > 0);
      for (const [j, w] of all) { const by = folded.by[j]; a.fromBufferAttribute(P!, v); b.fromBufferAttribute(N!, v); if (by) { a.applyMatrix4(by); b.transformDirection(by); } q.addScaledVector(a, w); n.addScaledVector(b, w); sum.set(folded.to[j]!, (sum.get(folded.to[j]!) ?? 0) + w); }
      at.push(q); up.push(n.normalize()); bones.push([...sum.keys()]); weights.push([...sum.values()]);
    }
    const list = g.index!.array; if (stats) stats.corners += P!.count;
    for (let t = 0; t < list.length; t += 3) {
      const [i, j, k] = [list[t]!, list[t + 1]!, list[t + 2]!], tri = [i, j, k], mats = tri.map((v) => Math.round(A!.getX(v))), made = mats[1] === mats[2] ? mats[1]! : mats[0]!;
      const same = !own && p.which[i] === p.which[j] && p.which[j] === p.which[k] ? p.which[i]! : 0; if (!same && !own && stats) stats.mixed++;
      const keeps = made === EYE || (made === HAIR && tri.some((v) => M!.getZ(v) > 0.005)) || (made === SKIN && tri.some((v) => M!.getW(v) > -0.5));
      for (const v of tri) {
        const c = [C!.getX(v), C!.getY(v), C!.getZ(v)], much = kept(p.much[v]! / BRIGHT), rgb = same ? [much, much, much] : c.map(kept);
        if (same && stats) { const row = light(look[PALETTE[same - 1]!]); stats.off = Math.max(stats.off, ...c.map((x, m) => Math.abs(kept(x) - kept(row[m]! * p.much[v]!)))); }
        out.push(sheet.add(trade, { at: at[v]!.toArray(), out: up[v]!.toArray(), uv: keeps ? [Math.max(-1, Math.min(1, M!.getZ(v))) * FACE, Math.max(-1, Math.min(1, M!.getW(v))) * FACE] : [0, 0], bones: bones[v]!, weights: weights[v]!, colour: [rgb[0]!, rgb[1]!, rgb[2]!, M!.getX(v)], kind: kindOf(keeps, made, same) }));
      }
    }
  }
  return Uint32Array.from(out);
}
