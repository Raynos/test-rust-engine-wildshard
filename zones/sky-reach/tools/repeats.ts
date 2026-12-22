// How much of the merged scenery is the same thing over and over? Splits every merged mesh into its loose
// parts, finds runs of parts that repeat with a different place, turn or size, and adds up what copies would save.
import { Vector3 } from 'three';
import { buildRoom } from '../src/build-room.ts';
const { scene } = buildRoom(0.01), seen = new Set<unknown>();
interface Part { v0: number; v1: number; tris: number; sig: string; tint: string; f: number[]; mesh: number }
const parts: Part[] = []; let whole = 0, meshNo = 0;
const a = new Vector3(), b = new Vector3(), c = new Vector3(), x = new Vector3(), y = new Vector3(), z = new Vector3();
scene.traverse((o: any) => {
  if (!o.isMesh || seen.has(o.geometry) || !o.material.uniforms?.uDissolve || !o.visible) return;
  const g = o.geometry; seen.add(g); meshNo++;
  const p = g.attributes.position.array, col = g.attributes.color.array, mat = g.attributes.aMat.array, n = p.length / 3, ix = g.index.array, end = Math.min(ix.length, g.drawRange.start + g.drawRange.count), up = new Int32Array(n).map((_, i) => i), find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  // Parts are runs of points: join by triangles, then by overlapping ranges.
  const tri = new Uint32Array(n);
  for (let t = g.drawRange.start; t < end; t += 3) { const r = Math.min(find(ix[t]), find(ix[t + 1]), find(ix[t + 2])); up[find(ix[t])] = r; up[find(ix[t + 1])] = r; up[find(ix[t + 2])] = r; tri[Math.min(ix[t], ix[t + 1], ix[t + 2])]++; whole++; }
  for (let s = 0; s < n;) {
    let e = s + 1; const r = find(s); while (e < n && find(e) === r) e++;
    let tris = 0; for (let i = s; i < e; i++) tris += tri[i];
    if (tris) {
      a.fromArray(p, s * 3); let j = s + 1, k; const far = () => b.fromArray(p, j * 3).sub(a).length();
      let best = 0, at = s + 1; for (j = s + 1; j < e; j++) { const d = far(); if (d > best * 1.0001) { best = d; at = j; } }
      j = at; x.fromArray(p, j * 3).sub(a); const size = x.length() || 1; x.divideScalar(size); let off = 0; k = s;
      for (let i = s + 1; i < e; i++) { c.fromArray(p, i * 3).sub(a); c.addScaledVector(x, -c.dot(x)); const l = c.length(); if (l > off * 1.0001) { off = l; k = i; y.copy(c); } }
      if (off < 1e-6) y.set(0, 1, 0); y.normalize(); z.crossVectors(x, y);
      let sig = `${e - s}/${tris}/${mat[s * 4]}/${j - s}/${k - s}`, tint = '';
      for (let i = s; i < e; i += Math.max(1, (e - s) >> 3)) { c.fromArray(p, i * 3).sub(a).divideScalar(size); sig += `,${Math.round(c.dot(x) * 60)},${Math.round(c.dot(y) * 60)},${Math.round(c.dot(z) * 60)}`; }
      tint = `${col[s * 4]},${col[s * 4 + 1]},${col[s * 4 + 2]}`;
      parts.push({ v0: s, v1: e, tris, sig, tint, f: [...a.toArray(), ...x.toArray(), ...y.toArray(), ...z.toArray(), size], mesh: meshNo });
    }
    s = e;
  }
});
const rel = (p: Part, q: Part): string => { if (p.mesh !== q.mesh) return `x${Math.random()}`; const d = [0, 1, 2].map((i) => q.f[i] - p.f[i]), out = [q.f[12] / p.f[12] * 30]; for (let r = 0; r < 3; r++) { const e = p.f.slice(3 + r * 3, 6 + r * 3); out.push((d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / p.f[12] * 20); for (let s = 0; s < 2; s++) { const w = q.f.slice(3 + s * 3, 6 + s * 3); out.push((w[0] * e[0] + w[1] * e[1] + w[2] * e[2]) * 12); } } return out.map(Math.round).join(); };
// Every description becomes a number once, so comparing long runs is cheap.
const names = new Map<string, number>(), id = (t: string): number => { let n = names.get(t); if (n === undefined) names.set(t, (n = names.size + 1)); return n; };
const shape = Int32Array.from(parts, (p) => id(p.sig)), step = Int32Array.from(parts, (p, i) => (i ? id(rel(parts[i - 1], p)) : 0)), used = new Uint8Array(parts.length);
const by: [string, number, number, number][] = [];
for (const L of [400, 256, 180, 128, 90, 64, 45, 32, 22, 16, 11, 8, 6, 4, 3, 2, 1]) {
  const groups = new Map<number, number[]>();
  for (let i = 0; i + L <= parts.length; i++) {
    if (used[i]) continue;
    let h1 = shape[i], h2 = shape[i] ^ 0x5bd1e995, k = 1;
    for (; k < L && !used[i + k]; k++) { const t = Math.imul(shape[i + k], 0x9e3779b1) ^ step[i + k]; h1 = Math.imul(h1 ^ t, 16777619); h2 = Math.imul(h2 ^ (t >>> 7) ^ t, 0x85ebca6b); }
    if (k < L) continue;
    const h = (h1 >>> 0) * 2097152 + ((h2 >>> 0) & 2097151); (groups.get(h) ?? groups.set(h, []).get(h)!).push(i);
  }
  let saved = 0, kinds = 0, copies = 0;
  for (const list of [...groups.values()].sort((p, q) => q.length - p.length)) {
    const take: number[] = []; let last = -L; for (const i of list) { if (i < last + L) continue; let free = true; for (let k = 0; k < L; k++) if (used[i + k]) { free = false; break; } if (free) { take.push(i); last = i; } }
    let tris = 0; for (let k = 0; k < L; k++) tris += parts[take[0] + k]?.tris ?? 0;
    if (take.length < 3 || tris < 48) continue;
    for (const i of take) for (let k = 0; k < L; k++) used[i + k] = 1; saved += tris * (take.length - 1); kinds++; copies += take.length;
  }
  by.push([`runs of ${L}`, kinds, copies, saved]);
}
console.log(`${whole} triangles in ${parts.length} parts`); for (const r of by) console.log(r.join('  ')); console.log('saved', by.reduce((s, r) => s + r[3], 0));
