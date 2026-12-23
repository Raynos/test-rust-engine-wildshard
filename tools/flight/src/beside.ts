// Two films of one flight, held side by side, every picture: places where one shows other colours than the other.
// The search for jumps can't see those: a look that comes on slowly has no step, nor has one that is always wrong.
// Release 32's cliff was 35 of 255 too dark, but the turn swept past it in 5 pictures. So two in a row are enough.
import { openSync, readSync, closeSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Filmed } from "./filmed.ts";

/** Pixels of the half picture along a tile's side. Over so many, most edges and finer shapes cancel out and colour stays. */
export const TILE = 32;
/** A tile is off from so much of 255 on, in red, green or blue, once it is in so many pictures one after another. */
export const OFF = { colour: 8, pictures: 2 };

export type Tiles = { nx: number; ny: number; mean: Float32Array };
/** The mean colour of each tile. What is left over at the right and below goes to the last ones. */
export function tilesOf(rgb: Uint8Array, width: number, height: number): Tiles {
  const nx = Math.max(1, Math.floor(width / TILE)), ny = Math.max(1, Math.floor(height / TILE)), mean = new Float32Array(nx * ny * 3), n = new Uint32Array(nx * ny);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const t = Math.min(ny - 1, Math.floor(y / TILE)) * nx + Math.min(nx - 1, Math.floor(x / TILE)), i = (y * width + x) * 3;
    n[t]!++; for (let c = 0; c < 3; c++) mean[t * 3 + c]! += rgb[i + c]!;
  }
  for (let t = 0; t < n.length; t++) for (let c = 0; c < 3; c++) mean[t * 3 + c]! /= n[t]!;
  return { nx, ny, mean };
}
/** By how much each tile differs, in the colour that differs most. */
export function apart(a: Tiles, b: Tiles): Float32Array {
  return Float32Array.from({ length: a.nx * a.ny }, (_, t) => Math.max(...[0, 1, 2].map((c) => Math.abs(a.mean[t * 3 + c]! - b.mean[t * 3 + c]!))));
}

export interface Off { from: number; to: number; /** The most that a tile of it is off, of 255, and when. */ most: number; at: number; /** Its worst tile. */ worst: number; tiles: number; pictures: number; box: [number, number, number, number]; /** The colour of that tile then, in this film and in the older one. */ is?: number[]; was?: number[] }
/** Tiles that stay off, those that touch in one. `times` are the moments of `rows`, one after another. */
export function offs(rows: Float32Array[], times: number[], nx: number, marks = OFF): Off[] {
  const runs: { t: number; from: number; to: number; most: number; at: number }[] = [], tiles = rows[0]?.length ?? 0;
  for (let t = 0; t < tiles; t++) for (let k = 0; k < rows.length; k++) {
    if (rows[k]![t]! < marks.colour) continue;
    const from = k; let at = k;
    while (k + 1 < rows.length && rows[k + 1]![t]! >= marks.colour) { k++; if (rows[k]![t]! > rows[at]![t]!) at = k; }
    if (k - from + 1 >= marks.pictures) runs.push({ t, from, to: k, most: rows[at]![t]!, at });
  }
  const found: Off[] = [], left = new Set(runs);
  for (const first of runs) {
    if (!left.delete(first)) continue;
    const one = [first];
    for (const r of one) for (const q of left) if (Math.abs((r.t % nx) - (q.t % nx)) <= 1 && Math.abs(Math.floor(r.t / nx) - Math.floor(q.t / nx)) <= 1 && r.from <= q.to && q.from <= r.to) { left.delete(q); one.push(q); }
    const xs = one.map((r) => r.t % nx), ys = one.map((r) => Math.floor(r.t / nx)), worst = one.reduce((a, b) => (b.most > a.most ? b : a));
    const from = Math.min(...one.map((r) => r.from)), to = Math.max(...one.map((r) => r.to));
    found.push({ from: times[from]!, to: times[to]!, most: worst.most, at: times[worst.at]!, worst: worst.t, tiles: new Set(one.map((r) => r.t)).size, pictures: to - from + 1,
      box: [Math.min(...xs) * TILE, Math.min(...ys) * TILE, (Math.max(...xs) + 1) * TILE, (Math.max(...ys) + 1) * TILE] });
  }
  return found.sort((a, b) => b.most * b.tiles - a.most * a.tiles);
}

