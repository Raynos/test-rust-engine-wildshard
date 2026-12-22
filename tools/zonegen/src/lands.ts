// The nine kinds of land. Each makes its ground, says how high it is anywhere, and puts up what belongs there.
import { blend, carve, dim, dist2, Geo, Noise, sat, soft, step, type P3, type RGB, type Rng } from './core.ts';
import type { Land } from './plan.ts';
import type { Site } from './site.ts';
import { balloon, boat, bridge, castle, crystals, house, lamp, landmark, rock, ruin, skyscraper, temple, tower, tree, windmill, type Thing } from './things.ts';

export interface Ground {
  /** Height of what one can stand on, or -Infinity over nothing. */
  height: (x: number, z: number) => number;
  /** How well grass grows, 0 to 1. */
  lush: (x: number, z: number) => number;
  /** Adds one more thing of its own, for zones with room left. */
  more: (i: number) => void;
  /** Places worth circling or sailing round: x, z, radius and height. */
  rings: { x: number; z: number; r: number; y: number; on: 'air' | 'water' }[];
}
type H = (x: number, z: number) => number;

const slope = (h: H, x: number, z: number): number => { const a = h(x + 2, z) - h(x - 2, z), b = h(x, z + 2) - h(x, z - 2); const v = Math.sqrt(a * a + b * b) / 4; return v < 1e6 ? v : 9; };
/** A meandering line over the zone, as a distance from it. */
function course(r: Rng, n: Noise, bend = 60): H {
  const a = r.range(0, 6.283), c = Math.cos(a), s = Math.sin(a), off = r.range(-50, 50), w = r.range(0.007, 0.012), p = r.range(0, 99);
  return (x, z) => { const u = x * c + z * s, v = z * c - x * s, m = off + bend * n.at(u * w + p, 1.5) + bend * 0.25 * Math.sin(u * w * 3 + p), g = bend * w * 1.2; return Math.abs(v - m) / Math.sqrt(1 + g * g); };
}
/** What the water level of the plan does to an ordinary land: a river, or a coast. Water stands at 0. */
function watered(s: Site, dry: H): H {
  const { r, n, n2, plan } = s; if (!plan.water) return dry; s.level = 0;
  if (plan.water === 1) { const line = course(r.fork('river'), n), w = r.range(7, 13), lx = r.range(-90, 90), lz = r.range(-90, 90), lr = r.range(0, 1) < 0.5 ? r.range(30, 55) : 0; return (x, z) => { const d = Math.min(line(x, z), lr ? dist2(x, z, lx, lz) - lr + 9 * n2.at(x * 0.04, z * 0.04) + w : 1e9), k = step(w * 0.55, w + 38, d + 5 * n2.at(x * 0.05, z * 0.05)); return -4.2 + (dry(x, z) + 4.2) * k; }; }
  const a = r.range(0, 6.283), c = Math.cos(a), q = Math.sin(a), at = r.range(20, 80); return (x, z) => { const d = at - (x * c + z * q) + 48 * n.at(x * 0.009 + 3, z * 0.009) + 10 * n2.at(x * 0.04, z * 0.04), k = step(-34, 46, d); return -13 + (dry(x, z) + 13) * k; };
}
const wetLimit = (s: Site): number => (s.level === null ? -1e9 : s.level + 1.1);
/** A random dry, flat, free place. */
function spot(s: Site, r: Rng, h: H, wide: number, o: { reach?: number; steep?: number; high?: number; near?: readonly [number, number, number] } = {}): [number, number, number] | null {
  for (let t = 0; t < 60; t++) {
    let x = r.range(-1, 1) * (o.reach ?? 215), z = r.range(-1, 1) * (o.reach ?? 215); if (o.near) { const a = r.range(0, 6.283), d = Math.sqrt(r.next()) * o.near[2]; x = o.near[0] + Math.cos(a) * d; z = o.near[1] + Math.sin(a) * d; if (Math.abs(x) > 232 || Math.abs(z) > 232) continue; }
    const y = h(x, z); if (y < wetLimit(s) || y > (o.high ?? 1e9) || slope(h, x, z) > (o.steep ?? 0.28) || !s.claim(x, z, wide)) continue; return [x, y, z];
  }
  return null;
}
const lowest = (h: H, x: number, z: number, w: number): number => Math.min(...[h(x - w, z - w), h(x + w, z - w), h(x - w, z + w), h(x + w, z + w), h(x, z)].filter((y) => y > -1e6));
function trees(s: Site, h: H, count: number, o: { kinds?: number; clump?: number; big?: number; line?: number; high?: number; steep?: number; tag?: string } = {}): void {
  count = Math.round(count * { light: 0.75, middling: 1, heavy: 1.25 }[s.plan.tier]); const r = s.r.fork(`trees ${o.tag ?? ''}`), n = s.n, variety = Math.round((o.kinds ?? 5) * (s.plan.tier === 'light' ? 1 : s.plan.tier === 'middling' ? 2 : 4)), shapes = Array.from({ length: variety }, (_, i) => tree({ ...s.kit, fine: s.kit.fine * 0.7, r: r.fork(`shape ${i}`) }, s.pal.tree[i % s.pal.tree.length], o.big ?? 1)), w = 0.013 * r.range(0.8, 1.3), wet = wetLimit(s) + 0.6;
  s.scatter(`trees${o.tag ?? ''}`, shapes, count, () => {
    for (let t = 0; t < 5; t++) { const x = r.range(-246, 246), z = r.range(-246, 246); if (n.at(x * w + 40, z * w) + 0.35 * s.n2.at(x * 0.05, z * 0.05) < (o.clump ?? 0.05) || !s.isFree(x, z)) continue; const y = h(x, z); if (y < wet || y > (o.high ?? 1e9) + 12 * n.at(x * 0.03, z * 0.03) || slope(h, x, z) > (o.steep ?? 0.75) || s.onPath(x, z) > 0.2) continue; return [x, y - 0.15, z, r.range(0, 6.28), r.range(0.65, 1.25)]; }
    return null;
  }, { kind: 'tree', tint: 0.12 });
}
function rocks(s: Site, h: H, count: number, size: number, tag = ''): void {
  const r = s.r.fork(`rocks ${tag}`), shapes = Array.from({ length: s.plan.tier === 'light' ? 3 : 6 }, (_, i) => rock({ ...s.kit, r: r.fork(`${i}`) }, size, r.pick(['lump', 'cut', 'cut'])));
  s.scatter(`rocks${tag}`, shapes, count, () => { for (let t = 0; t < 4; t++) { const x = r.range(-240, 240), z = r.range(-240, 240), y = h(x, z); if (y < -1e6 || !s.isFree(x, z) || r.next() > slope(h, x, z) * 2 + 0.25) continue; return [x, y - size * 0.12, z, r.range(0, 6.28), r.range(0.35, 1.1)]; } return null; }, { kind: 'rock', solid: true, tint: 0.08 });
}
function village(s: Site, h: H, x: number, z: number, wide: number, count: number): void {
  const r = s.r.fork(`village ${x.toFixed(0)}`), hub: [number, number] = [x, z], arms = r.int(3, 5), turn = r.range(0, 6);
  for (let i = 0; i < arms; i++) { const a = turn + (i / arms) * 6.283; let p = hub; for (let q = 1; q <= 4; q++) { const b = a + r.range(-0.25, 0.25), e: [number, number] = [p[0] + Math.cos(b) * wide * 0.36, p[1] + Math.sin(b) * wide * 0.36]; s.paths.push({ a: p, b: e, w: 2 }); p = e; } }
  for (let i = 0; i < count; i++) {
    const t = house({ ...s.kit, r: r.fork(`house ${i}`) }), p = spot(s, r, h, t.wide * 0.75, { near: [x, z, wide], steep: 0.35 }); if (!p) continue;
    s.stand('house', t, p[0], lowest(h, p[0], p[2], 3) + 0.5, p[2], Math.atan2(x - p[0], z - p[2]) + r.range(-0.3, 0.3), { solid: 'wood' });
  }
  const l = lamp({ ...s.kit, r: r.fork('lamp') });
  s.scatter(`lamps ${x.toFixed(0)}`, [l], arms * 6, (i) => { const p = s.paths[s.paths.length - 1 - (i % (arms * 4))], q = r.next(), px = p.a[0] + (p.b[0] - p.a[0]) * q + 2.6, pz = p.a[1] + (p.b[1] - p.a[1]) * q, y = h(px, pz); if (y < wetLimit(s)) return null; s.lamp([px, y + 3.8, pz], 0.7); return [px, y, pz, r.range(0, 6), 1]; });
}
const heroes = (s: Site, r: Rng, high: number): Thing => { const k = { ...s.kit, r: r.fork('hero') }; return r.pick([(): Thing => landmark(k, high), (): Thing => castle(k, high * 0.42), (): Thing => temple(k, high * 0.36, 5), (): Thing => landmark(k, high)])(); };
function hero(s: Site, h: H, high: number, near?: readonly [number, number, number]): [number, number, number] | null {
  const r = s.r.fork('hero place'), t = heroes(s, r, high), p = spot(s, r, h, Math.min(24, t.wide * 0.8), { near: near ?? [0, 0, 130], steep: 0.4 }) ?? null; if (!p) return null; s.stand('landmark', t, p[0], lowest(h, p[0], p[2], Math.min(10, t.wide * 0.5)) + 0.4, p[2], r.range(0, 6)); s.note(p[0], p[2], p[1] + t.high); return p;
}
/** Unique rocks, houses, towers and trees, one after another. */
const filler = (s: Site, h: H, list: ((r: Rng, i: number) => Thing | null)[]) => (i: number): void => {
  const r = s.r.fork(`more ${i}`), t = list[i % list.length](r, i); if (!t) return; const p = spot(s, r, h, Math.min(14, t.wide * 0.6), { steep: 0.7 }); if (!p) { s.stand('more', t, r.range(-235, 235), -1e3 + 1e3 + Math.max(-20, h(0, 0)), r.range(-235, 235), 0); return; }
  s.stand('more', t, p[0], lowest(h, p[0], p[2], t.wide * 0.4), p[2], r.range(0, 6.28));
};
const someRock = (s: Site, size: number) => (r: Rng): Thing => rock({ ...s.kit, fine: s.kit.fine * 2.4, r }, r.range(0.6, 1.4) * size, r.pick(['cut', 'lump', 'arch', 'table', 'spire']));
const someTree = (s: Site, big: number) => (r: Rng): Thing => tree({ ...s.kit, fine: s.kit.fine * 5, r }, r.pick(s.pal.tree), big * r.range(0.7, 1.4));
const someHouse = (s: Site) => (r: Rng): Thing => house({ ...s.kit, r }, r.int(1, 3), r.range(0.9, 1.4));

