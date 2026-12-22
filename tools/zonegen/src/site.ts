// The building site: what every land uses to put things into a zone, and the count of what they cost.
import { Group, Mesh, Vector3 } from 'three';
import { far, kind, leaves, pixels, solid, type Leaving, type Motion, type Space, type SurfaceMaterial, type Zone } from '@engine2/sdk';
import { blend, dim, Noise, sat, step, terrain, type Geo, type GroundPaint, type P3, type RGB, type Rng } from './core.ts';
import { moodOf, paletteOf, type Mood, type Palette } from './palette.ts';
import { Painter, tints } from './pictures.ts';
import type { Plan, Tier } from './plan.ts';
import { Shaders, type Role } from './shaders.ts';
import type { Kit, Thing } from './things.ts';

/** Cooked size aimed at, in MB. Below, the bytes that a triangle takes once cooked, the first time and for each copy,
 * and a texel: fitted to seven cooked zones. Copies count because the cook works them into the zone's far shapes. */
export const AIM: Record<Tier, number> = { light: 8, middling: 26, heavy: 56 };
export const TRIANGLE = 37, COPIED = 4, TEXEL = 1.05;
const TEXELS: Record<Tier, readonly [number, number, number]> = { light: [0, 0.9e6, 2.2e6], middling: [0, 3e6, 8e6], heavy: [0, 6e6, 16e6] };
/** Most materials for a role, by how many pictures the zone has. */
const MATERIALS: Partial<Record<Role, readonly [number, number, number]>> = { wall: [6, 10, 34], roof: [4, 7, 18], deck: [4, 7, 20], rock: [3, 6, 14], leaf: [4, 6, 14], bark: [2, 3, 6], metal: [2, 4, 9], cloth: [3, 5, 14], crystal: [1, 2, 4], glow: [2, 3, 3] };

/** Roles whose shaders never read uv(). */
const FLAT: ReadonlySet<Role> = new Set<Role>(['ground', 'cliff', 'rock', 'leaf', 'crystal', 'water', 'grass']);

export interface PutOptions { solid?: string | false; kind?: 'tree' | 'plant' | 'rock'; space?: Space }
/** Trees whose lumps of leaves make a crown: far away the cook puts a plain shell in its place. */
const CROWNED = new Set(['conifer', 'cypress', 'palm', 'acacia', 'blossom', 'round', 'birch']);
/** Where a trunk leaves: under two pixels wide by then, below a crown that stays. */
const TRUNK: Leaving = { thin: 180, gone: 500 };

export class Site {
  readonly zone: Zone; readonly plan: Plan; readonly r: Rng; readonly n: Noise; readonly n2: Noise; readonly pal: Palette; readonly mood: Mood; readonly shaders: Shaders; readonly kit: Kit;
  /** Metres between points of the land, and of carved rock. */
  readonly spacing: number; readonly cell: number;
  tris = 0; /** Triangles with every copy counted. */ placed = 0; copies = 0; texels = 0; pictures = 0; lamps = 0; movers = 0;
  /** Where the water stands, or null. */
  level: number | null = null;
  view: { from: P3; to: P3; degrees: number } = { from: [285, 215, 330], to: [0, 0, 0], degrees: 46 };
  paths: { a: readonly [number, number]; b: readonly [number, number]; w: number }[] = [];
  readonly #taken = new Uint8Array(128 * 128); readonly #lists = new Map<Role, { list: SurfaceMaterial[]; turn: number }>(); readonly #high: { x: number; z: number; from: number; to: number; high: number }[] = []; #part = 0;
  #side: number; #gap: number; #rise: number;