export interface Beside { now: string; before: string; parts: { name: string; compared: number; offs: Off[] }[]; /** Parts that only one film has. */ alone: string[] }
/** Every picture of each part that both films have. Throws when they aren't the same flight. */
export function beside(now: string, before: string): Beside {
  const read = (f: string) => JSON.parse(readFileSync(join(f, "film.json"), "utf8")) as Filmed, a = read(now), b = read(before);
  for (const k of ["scenario", "size", "perSecond"] as const) if (a[k] !== b[k]) throw new Error(`the films differ in ${k}: ${a[k]} and ${b[k]}`);
  const parts: Beside["parts"] = [];
  for (const p of a.parts) {
    const q = b.parts.find((o) => o.name === p.name); if (!q) continue;
    const bytes = p.width * p.height * 3, files = [openSync(join(now, p.file), "r"), openSync(join(before, q.file), "r")], rows: Float32Array[] = [], times: number[] = [], means: [Tiles, Tiles][] = []; let nx = 1;
    try {
      const picture = (file: number, k: number) => { const rgb = new Uint8Array(bytes); if (readSync(file, rgb, 0, bytes, k * bytes) !== bytes) throw new Error(`the film of "${p.name}" ends too early`); return tilesOf(rgb, p.width, p.height); };
      for (let k = 0; k < Math.min(p.pictures, q.pictures); k++) {
        const [m, o] = [a.shots[p.first + k]!, b.shots[q.first + k]!];
        if (m.pose.some((v, i) => Math.abs(v - o.pose[i]!) > 0.01)) throw new Error(`the camera isn't in the same place in "${p.name}" at ${m.t.toFixed(2)} s`);
        const [x, y] = [picture(files[0]!, k), picture(files[1]!, k)]; nx = x.nx; rows.push(apart(x, y)); times.push(m.t); means.push([x, y]);
      }
    } finally { files.forEach(closeSync); }
    const found = offs(rows, times, nx);
    for (const o of found) [o.is, o.was] = means[times.indexOf(o.at)]!.map((m) => [0, 1, 2].map((c) => Math.round(m.mean[o.worst * 3 + c]!)));
    parts.push({ name: p.name, compared: rows.length, offs: found });
  }
  const names = (f: Filmed, other: Filmed) => f.parts.map((p) => p.name).filter((n) => !other.parts.some((o) => o.name === n));
  if (!parts.length) throw new Error("the films have no part in common");
  return { now: a.build, before: b.build, parts, alone: [...names(a, b), ...names(b, a)] };
}

export function toldBeside(b: Beside): string {
  return [`# Colours of ${b.now} beside ${b.before}`, "", `Places of at least ${TILE} pixels of the half picture whose mean colour is ${OFF.colour} of 255 or more off in at least ${OFF.pictures} pictures one after another.`, "",
    ...b.parts.flatMap((p) => [`- ${p.offs.length ? "OFF" : "same"}, ${p.name}: ${p.offs.length} places, ${p.compared} pictures compared`,
      ...p.offs.map((o) => `  - ${o.from.toFixed(2)} to ${o.to.toFixed(2)} s, ${o.pictures} pictures, most ${o.most.toFixed(0)} at ${o.at.toFixed(2)} s (${o.is?.join(",")} instead of ${o.was?.join(",")}), ${o.tiles} tiles, at ${o.box.join(",")}`)]),
    ...(b.alone.length ? ["", `NOT COMPARED, only one film has them: ${b.alone.join("; ")}.`] : [])].join("\n") + "\n";
}
