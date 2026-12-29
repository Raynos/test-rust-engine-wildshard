import { Rng, TAU, clamp } from '../../core/util.ts';
import { CAMPS, ELITES } from '../../data/enemies.ts';
import type { Game } from '../../../cuts/types.ts';
import { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { FLORA_KEEPOUT, freeGround } from '../flora.ts';
import { FLATS, HALF, LAKE, PAL, ROCK } from '../layout.ts';
import { BEACONS } from '../east.ts';
import { hasPiece, piece } from '../pieces.ts';
import { ASHLAR, BRASS, IRON, OAK, OXIDE, SLATE, VERDIGRIS, stoneArch } from '../west/millwork.ts';
import { Raw, crate, crateBox, gableRoof, wpos } from '../props.ts';
import { freightBox } from './dock-freight.ts';
import { STORIES } from '../stories.ts';

/** Things the dynamic half (finds, ambience) needs to know about what the static half built. */
export interface DressInfo {
  /** tesla pylon tops (world), for arcs */
  pylons: Array<{ x: number; y: number; z: number }>;
  /** slag pools: burn when the player wades in */
  pools: Array<{ x: number; z: number; r: number; level: number }>;
  /** chimney tops for smoke */
  stacks: Array<{ x: number; y: number; z: number }>;
  /** blinking mast lamps */
  lamps: Array<{ x: number; y: number; z: number; color: number }>;
  /** named anchor points (set-piece tops etc.) that finds are placed on */
  anchors: Record<string, { x: number; y: number; z: number; yaw: number }>;
  windmill: { x: number; y: number; z: number; yaw: number } | null;
  /** torches at work and steam vents (dressing/works.ts), for the sparks and steam the ambient system gives them */
  welders: Array<{ x: number; y: number; z: number }>;
  vents: Array<{ x: number; y: number; z: number }>;
  /** candidate find spots next to dressed clusters (band 0 = west) */
  nooks: Nook[];
  tris: number;
}
export interface Nook { band: number; x: number; y: number; z: number; yaw: number; high?: boolean }

const MAP = 1024;

/** Placement context: terrain queries, keep-outs, ground painting. */
export class Ctx {
  rng = new Rng(90210);
  info: DressInfo = { pylons: [], pools: [], stacks: [], lamps: [], anchors: {}, windmill: null, welders: [], vents: [], nooks: [], tris: 0 };
  private reserved: Array<[number, number, number]> = [];
  private painted = false;
  /** where props were put (x, z), for the ground stories laid round them (dressing/ground.ts) */
  placed: Array<[number, number]> = [];
  /**
   * Ground kept for a set piece that is built last (dressing/works.ts), as yawed rectangles. What an
   * earlier pass puts there is still built, into a builder that is thrown away: every dice roll and
   * every other placement stays exactly what it was, and only what stood on that ground is gone.
   */
  private kept: Array<[number, number, number, number, number, number]> = [];
  private scrap: Geo | null = null;
  /** above zero while a whole cluster is being thrown away (bands.ts fill) */
  mute = 0;
  /** what was thrown away, for the build log; and the hiding places that went with it */
  gone: Array<[number, number]> = [];
  lost: Array<[number, number, number]> = [];
  public game: Game;
  constructor(game: Game) { this.game = game;}
  keep(x: number, z: number, hx: number, hz: number, yaw: number) { this.kept.push([x, z, hx, hz, Math.cos(yaw), Math.sin(yaw)]); }
  /** True when (x, z) is on kept ground, or within `pad` of it. */
  onKept(x: number, z: number, pad = 0): boolean {
    for (const [cx, cz, hx, hz, c, s] of this.kept) {
      const dx = x - cx, dz = z - cz, ox = Math.abs(dx * c - dz * s) - hx, oz = Math.abs(dx * s + dz * c) - hz;
      if (ox < pad && oz < pad && (ox <= 0 || oz <= 0 || ox * ox + oz * oz < pad * pad)) return true;
    }
    return false;
  }
  /** The set pieces are about to be built on the kept ground: stop throwing things away. */
  release() { this.kept.length = 0; this.scrap = null; }
  private bin(): Geo { const g = (this.scrap ??= new Geo()); g.prims = []; g.pos.length = g.nor.length = g.col.length = g.uv.length = g.lay.length = g.emi.length = g.swy.length = g.idx.length = g.colliders.length = 0; return g; }
  h(x: number, z: number) { return this.game.terrain.h(x, z); }
  /** Height range of the ground under a footprint. */
  span(x: number, z: number, hx: number, hz: number, yaw = 0): [number, number] {
    let mn = 1e9, mx = -1e9;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const lx = i * hx, lz = j * hz;
      const h = this.h(x + lx * c + lz * s, z - lx * s + lz * c);
      if (h < mn) mn = h; if (h > mx) mx = h;
    }
    return [mn, mx];
  }
  /** True when nothing important owns this ground (roads, gates, lots, camps, elites, beacons, other set pieces). */
  free(x: number, z: number, r = 2, camps = true): boolean {
    if (!freeGround(x, z, r)) return false;
    for (const f of FLATS) if (x > f.x0 - r - 3 && x < f.x1 + r + 3 && z > f.z0 - r - 3 && z < f.z1 + r + 3) return false;
    for (const b of BEACONS) if (inside(x - b.x, z - b.z, r + 6)) return false;
    if (camps) {
      for (const c of CAMPS) if (inside(x - c.x, z - c.z, c.r * 0.85 + r)) return false;
      for (const e of ELITES) if (inside(x - e.x, z - e.z, 9 + r)) return false;
    }
    for (const q of this.reserved) if (inside(x - q[0], z - q[1], q[2] + r)) return false;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 4 + r && this.h(x, z) < LAKE.level + 0.2) return false;
    if (Math.hypot(x - ROCK.x, z - ROCK.z) < ROCK.r + r) return false;
    return true;
  }
  reserve(x: number, z: number, r: number) { this.reserved.push([x, z, r]); }
  /** Register a find spot at a local offset of a set piece (y above ground unless absolute). */
  nook(band: number, x: number, z: number, yaw: number, lx: number, lz: number, o: { dy?: number; y?: number; high?: boolean } = {}) {
    const c = Math.cos(yaw), s = Math.sin(yaw), wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
    if (this.mute || (this.kept.length && this.onKept(wx, wz, 1))) { this.lost.push([band, wx, wz]); return; }
    this.info.nooks.push({ band, x: wx, z: wz, y: o.y ?? this.h(wx, wz) + (o.dy ?? 0), yaw, high: o.high });
  }
  anchor(name: string, x: number, y: number, z: number, yaw = 0) { this.info.anchors[name] = { x, y, z, yaw }; }
  /**
   * Search outward from a wished-for point for the flattest free spot that fits radius r.
   * Reserves it and returns [x, z], or null when the neighbourhood is hopeless.
   */
  spot(x: number, z: number, r: number, search = 10, maxDrop = 1.6, camps = true): [number, number] | null {
    let best: [number, number] | null = null, bs = 1e9;
    for (let ring = 0; ring <= search; ring += 2) {
      const n = ring === 0 ? 1 : Math.ceil((TAU * ring) / 3);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + ring * 0.7, px = x + Math.cos(a) * ring, pz = z + Math.sin(a) * ring;
        if (!this.free(px, pz, r, camps)) continue;
        const [mn, mx] = this.span(px, pz, r * 0.8, r * 0.8);
        const drop = mx - mn;
        if (drop > maxDrop) continue;
        const score = drop * 4 + ring;
        if (score < bs) { bs = score; best = [px, pz]; }
      }
      if (best && bs < ring + 1) break;
    }
    if (best) this.reserve(best[0], best[1], r);
    return best;
  }
  /** Capsule keep-out test for a yawed rectangle (half extents hx along local X, hz along Z). */
  fits(x: number, z: number, yaw: number, hx: number, hz: number, pad = 1.2, camps = true): boolean {
    const along = hx >= hz, rr = Math.min(hx, hz) + pad, L = Math.abs(hx - hz), n = L < 0.5 ? 0 : Math.max(1, Math.ceil(L / (rr * 0.9)));
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = -n; i <= n; i++) {
      const t = n ? (i / n) * L : 0, lx = along ? t : 0, lz = along ? 0 : t;
      if (!this.free(x + lx * c + lz * s, z - lx * s + lz * c, rr, camps)) return false;
    }
    return true;
  }
  /** Like spot, for a rectangle; may turn it a little to make it fit. Reserves the ground. */
  spotRect(x: number, z: number, hx: number, hz: number, yaw: number, search = 12, maxDrop = 2, turn = true): { x: number; z: number; yaw: number } | null {
    const offs = turn ? [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, Math.PI / 2] : [0];
    let best = null as { x: number; z: number; yaw: number } | null, bs = 1e9;
    for (let ring = 0; ring <= search; ring += 2) {
      const n = ring === 0 ? 1 : Math.ceil((TAU * ring) / 3);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + ring * 0.7, px = x + Math.cos(a) * ring, pz = z + Math.sin(a) * ring;
        for (const o of offs) {
          const score0 = ring + Math.abs(o) * 3;
          if (score0 >= bs) continue;
          if (!this.fits(px, pz, yaw + o, hx, hz)) continue;
          const [mn, mx] = this.span(px, pz, hx, hz, yaw + o), drop = mx - mn;
          if (drop > maxDrop) continue;
          const score = score0 + drop * 3;
          if (score < bs) { bs = score; best = { x: px, z: pz, yaw: yaw + o }; }
        }
      }
      if (best && bs < ring + 1) break;
    }
    if (best) {
      const along = hx >= hz, rr = Math.min(hx, hz), L = Math.abs(hx - hz), n = L < 0.5 ? 0 : Math.max(1, Math.ceil(L / rr));
      const c = Math.cos(best.yaw), s = Math.sin(best.yaw);
      for (let i = -n; i <= n; i++) { const t = n ? (i / n) * L : 0, lx = along ? t : 0, lz = along ? 0 : t; this.reserve(best.x + lx * c + lz * s, best.z - lx * s + lz * c, rr + 0.5); }
    }
    return best;
  }
  /** Run f with the right chunk builder, origin on the ground at (x, z). */
  put(x: number, z: number, yaw: number, f: (g: Geo) => void, dy = 0, leaf = false) {
    if (this.mute || (this.kept.length && this.onKept(x, z, 1))) { const b = this.bin(); b.at(x, this.h(x, z) + dy, z, yaw, () => f(b)); this.gone.push([x, z]); return; }
    const ch = this.game.chunks, g = leaf ? ch.leaf(x, z) : ch.solid(x, z);
    const v0 = g.idx.length;
    if (!leaf) { FLORA_KEEPOUT.push([x, z, 2.4]); this.placed.push([x, z]); }
    g.at(x, this.h(x, z) + dy, z, yaw, () => f(g));
    this.info.tris += (g.idx.length - v0) / 3;
  }
  /** Like put, but origin at an explicit height. */
  putY(x: number, y: number, z: number, yaw: number, f: (g: Geo) => void, leaf = false, clearance = 2.4) {
    if (this.mute || (this.kept.length && this.onKept(x, z, 1))) { const b = this.bin(); b.at(x, y, z, yaw, () => f(b)); this.gone.push([x, z]); return; }
    const ch = this.game.chunks, g = leaf ? ch.leaf(x, z) : ch.solid(x, z);
    const v0 = g.idx.length;
    if (!leaf && clearance > 0) FLORA_KEEPOUT.push([x, z, clearance]);
    g.at(x, y, z, yaw, () => f(g));
    this.info.tris += (g.idx.length - v0) / 3;
  }
  /**
   * Level set-piece: origin at the highest ground under the footprint, with a concrete plinth
   * skirt down past the lowest so nothing floats. Returns the deck height.
   */
  plinth(x: number, z: number, yaw: number, w: number, d: number, f: (g: Geo, y: number) => void, o: { color?: number; layer?: number; lift?: number; col?: boolean } = {}): number {
    const [mn, mx] = this.span(x, z, w / 2, d / 2, yaw);
    const y = mx + (o.lift ?? 0.12);
    this.putY(x, y, z, yaw, (g) => {
      const depth = y - mn + 0.6;
      g.box(w, depth, d, { at: [0, -depth / 2, 0], color: o.color ?? PAL.concrete, layer: o.layer ?? T.CONCRETE, uvScale: 0.22, grad: 0.7, col: o.col !== false });
      f(g, y);
    });
    if (!this.mute && !(this.kept.length && this.onKept(x, z, 1))) this.paint(x, z, Math.max(w, d) * 0.62, { grass: 0, color: 0x8f8a80, k: 0.6, gravel: 0.7 });
    return y;
  }
  /** Tint the ground texture and thin the grass in a disc (soft edge). */
  paint(x: number, z: number, r: number, o: { grass?: number; color?: number; k?: number; dirt?: number; gravel?: number }) {
    const t = this.game.terrain as any;
    const col = t.colorMap?.image?.data as Uint8Array | undefined, spl = t.splatMap?.image?.data as Uint8Array | undefined, gg = t.grassGrid as Uint8Array | undefined;
    if (!col) return;
    const px = (v: number) => ((v + HALF) / (HALF * 2)) * MAP - 0.5;
    const cx = px(x), cz = px(z), pr = (r / (HALF * 2)) * MAP;
    const i0 = Math.max(0, Math.floor(cx - pr - 1)), i1 = Math.min(MAP - 1, Math.ceil(cx + pr + 1)), j0 = Math.max(0, Math.floor(cz - pr - 1)), j1 = Math.min(MAP - 1, Math.ceil(cz + pr + 1));
    const cr = o.color !== undefined ? (o.color >> 16) & 255 : 0, cg = o.color !== undefined ? (o.color >> 8) & 255 : 0, cb = o.color !== undefined ? o.color & 255 : 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(i - cx, j - cz) / pr;
      if (d >= 1) continue;
      const w = d < 0.7 ? 1 : 1 - (d - 0.7) / 0.3, q = (j * MAP + i) * 4;
      if (o.color !== undefined) {
        const k = w * (o.k ?? 0.8);
        col[q] += (cr - col[q]) * k; col[q + 1] += (cg - col[q + 1]) * k; col[q + 2] += (cb - col[q + 2]) * k;
      }
      if (o.grass !== undefined) { col[q + 3] += (o.grass * 255 - col[q + 3]) * w; if (gg) gg[j * MAP + i] = col[q + 3]; }
      if (spl) {
        if (o.dirt !== undefined) spl[q] = Math.max(spl[q], o.dirt * 255 * w);
        if (o.gravel !== undefined) spl[q + 2] = Math.max(spl[q + 2], o.gravel * 255 * w);
      }
    }
    this.painted = true;
  }
  /** Painted rectangle (yawed), for yards and aprons. */
  paintRect(x: number, z: number, hx: number, hz: number, yaw: number, o: { grass?: number; color?: number; k?: number; dirt?: number; gravel?: number }) {
    const c = Math.cos(yaw), s = Math.sin(yaw), step = 1.2, r = 1.6;
    for (let lx = -hx; lx <= hx; lx += step) for (let lz = -hz; lz <= hz; lz += step) this.paint(x + lx * c + lz * s, z - lx * s + lz * c, r, o);
  }
  flushPaint() {
    if (!this.painted) return;
    const t = this.game.terrain as any;
    if (t.colorMap) t.colorMap.needsUpdate = true;
    if (t.splatMap) t.splatMap.needsUpdate = true;
    STORIES.flush();
  }
}

