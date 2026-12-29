// A ribbon of wind as it stands from afar: the room's own line, and where it bends, more points on a rounded way.
// The room's points are about 4 m apart and at the town two of its pieces meet at 45 degrees. Near by sixteen lines cover for each other; from afar two are left, and one sees each corner.
import { BufferAttribute, BufferGeometry } from 'three';

/** One piece for so many degrees of a bend, and at most so many pieces between two points of the room. */
const TURN = 8, MOST = 6;

/** `lines`: for each ribbon the numbers of its left points, one behind the other; the right one is always the next number. */
export function rounded(from: BufferGeometry, lines: number[][]): BufferGeometry {
  const names = Object.keys(from.attributes), at = from.attributes.position!.array, made = names.map((): number[] => []), index: number[] = [];
  let count = 0;
  const middle = (i: number): number[] => [0, 1, 2].map((k) => (at[i * 3 + k]! + at[i * 3 + 3 + k]!) / 2);
  const apart = (a: number[], b: number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  for (const all of lines) {
    // Two points in one place have no direction.
    const line = all.filter((p, i) => i === 0 || apart(middle(p), middle(all[i - 1]!)) > .05); if (line.length < 2) continue;
    const m = line.map(middle), last = line.length - 1;
    const bend = m.map((p, i) => {
      if (i === 0 || i === last) return 0;
      const a = m[i - 1]!, b = m[i + 1]!, dot = p.reduce((s, v, k) => s + (v - a[k]!) * (b[k]! - v), 0);
      return Math.acos(Math.min(1, Math.max(-1, dot / (apart(a, p) * apart(p, b))))) * 180 / Math.PI;
    });
    const put = (i: number, t: number): void => {
      const [i0, i1, i2, i3] = [Math.max(i - 1, 0), i, Math.min(i + 1, last), Math.min(i + 2, last)] as const;
      // Catmull-Rom by the root of the distance: it makes no loops where two short pieces stand beside a long one.
      const step = (a: number, b: number): number => Math.max(Math.sqrt(apart(m[a]!, m[b]!)), 1e-3);
      const t1 = i0 === i1 ? step(i1, i2) : step(i0, i1), t2 = t1 + step(i1, i2), t3 = t2 + (i3 === i2 ? t2 - t1 : step(i2, i3)), x = t1 + (t2 - t1) * t;
      for (const side of [0, 1]) names.forEach((name, n) => {
        const g = from.attributes[name]!, v = (j: number, k: number): number => g.array[(line[j]! + side) * g.itemSize + k]!;
        const got = Array.from({ length: g.itemSize }, (_, k) => {
          const p1 = v(i1, k), p2 = v(i2, k); if (name !== 'position') return p1 + (p2 - p1) * t;
          const p0 = i0 === i1 ? 2 * p1 - p2 : v(i0, k), p3 = i3 === i2 ? 2 * p2 - p1 : v(i3, k);
          const a1 = ((t1 - x) * p0 + x * p1) / t1, a2 = ((t2 - x) * p1 + (x - t1) * p2) / (t2 - t1), a3 = ((t3 - x) * p2 + (x - t2) * p3) / (t3 - t2);
          return ((t2 - x) * (((t2 - x) * a1 + x * a2) / t2) + (x - t1) * (((t3 - x) * a2 + (x - t1) * a3) / (t3 - t1))) / (t2 - t1);
        });
        if (name === 'normal') { const l = Math.hypot(...got) || 1; for (let k = 0; k < 3; k++) got[k]! /= l; }
        made[n]!.push(...got);
      });
      count += 2;
    };
    for (let i = 0; i < last; i++) {
      const pieces = Math.min(MOST, Math.max(1, Math.ceil(Math.max(bend[i]!, bend[i + 1]!) / TURN)));
      for (let k = 0; k < pieces; k++) { put(i, k / pieces); index.push(count - 2, count - 1, count, count - 1, count + 1, count); }
    }
    put(last - 1, 1);
  }
  const out = new BufferGeometry();
  names.forEach((name, n) => out.setAttribute(name, new BufferAttribute(new Float32Array(made[n]!), from.attributes[name]!.itemSize)));
  return out.setIndex(index);
}
