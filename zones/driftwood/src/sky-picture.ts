// The room's sky, painted once all round: its watercolour gradient, the ringed planet, the wind's streaks, the ranks of cumulus and
// the far isles (the room: render/sky.ts, render/clouds.ts). The sun and its halo stay in the shader, which can draw them sharper.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Euler, Matrix4, Vector3 } from 'three';
import { DAY } from '../shaders/common.ts';
import { PANORAMA, heightAt, rowAt } from '../shaders/sky.ts';
import { roomFile } from './cuts/files.ts';
import { table } from './pictures.ts';
import { CLOUD_CELLS } from './room/render/cloudCells.ts';
import { cloudField } from './room/render/cloudField.ts';
import { buildStreaks } from './room/render/clouds.ts';
import { noiseTex } from './room/render/noiseTex.ts';
import { farIsles } from './far-isles.ts';
import type { Env } from './room/world/env.ts';

type C = number[];
const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v)), mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mix3 = (a: readonly number[], b: readonly number[], t: number): C => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const step = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: readonly number[]): C => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const cross = (a: readonly number[], b: readonly number[]): C => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const { wide: W, high: H, low } = PANORAMA, SUN = DAY.towards, TOP = Math.PI / 2;
/** Below the picture the rows run on as they do at its foot. */
const EVEN_ROWS = H / 1024;
const azAt = (i: number): number => ((i + .5) / W - .5) * Math.PI * 2, elAt = (j: number): number => low + heightAt((j + .5) / H) * (TOP - low), rowOf = (el: number): number => rowAt(clamp((el - low) / (TOP - low))) * H;
const dirAt = (i: number, j: number): C => { const a = azAt(i), e = elAt(j), c = Math.cos(e); return [c * Math.cos(a), Math.sin(e), c * Math.sin(a)]; };

const gradient = (y: number): C => {
  const h = clamp(y, -.2, 1);
  return mix3(mix3(mix3(DAY.horizon, DAY.mid, step(0, .22, h)), DAY.zenith, step(.16, .8, h)), DAY.horizon, step(0, -.06, h) * .6);
};
/** The room's haze, from a lens some metres over the water. */
const EYE = 8;
const haze = (dist: number, y: number, cap: number): number => { const t = (y - EYE) / 140, k = Math.abs(t) < .01 ? 1 : Math.min((1 - Math.exp(-t)) / t, 3); return Math.min(1 - Math.exp(-dist * dist / (dist + 160) * .0015 * Math.exp(-EYE / 140) * k), cap); };
const air = (c: C, d: C, f: number): C => mix3(c, mix3(DAY.fog, DAY.fogSun, Math.max(dot(d, SUN), 0) ** 6 * .6), f);