const plain = (s: Site): Ground => {
  const { r, n, n2, pal } = s, roll = r.range(7, 15), kx = r.range(-110, 110), kz = r.range(-110, 110), knoll = r.range(14, 30), a = r.range(0, 3), ca = Math.cos(a), sa = Math.sin(a), size = r.range(46, 74), out = { d: 0, edge: 0, id: 0 }, share = r.range(-0.12, 0.15);
  const h = watered(s, (x, z) => { const m = s.inside(x, z), k = dist2(x, z, kx, kz); return 2.4 + s.rim(x, z) + m * (roll * (0.7 + n.fbm(x / 150, z / 150, 4)) * 0.9 + knoll * step(95, 12, k + 14 * n2.at(x * 0.03, z * 0.03))); });
  // Fields: plots of one crop each, ploughed in rows, with a dark hedge between.
  const crops: RGB[] = [pal.dry, blend(pal.dry, pal.grass[1], 0.5), blend(pal.dirt, pal.dry, 0.25), pal.grass[2], blend(pal.grass[0], pal.flower[0], 0.45), blend(pal.grass[1], pal.flower[1 % pal.flower.length], 0.35), pal.grass[1], pal.dry];
  const field = (x: number, z: number): number => { n.cell((x * ca + z * sa + 9 * n2.at(x * 0.02, z * 0.02)) / size, (z * ca - x * sa + 9 * n2.at(x * 0.02 + 7, z * 0.02)) / (size * 0.62), out); return n.at(x * 0.0065 + 11, z * 0.0065) > share && dist2(x, z, kx, kz) > 60 && s.inside(x, z, 30) > 0.5 ? 1 : 0; };
  const vx = kx + 90 * (kx > 0 ? -1 : 1), vz = kz + 50 * (kz > 0 ? -1 : 1); village(s, h, vx, vz, 62, r.int(12, 24)); if (r.chance(0.6)) village(s, h, -vx, -vz * 0.6, 40, r.int(6, 12));
  s.paths.push({ a: [vx, vz], b: [kx, kz], w: 2 }, { a: [vx, vz], b: [vx > 0 ? 250 : -250, vz * 1.3], w: 2.4 }, { a: [kx, kz], b: [kx * 1.4, kz > 0 ? 250 : -250], w: 2.4 });
  hero(s, h, r.range(38, 62), [kx, kz, 16]);
  for (let i = 0; i < r.int(2, 5); i++) { const p = spot(s, r, h, 8, { steep: 0.3 }); if (!p) continue; const m = windmill({ ...s.kit, r: r.fork(`mill ${i}`) }), yaw = r.range(0, 6.28); s.stand('mill', m.body, p[0], p[1], p[2], yaw); const g = s.group(m.sails); g.position.set(p[0] + Math.sin(yaw) * m.hub[2], p[1] + m.hub[1], p[2] + Math.cos(yaw) * m.hub[2]); g.rotation.y = yaw; if (s.plan.movers) { s.movers++; s.zone.mover(`mill ${i}`, g, { seconds: r.range(9, 16), spin: { axis: [0, 0, 1], turns: r.pick([-1, 1]) } }); } else s.zone.add(g); }
  s.land(h, s.paint({ extra: (x, z, y, c) => { if (y < 1.5 || slope(h, x, z) > 0.4 || !field(x, z)) return c; if (out.edge < 0.05) return dim(pal.leaf[0], 0.75); const crop = crops[Math.floor(out.id * 7.99)], row = Math.sin((out.id > 0.5 ? x * ca + z * sa : z * ca - x * sa) * 1.55) * 0.13; return dim(blend(c, crop, 0.88), 1 + row); } }));
  trees(s, h, 1100, { clump: 0.2 }); rocks(s, h, 90, 3);
  return { height: h, lush: (x, z) => (field(x, z) ? 0.15 : 0.9), rings: [{ x: kx, z: kz, r: 80, y: 75, on: 'air' }, { x: vx, z: vz, r: 110, y: 60, on: 'air' }], more: filler(s, h, [someTree(s, 1.5), someHouse(s), someRock(s, 7)]) };
};

