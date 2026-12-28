// The one picture of all bodies here, small. First every picture that is there lies in one large one, at its own size; then only what some triangle
// shows is laid close together. A face keeps most of its dots from brow to chin and from eye to eye, embroidery keeps more than plain cloth.
import type { Pixels } from '@engine2/sdk/life';
import { createHash } from 'node:crypto';
import { pieces, type Part, type Sheet } from './body.ts';
import { repack, type Region } from './repack.ts';

/** One part of one body: its corners, its picture, and for skin its slopes. */
export interface Worn { part: Part; index: Uint32Array; from: Pixels; more?: Pixels }
/** How much of its own size each keeps. `down` is for the slopes of a skin, which keep all of its width. */
export interface Keeps { face: number; head: number; hands: number; mouth: number; /** Narrow bands with a pattern: collars, cuffs, the edge of a cap. */ trim: number; pattern: number; plain: number; hair: number; eye: number; slopes: number }
const TILE = 1024, WIDE = 1024, NARROW = 0.09;
/** Where the face is in every skin: from the left cheek to the right, from the brows to under the mouth; and where the ears and hands begin. */
const FACE = { x0: 0.25, x1: 0.53, y0: 0.1, y1: 0.32 }, HANDS = 0.41;

/** Tiles of the same size beside each other. The same picture is there once. */
class Tiles {
  readonly #all: Pixels[] = []; readonly #names = new Map<string, number>();
  add(p: Pixels): number { const name = createHash('md5').update(p.data).digest('hex'), had = this.#names.get(name); if (had !== undefined) return had; this.#names.set(name, this.#all.length); return this.#all.push(p) - 1; }
  get across(): number { return Math.ceil(Math.sqrt(this.#all.length)); }
  at(i: number): [number, number] { return [i % this.across * TILE, Math.floor(i / this.across) * TILE]; }
  whole(): Pixels {
    const w = this.across * TILE, data = new Uint8Array(w * w * 4); this.#all.forEach((p, i) => { const [X, Y] = this.at(i); for (let y = 0; y < p.height; y++) data.set(p.data.subarray(y * p.width * 4, (y + 1) * p.width * 4), ((Y + y) * w + X) * 4); }); return { data, width: w, height: w };
  }
}

export function onePicture(sheet: Sheet, worn: readonly Worn[], levels: readonly Uint32Array[], keep: Keeps): { picture: Pixels; slopes: number; /** So many rows are taken. */ foot: number; said: string[] } {
  const groups = [worn.filter((w) => w.part === 'skin'), worn.filter((w) => w.part !== 'skin')], skins = new Set(groups[0]!.flatMap((w) => [...w.index])), data = new Uint8Array(WIDE * WIDE * 4), said: string[] = [], uv = Float32Array.from(sheet.uv), of = (v: number): number => sheet.like.get(v) ?? v;
  const run = (list: readonly Worn[], mine: (v: number) => boolean, regionsOf: (w: Worn, X: number, Y: number) => Region[], more: boolean): { colours: Pixels; slopes: Pixels | null; uv: Float32Array; foot: number } => {
    const tiles = new Tiles(), slopes = new Tiles(), at = list.map((w) => { const i = tiles.add(w.from); if (more) slopes.add(w.more!); return i; }), regions: Region[] = [], place = new Map<number, [number, number, Pixels]>();
    list.forEach((w, i) => { const [X, Y] = tiles.at(at[i]!); regions.push(...regionsOf(w, X, Y)); for (const v of w.index) place.set(v, [X, Y, w.from]); });
    const whole = tiles.whole(), put = (): Float32Array => { const out = new Float32Array(sheet.length * 2); for (let v = 0; v < sheet.length; v++) { const p = place.get(of(v)); if (p) { out[v * 2] = (p[0] + uv[v * 2]! * p[2].width) / whole.width; out[v * 2 + 1] = (p[1] + uv[v * 2 + 1]! * p[2].height) / whole.height; } } return out; };
    const mineUv = put(), a = repack(whole, mineUv, (v) => mine(of(v)), levels, regions, WIDE), b = more ? repack(slopes.whole(), put(), (v) => mine(of(v)), levels, regions, WIDE) : null; said.push(a.said);
    return { colours: a.picture, slopes: b?.picture ?? null, uv: mineUv, foot: Number(/down to (\d+)/.exec(a.said)![1]) };
  };
  const all = (x: number): Region['across'] => [[0, x]], stretch = (from: number, to: number): Region['across'] => [[0, keep.head], [from * TILE, keep.face], [to * TILE, keep.head]];
  const skin = run(groups[0]!, (v) => skins.has(v), (w, X, Y) => {
    if (w.from.width !== TILE || w.more!.width !== TILE) throw new Error('a skin of another size');
    return [{ x0: X + 0.9 * TILE, y0: Y, x1: X + TILE, y1: Y + 0.07 * TILE, across: all(keep.mouth), down: all(keep.mouth) }, { x0: X, y0: Y + HANDS * TILE, x1: X + TILE, y1: Y + TILE, across: all(keep.hands), down: all(keep.hands) }, { x0: X, y0: Y, x1: X + TILE, y1: Y + 0.45 * TILE, across: stretch(FACE.x0, FACE.x1), down: stretch(FACE.y0, FACE.y1) }];
  }, true);
  const rest = run(groups[1]!, (v) => !skins.has(v), (w, X, Y) => pieces(sheet, w.index, w.part, w.from).map((p) => {
    const size = w.part === 'cloth' ? !patterned(w.from, p.box) ? keep.plain : Math.min(p.box[2] - p.box[0], p.box[3] - p.box[1]) < NARROW ? keep.trim : keep.pattern : w.part === 'hair' ? keep.hair : keep.eye, own = w.part === 'cloth' ? 512 / w.from.width : 1;
    return { x0: X + p.box[0] * w.from.width - 1, y0: Y + p.box[1] * w.from.height - 1, x1: X + p.box[2] * w.from.width + 1, y1: Y + p.box[3] * w.from.height + 1, across: all(size * own), down: all(size * own) };
  }), false);
  // The colours of the skin, under them its slopes, less high, and then everything else.
  const low = Math.ceil(skin.foot * keep.slopes), top = skin.foot + low; if (top + rest.foot > WIDE) throw new Error(`The picture is too full: ${skin.foot} + ${low} + ${rest.foot} rows`);
  data.set(skin.colours.data.subarray(0, skin.foot * WIDE * 4)); data.set(rest.colours.data.subarray(0, (WIDE - top) * WIDE * 4), top * WIDE * 4);
  for (let y = 0; y < low; y++) for (let x = 0; x < WIDE; x++) for (let k = 0; k < 4; k++) { let sum = 0, n = 0; for (let v = y / keep.slopes; v < (y + 1) / keep.slopes - 1e-6; v = Math.floor(v) + 1) { const share = Math.min(Math.floor(v) + 1, (y + 1) / keep.slopes) - v; sum += skin.slopes!.data[(Math.min(skin.foot - 1, Math.floor(v)) * WIDE + x) * 4 + k]! * share; n += share; } data[((skin.foot + y) * WIDE + x) * 4 + k] = Math.round(sum / n); }
  for (let v = 0; v < sheet.length; v++) { const s = skins.has(of(v)), from = s ? skin.uv : rest.uv; sheet.uv[v * 2] = from[v * 2]!; sheet.uv[v * 2 + 1] = from[v * 2 + 1]! + (s ? 0 : top / WIDE); }
  return { picture: { data, width: WIDE, height: WIDE }, slopes: skin.foot / WIDE, foot: top + rest.foot, said: [...said, `rows: ${skin.foot} of skin, ${low} of its slopes, ${rest.foot} of the rest, ${WIDE - top - rest.foot} free`] };
}
/** Whether a piece of cloth has a pattern: how far its dots are from what lies round them, by the strongest twentieth of them. */
function patterned(p: Pixels, box: readonly [number, number, number, number]): boolean {
  const [x0, y0, x1, y1] = [Math.floor(box[0] * p.width), Math.floor(box[1] * p.height), Math.ceil(box[2] * p.width), Math.ceil(box[3] * p.height)], off: number[] = [], grey = (x: number, y: number): number => { const o = (Math.min(p.height - 1, y) * p.width + Math.min(p.width - 1, x)) * 4; return p.data[o]! * 0.3 + p.data[o + 1]! * 0.59 + p.data[o + 2]! * 0.11; };
  for (let y = y0; y < y1; y += 3) for (let x = x0; x < x1; x += 3) { let sum = 0, n = 0; for (let v = Math.max(y0, y - 8); v <= Math.min(y1 - 1, y + 8); v += 4) for (let u = Math.max(x0, x - 8); u <= Math.min(x1 - 1, x + 8); u += 4) { sum += grey(u, v); n++; } off.push(Math.abs(grey(x, y) - sum / n)); }
  off.sort((a, b) => a - b); return (off[Math.floor(off.length * 0.95)] ?? 0) > 14;
}
/** Hair with its colour also where there is none, so that nothing dark comes into its edges when it is made smaller. */
export function spread(p: Pixels): Pixels {
  const data = new Uint8Array(p.data), { width: w, height: h } = p, done = new Uint8Array(w * h); let edge: number[] = []; for (let i = 0; i < done.length; i++) if (data[i * 4 + 3]! > 60) { done[i] = 1; edge.push(i); }
  while (edge.length) { const next: number[] = []; for (const i of edge) for (const n of [i % w ? i - 1 : -1, i % w < w - 1 ? i + 1 : -1, i - w, i + w]) if (n >= 0 && n < done.length && !done[n]) { done[n] = 1; for (let k = 0; k < 3; k++) data[n * 4 + k] = data[i * 4 + k]!; next.push(n); } edge = next; }
  return { data, width: w, height: h };
}
