type P3 = [number, number, number];

// ---- the Glimmerdeep Line: Railhead -> market line -> drop -> trestle over the Long Drop ->
// banked curve into the rock -> burst into Glimmerdeep high on the wall -> spiral down to its stop.
// Control points at cart-floor height (rail top + 0.45; rail top = floor + 0.2 at grade).
const CART_CTRL: P3[] = [
  [99, -57.35, 11], [86, -57.35, 11], [70, -57.35, 11], [52, -57.35, 11], [36, -57.35, 11], [26, -57.4, 9.6],
  [16, -58.0, 6.2], [7, -60.0, 2], [0, -63.5, -2], [-6, -68.5, -5.5], [-12, -73, -8.5], [-18, -75.5, -11],
  [-26, -76.5, -14], [-34, -77, -17],
  [-38.5, -77.5, -18.2], [-43.5, -78.3, -20], [-47.4, -79.2, -23.5], [-49.6, -80, -28], [-50.2, -80.6, -33],
  [-52, -81.5, -38], [-56, -83, -43], [-62, -85, -47],
  [-70, -88, -48.5], [-79, -91.5, -47.5], [-88, -94.5, -49], [-95, -97, -54], [-98, -99.5, -61], [-96, -101.5, -67],
  [-90, -103, -71], [-84, -103.35, -72],
];

function catmull(ctrl: P3[], step: number): P3[] {
  const out: P3[] = [];
  const n = ctrl.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(n - 1, i + 2)];
    const segs = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]) / step));
    for (let s = 0; s < segs; s++) {
      const t = s / segs, t2 = t * t, t3 = t2 * t;
      const q = [0, 1, 2].map((a) => 0.5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3));
      out.push([q[0], q[1], q[2]]);
    }
  }
  out.push([...ctrl[n - 1]] as P3);
  return out;
}

/** Rail centre-line of the Glimmerdeep Line at cart-floor height, ~1 m spacing, Railhead -> Glimmerdeep. */
export const CART_PATH: [number, number, number][] = catmull(CART_CTRL, 1.0);

export function cartDist(x: number, y: number, z: number): number {
  let best = 1e9;
  for (let i = 0; i < CART_PATH.length; i += 2) { const p = CART_PATH[i]; best = Math.min(best, Math.hypot(p[0] - x, (p[1] - y) * 0.7, p[2] - z)); }
  return best;
}
