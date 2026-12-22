// One seed, one zone: the land, then what a plan adds to any land.
import { Color, Mesh } from 'three';
import { defineZone, type Motion, type ZoneDefinition } from '@engine2/sdk';
import { blend, carve, dim, Geo, Rng, sat, step, type P3, type RGB } from './core.ts';
import { LANDFORMS, balloon, boat, crystals, slope, type Ground } from './lands.ts';
import type { Mood } from './palette.ts';
import { planOf, type Plan } from './plan.ts';
import { AIM, Site } from './site.ts';
import { flock, lamp, temple, tower, type Thing } from './things.ts';

export interface Stats { plan: Plan; palette: string; mood: string; triangles: number; expectMB: number; copies: number; shaders: number; pictures: number; texels: number; lights: number; movers: number; spaces: number; aimMB: number; view: Site['view']; materials: Site['shaders']['materials']; moodRow: Mood }
const tone = (c: RGB): Color => new Color(c[0], c[1], c[2]);
export const slugOf = (seed: number): string => `gen-${String(seed).padStart(5, '0')}`;

export function generate(seed: number, force: Partial<Plan> = {}): { zone: ZoneDefinition; stats: () => Stats } {
  const plan = planOf(seed, force); let stats: Stats | undefined;
  const zone = defineZone({ slug: slugOf(seed), name: `Generated ${seed}`, seed, source: 'zonegen' }, (z) => {
    const r = new Rng(seed, 'zone'), s = new Site(z, plan, r), m = s.mood;
    z.sun({ azimuth: m.azimuth, elevation: m.elevation, colour: tone(m.sun), intensity: m.sunPower });
    z.ambient(tone(m.up), tone(m.down), 1); z.exposure(m.exposure); z.halo(tone(m.halo)); z.glow(m.glow);
    z.fog({ colour: tone(m.fog), density: m.fogDensity, start: 40, ...(m.low ? { low: { density: m.low, height: 14 } } : {}), most: 0.6 });
    z.sky({ zenith: tone(m.zenith), horizon: tone(m.horizon), ground: tone(m.below), shader: s.material('sky') });
    const g = LANDFORMS[plan.land](s); overhang(s, g); movers(s, g); const spaces = 1 + rooms(s, g); grass(s, g);
    // The rest of the budget goes into more things that stand nowhere else.
    for (let i = 0; i < 900 && s.weight < AIM[plan.tier] * 0.96e6; i++) g.more(i);
    let at: P3 = [0, 60, 0]; for (let i = 0; i < 200; i++) { const x = r.range(-90, 90), q = r.range(-90, 90), y = g.height(x, q); if (y > (s.level ?? -1e8) + 0.8 && slope(g.height, x, q) < 0.3) { at = [x, y + 0.2, q]; break; } } z.spawn(at, r.range(0, 6.28));
    if (s.view.to[1] === 0) s.view.to = s.aim().toArray() as unknown as P3;
    stats = { plan, palette: s.pal.name, mood: m.name, triangles: s.tris, expectMB: s.weight / 1e6, copies: s.copies, shaders: s.shaders.made.length, pictures: s.pictures, texels: s.texels, lights: s.lamps, movers: s.movers, spaces, aimMB: AIM[plan.tier], view: s.view, materials: s.shaders.materials, moodRow: m };
  });
  return { zone, stats: () => { if (!stats) throw new Error('the zone is not built yet'); return stats; } };
}

