import * as THREE from 'three';

// Four horizontal 90-degree views, slightly overlapped. Each column keeps
// separate opaque spans so a low parapet can't displace a taller wall.
// Occluders round inward, queries outward. A gap of one column keeps the draw.
const N = 512, SCALE = N / 3, SPANS = 6;
interface Wall { axisX: boolean; plane: number; lo: number; hi: number; bottom: number; top: number; key: number }

/** Shared with freestanding props only for the camera that built it. */
export const wallViews = new WeakMap<THREE.Camera, WallCull>();

/** Opt in only rigid parts or skinned meshes with authored, all-pose spheres. */
export const wallParts = new WeakSet<THREE.Object3D>();

interface Ground { heights: Float32Array; group: THREE.Group }
interface Ridge { axisX: boolean; plane: number; lo: number; hi: number; height: number }

/** Along every second grid edge, both ground LODs use the same endpoints.
 * A contiguous run above a threshold is a conservative lower bound on the
 * entire strip, even where the finer mesh includes intermediate vertices. */
class RidgeCull {
  private readonly strips: Ridge[] = [];
  private readonly width: number;
  private readonly step: number;
  private readonly depth = new Float32Array(4 * N);
  private readonly slope = new Float32Array(4 * N);
  private bottom = Infinity;

  private ground: Ground;
  private half: number;
  constructor(ground: Ground, half: number) { this.ground = ground; this.half = half;
    const h = ground.heights, n = this.width = Math.sqrt(h.length);
    const step = this.step = 2 * half / (n - 1);
    for (const axisX of [true, false]) for (let j = 0; j < n; j += 4) {
      for (let height = 4; height <= 32; height += 4) {
        let start = -1;
        for (let i = 0; i <= n; i++) {
          if (i < n && h[axisX ? i*n+j : j*n+i] >= height) {
            if (start < 0) start = i + (i & 1);
          } else if (start >= 0) {
            const end = (i - 1) & ~1;
            if (end - start >= 4) this.strips.push({axisX, height, plane: j*step-half, lo: start*step-half, hi: end*step-half});
            start = -1;
          }
        }
      }
    }
  }

  get enabled() { return this.ground.group.visible; }

  update(camera: THREE.PerspectiveCamera) {
    this.bottom = Infinity;
    if (!this.ground.group.visible) return;
    // Every rejected ray must start in air AFTER near clipping and then
    // cross the continuous, opaque terrain before reaching the object.
    const e = camera.position, p = camera.projectionMatrix.elements;
    const radius = camera.near * Math.hypot(1, (1+Math.abs(p[8]))/p[0], (1+Math.abs(p[9]))/p[5]);
    const n = this.width, h = this.ground.heights;
    const x0 = Math.floor((e.x-radius+this.half)/this.step) & ~1, x1 = Math.ceil((e.x+radius+this.half)/(2*this.step))*2;
    const z0 = Math.floor((e.z-radius+this.half)/this.step) & ~1, z1 = Math.ceil((e.z+radius+this.half)/(2*this.step))*2;
    if (x0 < 0 || z0 < 0 || x1 >= n || z1 >= n || radius >= 4) return;
    let max = -Infinity;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) max = Math.max(max, h[z*n+x]);
    if (max + .1 >= e.y) return;
    this.bottom = (max + .1 - e.y) / radius;
    this.slope.fill(-Infinity);
    for (const r of this.strips) {
      const delta = r.plane - (r.axisX ? e.x : e.z), d = Math.abs(delta);
      if (d < 5 || d > 300) continue;
      const side = r.axisX ? e.z : e.x;
      const base = (r.axisX ? 0 : 2*N) + (delta < 0 ? N : 0);
      const lo = Math.max(0, Math.ceil(N/2 + (r.lo-side+.12)/d*SCALE));
      const hi = Math.min(N, Math.floor(N/2 + (r.hi-side-.12)/d*SCALE));
      const slope = (r.height-e.y-.15)/d;
      for (let i = base+lo; i < base+hi; i++) if (slope > this.slope[i]) {
        this.slope[i] = slope; this.depth[i] = d;
      }
    }
  }

  blocks(i: number, d: number, bottom: number, top: number) {
    return bottom > this.bottom && this.depth[i]+.1 < d && top < this.slope[i];
  }
}

export class WallCull {
  private readonly walls: Wall[] = [];
  private readonly count = new Uint8Array(4 * N);
  private readonly depth = new Float32Array(4 * N * SPANS);
  private readonly low = new Float32Array(4 * N * SPANS);
  private readonly high = new Float32Array(4 * N * SPANS);
  private readonly eye = new THREE.Vector3();

  private readonly ridges?: RidgeCull;
  private readonly projection = new THREE.Matrix4();
  private detail = NaN;
  private near = NaN;
  private groundVisible = false;
  version = 0;
  constructor(ground?: Ground, half?: number) {
    if (ground && half) this.ridges = new RidgeCull(ground, half);
  }