export async function skyPicture(env: Env) {
  /** `bare` says how much of the plain sky shows at each point, for the shader lays each place's own sky there. */
  const sky = new Float32Array(W * H * 3), bare = new Float32Array(W * H).fill(1);
  const noise = noiseTex().image as unknown as { data: Uint8Array; width: number }, S = noise.width;
  const N = (u: number, v: number, c: number): number => {
    const x = u * S - .5, y = v * S - .5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, at = (p: number, q: number): number => noise.data[((((q % S) + S) % S) * S + (((p % S) + S) % S)) * 4 + c] / 255;
    return mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b);
  };
  /** Lays a colour over a piece of the sky; `at` returns red, green, blue and how much, or null. */
  const lay = (az0: number, az1: number, el0: number, el1: number, at: (d: C) => C | null): void => {
    const j0 = Math.max(0, Math.floor(rowOf(el0))), j1 = Math.min(H - 1, Math.ceil(rowOf(el1))), i0 = Math.floor((az0 / Math.PI / 2 + .5) * W), i1 = Math.min(Math.ceil((az1 / Math.PI / 2 + .5) * W), i0 + W - 1);
    for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) {
      const i = ((q % W) + W) % W, o = (j * W + i) * 3, c = at(dirAt(i, j)); if (!c || c[3] <= 0) continue;
      for (let k = 0; k < 3; k++) sky[o + k] = mix(sky[o + k], c[k], Math.min(1, c[3]));
      bare[o / 3] *= 1 - Math.min(1, c[3]);
    }
  };
  // ---- a watercolour sky: the bands wander, broad washes lie over them
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const d = dirAt(i, j), k = Math.abs(d[1]) + .35, x = d[0] / k, z = d[2] / k, w1 = N(x * .11 + .37, z * .11 + .37, 0), w2 = N(x * .045, z * .045, 1), up = step(0, .2, d[1]), y = d[1] + (w1 - .5) * .14 * up;
    const c = mix3(gradient(y / Math.hypot(d[0], y, d[2])).map((v) => v * (1 + (w2 - .5) * .1 * up)), DAY.horizon, step(.55, .8, w1) * .14 * up);
    sky.set(c, (j * W + i) * 3);
  }
  planet(env, lay);
  // ---- the cumulus, far to near
  const cumulus = await loadImage(Buffer.from(roomFile('public/tex/cumulus.png'))), cw = cumulus.width, ch = cumulus.height, canvas = createCanvas(cw, ch), pen = canvas.getContext('2d');
  pen.drawImage(cumulus, 0, 0); const field = pen.getImageData(0, 0, cw, ch).data;
  const F = (u: number, v: number, c: number): number => {
    const x = clamp(u * cw - .5, 0, cw - 1.001), y = clamp(v * ch - .5, 0, ch - 1.001), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, at = (p: number, q: number): number => field[(q * cw + p) * 4 + c] / 255;
    return mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b);
  };
  for (const s of cloudField(CLOUD_CELLS)) {
    if (s.storm || s.sun) continue;
    const cell = CLOUD_CELLS[s.cell], w = s.h * cell.aspect, c = unit([Math.cos(s.el) * Math.cos(s.az), Math.sin(s.el), Math.cos(s.el) * Math.sin(s.az)]), r = unit(cross(c, [0, 1, 0])), up = cross(r, c), flip = s.flip ? -1 : 1;
    const L = [dot(SUN, r) * flip, dot(SUN, up), -dot(SUN, c)], light = unit([L[0] * .8, Math.max(L[1], 0) * .4 + .7, L[2] * .45 + .32]), back = Math.max(-L[2], 0) ** 2, tTop = .46 + .16 * back;
    const half = w * .5 / Math.max(.2, Math.cos(Math.min(1.4, s.el + s.h))) * 1.1;
    lay(s.az - half, s.az + half, s.el - .01, s.el + s.h * 1.25, (d) => {
      const t = dot(d, c), x = dot(d, r) / t, y = dot(d, up) / t; if (t <= 0 || Math.abs(x) > w / 2 || y < 0 || y > s.h) return null;
      const h = y / s.h, a = x / w + .5, u = (s.flip ? 1 - a : a) * (cell.u1 - cell.u0) + cell.u0, v = h * (cell.v1 - cell.v0) + cell.v0, b = F(u, v, 2), soft = 1 - step(.02, .2, h), e = Math.max(.02, (cell.u1 - cell.u0) * .06 / (w * W / 6.28) * 40);
      const alpha = step(.5 - e * (1 + 1.5 * soft), .5 + e, b); if (alpha < .004) return null;
      const nx = F(u, v, 0) * 2 - 1, ny = F(u, v, 1) * 2 - 1, nz = Math.sqrt(Math.max(1 - nx * nx - ny * ny, 0)), l = dot([nx, ny, nz], light) + (h - .5) * .3;
      const mid = step(.18, .22, l), top = step(tTop - .02, tTop + .02, l), { cloudLit: lit, cloudShade: shade } = DAY;
      const dark = mix3(shade.map((q) => q * .94), mix3(shade, lit, .22), step(.1, .95, h)), pale = mix3(mix3(shade, lit, .86), lit, step(0, .6, h));
      let col = mix3(mix3(dark, mix3(dark, pale, .55), mid), pale, top);
      col = mix3(col, shade.map((q) => q * .9), step(-.2, -.6, ny) * (1 - step(.12, .5, h)) * (1 - top) * .6);
      const edge = 1 - step(.5, .72, b), thin = 1 - step(.5, 1, b), glow = edge * (.04 + .26 * back) + thin * thin * .34 * back;
      return [...air(col.map((q, k) => q + DAY.sun[k] * glow), d, haze(s.far * 620, EYE + h * 300 * s.far, .85)), alpha];
    });
  }
  // ---- the wind's streaks: thin brush strokes, each a ribbon of small faces
  const g = buildStreaks({}).geometry, P = g.attributes.position, U = g.attributes.uv, I = g.index!.array, white = mix3(DAY.horizon, DAY.cloudLit, .8);
  faces(I.length, (k) => { const i = I[k]; return { d: unit([P.getX(i), P.getY(i), P.getZ(i)]), more: [U.getX(i), U.getY(i)] }; }, (d, [t, side]) => {
    const x = side * .5 + .5;
    return [...white, step(0, .12, x) * (1 - step(.45, 1, x)) * step(0, .1, t) * (1 - step(.86, 1, t)) * step(.04, .2, d[1]) * .85];
  }, sky, bare);
  // ---- the far isles, the rest of the world
  farIsles((tris) => faces(tris.length, (k) => { const [x, y, z, r, gg, b] = tris[k], v = [x, y + 3 - EYE, z]; return { d: unit(v), more: [r, gg, b, Math.hypot(...v), y] }; }, (d, m) => [...air(m.slice(0, 3), d, haze(m[3], m[4], .9)), 1], sky, bare, true));
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round(Math.sqrt(clamp(sky[i * 3 + k] / 2)) * 255); out[i * 4 + 3] = Math.round(bare[i] * 255); }
  const t = table(out, W, H, 'panorama'); t.wrapS = t.wrapT = 1000; return t;
}