const dunes = (s: Site): Ground => {
  const { r, n, n2, pal } = s, a = r.range(0, 6.283), c = Math.cos(a), q = Math.sin(a), long = r.range(58, 92), high = r.range(13, 25), warp = r.range(30, 55);
  const ridge = (u: number): number => { const t = u - Math.floor(u); return t < 0.72 ? step(0, 0.72, t) : 1 - step(0.72, 1, t) * 1; };
  const h = watered(s, (x, z) => { const m = s.inside(x, z, 60), u = x * c + z * q, v = z * c - x * q, w = warp * n.at(v * 0.008, u * 0.004); return 2.2 + s.rim(x, z) + m * (high * (0.62 + 0.6 * n.at(x * 0.007 + 4, z * 0.007)) * ridge((u + w) / long) + 2.6 * ridge((u * 0.8 - v * 0.45 + w * 0.5) / 15) * (0.6 + n2.at(x * 0.02, z * 0.02)) + 5 * n.fbm(x / 110, z / 110, 2)); });
  s.land(h, s.paint({ bare: 1, extra: (x, z, y, g) => { const rip = Math.sin((x * c + z * q + 6 * n2.at(x * 0.05, z * 0.05)) * 1.3) * 0.05, wet = s.level === null ? 0 : step(9, 2, y); return blend(dim(blend(pal.sand, pal.dry, sat(n.at(x * 0.01, z * 0.01) + 0.3)), 1 + rip), g, wet * 0.9); } }));
  hero(s, h, r.range(34, 60)); const p = spot(s, r, h, 22, { steep: 0.5 }); if (p) s.stand('ruin', ruin({ ...s.kit, r: r.fork('ruin') }, 24), p[0], p[1] - 0.5, p[2], a);
  if (s.plan.water || r.chance(0.5)) village(s, h, r.range(-110, 110), r.range(-110, 110), 45, r.int(8, 16));
  for (let i = 0; i < 9; i++) { const o = spot(s, r, h, 10, { steep: 0.8 }); if (o) { const t = someRock(s, 13)(r.fork(`big ${i}`)); s.stand('rock', t, o[0], o[1] - 2, o[2], r.range(0, 6)); s.note(o[0], o[2], o[1] + t.high); } }
  if (s.plan.water) trees(s, h, 700, { clump: -0.1, high: 9 }); else trees(s, h, 130, { clump: 0.25 }); rocks(s, h, 160, 3.4);
  return { height: h, lush: (x, z) => (s.level === null ? 0.08 : step(12, 3, h(x, z))), rings: [{ x: 0, z: 0, r: 130, y: 62, on: 'air' }], more: filler(s, h, [someRock(s, 12), (e) => ruin({ ...s.kit, r: e }, e.range(9, 18)), someRock(s, 8)]) };
};

const canyon = (s: Site): Ground => {
  const { r, n, n2, pal } = s, deep = r.range(52, 84), scale = r.range(150, 215), steps = r.int(4, 7), px = r.range(0, 99), top = 4, mesa = r.range(16, 34);
  const near = (x: number, z: number): number => Math.abs(n.fbm(x / scale + px, z / scale, 3)) + 0.02 * n2.at(x * 0.05, z * 0.05) + (1 - s.inside(x, z, 60)) * 0.5;
  const h: H = (x, z) => { const c = near(x, z), t = step(0.24, 0.045, c), f = t * steps, i = Math.floor(f), e = f - i, shelf = (i + step(0.55, 1, e)) / steps, up = s.inside(x, z) * mesa * step(0.2, 0.26, n.at(x * 0.012 - 7, z * 0.012 + 3) - step(0.3, 0.16, c) * 0.4); return top + s.rim(x, z) + up + 2 * n2.at(x * 0.02, z * 0.02) - deep * (shelf * 0.94 + t * 0.06); };
  const floor = top - deep; if (s.plan.water) s.level = floor + (s.plan.water === 1 ? 2.5 : deep * 0.32);
  s.land(h, s.paint({ bare: 0.25, extra: (x, z, y, g) => { const band = Math.sin(y * 0.85 + n.at(x * 0.012, z * 0.012) * 5) * 0.5 + 0.5; return y < top - 6 && y > floor + 7 ? blend(g, blend(pal.rock[0], pal.rock[1] ?? pal.sand, band), 0.8) : g; } }), floor - 14);
  for (let i = 0, made = 0; i < 160 && made < 5; i++) { // bridges where the gap is short
    const x = r.range(-170, 170), z = r.range(-170, 170), a = r.range(0, 3.14); if (h(x, z) > top - 25) continue; const go = (d: number): [number, number] => { let q = 0; while (q < 70 && h(x + Math.cos(a) * q * d, z + Math.sin(a) * q * d) < top - 1.5) q += 2; return [x + Math.cos(a) * (q + 3) * d, z + Math.sin(a) * (q + 3) * d]; }, A = go(1), B = go(-1), L = dist2(A[0], A[1], B[0], B[1]); if (L > 95 || L < 20) continue; const ya = h(...A), yb = h(...B); if (ya < top - 3 || yb < top - 3 || Math.abs(ya - yb) > 9) continue;
    s.stand('bridge', bridge({ ...s.kit, r: r.fork(`bridge ${i}`) }, [A[0], ya + 0.5, A[1]], [B[0], yb + 0.5, B[1]], r.range(3.5, 6), h, r.range(0.02, 0.09)), 0, 0, 0, 0, { solid: 'wood' }); made++; }
  hero(s, h, r.range(34, 58)); village(s, h, r.range(-150, 150), r.range(-150, 150), 50, r.int(9, 17));
  for (let i = 0; i < 8; i++) { const o = spot(s, r, h, 11, { steep: 1 }); if (o) s.stand('rock', someRock(s, 14)(r.fork(`big ${i}`)), o[0], o[1] - 2, o[2], r.range(0, 6)); }
  trees(s, h, 750, { clump: 0.02 }); rocks(s, h, 260, 3.6);
  return { height: h, lush: (x, z) => (h(x, z) > top - 3 ? 0.55 : 0.3), rings: [{ x: 0, z: 0, r: 120, y: 40, on: 'air' }, { x: 40, z: -30, r: 70, y: -deep * 0.35, on: 'air' }], more: filler(s, h, [someRock(s, 11), someTree(s, 1.4), someRock(s, 7)]) };
};

