// The unseen walls of a room. Many rooms hold people with walls that nobody sees: over a rail, along the rim of a deck. A zone builds from what is
// drawn, so those stay behind, and people fall where the room held them. This finds them among the room's own solid shapes and gives them back
// as one hidden mesh. It invents none: a wall stands only where the room has one, upright and free, with floor before it and a deep fall behind.
// What a room's shapes hold besides, rough boxes round trees and houses, stays out, for here those things hold people by themselves.
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial } from 'three';
import { solid } from './author.ts';
import { ZoneError } from './errors.ts';

/** One solid shape of the room, in the zone's metres: three numbers a point, and which points make a triangle (without it, each three in a row). */
export interface RoomShape { points: ArrayLike<number>; index?: ArrayLike<number> }
/** A place on the floor, and how far round it, in metres. */
export interface WallPlace { at: readonly [number, number, number]; radius: number }
export interface UnseenOptions {
  /** What the mesh is called. */
  name: string;
  /** Only where people would fall further than this, in metres. */
  fall?: number;
  /** How high a wall stands over the floor at least, in metres: people climb what is lower than 1.2 m. */
  tall?: number;
  /** What it sounds like to run into it. */
  surface?: string;
  /** How high the land lies at a place, where the room keeps it apart from its solid shapes; also the floor of a cave under it, and none over a shaft. Where a wall has nothing behind it, or only rock, there is no fall. */
  ground?: (x: number, z: number) => number | readonly number[];
  /** Only the walls at these places. Most walls of a room stand here already, since what is drawn there holds people too: so give the places where people were seen to fall. */
  only?: readonly WallPlace[];
  /** Places that get no wall, such as where a way of the zone leads through. */
  leaveOut?: readonly WallPlace[];
}
export interface UnseenWalls {
  /** Hidden, and solid for whoever is on foot; or null if the room has no such wall. */
  mesh: Mesh | null;
  metres: number;
  /** Walls less than 3 m apart are one place; the deepest fall first. */
  places: { at: [number, number, number]; metres: number; fall: number }[];
}

/** Metres: a wall is looked at each STEP, its floor BESIDE it, the fall at two places behind it. A wall reaches LEAST over the floor, or it is a step or a kerb. Nobody stands where there is less than HEAD over it. What is shorter than LONG is a post, and people walk round it. Beyond EDGE from the zone's middle a room walls itself in, and here the next zone begins. */
const CELL = 2, STEP = .5, BESIDE = .7, BEHIND = [.5, 1.2], EDGE = 245, LEAST = .9, HEAD = 1.2, FOOT = .3, SAME = .5, LONG = 1.5;
const cellKey = (i: number, k: number): number => (i + 32768) * 65536 + k + 32768;

/** A list for each square of a grid. */
class Squares<T> {
  readonly lists = new Map<number, T[]>();
  readonly size: number;
  constructor(size: number) { this.size = size; }
  put(x0: number, x1: number, z0: number, z1: number, one: T): void {
    for (let i = Math.floor(x0 / this.size); i <= Math.floor(x1 / this.size); i++) for (let k = Math.floor(z0 / this.size); k <= Math.floor(z1 / this.size); k++) {
      const key = cellKey(i, k), list = this.lists.get(key); if (list) list.push(one); else this.lists.set(key, [one]);
    }
  }
  at(x: number, z: number): readonly T[] { return this.lists.get(cellKey(Math.floor(x / this.size), Math.floor(z / this.size))) ?? []; }
}

/** Something lies at this height over or under a place. It looks up or down there, and is the land or a shape. */
interface Height { y: number; up: boolean; land: boolean }
/** One look at an upright triangle: where, along what, which way it faces, from what height to what height it reaches there, and half its width. */
interface Look { x: number; z: number; sx: number; sz: number; low: number; high: number; half: number; run: number }
/** A piece of wall: it faces (nx, nz), towards its floor. */
interface Piece { x: number; z: number; nx: number; nz: number; foot: number; top: number; floor: number; fall: number; half: number; run: number }

