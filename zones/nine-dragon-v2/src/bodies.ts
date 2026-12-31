// What stands out from the plain city's fronts and somebody on foot can walk into: the balconies that hang low over a floor, and the coolers beside them. The room draws them and gives them no
// body, since most hang high over a street. Here each gets the plain boxes that it is drawn as; nothing that is drawn becomes solid by itself.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { piecesOf, plainer } from './dressed.ts';
import { hasFronts, room, type City } from './room.ts';
import { slits } from './slits.ts';
import { boxed, type Box } from './solids.ts';

/** m over a floor between which a thing is in somebody's way: lower is a step, higher is over their head */
export const LOW = .3, HEAD = 1.75;
/** m: what stands out less from all that is solid is no matter */
const OUT = .25;
/** m: of a drawn part the two longer sides at least. The rest are knobs, bars and leaves */
const BROAD = .25, LONG = .4;
const KINDS = new Set(['balcony', 'airbox']);

interface Held { h: readonly [number, number, number]; back: Matrix4 }
const CELL = 3, key = (x: number, y: number, z: number): string => `${Math.floor(x / CELL)} ${Math.floor(y / CELL)} ${Math.floor(z / CELL)}`;
const turned = (b: Box): Quaternion => (b.rot ? new Quaternion(b.rot.x, b.rot.y, b.rot.z, b.rot.w) : new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), b.yaw ?? 0));

/** All that is solid already, to ask how far off it is */
export class Around {
  private readonly cells = new Map<string, Held[]>();
  constructor(list: Iterable<Box>) {
    const m = new Matrix4(), one = new Vector3(1, 1, 1);
    for (const b of list) {
      if (b.edge || b.hollow) continue;
      const h = [b.hx, b.hy, b.hz] as const, e = m.compose(new Vector3(b.x, b.y, b.z), turned(b), one).elements, w = [0, 1, 2].map((i) => Math.abs(e[i]!) * h[0] + Math.abs(e[4 + i]!) * h[1] + Math.abs(e[8 + i]!) * h[2] + OUT), held = { h, back: m.clone().invert() };
      const from = [b.x - w[0]!, b.y - w[1]!, b.z - w[2]!].map((v) => Math.floor(v / CELL)), to = [b.x + w[0]!, b.y + w[1]!, b.z + w[2]!].map((v) => Math.floor(v / CELL));
      for (let x = from[0]!; x <= to[0]!; x++) for (let y = from[1]!; y <= to[1]!; y++) for (let z = from[2]!; z <= to[2]!; z++) { const k = `${x} ${y} ${z}`, l = this.cells.get(k); if (l) l.push(held); else this.cells.set(k, [held]); }
    }
  }
  /** m from there to the nearest that is solid; anything over `OUT` only means far */
  off(at: Vector3): number {
    let best = Infinity; const p = new Vector3();
    for (const o of this.cells.get(key(at.x, at.y, at.z)) ?? []) { p.copy(at).applyMatrix4(o.back); best = Math.min(best, Math.hypot(Math.max(0, Math.abs(p.x) - o.h[0]), Math.max(0, Math.abs(p.y) - o.h[1]), Math.max(0, Math.abs(p.z) - o.h[2]))); }
    return best;
  }
  /** m down to the next floor, or Infinity if there is none within `HEAD` */
  over(at: Vector3): number { const p = at.clone(); for (let d = 0; d <= HEAD; d += .1) { p.y = at.y - d; if (this.off(p) < .02) return d; } return Infinity; }
}

/** Whether a box is in somebody's way: some of it stands out from all that is solid, at a height between knee and head over a floor. */
export function inTheWay(b: Box, around: Around): boolean {
  const q = turned(b), h = [b.hx, b.hy, b.hz] as const, n = h.map((v) => Math.min(6, Math.max(1, Math.ceil(v * 2 / .3)))) as [number, number, number], p = new Vector3(); let found = 0;
  for (let i = 0; i <= n[0]; i++) for (let j = 0; j <= n[1]; j++) for (let k = 0; k <= n[2]; k++) {
    if (i % n[0] && j % n[1] && k % n[2]) continue;
    p.set((2 * i / n[0] - 1) * h[0], (2 * j / n[1] - 1) * h[1], (2 * k / n[2] - 1) * h[2]).applyQuaternion(q); p.x += b.x; p.y += b.y; p.z += b.z;
    if (around.off(p) <= OUT) continue; const d = around.over(p); if (d > LOW && d < HEAD && ++found > 1) return true;
  }
  return false;
}

