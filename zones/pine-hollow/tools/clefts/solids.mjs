// Reads a .solid that bin52/solid wrote. near(x, y, z, r): all solid triangles whose box comes within r metres, in the zone's metres.
import { readFileSync } from 'node:fs'; import { zstdDecompressSync } from 'node:zlib';
export function open(path) {
  const f = readFileSync(path); if (f.toString('latin1', 0, 8) !== 'WSSOLID1') throw new Error('no .solid'); const len = Number(f.readBigUInt64LE(8)), t = f.subarray(16, 16 + len), raw = f.subarray(16 + len);
  const pagesN = t.readUInt32LE(4), shapesN = t.readUInt32LE(8), F = (o) => t.readFloatLE(o), U = (o) => t.readUInt32LE(o);
  const pages = Array.from({ length: pagesN }, (_, i) => { const o = 32 + i * 64; return { min: [F(o), F(o + 4), F(o + 8)], max: [F(o + 12), F(o + 16), F(o + 20)], at: U(o + 24), stored: U(o + 28), kind: U(o + 40) }; });
  const shapes = Array.from({ length: shapesN }, (_, i) => { const o = 32 + pagesN * 64 + i * 40; return { min: [F(o), F(o + 4), F(o + 8)], max: [F(o + 12), F(o + 16), F(o + 20)], page: U(o + 24), leaf: U(o + 28), leaves: U(o + 32) }; }), done = new Map();
  const page = (n) => { if (done.has(n)) return done.get(n); const p = pages[n], s = raw.subarray(p.at, p.at + p.stored); if (s.readUInt32LE(0) !== 0xFD2FB528) throw new Error(`page ${n} is packed with tables, not zstd`); const k = zstdDecompressSync(s), out = Buffer.from(k), kind = k.readUInt32LE(0), n1 = k.readUInt32LE(4), n2 = k.readUInt32LE(8), lists = kind === 2 ? [[32, n2, 52]] : [[32, n1, 6], [32 + n1 * 6, n2, 6]];
    for (const [at, m, wide] of lists) for (let i = 0; i < m; i++) for (let b = 0; b < wide; b++) out[at + i * wide + b] = k[at + b * m + i];
    const origin = [k.readFloatLE(16), k.readFloatLE(20), k.readFloatLE(24)], step = k.readFloatLE(28); let r;
    if (kind === 2) r = { copies: Array.from({ length: n2 }, (_, i) => ({ m: Array.from({ length: 12 }, (_, j) => out.readFloatLE(32 + i * 52 + j * 4)), shape: out.readUInt32LE(32 + i * 52 + 48) })) };
    else { const T = 32 + n1 * 6; for (let a = 38; a < T; a += 2) out.writeUInt16LE((out.readUInt16LE(a) + out.readUInt16LE(a - 6)) & 65535, a); let next = 0; for (let a = T; a < T + n2 * 6; a += 2) { const v = (next - out.readUInt16LE(a)) & 65535; out.writeUInt16LE(v, a); next = Math.max(next, v + 1); }
      const pt = (i) => [0, 1, 2].map((c) => origin[c] + step * out.readUInt16LE(32 + i * 6 + c * 2)); r = { tris: Array.from({ length: n2 }, (_, i) => [0, 1, 2].map((c) => pt(out.readUInt16LE(T + i * 6 + c * 2)))), kinds: [...out.subarray(T + n2 * 6, T + n2 * 7)] }; }
    done.set(n, r); return r; };
  const near = (x, y, z, r) => { const c = [x, y, z], hit = (lo, hi) => c.every((v, i) => lo[i] <= v + r && hi[i] >= v - r), out = [], add = (t, kind, from) => { const lo = [0, 1, 2].map((i) => Math.min(t[0][i], t[1][i], t[2][i])), hi = [0, 1, 2].map((i) => Math.max(t[0][i], t[1][i], t[2][i])); if (hit(lo, hi) && (t[0] + '' !== t[1] + '')) out.push({ t, kind, from }); };
    pages.forEach((p, n) => { if (p.kind === 1 || !hit(p.min, p.max)) return; const g = page(n); if (p.kind === 0) g.tris.forEach((t, i) => add(t, g.kinds[i], 'land')); else for (const { m, shape } of g.copies) { const s = shapes[shape], q = page(s.page); for (let i = s.leaf * 8; i < (s.leaf + s.leaves) * 8; i++) add(q.tris[i].map((v) => [0, 1, 2].map((k) => m[k * 4] * v[0] + m[k * 4 + 1] * v[1] + m[k * 4 + 2] * v[2] + m[k * 4 + 3])), q.kinds[i], `shape ${shape}`); } });
    return out; };
  return { pages, shapes, near };
}
/** Heights at which the vertical line through (x, z) meets the triangles, top first. */
export const column = (tris, x, z) => { const out = []; for (const { t: [a, b, c], from } of tris) { const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-9) continue; const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d; if (u >= 0 && v >= 0 && u + v <= 1) out.push({ y: u * a[1] + v * b[1] + (1 - u - v) * c[1], from }); } return out.sort((p, q) => q.y - p.y); };