  /** Accept only complete upright box faces. Both triangles must use the
   * same diagonal, cover all four corners and have the same winding. */
  add(p: number[], indices: number[], start: number, key: number) {
    this.detail = NaN;
    for (let i = start; i < start + 36; i += 6) {
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3, d = indices[i + 4] * 3;
      if (indices[i + 3] !== indices[i + 1] || indices[i + 5] !== indices[i + 2]) continue;
      const axisX = p[a] === p[b] && p[b] === p[c] && p[c] === p[d];
      const n = axisX ? 0 : 2, u = 2 - n;
      if (p[a + n] !== p[b + n] || p[a + n] !== p[c + n] || p[a + n] !== p[d + n]) continue;
      if (p[a + 1] !== p[c + 1] || p[b + 1] !== p[d + 1] || p[a + u] !== p[b + u] || p[c + u] !== p[d + u]) continue;
      const height = p[a + 1] - p[b + 1], width = p[c + u] - p[a + u];
      if (Math.abs(height) < 2 || Math.abs(width) < 3) continue;
      const sign = Math.sign(height * width) * (axisX ? -1 : 1);
      // A +X-facing face blocks a view along -X, and similarly on Z.
      this.walls.push({ axisX, plane: p[a + n], lo: Math.min(p[a + u], p[c + u]), hi: Math.max(p[a + u], p[c + u]),
        bottom: Math.min(p[a + 1], p[b + 1]), top: Math.max(p[a + 1], p[b + 1]), key: key * sign });
    }
  }

  update(camera: THREE.PerspectiveCamera, k: number) {
    // The four views together span all bearings. Only position, lens,
    // ground visibility or a new detail threshold can change their spans.
    const groundVisible = !!this.ridges?.enabled;
    if (this.detail === k && this.near === camera.near && this.eye.equals(camera.position) &&
        this.groundVisible === groundVisible && this.projection.equals(camera.projectionMatrix)) return;
    this.detail = k; this.near = camera.near; this.groundVisible = groundVisible;
    this.projection.copy(camera.projectionMatrix);
    this.version++;
    const eye = this.eye.copy(camera.position);
    this.count.fill(0);
    this.ridges?.update(camera);
    for (const w of this.walls) {
      const delta = w.plane - (w.axisX ? eye.x : eye.z), d = Math.abs(delta);
      // Exclude the lens dissolve, very distant walls and possible LOD cuts.
      if (delta * w.key >= 0 || d < Math.max(3, camera.near + 1) || d > 120 || (d * 2 + 64) * k > Math.abs(w.key)) continue;
      const side = w.axisX ? eye.z : eye.x;
      const base = (w.axisX ? 0 : 2 * N) + (delta < 0 ? N : 0);
      // Inset by more than the coarsest snap error, including at the edge
      // of the view. A small seam between adjacent walls is safe to retain.
      const lo = Math.max(0, Math.ceil(N / 2 + (w.lo - side + .02) / d * SCALE));
      const hi = Math.min(N, Math.floor(N / 2 + (w.hi - side - .02) / d * SCALE));
      const bottom = (w.bottom - eye.y + .02) / d, top = (w.top - eye.y - .02) / d;
      if (Math.abs(bottom) > 6 || Math.abs(top) > 6) continue;
      column: for (let j = base + lo; j < base + hi; j++) {
        const first = j * SPANS, end = first + this.count[j];
        let slot = end;
        for (let i = first; i < end; i++) {
          if (this.depth[i] <= d && this.low[i] <= bottom && this.high[i] >= top) continue column;
          if (d <= this.depth[i] && bottom <= this.low[i] && top >= this.high[i]) slot = i;
        }
        // Dropping an excess occluder can only retain more geometry.
        if (slot === end) {
          if (this.count[j] === SPANS) continue;
          this.count[j]++;
        }
        this.depth[slot] = d; this.low[slot] = bottom; this.high[slot] = top;
      }
    }
  }

  hidden(box: THREE.Box3) {
    const { min, max } = box, e = this.eye;
    const x0 = min.x - e.x, x1 = max.x - e.x, z0 = min.z - e.z, z1 = max.z - e.z;
    const x = Math.max(x0, -x1), z = Math.max(z0, -z1), d = Math.max(x, z);
    if (d < 3) return false;
    const axisX = x > z, far = axisX ? Math.max(x1, -x0) : Math.max(z1, -z0);
    const a = axisX ? z0 : x0, b = axisX ? z1 : x1;
    const lo = Math.floor(N / 2 + a / (a < 0 ? d : far) * SCALE);
    const hi = Math.floor(N / 2 + b / (b > 0 ? d : far) * SCALE);
    if (lo < 0 || hi >= N) return false;
    const base = (axisX ? 0 : 2 * N) + ((axisX ? x1 : z1) < 0 ? N : 0);
    const y0 = min.y - e.y, y1 = max.y - e.y;
    const bottom = y0 / (y0 < 0 ? d : far), top = y1 / (y1 > 0 ? d : far);
    column: for (let j = base + lo; j <= base + hi; j++) {
      if (this.ridges?.blocks(j, d, bottom, top)) continue;
      const first = j * SPANS;
      for (let i = first, end = first + this.count[j]; i < end; i++) {
        if (this.depth[i] + .05 < d && this.low[i] < bottom && this.high[i] > top) continue column;
      }
      return false;
    }
    return true;
  }
}
