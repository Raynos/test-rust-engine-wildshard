// Adds up, for each surface of each zone, how far its own look is from the painted one.
import { readFileSync } from "node:fs";
import type { Picture } from "../flight/src/picture.ts";

export interface World { half: number; shards: string[]; cells: { shard: number }[] }
export interface Place { name: string; cell: [number, number]; x: number; y: number; z: number; turn: number; tilt: number }
/** Sums over the pixels of one surface. */
interface Sum { n: number; own: number[]; painted: number[]; worst: number; where: string }

const PITCH = 562.5;

/** Where the game goes over from a zone's own look to the painted one, in metres, for a picture of so many rows: `live_until`
 * in crates/stream/src/shaders.rs, and `blend` in crates/client/src/draw.rs. The same for every model. More detail than
 * 0.7 takes it no further out. */
export function change_over(rows: number, detail: number): [number, number] {
  const reach = rows / (2 * Math.tan(Math.PI / 6)) / 1.7;
  const until = Math.min(240, Math.max(40, 0.24 * reach * Math.min(detail, 0.7)));
  return [until * 2 / 3, until];
}
/** What `ws_surface_name` in crates/gpu/src/wgsl/entry.wgsl writes: a material's number counted from the sky's, and what has none. */
export const SKY = 2048, NO_SURFACE = 65533;
/** Further from the sky's than this is no number, but light that something added on top. */
const MOST = 1024;
/** Fewer pixels than this say nothing: in one picture, and in all. */
const FEW = 400, ENOUGH = 1500;
/** Both looks show the same thing where they are as far off, in metres. */
const SAME = 3;

/** The direction in which each pixel looks, as the engine has it: 60 degrees from top to bottom. */
export function ray(p: Place, u: number, v: number, aspect: number): [number, number, number] {
  const t = Math.tan(Math.PI / 6), x = u * t * aspect, y = v * t, long = Math.hypot(x, y, 1);
  const [ct, st, cy, sy] = [Math.cos(p.tilt), Math.sin(p.tilt), Math.cos(p.turn), Math.sin(p.turn)];
  const up = y * ct + st, back = y * st - ct;
  return [(x * cy + back * sy) / long, up / long, (-x * sy + back * cy) / long];
}

export class Sums {
  readonly all = new Map<string, Map<number, Sum>>();
  /** Of each zone, pixels in which the painted look stands `from` to `to` metres off, and those in which it covers something further off. */
  readonly slabs = new Map<string, { n: number; covers: number; most: number; where: string }>();
  readonly world: World | null;
  readonly alone: string | null;
  readonly from: number;
  readonly to: number;
  constructor(world: World | null, alone: string | null, from: number, to: number) {
    this.world = world; this.alone = alone; this.from = from; this.to = to;
  }

  #zone(x: number, z: number): string | null {
    if (!this.world) return x === 0 && z === 0 ? this.alone : null;
    const { half, cells, shards } = this.world, wide = half * 2 + 1;
    if (Math.max(Math.abs(x), Math.abs(z)) > half) return null;
    return shards[cells[(z + half) * wide + x + half].shard].replace(".wshard", "");
  }

  /** `names` and `behind` tell the surface and distance of each pixel of `own` and `painted`. */
  add(p: Place, own: Picture, painted: Picture, names: Picture, behind: Picture, detail: number) {
    const { width, height } = own;
    if ([painted, names, behind].some((q) => q.width !== width || q.height !== height)) throw new Error("the pictures differ in size");
    // The own look is whole up to two thirds of its reach, and that goes with detail.
    const to = Math.min(this.to, 160 * detail), here = new Map<string, Map<number, Sum>>(), slabs = new Map<string, { n: number; covers: number }>();
    const read = (q: Picture, i: number) => ({ name: q.rgba[i] + q.rgba[i + 1] * 256, dist: q.rgba[i + 2] });
    for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) {
      const { name, dist } = read(names, i), there = read(behind, i), known = Math.abs(name - SKY) < MOST;
      const within = (d: number) => d >= this.from && d < to;
      const paint = there.name >= NO_SURFACE && within(there.dist);
      if (!paint && !(known && within(dist))) continue;
      const d = ray(p, (x + 0.5) / width * 2 - 1, 1 - (y + 0.5) / height * 2, width / height);
      const at = (dist: number) => this.#zone(p.cell[0] + Math.floor((p.x + d[0] * dist) / PITCH + 0.5), p.cell[1] + Math.floor((p.z + d[2] * dist) / PITCH + 0.5));
      // A painted bough has no holes, so it may cover what stands behind it, also the sky.
      const covered = paint ? at(there.dist) : null;
      if (covered) {
        let s = slabs.get(covered);
        if (!s) slabs.set(covered, s = { n: 0, covers: 0 });
        s.n++;
        if (!known && name < NO_SURFACE || dist > there.dist + SAME) s.covers++;
      }
      if (!known || !within(dist) || there.name < NO_SURFACE || Math.abs(there.dist - dist) > SAME) continue;
      const zone = at(dist);
      if (!zone) continue;
      let of = here.get(zone);
      if (!of) here.set(zone, of = new Map());
      let s = of.get(name);
      if (!s) of.set(name, s = { n: 0, own: [0, 0, 0], painted: [0, 0, 0], worst: 0, where: "" });
      s.n++;
      for (let k = 0; k < 3; k++) { s.own[k] += own.rgba[i + k]; s.painted[k] += painted.rgba[i + k]; }
    }
    for (const [zone, s] of slabs) {
      let all = this.slabs.get(zone);
      if (!all) this.slabs.set(zone, all = { n: 0, covers: 0, most: 0, where: "" });
      all.n += s.n; all.covers += s.covers;
      if (s.covers > all.most) { all.most = s.covers; all.where = p.name; }
    }
    for (const [zone, of] of here) for (const [name, s] of of) {
      if (s.n < FEW) continue;
      let all = this.all.get(zone);
      if (!all) this.all.set(zone, all = new Map());
      let sum = all.get(name);
      if (!sum) all.set(name, sum = { n: 0, own: [0, 0, 0], painted: [0, 0, 0], worst: 0, where: "" });
      sum.n += s.n;
      for (let k = 0; k < 3; k++) { sum.own[k] += s.own[k]; sum.painted[k] += s.painted[k]; }
      const off = apart(s);
      if (off > sum.worst) { sum.worst = off; sum.where = p.name; }
    }
  }
}