const mountains = (s: Site): Ground => {
  const { r, n, n2 } = s, high = r.range(105, 185), scale = r.range(150, 230), px = r.range(-55, 55), pz = r.range(-55, 55), sharp = r.range(0.85, 1.25);
  const h = watered(s, (x, z) => { const m = s.inside(x, z, 150), w = 26 * n.at(x * 0.011, z * 0.011), k = step(205, 20, dist2(x, z, px, pz) + w), e = n.ridge(x / scale + 3, z / scale, 6), g = 0.35 * k + 0.65 * k * e ** sharp * 1.25; return 2.6 + s.rim(x, z) + m * (high * g + 7 * n.fbm(x / 60, z / 60, 4) * (1 - k * 0.4) + 1.6 * n2.at(x * 0.09, z * 0.09) * k); });
  s.land(h, s.paint({ snow: high * r.range(0.5, 0.68), bare: 0.1 })); village(s, h, px > 0 ? -165 : 165, pz > 0 ? -150 : 150, 55, r.int(9, 18));
  let peak: P3 = [0, -99, 0]; for (let z = -120; z <= 120; z += 6) for (let x = -120; x <= 120; x += 6) { const y = h(x, z); if (y > peak[1]) peak = [x, y, z]; } s.note(peak[0], peak[2], peak[1]); hero(s, h, r.range(26, 42), [-px * 2.4, -pz * 2.4, 70]);
  trees(s, h, 3000, { clump: -0.16, high: high * 0.45, steep: 0.95, kinds: 5 }); rocks(s, h, 420, 4.4);
  return { height: h, lush: (x, z) => step(high * 0.4, high * 0.2, h(x, z)) * 0.9, rings: [{ x: px, z: pz, r: 150, y: high * 0.75, on: 'air' }], more: filler(s, h, [someRock(s, 10), someTree(s, 1.4), someHouse(s)]) };
};

const forest = (s: Site): Ground => {
  const { r, n, n2 } = s, roll = r.range(16, 34), holes = Array.from({ length: r.int(3, 6) }, () => [r.range(-165, 165), r.range(-165, 165), r.range(18, 38)] as const);
  const open = (x: number, z: number): number => holes.reduce((m, [a, b, w]) => Math.min(m, dist2(x, z, a, b) / w), 9);
  const h = watered(s, (x, z) => { const m = s.inside(x, z); return 2.4 + s.rim(x, z) + m * (roll * (0.55 + n.fbm(x / 125, z / 125, 4)) * (0.35 + 0.65 * step(0.6, 1.8, open(x, z))) + 1.2 * n2.at(x * 0.06, z * 0.06)); });
  holes.forEach(([x, z, w], i) => { const k = { ...s.kit, r: r.fork(`clearing ${i}`) }, y = h(x, z); if (i) s.paths.push({ a: [holes[i - 1][0], holes[i - 1][1]], b: [x, z], w: 1.7 }); if (y < wetLimit(s)) return; if (i === 0) hero(s, h, r.range(36, 60), [x, z, 8]); else if (i === 1) village(s, h, x, z, w, 9); else { s.claim(x, z, w * 0.5, false); s.stand('ruin', i % 2 ? temple(k, 11, 3) : ruin(k, 15), x, y, z, r.range(0, 6)); } });
  for (let i = 0; i < r.int(5, 11); i++) { const p = spot(s, r, h, 9, { steep: 0.6 }); if (p) { const t = tree({ ...s.kit, fine: s.kit.fine * 3, r: r.fork(`giant ${i}`) }, r.pick(s.pal.tree), r.range(2.6, 4)); s.stand('giant tree', t, p[0], p[1] - 0.5, p[2], 0, { kind: 'tree', solid: 'wood' }); s.note(p[0], p[2], p[1] + t.high); } }
  s.land(h, s.paint({ extra: (x, z, _y, c) => dim(c, 0.72 + 0.3 * step(1.3, 0.7, open(x, z))) })); trees(s, h, 6800, { clump: -0.55, kinds: 8, steep: 1.2 }); rocks(s, h, 260, 4);
  return { height: h, lush: (x, z) => 0.35 + 0.6 * step(1.2, 0.8, open(x, z)), rings: [{ x: 0, z: 0, r: 140, y: roll + 45, on: 'air' }], more: filler(s, h, [someTree(s, 1.5), someTree(s, 1.1), someRock(s, 7)]) };
};

