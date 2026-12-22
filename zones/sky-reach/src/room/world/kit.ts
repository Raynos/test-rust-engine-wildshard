/**
 * The building kit: everything people have made in the Reach, drawn from
 * coloured primitives. Each piece is placed at (x, y, z) facing `yaw`
 * (its front looks along +Z at yaw 0) and records the boxes you bump into.
 */
import { Vector3 } from 'three';
import { KIND, MeshBuilder } from '../util/meshBuilder.ts';
import type { Paint } from '../util/meshBuilder.ts';
import { buildCottage } from './kitewick/cottage.ts';
import type { CottageOptions, WindowStyle } from './kitewick/cottage.ts';
import { pavilion } from './kitewick/camp.ts';
import type { Tent } from './kitewick/camp.ts';
import { contracts } from './kitewick/contracts.ts';
import { cookFire } from './kitewick/kitchen.ts';
import { cargoCase, cask, hayCart, lampPost, lantern, sack } from './kitewick/fittings.ts';
import { windShrine } from './kitewick/shrine.ts';
import { waymarks } from './kitewick/waymarks.ts';
import type { Waymark } from './kitewick/waymarks.ts';
import { archway, oldColumn } from './rootvault/stonework.ts';
import { prayerLine, pennant } from './heights/flags.ts';
import { pier } from './windfall/pier.ts';
import { lookout } from './windfall/lookout.ts';
import type { Lookout } from './windfall/lookout.ts';
import { gatehouse } from './kitewick/gatehouse.ts';
import type { Rng } from '../util/rng.ts';

export interface Solid {
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  yaw: number;
  /** Local rotations for moving ramps and pitched landings, in YXZ order. */
  pitch?: number;
  roll?: number;
  surface: string;
}

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

// ── palette: warm storybook, nothing black, nothing grey ──
export const C = {
  plaster: [0xe9cfa6, 0xfff0d0] as [number, number],
  plasterRose: [0xe8b79c, 0xffe0c8] as [number, number],
  stone: [0xb98f80, 0xe6c4a8] as [number, number],
  stoneCool: [0xa48a94, 0xdcc4c0] as [number, number],
  stoneDark: [0x8a6670, 0xc09a94] as [number, number],
  timber: 0x7a4e38,
  timberDark: 0x5e3a30,
  wood: [0x9a6a48, 0xc89a68] as [number, number],
  woodPale: [0xc09a70, 0xe8cc9a] as [number, number],
  plank: [0xa87a52, 0xd4a878] as [number, number],
  rope: 0xd8b888,
  thatch: [0xc89a4a, 0xf0cc70] as [number, number],
  brass: 0xf0b84a,
  iron: 0x7a6474,
  glowWarm: 0xffd890,
  glowCyan: 0x8af4ff,
  canvas: [0xe8d8b8, 0xfff4dc] as [number, number],
  red: 0xd9553f,
  teal: 0x3f9aa0,
  plum: 0x94608e,
  mustard: 0xe6ae3c,
  rose: 0xe88a8a,
  sky: 0x6fb6d8,
  leaf: [0x5e9a3c, 0xb8d658] as [number, number],
};

export const ROOFS: [number, number][] = [
  [0x2f7f8a, 0x57b4b0], // teal
  [0xc25a3c, 0xee9460], // terracotta
  [0x7c4e7c, 0xb880a8], // plum
  [0xcf9432, 0xf2c860], // mustard
  [0xb8505a, 0xe88a84], // rose
];
const DOORS = [0x3f9aa0, 0xd9553f, 0xe6ae3c, 0x6a8f4a, 0x94608e];

export class Kit {
  /** Opaque props. */
  readonly b = new MeshBuilder();
  constructor(b = new MeshBuilder()) { this.b = b;}
  /** Thin two-sided things: cloth, sails, flags, kites. */
  readonly cloth = new MeshBuilder();
  /** Walkable extras that need exact shapes (stairs, ramps, decks). */
  readonly walk = new MeshBuilder();
  /** Footfalls on the shared stair and floor mesh of a static kit. */
  walkSurface = 'wood';
  readonly solids: Solid[] = [];
  /** Warm light points for the glow pass (lanterns, windows): x,y,z,size. */
  readonly lights: { pos: Vector3; size: number; color: number }[] = [];

