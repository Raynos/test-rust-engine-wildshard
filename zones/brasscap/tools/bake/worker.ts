// Bake worker: fills density slabs and bakes per-vertex / per-probe visibility.
import { parentPort, workerData } from 'node:worker_threads';
import { travel } from '../../src/travel.ts';

travel.on = workerData.travel;   // before the rock's own modules load
const { densityColumn } = await import('../../src/room/world/density.ts');

interface Grid {
  nx: number;
  ny: number;
  nz: number;
  cell: number;
  x0: number;
  y0: number;
  z0: number;
}

const grid = workerData.grid as Grid;
const vol = new Float32Array(workerData.vol as SharedArrayBuffer);
const mats = new Uint8Array(workerData.mats as SharedArrayBuffer);
const { nx, ny, nz, cell, x0, y0, z0 } = grid;

const solid = (ix: number, iy: number, iz: number): boolean => {
  if (ix < 0 || iz < 0 || ix >= nx || iz >= nz || iy >= ny) return false;
  if (iy < 0) return true;
  return vol[(iz * nx + ix) * ny + iy]! > 0;
};

/** March from p along d; true if the ray gets `maxDist` away or leaves the grid. */
function open(px: number, py: number, pz: number, dx: number, dy: number, dz: number, maxDist: number, step: number): boolean {
  for (let t = step; t <= maxDist; t += step) {
    const ix = Math.round((px + dx * t - x0) / cell);
    const iy = Math.round((py + dy * t - y0) / cell);
    const iz = Math.round((pz + dz * t - z0) / cell);
    if (ix < 0 || iz < 0 || ix >= nx || iz >= nz || iy >= ny) return true;
    if (iy < 0) return false;
    if (vol[(iz * nx + ix) * ny + iy]! > 0) return false;
  }
  return true;
}

// Sky directions: upper hemisphere, cosine-ish weighted.
const SKY: number[][] = [];
{
  const rings = [
    [78, 3],
    [52, 6],
    [28, 8],
    [10, 8],
  ];
  for (const [elev, n] of rings) {
    for (let i = 0; i < n!; i++) {
      const a = ((i + (elev! % 20) / 20) / n!) * Math.PI * 2;
      const e = (elev! * Math.PI) / 180;
      SKY.push([Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a), Math.sin(e) * 0.75 + 0.25]);
    }
  }
}
const SKY_W = SKY.reduce((s, d) => s + d[3]!, 0);

// Hemisphere directions for short-range AO, in a tangent frame (z = normal).
const HEMI: number[][] = [];
{
  for (let i = 0; i < 10; i++) {
    const u = (i + 0.5) / 10;
    const a = i * 2.39996;
    const ct = Math.sqrt(1 - u * 0.92);
    const st = Math.sqrt(1 - ct * ct);
    HEMI.push([st * Math.cos(a), st * Math.sin(a), ct]);
  }
}

function skyVis(px: number, py: number, pz: number): number {
  let s = 0;
  for (const d of SKY) if (open(px, py, pz, d[0]!, d[1]!, d[2]!, 170, cell)) s += d[3]!;
  return s / SKY_W;
}

parentPort!.on('message', (msg: any) => {
  if (msg.type === 'density') {
    const { zFrom, zTo } = msg as { zFrom: number; zTo: number };
    for (let iz = zFrom; iz < zTo; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        densityColumn(x0 + ix * cell, z0 + iz * cell, y0, cell, ny, vol, mats, (iz * nx + ix) * ny);
      }
    }
    parentPort!.postMessage({ type: 'done' });
  } else if (msg.type === 'ao') {
    const pos = new Float32Array(msg.pos as SharedArrayBuffer);
    const nrm = new Float32Array(msg.nrm as SharedArrayBuffer);
    const out = new Uint8Array(msg.out as SharedArrayBuffer);
    const { from, to } = msg as { from: number; to: number };
    for (let i = from; i < to; i++) {
      const nxv = nrm[i * 3]!;
      const nyv = nrm[i * 3 + 1]!;
      const nzv = nrm[i * 3 + 2]!;
      const px = pos[i * 3]! + nxv * cell * 0.9;
      const py = pos[i * 3 + 1]! + nyv * cell * 0.9;
      const pz = pos[i * 3 + 2]! + nzv * cell * 0.9;
      // tangent frame
      let tx = 0;
      let ty = 1;
      let tz = 0;
      if (Math.abs(nyv) > 0.9) {
        tx = 1;
        ty = 0;
      }
      let bx = ty * nzv - tz * nyv;
      let by = tz * nxv - tx * nzv;
      let bz = tx * nyv - ty * nxv;
      const bl = Math.hypot(bx, by, bz) || 1;
      bx /= bl;
      by /= bl;
      bz /= bl;
      tx = by * nzv - bz * nyv;
      ty = bz * nxv - bx * nzv;
      tz = bx * nyv - by * nxv;
      let occ = 0;
      for (const h of HEMI) {
        const dx = tx * h[0]! + bx * h[1]! + nxv * h[2]!;
        const dy = ty * h[0]! + by * h[1]! + nyv * h[2]!;
        const dz = tz * h[0]! + bz * h[1]! + nzv * h[2]!;
        // distance-weighted: nearer hits occlude more
        let hit = 0;
        for (let t = cell; t <= 15; t += cell) {
          if (solid(Math.round((px + dx * t - x0) / cell), Math.round((py + dy * t - y0) / cell), Math.round((pz + dz * t - z0) / cell))) {
            hit = 1 - (t - cell) / 18;
            break;
          }
        }
        occ += hit;
      }
      const ao = 1 - occ / HEMI.length;
      const sky = skyVis(px, py, pz);
      out[i * 2] = Math.round(Math.min(1, Math.max(0, ao)) * 255);
      out[i * 2 + 1] = Math.round(sky * 255);
    }
    parentPort!.postMessage({ type: 'done' });
  } else if (msg.type === 'probe') {
    const out = new Uint8Array(msg.out as SharedArrayBuffer);
    const { px0, py0, pz0, pcell, pnx, pny, pnz, from, to } = msg;
    for (let k = from; k < to; k++) {
      for (let j = 0; j < pny; j++) {
        for (let i = 0; i < pnx; i++) {
          const x = px0 + i * pcell;
          const y = py0 + j * pcell;
          const z = pz0 + k * pcell;
          const o = (k * pny + j) * pnx + i;
          const inRock = solid(Math.round((x - x0) / cell), Math.round((y - y0) / cell), Math.round((z - z0) / cell));
          // 255 = "inside rock, no data" marker handled by the dilation pass
          out[o] = inRock ? 255 : Math.min(254, Math.round(skyVis(x, y, z) * 254));
        }
      }
    }
    parentPort!.postMessage({ type: 'done' });
  }
});
