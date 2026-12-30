// What of a thing that moves can be seen, and from where. The whale carries a garden and the ship a hold full of gear: much of that lies inside or underneath.
import { Vector3 } from 'three';

/** Evenly spread directions, all round. */
export const allRound = (n: number): Vector3[] => Array.from({ length: n }, (_, i) => { const y = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5)); return new Vector3(Math.cos(a) * r, y, Math.sin(a) * r); });

/** For each triangle (nine numbers), from how many of the directions one of four points on it shows. `hides`: the triangles that hide what lies behind them. Leaves
 * and grass don't, so what shows between them counts as seen. `cell`: metres of a dot in the pictures of depth, `slack`: what may lie so far behind the front and still counts. */
export function shows(at: Float32Array, hides: Uint8Array, towards: readonly Vector3[], cell: number, slack: number): Uint16Array {
  const n = at.length / 9, out = new Uint16Array(n), right = new Vector3(), up = new Vector3(), px = new Float32Array(n * 3), py = new Float32Array(n * 3), pz = new Float32Array(n * 3);
  for (const d of towards) {
    right.set(Math.abs(d.y) > .9 ? 1 : 0, Math.abs(d.y) > .9 ? 0 : 1, 0).cross(d).normalize(); up.copy(d).cross(right);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < n * 3; i++) {
      const x = at[i * 3], y = at[i * 3 + 1], z = at[i * 3 + 2], u = (x * right.x + y * right.y + z * right.z) / cell, v = (x * up.x + y * up.y + z * up.z) / cell;
      px[i] = u; py[i] = v; pz[i] = x * d.x + y * d.y + z * d.z; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v;
    }
    const w = Math.ceil(x1 - x0) + 3, h = Math.ceil(y1 - y0) + 3, front = new Float32Array(w * h).fill(-Infinity); x0 -= 1; y0 -= 1;
    for (let t = 0; t < n; t++) {
      if (!hides[t]) continue; const i = t * 3, ax = px[i] - x0, ay = py[i] - y0, bx = px[i + 1] - x0, by = py[i + 1] - y0, cx = px[i + 2] - x0, cy = py[i + 2] - y0, area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(area) < 1e-9) continue;
      const lo = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - .5)), hi = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - .5));
      for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy) - .5)), yy = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - .5)); y <= yy; y++) for (let x = lo; x <= hi; x++) {
        const qx = x + .5, qy = y + .5, a = ((bx - qx) * (cy - qy) - (by - qy) * (cx - qx)) / area, b = ((cx - qx) * (ay - qy) - (cy - qy) * (ax - qx)) / area, c = 1 - a - b; if (a < 0 || b < 0 || c < 0) continue;
        const z = a * pz[i] + b * pz[i + 1] + c * pz[i + 2]; if (z > front[y * w + x]) front[y * w + x] = z;
      }
    }
    // The middle, and three points a little inside the corners.
    for (let t = 0; t < n; t++) {
      const i = t * 3; let seen = false;
      for (let k = 0; k < 4 && !seen; k++) {
        const a = k === 1 ? .8 : k === 0 ? 1 / 3 : .1, b = k === 2 ? .8 : k === 0 ? 1 / 3 : .1, c = 1 - a - b, x = Math.floor(a * px[i] + b * px[i + 1] + c * px[i + 2] - x0), y = Math.floor(a * py[i] + b * py[i + 1] + c * py[i + 2] - y0);
        seen = a * pz[i] + b * pz[i + 1] + c * pz[i + 2] >= front[y * w + x] - slack;
      }
      if (seen) out[t]++;
    }
  }
  return out;
}