const city = (s: Site): Ground => {
  const { r, n, pal } = s, cx = r.range(-60, 60), cz = r.range(-60, 60), high = r.range(60, 150), street = r.range(9, 14), ease = r.range(0.008, 0.014), stone = blend(pal.rock[0], pal.wall[0], 0.35), road = dim(blend(pal.rock[0], [0.12, 0.12, 0.13], 0.7), 0.8);
  const h = watered(s, (x, z) => 2.4 + s.rim(x, z) + s.inside(x, z, 40) * 1.2 * n.at(x * 0.01, z * 0.01));
  const cut = (): number[] => { const out = [-238]; while (out.at(-1)! < 205) out.push(out.at(-1)! + r.range(36, 62)); out[out.length - 1] = Math.min(238, out.at(-1)!); return out; }, X = cut(), Z = cut(), parks: [number, number, number, number][] = [], kinds = [s.kit.fine > 2 ? 3 : 2, 4];
  const slabs = new Geo(r.fork('blocks')), lit = lamp({ ...s.kit, r: r.fork('lamp') }), posts: P3[] = []; let count = 0;
  for (let i = 1; i < X.length; i++) for (let j = 1; j < Z.length; j++) {
    const a = X[i - 1] + street / 2, b = X[i] - street / 2, c = Z[j - 1] + street / 2, d = Z[j] - street / 2, mx = (a + b) / 2, mz = (c + d) / 2, w = b - a, l = d - c, corners = [h(a, c), h(b, c), h(a, d), h(b, d)], y = Math.max(...corners); if (Math.min(...corners) < wetLimit(s) || y > 7 || w < 14 || l < 14) continue;
    const far = dist2(mx, mz, cx, cz), park = r.chance(0.13); slabs.plate([[a, d], [b, d], [b, c], [a, c]], Math.min(...corners) - 1, y + 0.35, stone, park ? pal.grass[0] : (x, _y, z) => dim(stone, 1 + 0.12 * n.at(x * 0.3, z * 0.3)), false); posts.push([a + 1, y + 0.3, c + 1], [b - 1, y + 0.3, d - 1]);
    if (park) { parks.push([mx, mz, w, l]); s.claim(mx, mz, Math.min(w, l) * 0.2, false); if (r.chance(0.5)) s.stand('monument', r.chance(0.5) ? temple({ ...s.kit, r: r.fork(`park ${i} ${j}`) }, 10, 3) : ruin({ ...s.kit, r: r.fork(`park ${i} ${j}`) }, 11), mx, y + 0.3, mz); continue; }
    s.claim(mx, mz, Math.min(w, l) * 0.5, false); const cols = w > 34 ? r.int(1, kinds[0]) : r.int(1, 2), rows = l > 34 ? r.int(1, kinds[0]) : r.int(1, 2);
    for (let p = 0; p < cols; p++) for (let q = 0; q < rows; q++) { const lw = w / cols - 2.4, ll = l / rows - 2.4, bx = a + (p + 0.5) * (w / cols), bz = c + (q + 0.5) * (l / rows), peak = high * Math.exp(-far * ease) * r.range(0.45, 1.25), k = { ...s.kit, r: r.fork(`b ${count++}`) }, t = peak < 9 && r.chance(0.6) ? house(k, r.int(2, 3), Math.min(1.4, Math.min(lw, ll) / 11)) : skyscraper(k, lw * r.range(0.8, 1), ll * r.range(0.8, 1), Math.max(8, peak)); s.stand('building', t, bx, y + 0.35, bz, 0); s.note(bx, bz, t.high); }
  }
  s.put('blocks', 'deck', slabs, { solid: 'stone' }); s.scatter('street lamps', [lit], posts.length, (i) => { if (i % 2) s.lamp([posts[i][0], posts[i][1] + 4, posts[i][2]], 1.2); return [...posts[i], r.range(0, 6), 1.2]; });
  if (s.level !== null) for (const [list, along] of [[X, true], [Z, false]] as const) for (const at of list.slice(1, -1)) { let from: number | null = null, made = 0; for (let q = -230; q <= 230 && made < 2; q += 4) { const wet = (along ? h(at, q) : h(q, at)) < 1.4; if (wet && from === null) from = q - 6; if (!wet && from !== null) { if (from > -226 && q - from < 95) { const p = (v: number): P3 => (along ? [at, 3, v] : [v, 3, at]); s.stand('bridge', bridge({ ...s.kit, r: r.fork(`bridge ${at}`) }, p(from), p(q + 4), street * 0.7, h, 0.05), 0, 0, 0); made++; } from = null; } } }
  s.land(h, s.paint({ extra: (x, z, y, c) => (y > 6 || y < 1.6 ? c : blend(blend(c, road, step(232, 214, Math.max(Math.abs(x), Math.abs(z)) + 14 * n.at(x * 0.03, z * 0.03))), stone, step(0.2, 0.5, n.at(x * 0.05, z * 0.05)) * 0.12)) }));
  const kinds2 = Array.from({ length: 4 }, (_, i) => tree({ ...s.kit, r: r.fork(`park tree ${i}`) }, s.pal.tree[i % s.pal.tree.length], 0.8)); s.scatter('park trees', kinds2, parks.length * 24 + posts.length * 2, (i) => { if (i < parks.length * 24) { const [x, z, w, l] = parks[Math.floor(i / 24)], a = x + r.range(-0.45, 0.45) * w, b = z + r.range(-0.45, 0.45) * l; return dist2(a, b, x, z) < 9 ? null : [a, h(a, b) + 0.3, b, r.range(0, 6), r.range(0.6, 1)]; } const p = posts[(i - parks.length * 24) >> 1], v = r.range(3, 28), q = i & 1; return [p[0] + (q ? v : 0), p[1], p[2] + (q ? 0 : v), r.range(0, 6), r.range(0.4, 0.6)]; }, { kind: 'tree', tint: 0.1 });
  return { height: h, lush: (x, z) => (parks.some(([a, b, w, l]) => Math.abs(x - a) < w / 2 && Math.abs(z - b) < l / 2) ? 0.8 : h(x, z) > 7 ? 0.6 : 0), rings: [{ x: cx, z: cz, r: 95, y: high * 0.8, on: 'air' }, { x: cx, z: cz, r: 150, y: high * 0.45, on: 'air' }], more: (i) => { const e = r.fork(`more ${i}`), j = e.int(1, X.length - 1), sky = i % 40 === 0, t = !sky ? (i % 2 ? house({ ...s.kit, r: e }, e.int(2, 4), 0.7) : someTree(s, 0.8)(e)) : balloon({ ...s.kit, fine: s.kit.fine * 2, r: e }, e.range(6, 11)); if (!sky) { const x = X[j] - street / 2 - 5, z = e.range(-220, 220), y = h(x, z); if (y > wetLimit(s) && y < 7) s.stand('kiosk', t, x, y + 0.3, z, e.range(0, 6)); } else s.stand('balloon', t, e.range(-200, 200), e.range(high * 0.5, high * 1.2), e.range(-200, 200), e.range(0, 6), { solid: false }); } };
};

