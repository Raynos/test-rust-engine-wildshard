// bun draw.ts <room> [yawDeg] [pitchDeg]   draws emit-<room>/ on the CPU, from the files alone: no room code, no GPU.
// Flat grey by face direction, tinted by vertex colour when the room stores one. Only to show the shapes are real.
import { createCanvas } from '@napi-rs/canvas';
import { readFileSync, writeFileSync } from 'node:fs';
const [room, yaw = '35', pitch = '38', span = '620'] = process.argv.slice(2);
const dir = `${import.meta.dir}/emit-${room}/`, D = readFileSync(dir + 'data.bin'), X = JSON.parse(readFileSync(dir + 'index.json', 'utf8'));
const T: any = { Float32Array, Uint32Array, Uint16Array, Uint8Array, Int8Array, Int16Array, Uint8ClampedArray, Int32Array };
const arr = (r: any) => { const A = T[r.type]; return new A(D.buffer.slice(D.byteOffset + r.at, D.byteOffset + r.at + r.n * A.BYTES_PER_ELEMENT)); };
const W = 1200, H = 800, z = new Float32Array(W * H).fill(1e9), px = new Uint8ClampedArray(W * H * 4).fill(255);
for (let i = 0; i < W * H; i++) { px[i * 4] = 190; px[i * 4 + 1] = 208; px[i * 4 + 2] = 222; }
const a = (+yaw * Math.PI) / 180, p = (+pitch * Math.PI) / 180, k = W / +span, mid = Number(process.env.MID ?? 0);
const ca = Math.cos(a), sa = Math.sin(a), cp = Math.cos(p), sp = Math.sin(p);
let drawn = 0;
const geos = X.geometries.map(() => null as any);
for (const o of X.placements) {
  if (!o.shown || /sky|dome|cloud|range|backdrop|far|haze|mist|fog/i.test(o.name ?? '')) continue;
  const g = X.geometries[o.geo], pa = g.attrs.position; if (!pa) continue;
  const G = (geos[o.geo] ??= { P: arr(pa), I: g.index ? arr(g.index) : null, C: g.attrs.color && !g.attrs.color.inst ? arr(g.attrs.color) : null });
  const s = pa.size, q = pa.norm && pa.type === 'Int16Array' ? 1 / 32767 : 1, n = G.I ? G.I.length : G.P.length / s, cs = g.attrs.color?.size, cn = g.attrs.color?.norm ? 1 / 255 : 1;
  const inst = o.inst?.m ? arr(o.inst.m) : null, N = inst ? o.inst.n : 1; if (o.inst && !inst) continue;
  const m = o.at, M = new Float64Array(16);
  for (let ii = 0; ii < N; ii++) {
    if (inst) { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) M[c * 4 + r] = m[r] * inst[ii * 16 + c * 4] + m[4 + r] * inst[ii * 16 + c * 4 + 1] + m[8 + r] * inst[ii * 16 + c * 4 + 2] + m[12 + r] * inst[ii * 16 + c * 4 + 3]; } else M.set(m);
    const v = (i: number) => { const x = G.P[i * s] * q, y = G.P[i * s + 1] * q, w = G.P[i * s + 2] * q; const X0 = M[0] * x + M[4] * y + M[8] * w + M[12], Y = M[1] * x + M[5] * y + M[9] * w + M[13] - mid, Z = M[2] * x + M[6] * y + M[10] * w + M[14]; const rx = X0 * ca - Z * sa, rz = X0 * sa + Z * ca; return [W / 2 + rx * k, H / 2 - (Y * cp - rz * sp) * k, -(rz * cp + Y * sp), X0, Y, Z]; };
    for (let t = 0; t + 2 < n; t += 3) {
      const i0 = G.I ? G.I[t] : t, i1 = G.I ? G.I[t + 1] : t + 1, i2 = G.I ? G.I[t + 2] : t + 2, A = v(i0), B = v(i1), C = v(i2);
      if (Math.abs(A[3]) > 262 || Math.abs(A[5]) > 262) continue;
      const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
      const den = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]); if (!den || x1 < x0 || y1 < y0) continue; drawn++;
      const ux = B[3] - A[3], uy = B[4] - A[4], uz = B[5] - A[5], wx = C[3] - A[3], wy = C[4] - A[4], wz = C[5] - A[5]; let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1;
      const lit = 0.38 + 0.62 * Math.abs((nx * 0.45 + ny * 0.8 + nz * 0.35) / l), col = G.C ? [Math.sqrt(G.C[i0 * cs] * cn), Math.sqrt(G.C[i0 * cs + 1] * cn), Math.sqrt(G.C[i0 * cs + 2] * cn)] : [0.78, 0.76, 0.72];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const b0 = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / den, b1 = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / den, b2 = 1 - b0 - b1; if (b0 < -0.001 || b1 < -0.001 || b2 < -0.001) continue;
        const d = b0 * A[2] + b1 * B[2] + b2 * C[2], at = y * W + x; if (d >= z[at]) continue; z[at] = d; px[at * 4] = 255 * col[0] * lit; px[at * 4 + 1] = 255 * col[1] * lit; px[at * 4 + 2] = 255 * col[2] * lit;
      }
    }
  }
}
const c = createCanvas(W, H), x = c.getContext('2d'), im = x.createImageData(W, H); im.data.set(px); x.putImageData(im, 0, 0);
writeFileSync(`${import.meta.dir}/draw-${room}.png`, c.toBuffer('image/png')); console.log(room, 'triangles drawn', drawn);
