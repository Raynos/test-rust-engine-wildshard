// The way in on foot, where a zone's own bridge hangs out of its gate and is barred: a tongue of the gate's own land that lies beside the bridge, from
// the road's bank to the border and not a step further. Behind the land's edge the zone stays as it is. Where that edge comes out over the border, the
// tongue ends in it; where it doesn't, the tongue ends at the border, a little higher than the edge, and a running jump leads over.
//
// It wears what the gate's land wears: the same material, and at each point what the land has at a point that looks the same way.
import type { OpenPack } from '../../../packages/sdk/src/read.ts';
import { PITCH, SIDE } from '../../../zones/roads/bend.ts';
import { UNDER } from './underpass.ts';

/** Metres. `s`: its middle beside the bridge's; `half`: half its width; `road`: where it leaves the road's level ground. `over`: how much higher than the
 * land's edge it ends where one has to jump. `fall`: the steepest that it dips on its way; */
export const TONGUE = { s: -5, half: 1.3, road: PITCH / 2 - 9.4, over: .15, fall: .37, thin: .9 } as const;
/** The stairs' foot and head, in metres out, and between which places along they stand. */
export const STAIRS = { from: 253.8, to: 258, along: [1.75, UNDER.half] } as const;
type Three = [number, number, number];
/** Where the land at a gate ends beside the bridge, in metres out, its height there, and whether one has to jump to it. */
export interface Rim { u: number; y: number; jump: boolean }
export interface Attribute { name: string; size: number; data: number[] }
export interface Tongue { pos: number[]; /** What one walks on, and the rock below its brink: they share no points, so the brink stays sharp. */ top: number[]; under: number[]; uv: number[]; col: number[]; extra: Attribute[]; rim: Rim; height: (u: number) => number }

const dice = (a: number, b: number): number => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 - .5; };

/** The furthest place out where somebody can stand on the land, all over the tongue's width. */
export function rimOf(ground: (u: number, s: number) => number | null): Rim {
  const stands = (u: number, s: number): number | null => { const y = ground(u, s), b = ground(u - .25, s); return y !== null && b !== null && y > -2 && Math.abs(b - y) < .28 ? y : null; };
  for (let u = TONGUE.road - 6; u > SIDE - 6; u -= .05) { const ys = [-.7, 0, .7].map((k) => stands(u, TONGUE.s + k)); if (ys.every((y) => y !== null)) return { u, y: ys[1]!, jump: u < SIDE + .3 }; }
  throw new Error(`The land at a gate with a hanging bridge ends more than 6 m before the border`);
}

/** What the land wears round a gate, by which way it looks: up, to a side, down. */
export function wearOf(open: OpenPack, instance: number, out: (x: number, z: number) => number, along: (x: number, z: number) => number): (u: number, s: number, y: number, way: 0 | 1 | 2) => { uv: number[]; col: number[]; extra: number[][] } {
  const g = open.pack.instances[instance]!, m = open.pack.meshes[g.mesh]!, p = open.f32(m.pos, 3), n = open.f32(m.nrm!, 3), uv = open.f32(m.uv!, 2), col = m.col ? open.f32(m.col, 4) : null, extra = (m.extra ?? []).map((e) => ({ size: e.size, data: open.f32(e.data, e.size) })), xf = open.f32(g.xf, 12);
  const lists: number[][] = [[], [], []], at: Three[] = [];
  for (let i = 0; i < p.length; i += 3) {
    const w = [0, 1, 2].map((r) => xf[r * 4]! * p[i]! + xf[r * 4 + 1]! * p[i + 1]! + xf[r * 4 + 2]! * p[i + 2]! + xf[r * 4 + 3]!), u = out(w[0]!, w[2]!), up = n[i + 1]!; at.push([u, along(w[0]!, w[2]!), w[1]!]);
    if (u > SIDE - 14) lists[up > .8 ? 0 : up > -.35 ? 1 : 2]!.push(i / 3);
  }
  if (!lists[2]!.length) lists[2] = lists[1]!;
  if (lists.some((l) => !l.length)) throw new Error('The land at a gate has nothing that a tongue of it could wear');
  return (u, s, y, way) => { let best = -1, d = Infinity; for (const i of lists[way]!) { const a = at[i]!, e = (a[0] - u) ** 2 + (a[1] - s) ** 2 + ((a[2] - y) * (way ? 1.5 : .2)) ** 2; if (e < d) { d = e; best = i; } } return { uv: [...uv.subarray(best * 2, best * 2 + 2)], col: col ? [...col.subarray(best * 4, best * 4 + 4)] : [1, 1, 1, 1], extra: extra.map((e) => [...e.data.subarray(best * e.size, best * e.size + e.size)]) }; };
}