// =============================================================================================
// Props. Every function draws at the Geo's current origin, ground at y = 0, "front" toward +Z.
// =============================================================================================
const DARK = 0x2c3138;
/** a colour moved `t` of the way to another (sRGB, which is what paint mixing by eye wants) */
function mixHex(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) + ((((b >> s) & 255) - ((a >> s) & 255)) * t));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
const cols = <T>(r: Rng, a: readonly T[]) => r.pick(a);

/** Wooden shipping pallet, 1.2 x 1.0. */
export function pallet(g: Geo, y = 0, ry = 0, color = 0xb98a55) {
  g.push().translate(0, y, 0).rotateY(ry);
  for (const z of [-0.42, 0, 0.42]) g.box(1.2, 0.09, 0.1, { at: [0, 0.045, z], color: 0x8a623a, layer: T.PLANKS, col: 'none' });
  for (let i = 0; i < 5; i++) g.box(0.2, 0.035, 1.0, { at: [-0.5 + i * 0.25, 0.11, 0], color, layer: T.PLANKS, col: 'none', jit: 0.12 });
  g.pop();
}
export function palletStack(g: Geo, r: Rng, n = 4) {
  if (n >= 3 && hasPiece('pallets')) {
    // the authored stack: the same draws from the dice as the boards below, so everything placed after it stays where it was
    let ry = 0, color = 0;
    for (let i = 0; i < n; i++) { ry = r.range(-0.12, 0.12); color = cols(r, [0xb98a55, 0xc79a62, 0xa87a48]); }
    piece(g, 'pallets', { rot: [0, ry, 0], scale: [1, (n * 0.135) / 0.54, 1], colors: { wood: color } });
    // (the boards are trim and go with distance; this is what is left, and what throws the shadow)
    g.box(1.1, n * 0.135 - 0.03, 0.9, { at: [0, n * 0.0675, 0], rot: [0, ry, 0], color: 0x6b4c2e, layer: T.PLANKS, col: 'none' });
    g.colBox(1.2, n * 0.135, 1.0, { at: [0, n * 0.0675, 0] });
    return;
  }
  for (let i = 0; i < n - 1; i++) {
    const ry = r.range(-0.12, 0.12);
    g.box(1.2, 0.045, 1.0, { at: [0, i * 0.135 + 0.112, 0], rot: [0, ry, 0], color: cols(r, [0xb98a55, 0xc79a62, 0xa87a48]), layer: T.PLANKS, col: 'none', jit: 0.1 });
    g.box(1.14, 0.09, 0.94, { at: [0, i * 0.135 + 0.045, 0], rot: [0, ry, 0], color: 0x5a4028, layer: T.PLANKS, col: 'none' });
  }
  pallet(g, (n - 1) * 0.135, r.range(-0.12, 0.12), cols(r, [0xb98a55, 0xc79a62, 0xa87a48]));
  g.colBox(1.2, n * 0.135, 1.0, { at: [0, n * 0.0675, 0] });
}
/** A pallet leaning on something / broken on the ground. */
export function palletLean(g: Geo, r: Rng) {
  g.push().translate(0, 0.52, 0).rotateX(-1.15 + r.range(-0.1, 0.1)).translate(0, 0, 0);
  pallet(g, -0.06, 0);
  g.pop();
}
/** Splintered crate: planks fanned on the ground with one standing corner. */
export function brokenCrate(g: Geo, r: Rng, s = 1) {
  const c = cols(r, [PAL.crate, 0xb98548, 0xd6a66a]);
  g.box(s, s * 0.5, 0.06 * s, { at: [0, s * 0.25, -s * 0.47], rot: [0.12, 0, 0.06], color: c, layer: T.CRATE, uv: 'fit', col: 'none', grad: 0.75 });
  g.box(0.06 * s, s * 0.62, s, { at: [-s * 0.47, s * 0.3, 0], rot: [0, 0, -0.14], color: c, layer: T.CRATE2, uv: 'fit', col: 'none', grad: 0.75 });
  g.box(s, 0.06 * s, s, { at: [0.05, 0.03, 0.05], rot: [0, 0.15, 0], color: 0x8a623a, layer: T.PLANKS, col: 'none' });
  const n = r.int(4, 6);
  for (let i = 0; i < n; i++) {
    const a = r.range(0, TAU), d = r.range(0.5, 1.5) * s;
    g.box(0.14 * s, 0.035, r.range(0.5, 0.95) * s, { at: [Math.cos(a) * d, 0.03 + r.range(0, 0.06), Math.sin(a) * d], rot: [r.range(-0.2, 0.2), r.range(0, 3), r.range(-0.1, 0.1)], color: 0xb98a55, layer: T.PLANKS, col: 'none', jit: 0.15 });
  }
}
/**
 * A canvas-covered freight load on two timber bearers. The cover is cut to the load: a flat top that
 * steps over the taller crates, pleats gathered at the four corners, and a doubled hem that stops
 * short of the bearers. Two lashings run over it on the bearer lines and hitch to the bearer ends.
 */
