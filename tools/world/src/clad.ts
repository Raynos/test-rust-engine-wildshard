// The ring's cliffs in a zone's own rock: its material on the face, and its own stones and ledges laid on it, as the zone lays them on its own faces.
//
// A side of the ring has nothing but a smooth sheet. The zone has pieces of wall, each some metres across, that it stands on its own steep ground; the
// same pieces stand here, plumb, their backs in the sheet. They are copies of what the pack has already, so they cost places and no shapes.
import type { Pack } from '../../../packages/sdk/src/pack.ts';
import type { OpenPack } from '../../../packages/sdk/src/read.ts';
import { PITCH, SIDE } from '../../../zones/roads/bend.ts';
import type { Room, Shape } from './faults.ts';
import type { Side } from './solid.ts';

/** What a zone wears on the ring. Its names are those of its meshes and materials, without the folders before them. */
export interface Clad {
  /** The material of the bare face, and the points' colour it is given there. A shader that asks its points for more gets it from `extra`, the same at every one. */
  rock: string; colour?: [number, number, number, number]; extra?: Record<string, number[]>;
  /** Its pieces of wall, x along the face, y up it, z out of it, and what stands in for them from afar. `kinds`: so many different ones.
   *  Without them the face stays the sheet it is: right for a zone whose own cliffs are land, with everything on them painted. */
  wall?: { near: string; far?: string; kinds: number } & Partial<Lay>;
  /** What grows on their tops. */
  tuft?: string;
}
/** How the walls lie. `gap`: one every so many metres over the face, at scale 1. `out`: so far its middle stands out of the sheet. `halfway`: so far up its middle
 *  is from its foot. `tufts`: so many on each. */
export interface Lay { gap: number; out: number; halfway: number; tufts: number;
  /** Ribs run up the face, where the walls are so much larger, and stand out by as much more. Without it none does. */ ribs?: number; /** Beds, gullies and stains lie over the face: `strata` tints each wall by its place. */ strata?: true }
const LAY: Lay = { gap: 5, out: 1.3, halfway: 4, tufts: 2 };
export const CLAD: Record<string, Clad> = {
  // Its room has no pieces of wall: the land's own shader paints big jointed blocks wherever it is steep, by place and slope alone.
  mossgate: { rock: 'ground' },
  // Its room's crags are plain blocks with the granite laid on by place, from three sides, and moss where they face up.
  'pine-hollow': { rock: 'granite 1' },
  // As the zone's own cut edge has it (convert.ts): no lamp's light, open sky, and the sun wherever it reaches.
  brasscap: { rock: 'wall', colour: [0, 0, 0, 1], extra: { aTone: [.5], aWest: [0], aSky: [.62], aShade: [0] } },
  nalati: { rock: 'rock', colour: [.75, .5, .15, 1], wall: { near: 'cliffs', far: 'far cliffs', kinds: 2, ribs: .8, strata: true }, tuft: 'ledge grass' },
};

const last = (name: string): string => name.slice(name.lastIndexOf('/') + 1);
/** A number of 0 to 1 that hangs on the place alone. */
const dice = (a: number, b: number, c: number): number => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483629); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

const soft = (t: number): number => t * t * (3 - 2 * t), step = (a: number, b: number, v: number): number => soft(Math.min(1, Math.max(0, (v - a) / (b - a))));
/** Even noise of 0 to 1. */
const noise = (x: number, y: number, seed: number): number => { const i = Math.floor(x), j = Math.floor(y), u = soft(x - i), v = soft(y - j), at = (a: number, b: number): number => dice(i + a, j + b, seed); return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v; };
/** Metres along the edge of the zone, all round, so that what lies on a face goes on past the corners. */
const round = (x: number, z: number): number => (Math.abs(x) > Math.abs(z) ? (x < 0 ? -z : 1000 + z) : z < 0 ? 500 + x : 1500 - x);
/** How much of a rib runs up the face at a place, 0 to 1. Between ribs lie the gullies. */
export const ribAt = (s: number, y: number): number => noise(s / 17 + noise(s / 45, y / 40, 6) * 1.3, y / 160, 7);
/** The tint of a wall by its place, so that a cliff of copies has beds, gullies and stains as large as itself. */
export function strata(x: number, y: number, z: number): [number, number, number] {
  const s = round(x, z), bed = y - s * .16 + 16 * noise(s / 60, 0, 1), beds = noise(bed / 15, s / 300, 2) * .75 + noise(bed / 7, s / 140, 3) * .25, blot = noise(s / 44, y / 34, 4);
  const dark = step(.5, .3, beds), light = step(.55, .75, beds), gully = step(.36, .2, ribAt(s, y)), own = .95 + .1 * dice(Math.round(x * 7), Math.round(y * 7), Math.round(z * 7));
  const t = Math.min(1, Math.max(.22, (.8 - .3 * dark + .24 * light) * (.8 + .4 * blot) * (1 - .5 * gully) * own)), cool = .5 * dark + .5 * gully, moss = step(.55, .75, noise(s / 30, y / 16, 8)) * (.3 + .4 * dark);
  return [t * (1 - .1 * cool - .16 * moss), t * (1 - .02 * cool - .03 * moss), t * (1 + .06 * cool - .28 * moss)];
}