/** m: how far the middle of a main way stays open to each side, as in standing.ts, and how high somebody on it is */
const WAY = .75, TALL = 1.65;
export type Line = readonly (readonly [number, number, number])[];
/** Whether a box leaves the main ways open. `ways`: their middles at the feet. Between two points a way is a straight line in the air while the floor goes down in steps, so somebody may be as far under it as a step is high, or over it */
export function clearOf(ways: readonly Line[], /** m: to each side of the middle */ wide = WAY): (b: Box) => boolean {
  const cells = new Map<string, Vector3[]>(), G = 2, of = (x: number, z: number): string => `${Math.floor(x / G)} ${Math.floor(z / G)}`;
  for (const w of ways) for (let i = 1; i < w.length; i++) { const a = new Vector3(...w[i - 1]!), b = new Vector3(...w[i]!), n = Math.max(1, Math.ceil(a.distanceTo(b) / .2)); for (let k = 0; k <= n; k++) { const at = a.clone().lerp(b, k / n), c = of(at.x, at.z), l = cells.get(c); if (l) l.push(at); else cells.set(c, [at]); } }
  const p = new Vector3();
  return (b) => {
    const back = turned(b).invert(), r = Math.hypot(b.hx, b.hy, b.hz) + wide;
    for (let x = Math.floor((b.x - r) / G); x <= Math.floor((b.x + r) / G); x++) for (let z = Math.floor((b.z - r) / G); z <= Math.floor((b.z + r) / G); z++) for (const v of cells.get(`${x} ${z}`) ?? [])
      for (let up = -.3; up <= TALL + .3; up += .15) { p.set(v.x - b.x, v.y + up - b.y, v.z - b.z).applyQuaternion(back); if (Math.hypot(Math.max(0, Math.abs(p.x) - b.hx), Math.max(0, Math.abs(p.y) - b.hy), Math.max(0, Math.abs(p.z) - b.hz)) < wide) return false; }
    return true;
  };
}

/** m: a walker needs so much of a way beside a balcony, half of it to each side of the way's middle. By that rule all of V2's balconies stay, also the eight over a main way's stairs: 1.25 m is the least that is left there (29 December 2026) */
export const NEEDS = .9;
/** m: a balcony's railing, as the walled ones have it, and half its thickness */
const RAIL = .95, BAR = .045;
/** The railing round a balcony of which only the floor is broad: bars, which `broad` leaves out. Its front and its two sides, up from that floor */
export function railed(floor: Box): Box[] {
  const q = turned(floor), at = (x: number, y: number, z: number, hx: number, hz: number): Box => { const p = new Vector3(x, y, z).applyQuaternion(q); return { ...floor, x: floor.x + p.x, y: floor.y + p.y, z: floor.z + p.z, hx, hy: RAIL / 2, hz }; }, up = floor.hy + RAIL / 2;
  return [at(0, up, floor.hz - BAR, floor.hx, BAR), ...[-1, 1].map((s) => at(s * (floor.hx - BAR), up, -BAR, BAR, floor.hz - BAR))];
}

