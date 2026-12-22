// Things that stand on the land. Each call builds a new shape from the seed; nothing is kept between zones.
// A thing is a few meshes, one for each kind of material, standing at the origin with its front to +z.
import { blend, carve, dim, Geo, mix, Noise, sat, type P3, type RGB, type Rng } from './core.ts';
import type { Palette, TreeKind } from './palette.ts';
import type { Role } from './shaders.ts';

export interface Thing { parts: Map<Role, Geo>; high: number; wide: number; lamps: P3[]; /** Which tree it is, for copies of it. */ tree?: TreeKind }
/** What every maker gets: chance, colours, and how fine to build (1 is a light zone). */
export interface Kit { r: Rng; n: Noise; pal: Palette; fine: number; lit: number }

const thing = (): Thing => ({ parts: new Map(), high: 0, wide: 0, lamps: [] });
const part = (t: Thing, role: Role, r: Rng): Geo => { let g = t.parts.get(role); if (!g) t.parts.set(role, (g = new Geo(r.fork(role)))); return g; };
const sides = (k: Kit, n: number): number => Math.max(5, Math.round(n * Math.sqrt(k.fine)));
export const trisOf = (t: Thing): number => [...t.parts.values()].reduce((s, g) => s + g.tris, 0);

export function tree(k: Kit, kind: TreeKind, big = 1): Thing {
  const { r, n, pal } = k, t = thing(), bark = part(t, 'bark', r), leaf = kind === 'crystal' ? part(t, 'crystal', r) : part(t, 'leaf', r), h = big * r.range(7, 12), c = r.pick(pal.leaf), c2 = r.pick(pal.leaf), wood = kind === 'birch' ? blend(pal.bark, [0.85, 0.83, 0.78], 0.8) : pal.bark, S = sides(k, 6);
  const crown = (x: number, y: number, z: number, w: number, tall: number, dents = 0.38): void => leaf.blob(x, y, z, w, tall, w * r.range(0.85, 1.15), sides(k, 7), n, dents, 1.6, (_x, _y, _z, up) => { const q = blend(c, c2, sat(up * 0.4 + 0.3)); return dim(q, 0.68 + 0.4 * sat(up * 0.6 + 0.5)); });
  const trunk = (top: number, w: number, lean = 0.08): P3[] => { const a = r.range(0, 6.28), line: P3[] = Array.from({ length: 6 }, (_, i) => { const q = i / 5; return [Math.cos(a) * top * lean * q * q + r.range(-1, 1) * w * 0.4 * q, top * q - 0.6, Math.sin(a) * top * lean * q * q + r.range(-1, 1) * w * 0.4 * q]; }); bark.tube(line, (q) => w * (1.35 - 0.9 * q), S, wood); return line; };
  t.high = h; t.wide = h * 0.3; t.tree = kind;
  switch (kind) {
    case 'conifer': {
      const w = h * r.range(0.2, 0.3), tiers = r.int(4, 7); trunk(h * 0.95, h * 0.028, 0.01);
      for (let i = 0; i < tiers; i++) { const q = i / tiers, y = h * (0.14 + q * 0.8), R = w * (1.02 - q) ** 0.85, H = (h * 1.55) / tiers, sd = sides(k, 9), ph = r.range(0, 6), col = blend(c, c2, r.next()); leaf.lathe(0, y, 0, [[R * 0.35, H * 0.12], [R, 0], [R * 0.55, H * 0.42], [0, H]], sd, (_x, Y) => dim(col, 0.66 + 0.5 * sat((Y - y) / H)), { wobble: n, amount: 0.5, phase: ph }); }
      t.wide = w; break;
    }
    case 'cypress': { const w = h * r.range(0.11, 0.15); trunk(h * 0.3, h * 0.03, 0); leaf.lathe(0, h * 0.08, 0, [[w * 0.2, 0], [w * 0.8, h * 0.1], [w, h * 0.3], [w * 0.75, h * 0.62], [w * 0.35, h * 0.9], [0, h * 1.05]], sides(k, 9), (_x, y) => dim(c, 0.7 + (0.4 * y) / h), { wobble: n, amount: 0.35 }); t.wide = w; break; }
    case 'palm': {
      const line = trunk(h, h * 0.024, r.range(0.12, 0.35)), [tx, ty, tz] = line.at(-1)!, fronds = r.int(9, 14), L = h * r.range(0.36, 0.48), m = Math.max(5, Math.round(6 * Math.sqrt(k.fine)));
      for (let i = 0; i < fronds; i++) {
        const a = (i / fronds) * 6.283 + r.range(-0.2, 0.2), lift = r.range(0.15, 0.6), ca = Math.cos(a), sa = Math.sin(a), col = blend(c, c2, r.next()); let last: [number, number, number, number] | null = null;
        for (let j = 0; j <= m; j++) { const q = j / m, d = L * q, y = ty + L * (lift * q - 1.05 * q * q), w = L * 0.15 * Math.sin(3.0 * sat(q * 0.95 + 0.06)), at = (s: number, low: number): P3 => [tx + ca * d - sa * w * s, y - low, tz + sa * d + ca * w * s], sh = 0.75 + 0.4 * q, row = [at(-1, w * 0.45), at(0, 0), at(1, w * 0.45), at(0, 0.05)].map((p) => leaf.v(p[0], p[1], p[2], col, d, w, sh)) as [number, number, number, number]; if (last) { leaf.quad(row[0], row[1], last[1], last[0]); leaf.quad(row[1], row[2], last[2], last[1]); leaf.quad(row[2], row[3], last[3], last[2]); leaf.quad(row[3], row[0], last[0], last[3]); } last = row; }
      }
      t.wide = L; break;
    }
    case 'acacia': { const line = trunk(h * 0.75, h * 0.035, 0.2), top = line.at(-1)!; for (let i = 0; i < r.int(3, 5); i++) { const a = r.range(0, 6.28), d = i ? h * r.range(0.15, 0.32) : 0, x = top[0] + Math.cos(a) * d, z = top[2] + Math.sin(a) * d, y = top[1] + r.range(0, h * 0.14); bark.tube([line[3], [x, y, z]], (q) => h * 0.018 * (1.2 - q), 5, wood); crown(x, y + h * 0.04, z, h * r.range(0.2, 0.32), h * 0.07, 0.3); } t.wide = h * 0.45; break; }
    case 'dead': { const line = trunk(h, h * 0.04, 0.15); for (let i = 0; i < r.int(5, 9); i++) { const s = line[r.int(2, 5)], a = r.range(0, 6.28), L = h * r.range(0.18, 0.4), e: P3 = [s[0] + Math.cos(a) * L, s[1] + L * r.range(0.3, 0.9), s[2] + Math.sin(a) * L]; bark.tube([s, [mix(s[0], e[0], 0.5), mix(s[1], e[1], 0.35), mix(s[2], e[2], 0.5)], e], (q) => h * 0.017 * (1.1 - q), 5, wood); } t.parts.delete('leaf'); break; }
    case 'cactus': { const g = (line: P3[], w: number): void => leaf.tube(line, (q) => w * (q > 0.97 ? 0.35 : 1), sides(k, 8), (_x, y) => dim(c, 0.75 + y * 0.04)), H = h * 0.6, w = h * 0.05; g([[0, -0.5, 0], [0, H * 0.5, 0], [0, H * 0.96, 0], [0, H, 0]], w); for (let i = 0; i < r.int(1, 4); i++) { const a = r.range(0, 6.28), y = H * r.range(0.3, 0.6), d = w * 3.2, x = Math.cos(a), z = Math.sin(a); g([[0, y, 0], [x * d, y + 0.2, z * d], [x * d * 1.1, y + H * 0.2, z * d * 1.1], [x * d * 1.1, y + H * 0.34, z * d * 1.1]], w * 0.72); } t.parts.delete('bark'); t.wide = w * 3; t.high = H; break; }
    case 'mushroom': {
      const w = h * r.range(0.3, 0.5), line = trunk(h * 0.82, h * 0.05, 0.12), [x, y, z] = line.at(-1)!, cap = r.pick(pal.leaf), low = part(t, 'glow', r), sd = sides(k, 14);
      leaf.lathe(x, y - w * 0.12, z, [[w * 0.97, 0], [w, w * 0.08], [w * 0.8, w * 0.3], [w * 0.42, w * 0.46], [0, w * 0.52]], sd, (X, _y, Z) => (n.at(X * 0.9, Z * 0.9) > 0.35 ? blend(cap, [0.95, 0.95, 0.9], 0.6) : cap), { wobble: n, amount: 0.12 });
      low.lathe(x, y - w * 0.12, z, [[0, w * 0.1], [w * 0.4, w * 0.06], [w * 0.97, 0]], sd, blend(r.pick(pal.accent), [1, 1, 1], 0.2)); t.wide = w; break;
    }
    case 'crystal': { t.parts.delete('bark'); crystals(k, leaf, h * 0.7, r.pick(pal.leaf)); break; }
    case 'blossom': case 'round': case 'birch': default: {
      const slim = kind === 'birch' ? 0.62 : 1, line = trunk(h * 0.62, h * 0.035 * slim), top = line.at(-1)!, blobs = r.int(4, 7), W = h * 0.24 * slim; crown(top[0], top[1] + h * 0.12, top[2], W * 1.25, W * 1.05);
      for (let i = 0; i < blobs; i++) { const a = (i / blobs) * 6.28 + r.range(-0.4, 0.4), d = W * r.range(0.7, 1.15), y = top[1] + h * r.range(-0.08, 0.16), x = top[0] + Math.cos(a) * d, z = top[2] + Math.sin(a) * d; bark.tube([line[3], [x, y - W * 0.3, z]], (q) => h * 0.016 * (1.2 - q), 5, wood); crown(x, y, z, W * r.range(0.6, 0.95), W * r.range(0.5, 0.8)); }
      t.wide = W * 1.8;
    }
  }
  return t;
}