export interface Piece { near: number; far: number | null; /** Of the wall, at scale 1. */ low: number[]; high: number[]; /** Places on its ledges, where the rock faces up. */ ledges: [number, number, number][];
  /** Which squares of `CELL` metres its front covers, as `square` numbers them. Without it: its whole box. */ cover?: ReadonlySet<number>;
  /** Its triangles near by and from afar. */ shapes?: Shape[] }
/** Squares by which a face counts as covered. */
const CELL = 0.5, square = (a: number, b: number): number => (Math.floor(a / CELL) + 4096) * 8192 + Math.floor(b / CELL) + 4096;
/** The fullest piece of each kind: the zone cuts away what each group of copies has in the hill, and here a whole one is needed. */
export function piecesOf(open: OpenPack, { near, far, kinds }: NonNullable<Clad['wall']>): Piece[] {
  const { pack } = open, named = (n: string): number[] => pack.instances.flatMap((g, i) => (last(pack.meshes[g.mesh]!.name) === n ? [i] : []));
  const fars = far ? named(far) : [], places = new Map<number, Set<string>>(), at = (g: number): Set<string> => { let l = places.get(g); if (!l) { const m = open.f32(pack.instances[g]!.xf, 12); places.set(g, (l = new Set(Array.from({ length: m.length / 12 }, (_, i) => Array.from(m.subarray(i * 12, i * 12 + 12), (x) => x.toFixed(3)).join())))); } return l; },
    // (the far form of a piece stands wherever that piece does, and perhaps at other places as well)
    same = (a: number, b: number): boolean => { const all = at(b); return [...at(a)].every((k) => all.has(k)); };
  const all = named(near).map((i) => {
    const m = pack.meshes[pack.instances[i]!.mesh]!, p = open.f32(m.pos, 3), t = open.u32(m.idx), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity]; let front = 0; const ledges: [number, number, number][] = [], cover = new Set<number>();
    for (let k = 0; k < p.length; k++) { low[k % 3] = Math.min(low[k % 3]!, p[k]!); high[k % 3] = Math.max(high[k % 3]!, p[k]!); }
    for (let k = 0; k < t.length; k += 3) { const [a, b, c] = [t[k]! * 3, t[k + 1]! * 3, t[k + 2]! * 3]; front += Math.max(0, ((p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[c]! - p[a]!) * (p[b + 1]! - p[a + 1]!)) / 2);
      const u = [0, 1, 2].map((q) => p[b + q]! - p[a + q]!), v = [0, 1, 2].map((q) => p[c + q]! - p[a + q]!), n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...n), at = [0, 1, 2].map((q) => (p[a + q]! + p[b + q]! + p[c + q]!) / 3) as [number, number, number];
      // (every square whose middle its front hides)
      if (n[2]! > 1e-6) for (let x = Math.floor(Math.min(p[a]!, p[b]!, p[c]!) / CELL); x * CELL < Math.max(p[a]!, p[b]!, p[c]!); x++) for (let y = Math.floor(Math.min(p[a + 1]!, p[b + 1]!, p[c + 1]!) / CELL); y * CELL < Math.max(p[a + 1]!, p[b + 1]!, p[c + 1]!); y++) {
        const X = (x + .5) * CELL, Y = (y + .5) * CELL, side = (i: number, j: number): number => (p[j]! - p[i]!) * (Y - p[i + 1]!) - (p[j + 1]! - p[i + 1]!) * (X - p[i]!); if (side(a, b) >= 0 && side(b, c) >= 0 && side(c, a) >= 0) cover.add(square(X, Y));
      }
      if (l > 0.02 && n[1]! / l > 0.85 && at[2] > -1.2) ledges.push(at); }
    return { near: i, low, high, front, ledges, cover };
  }).sort((a, b) => b.front - a.front || a.near - b.near);
  const out: Piece[] = [];
  // Two kinds differ in how far they reach to a side or up; pieces of one kind only in what was cut away.
  for (const a of all) { if (out.length === kinds) break; if (out.some((o) => Math.abs(o.high[0]! - a.high[0]!) < 0.4 && Math.abs(o.high[1]! - a.high[1]!) < 0.4)) continue; out.push({ near: a.near, far: fars.find((f) => same(a.near, f)) ?? null, low: a.low, high: a.high, ledges: a.ledges, cover: a.cover }); }
  for (const p of out) p.shapes = [p.near, ...(p.far === null ? [] : [p.far])].map((i) => { const g = pack.instances[i]!, m = pack.meshes[g.mesh]!; return { name: m.name, pos: open.f32(m.pos, 3), idx: open.u32(m.idx), both: pack.materials[g.material]!.side === 'double' }; });
  if (!out.length) throw new Error(`The zone has no ${near} to clad its ring's cliffs with`);
  return out;
}