/** The boxes that a thing is drawn as, without its knobs, bars and leaves. `m`: where it hangs */
export function broad(block: any, is: string, m: Matrix4): Box[] {
  const out: Box[] = [], at = new Vector3(), size = new Vector3(), q = new Quaternion();
  for (const piece of piecesOf(block, is)) if (piece.skin === 'scan' || piece.skin === 'goods') for (const l of piece.laid) {
    const s = [0, 1, 2].map((i) => Math.abs(l.hi[i]! - l.lo[i]!)) as [number, number, number], sides = [...s].sort((u, v) => u - v); if (sides[1]! < BROAD || sides[2]! < LONG) continue;
    at.set((l.lo[0]! + l.hi[0]!) / 2, (l.lo[1]! + l.hi[1]!) / 2, (l.lo[2]! + l.hi[2]!) / 2); const w = m.clone().multiply(l.frame); at.applyMatrix4(w); w.decompose(new Vector3(), q, size);
    if (Math.max(Math.abs(at.x), Math.abs(at.z)) <= 249) out.push({ x: at.x, y: at.y, z: at.z, hx: s[0] * size.x / 2, hy: s[1] * size.y / 2, hz: s[2] * size.z / 2, rot: { x: q.x, y: q.y, z: q.z, w: q.w } });
  }
  return out;
}

/** The boxes of the fronts' balconies and coolers that somebody on foot gets to. `solid`: all that is solid without them. `ways`: the main ways, which stay open. In the room's metres, as the other boxes are. */
export function bodies(city: City, solid: Iterable<Box>, ways: readonly Line[]): { boxes: Box[]; told: Record<string, number> } {
  plainer(); const around = new Around(solid), clear = clearOf(ways), passes = clearOf(ways, NEEDS / 2), told: Record<string, number> = {}, whole: Box[][] = [], tell = (k: string, n = 1): void => { told[k] = (told[k] ?? 0) + n; };
  const list = new room.CityFronts(room.packFronts(city.solids, undefined, new Set(), room.feetOf(city.solids, (b: any): boolean => city.kind(b) === 'wall'))), built = new Set(city.solids.flatMap((b) => (b.paint && hasFronts(city, b) ? [room.nameOf(b)] : [])));
  const shift = new Matrix4();
  for (const cell of list.cells) for (const f of list.in(cell)) {
    if (!built.has(room.keyOf(f))) continue;
    const frame = new Matrix4().makeRotationY(f.turn * Math.PI / 180).setPosition(f.at[0], f.at[1], f.at[2]);
    for (const b of f.bays) {
      const here = { level: 0, deep: .3, out: f.reach, up: b.y, street: !!b.walk, phone: false, wall: { scan: 'plain', tint: [.012, .012, .014] } };
      const one = (is: string, x: number, y: number, draw: (block: any) => void): void => {
        if (!KINDS.has(is)) return; tell(is);
        const block = new room.Block(); draw(block); const m = frame.clone().multiply(shift.makeTranslation(x, y, 0)), own: Box[] = [];
        own.push(...broad(block, is, m)); if (is === 'balcony' && own.length === 1) own.push(...railed(own[0]!));
        // All of it or nothing: a balcony with one side open would catch whoever comes in there.
        if (!own.some((o) => inTheWay(o, around))) return; if (!own.every(is === 'balcony' ? passes : clear)) { tell(`${is} on a main way`); return; } tell(`${is} in the way`); whole.push(own);
      };
      if (b.fill.is === 'balcony') { const [x, y] = room.jointOf(b); one('balcony', x, y, (block) => room.fillerOf(b.fill.is)?.(block, b.fill, b, here)); }
      for (const it of b.hung) one(it.is, b.x + b.wide / 2 + it.x, b.y + it.y, (block) => room.hangerOf(it.is)?.(block, it, b, here));
    }
  }
  // (and none shuts in who stands before it)
  const tris = (l: readonly Box[]): Float32Array => { const g = boxed(l), p = g.getAttribute('position').array, ix = g.index!.array, out = new Float32Array(ix.length * 3); for (let i = 0; i < ix.length; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = p[ix[i]! * 3 + k]!; return out; };
  const old = [...solid].filter((b) => !b.edge && !b.hollow), shut = slits((function* () { for (let i = 0; i < old.length; i += 1000) yield tris(old.slice(i, i + 1000)); })(), whole.map((o) => ({ tris: tris(o) })), told), boxes = whole.flatMap((o, i) => (shut.has(i) ? [] : o)); tell('boxes', boxes.length);
  return { boxes, told };
}
