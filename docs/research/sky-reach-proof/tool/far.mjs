// builds far versions of the baked room: a voxel shell with averaged colour, then meshopt simplification
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier as MS } from '/Users/raynos/projects/game-demos/brasscap-clean-room/node_modules/meshoptimizer/index.js';
await MS.ready; const D = '/private/tmp/claude-501/s/418837297372/scratchpad/out/sky/', t0 = Date.now();
const rd = (n, A) => { const b = readFileSync(D + n); return new A(b.buffer, b.byteOffset, b.byteLength / A.BYTES_PER_ELEMENT); };
const H = Number(process.argv[2] ?? 2), lo = [-260, 20, -260], N = [Math.ceil(520 / H), Math.ceil(470 / H), Math.ceil(520 / H)], id = (x, y, z) => x + N[0] * (y + N[1] * z), M = N[0] * N[1] * N[2];
const acc = new Float32Array(M * 7); // area, colour rgb (linear), position
const lin = (v) => v * v / 65025 * 4, enc = (v) => Math.max(0, Math.min(255, Math.round(Math.sqrt(v / 4) * 255)));
let area = { solid: 0, leaf: 0 }, up = 0;
for (const [k, w] of [['solid', 1], ['leaf', 0.45]]) {
  const p = rd(k + '.pos', Float32Array), c = rd(k + '.col', Uint8Array), ix = rd(k + '.idx', Uint32Array);
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, d = ix[i + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[d] - p[a], vy = p[d + 1] - p[a + 1], vz = p[d + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, S = Math.hypot(nx, ny, nz) / 2; if (!(S > 0)) continue; area[k] += S; if (ny / S / 2 > 0.7) up += S;
    const n = Math.max(1, Math.min(4000, Math.ceil(S / (H * H * 0.06)))), q = Math.ceil(Math.sqrt(n)), sw = S * w / (q * q), ca = ix[i] * 4, cb = ix[i + 1] * 4, cd = ix[i + 2] * 4;
    for (let s = 0; s < q; s++) for (let t = 0; t < q; t++) { let u = (s + 0.5) / q, v = (t + 0.5) / q; if (u + v > 1) { u = 1 - u; v = 1 - v; } const o = 1 - u - v, x = p[a] + ux * u + vx * v, y = p[a + 1] + uy * u + vy * v, z = p[a + 2] + uz * u + vz * v;
      const X = Math.floor((x - lo[0]) / H), Y = Math.floor((y - lo[1]) / H), Z = Math.floor((z - lo[2]) / H); if (X < 1 || Y < 1 || Z < 1 || X >= N[0] - 1 || Y >= N[1] - 1 || Z >= N[2] - 1) continue; const g = id(X, Y, Z) * 7;
      acc[g] += sw; for (let e = 0; e < 3; e++) acc[g + 1 + e] += sw * lin(c[ca + e] * o + c[cb + e] * u + c[cd + e] * v); acc[g + 4] += sw * x; acc[g + 5] += sw * y; acc[g + 6] += sw * z; } } }
const occ = new Uint8Array(M); let n1 = 0; for (let i = 0; i < M; i++) if (acc[i * 7] > 0.22 * H * H) { occ[i] = 1; n1++; }
// outside = reachable through empty cells; what is not is the inside of an island
const out = new Uint8Array(M), st = [0]; out[0] = 1; const dl = [1, -1, N[0], -N[0], N[0] * N[1], -N[0] * N[1]]; while (st.length) { const i = st.pop(); for (const d of dl) { const j = i + d; if (j >= 0 && j < M && !out[j] && !occ[j]) { out[j] = 1; st.push(j); } } }
const vid = new Map(), P = [], C = [], I = [];
const vert = (x, y, z) => { const k = id(x, y, z); let v = vid.get(k); if (v !== undefined) return v; const s = new Float64Array(7); for (let a = -1; a <= 0; a++) for (let b = -1; b <= 0; b++) for (let c = -1; c <= 0; c++) { const g = id(x + a, y + b, z + c); if (occ[g]) for (let e = 0; e < 7; e++) s[e] += acc[g * 7 + e]; }
  v = P.length / 3; if (s[0] > 0) { const gx = lo[0] + x * H, gy = lo[1] + y * H, gz = lo[2] + z * H; P.push(s[4] / s[0] * 0.7 + gx * 0.3, s[5] / s[0] * 0.7 + gy * 0.3, s[6] / s[0] * 0.7 + gz * 0.3); C.push(s[1] / s[0], s[2] / s[0], s[3] / s[0]); } else { P.push(lo[0] + x * H, lo[1] + y * H, lo[2] + z * H); C.push(0.2, 0.2, 0.2); } vid.set(k, v); return v; };
const quad = (a, b, c, d) => I.push(a, b, c, a, c, d);
for (let z = 1; z < N[2] - 1; z++) for (let y = 1; y < N[1] - 1; y++) for (let x = 1; x < N[0] - 1; x++) { const i = id(x, y, z); if (out[i]) continue;
  if (out[i + 1]) quad(vert(x + 1, y, z), vert(x + 1, y + 1, z), vert(x + 1, y + 1, z + 1), vert(x + 1, y, z + 1)); if (out[i - 1]) quad(vert(x, y, z), vert(x, y, z + 1), vert(x, y + 1, z + 1), vert(x, y + 1, z));
  if (out[i + dl[2]]) quad(vert(x, y + 1, z), vert(x, y + 1, z + 1), vert(x + 1, y + 1, z + 1), vert(x + 1, y + 1, z)); if (out[i - dl[2]]) quad(vert(x, y, z), vert(x + 1, y, z), vert(x + 1, y, z + 1), vert(x, y, z + 1));
  if (out[i + dl[4]]) quad(vert(x, y, z + 1), vert(x + 1, y, z + 1), vert(x + 1, y + 1, z + 1), vert(x, y + 1, z + 1)); if (out[i - dl[4]]) quad(vert(x, y, z), vert(x, y + 1, z), vert(x + 1, y + 1, z), vert(x + 1, y, z)); }
const pos = Float32Array.from(P), col = Float32Array.from(C, (v) => Math.sqrt(v / 4)), idx = Uint32Array.from(I);
console.log(`voxel ${H} m: ${n1} cells filled, shell ${idx.length / 3} triangles, ${pos.length / 3} vertices; area solid ${Math.round(area.solid)} m2 leaf ${Math.round(area.leaf)} m2, facing up ${Math.round(up)}; ${(Date.now() - t0) / 1000} s`);
for (const [name, tris] of [['far100k', 100000], ['far20k', 20000], ['far5k', 5000]]) {
  const [r, err] = MS.simplifyWithAttributes(idx, pos, 3, col, 3, [0.6, 0.6, 0.6], null, tris * 3, 0.2, ['Prune']);
  const map = new Map(), rp = [], rc = [], ri = new Uint32Array(r.length); for (let i = 0; i < r.length; i++) { let v = map.get(r[i]); if (v === undefined) { v = rp.length / 3; map.set(r[i], v); rp.push(pos[r[i] * 3], pos[r[i] * 3 + 1], pos[r[i] * 3 + 2]); rc.push(...[0, 1, 2].map((e) => Math.round(Math.min(1, col[r[i] * 3 + e]) * 255)), 255); } ri[i] = v; }
  writeFileSync(D + name + '.pos', Buffer.from(Float32Array.from(rp).buffer)); writeFileSync(D + name + '.col', Buffer.from(Uint8Array.from(rc).buffer)); writeFileSync(D + name + '.idx', Buffer.from(ri.buffer));
  console.log(`${name}: ${r.length / 3} triangles, ${rp.length / 3} vertices, error ${(err * MS.getScale(pos, 3)).toFixed(2)} m, ${((rp.length / 3) * 16 + r.length * 4) / 1024 | 0} KB raw`); }
