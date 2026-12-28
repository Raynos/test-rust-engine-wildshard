// What a body of this zone's people is written with: its corners, and places and turns as three rows of four.
import type { Corners } from '@engine2/sdk/life';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Room = any;

// ---- bodies

/** What each corner is made of (the game's src/hero/geo.ts, MAT), and how its number stands in `kind` (look.wgsl) */
export const CLOTH = 1, HAIR = 7, PAINTED = 10, LOCK = 32, HELD = 64, /** its colour isn't one: how much it takes of the dyes for the coat, the trim and the legs of whoever wears it */ DYED = 128, /** times 1, 2 or 3: a triangle where what is dyed for the coat, the trim or the legs goes over into something that isn't */ OVER = 256, SCALE = 1.5, UNTIL = [5, 12, 28] as const, AFAR = 700;
export class Sheet {
  position: number[] = []; normal: number[] = []; uv: number[] = []; bones: number[] = []; weights: number[] = []; colour: number[] = []; stuff: number[] = []; kind: number[] = [];
  add(p: ArrayLike<number>, n: ArrayLike<number>, uv: readonly number[], bones: ArrayLike<number>, weights: ArrayLike<number>, colour: readonly number[], stuff: readonly number[], kind: number): number { this.position.push(p[0]!, p[1]!, p[2]!); this.normal.push(n[0]!, n[1]!, n[2]!); this.uv.push(uv[0]!, uv[1]!); for (let k = 0; k < 4; k++) { this.bones.push(bones[k]!); this.weights.push(weights[k]!); } this.colour.push(...colour); this.stuff.push(...stuff); this.kind.push(kind); return this.kind.length - 1; }
  done(): Corners { return { position: Float32Array.from(this.position), normal: Float32Array.from(this.normal), uv: Float32Array.from(this.uv), bones: Uint8Array.from(this.bones), weights: Float32Array.from(this.weights), colour: Float32Array.from(this.colour), stuff: Float32Array.from(this.stuff), kind: Uint16Array.from(this.kind) }; }
}
export const clamp = (v: number): number => Math.min(1, Math.max(0, v)), root = (v: number): number => Math.sqrt(clamp(v / SCALE));
/** Three rows of four, of a place and a turn */
export type Rows = Float32Array;
export const times = (a: Rows, b: Rows): Rows => { const o = new Float32Array(12); for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[r * 4 + c] = a[r * 4]! * b[c]! + a[r * 4 + 1]! * b[4 + c]! + a[r * 4 + 2]! * b[8 + c]! + (c === 3 ? a[r * 4 + 3]! : 0); return o; };
export const undone = (a: Rows): Rows => { const o = new Float32Array(12); for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) o[r * 4 + c] = a[c * 4 + r]!; o[r * 4 + 3] = -(a[r]! * a[3]! + a[4 + r]! * a[7]! + a[8 + r]! * a[11]!); } return o; };
export const put = (m: Rows, p: readonly number[], w: number): number[] => [0, 1, 2].map((r) => m[r * 4]! * p[0]! + m[r * 4 + 1]! * p[1]! + m[r * 4 + 2]! * p[2]! + m[r * 4 + 3]! * w);

/** which of the game's things that is: each has a mesh of its own name */
export const thing = (all: Room, name: string): number => { const n = (all.meshes as { name: string }[]).findIndex((m) => m.name === name); if (n < 0) throw new Error(`The game has no ${name}`); return n; };