/** Pieces of land held up by nothing, or islands standing in a sea. */
const islands = (s: Site): Ground => {
  const { r, n, n2, pal } = s, sky = s.plan.water === 0, count = sky ? r.int(9, 15) : r.int(6, 11), list: { x: number; z: number; y: number; w: number; tall: number }[] = [];
  for (let t = 0; t < 400 && list.length < count; t++) { const w = (list.length === 0 ? r.range(62, 84) : r.range(20, 48)) * (sky ? 0.88 : 1), x = r.range(-1, 1) * (225 - w), z = r.range(-1, 1) * (225 - w); if (list.some((o) => dist2(x, z, o.x, o.z) < (o.w + w) * (sky ? 1.02 : 0.9))) continue; list.push({ x: list.length ? x : x * 0.3, z: list.length ? z : z * 0.3, y: sky ? r.range(18, 125) * (list.length ? 1 : 0.6) : 0, w, tall: r.range(0.16, 0.5) }); }
  const lumps = (x: number, z: number): number => 7 * n.at(x * 0.045, z * 0.045) + 3 * n2.at(x * 0.11, z * 0.11);
  if (sky) {
    const topOf = (o: (typeof list)[number], x: number, z: number): number => { const q = (dist2(x, z, o.x, o.z) + lumps(x, z)) / o.w; return o.y + o.w * o.tall * 0.45 * step(1, 0.15, q) * (0.75 + 0.6 * n.at(x * 0.03, z * 0.03)) + 0.8 * n2.at(x * 0.08, z * 0.08); };
    const on = (x: number, z: number): (typeof list)[number] | null => { let best = null; for (const o of list) if (dist2(x, z, o.x, o.z) + lumps(x, z) < o.w * 0.9 && (!best || o.y > best.y)) best = o; return best; }, h: H = (x, z) => { const o = on(x, z); return o ? topOf(o, x, z) : -Infinity; }, ground = s.paint();
    s.paths = []; for (const o of list) {
      const deep = o.w * r.range(0.9, 1.5), f = r.range(0.05, 0.08), g = carve(r.fork(`island ${o.x}`), (x, y, z) => { const q = dist2(x, z, o.x, o.z) + lumps(x, z), low = (o.y - y) / deep, wide = o.w * (low < 0 ? 1 : Math.max(0, 1 - low) ** 0.62); return Math.min(topOf(o, x, z) - y, (wide - q) * 0.75 + (low > 0.04 ? 5 * n.fbm3(x * f, y * f * 0.6, z * f, 2) : 0)); }, [o.x - o.w - 10, o.y - deep - 6, o.z - o.w - 10, o.x + o.w + 10, o.y + o.w * 0.36 + 6, o.z + o.w + 10], s.cell * 0.72, (x, y, z, up) => (up > 0.55 && y > o.y - 3 ? ground(x, y, z, up) : dim(blend(pal.rock[0], pal.rock[1] ?? pal.dirt, Math.sin(y * 0.5 + n.at(x * 0.03, z * 0.03) * 4) * 0.5 + 0.5), 0.75 + 0.25 * sat(up + 0.6))));
      s.put('floating island', 'cliff', g, { solid: 'ground' }); s.note(o.x, o.z, o.y + 20);
    }
    const near = [...list].sort((a, b) => a.y - b.y); near.forEach((o, i) => { const to = near.slice(i + 1).map((q) => ({ q, d: dist2(o.x, o.z, q.x, q.z) - o.w - q.w })).filter(({ q, d }) => d < 75 && Math.abs(q.y - o.y) < 45).sort((a, b) => a.d - b.d)[0]; if (!to) return; const L = dist2(o.x, o.z, to.q.x, to.q.z), ux = (to.q.x - o.x) / L, uz = (to.q.z - o.z) / L, edge = (a: typeof o, d: number): P3 => { let q = a.w * 1.1; while (q > 4 && on(a.x + ux * q * d, a.z + uz * q * d) !== a) q -= 1; q -= 2; const x = a.x + ux * q * d, z = a.z + uz * q * d; return [x, topOf(a, x, z) + 0.4, z]; }; s.stand('bridge', bridge({ ...s.kit, r: r.fork(`bridge ${i}`) }, edge(o, 1), edge(to.q, -1), r.range(3, 4.5), () => 1e9, r.range(-0.05, 0.06)), 0, 0, 0, 0, { solid: 'wood' }); });
    hero(s, h, r.range(34, 56), [list[0].x, list[0].z, 24]); village(s, h, list[0].x, list[0].z, list[0].w * 0.7, r.int(9, 15)); for (const o of list.slice(1, 6)) if (o.w > 28) { const p = spot(s, r, h, 6, { near: [o.x, o.z, o.w * 0.5], steep: 0.5 }); if (p) s.stand('home', r.chance(0.5) ? temple({ ...s.kit, r: r.fork(`t ${o.x}`) }, 9) : tower({ ...s.kit, r: r.fork(`t ${o.x}`) }, r.range(14, 26), 7), p[0], p[1], p[2], r.range(0, 6)); }
    for (const k of s.sides()) for (let i = 0; i < 7; i++) { const a = -210 + i * 70 + r.range(-12, 12), b = 238, t = rock({ ...s.kit, r: r.fork(`pillar ${k} ${i}`) }, r.range(30, 48), 'spire'); s.stand('pillar', t, k === 0 ? b : k === 1 ? -b : a, r.range(-12, 6), k === 2 ? b : k === 3 ? -b : a, r.range(0, 6)); }
    trees(s, h, 2600, { clump: -0.35, steep: 1 }); rocks(s, h, 200, 3);
    s.view = { from: [280, 190, 340], to: [0, 34, 0], degrees: 46 };
    return { height: h, lush: () => 0.9, rings: [{ x: 0, z: 0, r: 150, y: 120, on: 'air' }, { x: 60, z: 40, r: 90, y: 60, on: 'air' }], more: (i) => { const e = r.fork(`more ${i}`), o = list[i % list.length]; if (i % 2) { const t = someRock(s, 6)(e); s.stand('floating rock', t, o.x + e.range(-1, 1) * (o.w + 22), o.y - e.range(5, 40), o.z + e.range(-1, 1) * (o.w + 22), e.range(0, 6), { solid: false }); } else { const p = spot(s, e, h, 4, { near: [o.x, o.z, o.w * 0.85], steep: 0.9 }); if (p) s.stand('tree', someTree(s, 1.4)(e), p[0], p[1] - 0.3, p[2], 0, { kind: 'tree' }); } } };
  }
  s.level = 0; const reef = r.range(0.3, 0.6);
  const h: H = (x, z) => { let y = -15 + 3 * n.fbm(x / 70, z / 70, 3); for (const o of list) { const q = (dist2(x, z, o.x, o.z) + lumps(x, z) * 1.6) / o.w; if (q > 1.7) continue; const land = q < 1 ? 2.2 * step(1, 0.86, q) + o.w * o.tall * step(0.92, 0.1, q) ** 1.3 * (0.7 + 0.75 * n.fbm(x / 34, z / 34, 3)) : -15 * step(1, 1.7, q) ** (1.4 + reef); y = -soft(-y, -land, 1.5); } return y + s.rim(x, z); };
  list.slice(0, 5).forEach((o, i) => { if (i === 0 || (i < 3 && o.w > 30)) village(s, h, o.x + o.w * 0.35, o.z + o.w * 0.3, o.w * 0.6, i ? 7 : r.int(12, 20)); }); s.land(h, s.paint(), -30); hero(s, h, r.range(34, 58), [list[0].x, list[0].z, 40]);
  list.slice(1).forEach((o, i) => { const k = { ...s.kit, r: r.fork(`isle ${i}`) }, p = spot(s, r, h, 7, { near: [o.x, o.z, o.w * 0.6], steep: 0.6 }); if (p) s.stand('mark', i % 3 === 0 ? temple(k, 10) : i % 3 === 1 ? tower(k, r.range(14, 26), 7) : ruin(k, 12), p[0], lowest(h, p[0], p[2], 4), p[2], r.range(0, 6)); });
  trees(s, h, 2300, { clump: -0.3, steep: 0.9 }); rocks(s, h, 260, 4.2);
  for (let i = 0; i < 9; i++) { const x = r.range(-225, 225), z = r.range(-225, 225); if (h(x, z) < -4) s.stand('sea stack', rock({ ...s.kit, fine: s.kit.fine * 2, r: r.fork(`stack ${i}`) }, r.range(9, 20), r.pick(['spire', 'arch', 'table', 'cut'])), x, -3, z, r.range(0, 6)); }
  return { height: h, lush: (x, z) => step(2, 4, h(x, z)), rings: [...list.slice(0, 3).map((o) => ({ x: o.x, z: o.z, r: o.w * 1.45, y: 0, on: 'water' as const })), { x: 0, z: 0, r: 150, y: 80, on: 'air' }], more: (i) => { const e = r.fork(`more ${i}`); if (i % 2) { const x = e.range(-235, 235), z = e.range(-235, 235), y = h(x, z); s.stand('rock', someRock(s, 6)(e), x, y < 0 ? -2.5 : y - 1, z, e.range(0, 6)); } else filler(s, h, [someTree(s, 1.4)])(i); } };
};