export function crystals(k: Kit, g: Geo, size: number, col: RGB): void {
  const { r } = k;
  for (let i = 0, m = r.int(5, 9); i < m; i++) { const a = r.range(0, 6.28), lean = i ? r.range(0.15, 0.6) : 0.05, h = size * (i ? r.range(0.35, 0.8) : 1), w = h * r.range(0.1, 0.17), d = i ? size * 0.12 : 0, x = Math.cos(a), z = Math.sin(a), sh = r.range(0.7, 1.2), q = r.int(5, 7);
    const at = (up: number, rad: number, j: number): P3 => { const b = (j / q) * 6.283; return [x * (d + up * lean) + Math.cos(b) * rad, up - 0.5, z * (d + up * lean) + Math.sin(b) * rad]; };
    for (let j = 0; j < q; j++) { g.face(at(0, w * 0.75, j + 1), at(0, w * 0.75, j), at(h * 0.78, w, j), at(h * 0.78, w, j + 1), dim(col, sh * (0.85 + 0.3 * (j & 1)))); const p = at(h * 0.78, w, j), s = at(h * 0.78, w, j + 1), e = at(h, 0, 0); g.tri(g.v(...s, col, 0, 0, sh), g.v(...p, col, 1, 0, sh), g.v(...e, col, 0.5, 1, sh * 1.3)); } }
}