export function tarpPile(g: Geo, r: Rng, s = 1, color?: number) {
  const c = color ?? cols(r, [PAL.orangeDeep, PAL.teal, 0x6f7f52, PAL.rust, 0x4f6f8a]);
  const seed = r.int(0, 7), side = seed & 1 ? 1 : -1, ph = seed * 0.83;
  const HX = 0.97 * s, HZ = 0.68 * s, BX = 0.5 * s, SK = 0.15 * s, N = 7;
  // ---- bearers and the load that shows under the hem
  for (const e of [-1, 1]) {
    g.box(SK, SK, 1.74 * s, { at: [e * BX, SK / 2, 0], color: 0x7b6444, layer: T.TIMBER, uvScale: 0.9, col: 'none', grad: 0.8 });
    for (const z of [-1, 1]) g.box(SK * 1.02, SK * 0.9, 0.012 * s, { at: [e * BX, SK / 2, z * 0.87 * s], color: 0xb39c72, layer: T.PLANKS, uvScale: 2, col: 'none' });
  }
  for (const z of [-0.5, 0, 0.5]) g.box(1.86 * s, 0.045 * s, 0.24 * s, { at: [0, SK + 0.023 * s, z * s], color: 0x8d7450, layer: T.PLANKS, uvScale: 0.8, col: 'none' });
  g.box(1.7 * s, 0.4 * s, 1.16 * s, { at: [0, SK + 0.245 * s, 0], color: 0x9a7b4c, layer: T.CRATE, uvScale: 0.9, col: 'none', grad: 0.75 });
  // ---- the cover as a surface: `a` runs round the load, `v` from the crown (0) over the shoulder (1) to the hem (2)
  const pw = (x: number) => Math.sign(x) * Math.pow(Math.abs(x), 2 / N);
  const sm = (lo: number, hi: number, x: number) => { const t = clamp((x - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };
  // the load underneath: a taller crate at one end, a low one let into the far corner
  const top = (x: number, z: number) => s * (0.7 + 0.19 * sm(-0.12, 0.1, side * x / s) - 0.07 * sm(0.3, 0.52, -side * x / s) * sm(-0.05, 0.2, z / s)
    + 0.012 * Math.sin(5.1 * x / s + ph) * Math.cos(4.3 * z / s));
  const crown = (x: number, z: number) => { const q = Math.pow(Math.pow(Math.abs(x / HX), N) + Math.pow(Math.abs(z / HZ), N), 1 / N); return top(x, z) - 0.075 * s * sm(0.72, 1, q) ** 2; };
  const hem = (a: number) => s * (0.34 + 0.022 * Math.sin(3 * a + ph) + 0.03 * Math.pow(Math.abs(Math.sin(2 * a)), 3));
  const at = (a: number, v: number): [number, number, number] => {
    const ex = HX * pw(Math.cos(a)), ez = HZ * pw(Math.sin(a));
    if (v <= 1) return [ex * v, crown(ex * v, ez * v), ez * v];
    const d = v - 1, corner = Math.pow(Math.abs(Math.sin(2 * a)), 4);
    // the skirt hangs a little proud of the load; spare cloth at each corner gathers into pleats that deepen toward the hem
    const out = 1 + 0.035 * Math.sin(d * Math.PI * 0.5) + d * 0.012 * Math.sin(7 * a + ph) + Math.pow(d, 1.4) * corner * (0.06 + 0.055 * Math.cos(16 * a));
    const y0 = crown(ex, ez), drop = 1 - Math.pow(1 - d, 1.7);
    return [ex * out, y0 + (hem(a) - y0) * drop, ez * out];
  };
  const A = 44, VS = [0.02, 0.3, 0.56, 0.78, 0.92, 1, 1.07, 1.2, 1.42, 1.68, 1.9, 2];
  const cloth = new Raw(g).mat(c, T.CANVAS), under = new Raw(g).mat(c, T.CANVAS);
  const nrm = (a: number, v: number): [number, number, number] => {
    const p = at(a - 0.012, v), q = at(a + 0.012, v), lo = at(a, Math.max(0.02, v - 0.03)), hi = at(a, Math.min(2, v + 0.03));
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], wx = hi[0] - lo[0], wy = hi[1] - lo[1], wz = hi[2] - lo[2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const o = at(a, v); if (nx * o[0] + nz * o[2] + ny * 0.6 < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1; return [nx / l, ny / l, nz / l];
  };
  g.group(() => {
    const rows = VS.map((v) => Array.from({ length: A + 1 }, (_, i) => {
      const a = TAU * i / A, p = at(a, v), n = nrm(a, v), d = Math.max(0, v - 1);
      // valleys of the pleats and the foot of the skirt sit in their own shade
      const shade = 1 - 0.2 * d * d - 0.5 * Math.pow(d, 1.4) * Math.pow(Math.abs(Math.sin(2 * a)), 4) * (0.5 - 0.5 * Math.cos(16 * a)) + 0.05 * (1 - Math.min(1, v));
      return cloth.v(p[0], p[1], p[2], n[0], n[1], n[2], i / A * 7, v * 1.4, shade);
    }));
    for (let j = 1; j < rows.length; j++) for (let i = 0; i < A; i++) cloth.quad(rows[j - 1][i], rows[j - 1][i + 1], rows[j][i + 1], rows[j][i]);
    const cap = cloth.v(0, crown(0, 0), 0, 0, 1, 0, 0.5, 0, 1.05);
    for (let i = 0; i < A; i++) cloth.tri(cap, rows[0][i + 1], rows[0][i]);
    // the hem is turned up and stitched: a doubled band standing off the skirt, and the lining seen from below
    const band = [0, 1].map((k) => Array.from({ length: A + 1 }, (_, i) => {
      const a = TAU * i / A, p = at(a, k ? 1.9 : 2), n = nrm(a, 1.95), off = 0.014 * s;
      return cloth.v(p[0] + n[0] * off, p[1] + (k ? 0.012 * s : -0.008 * s), p[2] + n[2] * off, n[0], n[1], n[2], i / A * 7, k * 0.2, k ? 0.84 : 0.76);
    }));
    for (let i = 0; i < A; i++) { cloth.quad(band[1][i], band[1][i + 1], band[0][i + 1], band[0][i]); cloth.quad(rows[rows.length - 1][i], band[0][i], band[0][i + 1], rows[rows.length - 1][i + 1]); }
    const lining = [1.72, 2].map((v) => Array.from({ length: A + 1 }, (_, i) => { const a = TAU * i / A, p = at(a, v), n = nrm(a, v); return under.v(p[0] - n[0] * 0.006 * s, p[1], p[2] - n[2] * 0.006 * s, -n[0], -n[1], -n[2], i / A * 7, v, 0.5); }));
    for (let i = 0; i < A; i++) under.quad(lining[0][i], lining[1][i], lining[1][i + 1], lining[0][i + 1]);
  });
  // ---- two lashings on the bearer lines: over the cover, down each skirt, and hitched round the bearer end
  const ROPE = 0xd9c8a2, RR = 0.017 * s;
  for (const e of [-1, 1]) {
    const a0 = Math.acos(e * Math.pow(BX / HX, N / 2)), path: Array<[number, number, number]> = [];
    const lift = (p: [number, number, number], n: [number, number, number]): [number, number, number] => [p[0] + n[0] * RR * 0.8, p[1] + n[1] * RR * 0.8, p[2] + n[2] * RR * 0.8];
    for (const v of [2, 1.85, 1.65, 1.42, 1.2, 1.07, 1, 0.92, 0.78, 0.56, 0.3]) path.push(lift(at(-a0, v), nrm(-a0, v)));
    // across the crown the rope keeps to the bearer line, riding the cloth
    const xr = at(a0, 0.3)[0];
    for (const z of [-0.06, 0.06]) path.push([xr, crown(xr, z * s) + RR * 0.8, z * s]);
    for (const v of [0.3, 0.56, 0.78, 0.92, 1, 1.07, 1.2, 1.42, 1.65, 1.85, 2]) path.push(lift(at(a0, v), nrm(a0, v)));
    for (const z of [-1, 1]) {
      const end = z < 0 ? path[0] : path[path.length - 1], hx = e * BX, hz = z * 0.79 * s;
      // the fall from the hem to the bearer, two turns round it and a short tail
      g.tube([end, [end[0], (end[1] + SK) / 2, (end[2] + hz) / 2 + z * 0.012 * s], [hx, SK + RR, hz]], RR, 5, { div: 8, color: ROPE, layer: T.CANVAS, uvScale: 2, col: 'none' });
      for (const k of [0, 1]) {
        const zz = hz + (k - 0.5) * RR * 2.1, w = SK / 2 + RR * 0.7;
        g.tube([[hx - w, 0.01 * s, zz], [hx - w, SK * 0.5, zz], [hx - w * 0.92, SK + RR * 0.5, zz], [hx, SK + RR * 0.7, zz], [hx + w * 0.92, SK + RR * 0.5, zz], [hx + w, SK * 0.5, zz], [hx + w, 0.01 * s, zz]], RR, 4, { div: 10, color: ROPE, layer: T.CANVAS, col: 'none' });
      }
      g.tube([[hx + SK * 0.5, SK * 0.9, hz], [hx + SK * 0.75, SK * 0.45, hz + z * 0.02 * s], [hx + SK * 0.8, 0.02 * s, hz + z * 0.06 * s]], RR * 0.9, 5, { div: 6, color: ROPE, layer: T.CANVAS, col: 'none' });
    }
    g.tube(path, RR, 5, { div: 46, color: ROPE, layer: T.CANVAS, uvScale: 2, col: 'none' });
  }
  g.colBox(2.1 * s, 0.9 * s, 1.6 * s, { at: [0, 0.45 * s, 0] });
}
/** A work shirt hung on an ash crosspiece, with gathered ticking and a straw hat. */
export function scareDummy(g: Geo, r: Rng) {
  const lean = r.range(-0.08, 0.08), tilt = r.range(-0.1, 0.1), headYaw = r.range(-0.4, 0.4);
  g.push().rotateZ(lean);
  g.cyl(0.054, 0.082, 1.95, 9, { at: [0,0.97,0], color: 0x76634a, layer: T.TIMBER, col: 'none' });
  g.push().translate(0,1.43,0).rotateZ(tilt);
  g.beam([-0.82,0.03,0],[0.81,-0.025,0],0.079,0.077, { color: OAK, layer: T.TIMBER, col: 'none' });
  const dye = headYaw > 0 ? 0x8c7866 : 0x757e76;
  const shirt = new Raw(g).mat(dye, T.CANVAS);
  const hem = [[-0.72,0.32,0.19],[-0.55,0.33,0.18],[-0.29,0.25,0.15],[-0.02,0.31,0.17],[0.05,0.27,0.15],[0.12,0.12,0.105]];
  const count = 24;
  g.group(() => {
    const cloth = hem.map(([y,w,d], row) => Array.from({length:count+1},(_,i) => {
      const a = TAU * i / count;
      const fold = Math.cos(7*a-0.6*row)*0.07 + Math.sin(5*a+row*0.3)*0.05;
      const edge = row === 0 ? -0.12 * (0.5 + 0.5 * Math.sin(3*a+0.3)) - 0.055 * Math.cos(7*a) : 0;
      return shirt.v(Math.cos(a)*w*(1+fold), y+edge, Math.sin(a)*d*(1+fold), Math.cos(a),0.04,Math.sin(a),i/count*2,y,0.90+fold*0.5);
    }));
    for (let j=1;j<cloth.length;j++) for (let i=0;i<count;i++)
      shirt.quad(cloth[j-1][i],cloth[j][i],cloth[j][i+1],cloth[j-1][i+1]);
  });
  // A length of binder holds the smock tight to the upright at the waist.
  const waist: Array<[number, number, number]> = [];
  for (let i=0;i<count;i++) {
    const a = TAU*i/count, fold = 0.07*Math.cos(7*a-1.2)+0.05*Math.sin(5*a+0.6);
    waist.push([0.254*(1+fold)*Math.cos(a),-0.29+0.009*Math.sin(a),0.154*(1+fold)*Math.sin(a)]);
  }
  g.tube(waist,0.012,5,{closed:true,div:32,color:0x5e5548,layer:T.CANVAS,col:'none'});
  g.tube([[0.015,-0.29,0.156],[0.031,-0.36,0.172],[0.087,-0.45,0.194],[0.071,-0.54,0.205]],
    0.011,5,{div:10,color:0x75664f,layer:T.CANVAS,col:'none'});
  for (const side of [-1,1]) {
    g.push().translate(side*0.12,0.006,0).rotateZ(-side*1.65);
    g.lathe([[0.074,0],[0.119,0.08],[0.132,0.17],[0.106,0.30],[0.096,0.39],[0.101,0.43],[0.073,0.54],[0.069,0.59]],12,
      {color:dye,layer:T.CANVAS,scale:[1,1,0.84],uvScale:1.0,col:'none'});
    g.cyl(0.077,0.075,0.033,12, {at:[0,0.565,0],color:0x80765d,layer:T.CANVAS,col:'none'});
    for(let k=0;k<7;k++) {
      const a=k*2.4;
      g.beam([0.043*Math.cos(a),0.575,0.038*Math.sin(a)],[0.073*Math.cos(a),0.67+0.045*Math.sin(k),0.058*Math.sin(a)],0.009,0.006,
        {color:0xb59d71,layer:T.STRAW,col:'none'});
    }
    g.pop();
  }
  g.pop();
  g.push().translate(0,1.53,0).rotateY(headYaw);
  g.lathe([[0.085,0],[0.102,0.045],[0.088,0.09],[0.15,0.12],[0.207,0.21],[0.215,0.32],[0.184,0.42],[0.108,0.48],[0.012,0.49]],16,
    {color:0xb5a58b,layer:T.CANVAS,scale:[0.92,1,0.84],uvScale:1.22,col:'none'});
  const hemCord: Array<[number,number,number]> = [[0.056,0.104,0.076],[0.092,0.143,0.112],[0.125,0.22,0.137],
    [0.135,0.31,0.141],[0.125,0.37,0.127],[0.104,0.414,0.113]];
  g.tube(hemCord,0.006,4,{color:0x94836d,layer:T.CANVAS,div:12,col:'none'});
  for (const y of [0.080,0.099]) g.torus(0.089,0.009,5,14,{at:[0,y,0],rot:[Math.PI/2,0,0],scale:[0.98,0.84,1],color:0x75644b,layer:T.CANVAS,col:'none'});
  g.tube([[0.058,0.083,0.051],[0.099,0.018,0.085],[0.11,-0.060,0.074]],0.008,4,{color:0x867455,layer:T.CANVAS,col:'none'});
  // A slouched crown and a thin turned brim overlap the stuffed head.
  g.push().translate(-0.006,0.399,0.003).rotateZ(0.12).rotateX(-0.08);
  g.lathe([[0.151,0.008],[0.238,-0.024],[0.309,-0.033],[0.330,-0.022],[0.316,-0.007],[0.236,0.008],
    [0.193,0.022],[0.179,0.073],[0.157,0.176],[0.104,0.196],[0.035,0.174],[0,0.173]],22,
    {color:0xb6a27d,layer:T.STRAW,scale:[1,1,0.90],uvScale:1.3,col:'none'});
  g.cyl(0.190,0.200,0.043,22,{at:[0,0.045,0],scale:[1,1,0.9],color:0x695746,layer:T.CANVAS,col:'none'});
  g.pop(); g.pop(); g.pop();
  g.colCyl(0.3, 2, { at: [0, 1, 0] });
}
/** The ordinary nests are open runs, distinct from the three metal hatches.
 * Follow the hillside at each ring. A raised pipe here used to intersect
 * the player after a roll and send the follow camera to the opposite side. */
export function burrow(c: Ctx, g: Geo, r: Rng, s = 1) {
  const soil = (x: number, z: number) => {
    const [wx, y, wz] = wpos(g, x, 0, z);
    return c.h(wx, wz) - y;
  };
  const seed = r.int(0, 7), count = 14, raw = new Raw(g);
  type P = [number, number, number];
  const point = (u: number, v: number, rise: number): P => {
    const x = s*u, z = s*v;
    return [x, soil(x,z) + rise*s, z];
  };
  const section = (i: number) => {
    const a = (i % count) * TAU / count;
    const x = Math.sin(a), z = Math.cos(a);
    const chip = Math.sin(a*5 + seed), crest = .163 + .024*chip - .047*z;
    return [
      point(x*.48, .2 + z*.345, .042),
      point(x*.57, .2 + z*.415, crest*.72),
      point(x*.65, .2 + z*.486, crest),
      point(x*.80, .19 + z*.595, crest-.023),
      point(x*1.18, z*.957, .09 + .029*chip),
      point(x*(1.63+.14*chip), z*(1.33+.14*chip), -.105),
    ];
  };
  const centre = point(0, .2, .036);
  let a = section(0);
  for (let i = 0; i < count; i++) {
    const b = section(i+1);
    raw.mat(0x0f0c0a, T.FLAT); raw.flatTri(centre, a[0], b[0]);
    const ring = (j: number) => raw.flatQuad(a[j], a[j+1], b[j+1], b[j], .67);
    raw.mat(0x1d1611, T.DIRT); ring(0);
    raw.mat(0x553726, T.DIRT); ring(1);
    raw.mat(i % 3 ? 0x936441 : 0x74492c, T.DIRT); ring(2);
    raw.mat(0x6b4f33, T.DIRT); ring(3);
    raw.mat(i % 2 ? 0x74583e : 0x795b3e, T.DIRT); ring(4);
    a = b;
  }
  // Five split slats. Keep the surrounding camp layouts on the same seed.
  for (let i = 0; i < 5; i++) {
    const angle = -.98 + i*.49 + r.range(-.1,.1);
    const len = r.range(.5,.9)*s, skew = r.range(-.5,-.1), tilt = r.range(-.3,.3);
    const x = Math.sin(angle)*.859*s, z = Math.cos(angle)*.852*s + .103*s;
    const turn = angle + .35*skew, u = Math.sin(turn)*len/2, v = Math.cos(turn)*len/2;
    const pitch = Math.atan2(soil(x-u,z-v) - soil(x+u,z+v) + .073*s, len);
    g.push().translate(x, soil(x,z)+.092*s, z).rotateY(turn).rotateX(pitch).rotateZ(tilt);
    g.box(.107*s,.034*s,len,{color:0xb98a55,layer:T.PLANKS,col:'none',jit:.15});
    g.pop();
  }
  for (const side of [-1,1]) {
    g.box(.079*s,.027*s,.097*s,{at:point(side*.104,.187,.06),color:PAL.cyan,emit:2.2,col:'none'});
  }
}
/** ISO shipping container, 2.4 wide, 2.6 tall, doors on +Z. */
export function container(g: Geo, len = 6, color: number = PAL.orange, o: { col?: boolean; open?: boolean; label?: number } = {}) {
  const w = 2.4, h = 2.6;
  // the authored box: corrugated sides, cast corners, lock rods, paint chipped to the steel; it takes this one's colour
  if (piece(g, 'container', { scale: [1, 1, len / 6], colors: { body: color, frame: mixHex(color, 0x000000, 0.5), trim: mixHex(color, 0xffffff, 0.3) } })) {
    // (the corrugation, frame and rods are trim and go with distance; the plain box inside them stays, and throws the shadow)
    g.box(w - 0.12, h - 0.1, len - 0.12, { at: [0, h / 2, 0], color, layer: T.PANEL, uvScale: 0.4, col: o.col === false ? 'none' : true, grad: 0.72 });
    const dz = len / 2 + 0.05;
    g.box(0.9, 0.34, 0.03, { at: [-0.5, h * 0.72, dz], color: o.label ?? PAL.cream, col: 'none' });
    g.box(0.5, 0.12, 0.035, { at: [-0.5, h * 0.72, dz + 0.005], color: PAL.cyan, emit: 0.9, col: 'none' });
    return;
  }
  g.box(w, h, len, { at: [0, h / 2, 0], color, layer: T.METAL, uvScale: 0.4, col: o.col === false ? 'none' : true, grad: 0.72, jit: 0.04 });
  // corrugation ribs
  const n = Math.round(len / 1.0);
  for (let i = 0; i < n; i++) {
    const z = -len / 2 + (i + 0.5) * (len / n);
    g.box(w + 0.07, h - 0.36, 0.3, { at: [0, h / 2, z], color, layer: T.METAL, col: 'none', grad: 0.8, jit: 0.07 });
  }
  // frame
  for (const sx of [-1, 1]) {
    g.box(0.14, 0.14, len + 0.04, { at: [sx * (w / 2), h - 0.06, 0], color: DARK, layer: T.METAL, col: 'none' });
    g.box(0.14, 0.14, len + 0.04, { at: [sx * (w / 2), 0.07, 0], color: DARK, layer: T.METAL, col: 'none' });
    for (const sz of [-1, 1]) g.box(0.16, h, 0.16, { at: [sx * (w / 2), h / 2, sz * (len / 2)], color: DARK, layer: T.METAL, col: 'none' });
  }
  // doors with lock rods
  const dz = len / 2 + 0.03;
  for (const sx of [-0.45, 0.45]) g.box(0.05, h - 0.3, 0.05, { at: [sx * (w / 2) * 1.5 * 0.9, h / 2, dz], color: PAL.steel, layer: T.METAL, col: 'none' });
  g.box(0.04, h - 0.2, 0.04, { at: [0, h / 2, dz - 0.01], color: DARK, col: 'none' });
  g.box(0.9, 0.34, 0.03, { at: [-0.5, h * 0.72, dz], color: o.label ?? PAL.cream, col: 'none' });
  g.box(0.5, 0.12, 0.035, { at: [-0.5, h * 0.72, dz + 0.005], color: PAL.cyan, emit: 0.9, col: 'none' });
}
/** Raised loading dock with roller doors, canopy, bumpers and a side ramp. w along X. Deck 1.15 m. */
export function dockBay(g: Geo, r: Rng, w = 16, bays = 3, color: number = PAL.slate) {
  const dh = 1.15, d = 6, wh = 6.4;
  // deck
  g.box(w, dh, d, { at: [0, dh / 2, 0], color: ASHLAR, layer: T.BRICK, uvScale: 0.25, col: true, grad: 0.7 });
  g.box(w, 0.16, 0.2, { at: [0, dh - 0.1, d / 2 + 0.06], color: OAK, layer: T.TIMBER, uv: 'world', uvScale: 0.6, col: 'none' });
  // warehouse wall behind
  g.box(w + 1.2, wh + dh, 1.2, { at: [0, (wh + dh) / 2, -d / 2 - 0.6], color: ASHLAR, layer: T.BRICK, uvScale: 0.22, col: true, grad: 0.65 });
  g.box(w + 1.5, 0.5, 1.5, { at: [0, wh + dh + 0.25, -d / 2 - 0.6], color: PAL.slateDark, layer: T.METAL, col: 'none' });
  g.box(w + 1.3, 0.5, 1.3, { at: [0, dh + 0.3, -d / 2 - 0.6], color: OAK, layer: T.TIMBER, uv: 'world', uvScale: 0.5, col: 'none' });
  const bw = w / bays;
  for (let i = 0; i < bays; i++) {
    const x = -w / 2 + (i + 0.5) * bw, open = r.chance(0.35);
    // roller door
    g.box(bw * 0.62, 3.6, 0.16, { at: [x, dh + 1.8, -d / 2 + 0.06], color: open ? 0x252620 : OAK, layer: open ? T.FLAT : T.PLANKS, uvScale: 0.6, col: 'none' });
    if (open) g.box(bw * 0.62, 1.0, 0.2, { at: [x, dh + 3.1, -d / 2 + 0.1], color: PAL.steel, layer: T.GRATE, uvScale: 0.6, col: 'none' });
    g.box(bw * 0.7, 0.3, 0.3, { at: [x, dh + 3.8, -d / 2 + 0.1], color: PAL.slateDark, layer: T.METAL, col: 'none' });
    // bay number plate + lamp
    g.box(0.7, 0.7, 0.06, { at: [x, dh + 4.6, -d / 2 + 0.05], color: PAL.slateDeep, col: 'none' });
    g.box(0.36, 0.44, 0.07, { at: [x, dh + 4.6, -d / 2 + 0.06], color: 0xe0b677, emit: 0.55, col: 'none' });
    // rubber bumpers
    for (const sx of [-1, 1]) g.box(0.3, 0.6, 0.22, { at: [x + sx * bw * 0.36, dh - 0.4, d / 2 + 0.1], color: 0x1c1d20, layer: T.RUBBER, col: 'none' });
  }
  // A row of segmental arches carries the clerestory. Oak knee-braces support the
  // overhanging slate apron while the full dock face stays clear for loading.
  for(let i=0;i<bays;i++){
    const x=-w/2+(i+0.5)*bw, span=bw*0.31;
    g.at(x,dh,-d/2+0.17,0,()=>stoneArch(g,span,0.68,3.6,0.23,0.22,9));
    for(const side of [-1,1])g.box(0.26,3.64,0.31,{at:[x+side*(span+0.125),dh+1.82,-d/2+0.15],color:ASHLAR,layer:T.BRICK,col:'none'});
  }
  g.at(0,wh+dh+0.35,-d/2-0.62,Math.PI/2,()=>gableRoof(g,1.7,w+1.25,0.9,{color:SLATE,trim:OAK,ov:0.25,ovG:0.22}));
  g.box(w+1.1,0.18,4.15,{at:[0,dh+4.55,-d/2+1.92],rot:[0.13,0,0],color:SLATE,layer:T.ROOF,uvScale:0.64,col:'none'});
  for(let i=0;i<=bays;i++){
    const x=-w/2+i*bw;
    g.box(0.19,3.6,0.22,{at:[x,dh+2.57,-d/2+0.31],color:OAK,layer:T.TIMBER,col:'none'});
    g.tube([[x,dh+2.77,-d/2+0.34],[x,dh+3.1,-d/2+0.48],[x,dh+3.90,-d/2+1.35],[x,dh+4.27,-d/2+2.63]],0.11,6,{curve:false,div:3,color:OAK,layer:T.TIMBER,col:'none'});
    g.box(0.18,0.16,4.03,{at:[x,dh+4.38,-d/2+1.92],rot:[0.13,0,0],color:color,layer:T.TIMBER,col:'none'});
  }
  // ramp on the -X end
  g.box(4.6, 0.24, d * 0.6, { at: [-w / 2 - 2.1, dh / 2 - 0.08, 0.6], rot: [0, 0, Math.atan2(dh, 4.4)], color: PAL.slate, layer: T.PLATE, uvScale: 0.4, col: true });
  // steps on the +X end
  for (let i = 0; i < 3; i++) g.box(1.0, dh * (3 - i) / 4, d * 0.4, { at: [w / 2 + 0.5 + i * 1.0, (dh * (3 - i) / 4) / 2, 0.8], color: ASHLAR, layer: T.BRICK, col: true, grad: 0.8 });
}
/** Static roller conveyor on trestles carrying a few parcels. Runs along X. */
export function conveyor(g: Geo, r: Rng, len = 10, h = 1.0) {
  g.box(len, 0.12, 1.1, { at: [0, h, 0], color: 0x24272c, layer: T.RUBBER, uvScale: 0.6, col: 'none' });
  for (const sz of [-1, 1]) g.box(len, 0.26, 0.1, { at: [0, h, sz * 0.6], color: PAL.orange, layer: T.METAL, col: 'none' });
  const n = Math.max(2, Math.round(len / 4));
  for (let i = 0; i <= n; i++) {
    const x = -len / 2 + (i / n) * len;
    for (const sz of [-1, 1]) g.box(0.1, h, 0.1, { at: [x, h / 2, sz * 0.5], color: DARK, layer: T.METAL, col: 'none' });
    g.box(0.08, 0.08, 1.0, { at: [x, h * 0.45, 0], color: DARK, layer: T.METAL, col: 'none' });
  }
  for (let i = 0; i < Math.round(len / 1.5); i++) g.cyl(0.07, 0.07, 1.05, 5, { at: [-len / 2 + 0.75 + i * 1.5, h + 0.07, 0], rot: [Math.PI / 2, 0, 0], color: PAL.steel, layer: T.METAL, col: 'none' });
  const k = Math.max(1, Math.round(len / 3.5));
  for (let i = 0; i < k; i++) {
    const s = r.range(0.5, 0.75);
    crate(g, s, { x: -len / 2 + (i + 0.5) * (len / k) + r.range(-0.5, 0.5), y: h + 0.14, z: r.range(-0.1, 0.1), ry: r.range(-0.4, 0.4), color: cols(r, [PAL.crate, 0xb98548, 0xd6a66a]), alt: r.chance(0.5), col: false });
  }
  g.colBox(len, h + 0.2, 1.2, { at: [0, (h + 0.2) / 2, 0] });
}
/** Portal gantry crane: two A-legs, a box girder, a trolley and a hanging hook/load. Spans along X. */
export function gantry(g: Geo, span = 14, h = 9, o: { load?: 'container' | 'plate' | 'hook'; color?: number; depth?: number } = {}) {
  const c = o.color ?? OXIDE, dp = o.depth ?? 5;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      g.box(0.45, h + 0.2, 0.45, { at: [sx * span / 2, h / 2, sz * dp * 0.36], rot: [sz * -0.16, 0, 0], color: c, layer: T.METAL, uvScale: 0.5, col: 'none', grad: 0.7 });
      g.box(0.9, 0.5, 1.2, { at: [sx * span / 2, 0.25, sz * dp / 2], color: DARK, layer: T.METAL, col: true });
    }
    g.box(0.3, 0.3, dp * 0.55, { at: [sx * span / 2, h * 0.45, 0], color: c, layer: T.METAL, col: 'none' });
    g.box(0.5, 0.5, dp * 0.3, { at: [sx * span / 2, h, 0], color: DARK, layer: T.METAL, col: 'none' });
  }
  g.box(span + 2.4, 1.1, 0.8, { at: [0, h + 0.5, 0], color: c, layer: T.METAL, uvScale: 0.4, col: 'none' });
  g.box(span + 2.5, 0.2, 0.9, { at: [0, h + 0.06, 0], color: IRON, layer: T.METAL, uv: 'world', uvScale: 0.5, col: 'none' });
  for (const s of [-1,1]) {
    const x=s*span/2;
    g.tube([[x,h*0.57,0],[x-s*0.12,h*0.69,0],[x-s*0.53,h*0.84,0],[x-s*1.45,h*0.95,0],[x-s*2.42,h,0]],0.2,6,{curve:false,div:4,color:IRON,layer:T.METAL,col:'none'});
  }
  // trolley + cab
  const tx = span * 0.18;
  g.box(1.6, 0.7, 1.4, { at: [tx, h - 0.25, 0], color: DARK, layer: T.METAL, col: 'none' });
  g.box(1.3, 1.3, 1.2, { at: [-span * 0.3, h - 0.75, 0.9], color: PAL.slate, layer: T.PANEL, uvScale: 0.5, col: 'none' });
  g.box(1.0, 0.5, 0.06, { at: [-span * 0.3, h - 0.6, 1.52], color: 0x837c62, layer:T.TILE, col: 'none' });
  const drop = o.load === 'container' ? h - 4.4 : o.load === 'plate' ? h - 3 : h * 0.45;
  for (const sx of [-0.4, 0.4]) g.box(0.05, drop, 0.05, { at: [tx + sx, h - 0.6 - drop / 2, 0], color: 0x1a1c20, col: 'none' });
  if (o.load === 'container') { g.push().translate(tx, h - 0.6 - drop - 2.6, 0).rotateY(Math.PI / 2); container(g, 6, PAL.teal, { col: false }); g.pop(); }
  else if (o.load === 'plate') g.box(3.2, 0.12, 2.2, { at: [tx, h - 0.6 - drop, 0], rot: [0.05, 0.3, 0.04], color: PAL.steel, layer: T.PLATE, uvScale: 0.4, col: 'none' });
  else { g.box(0.5, 0.4, 0.3, { at: [tx, h - 0.6 - drop, 0], color: PAL.yellow, layer: T.METAL, col: 'none' }); g.torus(0.22, 0.05, 5, 10, { at: [tx, h - 1.0 - drop, 0], arc: Math.PI * 1.4, color: DARK, layer: T.METAL, col: 'none' }); }
  // warning lamps
  for (const sx of [-1, 1]) g.sphere(0.2, 6, 5, { at: [sx * (span / 2 + 1), h + 1.2, 0], color: 0xe7bc76, emit: 0.84, col: 'none' });
}
/** Tall harbour-style crane: lattice tower, machinery house, long jib with a hanging container. ~27 m. */
export function dockCrane(g: Geo, h = 22): [number, number, number] {
  const lat = (x0: number, x1: number, y0: number, y1: number, z: number, t = 0.16) => {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    g.box(len, t, t, { at: [(x0 + x1) / 2, (y0 + y1) / 2, z], rot: [0, 0, Math.atan2(dy, dx)], color: 0x615d51, layer: T.METAL, col: 'none' });
  };
  // four legs + bracing
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.box(0.55, h, 0.55, { at: [sx * 2.4, h / 2, sz * 2.4], color: 0x615d51, layer: T.METAL, uvScale: 0.4, col: 'none', grad: 0.65 });
    g.box(1.4, 0.8, 1.4, { at: [sx * 2.4, 0.4, sz * 2.4], color: PAL.concrete, layer: T.CONCRETE, col: true });
  }
  const seg = 5;
  for (let i = 0; i < seg; i++) {
    const y0 = 1 + (i / seg) * (h - 1), y1 = 1 + ((i + 1) / seg) * (h - 1);
    for (const sz of [-1, 1]) { lat(-2.4, 2.4, y0, y1, sz * 2.4); lat(-2.4, 2.4, y1, y1, sz * 2.4, 0.2); }
    for (const sx of [-1, 1]) {
      const len = Math.hypot(4.8, y1 - y0);
      g.box(0.16, 0.16, len, { at: [sx * 2.4, (y0 + y1) / 2, 0], rot: [(i % 2 ? 1 : -1) * Math.atan2(y1 - y0, 4.8), 0, 0], color: 0x615d51, layer: T.METAL, col: 'none' });
      g.box(0.2, 0.2, 4.8, { at: [sx * 2.4, y1, 0], color: 0x615d51, layer: T.METAL, col: 'none' });
    }
  }
  // slewing ring + house
  g.cyl(3.2, 3.2, 0.6, 12, { at: [0, h + 0.3, 0], color: DARK, layer: T.METAL, col: 'none' });
  g.box(5, 3, 4, { at: [-1.2, h + 2.1, 0], color: PAL.slate, layer: T.PANEL, uvScale: 0.3, col: 'none', grad: 0.75 });
  g.box(5.3, 0.3, 4.3, { at: [-1.2, h + 3.7, 0], color: PAL.slateDark, layer: T.METAL, col: 'none' });
  g.box(1.6, 1.0, 0.08, { at: [0.2, h + 2.4, 2.03], color: 0x4e6567, emit: -0.42, col: 'none' });
  g.box(2.4, 0.5, 4.1, { at: [-1.2, h + 1.0, 0], color: 0x615d51, layer: T.STRIPE, uv: 'world', uvScale: 0.5, col: 'none' });
  // counterweight
  g.box(2.2, 1.8, 3.4, { at: [-4.6, h + 1.6, 0], color: PAL.slateDeep, layer: T.CONCRETE, col: 'none' });
  // Twin tapered lattice cheeks carry the hook back to the trunnions. Each panel
  // is triangulated between curved chords and gets narrower toward the head sheave.
  const tx=20.1, ty=h+9.55, px=-1.25, py=h+6.3;
  for(const side of [-1,1]) {
    const chord=(t:number,upper:boolean):[number,number,number]=>[
      1.2+(tx-1.2)*t,
      h+1.45+8.10*t+(upper?2.80:0.10)*Math.sin(t*Math.PI)+(upper?1.0:0)*(1-t),
      side*(0.98-0.59*t)];
    for(let n=0;n<9;n++){
      const u=n/9,v=(n+1)/9,base=chord(u,false),tip=chord(v,false),upper=chord(u,true),next=chord(v,true);
      for(const [from,to,radius] of [[base,tip,.16],[upper,next,.13],[n%2?base:upper,n%2?next:tip,.088]] as const)
        g.tube([from,to],radius*(1-u*.4),7,{curve:false,color:0x595b53,layer:T.METAL,col:'none'});
      if(n%2===0)g.tube([upper,[upper[0],upper[1],-upper[2]]],.11,6,{curve:false,color:DARK,layer:T.METAL,col:'none'});
    }
    g.tube([[-3.7,h+3.3,side], [px,py,side], [1.25,h+1.7,side]],.19,7,{curve:false,color:DARK,layer:T.METAL,col:'none'});
    g.tube([[px,py,side],[tx,ty,side*.39]],.046,6,{curve:false,color:0x393c38,col:'none'});
  }
  g.cyl(.53,.53,1.06,16,{at:[tx-.10,ty,0],rot:[Math.PI/2,0,0],color:DARK,layer:T.METAL,col:'none'});
  // The two falls leave the head sheave at its tangents and meet a travelling block.
  const blockY = 11.55, hookX = tx - .10;
  for (const side of [-1, 1]) {
    g.tube([[hookX + side*.50,ty,0],[hookX + side*.27,blockY,0]],.058,6,{color:0x494538,layer:T.METAL,col:'none'});
    g.box(.67,.62,.09,{at:[hookX,blockY,side*.18],color:0x7b705a,layer:T.METAL,col:'none'});
  }
  g.cyl(.29,.29,.32,12,{at:[hookX,blockY,0],rot:[Math.PI/2,0,0],color:DARK,layer:T.METAL,col:'none'});
  g.push().translate(hookX,8.5,0).rotateY(Math.PI/2+.25);
  for(const side of [-1,1]){
    g.box(.20,.22,5.8,{at:[side*.76,0,0],color:DARK,layer:T.METAL,col:'none'});
    for(const end of [-1,1])g.tube([[0,blockY-8.5-.22,0],[side*.76,.09,end*2.35]],.044,6,{color:0x625a48,layer:T.METAL,col:'none'});
  }
  for(const end of [-1,1]) {
    g.box(2.36,.22,.23,{at:[0,0,end*2.9],color:0x9c8257,layer:T.METAL,col:'none'});
    for(const side of [-1,1])g.box(.15,.15,.15,{at:[side*1.10,-.17,end*2.9],color:DARK,layer:T.METAL,col:'none'});
  }
  g.push().translate(0,-.245-2.60,0); freightBox(g,6,0x557167); g.pop(); g.pop();
  // beacon lamps
  g.sphere(0.32, 8, 6, { at: [tx, ty + 0.5, 0], color: PAL.red, emit: 2.6, col: 'none' });
  g.sphere(0.28, 8, 6, { at: [px, py + 0.4, 0], color: PAL.amber, emit: 2.4, col: 'none' });
  return [tx, ty + 0.5, 0];
}
/** Free-standing floodlight mast. */
export function floodlight(g: Geo, h = 7, color = 0xfff0c8) {
  g.cylUp(0.1, 0.16, h, 6, { color: DARK, layer: T.METAL, col: 'none', grad: 0.7 });
  g.box(0.6, 0.5, 0.6, { at: [0, 0.25, 0], color: PAL.concrete, layer: T.CONCRETE, col: 'none' });
  g.box(1.6, 0.1, 0.1, { at: [0, h, 0], color: DARK, col: 'none' });
  for (const sx of [-0.55, 0.55]) {
    g.box(0.5, 0.36, 0.26, { at: [sx, h - 0.1, 0.12], rot: [0.5, 0, 0], color: DARK, layer: T.METAL, col: 'none' });
    g.box(0.42, 0.28, 0.04, { at: [sx, h - 0.17, 0.25], rot: [0.5, 0, 0], color, emit: 2.4, col: 'none' });
  }
  g.colCyl(0.2, h, { at: [0, h / 2, 0] });
}
/** Striped survey range pole with a pennant. */
export function rangePole(g: Geo, h = 2.6, flag: number = PAL.orange) {
  for (let i = 0; i < 4; i++) g.box(0.06, h / 4, 0.06, { at: [0, (i + 0.5) * (h / 4), 0], color: i % 2 ? PAL.white : PAL.red, col: 'none' });
  g.box(0.4, 0.24, 0.02, { at: [0.2, h - 0.14, 0], color: flag, col: 'none' });
}
/** Surveyor's tripod with a brass theodolite (also used as the vista marker). */
export function tripod(g: Geo, glow: number = PAL.cyan) {
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    g.box(0.05, 1.5, 0.05, { at: [Math.cos(a) * 0.3, 0.7, Math.sin(a) * 0.3], rot: [Math.sin(a) * -0.42, 0, Math.cos(a) * 0.42], color: 0xc49052, layer: T.PLANKS, col: 'none' });
  }
  g.cyl(0.12, 0.12, 0.1, 8, { at: [0, 1.42, 0], color: 0xc9973a, layer: T.METAL, col: 'none' });
  g.cyl(0.07, 0.09, 0.5, 8, { at: [0, 1.6, 0.05], rot: [Math.PI / 2 - 0.2, 0, 0], color: 0xc9973a, layer: T.METAL, col: 'none' });
  g.cyl(0.075, 0.075, 0.03, 8, { at: [0, 1.65, 0.3], rot: [Math.PI / 2 - 0.2, 0, 0], color: glow, emit: 1.6, col: 'none' });
  g.colCyl(0.35, 1.7, { at: [0, 0.85, 0] });
}
/**
 * Lattice survey tower with a platform and a plumb line hanging through its centre.
 * Returns the local lamp position.
 */