/** Cliffs hollowed by the sea: caves, arches and stacks, all one carved rock. Without water, the same shapes stand on dry land. */
const seacaves = (s: Site): Ground => {
  const { r, n, n2, pal } = s, wet = s.plan.water > 0, top = r.range(26, 48), a = r.range(0, 6.283), ca = Math.cos(a), sa = Math.sin(a), floorY = wet ? -13 : 3, cover = r.range(-0.34, -0.12), stacks = Array.from({ length: r.int(9, 16) }, () => [r.range(-215, 215), r.range(-215, 215), r.range(7, 17), r.range(0.45, 1)] as const);
  // How far inside the rock a place is, in metres, before the small shapes.
  const inland = (x: number, z: number): number => { let d = 95 * (n.fbm(x / 175 + 2, z / 175, 3) + cover + 0.0016 * (x * ca + z * sa)); for (const [u, v, w] of stacks) d = Math.max(d, w - dist2(x, z, u, v)); const m = 250 - Math.max(Math.abs(x), Math.abs(z)); return Math.min(d, m * 0.7 - 6); };
  const flat = (x: number, z: number): number => top * (0.82 + 0.3 * n.at(x * 0.009, z * 0.009)) + 2.5 * n2.at(x * 0.035, z * 0.035) + s.rim(x, z) * 0.6;
  const holes = Array.from({ length: r.int(8, 15) }, () => { const x = r.range(-170, 170), z = r.range(-170, 170), b = r.range(0, 6.283), L = r.range(35, 80), w = r.range(8, 15); return { x, z, c: Math.cos(b), s: Math.sin(b), L, w }; });
  const solid = (x: number, y: number, z: number): number => {
    const i = inland(x, z); if (i < -22) return -8; const over = 7.5 * n.at3(x * 0.032, y * 0.055, z * 0.032) + 2.6 * n2.at3(x * 0.09, y * 0.12, z * 0.09), bulge = 6 * step(0.15, 0.7, y / top) - 3 * step(12, 2, y - (wet ? 0 : 4)); let d = Math.min(flat(x, z) - y, (i + over + bulge) * 0.75);
    if (d > -6 && y < top * 0.75) for (const h of holes) { const u = (x - h.x) * h.c + (z - h.z) * h.s, v = (z - h.z) * h.c - (x - h.x) * h.s; if (Math.abs(u) > h.L || Math.abs(v) > h.w * 1.4) continue; const e = Math.sqrt(v * v + (y - (wet ? 1 : 4)) ** 2 * 0.62) - h.w * (1 + 0.25 * n.at(u * 0.06, h.x)); d = Math.min(d, Math.max(e, Math.abs(u) - h.L) * 0.8); } return d;
  };
  if (wet) s.level = 0; const paint = s.paint(), rockPaint = (x: number, y: number, z: number, up: number): RGB => { if (up > 0.6 && y > top * 0.45) return paint(x, y, z, 1); const q = Math.sin(y * 0.55 + n.at(x * 0.02, z * 0.02) * 4) * 0.5 + 0.5, c = blend(pal.rock[0], pal.rock[1] ?? pal.sand, q); return dim(wet ? blend(c, dim(pal.leaf[0], 0.7), step(4, 0.5, y) * 0.6) : c, 0.78 + 0.28 * sat(up + 0.5)); };
  const h: H = (x, z) => { const i = inland(x, z); if (i < 7) return i < -9 ? bed(x, z) : -Infinity; for (let y = flat(x, z) + 1; y > top * 0.4; y -= 0.75) if (solid(x, y, z) > 0) return y + 0.3; return -Infinity; }, bed: H = (x, z) => (wet ? floorY + 11 * step(-34, 2, inland(x, z)) : floorY) + 2.4 * n.fbm(x / 40, z / 40, 3) + s.rim(x, z);
  s.put('cliffs', 'cliff', carve(r.fork('cliffs'), solid, [-250, floorY - 5, -250, 250, top * 1.35 + 62 * (s.plan.edges ? 1 : 0), 250], s.cell, rockPaint, 1.5), { solid: 'stone' }); s.land(bed, s.paint(), -30);
  hero(s, h, r.range(34, 56)); village(s, h, r.range(-90, 90) + ca * 70, r.range(-90, 90) + sa * 70, 60, r.int(10, 18)); trees(s, h, 1500, { clump: -0.1, steep: 1.2 }); rocks(s, h, 160, 3.6);
  return { height: h, lush: (x, z) => (inland(x, z) > 9 ? 0.95 : wet ? 0 : 0.5), rings: [{ x: 0, z: 0, r: 140, y: top + 40, on: 'air' }, ...stacks.slice(0, 3).filter(() => wet).map(([x, z, w]) => ({ x, z, r: w + 16, y: 0, on: 'water' as const }))], more: (i) => { const e = r.fork(`more ${i}`), x = e.range(-230, 230), z = e.range(-230, 230); if (i % 2 && inland(x, z) < -4) s.stand('rock', someRock(s, 7)(e), x, wet ? -2.5 : bed(x, z) - 1, z, e.range(0, 6)); else filler(s, h, [someTree(s, 1.3), someHouse(s)])(i); } };
};