/** The tongue at one gate. `bank`: the verge's height; `at`: from metres out, along and up to the zone's metres. */
export function tongue(rim: Rim, bank: (u: number, s: number) => number, wear: ReturnType<typeof wearOf>, names: readonly { name: string; size: number }[], at: (u: number, s: number, y: number) => Three, seed: number): Tongue {
  const from = rim.jump ? SIDE + .04 : Math.max(SIDE + .04, rim.u - .7), first = rim.jump ? rim.y + TONGUE.over : rim.y - .03, start = rim.jump ? from : rim.u, long = TONGUE.road - start, dip = TONGUE.fall * long / Math.PI;
  const height = (u: number): number => { const t = Math.min(1, Math.max(0, (u - start) / long)); return first * (1 - t) - dip * Math.sin(Math.PI * t) ** 2 - (u < start ? (start - u) * .45 : 0); };
  const pos: number[] = [], up: number[] = [], down: number[] = [], uv: number[] = [], col: number[] = [], extra = names.map((n): Attribute => ({ ...n, data: [] }));
  const put = (u: number, s: number, y: number, way: 0 | 1 | 2, like: [number, number] = [2 * start - u, s]): number => { const w = wear(way ? Math.min(u, rim.u) : Math.max(SIDE - 13, like[0]), like[1], way ? y : rim.y, way); pos.push(...at(u, s, y)); uv.push(...w.uv); col.push(...w.col); w.extra.forEach((e, k) => extra[k]!.data.push(...e)); return pos.length / 3 - 1; };
  const n = Math.ceil((TONGUE.road + .9 - from) / .7), rows: { top: number[]; under: number[] }[] = [];
  for (let i = 0; i <= n; i++) {
    const u = from + (TONGUE.road + .9 - from) * i / n, y = height(u), end = i === 0 && rim.jump, d = (k: number): number => dice(seed * 131 + i, k), b = Math.min(bank(u, TONGUE.s - TONGUE.half), bank(u, TONGUE.s + TONGUE.half));
    // The brink is broken: it goes in and out, and sags. On the bridge's side it keeps clear of the cutting's wall.
    const l = -TONGUE.half - .1 + d(1) * .55, r = TONGUE.half - .06 + d(2) * .2, sag = .07 + (d(3) + .5) * .1, thick = Math.max(TONGUE.thin + (d(4) + .5) * .5 + 4.5 * ((u - SIDE) / 21) ** 1.6, 0), keel = Math.max(y - thick, Math.min(b, y) - 1), deep = y - keel, mid = d(5) * .5;
    const back = (k: number): number => (end ? .25 + (d(k) + .5) * .35 : 0);
    const S = (k: number): number => TONGUE.s + k;
    rows.push({
      top: [put(u + back(6), S(l), y - sag, 0), put(u + back(7) * .4, S(-.62), y - .01, 0), put(u, S(d(8) * .3), y - .03, 0, [2 * start - u, d(9) * 1.2]), put(u + back(10) * .4, S(.62), y - .01, 0), put(u + back(11), S(r), y - sag, 0)],
      under: [put(u + back(6), S(l), y - sag, 1), put(u + back(12) + .1, S(l - .12 + d(13) * .3), y - deep * (.4 + d(14) * .2), 1), put(u + (end ? .55 : 0), S(mid), keel, 2), put(u + back(15) + .1, S(r - .02 - (d(16) + .5) * .3), y - deep * (.4 + d(17) * .2), 1), put(u + back(11), S(r), y - sag, 1)],
    });
  }
  // Which way a triangle faces hangs on how `at` turns the gate; one look at it settles all.
  const o = at(0, 0, 0), e1 = at(1, 0, 0).map((v, k) => v - o[k]!), e2 = at(0, 1, 0).map((v, k) => v - o[k]!), flip = e1[2]! * e2[0]! - e1[0]! * e2[2]! > 0;
  const tri = (to: number[], a: number, b: number, c: number): void => { to.push(a, ...(flip ? [b, c] : [c, b])); }, quad = (to: number[], a: number, b: number, c: number, d: number): void => { tri(to, a, b, c); tri(to, a, c, d); };
  for (let i = 1; i < rows.length; i++) { const [p, q] = [rows[i - 1]!, rows[i]!]; for (let k = 1; k < 5; k++) { quad(up, p.top[k - 1]!, q.top[k - 1]!, q.top[k]!, p.top[k]!); quad(down, p.under[k]!, q.under[k]!, q.under[k - 1]!, p.under[k - 1]!); } }
  // Its end, at the border.
  const { top, under } = rows[0]!, tip = [1, 2, 3].map((k) => { const [x, , z] = [pos[top[k]! * 3]!, 0, pos[top[k]! * 3 + 2]!], i = put(0, 0, height(from), 1); pos.splice(i * 3, 3, x, pos[top[k]! * 3 + 1]!, z); return i; }), brink = [under[0]!, ...tip, under[4]!];
  for (let k = 1; k < 5; k++) tri(down, brink[k - 1]!, brink[k]!, under[2]!); tri(down, under[0]!, under[2]!, under[1]!); tri(down, under[4]!, under[3]!, under[2]!);
  return { pos, top: up, under: down, uv, col, extra, rim, height };
}

