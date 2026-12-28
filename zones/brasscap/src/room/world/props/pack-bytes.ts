// How a pack travels. In memory a corner is 16 bytes and a triangle three 16-bit numbers (make.mjs), and gzip finds
// little to repeat in that. On the wire the same numbers go as steps from the one before, like beside like, which it
// packs far better. Nothing is rounded: `unpack` gives back every byte. Used by the packer, the build's cutter
// (tools/ride-packs.ts) and the loader (packs.ts), so it imports nothing.
//
// The wire: four bytes that say how (MARK, FLAGS, which columns are steps), then the corners of every level asked for,
// 14 bytes each (the two spare ones stay at home), then all their triangle numbers, low bytes before high ones.

/** One level of a piece: where its corners start, how many, where its triangles start, how many numbers. */
export type Run = readonly number[];

const MARK = 0xb5;
/** Whole corners one after another, as in memory; without it, column by column. */
const ROWS = 1;
/** Columns 0..13 of a corner; the first six are x, y, z in 16 bits and are always steps when columns are used. */
const COLS = 14;
const HEAD = 4;

const corners = (runs: readonly Run[]): number => runs.reduce((s, r) => s + r[1]!, 0);
const numbers = (runs: readonly Run[]): number => runs.reduce((s, r) => s + r[3]!, 0);

/** How long a pack is in memory: to the end of its last level, in fours. */
export const packLength = (runs: readonly Run[]): number =>
  runs.reduce((m, [v, n, i, k]) => Math.max(m, v! + n! * 16, i! + k! * 2), 0) + 3 & ~3;

/** Write the levels of `raw` as `how` says: bit 0 whole corners, bits 1 to 8 which of the columns 6..13 are steps. */
function write(raw: Uint8Array, runs: readonly Run[], how: number): Uint8Array {
  const N = corners(runs), K = numbers(runs);
  const out = new Uint8Array(HEAD + N * COLS + K * 2);
  out.set([MARK, how & ROWS, how >> 1, 0]);
  const word = (at: number): number => raw[at]! | (raw[at + 1]! << 8);
  let c = 0, t = 0;
  const tri = HEAD + N * COLS;
  for (const [v, n, i, k] of runs as readonly (readonly [number, number, number, number])[]) {
    for (let e = 0; e < n; e++, c++) {
      const at = v + e * 16;
      if (raw[at + 14] || raw[at + 15]) throw new Error('A corner uses its spare bytes');
      if (how & ROWS) {
        for (let b = 0; b < COLS; b++) out[HEAD + c * COLS + b] = raw[at + b]!;
        continue;
      }
      for (let b = 0; b < 3; b++) {
        const step = word(at + b * 2) - (e ? word(at - 16 + b * 2) : 0);
        out[HEAD + b * N + c] = step;
        out[HEAD + (b + 3) * N + c] = step >> 8;
      }
      for (let b = 6; b < COLS; b++) out[HEAD + b * N + c] = raw[at + b]! - (e && (how >> (b - 5)) & 1 ? raw[at - 16 + b]! : 0);
    }
    for (let e = 0; e < k; e++, t++) {
      const step = word(i + e * 2) - (e ? word(i + e * 2 - 2) : 0);
      out[tri + t] = step;
      out[tri + K + t] = step >> 8;
    }
  }
  return out;
}

/** The levels `runs` of a pack, ready for gzip, written whichever way `weigh` (its size when zipped) likes best. */
export function pack(raw: Uint8Array, runs: readonly Run[], weigh: (b: Uint8Array) => number): Uint8Array {
  // (colour and gloss as steps, the normal and the grain as they are, is best for nearly all; the plants want rows)
  const tries = [0b111100000, 0b111111110, ROWS].map((how) => write(raw, runs, how));
  const size = tries.map(weigh);
  return tries[size.indexOf(Math.min(...size))]!;
}

/** Put levels that came over the wire where they belong in a pack's memory. Throws, with nothing written, when the bytes are not all there. */
export function unpack(wire: Uint8Array, runs: readonly Run[], raw: Uint8Array): void {
  const N = corners(runs), K = numbers(runs);
  if (wire[0] !== MARK || wire.length !== HEAD + N * COLS + K * 2) throw new Error('Short pack');
  if (packLength(runs) > raw.length) throw new Error('Pack too long');
  const rows = wire[1]! & ROWS, steps = wire[2]!;
  const u16 = new Uint16Array(raw.buffer, raw.byteOffset, raw.length >> 1);
  const tri = HEAD + N * COLS;
  let c = 0, t = 0;
  for (const [v, n, i, k] of runs as readonly (readonly [number, number, number, number])[]) {
    if (rows) {
      for (let e = 0, from = HEAD + c * COLS, to = v; e < n; e++, to += 16) for (let b = 0; b < COLS; b++) raw[to + b] = wire[from++]!;
    } else {
      for (let b = 0; b < 3; b++) {
        const lo = HEAD + b * N + c, hi = lo + 3 * N;
        for (let e = 0, sum = 0, to = (v >> 1) + b; e < n; e++, to += 8) u16[to] = sum += wire[lo + e]! | (wire[hi + e]! << 8);
      }
      for (let b = 6; b < COLS; b++) {
        const from = HEAD + b * N + c;
        if ((steps >> (b - 6)) & 1) for (let e = 0, sum = 0, to = v + b; e < n; e++, to += 16) raw[to] = sum += wire[from + e]!;
        else for (let e = 0, to = v + b; e < n; e++, to += 16) raw[to] = wire[from + e]!;
      }
    }
    for (let e = 0, sum = 0, to = i >> 1; e < k; e++) u16[to + e] = sum += wire[tri + t + e]! | (wire[tri + K + t + e]! << 8);
    c += n;
    t += k;
  }
}