/** A boulder: sometimes one lump, sometimes cut by flat planes, sometimes an arch or a table on a thin foot. */
export function rock(k: Kit, size: number, shape: 'lump' | 'cut' | 'arch' | 'table' | 'spire' = k.r.pick(['lump', 'cut', 'cut', 'spire'])): Thing {
  const { r, pal } = k, n = new Noise(r.fork('rock')), t = thing(), col = r.pick(pal.rock), col2 = r.pick(pal.rock), moss = r.pick(pal.grass), mossy = r.chance(0.5) ? r.range(0.2, 0.7) : 0, f = 1.6 / size, bands = r.range(2.5, 6) / size;
  const paint = (x: number, y: number, z: number, up: number): RGB => { const b = Math.sin(y * bands * 6 + n.at3(x * f, y * f, z * f) * 3) * 0.5 + 0.5, c = blend(col, col2, b * 0.8); return dim(blend(c, moss, sat((up - 0.55) * 4) * mossy), 0.72 + 0.4 * sat(y / size + 0.3)); };
  const planes = Array.from({ length: r.int(5, 9) }, () => { const a = r.range(0, 6.28), e = r.range(-0.2, 0.9), c = Math.sqrt(1 - e * e); return [Math.cos(a) * c, e, Math.sin(a) * c, size * r.range(0.45, 0.75)] as const; });
  const lean = r.range(-0.3, 0.3), foot = r.range(0.24, 0.4), R = size * 0.62, tubeW = size * r.range(0.17, 0.24), rough = size * r.range(0.12, 0.24);
  const solid = (x: number, y: number, z: number): number => {
    const w = rough * n.fbm3(x * f, y * f, z * f, 3); let d: number;
    if (shape === 'arch') { const q = Math.sqrt(x * x + y * y) - R; d = tubeW - Math.sqrt(q * q + z * z * 0.7); if (y < 0) d -= y * -0.2; }
    else if (shape === 'table') { const q = Math.sqrt(x * x + z * z), h = y / size; d = Math.max(Math.min(size * foot * (1 + 5 * (h - 0.35) ** 2) - q, size * 0.75 - y), Math.min(size * 0.62 - q, size * 0.16 - Math.abs(y - size * 0.72))); }
    else if (shape === 'spire') { const q = Math.sqrt((x - lean * y * 0.4) ** 2 + z * z); d = (size * 0.42 * (1.1 - y / (size * 1.5)) - q) * 0.85; }
    else if (shape === 'cut') { d = 1e9; for (const [a, b, c, e] of planes) d = Math.min(d, e - (x * a + y * b + z * c)); }
    else d = size * 0.6 - Math.sqrt(x * x + y * y * 1.7 + z * z * 1.2);
    return d + w;
  };
  const top = shape === 'spire' ? size * 1.7 : shape === 'arch' ? size : size * 0.98, cell = (size * (shape === 'arch' ? 0.075 : 0.085)) / Math.sqrt(k.fine);
  t.parts.set('rock', carve(r, solid, [-size, -size * 0.3, -size, size, top, size], cell, paint, 1.8)); t.high = top; t.wide = size * 0.7; return t;
}

function gable(g: Geo, x: number, y: number, z: number, w: number, d: number, h: number, over: number, col: RGB, end: { g: Geo; col: RGB }, along: boolean): void {
  // the ridge runs along x when `along`, else along z
  const at = (a: number, up: number, b: number): P3 => (along ? [x + b, y + up, z - a] : [x + a, y + up, z + b]), W = (along ? d : w) / 2, L = (along ? w : d) / 2, drop = (over / W) * h, th = 0.25;
  for (const s of [-1, 1]) {
    const e = at(s * (W + over), -drop, -L - over), f = at(s * (W + over), -drop, L + over), a = at(0, h, L + over), b = at(0, h, -L - over);
    if (s > 0) { g.face(f, e, b, a, col); g.face(e, f, [a[0], a[1] - th, a[2]], [b[0], b[1] - th, b[2]], col, 0.5); } else { g.face(e, f, a, b, col); g.face(f, e, [b[0], b[1] - th, b[2]], [a[0], a[1] - th, a[2]], col, 0.5); }
    const p = at(-W, 0, s * L), q = at(W, 0, s * L), m = at(0, h, s * L), v = (o: P3, u: number): number => end.g.v(o[0], o[1], o[2], end.col, u, o[1]);
    if (s > 0) end.g.tri(v(p, 0), v(q, 2 * W), v(m, W)); else end.g.tri(v(q, 0), v(p, 2 * W), v(m, W));
  }
}
function hip(g: Geo, x: number, y: number, z: number, w: number, d: number, h: number, over: number, col: RGB, curve = 0): void {
  const rows = curve ? 4 : 1; let last: P3[] | null = null;
  for (let j = 0; j <= rows; j++) { const q = j / rows, k = 1 - q, up = h * (curve ? q ** (1 + curve) : q), a = (w / 2 + over) * k + 0.05, b = (d / 2 + over) * k + 0.05, ring: P3[] = [[x - a, y + up, z + b], [x + a, y + up, z + b], [x + a, y + up, z - b], [x - a, y + up, z - b]]; if (last) for (let i = 0; i < 4; i++) g.face(last[i], last[(i + 1) % 4], ring[(i + 1) % 4], ring[i], col); last = ring; }
  const a = w / 2 + over, b = d / 2 + over; g.face([x - a, y, z - b], [x + a, y, z - b], [x + a, y, z + b], [x - a, y, z + b], col, 0.45);
}