/**
 * The stairs out of the passage. Its floor falls away from under the road, with the bridge low over it and room for a head on both sides alone; further out one
 * can go about under the bridge. There, on the side away from the tongue, they lead up over the cutting's wall onto the bank, and that is walked up to the road.
 * Boxes: metres out from and to, along from and to, height from and to.
 */
export function stairs(bank: (u: number) => number): [number, number, number, number, number, number][] {
  const { from, to, along: [a, b] } = STAIRS, first = bank(SIDE), floor = (u: number): number => Math.min(bank(u), first + (UNDER.floor - first) * (u - SIDE) / (UNDER.mouth - SIDE)), top = Math.max(bank(to), bank(to + 1.2)) + UNDER.over + .03, foot = floor(from), n = Math.ceil((top - foot) / .29), out: ReturnType<typeof stairs> = [[to, to + 1.2, a, UNDER.half + UNDER.wall + .1, floor(to) - .3, top]];
  for (let i = 1; i < n; i++) { const u = from + (to - from) * (i - 1) / (n - 1); out.push([u, u + (to - from) / (n - 1), a, b, floor(u) - .3, foot + (top - foot) * i / n]); }
  return out;
}

/** The piece of the zone that is the ground at a place on its gate's land: the instance whose surface lies there. */
export function landAt(open: OpenPack, at: Three): number {
  const { instances, meshes } = open.pack; let best = -1, off = .15;
  instances.forEach((g, i) => {
    const m = meshes[g.mesh]!; if (g.xf.n !== 1 || !m.nrm || !m.uv || g.mover !== undefined || (g.space ?? 0) !== 0) return;
    const p = open.f32(m.pos, 3), t = open.u32(m.idx), xf = open.f32(g.xf, 12), w = (k: number, r: number): number => xf[r * 4]! * p[k]! + xf[r * 4 + 1]! * p[k + 1]! + xf[r * 4 + 2]! * p[k + 2]! + xf[r * 4 + 3]!;
    for (let k = 0; k < t.length; k += 3) {
      const [a, b, c] = [t[k]! * 3, t[k + 1]! * 3, t[k + 2]! * 3], ax = w(a, 0) - at[0], az = w(a, 2) - at[2]; if (Math.abs(ax) > 30 || Math.abs(az) > 30) continue;
      const bx = w(b, 0) - at[0] - ax, bz = w(b, 2) - at[2] - az, cx = w(c, 0) - at[0] - ax, cz = w(c, 2) - at[2] - az, d = bx * cz - cx * bz; if (Math.abs(d) < 1e-9) continue;
      const u = (cx * az - ax * cz) / d, v = (ax * bz - bx * az) / d; if (u < 0 || v < 0 || u + v > 1) continue;
      const y = w(a, 1) + u * (w(b, 1) - w(a, 1)) + v * (w(c, 1) - w(a, 1)); if (Math.abs(y - at[1]) < off) { off = Math.abs(y - at[1]); best = i; }
    }
  });
  if (best < 0) throw new Error(`Nothing of the zone lies at its gate's rim, ${at.map((v) => v.toFixed(1)).join(', ')}`);
  return best;
}