  constructor(zone: Zone, plan: Plan, r: Rng) {
    this.zone = zone; this.plan = plan; this.r = r; this.n = new Noise(r.fork('land')); this.n2 = new Noise(r.fork('detail'));
    this.pal = paletteOf(plan.land, r.fork('palette')); this.mood = moodOf(plan.light, r.fork('mood'));
    const t = { light: 0, middling: 1, heavy: 2 }[plan.tier], texels = TEXELS[plan.tier][plan.pictures];
    this.spacing = [2.35, 1.45, 1.1][t] * r.range(0.95, 1.05); this.cell = [3, 2.1, 1.7][t] * r.range(0.95, 1.05);
    this.kit = { r: r.fork('things'), n: this.n2, pal: this.pal, fine: [0.8, 1.6, 2.4][t], lit: this.mood.lit };
    const painter = new Painter(r.fork('pictures')), made = new Map<string, ReturnType<typeof pixels>[]>(), wish = plan.pictures === 2 ? [40, 60, 90][t] : 9, side = Math.sqrt(texels / wish), base = side > 700 ? 1024 : side > 340 ? 512 : side > 170 ? 256 : 128;
    this.shaders = new Shaders(r.fork('shaders'), plan.shaders, this.pal, this.mood, { next: (role) => {
      const size = role === 'ground' ? Math.min(1024, base * 2) : base, key = role, old = made.get(key) ?? [];
      if ((this.texels + size * size > texels || this.pictures >= 126) && old.length) return old[(this.pictures + old.length) % old.length];
      const p = painter.paint(role, size, tints(role === 'ground' ? [...this.pal.grass, this.pal.dirt] : role === 'rock' || role === 'cliff' ? this.pal.rock : role === 'roof' ? this.pal.roof : role === 'wall' ? [...this.pal.wall, ...this.pal.accent] : role === 'leaf' ? this.pal.leaf : [...this.pal.accent, ...this.pal.wall, this.pal.bark]));
      this.texels += size * size; this.pictures++;
      const x = pixels(p.data, size, size, { name: `${role}_${p.kind}_${this.pictures}` }); made.set(key, [...old, x]); return x;
    } }, plan.pictures > 0);
    this.#side = r.int(0, 3); this.#gap = r.range(-120, 120); this.#rise = r.range(46, 88);
  }

  /** The cooked size to expect, in bytes. */
  get weight(): number { return this.tris * TRIANGLE + this.placed * COPIED + this.texels * TEXEL; }

  material(role: Role): SurfaceMaterial {
    let one = this.#lists.get(role); if (!one) this.#lists.set(role, (one = { list: [], turn: 0 }));
    const most = Math.max((MATERIALS[role] ?? [1, 1, 2])[this.plan.pictures], this.plan.shaders === 2 ? 8 : this.plan.shaders === 1 ? 3 : 1);
    if (one.list.length < most) one.list.push(this.shaders.material(role));
    return one.list[one.turn++ % one.list.length];
  }
  /** One shape as a piece of the zone. */
  put(name: string, role: Role, g: Geo, o: PutOptions & { material?: SurfaceMaterial } = {}): Mesh {
    const mesh = new Mesh(g.geometry(FLAT.has(role)), o.material ?? this.material(role)); mesh.name = name; this.tris += g.tris; this.placed += g.tris;
    if (o.solid !== false) solid(mesh, { surface: o.solid ?? 'stone' }); if (o.kind) kind(mesh, o.kind);
    (o.space ?? this.zone).add(mesh); return mesh;
  }
  /** `copies`: it will stand in many places, so a tree gets a crown. Crowns are models of their own, and a zone has room for few.
   *  `gone` is for small things: metres by which every copy has left. */
  group(t: Thing, o: { copies?: boolean; gone?: number } = {}): Group {
    const g = new Group(), { gone } = o, crown = o.copies === true && t.tree !== undefined && CROWNED.has(t.tree);
    for (const [role, geo] of t.parts) if (geo.k) {
      let shape = geo.geometry(FLAT.has(role)); if (crown && role === 'leaf') { shape.name = t.tree!; shape = leaves(shape, { islands: true }); }
      const m = new Mesh(shape, this.material(role)); m.name = role; g.add(m); this.tris += geo.tris;
      if (gone) far(m, 'none', { thin: gone * 0.35, gone }); else if (crown && role === 'bark') far(m, 'none', TRUNK);
    }
    return g;
  }
  /** A thing built once, standing at one place. */
  stand(name: string, t: Thing, x: number, y: number, z: number, yaw = 0, o: PutOptions & { scale?: number } = {}): Group {
    const g = this.group(t); g.position.set(x, y, z); g.rotation.y = yaw; if (o.scale) g.scale.setScalar(o.scale); g.name = `${name} ${this.#part++}`;
    if (o.solid !== false) solid(g, { surface: o.solid ?? 'stone' }); if (o.kind) kind(g, o.kind);
    for (const [a, b, c] of t.lamps) { const C = Math.cos(yaw), S = Math.sin(yaw), k = o.scale ?? 1; this.lamp([x + (a * C + c * S) * k, y + b * k, z + (c * C - a * S) * k], 1, o.space); }
    (o.space ?? this.zone).add(g); return g;
  }
  /** Copies of a few things. `place` gives x, y, z, yaw, scale, or null to skip one. */
  scatter(name: string, things: readonly Thing[], count: number, place: (i: number) => readonly [number, number, number, number, number] | null, o: { kind?: 'tree' | 'plant' | 'rock'; solid?: boolean; tint?: number; gone?: number } = {}): number {
    const r = this.r.fork(name); let made = 0;
    const spots = Array.from({ length: count }, (_, i) => place(i)).filter((s) => s !== null), by: (typeof spots)[] = things.map(() => []);
    for (const s of spots) by[r.int(0, things.length - 1)].push(s);
    things.forEach((t, k) => {
      if (!by[k].length) return; const g = this.group(t, { copies: true, gone: o.gone }), c = o.tint ?? 0; made += by[k].length;
      this.placed += [...t.parts.values()].reduce((n, q) => n + q.tris, 0) * by[k].length;
      this.zone.scatter(`${name} ${k}`, g, by[k].length, (at, i) => { const [x, y, z, yaw, scale] = by[k][i]; at.position.set(x, y, z); at.rotation.y = yaw; at.scale.set(scale * r.range(0.92, 1.08), scale * r.range(0.9, 1.12), scale * r.range(0.92, 1.08)); if (c) at.tint.setRGB(1 + r.range(-c, c), 1 + r.range(-c, c), 1 + r.range(-c, c)); }, { ...(o.kind ? { kind: o.kind } : {}), ...(o.solid ? { solid: { shape: 'mesh' as const, surface: 'stone' } } : {}) });
    });
    this.copies += made; return made;
  }
  move(name: string, t: Thing, motion: Motion): Group { const g = this.group(t); this.movers++; return this.zone.mover(`${name} ${this.movers}`, g, motion); }
  lamp(at: P3, power = 1, space?: Space): void {
    if (!space && (this.mood.lit < 0.2 || this.lamps >= 56)) return; this.lamps++;
    (space ?? this.zone).light({ at, colour: space ? '#ffc890' : this.r.pick(['#ffb060', '#ffc888', '#ffa050']), intensity: 110 * power * (space ? 1.4 : this.mood.lit), range: 20 * Math.sqrt(power) });
  }

