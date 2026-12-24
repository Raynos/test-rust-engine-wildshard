// Draws a hero on the processor: to see whether an export is right, not to see how the game will look.
import type { Matrix4 } from 'three';
import { Vector3 } from 'three';
import { poseHero, skin, type Hero } from './hero.ts';
import { readWebpBytes } from './hero-kit.ts';
import { encodePng, type Pixels } from './png.ts';
import { spirit, thread } from './spirit-look.ts';

export interface HeroView {
  /** Degrees the viewer stands round him: 0 behind, 90 at his left, 180 in front. */
  round?: number;
  distance?: number; /** Metres above the feet: the eye, and what it looks at. */ eye?: number; at?: number;
  /** Degrees from top to bottom. */
  open?: number; width?: number; height?: number; level?: number; /** With the board. */ rides?: boolean; /** At night: only what gives light of its own shows well. */ night?: boolean;
}
const linear = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const shown = (v: number): number => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
const FINE = 3, SUN = new Vector3(0.45, 0.75, -0.5).normalize();

/** One view of him, on grey, as pixels. */
export function drawHero(hero: Hero, bones: readonly Matrix4[] = poseHero(hero), view: HeroView = {}, picture: Pixels = readWebpBytes(hero.picture.bytes)): Pixels {
  const { round = 0, distance = 5.5, eye = 1.6, at = 0.95, open = 24, width = 400, height = 560, level = 0, rides = false, night = false } = view, W = width * FINE, H = height * FINE;
  const { position, normal } = skin(hero.surface, bones), a = (round * Math.PI) / 180;
  const from = new Vector3(Math.sin(a) * distance, eye, -Math.cos(a) * distance), ahead = new Vector3(0, at, 0).sub(from).normalize(), right = new Vector3().crossVectors(ahead, new Vector3(0, 1, 0)).normalize(), up = new Vector3().crossVectors(right, ahead);
  const zoom = H / 2 / Math.tan((open * Math.PI) / 360), n = hero.surface.paint.length, sx = new Float32Array(n), sy = new Float32Array(n), sz = new Float32Array(n), p = new Vector3();
  for (let i = 0; i < n; i++) { p.fromArray(position, i * 3).sub(from); sz[i] = 1 / p.dot(ahead); sx[i] = W / 2 + p.dot(right) * zoom * sz[i]!; sy[i] = H / 2 - p.dot(up) * zoom * sz[i]!; }
  const depth = new Float32Array(W * H), colour = new Float32Array(W * H * 3).fill(0.32), { uv, paint, finish } = hero.surface, index = [...hero.levels.filter((l) => !l.board)[level]!.index, ...((rides && hero.levels.find((l) => l.board)?.index) || [])];
  const back = (y: number): number => (night ? 0.012 + 0.012 * (y / H) : 0.2 + 0.25 * (y / H));
  const sits = (name: string): Vector3 => { const i = hero.bones.findIndex((b) => b.name === name); return i < 0 ? new Vector3() : new Vector3().applyMatrix4(hero.bones[i]!.inverse.clone().invert()).applyMatrix4(bones[i]!).sub(from); }, heart = sits('heart'), face = sits('face'), ray = new Vector3(), n3 = new Vector3();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 3; k++) colour[(y * W + x) * 3 + k] = back(y);

  for (let t = 0; t < index.length; t += 3) {
    const i = index[t]!, j = index[t + 1]!, k = index[t + 2]!, area = (sx[j]! - sx[i]!) * (sy[k]! - sy[i]!) - (sx[k]! - sx[i]!) * (sy[j]! - sy[i]!);
    if (area === 0) continue;
    // As on the card: all has two sides, but not an outline.
    const look = hero.paints[paint[i]!]!, away = area > 0;
    if (away && look.outline) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(sx[i]!, sx[j]!, sx[k]!))), x1 = Math.min(W - 1, Math.floor(Math.max(sx[i]!, sx[j]!, sx[k]!))), y0 = Math.max(0, Math.ceil(Math.min(sy[i]!, sy[j]!, sy[k]!))), y1 = Math.min(H - 1, Math.floor(Math.max(sy[i]!, sy[j]!, sy[k]!)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const b = ((x - sx[i]!) * (sy[k]! - sy[i]!) - (sx[k]! - sx[i]!) * (y - sy[i]!)) / area, c = ((sx[j]! - sx[i]!) * (y - sy[i]!) - (x - sx[i]!) * (sy[j]! - sy[i]!)) / area, d = 1 - b - c;
      if (b < 0 || c < 0 || d < 0) continue;
      const z = d * sz[i]! + b * sz[j]! + c * sz[k]!, o = y * W + x;
      if (z <= depth[o]!) continue;
      const wi = (d * sz[i]!) / z, wj = (b * sz[j]!) / z, wk = (c * sz[k]!) / z, mix = (v: Float32Array, wide: number, m: number): number => v[i * wide + m]! * wi + v[j * wide + m]! * wj + v[k * wide + m]! * wk;
      const tx = Math.max(0, Math.min(picture.width - 1, Math.floor(mix(uv, 2, 0) * picture.width))), ty = Math.max(0, Math.min(picture.height - 1, Math.floor(mix(uv, 2, 1) * picture.height))), q = (ty * picture.width + tx) * 4;
      let cover = picture.data[q + 3]! / 255;
      if (look.spirit) {
        ray.copy(ahead).addScaledVector(right, (x - W / 2) / zoom).addScaledVector(up, (H / 2 - y) / zoom).normalize();
        n3.set(mix(normal, 3, 0), mix(normal, 3, 1), mix(normal, 3, 2)).normalize().multiplyScalar(away && look.spirit === 'cloth' ? -1 : 1);
        const turn = -n3.dot(ray), hair = look.spirit === 'hair';
        if (!hair && turn < 0) n3.addScaledVector(ray, turn).normalize();     // In a crease the normal may lean away.
        const far = mix(uv, 2, 0) * 1.6, by = (v: Vector3): number => p.crossVectors(ray, v).length() / hero.tall, rest = hero.surface.position;
        const g = spirit({ part: look.spirit, finish: [mix(finish, 3, 0), mix(finish, 3, 1), mix(finish, 3, 2)], uv: [mix(uv, 2, 0), mix(uv, 2, 1)], bright: linear[picture.data[q]!]!, cover, facing: [n3.dot(right), n3.dot(up), -n3.dot(ray)], front: !away, heart: by(heart), face: by(face), thread: look.spirit === 'skin' || look.spirit === 'cloth' ? thread([mix(rest, 3, 0), mix(rest, 3, 1), mix(rest, 3, 2)], far, 0) : 0 });
        if (!g) continue;
        depth[o] = z;
        for (let m = 0; m < 3; m++) colour[o * 3 + m] = g.light[m]! + (1 - g.hides) * back(y);
        continue;
      }
      if (look.cut) { if (cover < 0.45) continue; cover = 1; }
      const f = Math.max(0, Math.min(1, (cover - 0.02) / 0.88)), painted = f * f * (3 - 2 * f), nx = mix(normal, 3, 0), ny = mix(normal, 3, 1), nz = mix(normal, 3, 2), long = (away && look.cut ? -1 : 1) / Math.hypot(nx, ny, nz);
      const sun = Math.max(0, (nx * SUN.x + ny * SUN.y + nz * SUN.z) * long) * 1.9, sky = 0.55 + 0.25 * ny * long, metal = mix(finish, 3, 0), light = (sun + sky) * (1 - 0.35 * metal) * (night ? 0.03 : 1), glow = mix(finish, 3, 2);
      depth[o] = z;
      for (let m = 0; m < 3; m++) colour[o * 3 + m] = linear[picture.data[q + m]!]! * (1 + (look.colour[m]! - 1) * painted) * (light + glow * 2);
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    for (let m = 0; m < 3; m++) {
      let sum = 0;
      for (let v = 0; v < FINE; v++) for (let u = 0; u < FINE; u++) sum += Math.min(1, colour[((y * FINE + v) * W + x * FINE + u) * 3 + m]!);
      data[(y * width + x) * 4 + m] = shown(sum / (FINE * FINE));
    }
    data[(y * width + x) * 4 + 3] = 255;
  }
  return { data, width, height };
}

