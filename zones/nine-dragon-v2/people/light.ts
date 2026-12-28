// The light at a place in a district, for whoever stands there and never leaves it: the same sums that the city's own surfaces do for every dot
// (`near` and `lit` in shaders/common.ts), out of the same baked pictures (src/air.ts). A file of people can't ask those pictures, so it gets the result.
// Left out are the lamps' own shine, and that far from the eye the cells stand in for the lamps.
import type { Texture } from 'three';
import { BRICK, DISTRICT, LAMPS, MIDDLE, OWN, SHEET } from '../shaders/common.ts';
import { districts } from '../src/air.ts';

export type V3 = readonly [number, number, number];
type Image = { data: Uint8Array; width: number; height: number };
const LOW: V3 = [BRICK.low[0], BRICK.low[1] - MIDDLE, BRICK.low[2]], clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v)), dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** where number k stands in rows of so many */
const inRows = (k: number, wide: number): [number, number] => { const row = Math.floor((k + 0.5) / wide); return [k - row * wide, row]; };
/** between the texels of a picture, each from 0 to 1: `at` counts them, and .5 is the middle of the first */
const between = ({ data, width, height }: Image, x: number, y: number, c: number): number => {
  const X = Math.floor(x - 0.5), Y = Math.floor(y - 0.5), u = x - 0.5 - X, v = y - 0.5 - Y, at = (i: number, j: number): number => data[(clamp(j, 0, height - 1) * width + clamp(i, 0, width - 1)) * 4 + c]! / 255;
  return (at(X, Y) * (1 - u) + at(X + 1, Y) * u) * (1 - v) + (at(X, Y + 1) * (1 - u) + at(X + 1, Y + 1) * u) * v;
};