  // ---- places ----
  /** Marks a round place as used; says false if some of it was. */
  claim(x: number, z: number, wide: number, look = true): boolean {
    const c = (v: number): number => Math.floor((v + 256) / 4), a = c(x - wide), b = c(x + wide), d = c(z - wide), e = c(z + wide);
    if (look) for (let j = d; j <= e; j++) for (let i = a; i <= b; i++) if (i < 0 || j < 0 || i > 127 || j > 127 || this.#taken[j * 128 + i]) return false;
    for (let j = Math.max(0, d); j <= Math.min(127, e); j++) for (let i = Math.max(0, a); i <= Math.min(127, b); i++) this.#taken[j * 128 + i] = 1;
    return true;
  }
  isFree(x: number, z: number): boolean { return !this.#taken[Math.floor((z + 256) / 4) * 128 + Math.floor((x + 256) / 4)]; }
  onPath(x: number, z: number): number {
    let best = 0;
    for (const { a, b, w } of this.paths) { const dx = b[0] - a[0], dz = b[1] - a[1], t = sat(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)), ex = x - a[0] - dx * t, ez = z - a[1] - dz * t, d = ex * ex + ez * ez; if (d < (w + 2) * (w + 2)) best = Math.max(best, sat((w + 1.2 - Math.sqrt(d)) / 1.6)); }
    return best;
  }
  /** 0 at the border to 1 well inside. */
  inside(x: number, z: number, over = 75): number { return step(2, over, 250 - Math.max(Math.abs(x), Math.abs(z))); }
  /** Cliffs along the border, where the plan asks for high edges. */
  rim(x: number, z: number): number {
    if (!this.plan.edges) return 0;
    const dist = [250 - x, 250 + x, 250 - z, 250 + z]; let h = 0;
    for (let s = 0; s < 4; s++) {
      if (this.plan.edges === 1 && s !== this.#side) continue; const along = s < 2 ? z : x, m = dist[s] + 16 * this.n.at(along * 0.017 + s * 5, 7.7) + 7 * this.n2.at(x * 0.05 + s * 9, z * 0.05);
      if (m > 72) continue; const gate = s === (this.#side + 2) % 4 ? step(16, 44, Math.abs(along - this.#gap)) : 1, top = this.#rise * (0.72 + 0.34 * this.n.at(along * 0.013 + s * 31, 4.2) + 0.12 * this.n2.at(along * 0.06, s * 7)) * gate;
      const t = step(70, 22, m), shelf = t + 0.05 * Math.sin(t * 19 + 3 * this.n.at(along * 0.02, s)); h = Math.max(h, top * shelf);
    }
    return h;
  }
  sides(): number[] { return this.plan.edges === 0 ? [] : this.plan.edges === 1 ? [this.#side] : [0, 1, 2, 3]; }

  // ---- colour of the land ----
  paint(o: { snow?: number; bare?: number; extra?: (x: number, z: number, y: number, c: RGB) => RGB } = {}): GroundPaint {
    const { pal, n, n2 } = this, low = this.level, [a, b, c] = pal.grass, rockAt = 0.74 + (o.bare ?? 0) * 0.1, cold = pal.name === 'arctic' ? 14 : o.snow ?? 1e9;
    return (x, y, z, up) => {
      const wide = n.at(x * 0.011 + 5, z * 0.011) * 0.6 + n2.at(x * 0.045, z * 0.045) * 0.4, fine = n2.at(x * 0.21, z * 0.21);
      let q = blend(blend(a, b, sat(wide * 1.1 + 0.5)), c, sat(-wide * 1.5 - 0.1)); q = blend(q, pal.dry, sat((n.at(x * 0.017 - 9, z * 0.017 + 3) - 0.18) * 2.2 + (o.bare ?? 0)));
      if (o.extra) q = o.extra(x, z, y, q);
      q = blend(q, pal.dirt, this.onPath(x, z) * 0.85);
      if (low !== null) q = blend(q, pal.sand, step(low + 2.6 + fine, low + 0.9, y));
      const rock = step(rockAt + 0.06, rockAt - 0.1, up + fine * 0.05); if (rock > 0) { const s = Math.sin(y * 0.42 + n.at(x * 0.02, z * 0.02) * 4) * 0.5 + 0.5; q = blend(q, blend(pal.rock[0], pal.rock[1] ?? pal.rock[0], s), rock); }
      if (y > cold) q = blend(q, pal.snow, step(cold, cold + 16, y + fine * 9 + wide * 14) * step(0.5, 0.72, up));
      return dim(q, 1 + fine * 0.1 + (low !== null && y < low ? Math.max(-0.45, (y - low) * 0.05) : 0));
    };
  }
  land(height: (x: number, z: number) => number, paint: GroundPaint, bottom = -22): void {
    this.put('ground', 'ground', terrain(this.r.fork('ground'), height, paint, { spacing: this.spacing, skirt: bottom }), { solid: 'ground' });
    if (this.level !== null) this.flood(height, this.level);
  }
  /** Water wherever the land lies under `level`. Its colour and how clear it is follow the depth. */
  flood(height: (x: number, z: number) => number, level: number, half = 250): void {
    const { shallow, deep } = this.pal, n = this.n2;
    const depth = (x: number, z: number): number => level - height(x, z), g = terrain(this.r.fork('water'), () => level, (x, _y, z) => { const d = sat(depth(x, z) / 11 + n.at(x * 0.02, z * 0.02) * 0.12); return blend(shallow, deep, d ** 0.7); }, { spacing: this.spacing * 1.9, half, keep: (x, z) => depth(x, z) > -0.7, alpha: (x, z) => sat(depth(x, z) / 2.6) });
    if (g.k) this.put('water', 'water', g, { solid: false });
  }

  /** The highest thing the preview has to look over. */
  note(x: number, z: number, high: number): void { this.#high.push({ x, z, from: 0, to: 0, high }); }
  aim(): Vector3 { const top = this.#high.reduce((a, b) => (b.high > a ? b.high : a), 0); return new Vector3(0, top * 0.22, 0); }
}