/** Own less painted, on the mean of the pixels, in 255ths. */
export const change = (s: { n: number; own: number[]; painted: number[] }) => s.own.map((c, k) => (c - s.painted[k]) / s.n);
export const apart = (s: { n: number; own: number[]; painted: number[] }) => Math.max(...change(s).map(Math.abs));

/** The names of a pack's materials, and which of them is the sky's. */
function materials(pack: string): { names: string[]; sky: number } {
  const file = readFileSync(pack), json = JSON.parse(file.subarray(16, 16 + file.readUInt32LE(8)).toString());
  return { names: json.materials.map((m: any) => m.name), sky: json.spaces[0]?.sky?.material ?? 0 };
}

/** `bands`: the same pictures, summed over the distances where pictures of different sizes change over. Each surface counts where it is worst. */
export function report(bands: { title: string; sums: Sums }[], most: number, packOf: (zone: string) => string | null): { text: string; over: number } {
  const lines = [`own look less painted, in red, green and blue of 255; more than ${most} is too much. Where the game changes over:`,
    ...bands.map(({ title, sums }) => `  ${title}: ${sums.from.toFixed(0)} to ${sums.to.toFixed(0)} m`)];
  let over = 0;
  for (const zone of [...new Set(bands.flatMap(({ sums }) => [...sums.all.keys()]))].sort()) {
    const worst = new Map<number, Sum & { title: string }>();
    for (const { title, sums } of bands) for (const [name, s] of sums.all.get(zone) ?? []) {
      const known = worst.get(name);
      if (s.n >= ENOUGH && (!known || apart(s) > apart(known))) worst.set(name, { ...s, title });
    }
    const rows = [...worst].sort(([, a], [, b]) => apart(b) - apart(a));
    const pixels = rows.reduce((n, [, s]) => n + s.n, 0), bad = rows.filter(([, s]) => apart(s) > most);
    const file = packOf(zone), known = file ? materials(file) : null;
    over += bad.length;
    const share = pixels ? Math.round(100 * bad.reduce((n, [, s]) => n + s.n, 0) / pixels) : 0;
    lines.push("", `${zone}: ${bad.length} of ${rows.length} surfaces over ${most}, on ${share}% of the pixels`);
    const share_of = (s?: { n: number; covers: number }) => s && s.covers >= FEW ? s.covers / s.n : 0;
    const slab = bands.map(({ sums }) => sums.slabs.get(zone)).sort((a, b) => share_of(b) - share_of(a))[0];
    if (slab && slab.covers >= FEW) lines.push(`       painted, ${(100 * slab.covers / slab.n).toFixed(1)}% of it covers what one sees past its own look; most in ${slab.where}`);
    for (const [name, s] of rows) {
      const number = known ? name - SKY + known.sky : name, title = known?.names[number] ?? `number ${number}`;
      const part = `${Math.max(1, Math.round(100 * s.n / pixels))}%`.padStart(4), c = change(s).map((d) => `${d < 0 ? "-" : "+"}${Math.abs(d).toFixed(0)}`.padStart(4)).join(" ");
      lines.push(`  ${apart(s) > most ? "over" : "  ok"} ${title.slice(0, 36).padEnd(36)} ${part} ${c}   at ${s.title}, most ${s.worst.toFixed(0)} in ${s.where}`);
    }
  }
  return { text: lines.join("\n"), over };
}
