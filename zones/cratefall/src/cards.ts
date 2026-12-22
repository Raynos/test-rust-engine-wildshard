// The room's heaped clouds are 28 cards lit from a sheet of six-sided pictures (gfx/sky.ts). Here they are drawn once, into one picture round the sky.
import { Vector3, type InstancedBufferGeometry, type Mesh, type Scene, type Texture } from 'three';
import { pixels, raw } from './maps.ts';
import type { SkyLook } from './light.ts';

const W = 2048, H = 512;
export const LOW = -.12;
/** Across: the way round (atan2(z, x)). Up: the height of the direction, from LOW to 1. Colours are halved and already times their cover. */
export function cloudPicture(scene: Scene, s: SkyLook): Texture {
  const mesh = scene.getObjectByName('cloud-cards') as Mesh, g = mesh.geometry as InstancedBufferGeometry, A = g.attributes.aCloud, B = g.attributes.aMisc, sheet = raw((mesh.material as any).uniforms.uAtlas.value);
  const out = new Float32Array(W * H * 4), clamp = (v: number): number => Math.min(1, Math.max(0, v)), step = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number): number => a + (b - a) * t;
  const look = (u: number, v: number, to: number[]): void => {
    const x = clamp(u) * sheet.width - .5, y = v * sheet.height - .5, i = Math.floor(x), j = Math.floor(y), s1 = x - i, t = y - j;
    for (let c = 0; c < 4; c++) { const q = (a: number, b: number): number => sheet.data[(Math.min(sheet.height - 1, Math.max(0, b)) * sheet.width + Math.min(sheet.width - 1, Math.max(0, a))) * 4 + c] / 255; to[c] = (q(i, j) * (1 - s1) + q(i + 1, j) * s1) * (1 - t) + (q(i, j + 1) * (1 - s1) + q(i + 1, j + 1) * s1) * t; }
  };
  const pos = [0, 0, 0, 0], neg = [0, 0, 0, 0], d = new Vector3(), key = new Vector3(...s.key), sun = new Vector3(...s.sunDir);
  for (let n = 0; n < g.instanceCount; n++) {
    const az = A.getX(n), el = A.getY(n), size = A.getZ(n), cell = A.getW(n), haze = B.getY(n), turned = B.getZ(n);
    const dir = new Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)), right = new Vector3(-Math.sin(az), 0, Math.cos(az)), up = new Vector3().crossVectors(right, dir);
    const k = [key.dot(right) * turned, key.dot(up), -key.dot(dir)], half = Math.atan(size) / Math.PI / 2 / Math.max(.2, Math.cos(el)) + .01;
    for (let j = 0; j < H; j++) {
      const h = LOW + (j + .5) / H * (1 - LOW), flat = Math.sqrt(Math.max(0, 1 - h * h)); if (Math.abs(Math.asin(Math.min(1, h)) - el) > size) continue;
      for (let i = Math.floor((az / 6.283185 - half) * W); i <= (az / 6.283185 + half) * W; i++) {
        const a = (i + .5) / W * 6.283185; d.set(flat * Math.cos(a), h, flat * Math.sin(a)); const f = d.dot(dir); if (f < .1) continue;
        const px = d.dot(right) / f / size, py = d.dot(up) / f / size / .5 + .1; if (Math.abs(px) > .5 || Math.abs(py) > .5) continue;
        const x = turned > 0 ? px + .5 : .5 - px, col = cell % 4, row = Math.floor(cell / 4), v = 1 - (row + 1 - (py + .5)) * .25;
        look((col + x) * .25, v, pos); if (pos[3] < .004) continue; look((col + x) * .25, v - .5, neg);
        const resp = k.map((q, c) => (q >= 0 ? pos[c] : neg[c]) / Math.max(.006, pos[3])), light = clamp(k.reduce((t, q, c) => t + q * q * resp[c], 0)), lit = step(.055, .88, light), sd = Math.max(0, d.dot(sun)), thin = 1 - pos[3], far = clamp(Math.min(.85, haze + .4 * (1 - step(0, .26, h))));
        const o = (j * W + ((i % W) + W) % W) * 4;
        for (let c = 0; c < 3; c++) {
          let q = mix(s.cloudDark[c], s.cloudLit[c], lit) + s.under[c] * (.1 + .55 * neg[1] / Math.max(.006, pos[3])) + s.sunColor[c] * s.sunGlow * sd ** 10 * (.06 + .85 * thin * thin);
          q = mix(q, mix(mix(s.horizon[c], s.zenith[c], .5), s.horizon[c], (sd * .5 + .5) ** 2), far); out[o + c] = out[o + c] * (1 - pos[3]) + q * pos[3];
        }
        out[o + 3] += pos[3] * (1 - out[o + 3]);
      }
    }
  }
  const b = new Uint8Array(out.length), srgb = (v: number): number => (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055);
  for (let i = 0; i < b.length; i++) b[i] = Math.round(255 * clamp(i % 4 === 3 ? out[i] : srgb(clamp(out[i] / 2))));
  return pixels(b, W, H, { name: 'clouds round the sky' });
}
