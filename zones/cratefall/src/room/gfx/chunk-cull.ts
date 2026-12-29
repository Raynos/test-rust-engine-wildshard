import * as THREE from 'three';
import type { WallCull } from './wall-cull.ts';

type Indices = Uint16Array | Uint32Array;

// Solid chunks use FrontSide for colour and BackSide for PCF shadows. Group faces
// by position and orientation, then reject a run only if *every* face is away
// from the eye (or towards the light). All tests use the final snapped positions.
// The original LOD order within each run makes a distance cut two binary searches.
const TILE = 8;
const STRIDE = 16;
const PAD = 0.005;

// A draw uploads its range synchronously in renderBufferDirect. Only the GPU
// keeps the three regions between draws. Reuse staging space across meshes.
let scratch16 = new Uint16Array(0), scratch32 = new Uint32Array(0);
function staging(size: number, wide: boolean) {
  const cap = 2 ** Math.ceil(Math.log2(size));
  if (wide) {
    if (size > scratch32.length) scratch32 = new Uint32Array(cap);
    return scratch32.subarray(0, size);
  }
  if (size > scratch16.length) scratch16 = new Uint16Array(cap);
  return scratch16.subarray(0, size);
}

function first(order: Indices, lo: number, hi: number, value: number) {
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (order[mid] < value) lo = mid + 1; else hi = mid;
  }
  return lo;
}

export class ChunkCull {
  readonly index: THREE.BufferAttribute;
  private readonly source: Indices;
  private readonly order: Indices;
  private readonly bounds: Float32Array;
  private readonly offsets: Uint32Array;
  private readonly ranges: Uint32Array;
  private readonly counts = new Uint32Array(3);
  private dirty = 0;
  // Optional refinement for packed solid world cells. The existing bins
  // still decide both the primitive detail and triangle order.
  private readonly faces?: Int8Array;
  private readonly rays?: THREE.Vector3[];
  private readonly packed = new Uint32Array(3);
  private readonly box = new THREE.Box3();
  private readonly center = new THREE.Vector3();
  private tiles: { x: number; z: number; start: number; end: number; cast: number }[] = [];
  private eyeX = NaN;
  private eyeZ = NaN;
  private k = 0;
  private rel = 0;
  private fromSize!: (size: number) => number;
  private toSize!: (size: number) => number;
  private pendingDetail = false;
  private view?: { eye: THREE.Vector3; planes: THREE.Frustum; start: number; end: number; walls?: WallCull; version?: number };

  // Most cells never pass a frustum test. Snapshot the view, even for a
  // shadow-only cell whose first select() receives the light direction.
  detail(eye: THREE.Vector3, k: number, start: (size: number) => number, end: (size: number) => number, rel: number) {
    if (eye.x === this.eyeX && eye.z === this.eyeZ && k === this.k && rel === this.rel &&
        start === this.fromSize && end === this.toSize) return;
    this.eyeX = eye.x; this.eyeZ = eye.z; this.k = k; this.rel = rel;
    this.fromSize = start; this.toSize = end;
    this.pendingDetail = true;
    if (this.view) this.view.start = -1;
  }

  // All faces in a primitive must pass the same cut, even across tile boundaries.
  // Choose the detail for the nearest edge of the tile the primitive belongs to.
  private updateDetail() {
    for (const t of this.tiles) {
      const dx = Math.max(0, Math.abs(t.x - this.eyeX) - TILE / 2);
      const dz = Math.max(0, Math.abs(t.z - this.eyeZ) - TILE / 2);
      const size = Math.sqrt(dx * dx + dz * dz) * this.k;
      t.start = this.fromSize(size) / 3;
      t.end = this.toSize(size) / 3;
      t.cast = this.toSize(size * this.rel) / 3;
    }
    this.pendingDetail = false;
  }