/** Pictures side by side, `across` in a row. */
export function sheet(parts: readonly Pixels[], across: number): Pixels {
  const { width, height } = parts[0]!, rows = Math.ceil(parts.length / across), out = { width: width * across, height: height * rows, data: new Uint8Array(width * across * height * rows * 4) };
  parts.forEach((p, i) => { for (let y = 0; y < height; y++) out.data.set(p.data.subarray(y * width * 4, (y + 1) * width * 4), ((Math.floor(i / across) * height + y) * out.width + (i % across) * width) * 4); });
  return out;
}

/** He stands, seen from three sides, and then moves through each of his clips. */
export function heroSheet(hero: Hero): Buffer {
  const pixels = readWebpBytes(hero.picture.bytes), draw = (bones: Matrix4[] | undefined, view: HeroView): Pixels => drawHero(hero, bones, { width: 300, height: 400, ...view }, pixels), parts = [0, 90, 180].map((round) => draw(undefined, { round }));
  const of = (name: string): Hero['clips'][number] | undefined => hero.clips.find((c) => c.name === name);
  parts.push(draw(undefined, { round: 20, distance: 1.6, eye: 1.7, at: 1.45 }));
  for (const [name, parts4] of [['walk', [0, 8, 16, 24]], ['run', [0, 8, 16, 24]], ['sprint', [0, 8, 16, 24]], ['jump', [2, 4, 10, 24]], ['fall', [6, 16, 24, 32]]] as const) {
    const clip = of(name);
    if (clip) for (const s of parts4) parts.push(draw(poseHero(hero, clip, s), { round: 35 }));
  }
  // On the board: straight from three sides, then in a curve to the left and right, fast, and deep in the knees.
  const rides = of('ride');
  if (rides) for (const [name, round] of [['', 0], ['', 60], ['', 200], ['', 290], ['ride left', 20], ['ride right', 20], ['ride fast', 60], ['ride low', 60]] as const) {
    const more = of(name);
    parts.push(draw(poseHero(hero, rides, 0, more && [more]), { round, rides: true, distance: 6.5 }));
  }
  return encodePng(sheet(parts, 4));
}