export interface Sheet { pos: readonly number[]; tris: readonly number[] }
/** How far out towards the road the face of a sheet stands at a place along it and a height, from the middle of the zone. Null where there is none. */
export function faceOf(side: Side, { pos, tris }: Sheet): (along: number, y: number) => number | null {
  const c = side === 'west' || side === 'east' ? 0 : 2, sign = side === 'east' || side === 'south' ? 1 : -1, grid = new Map<number, number[]>(), BOX = 4;
  for (let t = 0; t < tris.length; t += 3) {
    const at = [0, 1, 2].map((k) => tris[t + k]! * 3), s = at.map((i) => pos[i + 2 - c]!), low = Math.floor(Math.min(...s) / BOX), high = Math.floor(Math.max(...s) / BOX);
    for (let b = low; b <= high; b++) { const l = grid.get(b); if (l) l.push(t); else grid.set(b, [t]); }
  }
  return (along, y) => {
    let out: number | null = null;
    for (const t of grid.get(Math.floor(along / BOX)) ?? []) {
      const [i, j, k] = [tris[t]! * 3, tris[t + 1]! * 3, tris[t + 2]! * 3], a = 2 - c, x0 = pos[i + a]!, y0 = pos[i + 1]!, x1 = pos[j + a]! - x0, y1 = pos[j + 1]! - y0, x2 = pos[k + a]! - x0, y2 = pos[k + 1]! - y0, det = x1 * y2 - x2 * y1; if (Math.abs(det) < 1e-9) continue;
      const u = ((along - x0) * y2 - x2 * (y - y0)) / det, v = (x1 * (y - y0) - (along - x0) * y1) / det; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const d = sign * (pos[i + c]! * (1 - u - v) + pos[j + c]! * u + pos[k + c]! * v); if (out === null || d > out) out = d;
    }
    return out;
  };
}

/** How open the sheet is at each of its points, of 1: behind walls that `strata` tints one sees of it only the clefts between them. A bank without walls is as open as ever. */
export function clefts(side: Side, pos: readonly number[]): number[] {
  const a = side === 'west' || side === 'east' ? 2 : 0, at = (i: number): number => Math.round(pos[i * 3 + a]! / 5), ends = new Map<number, [number, number]>(), n = pos.length / 3;
  for (let i = 0; i < n; i++) { const e = ends.get(at(i)), y = pos[i * 3 + 1]!; if (e) { e[0] = Math.min(e[0], y); e[1] = Math.max(e[1], y); } else ends.set(at(i), [y, y]); }
  return Array.from({ length: n }, (_, i) => { const [foot, top] = ends.get(at(i))!; return 1 - .65 * step(LOW, LOW * 2, top - foot); });
}
/** Under this a cliff is a bank, and stays bare. */
export const LOW = 5;
/** A wall of the zone's own whose middle is this near to the face counts as standing on it. */
const NEAR = 4;
/** Metres by which a wall steps out of the way of the zone's own. Only as far as its back stays in the sheet, or one would look in behind it: a piece's open edge lies mostly
 *  this share of its depth behind its middle. And never over the cell's border, nor its front behind the zone's edge. */
