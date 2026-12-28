// Which faces does nobody ever see? Those that lie against or inside a box: the foot of a crate, the end of a beam in a wall, the floor under a floor.
import { Matrix4, Vector3 } from 'three';

/** m: a gap this small is none */
export const TOUCH = .004;
const CELL = 3;
interface Turned { x: number; y: number; z: number; h: readonly [number, number, number]; m: Float64Array; /** m: how much is cut off its edges */ cut: number }
const key = (x: number, y: number, z: number): number => ((x + 512) * 1024 + y + 512) * 1024 + z + 512, cell = (v: number): number => Math.floor(v / CELL);
const holds = (b: Turned, x: number, y: number, z: number, more: number): boolean => { const dx = x - b.x, dy = y - b.y, dz = z - b.z, { m, h } = b; return Math.abs(dx * m[0]! + dy * m[1]! + dz * m[2]!) <= h[0] + more && Math.abs(dx * m[3]! + dy * m[4]! + dz * m[5]!) <= h[1] + more && Math.abs(dx * m[6]! + dy * m[7]! + dz * m[8]!) <= h[2] + more; };

/** Is a place before the slanted strip that takes the place of an edge? A box has nothing there, or it would hide its own strips. */
const before = ({ x: X, y: Y, z: Z, h, m, cut }: Turned, x: number, y: number, z: number): boolean => { const [a, b, c] = [0, 1, 2].map((k) => Math.abs((x - X) * m[k * 3]! + (y - Y) * m[k * 3 + 1]! + (z - Z) * m[k * 3 + 2]!) - h[k]!) as [number, number, number]; return Math.max(a + b, b + c, a + c) > -cut; };

export class Boxes {
  private readonly all: Turned[] = []; private readonly grid = new Map<number, number[]>();
  get count(): number { return this.all.length; }
  /** three ways of length 1 in `m`, half its size in `h` */
  add(x: number, y: number, z: number, h: readonly [number, number, number], m: Float64Array, cut = 0): void {
    const id = this.all.length, r = [0, 1, 2].map((a) => Math.abs(m[a]!) * h[0] + Math.abs(m[3 + a]!) * h[1] + Math.abs(m[6 + a]!) * h[2] + TOUCH); this.all.push({ x, y, z, h, m, cut });
    for (let i = cell(x - r[0]!); i <= cell(x + r[0]!); i++) for (let j = cell(y - r[1]!); j <= cell(y + r[1]!); j++) for (let k = cell(z - r[2]!); k <= cell(z + r[2]!); k++) { const q = key(i, j, k), l = this.grid.get(q); if (l) l.push(id); else this.grid.set(q, [id]); }
  }
  /** a box from `lo` to `hi` in a frame that turns, moves and may stretch. `cut`: how much its own strips take off its edges, 0 without any; whoever forgets it loses the strips */
  framed(frame: Matrix4, lo: readonly number[], hi: readonly number[], cut: number): void {
    let least = 1e9; const e = frame.elements, m = new Float64Array(9), h: [number, number, number] = [0, 0, 0], at = new Vector3((lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2, (lo[2]! + hi[2]!) / 2).applyMatrix4(frame);
    for (let a = 0; a < 3; a++) { const l = Math.hypot(e[a * 4]!, e[a * 4 + 1]!, e[a * 4 + 2]!) || 1; least = Math.min(least, l); for (let k = 0; k < 3; k++) m[a * 3 + k] = e[a * 4 + k]! / l; h[a] = Math.abs(hi[a]! - lo[a]!) / 2 * l; }
    if (Math.min(...h) > .001) this.add(at.x, at.y, at.z, h, m, cut * least);
  }
  /** Does one box hold all corners of this flat face, a little before it? Then it holds the whole of it. (The middle must lie well inside: two faces in one plane would else hide each other.) */
  covers(corners: readonly Vector3[], n: Vector3): boolean {
    let x = 0, y = 0, z = 0; for (const c of corners) { x += c.x; y += c.y; z += c.z; } const e = TOUCH, k = 1 / corners.length; x = x * k + n.x * e; y = y * k + n.y * e; z = z * k + n.z * e;
    for (const o of this.grid.get(key(cell(x), cell(y), cell(z))) ?? []) { const b = this.all[o]!; if (holds(b, x, y, z, 0) && !(b.cut && before(b, x, y, z)) && corners.every((v) => holds(b, v.x + n.x * e, v.y + n.y * e, v.z + n.z * e, e))) return true; }
    return false;
  }
}
/** the three ways of a turn */
export function waysOf(rot?: { x: number; y: number; z: number; w: number } | null): Float64Array {
  const { x, y, z, w } = rot ?? { x: 0, y: 0, z: 0, w: 1 };
  return Float64Array.of(1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y));
}

