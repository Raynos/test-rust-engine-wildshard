// Finds pieces that float: small dark islands in front of the sky that touch nothing, and stay. A twig that is
// drawn before its branch hangs in the air like that. The finder of pops can't see them: they come in slowly.
//
// "Dark" is against what lies around: the picture with everything dark and small filled in (a closing). From each
// dark spot we then walk over all pixels as dark as it. If that leads far, the spot is the tip of something larger.
// If not, and there is only sky round it, it is an island.
import type { Picture } from "./picture.ts";
import type { Pose } from "./scenario.ts";

/** Half the width, in pixels of the searched picture, of the largest thing that gets filled in. */
const REACH = 10;
/** So much darker than the sky round it, of 255, must a spot be; and so much must every pixel of it be. */
const DARK = 24, EDGE = 12;
/** Smaller than this is noise, larger isn't a twig: pixels of the searched picture. */
const LEAST = 4, MOST = 220;
/** Its darkest pixel is at most this share of the sky round it. */
const DEEP = 0.72;
/** Pixels round it that must be sky, the first of which don't count, and how many of them. */
const GAP = 2, CLEAR = 0.95;
/** Pictures in a row that it must be seen in: longer than a tenth of a second at 30 a second. */
export const LASTS = 0.1;

export interface Island { x: number; y: number; area: number; box: [number, number, number, number] }

/** The greatest (or least) value within REACH to either side, along lines of `n` that lie `step` apart. */
function slide(from: Uint8Array, lines: number, n: number, next: number, step: number, most: boolean): Uint8Array {
  const out = new Uint8Array(from.length), size = 2 * REACH + 1, left = new Uint8Array(n + 2 * size), right = new Uint8Array(n + 2 * size), better = most ? Math.max : Math.min;
  for (let l = 0; l < lines; l++) {
    const at = (i: number) => from[l * next + Math.min(n - 1, Math.max(0, i - REACH)) * step], all = n + 2 * REACH;
    for (let i = 0; i < all; i++) left[i] = i % size ? better(left[i - 1], at(i)) : at(i);
    for (let i = all - 1; i >= 0; i--) right[i] = i === all - 1 || i % size === size - 1 ? at(i) : better(right[i + 1], at(i));
    for (let i = 0; i < n; i++) out[l * next + i * step] = better(right[i], left[i + size - 1]);
  }
  return out;
}

const bright = (r: number, g: number, b: number) => r * 77 + g * 150 + b * 29 >= 100 * 256 && b >= g - 6 && b >= r - 10;
/** The share of the picture above the row `floor` that counts as sky. Without any, no island can be found. */
export function skyShare({ width: W, height: H, rgba }: Picture, floor = H): number {
  const n = W * Math.min(H, Math.ceil(floor));
  let sky = 0;
  for (let i = 0; i < n; i++) if (bright(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2])) sky++;
  return n ? sky / n : 0;
}