export interface Lit { /** what a white, matt face there would send to the eye */ light: [number, number, number]; /** how many lamps shine on it, and how much of it is theirs */ lamps: number; share: number; /** how strongly lamps shine at the place at all, from whichever side */ near: number }
/** Reads the light once; then ask as often as you like. `p`: metres of the zone, `n`: which way the face looks */
export function lightOf(): (p: V3, n: V3) => Lit {
  const own = districts(), image = (t: unknown): Image => (t as Texture).image as unknown as Image, ours = image(own.ours), back = image(own.back), far = image(own.far), way = image(own.way), sheet = image(own.lamps), S = BRICK.side - 1, wide = SHEET.wide;
  // (four bytes of the sheet are one texel on the card)
  const whole = (x: number, y: number, c: number): number => sheet.data[(y * wide * 4 + x * 4 + c) * 4]! / 255;
  const wholeBetween = (x: number, y: number, c: number): number => { const X = Math.floor(x - 0.5), Y = Math.floor(y - 0.5), u = x - 0.5 - X, v = y - 0.5 - Y; return (whole(X, Y, c) * (1 - u) + whole(X + 1, Y, c) * u) * (1 - v) + (whole(X, Y + 1, c) * (1 - u) + whole(X + 1, Y + 1, c) * u) * v; };
  /** a cell's place in the pictures of light, and the one over it */
  const spot = (p: V3): { lo: [number, number]; hi: [number, number]; t: number } => {
    const g = p.map((v, a) => clamp((v - LOW[a]!) * 0.5 - 0.5, 0, 254.99)), place = g.map((v) => Math.floor(v / S)), [i, j] = inRows(place[1]!, BRICK.across), x = (i * BRICK.n + place[0]!) * 2, y = j * BRICK.n + place[2]!, o = (y * ours.width + x) * 4, no = ours.data[o]! + ours.data[o + 4]! * 256;
    const r = g.map((v, a) => v - place[a]! * S), [bx, by] = inRows(no, BRICK.wide), start = [bx * 32 + 0.5 + r[0]!, by * 16 + 0.5 + r[2]!] as const, k = Math.min(Math.floor(r[1]!), 6), cell = (k: number): [number, number] => { const s = k >= 4 ? 1 : 0; return [start[0] + (k - 4 * s) * 8, start[1] + s * 8]; };
    return { lo: cell(k), hi: cell(k + 1), t: r[1]! - k };
  };
  const two = (t: Image, q: ReturnType<typeof spot>, c: number, down = 0): number => between(t, q.lo[0], q.lo[1] + down, c) * (1 - q.t) + between(t, q.hi[0], q.hi[1] + down, c) * q.t;
  /** how much of lamp q gets to a point v from it, d away */
  const sees = (q: number, v: V3, d: number, reach: number): number => {
    const l = Math.abs(v[0]) + Math.abs(v[1]) + Math.abs(v[2]) + 1e-5, s = v.map((k) => k / l) as [number, number, number], sign = (k: number): number => (k >= 0 ? 1 : -1), at = s[2] < 0 ? [(1 - Math.abs(s[1])) * sign(s[0]), (1 - Math.abs(s[0])) * sign(s[1])] : [s[0], s[1]];
    const four = Math.floor(q / 4), [x, y] = inRows(four, SHEET.maps.across), seen = wholeBetween(x * 24 + at[0]! * 11.5 + 12, y * 24 + at[1]! * 11.5 + 12 + SHEET.maps.y, q - four * 4) * reach, slack = d * 0.07 + 0.12; return clamp(1 - (d - seen - slack) / (slack + 0.1), 0, 1);
  };
  return (p, n) => {
    const sum: [number, number, number] = [0, 0, 0]; let lamps = 0, around = 0;
    const place = p.map((v, a) => Math.floor(clamp(v + n[a]! * 0.5 - LOW[a]!, 0, 511.9) / LAMPS.side)) as [number, number, number], [i, j] = inRows(place[1], SHEET.lists.across), x = i * SHEET.lists.wide + Math.floor(place[0] / 2), y = j * LAMPS.places + place[2], c = place[0] % 2 ? 2 : 0, first = Math.round(whole(x, y, c) * 255 + whole(x, y, c + 1) * 65280);
    if (first > 0) {
      const [sx, sy] = inRows((first - 1) * 4, SHEET.names), X = sx, Y = sy * 2 + own.rows, corner = place.map((v) => Math.floor((v * LAMPS.side - LAMPS.before) / LAMPS.cell) - 1);
      for (let k = 0; k < LAMPS.most; k++) {
        if (whole(X + k, Y, 0) < 0.008) break;
        const cell = [0, 1, 2].map((a) => (corner[a]! + Math.round(whole(X + k, Y, a) * LAMPS.steps)) * LAMPS.cell + LOW[a]!), q = Math.round(whole(X + k, Y + 1, 0) * 255 + whole(X + k, Y + 1, 1) * 65280), [lx, ly] = inRows(q, SHEET.lamps.wide), ax = lx + SHEET.lamps.x, ay = ly * 2 + SHEET.lamps.y;
        const to = [0, 1, 2].map((a) => cell[a]! + whole(ax, ay, a) * LAMPS.cell - p[a]!) as [number, number, number], dd = dot(to, to), reach = whole(ax, ay, 3) * LAMPS.reach, on = dot(to, n), w = dd / (reach * reach); if (w >= 1) continue;
        const d = Math.max(Math.sqrt(dd), 0.01), all = (1 - w * w) ** 2 / Math.max(dd, 1.3) * LAMPS.bright * sees(q, [-to[0], -to[1], -to[2]], d, reach); if (all <= 0) continue; around += all * (whole(ax, ay + 1, 0) ** 2 * 0.3 + whole(ax, ay + 1, 1) ** 2 * 0.55 + whole(ax, ay + 1, 2) ** 2 * 0.15); if (on <= 0) continue; const much = all * on / d; lamps++;
        for (let a = 0; a < 3; a++) sum[a]! += whole(ax, ay + 1, a) ** 2 * much;
      }
    }
    const theirs = sum[0] + sum[1] + sum[2], q = spot([p[0] + n[0] * 1.2, p[1] + n[1] * 1.2, p[2] + n[2] * 1.2]), from = [0, 1, 2].map((k) => two(way, q, 0, k * own.high) * 2 - 1) as [number, number, number], long = clamp(Math.hypot(...from), 0.001, 1), up = n[1] * 0.5 + 0.5, sky = two(back, q, 3) + DISTRICT.least;
    const shape = 0.55 * (1 - long) + (Math.max(dot(n, from) / long * 0.75 + 0.25, 0) * 1.3 + 0.06) * long, sun = two(far, spot([p[0] + n[0] * 0.3, p[1] + n[1] * 0.3, p[2] + n[2] * 0.3]), 3), low = Math.max(dot(n, DISTRICT.towards), 0) * clamp((sun - 0.03) / 0.22, 0, 1);
    const light = sum.map((v, a) => (v + (DISTRICT.ground[a]! * (1 - up) + DISTRICT.sky[a]! * up) * sky + two(back, q, a) ** 2 * ((1 * 0.3 + shape * 0.7) * DISTRICT.thrown * OWN.back + DISTRICT.round[a]! * OWN.back * Math.max(dot(n, from) * 2 + 1, 0)) + DISTRICT.sun[a]! * low) / Math.PI) as [number, number, number];
    return { light, lamps, share: theirs / Math.PI / (light[0] + light[1] + light[2]), near: around };
  };
}