/** Solid things that stand past the zone's edge at 250 m, up to 280 m: over its own half of the road, which ends at 281.25 m. */
function overhang(s: Site, g: Ground): void {
  if (!s.plan.overhang) return; const r = s.r.fork('overhang'), sides = r.shuffle([0, 1, 2, 3]).slice(0, r.int(2, 3));
  for (const k of sides) {
    let along = r.range(-170, 170); for (let i = 0; i < 20 && g.height(...on(k, along, 236)) < -1e6; i++) along = r.range(-200, 200);
    const [ex, ez] = on(k, along, 238), floor = g.height(ex, ez), low = Number.isFinite(floor) ? floor : 20;
    if (s.plan.overhang === 1) { // a shelf of rock that leans out
      const top = Math.max(low, (s.level ?? 0) + 3) + r.range(5, 16), long = r.range(22, 28.5), wide = r.range(16, 30), n = s.n, sign = k % 2 ? -1 : 1, outs = [222 * sign, 281 * sign].sort((p, q) => p - q), reach = [along - wide - 9, along + wide + 9], [bx, bz] = k < 2 ? [outs, reach] : [reach, outs];
      const geo = carve(r.fork(`shelf ${k}`), (x, y, z) => { const out = (k < 2 ? x : z) * sign - 250, side = (k < 2 ? z : x) - along, q = sat((out + 26) / (long + 26)); return Math.min(top + 1.4 * n.at(x * 0.07, z * 0.07) - y, y - (top - 5 - (1 - q) * (top - low + 6)) + 2.5 * n.at3(x * 0.09, y * 0.12, z * 0.09), (wide * (1 - 0.45 * q) - Math.abs(side) + 4 * n.at(x * 0.05 + 9, z * 0.05)) * 0.8, long - out - 3 + 3 * n.at(side * 0.1, k)); }, [bx[0], low - 8, bz[0], bx[1], top + 4, bz[1]], Math.min(1.6, s.cell), (x, y, z, up) => (up > 0.7 ? s.pal.grass[0] : dim(blend(s.pal.rock[0], s.pal.rock[1] ?? s.pal.dirt, Math.sin(y * 0.8) * 0.5 + 0.5), 0.8 + 0.2 * up)));
      s.put('shelf', 'cliff', geo, { solid: 'stone' });
    } else { // a pier on legs, with something to look from at its end; higher than the land is deep, or the road's verge would climb to it
      const y = Math.max((s.level ?? 0) + 1.5, 5.5, Math.abs(low)) + r.range(1, 4), leg = Number.isFinite(floor) ? y - floor + 0.6 : 12.4, far = r.range(271, 277), geo = new Geo(r.fork(`pier ${k}`)), col = r.pick([s.pal.bark, s.pal.rock[0]]), w = r.range(4, 7), [hx, hz] = on(k, along, (228 + far) / 2), L = far - 228, turn = k < 2 ? Math.PI / 2 : 0;
      geo.box(hx, y - 0.7, hz, w, 0.7, L, col, turn); for (let q = 234; q < 268; q += 11) for (const d of [-1, 1]) { const [px, pz] = on(k, along + d * w * 0.38, q); geo.box(px, y - 0.6 - leg, pz, 0.8, leg, 0.8, dim(col, 0.8), 0); }
      s.put('pier', 'deck', geo, { solid: 'wood' }); const [tx, tz] = on(k, along, far - 4), kit = { ...s.kit, r: r.fork(`end ${k}`) }; s.stand('pier end', r.chance(0.5) ? tower(kit, r.range(9, 15), 4) : temple(kit, 3.6, 2), tx, y, tz, r.range(0, 6));
    }
  }
}
const on = (side: number, along: number, out: number): [number, number] => (side === 0 ? [out, along] : side === 1 ? [-out, along] : side === 2 ? [along, out] : [along, -out]);

/** Round and round, looking ahead, and a little up and down. */
const circle = (seconds: number, x: number, y: number, z: number, r: number, bob: number, back: boolean): Motion => ({ seconds, samples: 48, pose: (t, o) => { const d = back ? -1 : 1, a = t * 6.283185307 * d; o.position.set(x + Math.cos(a) * r, y + bob * Math.sin(a * 2), z - Math.sin(a) * r); o.rotation.set(0, a + (back ? Math.PI : 0), 0); } });
function movers(s: Site, g: Ground): void {
  if (!s.plan.movers) return; const r = s.r.fork('movers'), n = s.plan.movers === 1 ? r.int(2, 4) : r.int(9, 16), air = g.rings.filter((q) => q.on === 'air'), sea = g.rings.filter((q) => q.on === 'water');
  for (let i = 0; i < n; i++) {
    const kit = { ...s.kit, r: r.fork(`mover ${i}`) }, wet = sea.length > 0 && r.chance(0.5), ring = r.pick(wet ? sea : air), kind = wet ? 'boat' : r.pick(['ship', 'balloon', 'birds', 'crystal'] as const);
    const rad = Math.min(wet ? ring.r : ring.r * r.range(0.5, 1), 225 - Math.max(Math.abs(ring.x), Math.abs(ring.z))), back = r.chance(0.5), pace = kind === 'birds' ? r.range(9, 13) : kind === 'boat' ? r.range(3, 6) : r.range(4, 8);
    let t: Thing; if (kind === 'boat') t = boat(kit, r.range(7, 14)); else if (kind === 'birds') t = flock(kit); else if (kind === 'crystal') { const o = new Geo(kit.r); crystals(kit, o, r.range(5, 9), r.pick(s.pal.accent)); t = { parts: new Map([['crystal', o]]), high: 8, wide: 5, lamps: [] }; } else t = balloon(kit, r.range(9, 18));
    if (rad < 20) continue; const y = wet ? s.level! + 0.35 : ring.y + r.range(-12, 26);
    const m: Motion = kind === 'crystal' ? { seconds: r.range(9, 18), path: [0, 1, 2, 3, 4].map((q): P3 => [ring.x + rad * 0.6, y + 5 * Math.sin((q * Math.PI) / 2), ring.z]) } : circle(Math.max(12, (6.283 * rad) / pace), ring.x, y, ring.z, rad, wet ? 0 : r.range(1, 5), back);
    s.move(kind, t, m);
  }
}