const SHIFTS = [0, .25, -.25, .5, -.5, .75, 1], BACK = .9;
/** Whether a wall whose middle is `out` from the zone's middle may stand there, before a sheet that is `d` from it. */
export const mayStand = ({ low, high }: Pick<Piece, 'low' | 'high'>, d: number, out: number, deep: number): boolean => out + low[2]! * BACK * deep <= d - .1 && out + high[2]! * deep <= PITCH / 2 && out + high[2]! * deep >= SIDE;
export interface Laid { piece: number; /** Row by row. */ xf: number[] }

/** Where the walls stand on one side: the zone's own rule. In an order that isn't the grid's, each a good step from all that stand. No two pieces fit each other,
 *  and where they don't, one would look past them into a dark cleft: there a second lot stands behind them, half as far out. `bare`: square metres left open.
 *  `own`: the middles of walls that the zone itself has there, in its own metres. They stand already. `fits`: whether a wall may stand so. `over`: how far its back would look out over the zone's own land, by which it goes down. */
export function wallsOn(side: Side, sheet: Sheet, pieces: readonly Piece[], seed: number, lay: Partial<Lay> = {}, own: readonly (readonly [number, number, number])[] = [], fits: (piece: number, xf: readonly number[]) => boolean = () => true, over: (piece: number, xf: readonly number[]) => number = () => 0): { walls: Laid[]; /** Row by row. */ tufts: number[]; /** What the first lot alone left open. */ first: number; bare: number; face: number; /** Where a wall found no place beside the zone's own. */ gone: [number, number, number][] } {
  const { gap: GAP, out: OUT, halfway: HALFWAY, tufts: TUFTS, ribs = 0 } = { ...LAY, ...lay };
  const face = faceOf(side, sheet), wide = side === 'west' || side === 'east', sign = side === 'east' || side === 'south' ? 1 : -1, walls: Laid[] = [], tufts: number[] = [], STEP = 1.25, stood = new Map<number, [number, number, number][]>(), key = (i: number, j: number): number => i * 4096 + j;
  let bottom = Infinity, top = -Infinity; for (let i = 1; i < sheet.pos.length; i += 3) { bottom = Math.min(bottom, sheet.pos[i]!); top = Math.max(top, sheet.pos[i]!); }
  const spots: [number, number, number, number, number][] = [], ends = new Map<number, [number, number] | null>();
  /** The foot and the brink of the face at a place. */
  const span = (i: number): [number, number] | null => { let e = ends.get(i); if (e !== undefined) return e; e = null; const s = i * STEP; for (let y = bottom + 0.1; y < top; y += 0.5) if (Math.abs(s) < SIDE && face(s, y) !== null) e = e ? [e[0], y] : [y, y]; ends.set(i, e); return e; };
  for (let i = Math.ceil(-SIDE / STEP); i * STEP <= SIDE; i++) { const e = span(i); if (!e || e[1] - e[0] < LOW) continue; for (let j = Math.ceil(e[0] / STEP); j * STEP < e[1]; j++) spots.push([i, j, dice(i, j, seed), i * STEP, j * STEP]); }
  spots.sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1]);
  // The squares of the face that no wall hides yet, by their middles.
  const open = new Map<number, [number, number]>(); for (const [, , , a, y] of spots) for (let u = -STEP / 2; u < STEP / 2; u += CELL / 2) for (let v = -STEP / 2; v < STEP / 2; v += CELL / 2) { const k = square(a + u, y + v); if (!open.has(k)) { const m: [number, number] = [(Math.floor((a + u) / CELL) + .5) * CELL, (Math.floor((y + v) / CELL) + .5) * CELL]; if (face(...m) !== null) open.set(k, m); } }
  const all = open.size; const gone: [number, number, number][] = []; let first = 0;
  for (const m of own) {
    const along = m[wide ? 2 : 0], y = m[1], d = face(along, y); if (d === null || Math.abs(sign * m[wide ? 0 : 2] - d) > NEAR) continue;
    const k = key(Math.floor(along / 8) + 64, Math.floor(y / 8) + 512), l = stood.get(k); if (l) l.push([along, y, GAP]); else stood.set(k, [[along, y, GAP]]);
    for (const [q, [a, h]] of open) if (Math.hypot(a - along, h - y) < GAP * .7) open.delete(q);
  }
  for (const back of [false, true]) { if (back) first = open.size * CELL * CELL; for (const [i, j, , place, y] of spots) {
    let along = place; const rib = ribs && !back ? ribs * step(.5, .72, ribAt(round(wide ? sign * SIDE : place, wide ? place : sign * SIDE), y)) : 0, s = (1 + dice(i, j, seed + 1) * 0.35) * (1 + rib), gap = GAP * s, bi = Math.floor(along / 8) + 64, bj = Math.floor(y / 8) + 512; let near = false;
    // (a crack under a metre wide is a crack)
    if (back) near = [[0, 0], [CELL, 0], [-CELL, 0], [0, CELL], [0, -CELL]].some(([u, v]) => !open.has(square(along + u!, y + v!)));
    else for (let a = -1; a <= 1 && !near; a++) for (let b = -1; b <= 1 && !near; b++) near = (stood.get(key(bi + a, bj + b)) ?? []).some((p) => Math.hypot(p[0] - along, p[1] - y) < Math.min(gap, p[2]));
    if (near) continue;
    let kind = Math.floor(dice(i, j, seed + 2) * pieces.length), piece = pieces[kind]!; const reach = (k: number): [number, number] | null => { const at = (along + k) / STEP; return span(!back ? Math.round(at) : k < 0 ? Math.floor(at) : Math.ceil(at)); };
    // No wall ends in the air: the face goes on under both its ends. And none stands over the brink.
    const stands = (): ([number, number] | null)[] | null => { const l = [piece.low[0]! * s * 0.85, 0, piece.high[0]! * s * 0.85].map(reach); return l.some((e) => !e || y - e[0] < -1 || e[1] - e[0] < LOW * 0.6) ? null : l; };
    // (one of the second lot steps aside for it: else the corners of the cell, where two cliffs meet, would stay bare)
    let ways = stands(); for (const by of back ? [1, -1, 2, -2, 3, -3] : []) { if (ways) break; along = place + by * STEP; ways = stands(); }
    if (!ways) continue;
    const brink = Math.min(...ways.map((e) => e![1])) + 0.4, d = face(along, y); if (d === null) continue;
    const footOf = (p: Piece): number => Math.min(y - HALFWAY * s, brink - p.high[1]! * s); let foot = footOf(piece); if (foot + piece.high[1]! * s < ways[1]![0] + 1.5) continue;
    const deep = s * (0.85 + dice(i, j, seed + 3) * 0.3), lean = 0.05, turn = (dice(i, j, seed + 4) - 0.5) * 0.12;
    // x along the face, so that x, y and out make a right hand; a little askew, as the beds of the land are, and back at the top.
    const ax = wide ? [0, 0, -sign] : [sign, 0, 0], az = wide ? [sign, 0, 0] : [0, 0, sign], c = Math.cos(turn), q = Math.sin(turn);
    const X = [ax[0]! * c, q, ax[2]! * c], Z = [az[0]! * Math.cos(lean), Math.sin(lean), az[2]! * Math.cos(lean)], Y = [Z[1]! * X[2]! - Z[2]! * X[1]!, Z[2]! * X[0]! - Z[0]! * X[2]!, Z[0]! * X[1]! - Z[1]! * X[0]!];
    // Where it would lie in the plane of something of the zone's, it stands a little farther out or in, or another kind stands there. Else none does.
    let xf: number[] = [], o: number[] = [], stays = false;
    for (let k = 0; k < pieces.length && !stays; k++) for (const by of SHIFTS) {
      const at = (kind + k) % pieces.length, out = d + OUT * s * (back ? .5 : 1) * (1 + rib * .5) + by, p = pieces[at]!; if (by && !mayStand(p, d, out, deep)) continue; foot = footOf(p); o = wide ? [sign * out, foot, along] : [along, foot, sign * out];
      xf = [X[0]! * s, Y[0]! * s, Z[0]! * deep, o[0]!, X[1]! * s, Y[1]! * s, Z[1]! * deep, o[1]!, X[2]! * s, Y[2]! * s, Z[2]! * deep, o[2]!]; const up = over(at, xf); if (up > .05) { foot -= up; o[1] = foot; xf[7] = foot; if (foot + p.high[1]! * s < Math.max(ways[1]![0] + 1.5, y)) continue; } if (fits(at, xf)) { stays = true; kind = at; piece = pieces[at]!; break; }
    }
    if (!stays) { gone.push(wide ? [sign * d, y, along] : [along, y, sign * d]); continue; }
    walls.push({ piece: kind, xf });
    for (const [k, [a, h]] of open) if (Math.abs(a - along) < 12 && Math.abs(h - y) < 16) {
      const u = a - (wide ? o[2]! : o[0]!), v = h - foot, dir = wide ? 2 : 0, x = (u * ax[dir]! * c + v * q) / s, up = (v * c - u * ax[dir]! * q) / s;
      if (piece.cover ? piece.cover.has(square(x, up)) : x > piece.low[0]! && x < piece.high[0]! && up > piece.low[1]! && up < piece.high[1]!) open.delete(k);
    }
    for (let k = 0; k < TUFTS && piece.ledges.length && !back; k++) {
      const [x, h, z] = piece.ledges[Math.floor(dice(i, j, seed + 5 + k) * piece.ledges.length)]!, p = [0, 4, 8].map((r) => xf[r]! * x + xf[r + 1]! * h + xf[r + 2]! * z + xf[r + 3]!), yaw = dice(i, j, seed + 15 + k) * Math.PI * 2, size = 0.8 + dice(i, j, seed + 25 + k) * 0.7;
      tufts.push(Math.cos(yaw) * size, 0, Math.sin(yaw) * size, p[0]!, 0, size, 0, p[1]! - 0.03, -Math.sin(yaw) * size, 0, Math.cos(yaw) * size, p[2]!);
    }
    const l = stood.get(key(bi, bj)); if (l) l.push([along, y, gap]); else stood.set(key(bi, bj), [[along, y, gap]]);
  } }
  return { walls, tufts, first, bare: open.size * CELL * CELL, face: all * CELL * CELL, gone };
}

