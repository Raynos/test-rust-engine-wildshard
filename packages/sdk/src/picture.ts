// A picture of a pack in plain code: sun with shadows, sky light, haze, textures, leaf steps and grown fields, but no
// real shaders. A zone can pass a stand-in for each of its own (`looks`). For checking a zone, not for judging the engine.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { moverMatrix, type RunningMover } from './movers.ts';
import type { Field, Material, Vec3 } from './pack.ts';
import { encodePng } from './png.ts';
import type { OpenPack } from './read.ts';

/** One pixel on its way through a stand-in shader, which may change the colour, glow and normal. */
export interface PixelLook {
  x: number; y: number; z: number; nx: number; ny: number; nz: number; r: number; g: number; b: number; u: number; v: number;
  /** Unit vector from the surface to the eye. */ vx: number; vy: number; vz: number;
  dist: number; sun: number; sky: number; glowR: number; glowG: number; glowB: number;
}
export interface Look { /** Normals stay as they are on back faces, as on leaves. */ keepNormals?: boolean; shade?: (p: PixelLook) => void }
export interface ViewOptions {
  from?: Vec3; to?: Vec3; /** Instead of `to`: which way the camera is turned, as in three.js. */ turn?: readonly [number, number, number, number];
  width?: number; height?: number; /** Up and down. */ degrees?: number; seconds?: number; space?: number;
  /** Times the space's own, for dark zones. */ exposure?: number;
  /** By the name of a material or of its shader. */ looks?: Record<string, Look>; sky?: (x: number, y: number, z: number) => Vec3; shadows?: boolean;
  /** Pictures side by side in each direction that are averaged for one pixel. */ smooth?: number;
}
interface Shape { pos: Float32Array; nrm: Float32Array; col: Float32Array | null; uv: Float32Array | null; idx: Uint32Array; mid: Vec3; radius: number }
type Mips = { w: number; h: number; data: Float32Array }[];
interface Paint { m: Material; look: Look | undefined; mips: Mips | null; repeat: boolean; color: Vec3; glow: Vec3; vertex: boolean }

const S = 15, NEAR = 0.05;       // numbers a corner: view x y z, world x y z, normal, colour rgba, uv
const linear = (b: number): number => (b <= 10.31475 ? b / 3294.6 : ((b / 255 + 0.055) / 1.055) ** 2.4);
const pcg = (v: number): number => { const s = (Math.imul(v, 747796405) + 2891336453) >>> 0, w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0; return ((w >>> 22) ^ w) >>> 0; };