  private yaw = 0;
  private ox = 0;
  private oy = 0;
  private oz = 0;

  /** Start a piece at a spot. */
  at(x: number, y: number, z: number, yaw = 0): this {
    this.ox = x;
    this.oy = y;
    this.oz = z;
    this.yaw = yaw;
    for (const b of [this.b, this.cloth, this.walk]) b.reset().translate(x, y, z).rotateY(yaw);
    return this;
  }

  /** Local point → world. */
  world(lx: number, ly: number, lz: number, out = new Vector3()): Vector3 {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    return out.set(this.ox + lx * c + lz * s, this.oy + ly, this.oz - lx * s + lz * c);
  }

  /** A collision box in the piece's local space (centre + half extents). */
  solid(lx: number, ly: number, lz: number, hx: number, hy: number, hz: number, surface = 'wood', yaw = 0): void {
    const p = this.world(lx, ly, lz);
    this.solids.push({ x: p.x, y: p.y, z: p.z, hx, hy, hz, yaw: this.yaw + yaw, surface });
  }

  light(lx: number, ly: number, lz: number, size = 1, color = C.glowWarm): void {
    this.lights.push({ pos: this.world(lx, ly, lz), size, color });
  }

  // ───────────────────────── small things ─────────────────────────

  /** Hanging lantern body at a local point. */
  lantern(lx: number, ly: number, lz: number, s = 1, color = C.glowWarm): void {
    lantern(this.b, lx, ly, lz, s, color);
    this.light(lx, ly, lz, 0.9 * s, color);
  }

  lampPost(h = 3.2): this {
    lampPost(this, h);
    this.solid(0, h / 2, 0, 0.12, h / 2, 0.12);
    return this;
  }

  crate(s = 0.8, lx = 0, ly = 0, lz = 0, rot = 0): this {
    this.b.push().translate(lx, ly, lz).rotateY(rot).scale(s);
    cargoCase(this.b);
    this.b.pop();
    this.solid(lx, ly + s / 2, lz, s / 2, s / 2, s / 2, 'wood', rot);
    return this;
  }

  barrel(lx = 0, ly = 0, lz = 0, s = 1): this {
    this.b.push().translate(lx, ly, lz).scale(s);
    cask(this.b);
    this.b.pop();
    this.solid(lx, ly + 0.42 * s, lz, 0.3 * s, 0.42 * s, 0.3 * s);
    return this;
  }

  sack(lx: number, ly: number, lz: number, s = 1, color = 0xd8b884): this {
    this.b.push().translate(lx, ly, lz);
    sack(this.b, s, color);
    this.b.pop();
    return this;
  }

