// Where a zone's own bridge hangs out of its gate, the road's bank opens round it: a cutting between two low walls, and under
// the road a passage that the bridge runs into. All of it lies on the zone's own half of the road, and the road stays as it is.
import { PITCH, SIDE } from '../../../zones/roads/bend.ts';

/** Metres. `half`: from the bridge's middle to a wall. `mouth`: from the zone's middle to where the passage goes under the road; `end`: to its dark end. */
export const UNDER = { half: 3.1, mouth: 272.6, end: PITCH / 2 - 0.12, roof: -0.7, floor: -5.9, wall: 0.45, over: 0.4 } as const;
type Three = readonly [number, number, number];
export interface Sheet { pos: number[]; uv: number[]; tris: number[]; nrm: number[] }
export interface Under { stone: Sheet; floor: Sheet; dark: Sheet }
const empty = (): Sheet => ({ pos: [], uv: [], tris: [], nrm: [] });

/** Cuts the opening out of a verge and returns what stands in it. `at`: from metres out, metres along and height to the zone's metres. */
export function underpass(g: { points: number[]; uvs: number[]; tris: number[] }, out: (x: number, z: number) => number, along: (x: number, z: number) => number, at: (u: number, s: number, y: number) => Three): Under {
  type P = [x: number, y: number, z: number, u: number, v: number];
  const U = (p: P): number => out(p[0], p[2]), S = (p: P): number => along(p[0], p[2]), W = UNDER.half;
  const side = (poly: P[], over: (p: P) => number): P[] => poly.flatMap((a, i) => { const b = poly[(i + 1) % poly.length], da = over(a), db = over(b), t = da / (da - db); return [...(da >= 0 ? [a] : []), ...(da * db < 0 ? [a.map((v, k) => v + (b[k] - v) * t) as P] : [])]; });
  const points: number[] = [], uvs: number[] = [], tris: number[] = [], known = new Map<string, number>(), brim = new Map<number, number>();
  const number = (p: P): number => { const key = p.map((v) => Math.round(v * 4096)).join(); let i = known.get(key); if (i === undefined) { i = points.push(p[0], p[1], p[2]) / 3 - 1; uvs.push(p[3], p[4]); known.set(key, i); } return i; };
  for (let t = 0; t < g.tris.length; t += 3) {
    const tri = g.tris.slice(t, t + 3).map((i): P => [g.points[i * 3], g.points[i * 3 + 1], g.points[i * 3 + 2], g.uvs[i * 2], g.uvs[i * 2 + 1]]);
    const middle = side(side(tri, (p) => W - S(p)), (p) => W + S(p));
    for (const part of [side(tri, (p) => S(p) - W), side(tri, (p) => -W - S(p)), side(middle, (p) => U(p) - UNDER.mouth)]) for (let k = 2; k < part.length; k++) { const three = [number(part[0]), number(part[k - 1]), number(part[k])]; if (new Set(three).size === 3) tris.push(...three); }
    for (const p of side(middle, (p) => UNDER.mouth - U(p))) { const u = Math.round(U(p) * 1000) / 1000; brim.set(u, Math.max(brim.get(u) ?? -Infinity, p[1])); }
  }
  Object.assign(g, { points, uvs, tris });

  // How high the bank stands beside the cutting, and how the cutting's floor falls: from the land's edge, and never over the bank.
  const line = [...brim].sort((a, b) => a[0] - b[0]);
  const bank = (u: number): number => { const k = line.findIndex((l) => l[0] >= u), i = Math.max(1, k < 0 ? line.length - 1 : k), [a, b] = [line[i - 1], line[i]]; return a[0] === b[0] ? a[1] : a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0]))); };
  const first = bank(SIDE), floor = (u: number): number => Math.min(bank(u), first + (UNDER.floor - first) * Math.min(1, (u - SIDE) / (UNDER.mouth - SIDE)));
  const stone = empty(), ground = empty(), dark = empty();
  /** A flat piece whose face looks to `to`: four corners round it, in metres out, along and up. */
  const face = (sheet: Sheet, q: readonly [Three, Three, Three, Three], to: Three): void => {
    const c = q.map(([u, s, y]) => at(u, s, y)), a = [0, 1, 2].map((k) => c[1][k] - c[0][k]), b = [0, 1, 2].map((k) => c[2][k] - c[0][k]), o = at(0, 0, 0), t = at(...to).map((v, k) => v - o[k]), n0 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], flip = n0[0] * t[0] + n0[1] * t[1] + n0[2] * t[2] < 0, l = (Math.hypot(...n0) || 1) * (flip ? -1 : 1), base = sheet.pos.length / 3;
    c.forEach((p, i) => { const [u, s, y] = q[i]; sheet.pos.push(...p); sheet.nrm.push(n0[0] / l, n0[1] / l, n0[2] / l); sheet.uv.push(...(Math.abs(to[2]) > .5 ? [u, s] : Math.abs(to[0]) > .5 ? [s, y] : [u, y])); });
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) sheet.tris.push(base + i, base + (flip ? k : j), base + (flip ? j : k));
  };
  const M = UNDER.mouth, E = UNDER.end, T = UNDER.wall, stops = Array.from({ length: Math.ceil(M - SIDE) }, (_, i) => Math.min(M, SIDE + .6 + i)).concat(M).filter((u, i, all) => i === 0 || u - all[i - 1] > .05);
  for (let i = 1; i < stops.length; i++) {
    const [a, b] = [stops[i - 1], stops[i]], top = (u: number): number => bank(u) + UNDER.over;
    for (const w of [-1, 1]) {
      const inner = w * W, outer = w * (W + T);
      face(stone, [[a, inner, floor(a) - .1], [b, inner, floor(b) - .1], [b, inner, top(b)], [a, inner, top(a)]], [0, -w, 0]);
      face(stone, [[a, inner, top(a)], [b, inner, top(b)], [b, outer, top(b)], [a, outer, top(a)]], [0, 0, 1]);
      face(stone, [[a, outer, bank(a) - .5], [b, outer, bank(b) - .5], [b, outer, top(b)], [a, outer, top(a)]], [0, w, 0]);
    }
  }
  const s0 = stops[0], floors = [SIDE, ...stops];
  for (const w of [-1, 1]) face(stone, [[s0, w * W, bank(s0) - .5], [s0, w * (W + T), bank(s0) - .5], [s0, w * (W + T), bank(s0) + UNDER.over], [s0, w * W, bank(s0) + UNDER.over]], [-1, 0, 0]);
  for (let i = 1; i < floors.length; i++) face(ground, [[floors[i - 1], -W, floor(floors[i - 1])], [floors[i], -W, floor(floors[i])], [floors[i], W, floor(floors[i])], [floors[i - 1], W, floor(floors[i - 1])]], [0, 0, 1]);
  // The wall over the passage, up to a parapet beside the road, and the passage itself.
  const top = bank(M) + UNDER.over;
  face(stone, [[M, -W, UNDER.roof], [M, W, UNDER.roof], [M, W, top], [M, -W, top]], [-1, 0, 0]);
  face(stone, [[M, -W - T, top], [M, W + T, top], [M + T, W + T, top], [M + T, -W - T, top]], [0, 0, 1]);
  face(stone, [[M + T, -W - T, -.5], [M + T, W + T, -.5], [M + T, W + T, top], [M + T, -W - T, top]], [1, 0, 0]);
  for (const w of [-1, 1]) { face(stone, [[M, w * (W + T), -.5], [M + T, w * (W + T), -.5], [M + T, w * (W + T), top], [M, w * (W + T), top]], [0, w, 0]); face(stone, [[M, w * W, floor(M) - .1], [E, w * W, floor(M) - .1], [E, w * W, UNDER.roof], [M, w * W, UNDER.roof]], [0, -w, 0]); }
  face(stone, [[M, -W, UNDER.roof], [E, -W, UNDER.roof], [E, W, UNDER.roof], [M, W, UNDER.roof]], [0, 0, -1]);
  face(stone, [[M, -W, floor(M)], [E, -W, floor(M)], [E, W, floor(M)], [M, W, floor(M)]], [0, 0, 1]);
  face(dark, [[E, -W, floor(M) - .1], [E, W, floor(M) - .1], [E, W, UNDER.roof], [E, -W, UNDER.roof]], [-1, 0, 0]);
  return { stone, floor: ground, dark };
}
