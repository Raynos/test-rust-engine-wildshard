// Finds whole things that were merged into bigger shapes again and again (a lamp, a railing, a stall), and turns them back into copies.
import { BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Vector3, type Material, type Mesh, type Object3D } from 'three';

export interface RepeatOptions {
  /** Which meshes to look into. Every plain mesh if left out. */
  only?: (mesh: Mesh) => boolean;
  /** A thing with fewer triangles stays merged: a copy costs about as much as this many. */
  least?: number;
  /** A thing has no more triangles than this. Without it the longest runs win: a whole row of stalls three times, not one stall sixty times. */
  most?: number;
  /** A thing that stands in fewer places stays merged. */
  copies?: number;
  /** Metres a point of a copy may lie from where it was. */
  error?: number;
  /** How far a point's colour may be from the thing's colour times the copy's tint: 0.1 is a tenth. */
  shade?: number;
  /** Point data that may differ between copies; each copy then shows the first one's. For what follows from the place, such as `uv` in metres. */
  ignore?: readonly string[];
  /** A whole number for a point that must be the same in each copy: for data that is several things packed into one. */
  same?: (shape: BufferGeometry, point: number) => number;
  /** Makes the tint of a copy from the ratio of the stored colours. For colours that are not stored linear. */
  tint?: (ratio: Color) => Color;
}
export interface RepeatReport { /** Different things found. */ things: number; copies: number; /** Triangles before, and stored after. */ before: number; after: number }

interface Source { geometry: BufferGeometry; index: Uint32Array; meshes: Mesh[]; pos: Float32Array; group: number; from: number; to: number }
interface Fit { i: number; matrix: Matrix4; tint: Color }
/** Whole lengths of run to try, from long to short. */
const LENGTHS: number[] = []; for (let l = 1600; l >= 1; l = Math.min(l - 1, Math.floor(l / 1.12))) LENGTHS.push(l);
const P1 = 67108859, P2 = 67108837, B1 = 48611, B2 = 60013;

/**
 * Looks through merged meshes for things that stand in several places, turned, moved, sized or tinted. Each is stored once, as an InstancedMesh beside
 * the mesh it came from, and leaves that mesh. Nothing moves by more than `error`. Call it on finished scenery, before zone.add() or after.
 */