  private readonly flat: number;
  constructor(indices: Indices, pos: Float32Array | Int16Array, grid: THREE.Matrix4 | null, box: THREE.Box3, flat: number, origins?: Float32Array) { this.flat = flat;
    const scale = grid?.elements[0] ?? 1;
    const ox = grid?.elements[12] ?? 0, oy = grid?.elements[13] ?? 0, oz = grid?.elements[14] ?? 0;
    const center = box.getCenter(this.center);
    const ids = new Map<number, number>(), tiles = new Map<number, number>();
    const bins = new Uint32Array(indices.length / 3);
    const planes = origins && indices.length >= 6000 ? new Int8Array(bins.length * 4) : null;
    const bounds: number[] = [], sizes: number[] = [];
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const length = Math.max(Math.abs(nx), Math.abs(ny), Math.abs(nz)) || 1;
      nx /= length; ny /= length; nz /= length;
      const ax = pos[a] * scale + ox, ay = pos[a + 1] * scale + oy, az = pos[a + 2] * scale + oz;
      const bx = pos[b] * scale + ox, by = pos[b + 1] * scale + oy, bz = pos[b + 2] * scale + oz;
      const cx = pos[c] * scale + ox, cy = pos[c + 1] * scale + oy, cz = pos[c + 2] * scale + oz;
      const x = Math.floor((origins ? origins[i / 3 * 2] : (ax + bx + cx) / 3) / TILE);
      const z = Math.floor((origins ? origins[i / 3 * 2 + 1] : (az + bz + cz) / 3) / TILE);
      const axial = Math.abs(nx) + Math.abs(ny) + Math.abs(nz) < 1.02;
      const key = (x * 1024 + z) * 54 + (axial ? 27 : 0) + Math.round(nx) * 9 + Math.round(ny) * 3 + Math.round(nz);
      let id = ids.get(key);
      if (id === undefined) {
        id = ids.size; ids.set(key, id); sizes.push(0);
        let tile = tiles.get(x * 1024 + z);
        if (tile === undefined && origins) {
          tile = this.tiles.length;
          tiles.set(x * 1024 + z, tile);
          this.tiles.push({ x: (x + .5) * TILE, z: (z + .5) * TILE, start: 0, end: Infinity, cast: Infinity });
        }
        bounds.push(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity,
          Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity, -Infinity, (x + 0.5) * TILE, (z + 0.5) * TILE, tile ?? -1);
      }
      bins[i / 3] = id; sizes[id]++;
      const j = id * STRIDE;
      if (planes && length * scale > .002 * (Math.abs(ux) + Math.abs(uy) + Math.abs(uz) + Math.abs(vx) + Math.abs(vy) + Math.abs(vz))) {
        // Signed distance relative to the original bin centre. Round the
        // offset outwards. Leave slivers and overflows as zero (keep).
        const d = Math.ceil(8 * (nx * (bounds[j+13]-ax) + ny * (center.y-ay) + nz * (bounds[j+14]-az)));
        if (Math.abs(d) <= 127) {
          const k = i / 3 * 4;
          planes[k] = Math.round(120 * nx); planes[k+1] = Math.round(120 * ny);
          planes[k+2] = Math.round(120 * nz); planes[k+3] = d;
        }
      }
      bounds[j] = Math.min(bounds[j], ax, bx, cx);
      bounds[j + 1] = Math.min(bounds[j + 1], ay, by, cy);
      bounds[j + 2] = Math.min(bounds[j + 2], az, bz, cz);
      bounds[j + 3] = Math.max(bounds[j + 3], ax, bx, cx);
      bounds[j + 4] = Math.max(bounds[j + 4], ay, by, cy);
      bounds[j + 5] = Math.max(bounds[j + 5], az, bz, cz);
      bounds[j + 6] = Math.min(bounds[j + 6], nx);
      bounds[j + 7] = Math.min(bounds[j + 7], ny);
      bounds[j + 8] = Math.min(bounds[j + 8], nz);
      bounds[j + 9] = Math.max(bounds[j + 9], nx);
      bounds[j + 10] = Math.max(bounds[j + 10], ny);
      bounds[j + 11] = Math.max(bounds[j + 11], nz);
      bounds[j + 12] = Math.max(bounds[j + 12], nx * (bounds[j + 13] - ax) + ny * (center.y - ay) + nz * (bounds[j + 14] - az));
    }
    this.bounds = new Float32Array(bounds);
    this.ranges = new Uint32Array(ids.size * 6);
    const offsets = this.offsets = new Uint32Array(ids.size + 1);
    for (let i = 0; i < ids.size; i++) offsets[i + 1] = offsets[i] + sizes[i];
    const write = offsets.slice();
    this.order = bins.length > 65535 ? new Uint32Array(bins.length) : new Uint16Array(bins.length);
    this.source = indices.slice();
    if (planes) {
      this.faces = new Int8Array(planes.length);
      this.rays = [new THREE.Vector3(Infinity), new THREE.Vector3(Infinity), new THREE.Vector3(Infinity)];
    }
    const input = planes && new Uint32Array(planes.buffer), output = this.faces && new Uint32Array(this.faces.buffer);
    for (let i = 0; i < bins.length; i++) {
      const dest = write[bins[i]]++;
      if (input && output) output[dest] = input[i];
      this.order[dest] = i;
      this.source[3 * dest] = indices[3 * i];
      this.source[3 * dest + 1] = indices[3 * i + 1];
      this.source[3 * dest + 2] = indices[3 * i + 2];
    }
    // Separate regions avoid invalidating colour or the other cascade when just one changes.
    const capacity = indices.length + 2 * (indices.length - flat);
    this.index = new THREE.BufferAttribute(staging(capacity, indices instanceof Uint32Array), 1)
      .setUsage(THREE.DynamicDrawUsage);
  }

  // Reuse exact colour selections across stationary frames. Three mutates
  // frusta in place, and cascade frusta have extra receiver hull tests.
  private sameView(f: THREE.Frustum, eye: THREE.Vector3, start: number, end: number, walls?: WallCull) {
    if (f.intersectsBox !== THREE.Frustum.prototype.intersectsBox) {
      if (this.view) this.view.start = -1;
      return false;
    }
    const v = this.view ??= {eye: new THREE.Vector3(), planes: new THREE.Frustum(), start: -1, end: -1};
    if (v.start === start && v.end === end && v.walls === walls && v.version === walls?.version && v.eye.equals(eye)) {
      let i = 0;
      while (i < 6 && v.planes.planes[i].equals(f.planes[i])) i++;
      if (i === 6) return true;
    }
    v.start = start; v.end = end; v.walls = walls; v.version = walls?.version;
    v.eye.copy(eye); v.planes.copy(f);
    return false;
  }

  /** Pass 0 is perspective colour. For shadows, direction is the light's forward vector. */
  updateRanges(pass: number, f: THREE.Frustum | null, direction: THREE.Vector3, start: number, end: number, walls?: WallCull) {
    if (!pass && f && this.sameView(f, direction, start, end, walls)) return false;
    if (this.pendingDetail) this.updateDetail();
    const b = this.bounds, box = this.box, ranges = this.ranges, offsets = this.offsets, order = this.order;
    const y = direction.y - (pass ? 0 : this.center.y);
    const iy = y < 0 ? 7 : 10;
    const base = pass * (offsets.length - 1) * 2;
    let changed = false, count = 0;
    start /= 3; end /= 3;
    for (let i = 0, j = 0; i < offsets.length - 1; i++, j += STRIDE) {
      const x = direction.x - (pass ? 0 : b[j + 13]), z = direction.z - (pass ? 0 : b[j + 14]);
      const ix = x < 0 ? 6 : 9, iz = z < 0 ? 8 : 11;
      // A negative array property would search the prototype chain for
      // every terrain and horizon run. Only world chunks have detail tiles.
      const tile = this.tiles.length ? this.tiles[b[j + 15]] : undefined;
      const from = tile && !pass ? Math.max(start, tile.start) : start;
      const to = tile ? Math.min(end, pass ? tile.cast : tile.end) : end;
      let lo = offsets[i], hi = offsets[i + 1];
      if (order[lo] >= to || order[hi - 1] < from ||
          b[j + ix] * x + b[j + iy] * y + b[j + iz] * z + (pass ? 0 : b[j + 12]) < -PAD) {
        lo = hi = 0;
      } else {
        box.min.set(b[j] - PAD, b[j + 1] - PAD, b[j + 2] - PAD);
        box.max.set(b[j + 3] + PAD, b[j + 4] + PAD, b[j + 5] + PAD);
        if ((f && !f.intersectsBox(box)) || walls?.hidden(box)) lo = hi = 0;
        else {
          if (order[lo] < from) lo = first(order, lo, hi, from);
          if (order[hi - 1] >= to) hi = first(order, lo, hi, to);
        }
      }
      count += hi - lo;
      const r = base + i * 2;
      if (lo !== ranges[r] || hi !== ranges[r + 1]) {
        ranges[r] = lo; ranges[r + 1] = hi; changed = true;
      }
    }
    this.counts[pass] = count * 3;
    const ray = this.rays?.[pass];
    if (ray && (changed || ray.distanceToSquared(direction) > (pass ? .0001 : .0625))) {
      ray.copy(direction);
      changed = true;
    }
    if (changed) this.dirty |= 1 << pass;
    return changed;
  }

  /** Determine visibility before Three sets up a draw. Staging arrays are
   * shared, so the actual write must stay immediately before submission. */
  prepare(pass: number, f: THREE.Frustum, direction: THREE.Vector3, start: number, end: number, walls?: WallCull) {
    this.updateRanges(pass, f, direction, start, end, walls);
    return this.counts[pass];
  }

  /** A terrain batch can pack several slabs into one index upload. */
  write(pass: number, dest: THREE.BufferAttribute['array'], offset: number) {
    const { source, ranges, offsets } = this;
    const base = pass * (offsets.length - 1) * 2;
    let w = offset;
    for (let r = base, e = base + (offsets.length - 1) * 2; r < e; r += 2) {
      for (let i = ranges[r] * 3, stop = ranges[r + 1] * 3; i < stop; i++) dest[w++] = source[i];
    }
    return w;
  }

  select(pass: number, f: THREE.Frustum, direction: THREE.Vector3, start: number, end: number, walls?: WallCull) {
    this.prepare(pass, f, direction, start, end, walls);
    return this.submit(pass);
  }

  private refine(pass: number, offset: number) {
    const {source, ranges, bounds, offsets} = this;
    const ray = this.rays![pass], planes = this.faces!, dest = this.index.array;
    const start = pass * (offsets.length - 1) * 2;
    const y = ray.y - (pass ? 0 : this.center.y), d = pass ? 0 : 15;
    let w = offset;
    for (let j = 0, r = start, end = start + (offsets.length - 1)*2; r < end; j += STRIDE, r += 2) {
      const lo = ranges[r], hi = ranges[r+1];
      if (lo >= hi) continue;
      const x = ray.x - (pass ? 0 : bounds[j+13]), z = ray.z - (pass ? 0 : bounds[j+14]);
      // Normal components are within .5/120 of the originals. Also
      // include a grazing band and travel since the previous upload
      // (normal length <= sqrt(3), .25 m for colour or .01 for sun).
      const limit = pass ? -8 : -66 - 3 * (Math.abs(x) + Math.abs(y) + Math.abs(z));
      for (let i = lo*3, k = lo*4; i < hi*3; i += 3, k += 4) {
        if (planes[k]*x + planes[k+1]*y + planes[k+2]*z + planes[k+3]*d < limit) continue;
        dest[w++] = source[i]; dest[w++] = source[i+1]; dest[w++] = source[i+2];
      }
    }
    return w;
  }

  submit(pass: number) {
    const bit = 1 << pass;
    if (!(this.dirty & bit)) return this.packed[pass];
    this.dirty &= ~bit;
    const offset = this.start(pass);
    const w = this.faces ? this.refine(pass, offset) : this.write(pass, this.index.array, offset);
    this.packed[pass] = w - offset;
    if (w > offset) {
      this.index.clearUpdateRanges();
      this.index.addUpdateRange(offset, w - offset);
      this.index.needsUpdate = true;
    }
    return this.packed[pass];
  }

  start(pass: number) { return pass === 0 ? 0 : this.source.length + (pass - 1) * (this.source.length - this.flat); }
}