/** Floors above floors, each a garden or a quarter of a town, set off to one side so the lower ones see the sky. */
const stacked = (s: Site): Ground => {
  const { r, n, n2, pal } = s, floors = r.int(4, 7), rise = r.range(20, 29), spin = r.range(0.9, 2.2), start = r.range(0, 6.28), corners = r.pick([6, 8, 24, 5, 28]);
  const base = watered(s, (x, z) => 2.4 + s.rim(x, z) + s.inside(x, z) * 5 * (0.5 + n.fbm(x / 100, z / 100, 3)));
  const deck = Array.from({ length: floors }, (_, i) => { const a = start + i * spin, out = i ? r.range(34, 72) * (1 - i / (floors * 1.6)) : 0, w = 150 * (1 - 0.72 * (i / floors)) * r.range(0.88, 1.08); return { x: Math.cos(a) * out, z: Math.sin(a) * out, y: 12 + (i + 0.3) * rise, w, turn: r.range(0, 6.28), wave: r.range(0.02, 0.1), lobes: r.int(2, 5) }; });
  const edge = (d: (typeof deck)[number], a: number): number => { const seg = 6.2832 / corners, q = ((a - d.turn) % seg + seg) % seg - seg / 2; return ((d.w * Math.cos(seg / 2)) / Math.cos(q)) * (1 + d.wave * Math.sin(a * d.lobes)); }, isOn = (d: (typeof deck)[number], x: number, z: number, in_ = 0): boolean => dist2(x, z, d.x, d.z) < edge(d, Math.atan2(z - d.z, x - d.x)) - in_;
  // Standing on: the highest floor there. What stands lower is set with `on(i)`.
  const h: H = (x, z) => { for (let i = floors - 1; i >= 0; i--) if (isOn(deck[i], x, z)) return deck[i].y; return base(x, z); };
  s.land(base, s.paint()); const ground = s.paint(), taken = new Set<string>();
  deck.forEach((d, i) => {
    const m = Math.round(72 * Math.sqrt(s.kit.fine)), ring = Array.from({ length: m }, (_, k) => { const a = -(k / m) * 6.2832, w = edge(d, a); return [d.x + Math.cos(a) * w, d.z + Math.sin(a) * w] as const; }), green = i % 2 === 0 || r.chance(0.4), g = new Geo(r.fork(`deck ${i}`)), stone = blend(r.pick(pal.wall), pal.rock[0], 0.4), rings = Math.max(4, Math.round(d.w / (s.spacing * 2)));
    g.plate(ring, d.y - 3.4, d.y - 0.02, stone, stone); s.put(`floor ${i}`, 'wall', g);
    // the top, fine enough to hold paths, beds and paving
    const t = new Geo(r.fork(`top ${i}`)), sd = m, rows: number[] = []; for (let q = 0; q <= rings; q++) { rows.push(t.n); for (let k = 0; k <= sd; k++) { const a = -((k % sd) / sd) * 6.2832, w = (edge(d, a) + 0.4) * (q / rings), x = d.x + Math.cos(a) * w, z = d.z + Math.sin(a) * w, lane = Math.abs(((q / rings) * 4) % 1 - 0.5) < 0.09 || Math.abs(((a / 6.2832) * -corners) % 1) < 0.05 ? 1 : 0, bed = n2.at(x * 0.07, z * 0.07 + i * 9); t.v(x, d.y + 0.03 + (green && !lane && q < rings - 1 ? 0.5 * sat(bed * 2) : 0), z, q > rings - 2 ? stone : lane ? dim(stone, 0.9) : green ? ground(x, 30, z, 1) : dim(blend(stone, r.pick(pal.roof), sat(bed) * 0.5), 1.05), x, z); } }
    for (let q = 1; q <= rings; q++) for (let k = 0; k < sd; k++) { const a = rows[q - 1] + k, b = rows[q] + k; if (q === 1) t.tri(a, b, b + 1); else t.quad(a, b, b + 1, a + 1); } s.put(`floor top ${i}`, green ? 'cliff' : 'deck', t);
    const rail = new Geo(r.fork(`rail ${i}`)); rail.tube([...ring.map(([x, z]): P3 => [x, d.y + 1.1, z]), [ring[0][0], d.y + 1.1, ring[0][1]]], () => 0.16, 5, r.pick(pal.accent)); s.put('rail', 'metal', rail);
    const legs = new Geo(r.fork(`legs ${i}`)), c = r.int(6, 10); for (let k = 0; k < c; k++) { const a = (k / c) * 6.283 + 0.2, w = edge(d, a) * 0.86, x = d.x + Math.cos(a) * w, z = d.z + Math.sin(a) * w; let low = base(x, z); for (let q = 0; q < i; q++) if (isOn(deck[q], x, z)) low = deck[q].y; const H = d.y - 3.2 - low; legs.lathe(x, low, z, [[2.6, -1], [2.2, 0.5], [1.4, H * 0.12], [1.25, H * 0.82], [3.6, H]], 12, stone, { wobble: n2, amount: 0.05 }); } s.put('columns', 'deck', legs);
    if (i) { // stairs of bridges from the floor below
      const e = deck[i - 1]; for (let k = 0; k < 40; k++) { const a = r.range(0, 6.28), w = edge(d, a), x = d.x + Math.cos(a) * w, z = d.z + Math.sin(a) * w, L = rise * 2.4, u = x + Math.cos(a + 1.3) * L, v = z + Math.sin(a + 1.3) * L; if (!isOn(e, u, v, 4) || isOn(d, u, v)) continue; s.stand('ramp', bridge({ ...s.kit, r: r.fork(`ramp ${i}`) }, [u, e.y + 0.2, v], [x, d.y + 0.2, z], 4.5, () => 1e9, 0.02), 0, 0, 0); break; } }
    // houses, trees and towers in the open air of this floor
    const free = (x: number, z: number, w: number): boolean => { if (!isOn(d, x, z, w + 2)) return false; for (let q = i + 1; q < floors; q++) if (isOn(deck[q], x, z, -3)) return false; const key = `${i} ${Math.round(x / 9)} ${Math.round(z / 9)}`; if (taken.has(key)) return false; taken.add(key); return true; };
    const place = (w: number): readonly [number, number] | null => { for (let q = 0; q < 30; q++) { const a = r.range(0, 6.28), b = Math.sqrt(r.next()) * d.w, x = d.x + Math.cos(a) * b, z = d.z + Math.sin(a) * b; if (free(x, z, w)) return [x, z]; } return null; };
    for (let k = 0; k < (green ? 7 : 20); k++) { const p = place(6); if (!p) continue; const o = { ...s.kit, r: r.fork(`f ${i} ${k}`) }, b = o.r.chance(0.7) ? house(o, o.r.int(1, 3)) : o.r.chance(0.5) ? tower(o, r.range(9, 16), 6) : temple(o, 8, 3); s.stand('home', b, p[0], d.y, p[1], r.range(0, 6)); s.note(p[0], p[1], d.y + b.high); }
    const kinds = Array.from({ length: 3 }, (_, k) => tree({ ...s.kit, r: r.fork(`t ${i} ${k}`) }, s.pal.tree[k % s.pal.tree.length], 0.8)); s.scatter(`garden ${i}`, kinds, green ? 160 : 50, () => { const p = place(1.5); return p ? [p[0], d.y, p[1], r.range(0, 6), r.range(0.5, 1)] : null; }, { kind: 'tree', tint: 0.12 });
  });
  const last = deck[floors - 1], t = heroes(s, r, r.range(30, 48)); s.stand('landmark', t, last.x, last.y, last.z, r.range(0, 6)); s.note(last.x, last.z, last.y + t.high); village(s, base, deck[0].x > 0 ? -185 : 185, r.range(-120, 120), 45, 9); trees(s, (x, z) => (isOn(deck[0], x, z, -4) ? -1e9 : base(x, z)), 1100, { clump: -0.1 }); rocks(s, base, 120, 3.5);
  s.view = { from: [270, last.y + 95, 330], to: [0, last.y * 0.42, 0], degrees: 46 };
  return { height: base, lush: (x, z) => (isOn(deck[0], x, z) ? 0.3 : 0.9), rings: [{ x: 0, z: 0, r: 170, y: last.y * 0.7, on: 'air' }, { x: last.x, z: last.z, r: 85, y: last.y + 35, on: 'air' }], more: (i) => { const e = r.fork(`more ${i}`), d = deck[i % floors], a = e.range(0, 6.28), b = Math.sqrt(e.next()) * d.w * 0.9, x = d.x + Math.cos(a) * b, z = d.z + Math.sin(a) * b; if (i % 3 === 2) filler(s, (u, v) => (isOn(deck[0], u, v, -4) ? -1e9 : base(u, v)), [someRock(s, 7), someTree(s, 1.4)])(i); else if (isOn(d, x, z, 3) && !deck.slice((i % floors) + 1).some((q) => isOn(q, x, z, -3))) s.stand('garden tree', i % 3 ? someTree(s, 0.8)(e) : someRock(s, 2.6)(e), x, d.y, z, e.range(0, 6)); } };
};

export const LANDFORMS: Record<Land, (s: Site) => Ground> = { plain, dunes, canyon, mountains, forest, city, islands, seacaves, stacked };
export { balloon, boat, crystals, spot, slope };