  /** Fence from local a to local b (posts + two rails); blocks walking. */
  fence(ax: number, az: number, bx: number, bz: number, h = 0.95, solid = true): this {
    const b = this.b;
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 1.7));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      b.boxOn(0.13, h + 0.12, 0.13, { color: [C.timberDark, C.timber], ao: [0.7, 1] }, ax + (bx - ax) * t, -0.1, az + (bz - az) * t);
    }
    for (const yy of [h * 0.45, h * 0.86]) b.beam(V(ax, yy, az), V(bx, yy, bz), 0.07, { color: C.wood }, 0.1);
    if (solid) this.solid((ax + bx) / 2, h / 2, (az + bz) / 2, 0.1, h / 2, len / 2, 'wood', Math.atan2(bx - ax, bz - az));
    return this;
  }

  /** A pennant string between two local points. */
  bunting(a: Vector3, bb: Vector3, n = 7, sag = 0.5, colors = [C.red, C.mustard, C.teal, C.rose, C.plum]): this {
    prayerLine(this, a, bb, n, sag, colors);
    return this;
  }

  /** A cloth banner hanging from a local point. */
  banner(lx: number, ly: number, lz: number, w: number, h: number, color: number, trim = C.mustard, rot = 0): this {
    pennant(this, lx, ly, lz, w, h, color, trim, rot);
    return this;
  }

  signpost(signs: readonly Waymark[]): this {
    waymarks(this, signs);
    return this;
  }

  /** A kite aloft on a long string from a local anchor. */
  kite(ax: number, ay: number, az: number, kx: number, ky: number, kz: number, color: number, color2: number, s = 1): this {
    const a = V(ax, ay, az);
    const k = V(kx, ky, kz);
    // the string sags
    let prev = a;
    for (let i = 1; i <= 6; i++) {
      const t = i / 6;
      const p = a.clone().lerp(k, t);
      p.y -= Math.sin(t * Math.PI) * 1.4 * (1 - t * 0.5);
      this.b.beam(prev, p, 0.02, { color: 0xfff0d8, sway: 0.1 * t, kind: KIND.foliage });
      prev = p;
    }
    const c = this.cloth;
    c.push().translate(kx, ky, kz).rotateY(Math.atan2(kx - ax, kz - az)).rotateX(-0.6);
    const p = (col: number): Paint => ({ color: col, kind: KIND.foliage, sway: 0.5, sss: 0.9, ao: 1 });
    c.tri(V(0, 0.9 * s, 0), V(-0.6 * s, 0.2 * s, 0), V(0, 0.2 * s, 0), p(color), true);
    c.tri(V(0, 0.9 * s, 0), V(0, 0.2 * s, 0), V(0.6 * s, 0.2 * s, 0), p(color2), true);
    c.tri(V(-0.6 * s, 0.2 * s, 0), V(0, -0.9 * s, 0), V(0, 0.2 * s, 0), p(color2), true);
    c.tri(V(0, 0.2 * s, 0), V(0, -0.9 * s, 0), V(0.6 * s, 0.2 * s, 0), p(color), true);
    for (let i = 0; i < 4; i++) c.tri(V(-0.1 * s, (-1.1 - i * 0.42) * s, 0), V(0.1 * s, (-1.1 - i * 0.42) * s, 0), V(0, (-1.36 - i * 0.42) * s, 0), { ...p(i % 2 ? color : color2), sway: 0.9 }, true);
    c.pop();
    return this;
  }

  // ───────────────────────── buildings ─────────────────────────

  /**
   * A timber-framed cottage. w along local x, d along local z, door on +z.
   * Returns the roof ridge height.
   */
  cottage(rng: Rng, o: CottageOptions = {}): number {
    // Consume the layout stream in the original order. Shingle wear, flowers
    // and every other variable detail live on the house's own seed.
    const w = o.w ?? rng.range(5, 6.6);
    const d = o.d ?? rng.range(4.4, 5.6);
    const floors = o.floors ?? (rng.chance(0.4) ? 2 : 1);
    const roof = o.thatch ? C.thatch : (o.roof ?? rng.pick(ROOFS));
    const plaster = o.plaster ?? (rng.chance(0.3) ? C.plasterRose : C.plaster);
    const door = rng.pick(DOORS);
    const chimney = (o.chimney ?? true) ? (rng.chance(0.5) ? -1 : 1) : 0;
    const dx = floors > 1 ? -w * 0.18 : rng.range(-0.2, 0.2) * w;
    const window = (at: number): WindowStyle => ({
      at, shutters: rng.pick(DOORS),
      flowers: rng.chance(0.7) ? rng.pick([0xff8a9a, 0xffd25a, 0xff7a5a, 0xf8f0ff]) : 0,
    });
    const front = window((dx > 0 ? -1 : 1) * w * 0.26);
    const sides = [window(rng.range(-0.2, 0.2) * d), window(rng.range(-0.2, 0.2) * d)];
    const upper = floors > 1 ? [window(-0.22), window(0.22), window(0)] : [];
    const back = floors > 1 ? undefined : window(rng.range(-0.2, 0.2) * w);
    const canopy = o.porch ? rng.pick([C.red, C.teal, C.mustard]) : undefined;
    return buildCottage(this, { w, d, floors, door, dx, front, sides, upper, back, canopy,
      chimney, plaster, roof, sign: o.sign, thatch: o.thatch, office: o.office });
  }

  /** Market stall with a striped awning; counter faces +z. */
  stall(color: number, goods: 'tonics' | 'fruit' | 'cloth' | 'none' = 'fruit'): this {
    const b = this.b;
    const w = 3.2;
    const d = 1.8;
    b.boxOn(w, 0.95, 0.8, { color: C.wood, ao: [0.7, 1] }, 0, 0, 0.3);
    b.boxOn(w + 0.2, 0.08, 1.0, { color: C.woodPale }, 0, 0.95, 0.3);
    for (const sx of [-1, 1]) {
      b.boxOn(0.1, 2.5, 0.1, { color: C.timber }, (sx * w) / 2, 0, d / 2 - 0.1);
      b.boxOn(0.1, 2.9, 0.1, { color: C.timber }, (sx * w) / 2, 0, -d / 2);
    }
    const n = 6;
    for (let i = 0; i < n; i++) {
      const x0 = -w / 2 - 0.15 + (i * (w + 0.3)) / n;
      const x1 = x0 + (w + 0.3) / n;
      const p: Paint = { color: i % 2 ? color : 0xfff2dc, kind: KIND.foliage, sway: 0.04, sss: 0.6, ao: 1 };
      this.cloth.quad(V(x0, 2.95, -d / 2 - 0.2), V(x0, 2.4, d / 2 + 0.5), V(x1, 2.4, d / 2 + 0.5), V(x1, 2.95, -d / 2 - 0.2), p, true);
      this.cloth.tri(V(x0, 2.4, d / 2 + 0.5), V((x0 + x1) / 2, 2.12, d / 2 + 0.52), V(x1, 2.4, d / 2 + 0.5), p, true);
    }
    if (goods === 'fruit') {
      for (let i = 0; i < 9; i++) b.sphere(0.11, 6, 5, { color: [0xff7a5a, 0xffc24a, 0x9ad65a, 0xc86ae0][i % 4] }, -1.2 + (i % 5) * 0.55 + (i > 4 ? 0.27 : 0), 1.1 + (i > 4 ? 0.02 : 0), 0.2 + (i > 4 ? 0.3 : 0));
      b.boxOn(0.9, 0.3, 0.6, { color: C.woodPale }, 0.9, 1.0, 0.25);
    } else if (goods === 'tonics') {
      for (let i = 0; i < 7; i++) {
        const x = -1.25 + i * 0.42;
        const c = [0xff6a6a, 0x6ae0ff, 0xffd25a, 0x9aee7a][i % 4];
        b.cyl(0.07, 0.11, 0.22, 6, { color: c, kind: KIND.glow, emissive: 0.9 }, x, 1.03, 0.3 + (i % 2) * 0.2);
        b.cyl(0.035, 0.035, 0.1, 5, { color: C.woodPale }, x, 1.25, 0.3 + (i % 2) * 0.2);
      }
    } else if (goods === 'cloth') {
      for (let i = 0; i < 4; i++) b.cyl(0.14, 0.14, 0.9, 7, { color: [C.red, C.teal, C.mustard, C.plum][i] }, -1.1 + i * 0.7, 1.05, 0.3);
    }
    this.lantern(-w / 2 + 0.3, 2.25, d / 2 + 0.3, 0.8);
    this.solid(0, 0.5, 0.3, w / 2, 0.5, 0.45);
    return this;
  }

  /** A wind shrine: ring of stones, a floating crystal that glows cyan. Fast-travel and respawn point. */
  windShrine(): this {
    windShrine(this);
    return this;
  }

  /** The great arch of an edge gate; the road passes through along local z. */
  gateArch(color: number): this {
    gatehouse(this, color, color === C.red || color === C.sky);
    return this;
  }

  /**
   * A timber pier running out along local +z from the origin: `len` metres
   * long, `w` wide; deck top at local y = 0.
   */
  pier(len: number, w = 4, rails = true): this {
    pier(this, len, w, rails);
    return this;
  }

  /** Stone well / fountain basin with a glowing bowl. */
  fountain(): this {
    const b = this.b;
    b.cyl(2.2, 2.4, 0.7, 14, { color: C.stone, kind: KIND.rock, ao: [0.6, 1], jitter: 0.05 });
    b.cyl(1.9, 1.9, 0.1, 14, { color: [0x6fd6e0, 0xbaf6ff], kind: KIND.water }, 0, 0.56, 0);
    b.cyl(0.35, 0.5, 1.9, 8, { color: C.stoneCool, kind: KIND.rock, ao: [0.6, 1] }, 0, 0.3, 0);
    b.lathe([[0.01, 0], [0.5, 0.05], [1.0, 0.4], [0.92, 0.46], [0.01, 0.2]], 12, { color: C.stone, kind: KIND.rock }, 0, 2.1, 0);
    b.blob(0.3, 0.42, 0.3, 1, { color: [0x9af0ff, 0xffffff], kind: KIND.glow, emissive: 2.6 }, 0, 2.75, 0);
    this.light(0, 2.8, 0, 2.4, C.glowCyan);
    this.solid(0, 0.4, 0, 1.6, 0.5, 1.6, 'stone');
    return this;
  }

  /** A notice board; the face looks along +z. */
  noticeBoard(): this {
    contracts(this);
    return this;
  }

  /** Open-fronted workshop (the board-wright's): roof on posts, bench, boards on a rack. */
  workshop(roof: [number, number]): this {
    const b = this.b;
    const w = 7;
    const d = 5;
    b.boxOn(w + 0.4, 0.5, d + 0.4, { color: C.stone, kind: KIND.rock, ao: [0.6, 0.9] }, 0, -0.3, 0);
    b.boxOn(w, 0.1, d, { color: C.plank, jitter: 0.06 }, 0, 0.2, 0);
    // back and side walls
    b.boxOn(w, 2.8, 0.25, { color: C.plaster, ao: [0.7, 1] }, 0, 0.3, -d / 2 + 0.12);
    b.boxOn(0.25, 2.8, d * 0.55, { color: C.plaster, ao: [0.7, 1] }, -w / 2 + 0.12, 0.3, -d * 0.22);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.boxOn(0.26, 3.0, 0.26, { color: [C.timberDark, C.timber] }, (sx * w) / 2, 0.2, (sz * d) / 2);
    b.boxOn(w + 0.3, 0.22, d + 0.3, { color: C.timber }, 0, 3.05, 0);
    const rh = 2.4;
    const half = d / 2 + 0.7;
    const ang = Math.atan2(rh * (half / (d / 2)), half);
    const slope = Math.hypot(half, rh * (half / (d / 2)));
    for (const s of [-1, 1]) {
      b.push().translate(0, 3.2 + rh, 0).rotateX(s * ang);
      b.box(w + 1.4, 0.2, slope, { color: roof, ao: [0.75, 1], jitter: 0.04 }, 0, 0, (s * slope) / 2);
      for (let i = 1; i < 4; i++) b.box(w + 1.46, 0.07, 0.12, { color: roof[0] }, 0, 0.12, (s * slope * i) / 4);
      b.pop();
    }
    for (const s of [-1, 1]) {
      const x = (s * w) / 2;
      const a = V(x, 3.2, -d / 2);
      const c = V(x, 3.2, d / 2);
      const p = V(x, 3.2 + rh, 0);
      if (s > 0) b.tri(a, p, c, { color: C.woodPale });
      else b.tri(c, p, a, { color: C.woodPale });
    }
    // workbench with a half-made board
    b.boxOn(2.6, 0.12, 0.9, { color: C.woodPale }, 1.4, 1.0, -1.2);
    for (const sx of [-1, 1]) b.boxOn(0.12, 0.8, 0.8, { color: C.timber }, 1.4 + sx * 1.1, 0.25, -1.2);
    b.push().translate(1.4, 1.2, -1.2).rotateY(0.2);
    b.blob(1.0, 0.06, 0.3, 1, { color: [0xd8a868, 0xf4d498] });
    b.pop();
    // boards on the back wall
    const cols = [C.teal, C.red, C.mustard, C.plum, C.sky];
    for (let i = 0; i < 5; i++) {
      b.push().translate(-2.6 + i * 0.95, 1.75, -d / 2 + 0.34).rotateZ(0.06 * (i - 2)).rotateX(-0.08);
      b.blob(0.3, 1.05, 0.05, 1, { color: [cols[i], 0xfff0d0], ao: 0.95 });
      b.box(0.5, 0.06, 0.06, { color: C.glowCyan, kind: KIND.glow, emissive: 1.6 }, 0, -0.5, 0.05);
      b.pop();
    }
    this.barrel(-2.8, 0.3, 1.6);
    this.crate(0.8, -1.9, 0.3, 1.8, 0.3);
    this.lantern(0, 2.75, d / 2 - 0.2, 1.2);
    this.lantern(2.6, 2.75, -1.0, 1.0);
    this.solid(0, 1.6, -d / 2 + 0.12, w / 2, 1.5, 0.15);
    this.solid(-w / 2 + 0.12, 1.6, -d * 0.22, 0.15, 1.5, d * 0.28);
    this.solid(1.4, 0.7, -1.2, 1.3, 0.5, 0.45);
    for (const sx of [-1, 1]) this.solid((sx * w) / 2, 1.6, d / 2, 0.14, 1.5, 0.14);
    return this;
  }

  /** A continuous boardwalk leads to the raised lookout. */
  lookoutTower(h = 9, r = 2.6, kind: Lookout = 'coast'): this {
    lookout(this,h,r,kind);
    return this;
  }

  /** A pirate / traveller tent. */
  tent(style: Tent, s = 1): this {
    const color = { keeper: C.rose, porter: C.mustard, smuggler: C.plum, trader: C.teal, lookout: C.red };
    pavilion(this, style, color[style], s);
    return this;
  }

  /** A campfire with a cookpot glow. */
  campfire(): this {
    cookFire(this);
    return this;
  }

  /** A broken stone arch of the old Reach-builders. */
  ruinArch(rng: Rng, h = 5, w = 3.4, whole = true): this {
    archway(this, rng, h, w, whole);
    return this;
  }

  /** A fallen or standing ruin pillar. */
  pillar(rng: Rng, h = 4, fallen = false): this {
    oldColumn(this, rng, h, fallen);
    return this;
  }

  /** A hay cart. */
  cart(): this {
    hayCart(this);
    return this;
  }

  /** A small bell on a frame (belfry, alarm bell). `s` scales it up. */
  bell(s = 1, glow = false): this {
    const b = this.b;
    for (const sx of [-1, 1]) b.boxOn(0.22 * s, 3.4 * s, 0.22 * s, { color: [C.timberDark, C.timber] }, sx * 1.1 * s, -0.2, 0);
    b.box(2.7 * s, 0.24 * s, 0.3 * s, { color: C.timber }, 0, 3.2 * s, 0);
    b.lathe([[0.01, 0.6], [0.7, 0.0], [0.8, 0.0], [0.62, 0.3], [0.5, 0.75], [0.25, 1.0], [0.01, 1.0]].map(([r, y]) => [r * s, y * s] as [number, number]), 12, { color: glow ? [0xffd070, 0xfff0b0] : [0xd89a3a, 0xf8d070], kind: glow ? KIND.glow : KIND.metal, emissive: glow ? 1.4 : 0 }, 0, 1.9 * s, 0);
    b.sphere(0.13 * s, 6, 5, { color: C.iron }, 0, 1.85 * s, 0);
    this.solid(0, 1.6 * s, 0, 1.2 * s, 1.7 * s, 0.3 * s);
    return this;
  }
}