/** Where two boxes have a face in one plane, one over the other, whoever the room draws last is seen, and that is the one with the higher number. Here nobody is last, so the two would flicker, or the wrong one win: those of the
 *  later box come out by `LIFTS`. The answer: for each box six bits, one for each face that does, by its axis and whether it looks along it (axis * 2 + 1) */
export const LIFTS = .004;
export function later(all: readonly { x: number; y: number; z: number; hx: number; hy: number; hz: number; rot?: { x: number; y: number; z: number; w: number } | null; hull?: unknown; nth?: number }[]): Uint8Array {
  const out = new Uint8Array(all.length), ways = all.map((b) => waysOf(b.rot)), grid = new Map<number, number[]>(), T = .0015;
  all.forEach((b, id) => { if (b.hull) return; const m = ways[id]!, h = [b.hx, b.hy, b.hz], at = [b.x, b.y, b.z], [lo, hi] = [-1, 1].map((s) => at.map((v, a) => cell(v + s * (Math.abs(m[a]!) * h[0]! + Math.abs(m[3 + a]!) * h[1]! + Math.abs(m[6 + a]!) * h[2]! + T)))) as [number[], number[]];
    for (let i = lo[0]!; i <= hi[0]!; i++) for (let j = lo[1]!; j <= hi[1]!; j++) for (let k = lo[2]!; k <= hi[2]!; k++) { const q = key(i, j, k), l = grid.get(q); if (l) l.push(id); else grid.set(q, [id]); } });
  all.forEach((b, id) => { if (b.hull) return; const m = ways[id]!, h = [b.hx, b.hy, b.hz];
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const u = (a + 1) % 3, v = (a + 2) % 3;
      // (its middle, and near its corners: of two that lie over each other one has such a place inside the other, but for a cross)
      for (const [p, q] of [[0, 0], [-.8, -.8], [-.8, .8], [.8, -.8], [.8, .8], [-.95, 0], [.95, 0], [0, -.95], [0, .95]] as const) {
        const d = [0, 1, 2].map((k) => m[a * 3 + k]! * h[a]! * s + m[u * 3 + k]! * h[u]! * p + m[v * 3 + k]! * h[v]! * q), x = b.x + d[0]!, y = b.y + d[1]!, z = b.z + d[2]!;
        for (const o of grid.get(key(cell(x), cell(y), cell(z))) ?? []) { if (o === id) continue; const c = all[o]!, w = ways[o]!, g = [c.hx, c.hy, c.hz], e = [x - c.x, y - c.y, z - c.z], own = [0, 1, 2].map((r) => e[0]! * w[r * 3]! + e[1]! * w[r * 3 + 1]! + e[2]! * w[r * 3 + 2]!);
          for (let r = 0; r < 3; r++) { if (Math.abs(Math.abs(own[r]!) - g[r]!) > T) continue; const same = (m[a * 3]! * w[r * 3]! + m[a * 3 + 1]! * w[r * 3 + 1]! + m[a * 3 + 2]! * w[r * 3 + 2]!) * s * Math.sign(own[r]!); if (same < .9999 || [0, 1, 2].some((k) => k !== r && Math.abs(own[k]!) > g[k]! - .01)) continue;
            if ((c.nth ?? o) > (b.nth ?? id)) out[o]! |= 1 << (r * 2 + (own[r]! > 0 ? 1 : 0)); else out[id]! |= 1 << (a * 2 + (s > 0 ? 1 : 0)); } }
      } } });
  return out;
}