export interface Worn { /** The number of the material of the bare face. */ rock: number; colour?: number[]; extra?: Record<string, number[]>; lay?: Partial<Lay>; /** The middles of the walls that the zone itself has. */ own?: [number, number, number][]; pieces: Piece[]; tuft: number | null }
/** What the zone's own pack has of its rule, or nothing where there is no rule for it. */
export function wornBy(open: OpenPack, rule = CLAD[open.pack.zone.slug]): Worn | null {
  if (!rule) return null;
  const { materials, instances, meshes } = open.pack, rock = materials.findIndex((m) => last(m.name) === rule.rock), tuft = rule.tuft ? instances.findIndex((g) => last(meshes[g.mesh]!.name) === rule.tuft) : -1;
  if (rock < 0) throw new Error(`The zone has no material ${rule.rock} for its ring's cliffs`);
  if (rule.tuft && tuft < 0) throw new Error(`The zone has no ${rule.tuft} for its ring's cliffs`);
  return { rock, colour: rule.colour, extra: rule.extra, lay: rule.wall, own: rule.wall ? instances.filter((g) => last(meshes[g.mesh]!.name) === rule.wall!.near).flatMap((g) => { const m = open.f32(g.xf, 12), h = rule.wall!.halfway ?? LAY.halfway; return Array.from({ length: m.length / 12 }, (_, i) => [0, 4, 8].map((r) => m[i * 12 + r + 1]! * h + m[i * 12 + r + 3]!) as [number, number, number]); }) : [], pieces: rule.wall ? piecesOf(open, rule.wall) : [], tuft: tuft < 0 ? null : tuft };
}
/** A sheet of the ring's, and which of its triangles walls may stand on. */
export interface Plane { pos: number[]; uv: number[]; tris: number[]; road?: number[] }
/** Puts a point on a sheet's edge between two others, `f` of the way: every triangle at that edge becomes two. */
function splitAt(sheet: Plane, a: number, b: number, f: number): number {
  const m = sheet.pos.length / 3, two = (list: readonly number[]): number[] => { const out: number[] = []; for (let t = 0; t < list.length; t += 3) { const v = [list[t]!, list[t + 1]!, list[t + 2]!], k = v.findIndex((e, n) => (e === a && v[(n + 1) % 3] === b) || (e === b && v[(n + 1) % 3] === a)); if (k < 0) out.push(...v); else { const [p, q, r] = [v[k]!, v[(k + 1) % 3]!, v[(k + 2) % 3]!]; out.push(p, m, r, m, q, r); } } return out; };
  for (let k = 0; k < 3; k++) sheet.pos.push(sheet.pos[a * 3 + k]! + (sheet.pos[b * 3 + k]! - sheet.pos[a * 3 + k]!) * f); for (let k = 0; k < 2; k++) sheet.uv.push(sheet.uv[a * 2 + k]! + (sheet.uv[b * 2 + k]! - sheet.uv[a * 2 + k]!) * f);
  sheet.tris = two(sheet.tris); if (sheet.road) sheet.road = two(sheet.road); return m;
}
/** A sheet's edges, by how many triangles each has. */
function edgesOf(tris: readonly number[]): Map<string, number> {
  const out = new Map<string, number>(); for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) { const a = tris[t + k]!, b = tris[t + (k + 1) % 3]!, key = a < b ? `${a} ${b}` : `${b} ${a}`; out.set(key, (out.get(key) ?? 0) + 1); } return out;
}
/** Where a sheet of the ring's lies in the plane of a wall of the zone's. A piece that such a wall hides for good is left out. Elsewhere the points round there go a little in or out,
 *  each place by as much as is enough for it: out over the verge by 60 cm at the most, and in, where it stands behind the zone's wall, by up to 1.8 m. The sheet's rim stays, for there it meets the land and the verge; a row of points `BY_RIM` from it is put in first, or a step would only fade in over a row's whole height.
 *  `c` is the axis it faces, `sign` the way. Changes the sheet, and gives back how many of its triangles went and how many of its points moved. */