export function house(k: Kit, floors = k.r.int(1, 2), size = 1): Thing {
  const { r, pal } = k, t = thing(), wall = part(t, 'wall', r), roof = part(t, 'roof', r), trim = part(t, 'deck', r), col = r.pick(pal.wall), top = r.pick(pal.roof), w = size * r.range(6, 11), d = size * r.range(5.5, 8.5), h = floors * 3.3 + 0.4, stone = pal.rock[0];
  trim.box(0, -2, 0, w + 0.8, 2.35, d + 0.8, stone); wall.box(0, 0.3, 0, w, h, d, col, 0, { noTop: true });
  const kind = r.int(0, 3), rh = r.range(0.35, 0.62) * d; if (kind < 2) gable(roof, 0, h + 0.3, 0, w, d, rh, 0.7, top, { g: wall, col }, true); else hip(roof, 0, h + 0.3, 0, w, d, rh, 0.8, top, kind === 3 ? 0.7 : 0);
  if (r.chance(0.6)) { const w2 = w * r.range(0.35, 0.55), d2 = d * r.range(0.5, 0.8), x = r.range(-0.2, 0.2) * w, h2 = Math.max(2.8, h * r.range(0.55, 0.95)); trim.box(x, -2, d / 2 + d2 / 2, w2 + 0.6, 2.3, d2 + 0.6, stone); wall.box(x, 0.3, d / 2 + d2 / 2 - 0.2, w2, h2, d2, col, 0, { noTop: true }); gable(roof, x, h2 + 0.3, d / 2 + d2 / 2 - 0.6, w2, d2 + 1, w2 * 0.4, 0.5, top, { g: wall, col }, false); }
  if (r.chance(0.7)) trim.box(r.range(-0.3, 0.3) * w, h, r.range(-0.2, 0.1) * d, 1, rh + 1.4, 1, dim(stone, 0.8), 0, { taper: 0.12 });
  if (r.chance(0.6)) { const a = r.pick(pal.accent), s = w / 2; for (let i = 0; i < 2; i++) trim.box(-s + 0.4 + i * 2.6, 0.3, d / 2 + 1.7, 0.2, 2.5, 0.2, pal.bark); part(t, 'cloth', r).face([-s + 0.2, 2.75, d / 2 + 2], [-s + 3.4, 2.75, d / 2 + 2], [-s + 3.4, 3.4, d / 2], [-s + 0.2, 3.4, d / 2], a); }
  trim.box(w * 0.22, 0.3, d / 2 + 0.06, 1.2, 2.2, 0.16, r.pick(pal.accent)); t.lamps.push([0, 2.6, d / 2 + 1.5]); t.high = h + rh; t.wide = Math.max(w, d) * 0.75; return t;
}

/** A tall building: a stack of shrinking or turning bodies, with ledges, and things on its roof. */
export function skyscraper(k: Kit, w: number, d: number, high: number): Thing {
  const { r, pal } = k, t = thing(), wall = part(t, 'wall', r), trim = part(t, 'deck', r), col = r.pick(pal.wall), edge = blend(r.pick(pal.roof), pal.metal, 0.5), style = r.int(0, 4);
  let y = -3, W = w, D = d; trim.box(0, -4, 0, w + 1.2, 4.9, d + 1.2, pal.rock[0]);
  const ledge = (yy: number): void => trim.box(0, yy, 0, W + 0.7, 0.5, D + 0.7, edge);
  if (style === 0) { const n = r.int(2, 4); for (let i = 0; i < n; i++) { const h = (high / n) * r.range(0.8, 1.2) + (i ? 0 : 3); wall.box(0, y, 0, W, h, D, col, 0, { top: dim(edge, 0.7) }); y += h; ledge(y - 0.2); W *= r.range(0.66, 0.86); D *= r.range(0.66, 0.86); } }
  else if (style === 1) { const m = sides(k, 14), R = Math.min(w, d) / 2, rows = Math.max(3, Math.round(high / 8)), swell = r.range(-0.15, 0.2), prof = Array.from({ length: rows + 1 }, (_, i) => { const q = i / rows; return [R * (1 + swell * Math.sin(q * 3.1)) * (q > 0.96 ? 0.92 : 1), q * (high + 3)] as const; }); wall.lathe(0, y, 0, [...prof, [0, high + 3.4]], m, col); for (let i = 1; i < rows; i += 2) trim.lathe(0, y + prof[i][1], 0, [[prof[i][0], -0.2], [prof[i][0] + 0.6, 0], [prof[i][0], 0.4]], m, edge); y += high + 3; }
  else if (style === 2) { const turn = r.range(0.2, 0.9) * r.pick([-1, 1]), rows = Math.max(4, Math.round(high / 5)), H = (high + 3) / rows; for (let i = 0; i < rows; i++) { const m = 1 - 0.3 * (i / rows); wall.box(0, y, 0, W * m, H, D * m, col, (i / rows) * turn, { top: dim(edge, 0.7) }); trim.box(0, y + H - 0.35, 0, W * m + 0.7, 0.5, D * m + 0.7, edge, (i / rows) * turn); y += H; } W *= 0.7; D *= 0.7; }
  else { wall.box(0, y, 0, W, high + 3, D, col, 0, { top: dim(edge, 0.7) }); const n = Math.floor(high / r.pick([3.3, 6.6, 9.9])); for (let i = 1; i <= n; i++) ledge((i / n) * high - 0.5); if (style === 3) for (const sx of [-1, 1]) for (const sz of [-1, 1]) trim.box((sx * W) / 2, 0, (sz * D) / 2, 1.1, high + 1.4, 1.1, edge); y += high + 3; }
  const roofs = r.int(0, 4);
  if (roofs === 0) hip(part(t, 'roof', r), 0, y, 0, W, D, Math.min(W, D) * r.range(0.4, 1.1), 0.3, r.pick(pal.roof));
  else if (roofs === 1) { const g = part(t, 'leaf', r); for (let i = 0; i < 6; i++) g.blob(r.range(-0.35, 0.35) * W, y + 0.6, r.range(-0.35, 0.35) * D, W * 0.14, 1.4, D * 0.14, sides(k, 5), k.n, 0.4, 1.6, (_x, _y, _z, up) => dim(pal.leaf[0], 0.8 + up * 0.3)); }
  else if (roofs === 2) { const g = part(t, 'metal', r), a = high * r.range(0.12, 0.3); g.tube([[0, y - 0.5, 0], [0, y + a * 0.6, 0], [0, y + a, 0]], (q) => 0.45 * (1.1 - q), 6, pal.metal); part(t, 'glow', r).blob(0, y + a, 0, 0.7, 0.7, 0.7, 5, k.n, 0, 1, () => [1, 0.25, 0.15]); y += a; }
  else { const g = part(t, 'metal', r); for (let i = 0; i < r.int(2, 6); i++) g.box(r.range(-0.3, 0.3) * W, y - 0.1, r.range(-0.3, 0.3) * D, r.range(1.5, 3.5), r.range(1, 3), r.range(1.5, 3.5), dim(pal.metal, r.range(0.7, 1.1))); }
  if (r.chance(0.25)) { const g = part(t, 'glow', r), s = r.range(3, 7), yy = high * r.range(0.35, 0.8); g.box(0, yy, D * 0.5 + 0.25, w * 0.55, s, 0.3, r.pick(pal.accent)); }
  t.high = y; t.wide = Math.max(w, d) * 0.6; return t;
}

