// The room's own rock baker (its tools/bake/bake.ts and worker.ts), run in plain Node: density -> surface -> sky -> pieces.
// Changed: where it writes, four workers, no debug map, and "travel" adds the wide roads' cuts (src/travel.ts).
//   node tools/bake/bake.ts <out folder> [travel]
import { Worker } from 'node:worker_threads';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APRON, INTERIOR_MATS, ZONE } from '../../src/room/world/layout.ts';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const outDir = args[0]!;
const argVal = (name: string, def: number) => {
  const i = args.indexOf(name);
  return i >= 0 ? Number(args[i + 1]) : def;
};

const t0 = performance.now();
const lap = (label: string) => console.log(`[bake] ${label} (${((performance.now() - t0) / 1000).toFixed(1)}s)`);

// ---------------------------------------------------------------- grid
const cell = argVal('--cell', 2);
const x0 = -APRON;
const z0 = -APRON;
const y0 = 0;
const nx = Math.round((ZONE + 2 * APRON) / cell) + 1;
const nz = nx;
const ny = Math.round(ZONE / cell) + 3;
const grid = { nx, ny, nz, cell, x0, y0, z0 };
const N = nx * ny * nz;
const volSab = new SharedArrayBuffer(N * 4);
const matSab = new SharedArrayBuffer(N);
const vol = new Float32Array(volSab);
const mats = new Uint8Array(matSab);
const vi = (ix: number, iy: number, iz: number) => (iz * nx + ix) * ny + iy;

// ---------------------------------------------------------------- workers
const nWorkers = 4;   // the Mac is shared
const workers = Array.from(
  { length: nWorkers },
  () =>
    new Worker(join(here, 'worker.ts'), {
      workerData: { grid, vol: volSab, mats: matSab, travel: args.includes('travel') },
    }),
);
function runJobs(jobs: any[]): Promise<void> {
  return new Promise((resolve, reject) => {
    let next = 0;
    let done = 0;
    if (jobs.length === 0) return resolve();
    for (const w of workers) {
      const feed = () => {
        if (next < jobs.length) w.postMessage(jobs[next++]);
      };
      w.removeAllListeners('message');
      w.removeAllListeners('error');
      w.on('error', reject);
      w.on('message', () => {
        done++;
        if (done === jobs.length) resolve();
        else feed();
      });
      feed();
    }
  });
}
function ranges(n: number, parts: number): [number, number][] {
  const out: [number, number][] = [];
  const size = Math.ceil(n / parts);
  for (let a = 0; a < n; a += size) out.push([a, Math.min(n, a + size)]);
  return out;
}

