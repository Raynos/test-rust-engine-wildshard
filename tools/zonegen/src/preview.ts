// A picture of a zone, drawn by running every shader's own steps for each pixel, so that what differs between two
// zones' shaders shows. It stands in for the engine: no waves, no bloom, no reflections.
import type { SurfaceMaterial } from '@engine2/sdk';
import { drawPicture, type Look, type PixelLook } from '@engine2/sdk/picture';
import type { OpenPack } from '@engine2/sdk/read';
import { evaluator, INPUTS, INPUT_LANES, type EvalContext, type Shader } from '@engine2/shader';
import type { Mood } from './palette.ts';
import type { Site } from './site.ts';

interface Mip { w: number; h: number; data: Float32Array }
const linear = Float32Array.from({ length: 256 }, (_, b) => (b <= 10.31475 ? b / 3294.6 : ((b / 255 + 0.055) / 1.055) ** 2.4));

export function preview(open: OpenPack, materials: ReadonlyMap<string, SurfaceMaterial>, mood: Mood, view: Site['view'], size: { width: number; height: number; smooth?: number }): Buffer {
  const { pack } = open, space = pack.spaces[0], sun = space.sun!, zone = new Float32Array(32), sky = space.sky;
  [[...sun.dir, space.fog.start], [...sun.color, space.exposure], [...sky.zenith, 0], [...sky.horizon, 0], [...sky.ground, 0], [...space.ambient.up, 0], [...space.ambient.down, 0], [...space.fog.color, space.fog.density]].forEach((v, i) => zone.set(v, i * 4));
  const pictures = new Map<number, Mip[]>(), read = (i: number): Mip[] => {
    let list = pictures.get(i); if (list) return list;
    const t = pack.textures[i], bytes = open.u8(t.rgba, 4), data = new Float32Array(t.w * t.h * 4);
    for (let q = 0; q < data.length; q++) data[q] = q % 4 === 3 || !t.srgb ? bytes[q] / 255 : linear[bytes[q]];
    list = [{ w: t.w, h: t.h, data }];
    for (let l = list[0]; l.w > 1; l = list[list.length - 1]) {
      const w = l.w >> 1, h = l.h >> 1, d = new Float32Array(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) { const a = (y * 2 * l.w + x * 2) * 4 + k, b = a + l.w * 4; d[(y * w + x) * 4 + k] = (l.data[a] + l.data[a + 4] + l.data[b] + l.data[b + 4]) / 4; }
      list.push({ w, h, data: d });
    }
    pictures.set(i, list); return list;
  };
  /** Metres that one pixel covers at a distance of one metre. */
  const pixel = (2 * Math.tan((view.degrees * Math.PI) / 360)) / size.height;
  type Run = (p: PixelLook, foot: number) => Float32Array;
  const runOf = (name: string): Run | null => {
    const m = pack.materials.find((x) => x.name === name), made = materials.get(name); if (!m?.surface || !made) return null;
    const run = evaluator((made.shader as Shader).info.surface), input = new Float32Array(INPUT_LANES), out = new Float32Array(16), slots = m.surface.textures;
    const context: EvalContext = { input, params: Float32Array.from(m.surface.params), zone, live: new Float32Array(16), tex(slot, u, v, dxu, dxv, dyu, dyv, o) {
      const list = read(slots[slot]), f = Math.max(Math.hypot(dxu, dxv), Math.hypot(dyu, dyv)) * list[0].w, l = list[Math.min(list.length - 1, Math.max(0, Math.round(Math.log2(Math.max(1, f)))))], x = (u - Math.floor(u)) * l.w - 0.5, y = (v - Math.floor(v)) * l.h - 0.5, ix = Math.floor(x), iy = Math.floor(y), tx = x - ix, ty = y - iy;
      const a = (iy & (l.h - 1)) * l.w, b = ((iy + 1) & (l.h - 1)) * l.w, c = ix & (l.w - 1), d = (ix + 1) & (l.w - 1);
      for (let k = 0; k < 4; k++) o[k] = (l.data[(a + c) * 4 + k] * (1 - tx) + l.data[(a + d) * 4 + k] * tx) * (1 - ty) + (l.data[(b + c) * 4 + k] * (1 - tx) + l.data[(b + d) * 4 + k] * tx) * ty;
    } };
    const set = ([at]: readonly [number, number], ...v: number[]): void => { for (let i = 0; i < v.length; i++) input[at + i] = v[i]; }, I = INPUTS;
    return (p, foot) => {
      set(I.pos, p.x, p.y, p.z); set(I.nrm, p.nx, p.ny, p.nz); set(I.uv, p.u, p.v); set(I.col, p.r, p.g, p.b, 1); set(I.view, p.vx, p.vy, p.vz); set(I.dist, p.dist); set(I.air, p.dist); set(I.sun, p.sun); set(I.sky, p.sky); set(I.time, 3); set(I.seed, 0.37); set(I.front, 1);
      set(I.eye, p.x + p.vx * p.dist, p.y + p.vy * p.dist, p.z + p.vz * p.dist); set(I.ddx_uv, foot, 0); set(I.ddy_uv, 0, foot); set(I.ddx_pos, foot, 0, 0); set(I.ddy_pos, 0, 0, foot); run(context, out); return out;
    };
  };
  const looks: Record<string, Look> = {};
  for (const m of pack.materials) {
    const run = runOf(m.name); if (!run) continue; const water = m.name.startsWith('water');
    looks[m.name] = { keepNormals: /^(leaf|grass)/.test(m.name), shade: (p) => {
      const o = run(p, p.dist * pixel); [p.r, p.g, p.b] = o; p.nx = o[4]; p.ny = o[5]; p.nz = o[6]; p.glowR = o[8]; p.glowG = o[9]; p.glowB = o[10];
      if (water) { const f = 0.35 * (1 - Math.max(0, p.vy)) ** 4; p.glowR += sky.horizon[0] * f; p.glowG += sky.horizon[1] * f; p.glowB += sky.horizon[2] * f; }
    } };
  }
  const heavens = runOf([...materials.keys()].find((k) => k.startsWith('sky')) ?? ''), P: PixelLook = { x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, r: 1, g: 1, b: 1, u: 0, v: 0, vx: 0, vy: 0, vz: 0, dist: 1, sun: 1, sky: 1, glowR: 0, glowG: 0, glowB: 0 };
  // The shaders here read the pictures by themselves, so the drawing must not lay one on as well.
  const bare: OpenPack = { ...open, pack: { ...pack, materials: pack.materials.map((m) => (m.surface ? { ...m, surface: { ...m.surface, textures: [] } } : m)) } };
  return drawPicture(bare, { from: [...view.from], to: [...view.to], degrees: view.degrees, width: size.width, height: size.height, smooth: size.smooth ?? 2, looks, exposure: mood.lit > 0.9 ? 1.25 : 1,
    ...(heavens ? { sky: (x: number, y: number, z: number): [number, number, number] => { P.x = P.nx = x; P.y = P.ny = y; P.z = P.nz = z; P.vx = -x; P.vy = -y; P.vz = -z; const o = heavens(P, 0.002); return o[12] ? [o[0], o[1], o[2]] : [o[8], o[9], o[10]]; } } : {}) });
}