export function tower(k: Kit, high: number, wide: number): Thing {
  const { r, pal } = k, t = thing(), wall = part(t, 'wall', r), roof = part(t, 'roof', r), trim = part(t, 'deck', r), col = r.pick(pal.wall), S = sides(k, 14), R = wide / 2, flare = r.range(1.1, 1.35);
  wall.lathe(0, -3, 0, [[R * 1.25, 0], [R * 1.02, high * 0.2], [R * 0.9, high * 0.8], [R * flare, high * 0.92], [R * flare, high + 3]], S, col);
  trim.lathe(0, high * 0.92 - 3, 0, [[R * flare, -0.3], [R * flare + 0.5, 0], [R * flare + 0.5, 0.6], [R * flare, 0.8]], S, pal.rock[0]);
  if (r.chance(0.65)) { const h = wide * r.range(0.8, 1.7); roof.lathe(0, high, 0, [[0, -0.3], [R * flare + 0.9, -0.4], [R * 0.75, h * 0.42], [R * 0.25, h * 0.8], [0, h]], S, r.pick(pal.roof)); t.high = high + h; }
  else { const m = Math.max(6, S >> 1); for (let i = 0; i < m; i++) { const a = (i / m) * 6.283; trim.box(Math.cos(a) * R * flare * 0.95, high, Math.sin(a) * R * flare * 0.95, 1, 1.5, 0.8, pal.rock[0], -a); } trim.lathe(0, high - 0.6, 0, [[R * flare, 0], [0, 0.1]], S, pal.rock[0]); t.high = high + 1.5; }
  t.lamps.push([0, high * 0.85, R * flare + 1]); t.wide = R * 1.3; return t;
}

/** Fewer than a hundred lines of stone: a walled yard with towers and a hall. */
export function castle(k: Kit, size: number): Thing {
  const { r, pal } = k, t = thing(), corners = r.int(4, 6), ring = Array.from({ length: corners }, (_, i) => { const a = (i / corners) * 6.283 + 0.4 + r.range(-0.15, 0.15), d = size * r.range(0.85, 1.1); return [Math.cos(a) * d, Math.sin(a) * d] as const; }), wall = part(t, 'wall', r), trim = part(t, 'deck', r), col = pal.wall[0];
  const join = (o: Thing, x: number, z: number, yaw = 0): void => { for (const [role, g] of o.parts) part(t, role, r).add(g, x, 0, z, 1, yaw); };
  ring.forEach(([x, z], i) => {
    const [a, b] = ring[(i + 1) % corners], L = Math.sqrt((a - x) ** 2 + (b - z) ** 2), yaw = Math.atan2(-(b - z), a - x), h = size * 0.22, mx = (x + a) / 2, mz = (z + b) / 2;
    wall.box(mx, -5, mz, L, h + 5, 2, col, yaw); for (let q = 1; q < L / 3; q++) trim.box(x + ((a - x) * q * 3) / L, h, z + ((b - z) * q * 3) / L, 1.3, 1.1, 2.2, pal.rock[0], yaw);
    join(tower(k, size * r.range(0.35, 0.55), size * 0.2), x, z);
  });
  join(house(k, 3, size / 14), 0, 0, r.range(0, 6)); join(tower(k, size * r.range(0.8, 1.2), size * 0.22), size * 0.4, -size * 0.25); t.high = size * 1.3; t.wide = size * 1.15; return t;
}