/** What points of the ring wear of a gate's land: the grass, or the rock, that most of it has; which of its many shades goes slowly to and fro over the ground. `deep`: metres that a
 * point of rock lies under the brink, where it takes on what the underside wears; and for grass, below 0, how far the bank has fallen there, for a spur of it is bare rock. */
export function plainWear(open: OpenPack, instance: number, near: (x: number, z: number) => boolean): (way: 0 | 1, x: number, y: number, z: number, deep?: number) => { uv: number[]; col: number[]; extra: number[][] } {
  const g = open.pack.instances[instance]!, m = open.pack.meshes[g.mesh]!, p = open.f32(m.pos, 3), n = open.f32(m.nrm!, 3), uv = open.f32(m.uv!, 2), col = m.col ? open.f32(m.col, 4) : null, extra = (m.extra ?? []).map((e) => ({ size: e.size, data: open.f32(e.data, e.size) })), xf = open.f32(g.xf, 12);
  const kinds = [(up: number): boolean => up > .8, (up: number): boolean => Math.abs(up) < .45, (up: number): boolean => up < -.4].map((looks) => {
    const all: number[] = []; for (let i = 0; i < p.length / 3; i++) { const w = (r: number): number => xf[r * 4]! * p[i * 3]! + xf[r * 4 + 1]! * p[i * 3 + 1]! + xf[r * 4 + 2]! * p[i * 3 + 2]! + xf[r * 4 + 3]!; if (looks(n[i * 3 + 1]!) && near(w(0), w(2))) all.push(i); }
    const rows = (i: number): number[] => extra.flatMap((e) => [...e.data.subarray(i * e.size, i * e.size + e.size)]), most = rows(all[0]!).map((_, k) => { const l = all.map((i) => rows(i)[k]!).sort((a, b) => a - b); return l[l.length >> 1]!; });
    const like = all.map((i) => ({ i, off: Math.max(0, ...rows(i).map((v, k) => Math.abs(v - most[k]!))) })).sort((a, b) => a.off - b.off).slice(0, Math.max(24, all.length >> 2)).map((l) => l.i);
    // From the middle half of the shades: a whole bank of the darkest would be another land.
    like.sort((a, b) => uv[a * 2]! - uv[b * 2]! || a - b); return { most, like: like.slice(like.length >> 2, (like.length * 3) >> 2) };
  });
  const row = (way: number, x: number, y: number, z: number): { uv: number[]; col: number[]; extra: number[] } => {
    const { most, like } = kinds[way]!, t = .5 + .27 * Math.sin(x * .071 + z * .043 + y * .05) + .23 * Math.sin(z * .113 - x * .037 + y * .09 + 1.7), i = like[Math.min(like.length - 1, Math.floor(t * like.length))]!;
    return { uv: [...uv.subarray(i * 2, i * 2 + 2)], col: col ? [...col.subarray(i * 4, i * 4 + 4)] : [1, 1, 1, 1], extra: most };
  };
  return (way, x, y, z, deep = 0) => {
    const a = row(way, x, y, z), part = way ? Math.min(1, Math.max(0, (deep - 2) / 26)) : Math.min(1, Math.max(0, (-deep - .5) / 1.1)), b = part ? row(way + 1, x, y, z) : a, mix = (p: number[], q: number[]): number[] => p.map((v, k) => v + (q[k]! - v) * part), rows = mix(a.extra, b.extra); let k = 0;
    // (the shade is one of the first's own: between two of them may lie the number of another kind of rock)
    return { uv: [a.uv[0]!, a.uv[1]! + (b.uv[1]! - a.uv[1]!) * part], col: mix(a.col, b.col), extra: extra.map((e) => rows.slice(k, (k += e.size))) };
  };
}