export function drawPicture(open: OpenPack, options: ViewOptions = {}): Buffer {
  const { pack } = open, b = pack.zone.bounds, ss = options.smooth ?? 2, W = options.width ?? 960, H = options.height ?? 540, w = W * ss, h = H * ss, seconds = options.seconds ?? 0;
  const middle: Vec3 = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], size = Math.max(b[3] - b[0], b[5] - b[2], 1);
  const from = new Vector3(...(options.from ?? [middle[0] + size * 0.45, middle[1] + size * 0.45, middle[2] + size * 0.6])), to = new Vector3(...(options.to ?? middle));
  const pose = options.turn ? new Matrix4().makeRotationFromQuaternion(new Quaternion(...options.turn)).setPosition(from) : new Matrix4().lookAt(from, to, new Vector3(0, 1, 0)).setPosition(from);
  const camera = pose.clone().invert().elements, focal = h / 2 / Math.tan((((options.degrees ?? 60) / 2) * Math.PI) / 180), eye = [from.x, from.y, from.z], movers: RunningMover[] = pack.movers.map((m) => ({ ...m, keys: open.f32(m.keys, 8) }));
  const space = pack.spaces[options.space ?? 0], far = eye.some((v, k) => v < b[k] - size || v > b[k + 3] + size);

  // ---- what there is to draw ----
  const shapes = new Map<string, Shape>();
  const shape = (index: number, step = 0): Shape => {
    const key = `${index}/${step}`;
    let s = shapes.get(key);
    if (s) return s;
    const m = pack.meshes[index];
    if (step > 0) {
      const whole = shape(index), { each, steps } = m.leaves!, [keep, scale] = steps[step], count = keep * each * 3, pos = whole.pos.slice();
      for (let l = 0; l < keep; l++) {
        const mine = [...new Set(whole.idx.subarray(l * each * 3, (l + 1) * each * 3))];
        for (let k = 0; k < 3; k++) { let mid = 0; for (const i of mine) mid += whole.pos[i * 3 + k] / mine.length; for (const i of mine) pos[i * 3 + k] = mid + (whole.pos[i * 3 + k] - mid) * scale; }
      }
      // Only the points in use, so a far tree is cheap.
      const place = new Map<number, number>(), idx = Uint32Array.from(whole.idx.subarray(0, count), (i) => { let at = place.get(i); if (at === undefined) place.set(i, at = place.size); return at; }), used = [...place.keys()];
      const pick = (a: Float32Array | null, n: number): Float32Array | null => (a ? Float32Array.from({ length: used.length * n }, (_, q) => a[used[Math.floor(q / n)] * n + (q % n)]) : null);
      s = { ...whole, pos: pick(pos, 3)!, nrm: pick(whole.nrm, 3)!, col: pick(whole.col, 4), uv: pick(whole.uv, 2), idx };
    } else {
      const pos = open.f32(m.pos, 3), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < pos.length; i++) { low[i % 3] = Math.min(low[i % 3], pos[i]); high[i % 3] = Math.max(high[i % 3], pos[i]); }
      const idx = open.u32(m.idx), mid = low.map((v, k) => (v + high[k]) / 2) as Vec3;
      s = { pos, nrm: m.nrm ? open.f32(m.nrm, 3) : new Float32Array(pos.length), col: m.col ? open.f32(m.col, 4) : null, uv: m.uv ? open.f32(m.uv, 2) : null, idx, mid, radius: Math.hypot(...low.map((v, k) => (high[k] - v) / 2)) };
    }
    shapes.set(key, s);
    return s;
  };
  const mipsOf = new Map<number, Mips>();
  const mips = (index: number): Mips => {
    let list = mipsOf.get(index);
    if (list) return list;
    const t = pack.textures[index], bytes = open.u8(t.rgba, 4), first = new Float32Array(t.w * t.h * 4);
    for (let i = 0; i < first.length; i++) first[i] = t.srgb && i % 4 !== 3 ? linear(bytes[i]) : bytes[i] / 255;
    list = [{ w: t.w, h: t.h, data: first }];
    for (let last = list[0]!; last.w > 4 && last.h > 4; last = list[list.length - 1]!) {
      const nw = last.w >> 1, nh = last.h >> 1, data = new Float32Array(nw * nh * 4);
      for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) for (let k = 0; k < 4; k++) data[(y * nw + x) * 4 + k] = (last.data[(y * 2 * last.w + x * 2) * 4 + k] + last.data[(y * 2 * last.w + x * 2 + 1) * 4 + k] + last.data[((y * 2 + 1) * last.w + x * 2) * 4 + k] + last.data[((y * 2 + 1) * last.w + x * 2 + 1) * 4 + k]) / 4;
      list.push({ w: nw, h: nh, data });
    }
    mipsOf.set(index, list);
    return list;
  };
  const paints: Paint[] = pack.materials.map((m) => {
    const map = m.standard ? m.standard.map : m.surface!.textures.find((t) => pack.textures[t].srgb), shader = m.surface ? pack.shaders[m.surface.shader].name : '';
    return { m, look: options.looks?.[m.name] ?? options.looks?.[shader], mips: map === undefined ? null : mips(map), repeat: map !== undefined && pack.textures[map].wrap === 'repeat', color: m.standard?.color ?? (map === undefined ? [0.75, 0.75, 0.75] : [1, 1, 1]), glow: m.standard?.emissive ?? [0, 0, 0], vertex: m.standard ? m.standard.vertexColor : true };
  });

  // ---- one triangle at a time, onto a target ----
  const depth = new Float32Array(w * h).fill(Infinity), kind = new Int16Array(w * h).fill(-1), nrm = new Float32Array(w * h * 3), rgb = new Float32Array(w * h * 3), uvs = new Float32Array(w * h * 2);
  let V = new Float64Array(S * 4096);
  const spare = new Float64Array(S * 8), sun = space.sun, sunMap = sun && options.shadows !== false ? new Flat(sun.dir, b, 4096) : null, skyMap = options.shadows !== false ? new Flat([0, 1, 0], b, 1024) : null;
  const light = new Float32Array(w * h * 3);
  let blend: ((at: number, p: Float64Array, z: number, alpha: number) => void) | null = null;
  const q = new Float64Array(S);

  function raster(P: Float64Array, a: number, bb: number, c: number, paint: number, two: boolean, keep: boolean, lod: number): void {
    const za = 1 / P[a + 2], zb = 1 / P[bb + 2], zc = 1 / P[c + 2], ax = w / 2 + P[a] * focal * za, ay = h / 2 - P[a + 1] * focal * za, bx = w / 2 + P[bb] * focal * zb, by = h / 2 - P[bb + 1] * focal * zb, cx = w / 2 + P[c] * focal * zc, cy = h / 2 - P[c + 1] * focal * zc;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (area === 0 || (area > 0 && !two)) return;                      // y runs down, so front faces are negative
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    if (x1 < x0 || y1 < y0) return;
    const p = paints[paint], flip = area > 0 && !keep ? -1 : 1, inv = 1 / area;
    let map: Mips[number] | null = null;
    if (p.mips) {
      const du = Math.abs((P[bb + 13] - P[a + 13]) * (P[c + 14] - P[a + 14]) - (P[c + 13] - P[a + 13]) * (P[bb + 14] - P[a + 14])) * p.mips[0].w * p.mips[0].h;
      map = p.mips[Math.min(p.mips.length - 1, Math.max(0, Math.round(0.5 * Math.log2(Math.max(1e-9, du / Math.abs(area))) + lod)))];
    }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5, e0 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) * inv, e1 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) * inv, e2 = 1 - e0 - e1;
      if (e0 < 0 || e1 < 0 || e2 < 0) continue;
      const iz = e0 * za + e1 * zb + e2 * zc, z = 1 / iz, at = y * w + x;
      if (z >= depth[at]) continue;
      const k0 = e0 * za * z, k1 = e1 * zb * z, k2 = e2 * zc * z;
      for (let k = 6; k < S; k++) q[k] = P[a + k] * k0 + P[bb + k] * k1 + P[c + k] * k2;
      let r = q[9], g = q[10], bl = q[11], alpha = q[12];
      if (map) {
        let u = q[13], v = q[14];
        if (p.repeat) { u -= Math.floor(u); v -= Math.floor(v); }
        const fx = Math.min(map.w - 1, Math.max(0, u * map.w - 0.5)), fy = Math.min(map.h - 1, Math.max(0, v * map.h - 0.5)), ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, jx = Math.min(map.w - 1, ix + 1), jy = Math.min(map.h - 1, iy + 1), D = map.data;
        const s = (k: number): number => (D[(iy * map.w + ix) * 4 + k] * (1 - tx) + D[(iy * map.w + jx) * 4 + k] * tx) * (1 - ty) + (D[(jy * map.w + ix) * 4 + k] * (1 - tx) + D[(jy * map.w + jx) * 4 + k] * tx) * ty;
        r *= s(0); g *= s(1); bl *= s(2); if (p.m.alpha !== 'opaque') alpha *= s(3);
      }
      if (p.m.alpha === 'mask' && alpha < (p.m.cutoff ?? 0.5)) continue;
      const nl = flip / (Math.hypot(q[6], q[7], q[8]) || 1);
      if (blend) { q[6] *= nl; q[7] *= nl; q[8] *= nl; q[9] = r; q[10] = g; q[11] = bl; kindNow = paint; blend(at, q, z, alpha); continue; }
      depth[at] = z; kind[at] = paint;
      nrm[at * 3] = q[6] * nl; nrm[at * 3 + 1] = q[7] * nl; nrm[at * 3 + 2] = q[8] * nl; rgb[at * 3] = r; rgb[at * 3 + 1] = g; rgb[at * 3 + 2] = bl; uvs[at * 2] = q[13]; uvs[at * 2 + 1] = q[14];
    }
  }
  let kindNow = 0;
  function triangle(a: number, bb: number, c: number, paint: number, two: boolean, keep: boolean): void {
    const ina = V[a + 2] > NEAR, inb = V[bb + 2] > NEAR, inc = V[c + 2] > NEAR;
    if (ina && inb && inc) { raster(V, a, bb, c, paint, two, keep, 0); return; }
    if (!ina && !inb && !inc) return;
    let n = 0;
    const ring = [a, bb, c];
    for (let i = 0; i < 3; i++) {
      const p = ring[i], o = ring[(i + 1) % 3], pin = V[p + 2] > NEAR, oin = V[o + 2] > NEAR;
      if (pin) { for (let k = 0; k < S; k++) spare[n * S + k] = V[p + k]; n++; }
      if (pin !== oin) { const t = (NEAR * 1.001 - V[p + 2]) / (V[o + 2] - V[p + 2]); for (let k = 0; k < S; k++) spare[n * S + k] = V[p + k] + (V[o + k] - V[p + k]) * t; n++; }
    }
    for (let i = 2; i < n; i++) raster(spare, 0, (i - 1) * S, i * S, paint, two, keep, 0);
  }
  /** One copy of a shape. `m` is 3 x 4, row major. */
  function copy(s: Shape, m: ArrayLike<number>, o: number, tr: number, tg: number, tb: number, ta: number, paint: number, wide = 1): void {
    const p = paints[paint], n = s.pos.length / 3, base = p.color, two = p.m.side === 'double', keep = p.look?.keepNormals ?? false;
    if (V.length < n * S) V = new Float64Array(n * S * 2);
    for (let i = 0; i < n; i++) {
      const x = s.pos[i * 3] * wide, y = s.pos[i * 3 + 1], z = s.pos[i * 3 + 2] * wide, X = m[o] * x + m[o + 1] * y + m[o + 2] * z + m[o + 3], Y = m[o + 4] * x + m[o + 5] * y + m[o + 6] * z + m[o + 7], Z = m[o + 8] * x + m[o + 9] * y + m[o + 10] * z + m[o + 11], at = i * S;
      V[at] = camera[0] * X + camera[4] * Y + camera[8] * Z + camera[12]; V[at + 1] = camera[1] * X + camera[5] * Y + camera[9] * Z + camera[13]; V[at + 2] = -(camera[2] * X + camera[6] * Y + camera[10] * Z + camera[14]);
      V[at + 3] = X; V[at + 4] = Y; V[at + 5] = Z;
      const nx = s.nrm[i * 3], ny = s.nrm[i * 3 + 1], nz = s.nrm[i * 3 + 2];
      V[at + 6] = m[o] * nx + m[o + 1] * ny + m[o + 2] * nz; V[at + 7] = m[o + 4] * nx + m[o + 5] * ny + m[o + 6] * nz; V[at + 8] = m[o + 8] * nx + m[o + 9] * ny + m[o + 10] * nz;
      const c = p.vertex && s.col ? s.col : null;
      V[at + 9] = base[0] * tr * (c ? c[i * 4] : 1); V[at + 10] = base[1] * tg * (c ? c[i * 4 + 1] : 1); V[at + 11] = base[2] * tb * (c ? c[i * 4 + 2] : 1); V[at + 12] = ta * (c ? c[i * 4 + 3] : 1);
      V[at + 13] = s.uv ? s.uv[i * 2] : 0; V[at + 14] = s.uv ? s.uv[i * 2 + 1] : 0;
    }
    for (let t = 0; t < s.idx.length; t += 3) triangle(s.idx[t] * S, s.idx[t + 1] * S, s.idx[t + 2] * S, paint, two, keep);
  }
  const placed = pack.instances.map((g) => {
    const xf = open.f32(g.xf, 12);
    if (g.mover !== undefined) {
      const move = moverMatrix(movers, g.mover, seconds), one = new Matrix4();
      for (let k = 0; k < xf.length; k += 12) { const x = xf.subarray(k, k + 12), e = one.set(x[0], x[1], x[2], x[3], x[4], x[5], x[6], x[7], x[8], x[9], x[10], x[11], 0, 0, 0, 1).premultiply(move).elements; xf.set([e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]], k); }
    }
    return { g, xf, tint: g.tint ? open.f32(g.tint, 4) : null, clear: ['blend', 'add'].includes(pack.materials[g.material].alpha) };
  });

  // ---- shadows from the sun, and a soft one from straight above ----
  for (const map of [sunMap, skyMap]) if (map) for (const { g, xf, clear } of placed) {
    if (clear || pack.materials[g.material].standard?.emissive.some((v) => v > 1)) continue;
    const steps = pack.meshes[g.mesh].leaves?.steps, step = steps ? Math.max(0, steps.findIndex(([keep]) => keep < 1500)) : 0, s = shape(g.mesh, step);
    for (let k = 0; k < xf.length; k += 12) map.draw(s, xf, k);
  }

  // ---- everything solid, then plants ----
  const inView = (s: Shape, m: ArrayLike<number>, o: number, scale: number): number => {
    const [x, y, z] = s.mid, X = m[o] * x + m[o + 1] * y + m[o + 2] * z + m[o + 3], Y = m[o + 4] * x + m[o + 5] * y + m[o + 6] * z + m[o + 7], Z = m[o + 8] * x + m[o + 9] * y + m[o + 10] * z + m[o + 11], r = s.radius * scale;
    const cx = camera[0] * X + camera[4] * Y + camera[8] * Z + camera[12], cy = camera[1] * X + camera[5] * Y + camera[9] * Z + camera[13], cz = -(camera[2] * X + camera[6] * Y + camera[10] * Z + camera[14]);
    if (cz + r < NEAR) return -1;
    const sx = Math.hypot(1, w / 2 / focal), sy = Math.hypot(1, h / 2 / focal);
    if (Math.abs(cx) > (cz * w) / 2 / focal + r * sx || Math.abs(cy) > (cz * h) / 2 / focal + r * sy) return -1;
    return Math.max(NEAR, Math.hypot(cx, cy, cz) - r);
  };
  const drawAll = (clear: boolean): void => {
    for (const p of placed) {
      if (p.clear !== clear) continue;
      const { g, xf, tint } = p, leaves = pack.meshes[g.mesh].leaves, whole = shape(g.mesh), leaf = leaves ? Math.sqrt(leafArea(whole, leaves.each)) : 0;
      for (let k = 0; k < g.xf.n; k++) {
        const o = k * 12, scale = Math.max(Math.hypot(xf[o], xf[o + 4], xf[o + 8]), Math.hypot(xf[o + 1], xf[o + 5], xf[o + 9]), Math.hypot(xf[o + 2], xf[o + 6], xf[o + 10])), d = inView(whole, xf, o, scale);
        if (d < 0) continue;
        // The coarsest leaves that are still only a few samples wide.
        let step = 0;
        if (leaves) while (step + 1 < leaves.steps.length && ((leaf * leaves.steps[step + 1][1] * scale) / d) * focal < 3.5 * ss) step++;
        copy(shape(g.mesh, step), xf, o, tint ? tint[k * 4] : 1, tint ? tint[k * 4 + 1] : 1, tint ? tint[k * 4 + 2] : 1, tint ? tint[k * 4 + 3] : 1, g.material);
      }
    }
  };
  drawAll(false);
  pack.fields.forEach((f, i) => grow(f, i));

  /** Plants near the camera, by the rule in the contract: a fixed list in every 8 m tile, thinned by rank. Not the engine's own hash. */
  function grow(f: Field, number: number): void {
    const height = open.f32(f.height, 1), density = open.u8(f.density, 1), tint = f.tint ? open.u8(f.tint, 4) : null, tall = f.tall ? open.u8(f.tall, 1) : null, list = f.meshes.map((m) => shape(m)), m = new Float64Array(12);
    const read = (a: ArrayLike<number>, n: number, k: number, x: number, z: number): number => { const i = Math.min(f.w - 2, Math.floor(x)), j = Math.min(f.h - 2, Math.floor(z)), u = x - i, v = z - j, at = (I: number, J: number): number => a[(J * f.w + I) * n + k]; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
    const each = Math.round(f.perM2 * 64), reach = f.reach, t0x = Math.floor(Math.max(f.origin[0], eye[0] - reach) / 8), t1x = Math.floor(Math.min(f.origin[0] + (f.w - 1) * f.step, eye[0] + reach) / 8), t0z = Math.floor(Math.max(f.origin[1], eye[2] - reach) / 8), t1z = Math.floor(Math.min(f.origin[1] + (f.h - 1) * f.step, eye[2] + reach) / 8);
    const tile: Shape = { pos: list[0].pos, nrm: list[0].nrm, col: null, uv: null, idx: list[0].idx, mid: [0, 0, 0], radius: 7 };
    for (let tz = t0z; tz <= t1z; tz++) for (let tx = t0x; tx <= t1x; tx++) {
      const mx = tx * 8 + 4, mz = tz * 8 + 4, gx = Math.min(f.w - 1, Math.max(0, (mx - f.origin[0]) / f.step)), gz = Math.min(f.h - 1, Math.max(0, (mz - f.origin[1]) / f.step)), my = read(height, 1, 0, gx, gz);
      const near = inView(tile, [1, 0, 0, mx, 0, 1, 0, my, 0, 0, 1, mz], 0, 1.3);
      if (near < 0 || near > reach) continue;
      const most = Math.min(1, near <= reach / 8 ? 1 : (reach / 8 / near) ** 1.5 * 1.25 + 0.02);
      for (let i = 0; i < each; i++) {
        let hash = pcg((pack.zone.seed * 31 + number * 7919 + tx * 1973 + tz * 9277 + i * 26699) | 0);
        const roll = (): number => (hash = pcg(hash)) / 4294967296, rank = roll();
        if (rank > most) continue;
        const x = tx * 8 + roll() * 8, z = tz * 8 + roll() * 8, u = (x - f.origin[0]) / f.step, v = (z - f.origin[1]) / f.step;
        if (u < 0 || v < 0 || u > f.w - 1 || v > f.h - 1 || roll() * 255 >= read(density, 1, 0, u, v)) continue;
        const y = read(height, 1, 0, u, v), d = Math.hypot(x - eye[0], y - eye[1], z - eye[2]);
        // Up to reach / 8 all stand; then fewer, and the rest wider.
        const stay = d <= reach / 8 ? 1 : (reach / 8 / d) ** 1.5 * Math.min(1, (reach - d) / (reach * 0.2));
        if (rank > stay) continue;
        const shrink = Math.min(1, (stay - rank) / (0.2 * stay)), wide = Math.min(3, Math.sqrt(1 / Math.max(0.05, stay)));
        const s = list[Math.floor(roll() * list.length)], share = tall ? read(tall, 1, 0, u, v) / 255 : roll(), big = (f.size[0] + (f.size[1] - f.size[0]) * share) * shrink, turn = roll() * 6.2832, c = Math.cos(turn) * big, n = Math.sin(turn) * big;
        m[0] = c; m[2] = n; m[3] = x; m[5] = big; m[7] = y; m[8] = -n; m[10] = c; m[11] = z;
        copy(s, m, 0, tint ? read(tint, 4, 0, u, v) / 255 : 1, tint ? read(tint, 4, 1, u, v) / 255 : 1, tint ? read(tint, 4, 2, u, v) / 255 : 1, 1, f.material, wide);
      }
    }
  }

  // ---- light ----
  const lamps = pack.lights.filter((l) => l.space === (options.space ?? 0)).map((l) => { const p = new Vector3(...l.pos); if (l.mover !== undefined) p.applyMatrix4(moverMatrix(movers, l.mover, seconds)); return { p, r: l.range, c: l.color.map((v) => v * (l.live === undefined ? 1 : pack.live[l.live].value)) }; });
  const P: PixelLook = { x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, r: 0, g: 0, b: 0, u: 0, v: 0, vx: 0, vy: 0, vz: 0, dist: 0, sun: 1, sky: 1, glowR: 0, glowG: 0, glowB: 0 }, lit = new Float64Array(3), E = pose.elements, air = space.fog;
  const shade = (at: number, z: number, paint: number, nx: number, ny: number, nz: number, r: number, g: number, bl: number, u: number, v: number): void => {
    const px = at % w, py = Math.floor(at / w), cx = ((px + 0.5 - w / 2) / focal) * z, cy = ((h / 2 - py - 0.5) / focal) * z, dx = E[0] * cx + E[4] * cy - E[8] * z, dy = E[1] * cx + E[5] * cy - E[9] * z, dz = E[2] * cx + E[6] * cy - E[10] * z;
    const p = paints[paint], dist = Math.hypot(dx, dy, dz);
    P.x = eye[0] + dx; P.y = eye[1] + dy; P.z = eye[2] + dz; P.nx = nx; P.ny = ny; P.nz = nz; P.r = r; P.g = g; P.b = bl; P.u = u; P.v = v; P.vx = -dx / dist; P.vy = -dy / dist; P.vz = -dz / dist; P.dist = dist;
    P.sun = sunMap ? sunMap.soft(P.x + nx * 0.12, P.y + ny * 0.12, P.z + nz * 0.12, 1, 0.15, at) : 1; P.sky = skyMap ? 0.3 + 0.7 * skyMap.soft(P.x, P.y + 0.3, P.z, 6, 0.6, at) : 1;
    P.glowR = p.glow[0]; P.glowG = p.glow[1]; P.glowB = p.glow[2];
    p.look?.shade?.(P);
    const dot = sun ? Math.max(0, P.nx * sun.dir[0] + P.ny * sun.dir[1] + P.nz * sun.dir[2]) * P.sun : 0, up = P.ny * 0.5 + 0.5;
    let fog = far && air.density > 0.001 ? 0 : 1 - Math.exp(-((air.density * Math.max(0, dist - air.start)) ** 2));
    if (p.m.fog === false) fog = 0;
    if (air.low && p.m.fog !== false) { const a = P.y / air.low.height, e = eye[1] / air.low.height, k = a - e; fog = 1 - (1 - fog) * Math.exp(-air.low.density * dist * (Math.abs(k) < 1e-4 ? Math.exp(-a) : (Math.exp(-e) - Math.exp(-a)) / k)); }
    fog = Math.min(fog, air.most ?? 1);
    const colour = [P.r, P.g, P.b], glow = [P.glowR, P.glowG, P.glowB];
    for (let k = 0; k < 3; k++) {
      let e = (sun?.color[k] ?? 0) * dot + (space.ambient.down[k] + (space.ambient.up[k] - space.ambient.down[k]) * up) * P.sky;
      for (const l of lamps) { const lx = l.p.x - P.x, ly = l.p.y - P.y, lz = l.p.z - P.z, d = Math.hypot(lx, ly, lz); if (d < l.r) e += (l.c[k] / Math.max(0.01, d * d)) * (1 - (d / l.r) ** 4) ** 2 * Math.max(0, (lx * P.nx + ly * P.ny + lz * P.nz) / d); }
      lit[k] = ((colour[k] * e) / Math.PI + glow[k]) * (1 - fog) + air.color[k] * fog;
    }
  };
  const S3 = space.sky, plain = (_x: number, y: number): Vec3 => { const up = 1 - (1 - Math.min(1, Math.max(0, y))) ** 3, down = 1 - (1 - Math.min(1, Math.max(0, -y))) ** 6; return S3.horizon.map((v, k) => (v + (S3.zenith[k] - v) * up) * (1 - down) + S3.ground[k] * down) as Vec3; }, skyAt = options.sky ?? plain;
  for (let at = 0; at < w * h; at++) {
    if (kind[at] < 0) {
      const px = ((at % w) + 0.5 - w / 2) / focal, py = (h / 2 - Math.floor(at / w) - 0.5) / focal, dx = E[0] * px + E[4] * py - E[8], dy = E[1] * px + E[5] * py - E[9], dz = E[2] * px + E[6] * py - E[10], l = Math.hypot(dx, dy, dz);
      light.set(skyAt(dx / l, dy / l, dz / l), at * 3);
      continue;
    }
    shade(at, depth[at], kind[at], nrm[at * 3], nrm[at * 3 + 1], nrm[at * 3 + 2], rgb[at * 3], rgb[at * 3 + 1], rgb[at * 3 + 2], uvs[at * 2], uvs[at * 2 + 1]);
    light.set(lit, at * 3);
  }
  blend = (at, p, z, alpha) => {
    shade(at, z, kindNow, p[6], p[7], p[8], p[9], p[10], p[11], p[13], p[14]);
    const m = paints[kindNow].m, a = alpha * (m.surface ? 0.5 : 1);
    for (let k = 0; k < 3; k++) light[at * 3 + k] = m.alpha === 'add' ? light[at * 3 + k] + lit[k] * a : light[at * 3 + k] * (1 - a) + lit[k] * a;
  };
  drawAll(true);

  // ---- to the screen, with the engine's own curve ----
  const pixels = new Uint8Array(W * H * 4), exposure = space.exposure * (options.exposure ?? 1), A = [0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777], B = [1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const out = [0, 0, 0];
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const at = ((y * ss + j) * w + x * ss + i) * 3, c = [0, 1, 2].map((k) => Math.min(40, (light[at + k] * exposure) / 0.6)), v = [0, 3, 6].map((r) => { const q1 = A[r] * c[0] + A[r + 1] * c[1] + A[r + 2] * c[2]; return (q1 * (q1 + 0.0245786) - 0.000090537) / (q1 * (0.983729 * q1 + 0.432951) + 0.238081); });
      for (let k = 0; k < 3; k++) out[k] += Math.min(1, Math.max(0, B[k * 3] * v[0] + B[k * 3 + 1] * v[1] + B[k * 3 + 2] * v[2])) / (ss * ss);
    }
    for (let k = 0; k < 3; k++) pixels[(y * W + x) * 4 + k] = Math.round(255 * (out[k] <= 0.0031308 ? 12.92 * out[k] : 1.055 * out[k] ** (1 / 2.4) - 0.055));
    pixels[(y * W + x) * 4 + 3] = 255;
  }
  return encodePng({ data: pixels, width: W, height: H });
}