export function temple(k: Kit, size: number, tiers = k.r.int(2, 5)): Thing {
  const { r, pal } = k, t = thing(), wall = part(t, 'wall', r), roof = part(t, 'roof', r), trim = part(t, 'deck', r), col = r.pick(pal.wall), top = r.pick(pal.roof), post = r.pick(pal.accent); let y = 0, w = size;
  for (let i = 0; i < 3; i++) trim.box(0, i ? i * 0.7 - 0.7 : -4, 0, size * (1.7 - i * 0.18), i ? 0.75 : 4, size * (1.7 - i * 0.18), pal.rock[i % 2]); y = 1.4;
  for (let i = 0; i < tiers; i++) { const h = size * 0.3 * (1 - i * 0.08), m = 4; wall.box(0, y, 0, w * 0.72, h, w * 0.72, col, 0, { noTop: true }); for (let a = 0; a < 4; a++) for (let q = 0; q < m; q++) { const s = (q / m - 0.5) * w, [x, z] = [[s, w / 2], [w / 2, -s], [-s, -w / 2], [-w / 2, s]][a]; trim.lathe(x, y, z, [[0.22, 0], [0.19, h]], 6, post); } hip(roof, 0, y + h, 0, w, w, size * 0.2, size * 0.13, top, 1); y += h + size * 0.13; w *= 0.8; }
  hip(roof, 0, y, 0, w * 0.6, w * 0.6, size * 0.32, 0.4, top, 1); part(t, 'metal', r).tube([[0, y, 0], [0, y + size * 0.5, 0]], (q) => 0.3 * (1 - q) + 0.06, 6, r.pick(pal.accent)); t.lamps.push([0, 3, size * 0.75]); t.high = y + size * 0.4; t.wide = size; return t;
}

export function ruin(k: Kit, size: number): Thing {
  const { r, pal } = k, t = thing(), g = part(t, 'deck', r), col = blend(pal.wall[0], pal.rock[1] ?? pal.rock[0], 0.6), n = r.int(7, 13), S = sides(k, 9), round = r.chance(0.5);
  g.box(0, -3, 0, size * 1.5, 3.5, size * 1.5, dim(col, 0.8)); g.box(0, 0.4, 0, size * 1.32, 0.5, size * 1.32, dim(col, 0.9));
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, x = round ? Math.cos(a) * size * 0.55 : ((i % 4) / 3 - 0.5) * size * 1.1, z = round ? Math.sin(a) * size * 0.55 : (Math.floor(i / 4) / 3 - 0.35) * size * 1.1, whole = r.chance(0.55), h = size * (whole ? 0.55 : r.range(0.08, 0.4)), w = size * 0.05; g.lathe(x, 0.9, z, [[w * 1.5, 0], [w * 1.5, w * 0.8], [w, w * 1.1], [w * 0.86, h], ...(whole ? [[w * 1.5, h + w * 0.7] as const, [w * 1.5, h + w * 1.3] as const] : []), [0, h + (whole ? w * 1.3 : 0.1)]], S, col, { wobble: k.n, amount: 0.06 }); if (whole && round && r.chance(0.6)) g.box(x, 0.9 + h + w * 1.3, z, size * 0.3, w * 1.4, w * 2.2, col, -a - 1.57); }
  if (r.chance(0.5)) part(t, 'glow', r).blob(0, size * 0.32, 0, size * 0.06, size * 0.1, size * 0.06, 6, k.n, 0.1, 1, () => r.pick(pal.accent)); t.high = size * 0.7; t.wide = size * 0.85; return t;
}

/** A windmill's body, and its sails as a thing of their own to turn. */
export function windmill(k: Kit): { body: Thing; sails: Thing; hub: P3 } {
  const { r, pal } = k, h = r.range(12, 18), body = tower({ ...k, r: r.fork('body') }, h, h * 0.42), sails = thing(), g = part(sails, 'deck', r), c = part(sails, 'cloth', r), L = h * r.range(0.62, 0.8), arms = r.pick([4, 4, 5, 6]), a = r.pick(pal.accent);
  for (let i = 0; i < arms; i++) { const b = (i / arms) * 6.283, cx = Math.cos(b), sx = Math.sin(b), at = (d: number, s: number, z = 0): P3 => [cx * d - sx * s, sx * d + cx * s, z]; g.tube([at(0, 0), at(L, 0)], () => 0.16, 5, pal.bark); c.face(at(L * 0.18, 0.1, 0.1), at(L * 0.98, 0.1, 0.1), at(L * 0.98, L * 0.2, 0.35), at(L * 0.18, L * 0.2, 0.35), blend(a, [0.95, 0.9, 0.8], 0.55)); }
  g.lathe(0, -0.5, 0, [[0, -0.1], [0.7, 0], [0.7, 0.9], [0, 1]], 8, pal.metal); part(body, 'deck', r).tube([[0, h * 0.86, 0], [0, h * 0.88, h * 0.34]], () => 0.4, 6, pal.bark); return { body, sails, hub: [0, h * 0.88, h * 0.34] };
}

