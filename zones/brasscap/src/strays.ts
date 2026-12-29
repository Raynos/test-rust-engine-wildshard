// Stones and other small things that lie across the zone's edge, with their middle outside it.
import type { BufferGeometry } from 'three';

/** Up to this size, in metres a side, a thing goes as a whole. What is longer (a fence, a flight of steps) is cut at the edge as before. */
const SMALL = 3;
/**
 * Says of a corner whether it belongs to a small thing whose middle is outside. Face by face such a thing left one or two upright faces standing on the
 * line, open behind, too low to be noticed: whoever walked over them caught on them and stood still. A thing is all faces that share corners.
 */
export function strays(g: BufferGeometry, inside: (x: number, z: number) => boolean): (corner: number) => boolean {
  const P = g.attributes.position, I = g.index!.array, up = Array.from({ length: P.count }, (_, i) => i), at = new Map<string, number>();
  const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, mm = (v: number): number => Math.round(v * 500);
  for (let i = 0; i < P.count; i++) { const key = `${mm(P.getX(i))} ${mm(P.getY(i))} ${mm(P.getZ(i))}`, same = at.get(key); if (same === undefined) at.set(key, i); else up[root(i)] = root(same); }
  for (let t = 0; t < I.length; t += 3) for (const k of [1, 2]) up[root(I[t + k])] = root(I[t]);
  const boxes = new Map<number, number[]>();
  for (const i of I) { const r = root(i), b = boxes.get(r) ?? boxes.set(r, [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]).get(r)!; [P.getX(i), P.getY(i), P.getZ(i)].forEach((v, k) => { b[k] = Math.min(b[k], v); b[k + 3] = Math.max(b[k + 3], v); }); }
  const gone = new Set([...boxes].filter(([, b]) => [0, 1, 2].every((k) => b[k + 3] - b[k] <= SMALL) && !inside((b[0] + b[3]) / 2, (b[2] + b[5]) / 2)).map(([r]) => r));
  return (corner) => gone.size > 0 && gone.has(root(corner));
}