async function main() {
  // ---- 1. density
  await runJobs(ranges(nz, nWorkers * 6).map(([zFrom, zTo]) => ({ type: 'density', zFrom, zTo })));
  // Close the canyons where they run off the apron: the world's edge is a
  // headwall of rock up to the plain, never a hole.
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      if (ix > 1 && iz > 1 && ix < nx - 2 && iz < nz - 2) continue;
      for (let iy = 0; iy < ny; iy++) {
        const y = y0 + iy * cell;
        const i = vi(ix, iy, iz);
        vol[i] = Math.max(vol[i]!, Math.min(4, 247.5 - y));
      }
    }
  }
  lap(`density ${nx}x${ny}x${nz} @ ${cell}m`);

  // ---- 2. surface nets: full detail inside the cube, half detail on the apron
  let pos: number[] = [];
  let vmat: number[] = [];
  const tris: number[] = [];
  const triCell: number[] = []; // owning lattice sample (fine coords) per triangle vertex
  const corner = new Float32Array(8);
  const cornerMat = new Uint8Array(8);
  const EDGES = [
    [0, 1], [2, 3], [4, 5], [6, 7], // x
    [0, 2], [1, 3], [4, 6], [5, 7], // y
    [0, 4], [1, 5], [2, 6], [3, 7], // z
  ];
  const extract = (S: number, include: (wx: number, wz: number) => boolean) => {
    const cnx = Math.floor((nx - 1) / S);
    const cny = Math.floor((ny - 1) / S);
    const cnz = Math.floor((nz - 1) / S);
    const cellVert = new Int32Array(cnx * cny * cnz).fill(-1);
    const ci = (x: number, y: number, z: number) => (z * cnx + x) * cny + y;
    const sv = (x: number, y: number, z: number) => vi(x * S, y * S, z * S);
    const step = cell * S;
    for (let z = 0; z < cnz; z++) {
      for (let x = 0; x < cnx; x++) {
        if (!include(x0 + (x + 0.5) * step, z0 + (z + 0.5) * step)) continue;
        for (let y = 0; y < cny; y++) {
          let mask = 0;
          for (let c = 0; c < 8; c++) {
            const i = sv(x + (c & 1), y + ((c >> 1) & 1), z + ((c >> 2) & 1));
            const d = vol[i]!;
            corner[c] = d;
            cornerMat[c] = mats[i]!;
            if (d > 0) mask |= 1 << c;
          }
          if (mask === 0 || mask === 255) continue;
          let sx = 0;
          let sy = 0;
          let sz = 0;
          let n = 0;
          for (const [a, b] of EDGES) {
            const da = corner[a!]!;
            const db = corner[b!]!;
            if (da > 0 === db > 0) continue;
            const t = da / (da - db);
            sx += (a! & 1) + ((b! & 1) - (a! & 1)) * t;
            sy += ((a! >> 1) & 1) + (((b! >> 1) & 1) - ((a! >> 1) & 1)) * t;
            sz += ((a! >> 2) & 1) + (((b! >> 2) & 1) - ((a! >> 2) & 1)) * t;
            n++;
          }
          // material: the solid corner nearest the surface
          let bm = 0;
          let bd = Infinity;
          for (let c = 0; c < 8; c++) {
            if (corner[c]! > 0 && corner[c]! < bd) {
              bd = corner[c]!;
              bm = cornerMat[c]!;
            }
          }
          cellVert[ci(x, y, z)] = pos.length / 3;
          pos.push(x0 + (x + sx / n) * step, y0 + (y + sy / n) * step, z0 + (z + sz / n) * step);
          vmat.push(bm);
        }
      }
    }
    const quad = (a: number, b: number, c: number, d: number, flip: boolean, x: number, y: number, z: number) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (flip) {
        const t = b;
        b = d;
        d = t;
      }
      // split along the shorter diagonal
      const dac = (pos[a * 3]! - pos[c * 3]!) ** 2 + (pos[a * 3 + 1]! - pos[c * 3 + 1]!) ** 2 + (pos[a * 3 + 2]! - pos[c * 3 + 2]!) ** 2;
      const dbd = (pos[b * 3]! - pos[d * 3]!) ** 2 + (pos[b * 3 + 1]! - pos[d * 3 + 1]!) ** 2 + (pos[b * 3 + 2]! - pos[d * 3 + 2]!) ** 2;
      if (dac <= dbd) tris.push(a, b, c, a, c, d);
      else tris.push(a, b, d, b, c, d);
      triCell.push(x * S, y * S, z * S, x * S, y * S, z * S);
    };
    for (let z = 1; z < cnz; z++) {
      for (let x = 1; x < cnx; x++) {
        for (let y = 1; y < cny; y++) {
          const d0 = vol[sv(x, y, z)]! > 0;
          if (d0 !== vol[sv(x + 1, y, z)]! > 0)
            quad(cellVert[ci(x, y - 1, z - 1)]!, cellVert[ci(x, y, z - 1)]!, cellVert[ci(x, y, z)]!, cellVert[ci(x, y - 1, z)]!, !d0, x, y, z);
          if (d0 !== vol[sv(x, y + 1, z)]! > 0)
            quad(cellVert[ci(x - 1, y, z - 1)]!, cellVert[ci(x - 1, y, z)]!, cellVert[ci(x, y, z)]!, cellVert[ci(x, y, z - 1)]!, !d0, x, y, z);
          if (d0 !== vol[sv(x, y, z + 1)]! > 0)
            quad(cellVert[ci(x - 1, y - 1, z)]!, cellVert[ci(x, y - 1, z)]!, cellVert[ci(x, y, z)]!, cellVert[ci(x - 1, y, z)]!, !d0, x, y, z);
        }
      }
    }
  };
  const EDGE = 24; // fine detail runs this far past the cube
  extract(1, (wx, wz) => wx > -EDGE - 2 && wx < ZONE + EDGE + 2 && wz > -EDGE - 2 && wz < ZONE + EDGE + 2);
  const fineTris = tris.length / 3;
  extract(2, (wx, wz) => !(wx > -EDGE + 3 && wx < ZONE + EDGE - 3 && wz > -EDGE + 3 && wz < ZONE + EDGE - 3));
  const nVerts = pos.length / 3;
  const posSab = new SharedArrayBuffer(nVerts * 12);
  const P = new Float32Array(posSab);
  P.set(pos);
  pos = [];
  console.log(`[bake] fine tris ${fineTris}, apron tris ${tris.length / 3 - fineTris}`);
  lap(`surface nets: ${nVerts} verts, ${tris.length / 3} tris`);

  // ---- 3. normals from the density gradient, then AO + sky visibility
  const nrmSab = new SharedArrayBuffer(nVerts * 12);
  const Nrm = new Float32Array(nrmSab);
  const sample = (x: number, y: number, z: number): number => {
    const fx = Math.min(nx - 1.001, Math.max(0, (x - x0) / cell));
    const fy = Math.min(ny - 1.001, Math.max(0, (y - y0) / cell));
    const fz = Math.min(nz - 1.001, Math.max(0, (z - z0) / cell));
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const ty = fy - iy;
    const tz = fz - iz;
    const c = (a: number, b: number, cc: number) => Math.max(-6, Math.min(6, vol[vi(ix + a, iy + b, iz + cc)]!));
    const x00 = c(0, 0, 0) + (c(1, 0, 0) - c(0, 0, 0)) * tx;
    const x10 = c(0, 1, 0) + (c(1, 1, 0) - c(0, 1, 0)) * tx;
    const x01 = c(0, 0, 1) + (c(1, 0, 1) - c(0, 0, 1)) * tx;
    const x11 = c(0, 1, 1) + (c(1, 1, 1) - c(0, 1, 1)) * tx;
    const ya = x00 + (x10 - x00) * ty;
    const yb = x01 + (x11 - x01) * ty;
    return ya + (yb - ya) * tz;
  };
  for (let i = 0; i < nVerts; i++) {
    const x = P[i * 3]!;
    const y = P[i * 3 + 1]!;
    const z = P[i * 3 + 2]!;
    const e = cell * 0.75;
    let gx = sample(x - e, y, z) - sample(x + e, y, z);
    let gy = sample(x, y - e, z) - sample(x, y + e, z);
    let gz = sample(x, y, z - e) - sample(x, y, z + e);
    const l = Math.hypot(gx, gy, gz) || 1;
    gx /= l;
    gy /= l;
    gz /= l;
    Nrm[i * 3] = gx;
    Nrm[i * 3 + 1] = gy;
    Nrm[i * 3 + 2] = gz;
  }
  const aoSab = new SharedArrayBuffer(nVerts * 2);
  await runJobs(ranges(nVerts, nWorkers * 8).map(([from, to]) => ({ type: 'ao', pos: posSab, nrm: nrmSab, out: aoSab, from, to })));
  const AO = new Uint8Array(aoSab);
  lap('ao + sky visibility');

  // ---- 4. chunking
  const CH = 32;
  const chunkOf = new Map<string, { g: number; cx: number; cy: number; cz: number; tris: number[] }>();
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t]!;
    const b = tris[t + 1]!;
    const c = tris[t + 2]!;
    const interior =
      INTERIOR_MATS.has(vmat[a]!) &&
      INTERIOR_MATS.has(vmat[b]!) &&
      INTERIOR_MATS.has(vmat[c]!) &&
      AO[a * 2 + 1]! < 14 &&
      AO[b * 2 + 1]! < 14 &&
      AO[c * 2 + 1]! < 14;
    const g = interior ? 1 : 0;
    const cx = Math.floor(triCell[t]! / CH);
    const cy = Math.floor(triCell[t + 1]! / CH);
    const cz = Math.floor(triCell[t + 2]! / CH);
    const key = `${g}:${cx}:${cy}:${cz}`;
    let ch = chunkOf.get(key);
    if (!ch) chunkOf.set(key, (ch = { g, cx, cy, cz, tris: [] }));
    ch.tris.push(a, b, c);
  }
  const posParts: Float32Array[] = [];
  const attParts: Uint8Array[] = [];
  const idxParts: Uint16Array[] = [];
  const manifestChunks: any[] = [];
  let vOff = 0;
  let iOff = 0;
  const remap = new Int32Array(nVerts).fill(-1);
  for (const ch of chunkOf.values()) {
    const used: number[] = [];
    const idx = new Uint16Array(ch.tris.length);
    for (let i = 0; i < ch.tris.length; i++) {
      const g = ch.tris[i]!;
      if (remap[g] === -1) {
        remap[g] = used.length;
        used.push(g);
      }
      idx[i] = remap[g]!;
    }
    if (used.length > 65535) throw new Error('chunk too big for uint16 indices');
    const p = new Float32Array(used.length * 3);
    const a = new Uint8Array(used.length * 4);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    used.forEach((g, i) => {
      for (let c = 0; c < 3; c++) {
        const v = P[g * 3 + c]!;
        p[i * 3 + c] = v;
        if (v < min[c]!) min[c] = v;
        if (v > max[c]!) max[c] = v;
      }
      a[i * 4] = AO[g * 2]!;
      a[i * 4 + 1] = AO[g * 2 + 1]!;
      a[i * 4 + 2] = vmat[g]!;
      a[i * 4 + 3] = 0;
      remap[g] = -1;
    });
    posParts.push(p);
    attParts.push(a);
    idxParts.push(idx);
    manifestChunks.push({
      g: ch.g,
      v: used.length,
      i: idx.length,
      vo: vOff,
      io: iOff,
      min: min.map((v) => +v.toFixed(2)),
      max: max.map((v) => +v.toFixed(2)),
    });
    vOff += used.length;
    iOff += idx.length;
  }
  const cat = <T extends Float32Array | Uint8Array | Uint16Array>(parts: T[], Ctor: any): T => {
    const total = parts.reduce((s, p) => s + p.length, 0);
    const out = new Ctor(total);
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  };
  mkdirSync(outDir, { recursive: true });
  const buf = (a: ArrayBufferView) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
  writeFileSync(join(outDir, 'terrain.pos.bin'), buf(cat(posParts, Float32Array)));
  writeFileSync(join(outDir, 'terrain.att.bin'), buf(cat(attParts, Uint8Array)));
  writeFileSync(join(outDir, 'terrain.idx.bin'), buf(cat(idxParts, Uint16Array)));
  lap(`chunks: ${manifestChunks.length} (${manifestChunks.filter((c) => c.g === 1).length} interior)`);

  // ---- 5. heightmap of the top surface
  const H = new Float32Array(nx * nz);
  for (let z = 0; z < nz; z++) {
    for (let x = 0; x < nx; x++) {
      let h = 0;
      for (let y = ny - 2; y >= 0; y--) {
        const d = vol[vi(x, y, z)]!;
        if (d > 0) {
          const dUp = vol[vi(x, y + 1, z)]!;
          h = y0 + (y + d / (d - dUp)) * cell;
          break;
        }
      }
      H[z * nx + x] = h;
    }
  }
  writeFileSync(join(outDir, 'height.bin'), buf(H));

  // ---- 6. sky-visibility probe volume
  const pcell = 10;
  const pnx = Math.round((ZONE + 2 * APRON) / pcell) + 1;
  const pnz = pnx;
  const pny = Math.round(ZONE / pcell) + 1;
  const probeSab = new SharedArrayBuffer(pnx * pny * pnz);
  await runJobs(
    ranges(pnz, nWorkers * 4).map(([from, to]) => ({ type: 'probe', out: probeSab, px0: x0, py0: y0, pz0: z0, pcell, pnx, pny, pnz, from, to })),
  );
  const probe = new Uint8Array(probeSab);
  // Probes inside rock borrow from their open neighbours so filtering near walls stays sane.
  for (let pass = 0; pass < 3; pass++) {
    const src = probe.slice();
    for (let k = 0; k < pnz; k++)
      for (let j = 0; j < pny; j++)
        for (let i = 0; i < pnx; i++) {
          const o = (k * pny + j) * pnx + i;
          if (src[o] !== 255) continue;
          let s = 0;
          let n = 0;
          for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
            const ii = i + a!;
            const jj = j + b!;
            const kk = k + c!;
            if (ii < 0 || jj < 0 || kk < 0 || ii >= pnx || jj >= pny || kk >= pnz) continue;
            const v = src[(kk * pny + jj) * pnx + ii]!;
            if (v !== 255) {
              s += v;
              n++;
            }
          }
          if (n > 0) probe[o] = Math.round(s / n);
        }
  }
  for (let i = 0; i < probe.length; i++) if (probe[i] === 255) probe[i] = 0;
  writeFileSync(join(outDir, 'probe.bin'), Buffer.from(probe));
  lap('heightmap + probes');

  // ---- 7. manifest + debug map
  const manifest = {
    version: 1,
    cell,
    origin: [x0, y0, z0],
    dims: [nx, ny, nz],
    verts: vOff,
    indices: iOff,
    chunks: manifestChunks,
    height: { nx, nz, cell, x0, z0 },
    probe: { nx: pnx, ny: pny, nz: pnz, cell: pcell, x0, y0, z0 },
  };
  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest));
  lap('done');
  for (const w of workers) await w.terminate();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