/** Halls under mounds: a hump of rock with a mouth, and behind the mouth a room with its own light. */
function rooms(s: Site, g: Ground): number {
  const r = s.r.fork('rooms'), want = [0, r.int(1, 2), r.int(3, 8)][s.plan.spaces]; let made = 0;
  for (let i = 0; i < want * 14 && made < want; i++) {
    const x = r.range(-185, 185), z = r.range(-185, 185), R = r.range(11, 17), y0 = g.height(x, z); if (!Number.isFinite(y0) || y0 < (s.level ?? -1e8) + 1 || slope(g.height, x, z) > 0.45 || !s.claim(x, z, i < want * 9 ? R : 4, i < want * 9)) continue;
    const y = Math.min(...[g.height(x + 5, z), g.height(x - 5, z), g.height(x, z + 5), g.height(x, z - 5), y0].filter((q) => q > -1e6)) - 0.3, turn = r.range(0, 6.283), fx = Math.sin(turn), fz = Math.cos(turn), n = s.n2, k = r.fork(`room ${made}`), H = R * r.range(0.75, 1.05), hall = r.chance(0.4), name = `${hall ? 'hall' : 'cave'} ${made + 1}`, door = 2.3, mouth = R * 0.86;
    // In front of the mouth the hump is cut flat, so the doorway stands clear of the slope.
    const hump = carve(k.fork('hump'), (a, b, c) => { const u = a - x, w = c - z, out = u * fx + w * fz, side = u * fz - w * fx, q = Math.sqrt(u * u + w * w) / R, e = (1 - Math.sqrt(q * q + ((b - y) / H) ** 2)) * R * 0.75 + 2.4 * n.at3(a * 0.09, b * 0.09, c * 0.09), arch = Math.max(Math.abs(side) - door, b - y - 4.4); return Math.min(e, Math.max(mouth - out, arch - 1.6) , Math.max(arch, mouth - 1.4 - out)); }, [x - R - 4, y - 4, z - R - 4, x + R + 4, y + H + 4, z + R + 4], Math.min(1.2, s.cell), (_a, b, _c, up) => (up > 0.62 ? s.pal.grass[made % s.pal.grass.length] : dim(blend(s.pal.rock[0], s.pal.rock[1] ?? s.pal.dirt, Math.sin(b) * 0.5 + 0.5), 0.85)));
    s.put('mound', 'cliff', hump, { solid: 'stone' });
    // The room lies under the ground, out of sight of the land above it.
    const by = -70 - made * 45, L = r.range(24, 46), W = r.range(11, 19), T = r.range(9, 16), tint = r.pick([...s.pal.accent, ...s.pal.flower]);
    s.zone.space(name, { box: [x - W - 6, by - 6, z - L / 2 - 6, x + W + 6, by + T + 6, z + L / 2 + 6], exposure: 1.25, glow: 0.35, halo: tone(dim(tint, 0.2)) }, (sp) => {
      sp.ambient(tone(dim(blend(tint, [0.5, 0.6, 0.9], 0.6), 0.5)), tone([0.12, 0.1, 0.09]), 1); sp.fog({ colour: tone(dim(tint, 0.08)), density: 0.006, start: 4 });
      if (hall) {
        const wall = r.pick(s.pal.wall), w = new Geo(k.fork('shell')), f = new Geo(k.fork('floor')), a: P3[] = [[x - W, by, z + L / 2], [x + W, by, z + L / 2], [x + W, by, z - L / 2], [x - W, by, z - L / 2]], up = (p: P3): P3 => [p[0], by + T, p[2]];
        for (let q = 0; q < 4; q++) { const b = a[q], c = a[(q + 1) % 4]; w.face(c, b, up(b), up(c), wall, 0.9, 0, 0); } w.face(up(a[3]), up(a[2]), up(a[1]), up(a[0]), dim(wall, 0.7)); f.face(a[0], a[1], a[2], a[3], r.pick(s.pal.roof)); s.put(`${name} walls`, 'wall', w, { space: sp }); s.put(`${name} floor`, 'deck', f, { space: sp });
        const c = new Geo(k.fork('columns')); for (let q = -1; q <= 1; q++) for (const e of [-1, 1]) c.lathe(x + e * W * 0.62, by, z + (q * L) / 3.2, [[1.5, 0], [1.5, 0.5], [0.9, 1], [0.8, T - 1.6], [1.7, T]], 14, s.pal.rock[0]); s.put(`${name} columns`, 'deck', c, { space: sp });
      } else {
        const c = carve(k.fork('cave'), (a, b, d) => { const u = (a - x) / W, v = (d - z) / (L / 2), w = (b - by - T * 0.42) / (T * 0.6); return (Math.sqrt(u * u + v * v + w * w) - 0.86) * 9 + 4.5 * n.fbm3(a * 0.09, b * 0.11, d * 0.09, 2) + Math.max(0, by + 0.6 - b) * 6; }, [x - W - 5, by - 4, z - L / 2 - 5, x + W + 5, by + T + 5, z + L / 2 + 5], 1.1, (_a, b, _d, e) => dim(blend(s.pal.rock[0], tint, 0.25 * sat(e)), 0.8 + 0.2 * Math.sin(b)), 1.6, true);
        s.put(`${name} rock`, 'cliff', c, { space: sp }); const o = new Geo(k.fork('gems')); for (let q = 0; q < 5; q++) { const one = new Geo(k.fork(`gem ${q}`)); crystals({ ...s.kit, r: k.fork(`gem ${q}`) }, one, r.range(2, 5), blend(tint, [1, 1, 1], 0.2)); o.add(one, x + r.range(-0.55, 0.55) * W, by + 0.4, z + r.range(-0.3, 0.3) * L); } s.put(`${name} crystals`, 'crystal', o, { space: sp });
      }
      for (const q of [-1, 0, 1]) s.lamp([x + r.range(-2, 2), by + T * 0.55, z + (q * L) / 3.6], 1.6, sp); s.stand('post', lamp({ ...s.kit, r: k.fork('post') }), x + 2, by + 0.4, z, 0, { space: sp });
      s.zone.opening({ from: name, to: 'outside', at: [x, by + 2.4, z + L / 2 - 0.4], size: [4.6, 4.4], facing: Math.PI });
    });
    s.zone.opening({ from: 'outside', to: name, at: [x + fx * (mouth - 1.2), y + 2.2, z + fz * (mouth - 1.2)], size: [4.6, 4.4], facing: turn }); made++;
  }
  return made;
}