export function boat(k: Kit, L: number): Thing {
  const { r, pal } = k, t = thing(), g = part(t, 'deck', r), col = r.pick([...pal.accent, ...pal.wall]), W = L * r.range(0.24, 0.32), H = L * 0.13, m = 8, rows: number[][] = [];
  for (let i = 0; i <= m; i++) { const q = i / m, z = (0.5 - q) * L, w = W * Math.sin(Math.min(1, q * 1.15 + 0.12) * 3.05) ** 0.7 * 0.5 + 0.03, s = H * (1 + 0.7 * (q - 0.55) ** 2 * 4); rows.push([[-w, s], [-w * 0.55, -H * 0.55], [w * 0.55, -H * 0.55], [w, s], [w * 0.8, s - 0.3], [-w * 0.8, s - 0.3]].map(([x, y], j) => g.v(x, y, z, j < 4 ? col : pal.bark, z, y, j === 1 || j === 2 ? 0.7 : 1))); }
  for (let i = 1; i <= m; i++) for (let j = 0; j < 6; j++) g.quad(rows[i - 1][j], rows[i - 1][(j + 1) % 6], rows[i][(j + 1) % 6], rows[i][j]);
  if (r.chance(0.65)) { const h = L * r.range(0.8, 1.15), s = part(t, 'cloth', r), c = blend(r.pick(pal.accent), [0.95, 0.93, 0.88], r.range(0.3, 0.9)); g.tube([[0, 0, -L * 0.06], [0, h, -L * 0.06]], () => L * 0.012, 6, pal.bark); const a = s.v(0, h * 0.95, -L * 0.05, c), b = s.v(0.3, H * 1.6, L * 0.42, c, L * 0.5, 0), d = s.v(L * 0.05, H * 1.8, -L * 0.03, c, 0, 0); s.tri(a, d, b); const e = s.v(0, h * 0.85, -L * 0.08, c), f = s.v(0, H * 1.8, -L * 0.45, c, L * 0.4, 0); s.tri(e, f, d); t.high = h; }
  else { part(t, 'wall', r).box(0, H * 0.7, L * 0.12, W * 0.55, H * 1.6, L * 0.3, r.pick(pal.wall)); part(t, 'roof', r).box(0, H * 2.3, L * 0.12, W * 0.7, 0.25, L * 0.36, r.pick(pal.roof)); t.high = H * 3; }
  t.wide = L * 0.5; return t;
}

export function balloon(k: Kit, size: number): Thing {
  const { r, pal } = k, t = thing(), a = r.pick(pal.accent), b = blend(r.pick([...pal.flower, ...pal.wall]), [1, 1, 1], 0.2), S = sides(k, 18), stripes = r.int(4, 9), basket = part(t, 'deck', r), long = r.chance(0.45), g = part(t, 'cloth', r);
  if (long) { // an airship
    const L = size * 1.7, m = sides(k, 14); g.tube(Array.from({ length: m + 1 }, (_, i): P3 => [0, 0, (0.5 - i / m) * L]), (q) => size * 0.36 * Math.max(0.02, Math.sin(3.1416 * (0.02 + 0.96 * q)) ** 0.55), S, (x, y) => (Math.floor((Math.atan2(y, x) / 6.283) * stripes * 2 + 99) & 1 ? a : b)); basket.box(0, -size * 0.55, 0, size * 0.16, size * 0.14, L * 0.32, pal.bark, 0, { bottom: true }); for (const s of [-1, 1]) basket.tube([[s * size * 0.06, -size * 0.42, 0], [s * size * 0.12, -size * 0.25, 0]], () => 0.12, 5, pal.metal); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.face([x * size * 0.1, y * size * 0.1, L * 0.36], [x * size * 0.42, y * size * 0.42, L * 0.5], [x * size * 0.42, y * size * 0.42, L * 0.58], [x * size * 0.06, y * size * 0.06, L * 0.5], a);
  } else { g.lathe(0, 0, 0, [[size * 0.12, -size * 0.62], [size * 0.28, -size * 0.42], [size * 0.48, -size * 0.1], [size * 0.5, size * 0.1], [size * 0.4, size * 0.34], [size * 0.2, size * 0.48], [0, size * 0.52]], S * 2, (x, _y, z) => (Math.floor((Math.atan2(z, x) / 6.283) * stripes * 2 + 99) & 1 ? a : b)); basket.box(0, -size * 0.92, 0, size * 0.18, size * 0.14, size * 0.18, pal.bark, 0, { bottom: true }); for (const x of [-1, 1]) for (const z of [-1, 1]) basket.tube([[x * size * 0.08, -size * 0.79, z * size * 0.08], [x * size * 0.1, -size * 0.6, z * size * 0.1]], () => 0.06, 4, pal.bark); }
  if (k.lit > 0.3) part(t, 'glow', r).blob(0, -size * 0.66, 0, size * 0.04, size * 0.07, size * 0.04, 5, k.n, 0, 1, () => [1, 0.55, 0.2]); t.high = size; t.wide = size * 0.6; return t;
}

/** Birds in a loose flock, as one shape. */
export function flock(k: Kit): Thing {
  const { r } = k, t = thing(), g = part(t, 'cloth', r), c: RGB = r.pick([[0.9, 0.9, 0.88], [0.08, 0.08, 0.1], [0.5, 0.3, 0.2]]);
  for (let i = 0, n = r.int(9, 22); i < n; i++) { const x = (i % 2 ? 1 : -1) * i * 1.2 + r.range(-1, 1), y = r.range(-2, 2), z = i * 1.4 + r.range(-1, 1), s = r.range(0.8, 1.3), f = r.range(-0.2, 0.8); const b = g.v(x, y, z - s, c), e = g.v(x, y, z + s * 0.7, c), l = g.v(x - s * 1.9, y + f, z + s * 0.3, c), q = g.v(x + s * 1.9, y + f, z + s * 0.3, c); g.tri(b, l, e); g.tri(b, e, q); } return t;
}

