// Dependency-free polyline / Catmull-Rom helpers shared by bake + runtime.

export type P3 = [number, number, number];

function cr(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/**
 * Sample a Catmull-Rom spline through `pts` (each an N-tuple; all channels are
 * interpolated) into a dense polyline with roughly `step` spacing (measured on
 * the first three channels when present, else the first two).
 */
export function sampleSpline(pts: number[][], step: number, closed = false): number[][] {
  const n = pts.length;
  const dim = pts[0]!.length;
  const out: number[][] = [];
  const get = (i: number): number[] => {
    if (closed) return pts[((i % n) + n) % n]!;
    return pts[i < 0 ? 0 : i >= n ? n - 1 : i]!;
  };
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    let len = 0;
    for (let c = 0; c < Math.min(dim, 3); c++) len += (p2[c]! - p1[c]!) ** 2;
    len = Math.sqrt(len);
    const k = Math.max(1, Math.ceil(len / step));
    for (let j = 0; j < k; j++) {
      const t = j / k;
      const q: number[] = [];
      for (let c = 0; c < dim; c++) q.push(cr(p0[c]!, p1[c]!, p2[c]!, p3[c]!, t));
      out.push(q);
    }
  }
  if (!closed) out.push(pts[n - 1]!.slice());
  return out;
}

/** A polyline with cumulative arc length, for position-by-distance queries. */
export class Path {
  readonly pts: P3[];
  readonly cum: number[] = [];
  readonly length: number;
  readonly closed: boolean;

  constructor(pts: P3[], closed = false) {
    this.pts = pts;
    this.closed = closed;
    let l = 0;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      this.cum.push(l);
      const a = pts[i]!;
      const b = pts[(i + 1) % n]!;
      if (i < n - 1 || closed) l += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    }
    this.length = l;
  }

  static fromControl(ctrl: P3[], step: number, closed = false): Path {
    return new Path(sampleSpline(ctrl, step, closed) as P3[], closed);
  }

  private wrap(s: number): number {
    if (this.closed) {
      s %= this.length;
      if (s < 0) s += this.length;
      return s;
    }
    return s < 0 ? 0 : s > this.length ? this.length : s;
  }

  /** Index of the segment containing arc length s. */
  private seg(s: number): number {
    const cum = this.cum;
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (cum[mid]! <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /** Position at arc length s (wraps when closed). Writes into `out`. */
  at(s: number, out: P3 = [0, 0, 0]): P3 {
    s = this.wrap(s);
    const i = this.seg(s);
    const n = this.pts.length;
    const a = this.pts[i]!;
    const b = this.pts[this.closed ? (i + 1) % n : Math.min(i + 1, n - 1)]!;
    const segLen = (i + 1 < n ? this.cum[i + 1]! : this.length) - this.cum[i]!;
    const t = segLen > 1e-6 ? (s - this.cum[i]!) / segLen : 0;
    out[0] = a[0] + (b[0] - a[0]) * t;
    out[1] = a[1] + (b[1] - a[1]) * t;
    out[2] = a[2] + (b[2] - a[2]) * t;
    return out;
  }

  /** Unit tangent at arc length s. */
  tangent(s: number, out: P3 = [0, 0, 0]): P3 {
    const e = 0.75;
    const a = this.at(s - e);
    const b = this.at(s + e);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const l = Math.hypot(dx, dy, dz) || 1;
    out[0] = dx / l;
    out[1] = dy / l;
    out[2] = dz / l;
    return out;
  }

  /** Nearest point (by XZ distance): returns arc length, lateral distance and path y. */
  nearestXZ(x: number, z: number): { s: number; dist: number; y: number; side: number } {
    const pts = this.pts;
    const n = pts.length;
    const segs = this.closed ? n : n - 1;
    let best = Infinity;
    let bs = 0;
    let by = 0;
    let bside = 1;
    for (let i = 0; i < segs; i++) {
      const a = pts[i]!;
      const b = pts[(i + 1) % n]!;
      const ex = b[0] - a[0];
      const ez = b[2] - a[2];
      const l2 = ex * ex + ez * ez;
      let t = l2 > 0 ? ((x - a[0]) * ex + (z - a[2]) * ez) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = x - (a[0] + ex * t);
      const dz = z - (a[2] + ez * t);
      const d2 = dx * dx + dz * dz;
      if (d2 < best) {
        best = d2;
        const segLen = (i + 1 < n ? this.cum[i + 1]! : this.length) - this.cum[i]!;
        bs = this.cum[i]! + segLen * t;
        by = a[1] + (b[1] - a[1]) * t;
        bside = ex * dz - ez * dx >= 0 ? 1 : -1;
      }
    }
    return { s: bs, dist: Math.sqrt(best), y: by, side: bside };
  }
}