/** Finds the walls that a room holds people with at a deep fall, and that nobody sees. Give it all solid shapes of the room that don't move, floors too. */
export function unseenWalls(shapes: Iterable<RoomShape>, { name, fall = 6, tall = 1.4, surface = 'default', ground, only, leaveOut = [] }: UnseenOptions): UnseenWalls {
  const who = `unseenWalls '${name}'`;
  if (!(fall > 0 && tall >= LEAST)) throw new ZoneError(who, `fall is ${fall} and tall is ${tall}`, `give metres: a fall above zero, and at least ${LEAST} for tall`);
  // Floors are put away by where they lie, as ax ay az and two edges; upright faces are looked at every half metre.
  const floors = new Squares<Float64Array>(CELL), looks: Look[] = []; let run = 0, any = false;
  for (const { points: p, index } of shapes) {
    const n = index ? index.length : p.length / 3; if (n % 3) throw new ZoneError(who, `a shape has ${n} corners, which is not a whole number of triangles`, 'give three numbers a point and three points a triangle');
    for (let t = 0; t < n; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => (index ? index[t + k] : t + k) * 3), ax = p[a], ay = p[a + 1], az = p[a + 2];
      const ux = p[b] - ax, uy = p[b + 1] - ay, uz = p[b + 2] - az, wx = p[c] - ax, wy = p[c + 1] - ay, wz = p[c + 2] - az, nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, long = Math.hypot(nx, ny, nz);
      if (Number.isNaN(long)) throw new ZoneError(who, 'a shape has a corner that is no number', 'check its points and its index');
      any = true; if (long < 1e-9) continue;
      if (Math.abs(ny) >= .5 * long) { floors.put(Math.min(ax, ax + ux, ax + wx), Math.max(ax, ax + ux, ax + wx), Math.min(az, az + uz, az + wz), Math.max(az, az + uz, az + wz), Float64Array.of(ax, ay, az, ux, uy, uz, wx, wy, wz, Math.sign(ny))); continue; }
      if (Math.abs(ny) > .3 * long) continue;
      const flat = Math.hypot(nx, nz), sx = nx / flat, sz = nz / flat, at = [[ax, ay, az], [p[b], p[b + 1], p[b + 2]], [p[c], p[c + 1], p[c + 2]]].map(([x, y, z]) => [x * sz - z * sx, y, x * sx + z * sz]);
      const from = Math.min(at[0][0], at[1][0], at[2][0]), wide = Math.max(at[0][0], at[1][0], at[2][0]) - from; if (wide < .02) continue;
      const many = Math.ceil(wide / STEP), half = wide / many / 2; run += 2;
      for (let i = 0; i < many; i++) {
        const along = from + (2 * i + 1) * half; let low = Infinity, high = -Infinity, off = 0, hits = 0;
        for (let k = 0; k < 3; k++) { const f = at[k], g = at[(k + 1) % 3], d = g[0] - f[0], s = (along - f[0]) / d; if (!(Math.abs(d) > 1e-9 && s >= 0 && s <= 1)) continue; const y = f[1] + (g[1] - f[1]) * s; low = Math.min(low, y); high = Math.max(high, y); off += f[2] + (g[2] - f[2]) * s; hits++; }
        if (hits) { off /= hits; looks.push({ x: along * sz + off * sx, z: -along * sx + off * sz, sx, sz, low, high, half, run: run++ }); }
      }
    }
  }
  if (!any) throw new ZoneError(who, 'the room gave no solid shapes', 'hand over the shapes of the room\'s own physics, once it is built');

  const heights = (x: number, z: number): Height[] => {
    const all: Height[] = []; if (ground) for (const y of [ground(x, z)].flat()) if (Number.isFinite(y)) all.push({ y, up: true, land: true });
    for (const [ax, ay, az, ux, uy, uz, wx, wy, wz, up] of floors.at(x, z)) { const d = ux * wz - uz * wx, px = x - ax, pz = z - az, u = (px * wz - pz * wx) / d, v = (ux * pz - uz * px) / d; if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) all.push({ y: ay + u * uy + v * wy, up: up > 0, land: false }); }
    return all;
  };
  const under = (all: readonly Height[], y: number): number => all.reduce((best, h) => (h.y <= y && h.y > best ? h.y : best), -Infinity);
  /** Where the thing ends below whose top lies at a height: things reach from a face that looks up to one that looks down, also through one another. A single sheet has no end. */
  const ends = (all: readonly Height[], top: number): number => { let open = 0; for (const h of all.filter((o) => o.y <= top).sort((a, b) => b.y - a.y)) { open += h.up ? 1 : -1; if (open === 0) return h.y; } return Infinity; };
  const over = (all: readonly Height[], y: number): Height | undefined => all.reduce<Height | undefined>((best, h) => (h.y > y && (!best || h.y < best.y) ? h : best), undefined);
  /** Whether a height lies in something thick, or in the ground: with land over it and none under it. */
  const inside = (all: readonly Height[], y: number): boolean => { const top = over(all, y); return !!top?.up && ends(all, top.y) <= y || all.some((h) => h.land && h.y > y) && !all.some((h) => h.land && h.y <= y); };
  /** The highest floor under a height that somebody can stand on, with room for a person over it. */
  const stand = (all: readonly Height[], y: number): number => {
    for (let floor = under(all, y); floor > -Infinity; floor = under(all, floor - .01)) if ((over(all, floor + .05)?.y ?? Infinity) - floor >= HEAD && !inside(all, floor + .05)) return floor;
    return -Infinity;
  };
  // A wall is made of many triangles: at each place it reaches as high and as low as all of them that touch there.
  const near = new Squares<Look>(SAME); for (const l of looks) near.put(l.x, l.x, l.z, l.z, l);
  const beside = <T extends { x: number; z: number }>(all: Squares<T>, x: number, z: number): T[] => { const out: T[] = []; for (const i of [-1, 0, 1]) for (const k of [-1, 0, 1]) out.push(...all.at(x + i * SAME, z + k * SAME)); return out; };
  const pieces: Piece[] = [];
  for (const l of looks) {
    if (Math.max(Math.abs(l.x), Math.abs(l.z)) > EDGE) continue;
    let { low, high } = l; const same = beside(near, l.x, l.z).filter((o) => Math.abs(o.sx * l.sx + o.sz * l.sz) > .9 && Math.abs((o.x - l.x) * l.sx + (o.z - l.z) * l.sz) < .15 && Math.abs((o.x - l.x) * l.sz - (o.z - l.z) * l.sx) < Math.max(o.half, .1));
    for (let grown = true; grown;) { grown = false; for (const o of same) if (o.low <= high + .1 && o.high >= low - .1 && (o.low < low || o.high > high)) { low = Math.min(low, o.low); high = Math.max(high, o.high); grown = true; } }
    for (const side of [-1, 1]) {
      const nx = l.sx * side, nz = l.sz * side, here = heights(l.x + nx * BESIDE, l.z + nz * BESIDE);
      for (let floor = stand(here, high - LEAST); floor > low - LEAST; floor = stand(here, floor - .5)) {
        const eye = Math.min(high, floor + 2) + .05, behind = BEHIND.map((d) => heights(l.x - nx * d, l.z - nz * d)), down = Math.max(...behind.map((all) => under(all, eye)));
        if (down > floor - fall || down === -Infinity || behind.some((all) => inside(all, floor + .5))) continue;
        pieces.push({ x: l.x, z: l.z, nx, nz, floor, foot: floor - FOOT, top: Math.max(floor + tall, Math.min(high, floor + 3)), fall: floor - down, half: l.half, run: l.run });
      }
    }
  }
  // Both faces of a thin wall are found, and pieces that lie on one another. The one next to the floor stays, once.
  const laid = new Squares<Piece>(SAME); for (const p of pieces) laid.put(p.x, p.x, p.z, p.z, p);
  const gone = new Set<Piece>(), marks = (list: readonly WallPlace[]) => list.map((o) => ({ ...o, used: false })), wanted = only && marks(only), unwanted = marks(leaveOut), stay: Piece[] = [];
  for (const p of pieces) {
    if (beside(laid, p.x, p.z).some((o) => { if (o === p || gone.has(o) || o.nx * p.nx + o.nz * p.nz < .9 || Math.abs(o.floor - p.floor) > .6 || Math.abs((o.x - p.x) * p.nz - (o.z - p.z) * p.nx) > Math.max(o.half - p.half, .05)) return false; const before = (o.x - p.x) * p.nx + (o.z - p.z) * p.nz; return before > -.02 && before <= SAME; })) gone.add(p);
  }
  /** All that hang together from one piece on. */
  const chain = (first: Piece, seen: Set<Piece>, all: Squares<Piece>, joined: (a: Piece, b: Piece) => boolean): Piece[] => {
    const out = [first]; seen.add(first); for (const p of out) for (const i of [-1, 0, 1]) for (const k of [-1, 0, 1]) for (const o of all.at(p.x + i * all.size, p.z + k * all.size)) if (!seen.has(o) && joined(p, o)) { seen.add(o); out.push(o); }
    return out;
  };
  const long = (all: readonly Piece[]): number => all.reduce((sum, p) => sum + 2 * p.half, 0), left = new Squares<Piece>(1), met = new Set<Piece>(), posts = new Set<Piece>(); for (const p of pieces) if (!gone.has(p)) left.put(p.x, p.x, p.z, p.z, p);
  for (const p of pieces) if (!gone.has(p) && !met.has(p)) { const all = chain(p, met, left, (a, b) => a.nx * b.nx + a.nz * b.nz > .9 && Math.abs(a.floor - b.floor) <= .6 && Math.hypot(a.x - b.x, a.z - b.z) < a.half + b.half + .3); if (long(all) < LONG) for (const o of all) posts.add(o); }
  for (const p of pieces) {
    if (gone.has(p) || posts.has(p)) continue;
    const lies = (list: ReturnType<typeof marks>): boolean => { let any = false; for (const s of list) if (Math.hypot(p.x - s.at[0], p.floor - s.at[1], p.z - s.at[2]) <= s.radius) any = s.used = true; return any; };
    const out = lies(unwanted); if ((!wanted || lies(wanted)) && !out) stay.push(p);
  }
  for (const [list, word] of [[wanted ?? [], 'only'], [unwanted, 'leaveOut']] as const) { const idle = list.find((s) => !s.used); if (idle) throw new ZoneError(who, `the room has no wall within ${idle.radius} m of ${idle.at.join(', ')}, a place of \`${word}\``, 'take that place off the list, or correct it'); }

  const pos: number[] = [], index: number[] = []; let metres = 0;
  for (let i = 0; i < stay.length;) {
    // (pieces of one triangle that go on at one height are one wall)
    const p = stay[i]; let last = i; metres += 2 * p.half;
    while (last + 1 < stay.length && stay[last + 1].run === stay[last].run + 1 && stay[last + 1].nx === p.nx && stay[last + 1].nz === p.nz && Math.abs(stay[last + 1].foot - p.foot) < .02 && Math.abs(stay[last + 1].top - p.top) < .02) metres += 2 * stay[++last].half;
    const q = stay[last], tx = p.nz, tz = -p.nx, turned = (q.x - p.x) * tx + (q.z - p.z) * tz < 0, [a, b] = turned ? [q, p] : [p, q], at = pos.length / 3;
    const ends = [a.x - tx * a.half, a.z - tz * a.half, b.x + tx * b.half, b.z + tz * b.half];
    pos.push(ends[0], p.foot, ends[1], ends[2], p.foot, ends[3], ends[2], p.top, ends[3], ends[0], p.top, ends[1]); index.push(at, at + 1, at + 2, at, at + 2, at + 3); i = last + 1;
  }
  const places: UnseenWalls['places'] = [], wide = new Squares<Piece>(3), seen = new Set<Piece>(); for (const p of stay) wide.put(p.x, p.x, p.z, p.z, p);
  for (const first of stay) {
    if (seen.has(first)) continue;
    const all = chain(first, seen, wide, (a, b) => Math.hypot(a.x - b.x, a.floor - b.floor, a.z - b.z) < 3), worst = all.reduce((m, p) => (p.fall > m.fall ? p : m)); places.push({ at: [worst.x, worst.floor, worst.z], metres: long(all), fall: worst.fall });
  }
  places.sort((a, b) => b.fall - a.fall || b.metres - a.metres);
  if (!stay.length) return { mesh: null, metres: 0, places };
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(index); g.computeVertexNormals();
  const mesh = solid(new Mesh(g, new MeshBasicMaterial({ name: 'unseen' })), { surface, onFoot: true }); mesh.name = name; mesh.visible = false;
  return { mesh, metres, places };
}