export function shareRepeats(root: Object3D, options: RepeatOptions = {}): RepeatReport {
  const { least = 48, most: largest = Infinity, copies: fewest = 3, error = 0.004, shade = 0.1, ignore = [], same, only, tint = (c) => c } = options;
  const sources = new Map<BufferGeometry, Source>(), groups = new Map<string, number>(), report: RepeatReport = { things: 0, copies: 0, before: 0, after: 0 };
  root.traverse((o) => {
    const mesh = o as Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || Array.isArray(mesh.material) || !mesh.parent || (only && !only(mesh))) return;
    const g = mesh.geometry, p = g.getAttribute('position'), known = sources.get(g);
    if (!p || g.morphAttributes.position) return;
    if (known) { if (known.meshes[0].material === mesh.material) known.meshes.push(mesh); return; }
    const key = `${(mesh.material as Material).uuid} ${Object.entries(g.attributes).map(([n, a]) => `${n}${a.itemSize}`).sort().join(' ')}`, all = g.index ? g.index.count : p.count, start = g.drawRange.start, end = Math.min(all, start + g.drawRange.count);
    if (!groups.has(key)) groups.set(key, groups.size);
    const pos = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { pos[i * 3] = p.getX(i); pos[i * 3 + 1] = p.getY(i); pos[i * 3 + 2] = p.getZ(i); }
    sources.set(g, { geometry: g, index: Uint32Array.from({ length: end - start }, (_, i) => (g.index ? g.index.getX(start + i) : start + i)), meshes: [mesh], pos, group: groups.get(key)!, from: 0, to: 0 });
  });

  // ---- every loose piece: which points, how many triangles, and a frame that turns and grows with it ----
  const first: number[] = [], last: number[] = [], tris: number[] = [], home: Source[] = [], frame: number[] = [], shapeOf: number[] = [];
  const names = new Map<string, number>(), id = (t: string): number => { let n = names.get(t); if (n === undefined) names.set(t, (n = names.size + 1)); return n; };
  const list = [...sources.values()];
  for (const s of list) {
    const n = s.pos.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, at = new Int32Array(n), reach = new Int32Array(n).fill(-1);
    for (let t = 0; t < s.index.length; t += 3) { const a = find(s.index[t]), b = find(s.index[t + 1]), c = find(s.index[t + 2]), low = Math.min(a, b, c); up[a] = low; up[b] = low; up[c] = low; at[Math.min(s.index[t], s.index[t + 1], s.index[t + 2])]++; }
    for (let i = 0; i < n; i++) reach[find(i)] = i;
    s.from = first.length;
    // A piece is a run of points. Pieces whose runs overlap count as one.
    for (let a = 0; a < n;) {
      let b = reach[find(a)]; for (let i = a; i <= b; i++) b = Math.max(b, reach[find(i)]);
      let count = 0; for (let i = a; i <= b; i++) count += at[i];
      if (count) { first.push(a); last.push(b + 1); tris.push(count); home.push(s); const f = framed(s.pos, a, b + 1); frame.push(...f.numbers); shapeOf.push(id(signature(s, a, b + 1, count, f))); report.before += count; }
      a = b + 1;
    }
    s.to = first.length;
  }

  /** The point furthest from the first, and the one furthest from the line between them, make a piece's own axes. */
  function framed(p: Float32Array, a: number, b: number): { numbers: number[]; far: number; off: number } {
    let far = a, best = 0, off = a, wide = 0;
    for (let i = a + 1; i < b; i++) { const d = Math.hypot(p[i * 3] - p[a * 3], p[i * 3 + 1] - p[a * 3 + 1], p[i * 3 + 2] - p[a * 3 + 2]); if (d > best * 1.01) { best = d; far = i; } }
    const size = best || 1, x = [0, 1, 2].map((k) => (p[far * 3 + k] - p[a * 3 + k]) / size), y = [0, 1, 0];
    for (let i = a + 1; i < b; i++) {
      const v = [0, 1, 2].map((k) => p[i * 3 + k] - p[a * 3 + k]), along = v[0] * x[0] + v[1] * x[1] + v[2] * x[2], w = v.map((q, k) => q - along * x[k]), d = Math.hypot(...w);
      if (d > wide * 1.01 && d > size * 1e-3) { wide = d; off = i; for (let k = 0; k < 3; k++) y[k] = w[k] / d; }
    }
    return { numbers: [p[a * 3], p[a * 3 + 1], p[a * 3 + 2], ...x, ...y, x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0], size], far, off };
  }
  function signature(s: Source, a: number, b: number, count: number, f: { numbers: number[]; far: number; off: number }): string {
    const q = f.numbers; let t = `${s.group}/${b - a}/${count}/${f.far - a}/${f.off - a}/${same ? same(s.geometry, a) : 0}`;
    for (let i = a; i < b; i += Math.max(1, (b - a) >> 3)) { const v = [0, 1, 2].map((k) => (s.pos[i * 3 + k] - q[k]) / q[12]); for (let r = 3; r < 12; r += 3) t += `,${Math.round((v[0] * q[r] + v[1] * q[r + 1] + v[2] * q[r + 2]) * 40)}`; }
    return t;
  }
  /** How a piece stands to the one before it, in that one's own axes. */
  const step = (i: number): string => {
    const p = (i - 1) * 13, q = i * 13; let t = `${Math.round((frame[q + 12] / frame[p + 12]) * 20)}`;
    for (let r = 3; r < 12; r += 3) { let d = 0; for (let k = 0; k < 3; k++) d += (frame[q + k] - frame[p + k]) * frame[p + r + k]; t += `,${Math.round((d / frame[p + 12]) * 20)}`; for (let c = 3; c < 9; c += 3) { let e = 0; for (let k = 0; k < 3; k++) e += frame[q + c + k] * frame[p + r + k]; t += `,${Math.round(e * 12)}`; } }
    return t;
  };

  // ---- runs of pieces that follow each other in the same way: whole things. The longest first ----
  const total = first.length, often = new Uint32Array(names.size + 1); for (const s of shapeOf) often[s]++;
  const link = new Float64Array(total), h1 = new Float64Array(total + 1), h2 = new Float64Array(total + 1), sum = new Float64Array(total + 1), used = new Uint8Array(total);
  /** How many pieces from here on belong to the same mesh and are none of them one of a kind. */
  const run = new Uint32Array(total + 1);
  const steps = new Map<string, number>(), stepId = (t: string): number => { let n = steps.get(t); if (n === undefined) steps.set(t, (n = steps.size + 1)); return n; };
  for (let i = 0; i < total; i++) {
    link[i] = (Math.imul(shapeOf[i], 0x9e3779b1) ^ (i > home[i].from && often[shapeOf[i]] >= fewest ? Math.imul(stepId(step(i)), 0x85ebca6b) : 0)) >>> 0;
    h1[i + 1] = (h1[i] * B1 + (link[i] % P1)) % P1; h2[i + 1] = (h2[i] * B2 + ((link[i] ^ 0x5bd1e995) >>> 0) % P2) % P2; sum[i + 1] = sum[i] + tris[i];
  }
  const relink = (): void => { for (let i = total - 1; i >= 0; i--) run[i] = used[i] || often[shapeOf[i]] < fewest ? 0 : 1 + (i + 1 < total && home[i + 1] === home[i] ? run[i + 1] : 0); };
  relink();
  const times = (a: number, b: number, m: number): number => (a * b) % m;
  const shared = new Map<Source, { shape: BufferGeometry; matrices: Matrix4[]; tints: Color[] }[]>();
  for (const L of LENGTHS) {
    if (L > total) continue;
    let w1 = 1, w2 = 1; for (let k = 1; k < L; k++) { w1 = times(w1, B1, P1); w2 = times(w2, B2, P2); }
    const seen = new Map<number, number[]>(), once = new Map<number, number>();
    for (let i = 0; i + L <= total; i++) {
      if (run[i] < L || sum[i + L] - sum[i] < least || sum[i + L] - sum[i] > largest) continue;
      const a = (h1[i + L] - times(h1[i + 1], w1, P1) + P1) % P1, b = (h2[i + L] - times(h2[i + 1], w2, P2) + P2) % P2, key = (a * 8388608 + ((b ^ Math.imul(shapeOf[i], 0x2545f491)) & 8388607)), before = once.get(key);
      if (before === undefined) once.set(key, i); else (seen.get(key) ?? seen.set(key, [before]).get(key)!).push(i);
    }
    let took = false;
    for (const starts of seen.values()) {
      if (starts.length < fewest) continue;
      const free: number[] = []; let next = -1;
      for (const i of starts) { if (i < next) continue; let ok = true; for (let k = 0; k < L && ok; k++) if (used[i + k]) ok = false; if (ok) { free.push(i); next = i + L; } }
      // Alike in outline; now point by point, and in colour. What fails with one may match another.
      for (let left = free, tries = 0; left.length >= fewest && tries < 6; tries++) {
        const lead = left[0], alike = (starts: readonly number[], N: number): { fits: Fit[]; rest: number[] } => {
          const fits: Fit[] = [], rest: number[] = [];
          for (const i of starts) { const m = i === starts[0] ? { matrix: new Matrix4(), tint: new Color(1, 1, 1) } : compare(starts[0], i, N); if (m) fits.push({ i, ...m }); else rest.push(i); }
          return { fits, rest };
        };
        let { fits, rest } = alike(left, L), N = L;
        left = rest; if (fits.length < fewest) continue;
        // The thing may be longer than the length tried: take in what comes before and after it, as long as that is the same in all.
        const starts = fits.map((f) => f.i), taking = new Set<number>(); for (const i of starts) for (let k = 0; k < L; k++) taking.add(i + k);
        const open = (at: number, by: number): boolean => at >= 0 && at < total && !used[at] && !taking.has(at) && home[at] === home[by];
        let after = 0, before = 0;
        const fits1 = (): boolean => sum[lead + L + after + 1] - sum[lead - before] <= largest, fits0 = (): boolean => sum[lead + L + after] - sum[lead - before - 1] <= largest;
        while (starts.every((i) => open(i + L + after, i) && link[i + L + after] === link[lead + L + after]) && fits1()) { for (const i of starts) taking.add(i + L + after); after++; }
        while (starts.every((i) => open(i - before - 1, i) && link[i - before] === link[lead - before] && shapeOf[i - before - 1] === shapeOf[lead - before - 1]) && fits0()) { before++; for (const i of starts) taking.add(i - before); }
        if (after + before) { const more = alike(starts.map((i) => i - before), L + after + before); if (!more.rest.length) { fits = more.fits; N = L + after + before; } }
        took = true; report.things++;
        const { shape, middle } = taken(fits[0].i, N), most = [0, 1, 2].map((k) => Math.max(...fits.map((f) => f.tint.toArray()[k]))), colour = shape.getAttribute('color');
        // The engine keeps tints up to 1 only: the shape takes the brightest copy's colour, and the others dim it.
        for (const f of fits) f.tint.setRGB(f.tint.r / most[0], f.tint.g / most[1], f.tint.b / most[2]);
        if (colour) for (let i = 0; i < colour.count; i++) for (let k = 0; k < 3; k++) colour.setComponent(i, k, colour.normalized ? Math.min(1, colour.getComponent(i, k) * most[k]) : colour.getComponent(i, k) * most[k]);
        for (const f of fits) {
          for (let k = 0; k < N; k++) used[f.i + k] = 1;
          const s = home[f.i], lists = shared.get(s) ?? shared.set(s, []).get(s)!; let own = lists.find((o) => o.shape === shape); if (!own) lists.push((own = { shape, matrices: [], tints: [] }));
          own.matrices.push(f.matrix.multiply(new Matrix4().makeTranslation(...middle))); own.tints.push(tint(f.tint)); report.copies++;
        }
        report.after += shape.index!.count / 3;
      }
    }
    if (took) relink();
  }

  /** Where run `b` stands if run `a` stood at the origin, or nothing when they are not the same thing. */
  function compare(a: number, b: number, L: number): { matrix: Matrix4; tint: Color } | null {
    const s = home[a], t = home[b], from = first[a], to = first[b], n = last[a + L - 1] - from;
    if (last[b + L - 1] - to !== n) return null;
    const fa = framed(s.pos, from, from + n), corner = (p: Float32Array, i: number): Vector3 => new Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    // The same three points in both, so the axes are the same even when two points are equally far.
    const axes = (p: Float32Array, base: number): { m: Matrix4; size: number } => { const o = corner(p, base), x = corner(p, base + fa.far - from).sub(o), size = x.length() || 1; x.divideScalar(size); const y = corner(p, base + fa.off - from).sub(o); y.addScaledVector(x, -y.dot(x)); if (y.lengthSq() < 1e-12) y.set(-x.y, x.z, x.x).addScaledVector(x, -(-x.y * x.x + x.z * x.y + x.x * x.z)); y.normalize(); return { m: new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y)).setPosition(o), size }; };
    const A = axes(s.pos, from), B = axes(t.pos, to), scale = B.size / A.size, matrix = B.m.multiply(new Matrix4().makeScale(scale, scale, scale)).multiply(A.m.invert()), v = new Vector3(), within = (error * Math.max(1, scale)) ** 2;
    for (let i = 0; i < n; i++) { v.fromArray(s.pos, (from + i) * 3).applyMatrix4(matrix); const o = (to + i) * 3; if ((v.x - t.pos[o]) ** 2 + (v.y - t.pos[o + 1]) ** 2 + (v.z - t.pos[o + 2]) ** 2 > within) return null; }
    const ga = s.geometry.attributes, gb = t.geometry.attributes, tone = new Color(1, 1, 1);
    for (const name in ga) {
      if (name === 'position' || ignore.includes(name)) continue;
      const p = ga[name], q = gb[name];
      if (name === 'normal') { for (let i = 0; i < n; i++) { v.set(p.getX(from + i), p.getY(from + i), p.getZ(from + i)).transformDirection(matrix); if (v.x * q.getX(to + i) + v.y * q.getY(to + i) + v.z * q.getZ(to + i) < 0.95 * Math.hypot(q.getX(to + i), q.getY(to + i), q.getZ(to + i))) return null; } continue; }
      if (name === 'color') {
        const ratio = [1, 1, 1]; for (let k = 0; k < 3; k++) { let x = 0, y = 0; for (let i = 0; i < n; i++) { x += p.getComponent(from + i, k); y += q.getComponent(to + i, k); } ratio[k] = x > 1e-6 ? y / x : 1; }
        for (let i = 0; i < n; i++) { let most = 0.04; for (let k = 0; k < 3; k++) most = Math.max(most, q.getComponent(to + i, k)); for (let k = 0; k < p.itemSize; k++) if (Math.abs(p.getComponent(from + i, k) * (ratio[k] ?? 1) - q.getComponent(to + i, k)) > shade * (k < 3 ? most : 1)) return null; }
        tone.setRGB(ratio[0], ratio[1], ratio[2]); continue;
      }
      for (let i = 0; i < n; i++) for (let k = 0; k < p.itemSize; k++) if (Math.abs(p.getComponent(from + i, k) - q.getComponent(to + i, k)) > 0.004 * Math.max(1, Math.abs(p.getComponent(from + i, k)))) return null;
    }
    if (same) for (let i = 0; i < n; i++) if (same(s.geometry, from + i) !== same(t.geometry, to + i)) return null;
    // It stands where the lead stands, moved by this.
    return { matrix, tint: tone };
  }

  /** The lead's own triangles, round the middle of its foot. */
  function taken(a: number, L: number): { shape: BufferGeometry; middle: [number, number, number] } {
    const s = home[a], from = first[a], to = last[a + L - 1], index: number[] = [], low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    for (let t = 0; t < s.index.length; t += 3) if (s.index[t] >= from && s.index[t] < to) index.push(s.index[t], s.index[t + 1], s.index[t + 2]);
    const shape = part(s.geometry, Uint32Array.from(index)), p = shape.getAttribute('position');
    for (let i = 0; i < p.count; i++) for (let k = 0; k < 3; k++) { const v = p.getComponent(i, k); low[k] = Math.min(low[k], v); high[k] = Math.max(high[k], v); }
    const middle: [number, number, number] = [(low[0] + high[0]) / 2, low[1], (low[2] + high[2]) / 2];
    shape.translate(-middle[0], -middle[1], -middle[2]); shape.name = `thing ${report.things}`;
    return { shape, middle };
  }

  // ---- hang the copies beside the meshes they came from, and cut them out of those ----
  for (const s of list) {
    const own = shared.get(s); if (!own) { report.after += s.index.length / 3; continue; }
    const gone = new Uint8Array(s.pos.length / 3); for (let i = s.from; i < s.to; i++) if (used[i]) gone.fill(1, first[i], last[i]);
    const kept = s.index.filter((_, i) => !gone[s.index[i - (i % 3)]]), rest = part(s.geometry, kept); rest.name = s.geometry.name; report.after += kept.length / 3;
    for (const mesh of s.meshes) {
      for (const { shape, matrices, tints } of own) {
        const many = new InstancedMesh(shape, mesh.material as Material, matrices.length), plain = tints.every((c) => Math.abs(c.r - 1) + Math.abs(c.g - 1) + Math.abs(c.b - 1) < 0.02);
        matrices.forEach((m, i) => { many.setMatrixAt(i, m); if (!plain) many.setColorAt(i, tints[i]); });
        many.name = `${mesh.name || mesh.parent!.name || 'scenery'} copies`; many.position.copy(mesh.position); many.quaternion.copy(mesh.quaternion); many.scale.copy(mesh.scale); many.matrixAutoUpdate = mesh.matrixAutoUpdate; many.matrix.copy(mesh.matrix);
        many.visible = mesh.visible; many.castShadow = mesh.castShadow; many.receiveShadow = mesh.receiveShadow; many.layers.mask = mesh.layers.mask; many.userData = { ...mesh.userData };
        mesh.parent!.add(many);
      }
      mesh.geometry = rest;
      if (!kept.length && !mesh.children.length) mesh.removeFromParent();
    }
  }
  return report;
}

/** Some triangles of a shape with only the points they use, in the same order. */
function part(g: BufferGeometry, index: Uint32Array): BufferGeometry {
  const to = new Int32Array(g.getAttribute('position').count).fill(-1); for (const i of index) to[i] = 0;
  let n = 0; for (let i = 0; i < to.length; i++) if (to[i] === 0) to[i] = n++;
  const out = new BufferGeometry();
  for (const name in g.attributes) {
    // Bytes stay bytes: a zone may read them as they are stored.
    const a = g.attributes[name], size = a.itemSize, raw = (a as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute ? null : a.array, values = (raw ? new (raw.constructor as Float32ArrayConstructor)(n * size) : new Float32Array(n * size)) as Float32Array;
    for (let i = 0; i < to.length; i++) if (to[i] >= 0) for (let k = 0; k < size; k++) values[to[i] * size + k] = raw ? raw[i * size + k] : a.getComponent(i, k);
    out.setAttribute(name, new BufferAttribute(values, size, raw ? a.normalized : false));
  }
  out.setIndex(new BufferAttribute(index.map((i) => to[i]), 1));
  return out;
}
