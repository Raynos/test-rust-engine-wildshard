// Which triangles anybody ever sees. The courier wears one layer over the other, and what lies below for good only costs.
import type { Matrix4 } from 'three';
import { Vector3 } from 'three';
import { skin, type HeroSurface } from '@engine2/sdk/hero';

/** From so many sides, in a picture of so many pixels for so many metres. What is no deeper than this counts as seen: seams and thin layers. */
const SIDES = 32, WIDE = 700, METRES = 2.3, DEEP = 0.006;

/** For each triangle of `index`, whether it is seen in one of the `poses` from outside. Triangles that share a corner with a seen one stay too. */
export function seen(surface: HeroSurface, index: Uint32Array, poses: readonly (readonly Matrix4[])[]): Uint8Array {
  const count = index.length / 3, out = new Uint8Array(count), n = surface.paint.length, sx = new Float32Array(n), sy = new Float32Array(n), sz = new Float32Array(n), near = new Float32Array(WIDE * WIDE), zoom = WIDE / METRES, ahead = new Vector3(), right = new Vector3(), up = new Vector3(), p = new Vector3();
  const faces = (t: number): number => { const i = index[t * 3]!, j = index[t * 3 + 1]!, k = index[t * 3 + 2]!; return (sx[j]! - sx[i]!) * (sy[k]! - sy[i]!) - (sx[k]! - sx[i]!) * (sy[j]! - sy[i]!); };
  const look = (at: Float32Array, side: number): void => {
    // Evenly over a ball, and from below as well: she jumps.
    const y = 1 - (2 * side + 1) / SIDES, a = side * 2.399963, r = Math.sqrt(1 - y * y);
    ahead.set(-Math.cos(a) * r, -y, -Math.sin(a) * r);
    right.crossVectors(ahead, up.set(0, 1, 0)).normalize(); up.crossVectors(right, ahead);
    for (let i = 0; i < n; i++) { p.fromArray(at, i * 3); p.y -= 0.95; sx[i] = WIDE / 2 + p.dot(right) * zoom; sy[i] = WIDE / 2 - p.dot(up) * zoom; sz[i] = p.dot(ahead); }
    near.fill(Infinity);
    for (let t = 0; t < count; t++) {
      const area = faces(t);
      if (area >= 0) continue;
      const i = index[t * 3]!, j = index[t * 3 + 1]!, k = index[t * 3 + 2]!, x0 = Math.max(0, Math.ceil(Math.min(sx[i]!, sx[j]!, sx[k]!))), x1 = Math.min(WIDE - 1, Math.max(sx[i]!, sx[j]!, sx[k]!)), y1 = Math.min(WIDE - 1, Math.max(sy[i]!, sy[j]!, sy[k]!));
      for (let y = Math.max(0, Math.ceil(Math.min(sy[i]!, sy[j]!, sy[k]!))); y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const b = ((x - sx[i]!) * (sy[k]! - sy[i]!) - (sx[k]! - sx[i]!) * (y - sy[i]!)) / area, c = ((sx[j]! - sx[i]!) * (y - sy[i]!) - (x - sx[i]!) * (sy[j]! - sy[i]!)) / area;
        if (b < 0 || c < 0 || b + c > 1) continue;
        const z = sz[i]! + b * (sz[j]! - sz[i]!) + c * (sz[k]! - sz[i]!), o = y * WIDE + x;
        if (z < near[o]!) near[o] = z;
      }
    }
    for (let t = 0; t < count; t++) {
      if (out[t] || faces(t) >= 0) continue;
      const i = index[t * 3]!, j = index[t * 3 + 1]!, k = index[t * 3 + 2]!;
      // Its middle, and three places near its corners.
      for (const [a1, b1, c1] of [[1 / 3, 1 / 3, 1 / 3], [0.8, 0.1, 0.1], [0.1, 0.8, 0.1], [0.1, 0.1, 0.8]] as const) {
        const of = (v: Float32Array): number => v[i]! * a1 + v[j]! * b1 + v[k]! * c1, x = Math.round(of(sx)), y = Math.round(of(sy));
        if (x >= 0 && y >= 0 && x < WIDE && y < WIDE && of(sz) < near[y * WIDE + x]! + DEEP) { out[t] = 1; break; }
      }
    }
  };
  for (const bones of poses) { const at = skin(surface, bones).position; for (let side = 0; side < SIDES; side++) look(at, side); }
  const kept = new Uint8Array(n);
  out.forEach((s, t) => { if (s) for (let k = 0; k < 3; k++) kept[index[t * 3 + k]!] = 1; });
  return out.map((s, t) => (s || kept[index[t * 3]!] || kept[index[t * 3 + 1]!] || kept[index[t * 3 + 2]!] ? 1 : 0));
}