function leafArea(s: Shape, each: number): number {
  let sum = 0;
  const n = Math.min(200, s.idx.length / 3 / each);
  for (let t = 0; t < n * each; t++) { const [a, b, c] = [0, 1, 2].map((k) => s.idx[t * 3 + k] * 3), u = [0, 1, 2].map((k) => s.pos[b + k] - s.pos[a + k]), v = [0, 1, 2].map((k) => s.pos[c + k] - s.pos[a + k]); sum += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; }
  return sum / Math.max(1, n);
}

/** The world seen from far away along one direction, keeping only what is nearest: tells whether light arrives. */
class Flat {
  #n: number; #map: Float32Array; #r = new Vector3(); #u = new Vector3(); #d: Vector3; #x = 0; #y = 0; #k = 1; #P = new Float64Array(3 * 4096);
  constructor(dir: Vec3, b: readonly number[], n: number) {
    this.#n = n; this.#map = new Float32Array(n * n).fill(-Infinity); this.#d = new Vector3(...dir);
    this.#r.crossVectors(Math.abs(dir[1]) > 0.99 ? new Vector3(0, 0, -1) : new Vector3(0, 1, 0), this.#d).normalize(); this.#u.crossVectors(this.#d, this.#r);
    const x = [Infinity, -Infinity], y = [Infinity, -Infinity], p = new Vector3();
    for (let c = 0; c < 8; c++) { p.set(b[c & 1 ? 3 : 0], b[c & 2 ? 4 : 1], b[c & 4 ? 5 : 2]); const X = p.dot(this.#r), Y = p.dot(this.#u); x[0] = Math.min(x[0], X); x[1] = Math.max(x[1], X); y[0] = Math.min(y[0], Y); y[1] = Math.max(y[1], Y); }
    this.#x = x[0]; this.#y = y[0]; this.#k = (n - 2) / Math.max(1, x[1] - x[0], y[1] - y[0]);
  }
  draw(s: Shape, m: ArrayLike<number>, o: number): void {
    const n = s.pos.length / 3, N = this.#n, { x: rx, y: ry, z: rz } = this.#r, { x: ux, y: uy, z: uz } = this.#u, { x: dx, y: dy, z: dz } = this.#d;
    if (this.#P.length < n * 3) this.#P = new Float64Array(n * 6);
    const P = this.#P, map = this.#map;
    for (let i = 0; i < n; i++) {
      const x = s.pos[i * 3], y = s.pos[i * 3 + 1], z = s.pos[i * 3 + 2], X = m[o] * x + m[o + 1] * y + m[o + 2] * z + m[o + 3], Y = m[o + 4] * x + m[o + 5] * y + m[o + 6] * z + m[o + 7], Z = m[o + 8] * x + m[o + 9] * y + m[o + 10] * z + m[o + 11];
      P[i * 3] = (X * rx + Y * ry + Z * rz - this.#x) * this.#k; P[i * 3 + 1] = (X * ux + Y * uy + Z * uz - this.#y) * this.#k; P[i * 3 + 2] = X * dx + Y * dy + Z * dz;
    }
    for (let t = 0; t < s.idx.length; t += 3) {
      const a = s.idx[t] * 3, b = s.idx[t + 1] * 3, c = s.idx[t + 2] * 3, ax = P[a], ay = P[a + 1], bx = P[b], by = P[b + 1], cx = P[c], cy = P[c + 1], area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(N - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(N - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5, e0 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area, e1 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area, e2 = 1 - e0 - e1;
        if (e0 < 0 || e1 < 0 || e2 < 0) continue;
        const d = e0 * P[a + 2] + e1 * P[b + 2] + e2 * P[c + 2], at = y * N + x;
        if (d > map[at]) map[at] = d;
      }
    }
  }
  /** Share of light that arrives, over a few places within `metres`. */
  soft(x: number, y: number, z: number, metres: number, slack: number, seed: number): number {
    const { x: rx, y: ry, z: rz } = this.#r, { x: ux, y: uy, z: uz } = this.#u, { x: dx, y: dy, z: dz } = this.#d, X = (x * rx + y * ry + z * rz - this.#x) * this.#k, Y = (x * ux + y * uy + z * uz - this.#y) * this.#k, d = x * dx + y * dy + z * dz + slack, N = this.#n, turn = pcg(seed) / 683565275;
    const spread = Math.max(1, metres * (metres > 2 ? this.#k : 0.12 * this.#k + 0.6));
    let open = 0;
    for (let i = 0; i < 8; i++) {
      const a = turn + i * 2.4, r = spread * Math.sqrt((i + 0.5) / 8), ix = Math.floor(X + Math.cos(a) * r), iy = Math.floor(Y + Math.sin(a) * r);
      if (ix < 0 || iy < 0 || ix >= N || iy >= N || this.#map[iy * N + ix] <= d) open++;
    }
    return open / 8;
  }
}
