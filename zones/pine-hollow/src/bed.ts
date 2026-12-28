// The cart roads' bed as pictures with a point every metre, from the room's roadBed() in src/world/terrain.ts: the way to the middle of the road, so that
// two wheels' marks stay apart even in a bend, and the shade where a trunk stands on the ground. Each number is a picture of its own: they are packed four by four, and unlike numbers don't fit in one.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, type Texture } from 'three';
import { exact } from '@engine2/sdk';
import { PATHS, resample, trees } from './room/world/layout.ts';
import { smoothstep } from './room/core/noise.ts';

/** Texels a side, and metres the way to the middle reaches: 25 steps a metre. */
export const BED = { side: 504, far: 5 };
export function bed(): { roadX: Texture; roadZ: Texture; trunks: Texture } {
  const n = BED.side, half = n / 2, x = new Uint8Array(n * n).fill(255), z = new Uint8Array(n * n).fill(255), shade = new Uint8Array(n * n), nearest = new Float32Array(n * n).fill(BED.far ** 2);
  const cells = (px: number, pz: number, r: number, put: (at: number, dx: number, dz: number) => void): void => {
    for (let v = Math.max(0, Math.floor(pz + half - r)); v <= Math.min(n - 1, pz + half + r); v++) for (let u = Math.max(0, Math.floor(px + half - r)); u <= Math.min(n - 1, px + half + r); u++) put(v * n + u, u + 0.5 - half, v + 0.5 - half);
  };
  for (const p of PATHS) {
    if (p.kind !== 'track') continue;
    const line = resample(p.pts, 1.2, p.closed);
    for (let i = 0; i < line.length - (p.closed ? 0 : 1); i++) {
      const [ax, az] = line[i], [bx, bz] = line[(i + 1) % line.length], dx = bx - ax, dz = bz - az, ll = dx * dx + dz * dz || 1;
      cells(ax, az, BED.far + 2, (k, u, v) => {
        const px = u - ax, pz = v - az, t = Math.min(1, Math.max(0, (px * dx + pz * dz) / ll)), sx = px - t * dx, sz = pz - t * dz, d2 = sx * sx + sz * sz;
        if (d2 < nearest[k]) { nearest[k] = d2; x[k] = Math.round(128 + sx * 25); z[k] = Math.round(128 + sz * 25); }
      });
    }
  }
  for (const t of trees()) { const w = 1 + t.r * 2.6; cells(t.x, t.z, w, (k, u, v) => { shade[k] = Math.max(shade[k], Math.round(smoothstep(w, t.r * 0.94, Math.hypot(u - t.x, v - t.z)) * Math.min(0.84, 0.27 + t.r) * 255)); }); }
  const picture = (name: string, one: Uint8Array): Texture => {
    const data = new Uint8Array(n * n * 4); one.forEach((v, i) => data.fill(v, i * 4, i * 4 + 3).fill(255, i * 4 + 3, i * 4 + 4));
    const t = new DataTexture(data, n, n); t.name = name; t.flipY = false; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true; return exact(t);
  };
  return { roadX: picture('road east', x), roadZ: picture('road south', z), trunks: picture('trunk shade', shade) };
}