/** A bridge from a to b: a deck that rises in the middle, rails, and piers or ropes. */
export function bridge(k: Kit, a: P3, b: P3, wide: number, floor: (x: number, z: number) => number, arch = 0.06): Thing {
  const { r, pal } = k, t = thing(), g = part(t, 'deck', r), L = Math.sqrt((b[0] - a[0]) ** 2 + (b[2] - a[2]) ** 2), n = Math.max(6, Math.round(L / 2.5)), ux = (b[0] - a[0]) / L, uz = (b[2] - a[2]) / L, at = (q: number, s: number, y: number): P3 => [a[0] + ux * L * q - uz * s, a[1] + (b[1] - a[1]) * q + arch * L * Math.sin(q * 3.1416) + y, a[2] + uz * L * q + ux * s], w = wide / 2, col = r.pick([pal.bark, pal.rock[0], pal.wall[1] ?? pal.wall[0]]), rail = r.pick(pal.accent), stone = r.chance(0.5);
  for (let i = 0; i < n; i++) { const p = i / n, q = (i + 1) / n; g.face(at(p, w, 0), at(q, w, 0), at(q, -w, 0), at(p, -w, 0), col, 1, p * L, 0); g.face(at(p, -w, -0.9), at(q, -w, -0.9), at(q, w, -0.9), at(p, w, -0.9), col, 0.5); for (const s of [-1, 1]) { const A = at(p, s * w, -0.9), B = at(q, s * w, -0.9), C = at(q, s * w, stone ? 1 : 0), D = at(p, s * w, stone ? 1 : 0); if (s > 0) g.face(A, B, C, D, col, 0.85); else g.face(B, A, D, C, col, 0.85); } }
  for (const s of [-1, 1]) g.tube(Array.from({ length: n + 1 }, (_, i) => at(i / n, s * (w - 0.15), 1.15)), () => 0.12, 5, rail);
  for (let i = 0; i <= n; i += 2) for (const s of [-1, 1]) { const p = at(i / n, s * (w - 0.15), 0); g.box(p[0], p[1], p[2], 0.2, 1.15, 0.2, rail); }
  const piers = Math.max(0, Math.round(L / 22) - 1); for (let i = 1; i <= piers; i++) { const p = at(i / (piers + 1), 0, -0.8), low = floor(p[0], p[2]) - 1.5; if (p[1] - low > 2 && p[1] - low < 90) g.box(p[0], low, p[2], 2.2, p[1] - low, wide * 0.8, pal.rock[0], Math.atan2(-uz, ux), { taper: 0.12 }); }
  t.wide = L / 2; return t;
}

export function lamp(k: Kit): Thing { const { r, pal } = k, t = thing(), h = r.range(3.2, 4.6), c = r.pick(pal.accent), g = part(t, 'metal', r); g.tube([[0, -0.4, 0], [0, h, 0], [r.range(0, 0.7), h + 0.4, 0]], (q) => 0.12 - q * 0.05, 5, pal.metal); part(t, 'glow', r).blob(0, h + 0.1, 0, 0.34, 0.42, 0.34, 5, k.n, 0.1, 1, () => blend(c, [1, 0.75, 0.4], 0.6)); t.high = h; t.wide = 0.5; return t; }

/** A tall thing to steer by: a lighthouse, a needle, a ring or a great tree. */
export function landmark(k: Kit, high: number): Thing {
  const { r, pal } = k, kind = r.int(0, 4), t = thing(), c = r.pick(pal.accent);
  if (kind === 0) { const g = part(t, 'wall', r), S = sides(k, 18), R = high * 0.1, n = 8; g.lathe(0, -4, 0, Array.from({ length: n + 1 }, (_, i) => [R * (1.2 - 0.55 * (i / n)), (i / n) * (high * 0.86 + 4)] as const), S, (_x, y) => (Math.floor((y / high) * 7 + 8) & 1 ? c : [0.9, 0.88, 0.84])); const d = part(t, 'deck', r); d.lathe(0, high * 0.86, 0, [[R * 0.6, -0.5], [R * 0.95, 0], [R * 0.95, 0.6], [0, 0.6]], S, pal.metal); part(t, 'glow', r).lathe(0, high * 0.87, 0, [[R * 0.42, 0], [R * 0.42, high * 0.07], [0, high * 0.07]], S, [1, 0.85, 0.55]); part(t, 'roof', r).lathe(0, high * 0.94, 0, [[R * 0.7, 0], [R * 0.35, high * 0.04], [0, high * 0.07]], S, pal.roof[0]); t.lamps.push([0, high * 0.9, R]); }
  else if (kind === 1) { const g = part(t, 'crystal', r); crystals({ ...k, r }, g, high * 0.9, c); }
  else if (kind === 2) { const g = part(t, 'metal', r), m = sides(k, 48), R = high * 0.44; g.tube(Array.from({ length: m }, (_, i): P3 => { const a = (i / m) * 6.283; return [Math.cos(a) * R, R * 1.02 + Math.sin(a) * R, 0]; }).concat([[R, R * 1.02, 0]]), () => high * 0.035, sides(k, 10), blend(pal.metal, c, 0.3)); const q = part(t, 'glow', r); for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283; q.blob(Math.cos(a) * R, R * 1.02 + Math.sin(a) * R, high * 0.035, high * 0.012, high * 0.012, high * 0.012, 5, k.n, 0, 1, () => c); } part(t, 'deck', r).box(0, -4, 0, high * 0.4, 5.5, high * 0.16, pal.rock[0], 0, { taper: 0.1 }); }
  else if (kind === 3) { const g = part(t, 'wall', r), tw = r.range(0.4, 1.4), n = 14, w = high * 0.14; for (let i = 0; i < n; i++) { const m = 1 - 0.75 * (i / n); g.box(0, -3 + ((high + 3) * i) / n, 0, w * m, (high + 3) / n + 0.05, w * m, blend(pal.wall[0], c, i / n), (tw * i) / n, { taper: 0.05 }); } part(t, 'glow', r).blob(0, high + 1, 0, high * 0.03, high * 0.05, high * 0.03, 6, k.n, 0, 1, () => c); }
  else { const o = tree({ ...k, fine: k.fine * 4 }, r.pick(['round', 'acacia', 'blossom']), high / 10); for (const [a, b] of o.parts) t.parts.set(a, b); t.wide = o.wide; }
  t.high = high; t.wide ||= high * 0.2; return t;
}