function grass(s: Site, g: Ground): void {
  if (!s.plan.grass) return; const r = s.r.fork('grass'), thick = s.plan.grass === 2, pal = s.pal, n = s.n, m = s.material('grass'), wet = (s.level ?? -1e8) + 1.4;
  const shapes = Array.from({ length: r.int(2, 4) }, (_, i) => {
    const q = new Geo(r.fork(`tuft ${i}`)), blades = r.int(3, thick ? 7 : 5), lean = r.range(0.15, 0.5), bloom = i === 1 && r.chance(0.7), c: P3 = blend(r.pick(pal.grass), [1, 1, 1], 0.05);
    for (let b = 0; b < blades; b++) { const a = r.range(0, 6.283), x = r.range(-0.14, 0.14), z = r.range(-0.14, 0.14), w = r.range(0.02, 0.05), h = r.range(0.7, 1), cx = Math.cos(a), sx = Math.sin(a), e = lean * r.range(0.4, 1); const p = (d: number, y: number, k: number): number => q.v(x + sx * e * y * y + cx * d, y * h, z - cx * e * y * y + sx * d, bloom && y > 0.9 ? r.pick(pal.flower) : c, d, y, k); const A = p(-w, 0, 0), B = p(w, 0, 0), C = p(w * 0.7, 0.55, 0.55), D = p(-w * 0.7, 0.55, 0.55), E = p(0, 1, 1); q.quad(A, B, C, D); q.tri(D, C, E); if (bloom && b < 2) { const F = p(-0.09, 0.98, 1), G = p(0.09, 0.98, 1), H = p(0, 1.15, 1); q.tri(F, G, H); } }
    s.tris += q.tris; const mesh = new Mesh(q.geometry(true), m); mesh.name = `tuft ${i}`; return mesh;
  });
  const h = (x: number, z: number): number => { const y = g.height(x, z); return Number.isFinite(y) ? y : -60; };
  s.zone.field('grass', shapes, { height: h, step: 3, area: { centre: [0, 0], size: [492, 492] }, perM2: thick ? r.range(3, 6) : r.range(0.7, 1.6), size: thick ? [0.35, r.range(0.8, 1.4)] : [0.25, 0.7], reach: thick ? 80 : 55, density: (x, z, y) => (y < wet || y < -50 ? 0 : g.lush(x, z) * sat(0.75 + 0.9 * n.at(x * 0.03, z * 0.03)) * step(0.6, 0.3, slope(g.height, x, z)) * (1 - s.onPath(x, z))), tint: (x, z) => { const k = 1 + 0.18 * n.at(x * 0.02 + 5, z * 0.02); return [k * 1.02, k, k * 0.95]; } });
}
