// The net of light water throws on what lies under it (bible §6.6), baked once as a tiling texture.
// It is the real thing in small: a tiling water surface (a dozen sine swells of whole wavelengths a tile)
// bends a grid of rays, and the rays are counted where they land. Where the surface focuses them the
// count runs high: thin bright curves that pinch into brighter knots, with dark water between. About
// seven cells cross a tile. One channel; the toon chunk reads it twice at two scales (look.ts lightNet).

import * as THREE from 'three';

const N = 256;          // texels a side
const RAYS = 768;       // rays a side (9 a texel)
const SWELLS = 12;
const BEND = 0.018;     // how far a ray is thrown, in tiles, per unit of slope

function makeCausticTex(): THREE.DataTexture {
  let s = 20260705;
  const rnd = (): number => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  // each swell: whole wave numbers (kx, ky) so it tiles, an amplitude that falls with its wave number, a phase
  const kx: number[] = [], ky: number[] = [], amp: number[] = [], ph: number[] = [];
  // the swells run every way in turn, so the net has no grain
  while (kx.length < SWELLS) {
    const dir = ((kx.length + rnd() * 0.8) / SWELLS) * Math.PI, len = 3 + rnd() * 5.5;
    const a = Math.round(Math.cos(dir) * len), b = Math.round(Math.sin(dir) * len), km = Math.hypot(a, b);
    if (km < 2.5) continue;
    kx.push(a); ky.push(b); amp.push(1 / Math.pow(km, 1.3)); ph.push(rnd() * 6.2832);
  }
  // sin(kx u + ky v + ph) = sin(A) cos(B) + cos(A) sin(B): a table along each axis per swell
  const su = new Float32Array(SWELLS * RAYS), cu = new Float32Array(SWELLS * RAYS), sv = new Float32Array(SWELLS * RAYS), cv = new Float32Array(SWELLS * RAYS);
  for (let k = 0; k < SWELLS; k++) for (let i = 0; i < RAYS; i++) {
    const t = ((i + 0.5) / RAYS) * 6.2832;
    su[k * RAYS + i] = Math.sin(kx[k] * t + ph[k]); cu[k * RAYS + i] = Math.cos(kx[k] * t + ph[k]);
    sv[k * RAYS + i] = Math.sin(ky[k] * t); cv[k * RAYS + i] = Math.cos(ky[k] * t);
  }
  const acc = new Float32Array(N * N);
  for (let j = 0; j < RAYS; j++) for (let i = 0; i < RAYS; i++) {
    let gx = 0, gy = 0;
    for (let k = 0; k < SWELLS; k++) {
      const sn = su[k * RAYS + i] * cv[k * RAYS + j] + cu[k * RAYS + i] * sv[k * RAYS + j];
      gx -= amp[k] * kx[k] * sn; gy -= amp[k] * ky[k] * sn;
    }
    const x = ((i + 0.5) / RAYS + BEND * gx) * N - 0.5, y = ((j + 0.5) / RAYS + BEND * gy) * N - 0.5;
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const x0 = ((ix % N) + N) % N, x1 = (x0 + 1) % N, y0 = ((iy % N) + N) % N, y1 = (y0 + 1) % N;
    acc[y0 * N + x0] += (1 - fx) * (1 - fy); acc[y0 * N + x1] += fx * (1 - fy);
    acc[y1 * N + x0] += (1 - fx) * fy; acc[y1 * N + x1] += fx * fy;
  }
  // 1 is the light of flat water; the net is what stands above it
  const per = (RAYS / N) * (RAYS / N);
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const v = Math.pow(Math.min(1, Math.max(0, (acc[i] / per - 0.75) / 2.6)), 0.8) * 255;
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  // floors are seen at a grazing angle: without this the net is a blur a few metres out
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

let tex: THREE.DataTexture | null = null;
export function causticTex(): THREE.DataTexture { return tex ?? (tex = makeCausticTex()); }