export function aside(name: string, sheet: Plane, room: Room, c: number, sign: number, steps: readonly number[] = [-.25, .25, -.4, .4, -.6, .6, -.9, -1.3, -1.8]): { gone: number; moved: number } {
  const AROUND = 2.5, BY_RIM = .4, shape = (idx: readonly number[] = sheet.tris): Shape => ({ name, pos: sheet.pos, idx, both: false }); if (!room.tight(shape()).length) return { gone: 0, moved: 0 };
  const hidden = room.hidden(shape()), lost = new Set<string>(), without = (list: readonly number[]): number[] => list.filter((_, i) => !lost.has(list.slice(i - i % 3, i - i % 3 + 3).join())); for (const t of hidden) lost.add(sheet.tris.slice(t * 3, t * 3 + 3).join());
  sheet.tris = without(sheet.tris); if (sheet.road) sheet.road = without(sheet.road);
  const apart = (p: readonly number[], i: number): number => Math.hypot(p[0]! - sheet.pos[i * 3]!, p[1]! - sheet.pos[i * 3 + 1]!, p[2]! - sheet.pos[i * 3 + 2]!), cube = (p: readonly number[]): string => p.map((v) => Math.floor(v / 4)).join();
  const rim = new Set([...edgesOf(sheet.tris)].filter(([, n]) => n === 1).flatMap(([key]) => key.split(' ').map(Number))), spots = room.tight(shape());
  for (const key of [...edgesOf(sheet.tris)].filter(([, n]) => n > 1).map(([key]) => key)) {
    let [a, b] = key.split(' ').map(Number) as [number, number]; if (!rim.has(a)) [a, b] = [b, a]; if (!rim.has(a)) continue;
    const long = apart(sheet.pos.slice(a * 3, a * 3 + 3), b), at = (f: number): number[] => [0, 1, 2].map((k) => sheet.pos[a * 3 + k]! + (sheet.pos[b * 3 + k]! - sheet.pos[a * 3 + k]!) * f); if (long < BY_RIM * 2 || !spots.some((p) => [0, .25, .5, .75, 1].some((f) => Math.hypot(...at(f).map((v, k) => v - p[k]!)) < AROUND))) continue;
    const m = splitAt(sheet, a, b, rim.has(b) && long < BY_RIM * 3 ? .5 : BY_RIM / long); if (rim.has(b) && long >= BY_RIM * 3) splitAt(sheet, m, b, 1 - BY_RIM / (long - BY_RIM));
  }
  // First each place as a whole: tight spots that lie within reach of each other are one. Then, where the zone's wall is uneven, each cube of 4 m of what is left by itself, a few times over.
  const { pos, tris } = sheet, from = pos.slice(), moved = new Set<number>();
  // A point that would come up through the zone's land further in goes only as far as it stays under it.
  const set = (i: number, step: number): void => { for (const part of step < 0 ? [1, .75, .5, .25, 0] : [1]) { pos[i * 3 + c] = from[i * 3 + c]! + sign * step * part; if (step >= 0 || !part || room.buried(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!)) return; } };
  const go = (place: readonly (readonly number[])[], reach: number): void => {
    const by = (i: number, d: number): boolean => place.some((p) => apart(p, i) < d), free = Array.from({ length: pos.length / 3 }, (_, i) => i).filter((i) => !rim.has(i) && by(i, reach)), was = free.map((i) => pos[i * 3 + c]!); if (!free.length) return;
    // What is looked at again: every triangle that has a part in the place or in what moves with it.
    const about = tris.flatMap((_, t) => (t % 3 === 0 && [0, 1, 2].some((k) => by(tris[t + k]!, reach + 6)) ? tris.slice(t, t + 3) : []));
    let best = { left: room.tight(shape(about)).length, step: null as number | null };
    for (const step of steps) { free.forEach((i) => set(i, step)); const n = room.tight(shape(about)).length; if (n < best.left) best = { left: n, step }; if (!n) break; }
    free.forEach((i, k) => { if (best.step === null) pos[i * 3 + c] = was[k]!; else { set(i, best.step); moved.add(i); } });
  };
  const wide = room.tight(shape()); while (wide.length) { const place = [wide.shift()!]; for (const p of place) for (let i = wide.length - 1; i >= 0; i--) if (Math.hypot(...p.map((v, k) => v - wide[i]![k]!)) < AROUND) place.push(...wide.splice(i, 1)); go(place, AROUND); }
  for (let round = 0; round < 3; round++) { const cubes = new Map<string, (readonly number[])[]>(); for (const p of room.tight(shape())) { const l = cubes.get(cube(p)); if (l) l.push(p); else cubes.set(cube(p), [p]); } if (!cubes.size) break; for (const place of cubes.values()) go(place, 1.5); }
  return { gone: hidden.size, moved: moved.size };
}

