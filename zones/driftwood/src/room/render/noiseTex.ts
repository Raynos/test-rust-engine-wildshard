// One small tiling noise texture, shared: the sea reads it for ripples, foam and wind streaks, the
// cel look's ground paint and the sky's clouds read it too. R: three octaves of value noise (8, 16
// and 32 cells a tile), G: a second field (6 and 24 cells), B: the 32-cell octave alone.

import * as THREE from 'three';

function makeNoiseTex(): THREE.DataTexture {
  const S = 128;
  const data = new Uint8Array(S * S * 4);
  // tiling value noise, two octaves in R, a different field in G
  const grid = (n: number, seed: number) => {
    const g = new Float32Array(n * n);
    let s = seed;
    for (let i = 0; i < g.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; g[i] = s / 4294967296; }
    return (u: number, v: number) => {
      const x = u * n, y = v * n;
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = x - ix, fy = y - iy;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const a = g[(iy % n) * n + (ix % n)], b = g[(iy % n) * n + ((ix + 1) % n)];
      const c = g[((iy + 1) % n) * n + (ix % n)], d = g[((iy + 1) % n) * n + ((ix + 1) % n)];
      return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    };
  };
  const a1 = grid(8, 1), a2 = grid(16, 2), a3 = grid(32, 3), b1 = grid(6, 4), b2 = grid(24, 5);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const r = a1(u, v) * 0.5 + a2(u, v) * 0.3 + a3(u, v) * 0.2;
    const g = b1(u, v) * 0.6 + b2(u, v) * 0.4;
    const o = (y * S + x) * 4;
    data[o] = r * 255; data[o + 1] = g * 255; data[o + 2] = a3(u, v) * 255; data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

let tex: THREE.DataTexture | null = null;
/** the shared noise texture (made on first use) */
export function noiseTex(): THREE.DataTexture { return (tex ??= makeNoiseTex()); }