/** Islands in front of a bright sky, above the row `floor`. A sky darker than 100 of 255, or not bluish or white, isn't searched. */
export function islands({ width: W, height: H, rgba }: Picture, floor = H): Island[] {
  // What lies below the horizon has no sky behind it.
  H = Math.min(H, Math.ceil(floor));
  if (H < 2 * REACH) return [];
  const lum = new Uint8Array(W * H);
  for (let i = 0; i < lum.length; i++) lum[i] = (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8;
  const across = (p: Uint8Array, most: boolean) => slide(p, H, W, W, 1, most), down = (p: Uint8Array, most: boolean) => slide(p, W, H, 1, W, most);
  const filled = down(across(down(across(lum, true), true), false), false);
  const sky = (i: number) => bright(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
  const LARGE = 1, SMALL = 2, state = new Uint8Array(W * H), pieces: { piece: number[]; dark: number; box: [number, number, number, number] }[] = [];
  for (let first = 0; first < W * H; first++) {
    if (state[first] || filled[first] - lum[first] < DARK) continue;
    const dark = filled[first] - EDGE, piece = [first];
    let large = false, least = 255, [x0, x1, y0, y1] = [W, 0, H, 0];
    state[first] = SMALL;
    for (let n = 0; n < piece.length && !large; n++) {
      const x = piece[n] % W, y = (piece[n] - x) / W;
      least = Math.min(least, lum[piece[n]]);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      if (piece.length > MOST || x === 0 || y === 0 || x === W - 1 || y === H - 1) { large = true; break; }
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
        const i = piece[n] + v * W + u;
        if (state[i] === LARGE) large = true;
        else if (!state[i] && lum[i] < dark) { state[i] = SMALL; piece.push(i); }
      }
    }
    // Sky between clouds, or a fold in a far mountain, is darker than what lies round it, but not by much.
    if (large) for (const i of piece) state[i] = LARGE;
    else if (piece.length >= LEAST && least <= DEEP * filled[first]) pieces.push({ piece, dark, box: [x0, y0, x1 + 1, y1 + 1] });
  }
  const found: Island[] = [];
  for (const { piece, dark, box: [x0, y0, x1, y1] } of pieces) {
    let all = 0, clear = 0;
    const mine = new Set(piece), beside = (i: number, by: number) => { for (let v = -by; v <= by; v++) for (let u = -by; u <= by; u++) if (mine.has(i + v * W + u)) return true; return false; };
    for (let y = Math.max(0, y0 - GAP); y < Math.min(H, y1 + GAP); y++) for (let x = Math.max(0, x0 - GAP); x < Math.min(W, x1 + GAP); x++) {
      const i = y * W + x;
      // The pixels right beside it are half its own colour. Another small piece beside it holds nothing either.
      if (mine.has(i) || state[i] === SMALL || beside(i, 1) || !beside(i, GAP)) continue;
      all++;
      if (lum[i] >= dark - EDGE && sky(i)) clear++;
    }
    if (all && clear >= all * CLEAR) found.push({ x: piece.reduce((n, i) => n + i % W, 0) / piece.length, y: piece.reduce((n, i) => n + Math.floor(i / W), 0) / piece.length, area: piece.length, box: [x0, y0, x1, y1] });
  }
  return found;
}

/** The row of the horizon in a picture that high: the lowest that it reaches from side to side, as nobody rolls. */
export const floorOf = (pose: Pose, height: number) => Math.min(height, Math.max(0, height / 2 * (1 + Math.tan(pose[7]) / Math.tan(Math.PI / 6))));

export interface Floating { from: number; to: number; /** Pictures in which it was seen. */ pictures: number; /** Its largest area, in pixels of the searched picture. */ area: number; /** Where it was when it was largest. */ box: Island["box"]; at: number; /** Its middle in every picture that shows it: time, x, y. */ path: [number, number, number][] }

interface Followed extends Floating { x: number; y: number; dx: number; dy: number; missed: number }

/** Follows islands from picture to picture. Give it every picture, in order. */
export class Floats {
  #open: Followed[] = [];
  #done: Floating[] = [];
  /** The most at once in one picture, of those that stay or not. */
  most = 0;
  /** `reach`: how far one may move between two pictures beyond what it did before, in pixels. */
  add(t: number, now: Island[], reach = 6) {
    this.most = Math.max(this.most, now.length);
    const free = new Set(now), next: Followed[] = [];
    for (const o of this.#open.sort((a, b) => b.pictures - a.pictures)) {
      let best: Island | null = null, near = reach;
      for (const i of free) {
        const d = Math.hypot(i.x - o.x - o.dx, i.y - o.y - o.dy);
        if (d < near && i.area < 3 * o.area + 6 && o.area < 3 * i.area + 6) { near = d; best = i; }
      }
      if (!best) { if (o.missed++ < 1) { o.x += o.dx; o.y += o.dy; next.push(o); } else this.#close(o); continue; }
      free.delete(best);
      Object.assign(o, { dx: (best.x - o.x + o.dx) / 2, dy: (best.y - o.y + o.dy) / 2, x: best.x, y: best.y, to: t, missed: 0, pictures: o.pictures + 1 });
      o.path.push([t, Math.round(best.x), Math.round(best.y)]);
      if (best.area > o.area) Object.assign(o, { area: best.area, box: best.box, at: t });
      next.push(o);
    }
    for (const i of free) next.push({ from: t, to: t, at: t, pictures: 1, area: i.area, box: i.box, path: [[t, Math.round(i.x), Math.round(i.y)]], x: i.x, y: i.y, dx: 0, dy: 0, missed: 0 });
    this.#open = next;
  }
  #close({ from, to, at, pictures, area, box, path }: Floating) { this.#done.push({ from, to, at, pictures, area, box, path }); }
  /** Those that stayed longer than LASTS seconds, the longest first. */
  end(): Floating[] {
    for (const o of this.#open) this.#close(o);
    this.#open = [];
    return this.#done.filter((o) => o.to - o.from > LASTS + 1e-6).sort((a, b) => b.to - b.from - (a.to - a.from));
  }
}

/** The pieces that an older film of the same flight doesn't show at the same place at the same time. */
export function fresh(now: Floating[], before: Floating[]): Floating[] {
  const NEAR = 12, key = (t: number) => Math.round(t * 1000), old = new Map<number, [number, number][]>();
  for (const f of before) for (const [t, x, y] of f.path) old.set(key(t), [...(old.get(key(t)) ?? []), [x, y]]);
  // One moment isn't enough: two pieces may pass each other.
  return now.filter((f) => f.path.filter(([t, x, y]) => old.get(key(t))?.some(([u, v]) => Math.hypot(u - x, v - y) <= NEAR)).length * 4 < f.path.length);
}