/** Fills triangles on the sky, each corner a direction and some numbers. With `deep`, the last triangle wins only where it is nearer. */
function faces(count: number, corner: (k: number) => { d: C; more: number[] }, paint: (d: C, more: number[]) => C, sky: Float32Array, bare: Float32Array, deep = false): void {
  const far = deep ? new Map<number, number>() : null;
  for (let t = 0; t < count; t += 3) {
    const c = [corner(t), corner(t + 1), corner(t + 2)], az = c.map(({ d }) => Math.atan2(d[2], d[0])), el = c.map(({ d }) => Math.asin(clamp(d[1], -1, 1)));
    for (let k = 1; k < 3; k++) { while (az[k] - az[0] > Math.PI) az[k] -= Math.PI * 2; while (az[k] - az[0] < -Math.PI) az[k] += Math.PI * 2; }
    const x = az.map((a) => (a / Math.PI / 2 + .5) * W), y = el.map((e) => (e < low ? (e - low) / (TOP - low) / EVEN_ROWS * H : rowOf(e))), area = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]); if (Math.abs(area) < 1e-9) continue;
    for (let j = Math.max(0, Math.floor(Math.min(...y))); j <= Math.min(H - 1, Math.ceil(Math.max(...y))); j++) for (let q = Math.floor(Math.min(...x)); q <= Math.ceil(Math.max(...x)); q++) {
      let hit = 0; const sum = c[0].more.map(() => 0);
      for (const [sx, sy] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) {
        const px = q + sx, py = j + sy, b = ((px - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (py - y[0])) / area, e = ((x[1] - x[0]) * (py - y[0]) - (px - x[0]) * (y[1] - y[0])) / area; if (b < 0 || e < 0 || b + e > 1) continue;
        hit++; c[0].more.forEach((v, k) => { sum[k] += v * (1 - b - e) + c[1].more[k] * b + c[2].more[k] * e; });
      }
      if (!hit) continue;
      const i = ((q % W) + W) % W, o = j * W + i, more = sum.map((v) => v / hit), col = paint(dirAt(i, j), more), a = col[3] * hit / 4;
      if (far) { const was = far.get(o); if (was !== undefined && was < more[3]) continue; if (hit > 1) far.set(o, more[3]); }
      for (let k = 0; k < 3; k++) sky[o * 3 + k] = mix(sky[o * 3 + k], col[k], Math.min(1, a));
      bare[o] *= 1 - Math.min(1, a);
    }
  }
}