export function surveyTower(g: Geo, h = 12, o: { bob?: number; deck?: boolean } = {}): [number, number, number] {
  const b = h * 0.17 + 0.6, tp = 0.7;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + TAU / 8, cx = Math.cos(a), cz = Math.sin(a);
    const len = Math.hypot(h, (b - tp) * 1.0);
    g.box(0.16, len, 0.16, { at: [cx * (b + tp) / 2, h / 2, cz * (b + tp) / 2], rot: [cz * Math.atan2(b - tp, h) * -1, 0, cx * Math.atan2(b - tp, h)], color: PAL.orangeDeep, layer: T.METAL, col: 'none', grad: 0.7 });
    g.box(0.5, 0.3, 0.5, { at: [cx * b, 0.15, cz * b], color: PAL.concrete, layer: T.CONCRETE, col: 'none' });
  }
  const rings = Math.max(2, Math.round(h / 3.2));
  for (let k = 1; k <= rings; k++) {
    const t = k / (rings + 0.4), r = b + (tp - b) * t, y = h * t, s = r * Math.SQRT2;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      g.box(s, 0.08, 0.08, { at: [Math.cos(a) * r * 0.7071, y, Math.sin(a) * r * 0.7071], rot: [0, -a + Math.PI / 2, 0], color: PAL.slate, layer: T.METAL, col: 'none' });
    }
  }
  // platform + rail
  g.box(2.2, 0.14, 2.2, { at: [0, h, 0], color: PAL.slate, layer: T.GRATE, uvScale: 0.6, col: o.deck ? true : 'none' });
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; g.box(2.2, 0.06, 0.06, { at: [Math.cos(a) * 1.07, h + 0.8, Math.sin(a) * 1.07], rot: [0, -a + Math.PI / 2, 0], color: PAL.orange, col: 'none' }); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(0.06, 0.85, 0.06, { at: [sx * 1.07, h + 0.42, sz * 1.07], color: DARK, col: 'none' });
  // instrument head + lamp
  g.box(0.5, 0.5, 0.5, { at: [0, h + 0.4, 0], color: PAL.slateDark, layer: T.PANEL, col: 'none' });
  g.cyl(0.04, 0.04, 1.6, 5, { at: [0, h + 1.4, 0], color: DARK, col: 'none' });
  g.sphere(0.2, 6, 5, { at: [0, h + 2.3, 0], color: PAL.cyan, emit: 2.6, col: 'none' });
  // plumb line + bob
  const bob = o.bob ?? 0.35, drop = h - 1.3;
  g.box(0.03, drop, 0.03, { at: [0, h - drop / 2, 0], color: 0xe8e2d2, col: 'none' });
  g.cone(bob, bob * 2.4, 8, { at: [0, h - drop - bob * 1.1, 0], rot: [Math.PI, 0, 0], color: 0xc9973a, layer: T.METAL, col: 'none' });
  g.cyl(bob * 0.5, bob, bob * 0.5, 8, { at: [0, h - drop + bob * 0.3, 0], color: 0xc9973a, layer: T.METAL, col: 'none' });
  g.colCyl(b * 0.75, 3, { at: [0, 1.5, 0] });
  return [0, h + 2.3, 0];
}
/** Guyed antenna mast with dishes. Returns local lamp position. */
export function antennaMast(g: Geo, r: Rng, c: Pick<Ctx, 'span'>, h = 16): [number, number, number] {
  g.cylUp(0.12, 0.2, h, 6, { color: PAL.steel, layer: T.METAL, col: 'none', grad: 0.7 });
  for (let i = 0; i < Math.round(h / 3.4); i++) g.cyl(0.24, 0.24, 0.16, 5, { at: [0, 1.2 + i * 2.5, 0], color: i % 2 ? PAL.orange : PAL.white, col: 'none' });
  g.box(0.9, 0.5, 0.9, { at: [0, 0.25, 0], color: PAL.concrete, layer: T.CONCRETE, col: 'none' });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + r.range(0, 1);
    // The pad is several metres from the mast, often downhill. Sample
    // its own footprint and pull in a stay that would cross a cliff.
    for (let step = 0; step < 5; step++) {
      const d = h * .42 * .77 ** step, x = Math.cos(a) * d, z = Math.sin(a) * d;
      const [wx, base, wz] = wpos(g, x, 0, z);
      const [lo, hi] = c.span(wx, wz, .213, .213);
      if (step < 4 && (hi - lo > .26 || Math.abs(hi - base) > 1.4)) continue;
      const foot = lo - base - .05, top = hi - base + .16;
      g.beam([0, h * .82, 0], [x, top - .04, z], .033, .033, { color: 0x30343a, col: 'none' });
      g.box(.3, top - foot, .3, { at: [x, (top + foot) / 2, z], color: PAL.concrete, layer: T.CONCRETE, col: 'none' });
      break;
    }
  }
  for (let i = 0; i < 2; i++) {
    const a = r.range(0, TAU), y = h * (0.62 + i * 0.18);
    g.cyl(0.55, 0.12, 0.22, 10, { at: [Math.cos(a) * 0.5, y, Math.sin(a) * 0.5], rot: [Math.PI / 2, 0, -a + Math.PI / 2], color: PAL.cream, layer: T.METAL, col: 'none' });
  }
  g.box(0.9, 0.05, 0.05, { at: [0, h - 0.6, 0], color: DARK, col: 'none' }); g.box(0.05, 0.05, 0.9, { at: [0, h - 1.1, 0], color: DARK, col: 'none' });
  g.sphere(0.22, 6, 5, { at: [0, h + 0.2, 0], color: PAL.red, emit: 2.6, col: 'none' });
  g.colCyl(0.3, 3, { at: [0, 1.5, 0] });
  return [0, h + 0.2, 0];
}
/** Scaffold bay: poles, cross braces and plank decks you can stand on. w along X. */
export function scaffold(g: Geo, r: Rng, w = 5, levels = 2, d = 1.6) {
  const lh = 2.2, H = levels * lh;
  for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) g.cyl(0.05, 0.05, H + 1, 5, { at: [sx * w / 2, (H + 1) / 2, sz * d / 2], color: PAL.steel, layer: T.METAL, col: 'none' });
  for (let l = 1; l <= levels; l++) {
    const y = l * lh;
    g.box(w + 0.2, 0.07, d - 0.1, { at: [0, y, 0], color: 0xb98a55, layer: T.PLANKS, uvScale: 0.8, col: true, jit: 0.1 });
    for (const sz of [-1, 1]) { g.box(w, 0.05, 0.05, { at: [0, y + 0.95, sz * d / 2], color: PAL.orange, col: 'none' }); g.box(w, 0.05, 0.05, { at: [0, y - 0.12, sz * d / 2], color: PAL.steel, col: 'none' }); }
    const len = Math.hypot(w / 2, lh);
    for (const sx of [-1, 1]) g.box(0.04, len, 0.04, { at: [sx * w / 4, y - lh / 2, d / 2], rot: [0, 0, sx * Math.atan2(w / 2, lh) * (l % 2 ? 1 : -1)], color: PAL.steel, col: 'none' });
  }
  // access: stepped crates on one end
  for (let i = 0; i < levels * 2; i++) crateColumn(g, 1.0, 1.1 * (i + 1), 1.0, i + 1, { at: [w / 2 + 0.7 + (levels * 2 - 1 - i) * 1.05, 0, 0], color: cols(r, [PAL.crate, 0xb98548]) });
}
/** Battered masonry flue with a firebrick jacket and a cut-stone stoking arch. */
export function smelterStack(g: Geo, h = 26, rb = 3.2): [number, number, number] {
  const foot=5.4;
  g.cylUp(rb*1.15,rb*1.35,foot,12,{color:0x9c8970,layer:T.BRICK,uvScale:0.52,col:true,grad:0.68});
  g.cylUp(rb*1.24,rb*1.17,0.46,12,{at:[0,foot-0.3,0],color:ASHLAR,layer:T.ROCK,col:'none'});
  const brick=[0x9a775f,0x927461,0x866e60,0x7c695c,0x675b50];
  for(let i=0;i<5;i++){
    const y=foot+(h-foot)*i/5, height=(h-foot)/5, r0=rb*(1-0.38*i/5), r1=rb*(1-0.38*(i+1)/5);
    g.cylUp(r1,r0,height,16,{at:[0,y,0],color:brick[i],layer:T.REDBRICK,uvScale:0.56,col:'none'});
    if(i)g.cyl(r0+0.08,r0+0.09,0.19,16,{at:[0,y,0],color:IRON,layer:T.METAL,col:'none'});
  }
  for(const [y,ht,r0,r1] of [[h-1.8,0.30,0.64,0.70],[h-1.5,0.54,0.68,0.71],[h-0.96,0.3,0.70,0.77],[h-0.66,0.66,0.74,0.74]]){
    g.cylUp(rb*r1,rb*r0,ht,16,{at:[0,y,0],color:0x706758,layer:T.BRICK,uvScale:0.68,col:'none'});
  }
  g.cyl(rb*0.6,rb*0.6,0.02,16,{at:[0,h+0.016,0],color:0x252520,col:'none'});
  const z=rb*1.28;
  g.at(0,0,z,0,()=>stoneArch(g,1.17,0.89,1.27,0.36,0.72,11));
  g.box(2.28,1.77,0.18,{at:[0,0.9,z+0.18],color:0x352e27,layer:T.METAL,col:'none'});
  for(const side of [-1,1])g.box(0.38,1.3,0.73,{at:[side*1.35,0.65,z],color:ASHLAR,layer:T.BRICK,col:'none'});
  g.box(1.64,0.71,0.08,{at:[0,0.46,z+0.31],color:0xfc872f,emit:1.75,col:'none'});
  for(let i=0;i<6;i++)g.box(0.075,0.91,0.12,{at:[-0.76+i*0.30,0.53,z+0.36],color:IRON,layer:T.METAL,col:'none'});
  return [0,h+1,0];
}
/** Slag ladle on a rail bogie, tipped slightly, glowing inside. */
/** A slag ladle on its car. Returns true when this one stands cold: it lights nothing. */
export function ladleCar(g: Geo, r: Rng): boolean {
  g.box(3.0, 0.3, 1.9, { at: [0, 0.55, 0], color: DARK, layer: T.METAL, col: 'none' });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.cyl(0.38, 0.38, 0.16, 10, { at: [sx * 1.0, 0.38, sz * 0.95], rot: [Math.PI / 2, 0, 0], color: 0x30343a, layer: T.METAL, col: 'none' });
  const tilt = r.range(-0.25, 0.25);
  // No two pots in a works are in the same state. From the tilt's own dice (so nothing built after a ladle moves):
  // its size, whether it stands cold with a dead crust or hot, and whether it is tipped over to pour.
  const v = new Rng(Math.floor((tilt + 2) * 7.3e4));
  const state = v.next(), cold = state < 0.3, tipped = state > 0.84;
  const sy = v.range(0.82, 1.18), sr = v.range(0.9, 1.07), heat = cold ? 0.12 : 1;
  g.push().translate(0, 1.7 + (sy - 1) * 0.95, 0).rotateZ(tilt + (tipped ? Math.sign(tilt || 1) * 0.38 : 0)).scale(sr, sy, sr);
  // a cast pot is not one dark cone: the shell under the rim is at a dull red heat from what it holds, its foot
  // takes the glow off the floor it lights, two hoops bind it, it hangs on trunnions, and slag that has slopped
  // over the lip has run down the side and frozen there, still bright where it left the rim
  g.cyl(1.01, 0.9, 0.6, 16, { at: [0, -0.65, 0], color: cold ? 0x45392f : 0x5b4034, layer: T.METAL, emit: 0.16 * heat, uvScale: 0.4, col: 'none', grad: 0.8 });
  g.cyl(1.14, 1.01, 0.7, 16, { at: [0, 0, 0], color: 0x3c3f45, layer: T.METAL, uvScale: 0.4, col: 'none' });
  g.cyl(1.25, 1.14, 0.6, 16, { at: [0, 0.65, 0], color: cold ? 0x4a3a33 : 0x6a3a2c, layer: T.METAL, emit: 0.3 * heat, uvScale: 0.4, col: 'none' });
  for (const [y, rr] of [[-0.35, 1.01], [0.35, 1.14]] as const) g.cyl(rr + 0.05, rr + 0.045, 0.13, 16, { at: [0, y, 0], color: 0x2c2e33, layer: T.METAL, col: 'none' });
  for (const sz of [-1, 1]) {
    g.cyl(0.2, 0.2, 0.5, 10, { at: [0, 0.12, sz * 1.22], rot: [Math.PI / 2, 0, 0], color: 0x2c2e33, layer: T.METAL, col: 'none' });
    g.box(0.62, 0.5, 0.08, { at: [0, 0.12, sz * 1.1], color: 0x33363b, layer: T.METAL, col: 'none' });
  }
  // (its own dice, cast from the tilt, so nothing built after a ladle moves)
  const q = new Rng(Math.floor((tilt + 1) * 1e5));
  for (let i = q.int(2, 3); i > 0; i--) {
    const a = q.range(0, TAU), w = q.range(0.16, 0.3), l = q.range(0.35, 0.8), c = Math.cos(a), sn = Math.sin(a);
    g.box(0.1, 0.34, w, { at: [c * 1.235, 0.8, sn * 1.235], rot: [0, -a, 0], color: cold ? 0x3d2f29 : 0xff7a1a, emit: cold ? 0 : 1.7, col: 'none' });
    g.box(0.1, l, w * 0.8, { at: [c * 1.19, 0.63 - l / 2, sn * 1.19], rot: [0, -a, 0], color: cold ? 0x33292a : 0x7a3418, emit: cold ? 0 : 0.55, col: 'none' });
  }
  g.cyl(1.32, 1.32, 0.18, 16, { at: [0, 0.9, 0], color: PAL.slateDark, layer: T.METAL, col: 'none' });
  g.cyl(1.12, 1.12, 0.06, 16, { at: [0, 0.94, 0], color: cold ? 0x2c2725 : 0xff7a1a, emit: cold ? 0 : 2.4, layer: cold ? T.ROCK : undefined, col: 'none' });
  // a lip that has poured a thousand heats is not a clean ring: slag has frozen on it in a low crust, no two pots alike
  for (let i = q.int(9, 14); i > 0; i--) {
    const a = q.range(0, TAU), k = q.range(0.07, 0.15), rr = 1.25 + q.range(-0.07, 0.05);
    g.box(k * q.range(1.4, 2.6), k * 0.6, k * q.range(0.9, 1.5), { at: [Math.cos(a) * rr, 0.985 + k * 0.2, Math.sin(a) * rr], rot: [q.range(-0.25, 0.25), -a + q.range(-0.6, 0.6), q.range(-0.25, 0.25)],
      color: q.pick([0x2b2624, 0x39312c, 0x1f1c1b, 0x4a3024]), layer: T.ROCK, col: 'none', jit: 0.3 });
  }
  g.pop();
  for (const sz of [-1, 1]) g.box(0.3, 1.5, 0.2, { at: [0, 1.3, sz * 1.35 * Math.max(1, sr)], color: PAL.orangeDeep, layer: T.METAL, col: 'none' });
  g.colBox(3, 2.6, 2.6, { at: [0, 1.3, 0] });
  return cold;
}
/** Stack of cast ingots, a few still glowing. */
export function ingots(g: Geo, r: Rng, n = 3) {
  for (let l = 0; l < n; l++) for (let i = 0; i < n - l; i++) for (let j = 0; j < 2; j++) {
    const hot = l === n - 1 && r.chance(0.6);
    g.box(0.36, 0.2, 0.86, { at: [(i - (n - l - 1) / 2) * 0.42, 0.1 + l * 0.21, (j - 0.5) * 0.9], rot: [0, r.range(-0.05, 0.05), 0], color: hot ? 0xff8a3a : 0x6a6e76, layer: hot ? T.FLAT : T.METAL, emit: hot ? 1.1 : 0, col: 'none', jit: 0.08 });
  }
  g.colBox(n * 0.42, n * 0.21, 1.8, { at: [0, n * 0.105, 0] });
}
/** Dark slag heap with ember flecks. */
export function slagHeap(g: Geo, r: Rng, s = 1) {
  g.ico(1.6 * s, 1, { at: [0, 0.2 * s, 0], scale: [1.2, 0.7, 1], lump: 0.32, seed: r.int(0, 7), color: 0x2e2c30, layer: T.ROCK, uvScale: 0.4, flat: true, col: s > 0.9, grad: 0.6 });
  for (let i = 0; i < 4; i++) { const a = r.range(0, TAU), d = r.range(0.5, 1.3) * s; g.box(0.14, 0.08, 0.2, { at: [Math.cos(a) * d, 0.55 * s + r.range(0, 0.4) * s * (1 - d / (1.6 * s)), Math.sin(a) * d], rot: [r.range(0, 1), r.range(0, 3), 0], color: 0xff6a14, emit: 1.8, col: 'none' }); }
}
/** Open trough carrying molten slag (static glow). Runs along X. */
export function slagChannel(g: Geo, len: number) {
  g.box(len, 0.5, 1.5, { at: [0, 0.2, 0], color: 0x3a3b40, layer: T.CONCRETE, uvScale: 0.3, col: 'none', grad: 0.7 });
  g.box(len, 0.06, 0.9, { at: [0, 0.44, 0], color: 0xff6a14, emit: 2.1, col: 'none' });
  for (const sz of [-1, 1]) g.box(len, 0.16, 0.2, { at: [0, 0.5, sz * 0.62], color: PAL.slateDark, layer: T.METAL, col: 'none' });
  g.colBox(len, 0.6, 1.5, { at: [0, 0.3, 0] });
}
/** Three pipes on trestles. Runs along X. */
export function pipeRack(g: Geo, len: number, h = 3.2, glow?: number) {
  const n = Math.max(1, Math.round(len / 5));
  for (let i = 0; i <= n; i++) {
    const x = -len / 2 + (i / n) * len;
    for (const sz of [-0.7, 0.7]) g.box(0.14, h, 0.14, { at: [x, h / 2, sz], color: PAL.orangeDeep, layer: T.METAL, col: 'none', grad: 0.7 });
    g.box(0.16, 0.16, 1.7, { at: [x, h, 0], color: PAL.orangeDeep, layer: T.METAL, col: 'none' });
    g.colCyl(0.2, h, { at: [x, h / 2, 0.7] });
  }
  const cs = [0x8a939e, 0x6a727c, 0xb07a45];
  for (let k = 0; k < 3; k++) {
    const r = 0.2 + (k === 1 ? 0.08 : 0);
    g.cyl(r, r, len, 8, { at: [0, h + 0.1 + r, -0.5 + k * 0.5], rot: [0, 0, Math.PI / 2], color: cs[k], layer: T.METAL, uvScale: 0.5, col: 'none' });
    for (let i = 0; i <= n; i++) g.cyl(r * 1.3, r * 1.3, 0.12, 8, { at: [-len / 2 + (i / n) * len + 0.5, h + 0.1 + r, -0.5 + k * 0.5], rot: [0, 0, Math.PI / 2], color: PAL.slateDark, layer: T.METAL, col: 'none' });
  }
  if (glow) g.box(len, 0.07, 0.07, { at: [0, h + 0.75, 0], color: glow, emit: 1.6, col: 'none' });
}
/** Riveted steel wall section with a firing slit. len along X. */
export function rivetWall(g: Geo, r: Rng, len = 7, h = 3.2) {
  g.box(len, h, 0.35, { at: [0, h / 2, 0], color: 0x6e7781, layer: T.PLATE, uvScale: 0.35, col: true, grad: 0.65, jit: 0.05 });
  const n = Math.max(2, Math.round(len / 1.8));
  for (let i = 0; i <= n; i++) {
    const x = -len / 2 + (i / n) * len;
    g.box(0.22, h + 0.2, 0.5, { at: [x, (h + 0.2) / 2, 0], color: PAL.slateDark, layer: T.METAL, col: 'none', grad: 0.7 });
    for (let k = 0; k < 2; k++) for (const sz of [-1, 1]) g.box(0.12, 0.12, 0.06, { at: [x, 0.5 + k * (h - 1.0), sz * 0.27], color: 0xc9973a, layer: T.METAL, col: 'none' });
  }
  g.box(len, 0.2, 0.45, { at: [0, h + 0.1, 0], color: PAL.orange, layer: T.STRIPE, uv: 'world', uvScale: 0.5, col: 'none' });
  // slit + scorch
  g.box(1.4, 0.3, 0.4, { at: [r.range(-len * 0.25, len * 0.25), h * 0.55, 0], color: 0x0e0f11, col: 'none' });
  g.box(1.1, 0.9, 0.37, { at: [r.range(-len * 0.3, len * 0.3), h * 0.3, 0], color: 0x2a2623, col: 'none' });
  // buttress
  for (const sx of [-1, 1]) g.box(0.25, h * 0.9, 1.6, { at: [sx * len * 0.3, h * 0.36, -0.75], rot: [0.5, 0, 0], color: PAL.slateDark, layer: T.METAL, col: 'none' });
}
/** Curved sandbag emplacement, open toward -Z. */
export function sandbags(g: Geo, r: Rng, w = 4, rows = 3) {
  const n = Math.round(w / 0.62);
  for (let l = 0; l < rows; l++) for (let i = 0; i < n - (l % 2); i++) {
    const t = (i + (l % 2) * 0.5) / (n - 1) - 0.5, a = t * 1.7;
    g.ico(0.36, 0, { at: [Math.sin(a) * w * 0.6, 0.16 + l * 0.27, Math.cos(a) * w * 0.42 - w * 0.2], rot: [0, a + r.range(-0.15, 0.15), 0], scale: [1.0, 0.44, 0.62], color: cols(r, [0xbfae84, 0xa8996f, 0xcbb98f]), layer: T.CANVAS, uvScale: 2, col: 'none', grad: 0.75 });
  }
  g.colBox(w * 1.1, rows * 0.27, 0.7, { at: [0, rows * 0.135, w * 0.2] });
}
/** Heap of spent rivets with a few bright ones. */
export function rivetPile(g: Geo, r: Rng, s = 1) {
  g.cone(1.1 * s, 0.6 * s, 9, { at: [0, 0.3 * s, 0], color: 0x767d86, layer: T.GRAVEL, uvScale: 0.9, col: 'none', grad: 0.7 });
  for (let i = 0; i < 9; i++) { const a = r.range(0, TAU), d = r.range(0.2, 1.4) * s; g.cyl(0.045, 0.03, 0.14, 4, { at: [Math.cos(a) * d, Math.max(0.03, 0.55 * s * (1 - d / (1.1 * s))) + 0.03, Math.sin(a) * d], rot: [r.range(0, 3), 0, r.range(0, 3)], color: r.chance(0.3) ? 0xc9973a : 0x9aa4ae, layer: T.METAL, col: 'none' }); }
}
/** Ribs of a half-built hull on a slipway. Length along X; returns nothing, draws ~len x 9 m. */
export function hullFrame(g: Geo, _r: Rng, len = 30, ribs = 9, plated = 0.45) {
  const W=4.6, H=7.5;
  g.box(len+4,0.5,2.4,{at:[0,0.25,0],color:ASHLAR,layer:T.BRICK,col:true});
  for(let i=0;i<6;i++)g.box(0.64,1.1,7.5,{at:[-len/2+(i+0.5)*len/6,0.55,0],color:OAK,layer:T.TIMBER,col:'none'});
  g.box(len,0.7,0.63,{at:[0,1.35,0],color:IRON,layer:T.METAL,col:'none'});
  const strakes=[0,0.18,0.37,0.6,0.81,1];
  type P=[number,number,number];
  const point=(t:number,k:number,side:number):P=>{
    const beam=W*(0.07+0.93*Math.pow(Math.sin(t*Math.PI),0.68));
    const sheer=H*(0.82+0.18*Math.pow(2*t-1,2));
    return [len*(t-0.5)+1.05*(2*t-1)*k,1.43+sheer*k,side*beam*Math.sin(Math.pow(k,0.68)*1.66)];
  };
  const raw=new Raw(g);
  for(let i=0;i<ribs;i++){
    const t=i/(ribs-1), next=(i+1)/(ribs-1);
    for(const side of [-1,1]){
      const pts=strakes.map(k=>point(t,k,side));
      g.tube(pts,0.19,7,{curve:false,div:6,color:0x665344,layer:T.TIMBER,col:'none'});
      if(i===ribs-1)continue;
      for(const k of [0.37,0.81,1])g.tube([point(t,k,side),point(next,k,side)],k===1?0.145:0.087,6,{curve:false,div:1,color:k===1?OAK:IRON,layer:k===1?T.TIMBER:T.METAL,col:'none'});
      if(t>=plated)continue;
      for(let j=0;j<strakes.length-1;j++){
        const k=strakes[j]+0.009,u=strakes[j+1],corners=[point(t,k,side),point(next,k,side),point(next,u,side),point(t,u,side)];
        for(const p of corners)p[2]+=side*0.12;
        if(side<0)corners.reverse();
        raw.mat((i+j)%2?0x656a62:0x747770,T.PLATE);
        raw.flatQuad(corners[0],corners[1],corners[2],corners[3],0.61);
        raw.flatQuad(corners[3],corners[2],corners[1],corners[0],0.61,0.72);
      }
    }
    if(i%2===0)g.tube([point(t,0.81,-1),point(t,0.81,1)],0.11,6,{curve:false,div:1,color:OAK,layer:T.TIMBER,col:'none'});
  }
  g.colBox(len,6,W*2,{at:[0,4.4,0]});
}
/** Flat rail wagon carrying steel plate. Along X. */
export function flatcar(g: Geo, r: Rng) {
  g.box(7, 0.3, 2.4, { at: [0, 0.95, 0], color: 0x5a3a2c, layer: T.METAL, uvScale: 0.4, col: 'none' });
  for (const sx of [-2.4, 2.4]) for (const sz of [-1, 1]) g.cyl(0.42, 0.42, 0.16, 10, { at: [sx, 0.42, sz * 1.0], rot: [Math.PI / 2, 0, 0], color: 0x30343a, layer: T.METAL, col: 'none' });
  const n = r.int(2, 5);
  for (let i = 0; i < n; i++) g.box(5.6 - i * 0.3, 0.1, 2.0, { at: [r.range(-0.2, 0.2), 1.16 + i * 0.11, 0], rot: [0, r.range(-0.03, 0.03), 0], color: i % 2 ? 0x7b848e : 0x6e7781, layer: T.PLATE, uvScale: 0.3, col: 'none' });
  for (const sx of [-3.2, 3.2]) g.box(0.2, 1.0, 0.2, { at: [sx, 1.5, 0], color: PAL.orangeDeep, layer: T.METAL, col: 'none' });
  g.colBox(7, 1.7, 2.4, { at: [0, 0.85, 0] });
}
/** Straight length of rail track along X. */
export function rails(g: Geo, len: number) {
  for (const sz of [-0.72, 0.72]) g.box(len, 0.14, 0.1, { at: [0, 0.16, sz], color: 0x8a939e, layer: T.METAL, uvScale: 0.6, col: 'none' });
  const n = Math.round(len / 0.9);
  for (let i = 0; i < n; i++) g.box(0.22, 0.1, 2.1, { at: [-len / 2 + (i + 0.5) * (len / n), 0.06, 0], color: 0x5a4632, layer: T.PLANKS, col: 'none', jit: 0.12 });
}
/** A high-voltage bushing with overlapping porcelain sheds and a copper grading ring. */
export function teslaPylon(g: Geo, h = 9, s = 1): [number, number, number] {
  g.cylUp(1.0*s,1.3*s,0.8,8,{color:ASHLAR,layer:T.BRICK,col:true,grad:0.74});
  g.cylUp(0.38*s,0.67*s,h-0.8,12,{at:[0,0.8,0],color:0x77523c,layer:T.METAL,col:'none'});
  const n=Math.max(4,Math.floor((h-2)/(0.63*s)));
  for(let i=0;i<n;i++){
    const t=i/n, y=1.24+t*(h-1.72), radius=(0.92-0.38*t)*s;
    g.cylUp(radius*0.95,radius*0.64,0.09*s,12,{at:[0,y,0],color:0x96958a,layer:T.TILE,col:'none'});
    g.cylUp(radius*0.53,radius,0.29*s,12,{at:[0,y+0.08*s,0],color:i%5===0?0xb5ac98:0xc8bea5,layer:T.TILE,col:'none'});
  }
  g.torus(s,0.16*s,8,20,{at:[0,h,0],rot:[Math.PI/2,0,0],color:BRASS,layer:T.BRASS,col:'none'});
  for(let i=0;i<3;i++){
    const a=i*TAU/3;
    g.tube([[0,h-0.45*s,0],[Math.cos(a)*s,h,Math.sin(a)*s]],0.08*s,5,{color:VERDIGRIS,layer:T.METAL,curve:false,div:1,col:'none'});
  }
  g.cylUp(0.17*s,0.29*s,0.69*s,8,{at:[0,h-0.25*s,0],color:BRASS,layer:T.BRASS,col:'none'});
  g.sphere(0.18*s,8,6,{at:[0,h+0.5*s,0],color:0xa2c1b9,emit:0.44,col:'none'});
  return [0,h+0.5*s,0];
}
/** Row of capacitor cans on a skid with a bus bar. Along X. */
export function capacitorBank(g: Geo, n = 5) {
  const len = n * 1.15;
  g.box(len + 0.5, 0.3, 1.5, { at: [0, 0.15, 0], color: PAL.slateDark, layer: T.METAL, col: 'none' });
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + (i + 0.5) * 1.15;
    g.cyl(0.4, 0.46, 2.1, 8, { at: [x, 1.35, 0], color: 0x5f7389, layer: T.METAL, uvScale: 0.5, col: 'none', grad: 0.75 });
    g.cyl(0.47, 0.47, 0.14, 8, { at: [x, 1.25, 0], color: VERDIGRIS, layer:T.METAL, col: 'none' });
    g.cyl(0.07, 0.07, 0.4, 5, { at: [x, 2.6, 0], color: 0xd8e8f2, col: 'none' });
  }
  g.box(len, 0.08, 0.08, { at: [0, 2.82, 0], color: 0xc9973a, layer: T.METAL, col: 'none' });
  g.colBox(len + 0.5, 2.6, 1.5, { at: [0, 1.3, 0] });
}
/** Fenced transformer block with insulators and humming status panels. ~7 x 5 m. */
export function substation(g: Geo, r: Rng) {
  g.box(7.4, 0.3, 5.4, { at: [0, 0.15, 0], color: PAL.concrete, layer: T.CONCRETE, uvScale: 0.25, col: 'none' });
  for (const sx of [-1.8, 1.8]) {
    g.box(2.6, 2.6, 2.2, { at: [sx, 1.6, 0], color: 0x55687c, layer: T.PANEL, uvScale: 0.35, col: true, grad: 0.7 });
    for (let i = 0; i < 6; i++) g.box(0.08, 2.0, 2.5, { at: [sx - 1.1 + i * 0.44, 1.6, 0], color: 0x43556a, layer: T.METAL, col: 'none' });
    for (const sz of [-0.6, 0, 0.6]) {
      for (let k = 0; k < 3; k++) g.cyl(0.18 - k * 0.03, 0.2 - k * 0.03, 0.2, 7, { at: [sx, 3.05 + k * 0.24, sz], color: k % 2 ? 0xd8e8f2 : 0x8a5a3c, col: 'none' });
      g.sphere(0.09, 5, 4, { at: [sx, 3.75, sz], color: BRASS, layer:T.BRASS, col: 'none' });
    }
    g.box(0.8, 0.5, 0.06, { at: [sx, 1.7, 1.14], color: r.chance(0.5) ? PAL.cyan : PAL.amber, emit: 1.5, col: 'none' });
  }
  g.box(0.1, 0.1, 3.4, { at: [0, 3.7, 0], rot: [0, Math.PI / 2, 0], color: 0xc9973a, layer: T.METAL, col: 'none' });
  // chain-link fence (visual)
  for (const [x, z, w, d] of [[0, 2.7, 7.4, 0.06], [0, -2.7, 7.4, 0.06], [3.7, 0, 0.06, 5.4], [-3.7, 0, 0.06, 5.4]] as const) {
    g.box(w, 1.9, d, { at: [x, 1.25, z], color: 0x8a939e, layer: T.GRATE, uvScale: 1.4, col: 'none' });
    g.box(w + 0.06, 0.08, d + 0.06, { at: [x, 2.22, z], color: PAL.orange, col: 'none' });
  }
  g.box(0.9, 0.6, 0.05, { at: [0, 1.5, 2.75], color: PAL.yellow, layer: T.STRIPE, uv: 'fit', col: 'none' });
  g.colBox(7.4, 2.4, 5.4, { at: [0, 1.2, 0] });
}
/** Container with one end open and the doors swung wide: you can walk inside. Open end toward +Z. */
export function openContainer(g: Geo, len = 6, color: number = PAL.slate) {
  const w = 2.4, h = 2.6, t = 0.1;
  g.box(w, t, len, { at: [0, 0.05, 0], color: 0x6a5338, layer: T.PLANKS, uvScale: 0.6, col: true });
  g.box(w, t, len, { at: [0, h - 0.05, 0], color, layer: T.METAL, uvScale: 0.4, col: true });
  for (const sx of [-1, 1]) {
    g.box(t, h, len, { at: [sx * (w / 2 - 0.05), h / 2, 0], color, layer: T.METAL, uvScale: 0.4, col: true, grad: 0.72 });
    const n = Math.round(len / 0.75);
    for (let i = 0; i < n; i++) g.box(0.07, h - 0.36, 0.2, { at: [sx * (w / 2 + 0.02), h / 2, -len / 2 + (i + 0.5) * (len / n)], color, layer: T.METAL, col: 'none', jit: 0.07 });
    for (const sz of [-1, 1]) g.box(0.16, h, 0.16, { at: [sx * (w / 2), h / 2, sz * (len / 2)], color: DARK, layer: T.METAL, col: 'none' });
    // door leaf, swung open
    g.box(1.15, h - 0.2, 0.07, { at: [sx * (w / 2 + 0.5), h / 2, len / 2 + 0.36], rot: [0, sx * -0.75, 0], color, layer: T.METAL, uvScale: 0.4, col: 'none' });
  }
  g.box(w, h, t, { at: [0, h / 2, -len / 2 + 0.05], color, layer: T.METAL, uvScale: 0.4, col: true });
  g.box(w + 0.1, 0.14, 0.14, { at: [0, h - 0.06, len / 2], color: DARK, layer: T.METAL, col: 'none' });
}
/** `n` crates stacked into a column w x h x d standing on `at`, with the one box collider the column always had. */
function crateColumn(g: Geo, w: number, h: number, d: number, n: number, o: { at: [number, number, number]; ry?: number; color?: number; alt?: boolean }) {
  const [x, y, z] = o.at, ry = o.ry ?? 0, ch = h / n;
  let ok = true;
  for (let k = 0; k < n && ok; k++) ok = crateBox(g, w, ch, d, { at: [x, y + k * ch, z], ry, color: o.color, alt: o.alt ? k % 2 === 0 : k % 2 === 1 });
  if (ok) g.colBox(w, h, d, { at: [x, y + h / 2, z], rot: [0, ry, 0] });
  else g.box(w, h, d, { at: [x, y + h / 2, z], rot: [0, ry, 0], color: o.color ?? PAL.crate, layer: o.alt ? T.CRATE2 : T.CRATE, uvScale: 0.9, col: true, grad: 0.8 });
}
/** Crate staircase rising along +X to topH (each step ~0.9 m). */
export function crateSteps(g: Geo, r: Rng, topH: number, w = 1.2) {
  const n = Math.max(1, Math.round(topH / 0.9)), sh = topH / n;
  for (let i = 0; i < n; i++) {
    const hh = sh * (i + 1);
    crateColumn(g, 1.1, hh, w, i + 1, { at: [i * 1.1, 0, 0], ry: r.range(-0.04, 0.04), color: r.pick([PAL.crate, 0xb98548, 0xd6a66a]), alt: i % 2 === 0 });
  }
}

