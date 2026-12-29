// Faces of solid boxes that lie wholly inside another solid box: the foot of a post in its floor, the end of a rail in its post. Nobody can touch them, so the file needn't carry them.
import { Quaternion, Vector3 } from 'three';
import type { Box } from './solids.ts';

const CELL = 8, NEAR = .001, THIN = .02;
interface Held { mid: Vector3; half: [number, number, number]; to: Quaternion; back: Quaternion; round: number }
const turned = (b: Box): Quaternion => { const r = b.rot ?? { x: 0, y: Math.sin((b.yaw ?? 0) / 2), z: 0, w: Math.cos((b.yaw ?? 0) / 2) }; return new Quaternion(r.x, r.y, r.z, r.w).normalize(); };

/** By box, the sides nobody can touch, a bit each: 1 and 2 its -x and +x, 4 and 8 its y, 16 and 32 its z. Two faces that lie in one plane and look the same way don't take each other away: the first of the list keeps its own.
 *  A side stays where it is only covered by several boxes together, and at the zone's border, where boxes are cut. */
export function buried(all: readonly Box[]): Map<Box, number> {
  const out = new Map<Box, number>(), held = all.map((b): Held | undefined => { const half = [b.hx, b.hy, b.hz].map((v) => Math.max(THIN, v)) as Held['half'], round = Math.hypot(...half); if (b.hull || b.hollow || Math.max(Math.abs(b.x), Math.abs(b.z)) + round > 250) return; const to = turned(b); return { mid: new Vector3(b.x, b.y, b.z), half, to, back: to.clone().invert(), round }; });
  const cells = new Map<string, number[]>(), over = (h: Held, each: (key: string) => void): void => {   // (as wide as the box really is, turned)
    const e = [0, 0, 0]; for (let k = 0; k < 3; k++) { const a = new Vector3().setComponent(k, h.half[k]!).applyQuaternion(h.to); for (let i = 0; i < 3; i++) e[i]! += Math.abs(a.getComponent(i)); }
    const lo = e.map((v, i) => Math.floor((h.mid.getComponent(i) - v - NEAR) / CELL)), hi = e.map((v, i) => Math.floor((h.mid.getComponent(i) + v + NEAR) / CELL)); for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) each(`${x} ${y} ${z}`); };
  held.forEach((h, i) => h && over(h, (key) => { const c = cells.get(key); if (c) c.push(i); else cells.set(key, [i]); }));
  const c = [new Vector3(), new Vector3(), new Vector3(), new Vector3()], way = new Vector3(), one = new Vector3();
  held.forEach((h, i) => {
    if (!h) return; let gone = 0;
    for (let s = 0; s < 6; s++) {
      const k = s >> 1, sign = s & 1 ? 1 : -1, [u, v] = [(k + 1) % 3, (k + 2) % 3]; c.forEach((p, n) => p.set(0, 0, 0).setComponent(k, sign * h.half[k]!).setComponent(u, (n & 1 ? 1 : -1) * h.half[u]!).setComponent(v, (n & 2 ? 1 : -1) * h.half[v]!).applyQuaternion(h.to).add(h.mid));
      const key = `${Math.floor(c[0]!.x / CELL)} ${Math.floor(c[0]!.y / CELL)} ${Math.floor(c[0]!.z / CELL)}`;
      for (const j of cells.get(key) ?? []) {
        if (j === i) continue; const o = held[j]!; let within = true; const flush = [0, 0, 0, 0, 0, 0];
        for (const p of c) { one.copy(p).sub(o.mid).applyQuaternion(o.back); for (let a = 0; a < 3; a++) { const d = one.getComponent(a); if (Math.abs(d) > o.half[a]! + NEAR) { within = false; break; } if (d > o.half[a]! - NEAR) flush[a * 2 + 1]!++; if (d < NEAR - o.half[a]!) flush[a * 2]!++; } if (!within) break; }
        if (!within) continue; way.set(0, 0, 0).setComponent(k, sign).applyQuaternion(h.to).applyQuaternion(o.back);
        const same = flush.some((n, f) => n === 4 && way.getComponent(f >> 1) * (f & 1 ? 1 : -1) > 0); if (same && j > i) continue;
        gone |= 1 << s; break;
      }
    }
    if (gone) out.set(all[i]!, gone);
  });
  return out;
}