function planet(env: Env, lay: (a: number, b: number, c: number, d: number, at: (d: C) => C | null) => void): void {
  const at = new Vector3(); env.planetDir(at); const R = 1050 / 6000, C0 = [at.x, at.y, at.z];
  const inv = new Matrix4().makeRotationFromEuler(new Euler(.42, .3, -.36)).invert(), local = (v: readonly number[]): C => { const q = new Vector3(v[0], v[1], v[2]).applyMatrix4(inv); return [q.x, q.y, q.z]; };
  const fract = (v: number): number => v - Math.floor(v), h1 = (n: number): number => fract(Math.sin(n * 12.9898) * 43758.5453);
  const arcs = (r: number, e: number): number => { const k = (r - 1.32) * 14.3, lane = Math.floor(k), f = fract(k), h = h1(lane + 11), fill = .5 + .34 * h1(lane + 5), w = clamp(e, .04, .3); return step(0, w, f) * (1 - step(fill, fill + w, f)) * (h < .14 ? 0 : .55 + .45 * h); };
  const ring = (r: number, e: number, gap: number): number => clamp(step(1.32, 1.4, r) * (1 - step(2.22, 2.3, r)) * arcs(r, e) * (1 - gap * (step(1.74, 1.78, r) * (1 - step(1.84, 1.88, r)))));
  const band = (b: number): C => { const h = h1(b + 3); return h < .25 ? [.98, .84, .66] : h < .45 ? [.95, .62, .52] : h < .62 ? [.62, .78, .9] : h < .85 ? [.99, .93, .82] : [.78, .6, .82]; };
  const sun = local(SUN), eye = local(C0.map((v) => -v / R)), az = Math.atan2(at.z, at.x), el = Math.asin(at.y), wide = Math.asin(R * 2.3) * 1.15;
  const globe = (d: C, look: C): C | null => {
    const b = dot(eye, look), disc = b * b - (dot(eye, eye) - 1); if (disc < 0) return null;
    const t = -b - Math.sqrt(disc), n = eye.map((v, k) => v + look[k] * t), lon = Math.atan2(n[2], n[0]);
    const lat = n[1] + .07 * Math.sin(lon * 3 + n[1] * 8) + .04 * Math.sin(lon * 7 - n[1] * 13 + 1.3) + .02 * Math.sin(lon * 15 + n[1] * 21 + 2.1), bf = lat * 7 + .5, bw = .05;
    let base = mix3(band(Math.floor(bf)), band(Math.floor(bf) + 1), step(1 - bw, 1, fract(bf)));
    base = mix3(base, mix3(base, [1, .97, .95], .5), step(.35, .5, Math.sin(lon * 5 + lat * 34 + 3 * Math.sin(lon * 2 + lat * 9))) * .6);
    base = mix3(base, base.map((v) => v * .86), step(.5 - bw, .5, fract(bf)) * .3);
    base = mix3(base, [.93, .4, .36], step(.34, .2, Math.hypot(lon - .9, (n[1] + .28) * 3.2)));
    const ndl = dot(n, sun); let lit = step(-.08, .1, ndl) * .75 + step(.35, .5, ndl) * .25;
    if (Math.abs(sun[1]) > .01) { const s = -n[1] / sun[1]; if (s > 0) lit *= 1 - .6 * ring(Math.hypot(n[0] + sun[0] * s, n[2] + sun[2] * s), .05, .9); }
    const air_ = gradient(d[1]), col = mix3(air_, mix3(base.map((v) => v * (.2 + .95 * lit)), air_.map((v) => v * 1.15 + .08), .28), mix(.3, .94, lit)), limb = (1 - Math.abs(dot(n, look))) ** 2.5 * .18 * (.3 + .7 * lit);
    return [col[0] + limb, col[1] + limb * .9, col[2] + limb * .8, clamp(disc * 40)];
  };
  const rings = (d: C, look: C, near: boolean): C | null => {
    const t = -eye[1] / look[1]; if (t <= 0) return null;
    const p = eye.map((v, k) => v + look[k] * t), r = Math.hypot(p[0], p[2]); if (r < 1.32 || r > 2.3) return null;
    const b = dot(eye, look), disc = b * b - (dot(eye, eye) - 1), behind = disc > 0 && t > -b - Math.sqrt(disc); if (behind === near) return null;
    const bq = dot(p, sun), hid = bq * bq - (dot(p, p) - 1), sh = hid > 0 && -bq - Math.sqrt(hid) > 0 ? 0 : 1;
    let col = mix3([1, .9, .74], [.86, .72, .92], step(1.4, 2.2, r)); if (fract(r * 6) > .5) col = mix3(col, [.7, .86, .98], .5);
    return [...mix3(gradient(d[1]), col.map((v) => v * (.55 + .6 * sh)), .85), ring(r, .12, .92) * .7 * mix(.25, 1, sh)];
  };
  for (const draw of [(d: C, l: C) => rings(d, l, false), globe, (d: C, l: C) => rings(d, l, true)]) lay(az - wide / Math.cos(el) * 1.1, az + wide / Math.cos(el) * 1.1, el - wide, el + wide, (d) => draw(d, local(d)));
}