/** The zone's stones on one side's cliff, into its pack. Gives back how many, and where one found no place in the `room` beside the zone's own. */
export function clad(pack: Pack, xfs: (rows: number[], per?: number) => Pack['instances'][number]['xf'], worn: Worn, side: Side, sheet: Sheet, seed: number, room?: Room): { walls: number; gone: [number, number, number][] } {
  if (!worn.pieces.length) return { walls: 0, gone: [] };
  const { walls, tufts, gone } = wallsOn(side, sheet, worn.pieces, seed, worn.lay, worn.own, room && ((k, xf) => room.takes(worn.pieces[k]!.shapes ?? [], xf)), room && ((k, xf) => room.over(worn.pieces[k]!.shapes ?? [], xf))); if (!walls.length) return { walls: 0, gone };
  worn.pieces.forEach((p, k) => {
    const rows = walls.filter((w) => w.piece === k).flatMap((w) => w.xf); if (!rows.length) return;
    // (its far form stands at the very same places: by that the cook knows the pair)
    const tint = worn.lay?.strata ? xfs(walls.filter((w) => w.piece === k).flatMap((w) => [...strata(w.xf[3]!, w.xf[7]! + 5, w.xf[11]!), 1]), 4) : null;
    for (const from of [p.near, ...(p.far === null ? [] : [p.far])]) { const { tint: _, ...g } = pack.instances[from]!; pack.instances.push({ ...g, space: 0, xf: xfs(rows), ...(tint ? { tint } : {}) }); }
  });
  if (worn.tuft !== null && tufts.length) { const { tint: _, ...g } = pack.instances[worn.tuft]!; pack.instances.push({ ...g, space: 0, xf: xfs(tufts) }); }
  return { walls: walls.length, gone };
}