/** Cheap oil drum (the shared barrel prop is far heavier than a background prop should be). */
export function drum(g: Geo, color = 0x9a6a3c, o: { x?: number; z?: number; y?: number; lying?: boolean } = {}) {
  const x = o.x ?? 0, z = o.z ?? 0, y = o.y ?? 0;
  if (o.lying) {
    g.cyl(0.4, 0.4, 1.0, 8, { at: [x, y + 0.4, z], rot: [0, 0, Math.PI / 2], color, layer: T.METAL, uvScale: 0.6, col: 'none', grad: 0.8 });
    for (const sx of [-0.25, 0.25]) g.cyl(0.42, 0.42, 0.07, 8, { at: [x + sx, y + 0.4, z], rot: [0, 0, Math.PI / 2], color: DARK, col: 'none' });
    g.colBox(1, 0.8, 0.8, { at: [x, y + 0.4, z] });
  } else {
    g.cyl(0.4, 0.4, 1.0, 8, { at: [x, y + 0.5, z], color, layer: T.METAL, uvScale: 0.6, col: 'none', grad: 0.8 });
    for (const sy of [0.28, 0.74]) g.cyl(0.42, 0.42, 0.07, 8, { at: [x, y + sy, z], color: DARK, col: 'none' });
    g.colCyl(0.42, 1, { at: [x, y + 0.5, z] });
  }
}

/** Most reserved lots are far from the proposed footprint. Keep the exact
 * distance comparison near the edge so shared placements remain identical. */
function inside(dx: number, dz: number, radius: number) {
  return Math.abs(dx) < radius && Math.abs(dz) < radius && Math.hypot(dx, dz) < radius;
}
