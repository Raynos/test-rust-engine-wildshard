/**
 * Floating island generator: an irregular grassy top, a turf fringe hanging
 * over a cliff band, and a long rocky keel tapering into the sky below.
 * The same height function drives the mesh, prop placement and spawn points.
 */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { fbm2, noise2, ridge2, smoothstep, clamp } from '../util/noise.ts';
import { Rng } from '../util/rng.ts';
import { Geology, bakeIslandColours } from './geology.ts';
import { remnant } from './remnant.ts';
import { roads } from './trails/routes.ts';
import { turf } from './banks.ts';
import { cutCliffs } from './scarps.ts';
import { walkUp } from './windfall/footpath.ts';
import { signalCut, stringBed } from './heights/approach.ts';

export type Biome =
  | 'meadow'
  | 'village'
  | 'forest'
  | 'farm'
  | 'lake'
  | 'orchard'
  | 'ruin'
  | 'underglow'
  | 'mushroom'
  | 'heights'
  | 'shrine'
  | 'crag'
  | 'storm'
  | 'pirate';

export type Tier = 'low' | 'road' | 'high' | 'crown';

export interface IslandDef {
  id: string;
  name?: string;
  x: number;
  /** Height of the grass at the rim. */
  y: number;
  z: number;
  /** Mean radius in metres. */
  r: number;
  seed: number;
  biome: Biome;
  tier: Tier;
  elong?: number;
  rot?: number;
  /** Hill amplitude in metres. */
  hill?: number;
  /** Keel depth below the cliff band. */
  depth?: number;
  cliff?: number;
  /** Coastline irregularity 0..1. */
  rough?: number;
  /** Radius (m) of a shaft through the middle. */
  hole?: number;
  /** 0..1: stepped rock terraces. */
  terrace?: number;
  /** Flattened pads in local coords (for buildings, arenas). */
  pads?: { x: number; z: number; r: number; h?: number }[];
  /** Depressions (ponds, lakes). */
  ponds?: { x: number; z: number; r: number; depth: number }[];
  /** Extra hills. */
  mounds?: { x: number; z: number; r: number; h: number }[];
  /** Dirt paths as polylines in local coords. */
  paths?: { pts: [number, number][]; w: number }[];
  /** No procedural flora/props (hand-dressed or arena). */
  bare?: boolean;
  /** Free-form tags for dressing and gameplay. */
  tags?: string[];
}

export interface BiomePalette {
  grass: number;
  grass2: number;
  rock: number;
  rock2: number;
  dirt: number;
  under: number;
}

export const BIOME_PAL: Record<Biome, BiomePalette> = {
  meadow: { grass: 0x378c47, grass2: 0xbdd04d, rock: 0xf4e3c7, rock2: 0xc5a08c, dirt: 0xe2d2b4, under: 0xb28776 },
  village: { grass: 0x7bad41, grass2: 0xe3c05d, rock: 0xf9d598, rock2: 0xb47356, dirt: 0xe2d2b4, under: 0xa76555 },
  forest: { grass: 0x1d6548, grass2: 0x88a73c, rock: 0xded8aa, rock2: 0x978661, dirt: 0xcdbd9e, under: 0x666654 },
  farm: { grass: 0xc99332, grass2: 0xfbd05b, rock: 0xffe5a2, rock2: 0xc48c54, dirt: 0xe2d2b4, under: 0xc78855 },
  lake: { grass: 0x227964, grass2: 0x74c486, rock: 0xfff4da, rock2: 0xb4cbc1, dirt: 0xdccdb2, under: 0x88b8ae },
  orchard: { grass: 0x909845, grass2: 0xfba46d, rock: 0xffd6ae, rock2: 0xd5826b, dirt: 0xe2d2b4, under: 0xc9776d },
  ruin: { grass: 0x617b4c, grass2: 0xbbbc63, rock: 0xf9f1da, rock2: 0xb9ac94, dirt: 0xe0d2b8, under: 0x938474 },
  underglow: { grass: 0x876385, grass2: 0xe18c6e, rock: 0xd4c4cc, rock2: 0x977e97, dirt: 0xae9a8c, under: 0x75627e },
  mushroom: { grass: 0x964066, grass2: 0xfa9e68, rock: 0xe3b1b5, rock2: 0xb46a80, dirt: 0xb4a090, under: 0x854f78 },
  heights: { grass: 0xbbad76, grass2: 0xf6e491, rock: 0xffefc5, rock2: 0xd4b78d, dirt: 0xe2d0b0, under: 0xd69467 },
  shrine: { grass: 0xf29741, grass2: 0xffc85c, rock: 0xfff3cb, rock2: 0xebc595, dirt: 0xe8dabc, under: 0xb27564 },
  crag: { grass: 0x765e69, grass2: 0xc7a467, rock: 0xf8ede0, rock2: 0xac998e, dirt: 0xd6c4a6, under: 0x746682 },
  storm: { grass: 0x67657a, grass2: 0xa8978d, rock: 0xd0c3d8, rock2: 0x8f80a2, dirt: 0xbcb0b0, under: 0x695586 },
  pirate: { grass: 0x866e42, grass2: 0xc19153, rock: 0xdbbc99, rock2: 0xa47961, dirt: 0xc8b698, under: 0x76565f },
};

const TAU = Math.PI * 2;

export class Island {
  readonly def: IslandDef;
  readonly pal: BiomePalette;
  readonly center: Vector3;
  private lobes: { k: number; a: number; p: number }[] = [];
  private cosR: number;
  private sinR: number;
  private readonly heightFrequency: number;
  readonly elong: number;
  readonly hill: number;
  readonly cliffH: number;
  readonly depth: number;
  readonly rough: number;
  /** Keel character: profile exponents, spike strength, tip offset. */
  private keel = { p1: 1.7, p2: 0.72, spikes: 0.42, freq: 0.045, ox: 0, oz: 0, ledge: 0, ledgePh: 0 };
  /** Lowest point of the keel (world y). */
  bottomY = 0;
  /** Highest point of the ground (world y). */
  topMaxY = 0;
  geometry!: BufferGeometry;
  colliderVerts!: Float32Array;
  colliderIndices!: Uint32Array;
  /** The first row is the cliff lip. Follow these triangles for dressing. */
  flank!: { rings:number[]; segments:number; foot:number };
  private bands?: { full:number; light:number; body:number };
  detail(q:0|1|2):void {
    if(!this.bands)return;
    const { full, light, body }=this.bands;
    this.geometry.setDrawRange(q?full:0,body+(q===0?full:q===1?light:0));
  }

  constructor(def: IslandDef) {
    this.def = def;
    this.pal = BIOME_PAL[def.biome];
    this.heightFrequency = 0.9 / Math.sqrt(Math.max(8, def.r));
    this.center = new Vector3(def.x, def.y, def.z);
    const rng = new Rng(def.seed * 7919 + 13);
    const rot = def.rot ?? rng.range(0, Math.PI);
    this.cosR = Math.cos(rot);
    this.sinR = Math.sin(rot);
    this.elong = def.elong ?? rng.range(1, 1.35);
    this.rough = def.rough ?? rng.range(0.45, 0.9);
    this.hill = def.hill ?? Math.min(7, 1 + def.r * rng.range(0.03, 0.09));
    this.cliffH = def.cliff ?? 2.5 + def.r * rng.range(0.12, 0.22);
    this.depth = def.depth ?? def.r * rng.range(0.85, 1.45) + 4;
    const style = rng.next();
    const kl = this.keel;
    if (style < 0.3) {
      // broad bowl bristling with stalactites
      kl.p1 = rng.range(2.2, 3.2); kl.p2 = rng.range(0.45, 0.6); kl.spikes = rng.range(0.55, 0.85); kl.freq = rng.range(0.05, 0.085);
    } else if (style < 0.6) {
      // long needle
      kl.p1 = rng.range(0.9, 1.3); kl.p2 = rng.range(0.9, 1.3); kl.spikes = rng.range(0.15, 0.35); kl.freq = rng.range(0.03, 0.05);
    } else {
      kl.p1 = rng.range(1.4, 2.1); kl.p2 = rng.range(0.6, 0.85); kl.spikes = rng.range(0.3, 0.6); kl.freq = rng.range(0.035, 0.06);
    }
    const oa = rng.range(0, TAU);
    const om = def.hole ? 0 : def.r * rng.range(0, 0.38);
    kl.ox = Math.cos(oa) * om; kl.oz = Math.sin(oa) * om;
    kl.ledge = rng.range(0, 0.09); kl.ledgePh = rng.range(0, TAU);
    for (let k = 2; k <= 6; k++) {
      this.lobes.push({ k, a: (this.rough * rng.range(0.1, 0.34)) / k, p: rng.range(0, TAU) });
    }
  }

  /** Rim radius (in unstretched space) at angle theta. */
  rimR(th: number): number {
    return this.radiusAt(th, Math.cos(th), Math.sin(th));
  }

  private radiusAt(th: number, cosine: number, sine: number): number {
    let s = 1;
    for (const l of this.lobes) s += l.a * Math.cos(l.k * th + l.p);
    s += this.rough * 0.045 * noise2(cosine * 3.1 + 5, sine * 3.1, this.def.seed);
    let radius=this.def.r * s;
    // The Orchard crossing exits from a cut under the rope bridge. The
    // playable rim, lip, hanging turf and bridge anchors all see the cut.
    if(this.def.id==='kitewick'||this.def.id==='orchard1'){
      const dx=cosine*this.elong*this.cosR-sine*this.sinR;
      const dz=cosine*this.elong*this.sinR+sine*this.cosR;
      if(this.def.id==='kitewick' && dx<-.51){
        const z=this.def.z+dz*radius;
        const falloff=1-smoothstep(6.3,17.8,Math.abs(z-10));
        radius-=falloff*Math.max(0,radius+53.9/dx);
      }else if(this.def.id==='orchard1' && dx>.31){
        const z=this.def.z+dz*radius;
        radius-=(1-smoothstep(1.4,5.7,Math.abs(z-1.5)))*Math.max(0,radius-3.82/dx);
      }
    }
    return radius;
  }

  private toUV(lx: number, lz: number): [number, number] {
    return [(lx * this.cosR + lz * this.sinR) / this.elong, -lx * this.sinR + lz * this.cosR];
  }

  /** 0 at the centre, 1 at the rim, >1 outside. Local coords. */
  r01(lx: number, lz: number): number {
    const [u, v] = this.toUV(lx, lz);
    const d = Math.hypot(u, v);
    if (d < 1e-6) return 0;
    return d / this.rimR(Math.atan2(v, u));
  }

  /** Ground height (world y) at local coords; meaningful for r01 <= 1. */
  heightLocal(lx: number, lz: number, r01 = this.r01(lx, lz)): number {
    const d = this.def;
    const s = d.seed;
    const inner = 1 - Math.min(1, r01 * r01);
    const f = this.heightFrequency;
    let h = this.hill * (fbm2(lx * f * 0.33 + s, lz * f * 0.33 - s, s, 4) * (0.45 + 0.75 * inner) + 0.38 * inner);
    h += fbm2(lx * 0.21, lz * 0.21, s + 5, 2) * 0.22;
    if (d.terrace) {
      const step = 2.2;
      const t = h / step;
      const q = Math.floor(t) + smoothstep(0.72, 0.95, t - Math.floor(t));
      h += (q * step - h) * d.terrace;
    }
    if (d.mounds) {
      for (const m of d.mounds) {
        const dd = Math.hypot(lx - m.x, lz - m.z) / m.r;
        if (dd < 1) h += m.h * (1 - smoothstep(0, 1, dd));
      }
    }
    if (d.pads) {
      for (const p of d.pads) {
        const dd = Math.hypot(lx - p.x, lz - p.z);
        const w = 1 - smoothstep(p.r * 0.85, p.r * 1.5, dd);
        if (w > 0) h += ((p.h ?? 0.6) - h) * w;
      }
    }
    if (d.ponds) {
      for (const p of d.ponds) {
        const dd = Math.hypot(lx - p.x, lz - p.z) / p.r;
        if (dd < 1.25) h -= p.depth * (1 - smoothstep(0.55, 1.25, dd));
      }
    }
    if(d.id==='windfall')h=walkUp(lx,lz,h);
    if(d.id==='galespine')h=stringBed(lx,lz,h);
    if(d.id==='crows_perch')h=signalCut(lx,lz,h);
    // rounded lip
    const lip = smoothstep(0.84, 1, r01);
    h -= lip * lip * (0.5 + d.r * 0.018);
    return d.y + h;
  }

  /** World-space ground height, or null if (x,z) is outside the island's top. */
  topY(wx: number, wz: number, margin = 0): number | null {
    const lx = wx - this.def.x;
    const lz = wz - this.def.z;
    const r = this.r01(lx, lz);
    if (r > 1 - margin) return null;
    if (this.def.hole && Math.hypot(lx, lz) < this.def.hole + margin * this.def.r) return null;
    return this.heightLocal(lx, lz, r);
  }

  /** Path mask in island coordinates. Seeded tree placement uses the original clearings. */
  pathMask(lx: number, lz: number, visible = false): number {
    const paths = visible ? roads[this.def.id] ?? this.def.paths : this.def.paths;
    if (!paths) return 0;
    const edge = noise2(lx * 0.4, lz * 0.4, 9) * 0.35;
    let best = 0;
    for (const p of paths) {
      for (let i = 0; i < p.pts.length - 1; i++) {
        const [ax, az] = p.pts[i];
        const [bx, bz] = p.pts[i + 1];
        const span = p.w + .36;
        if (lx < Math.min(ax,bx) - span || lx > Math.max(ax,bx) + span
          || lz < Math.min(az,bz) - span || lz > Math.max(az,bz) + span) continue;
        const dx = bx - ax;
        const dz = bz - az;
        const t = clamp(((lx - ax) * dx + (lz - az) * dz) / (dx * dx + dz * dz + 1e-6), 0, 1);
        const dist = Math.hypot(lx - (ax + dx * t), lz - (az + dz * t));
        const m = 1 - smoothstep(p.w * 0.45, p.w * 0.95, dist + edge);
        if (m > best) best = m;
      }
    }
    return best;
  }

  /** Sample a footprint for callers that filter candidates before finding their height. */
  randomFootprint(rng: Rng, maxR01: number, minR01 = 0): { lx: number; lz: number; r01: number } | null {
    for (let i = 0; i < 20; i++) {
      const th = rng.range(0, TAU);
      const rr = Math.sqrt(rng.range(minR01 * minR01, maxR01 * maxR01));
      const c = Math.cos(th), s = Math.sin(th);
      const R = this.radiusAt(th, c, s) * rr;
      const u = c * R;
      const v = s * R;
      const lx = u * this.elong * this.cosR - v * this.sinR;
      const lz = u * this.elong * this.sinR + v * this.cosR;
      if (this.def.hole && Math.hypot(lx, lz) < this.def.hole + 2.5) continue;
      return { lx, lz, r01: rr };
    }
    return null;
  }

  /** Uniformly-ish distributed point on the top, in world coords. */
  randomPoint(rng: Rng, maxR01 = 0.86, minR01 = 0): { x: number; y: number; z: number; r01: number } {
    const p = this.randomFootprint(rng, maxR01, minR01);
    if (!p) return { x: this.def.x, y: this.def.y, z: this.def.z, r01: 0 };
    return { x: this.def.x + p.lx, y: this.heightLocal(p.lx, p.lz, p.r01), z: this.def.z + p.lz, r01: p.r01 };
  }

  /** Point on the rim at angle `th` (unstretched space), scaled by `rr`. World coords. */
  pointAt(th: number, rr: number): { x: number; y: number; z: number } {
    const R = this.rimR(th) * rr;
    const u = Math.cos(th) * R;
    const v = Math.sin(th) * R;
    const lx = u * this.elong * this.cosR - v * this.sinR;
    const lz = u * this.elong * this.sinR + v * this.cosR;
    return { x: this.def.x + lx, y: this.heightLocal(lx, lz, rr), z: this.def.z + lz };
  }

  /** Angle parameter (unstretched space) pointing from the centre toward a world point. */
  angleTo(wx: number, wz: number): number {
    const [u, v] = this.toUV(wx - this.def.x, wz - this.def.z);
    return Math.atan2(v, u);
  }

  /** Normal of the top surface at a world point (finite differences). */
  normalAt(wx: number, wz: number, out: Vector3): Vector3 {
    const lx = wx - this.def.x;
    const lz = wz - this.def.z;
    const e = 0.6;
    const hx = this.heightLocal(lx + e, lz) - this.heightLocal(lx - e, lz);
    const hz = this.heightLocal(lx, lz + e) - this.heightLocal(lx, lz - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  }

  build(): void {
    const d = this.def;
    const s = d.seed;
    const small = d.r < 6 && !d.hole;
    const segs = d.id==='windfall'?160:d.id==='crows_perch'?92:clamp(Math.round((TAU * d.r) / 2.1), small ? 10 : 18, 132);
    const topRings = d.id==='windfall'?43:d.id==='crows_perch'?25:clamp(Math.round(d.r / 2.0), small ? 2 : 4, 34);
    const cliffRings = small ? 2 : d.hole ? 4 : clamp(Math.round(this.cliffH/.94), 5, 16);
    const underRings = d.hole ? clamp(Math.round(d.r / 3.2) + 3, 5, 16)
      : clamp(Math.ceil(this.depth/2.05), 10, 30);
    const hole01 = d.hole ? d.hole / d.r : 0;

    const P: number[] = [];
    const C: number[] = []; // tint, ao, depth
    const M: number[] = []; // packed rock, path, fringe
    const idx: number[] = [];
    const rows: { start: number; stitch: boolean }[] = [];
    const rimY: number[] = new Array(segs);

    const pushV = (x: number, y: number, z: number, tint: number, ao: number, rock: number, path: number, under: number, fringe: number) => {
      if(d.id==='kitewick' && x< -53.9 && y<251){
        const byPass=smoothstep(222,239,y)*(1-smoothstep(7.5,14.9,Math.abs(d.z+z-10)));
        x+=Math.max(0,-54.52-x)*byPass;
      }
      if(d.id==='orchard1' && x>3.8 && y<250.3){
        const byPass=smoothstep(232,241,y)*(1-smoothstep(1.4,5.1,Math.abs(d.z+z-2.3)));
        x-=Math.max(0,x-3.78)*byPass*smoothstep(250.38,249.81,y);
      }
      P.push(d.x + x, y, d.z + z);
      // Keep the three channels affected by weathering at full precision.
      // The others fit in one integer until we fill the GPU attributes.
      C.push(tint, ao, under);
      const rockMask = Math.round(clamp(rock, 0, 1) * 255);
      const pathMask = Math.round(clamp(path, 0, 1) * 255);
      const fringeMask = Math.round(clamp(fringe, 0, 1) * 255);
      M.push(rockMask | (pathMask << 8) | (fringeMask << 16));
      return P.length / 3 - 1;
    };
    const local = (cosine: number, sine: number, R: number): [number, number] => {
      const u = cosine * R;
      const v = sine * R;
      return [u * this.elong * this.cosR - v * this.sinR, u * this.elong * this.sinR + v * this.cosR];
    };

    // Each ring reuses the same radial columns. The turf fringe samples more angles below.
    const columns = Array.from({ length: segs }, (_, j) => {
      const th = (j / segs) * TAU;
      const cosine = Math.cos(th), sine = Math.sin(th);
      const rim = this.radiusAt(th, cosine, sine);
      const cliffHeight = this.cliffH * (0.75 + 0.5 * (0.5 + 0.5 * noise2(cosine * 1.7, sine * 1.7, s + 3)));
      return { th, cosine, sine, rim, cliffHeight };
    });

    let topMax = -Infinity;
    let bottom = Infinity;

    // ── top: centre (or shaft lip) out to the rim ──
    // The grass tufts in world.ts use this same patch field. Keep the
    // body of the sward in register, even on the wide crown of a hill.
    const grassTint = (x: number, z: number) => .5 + .5 * fbm2(x * .045 + s, z * .045, s + 40, 3);
    const worn = d.biome === 'crag' || d.biome === 'ruin' || d.biome === 'storm';
    const salt = d.id === 'goatfell' || d.biome === 'lake';
    const sheltered = d.biome === 'forest' || d.biome === 'mushroom' || d.biome === 'orchard';
    const reach = worn ? .26 : salt ? .18 : sheltered ? .065 : .103;
    let centerTop = -1;
    if (!hole01) {
      const h = this.heightLocal(0, 0, 0);
      centerTop = pushV(0, h, 0, grassTint(0, 0), 1, 0, this.pathMask(0, 0, true), 0, 0);
      topMax = Math.max(topMax, h);
    }
    for (let i = hole01 ? 0 : 1; i <= topRings; i++) {
      const t = i / topRings;
      const rr = hole01 ? hole01 + (1 - hole01) * Math.pow(t, 0.92) : Math.pow(t, 0.92);
      rows.push({ start: P.length / 3, stitch: i < topRings });
      for (let j = 0; j < segs; j++) {
        const { cosine, sine, rim } = columns[j];
        const [lx, lz] = local(cosine, sine, rim * rr);
        const h = this.heightLocal(lx, lz, rr);
        if (i === topRings) rimY[j] = h;
        topMax = Math.max(topMax, h);
        // slope -> exposed rock on steep ground
        const e = 0.9;
        const gx = this.heightLocal(lx + e, lz) - h;
        const gz = this.heightLocal(lx, lz + e) - h;
        const slope = Math.hypot(gx, gz) / e;
        let rock = smoothstep(0.75, 1.25, slope);
        rock = Math.max(rock, smoothstep(0.955, 1.0, rr) * 0.9);
        const tint = grassTint(lx, lz);
        const path = this.pathMask(lx, lz, true);
        // The high, exposed side of a ledge loses its soil first.
        // Let stone break through in tongues between drifts of turf.
        if (rr > 1 - reach && !small) {
          const seam = noise2(lx * .094 + s, lz * .094, s + 41);
          const outcrop = smoothstep(-.21, .55, seam + .41 * slope + .3 * (tint - .5));
          const edge = smoothstep(1 - reach, 1 - reach * .42, rr);
          rock = Math.max(rock, edge * outcrop * (1 - path));
        }
        const lipAo = 1 - smoothstep(0.9, 1, rr) * 0.12;
        pushV(lx, h, lz, tint, lipAo, rock, path, 0, 0);
      }
    }
    const rimRow = rows[rows.length - 1].start;

    let tip = -1;
    if (small) {
      tip = remnant(this, P, rimRow, segs, rows, pushV);
      for (let i = (rimRow + segs) * 3 + 1; i < P.length; i += 3) bottom = Math.min(bottom, P[i]);
    } else {
      const geology = new Geology(d);
      // ── cliff band (rim row duplicated for a crisp edge) ──
      const cliffRadial = (cosine: number, sine: number, y: number) => 1 + fbm2(cosine * 2.4 + y * 0.09, sine * 2.4 - y * 0.07, s + 77, 3) * 0.085 * this.rough;
      let lastCliffR: number[] = [];
      let lastCliffY: number[] = [];
      for (let k = 0; k <= cliffRings; k++) {
        const t = k / cliffRings;
        rows.push({ start: P.length / 3, stitch: true });
        lastCliffR = [];
        lastCliffY = [];
        const bulge = 1 + Math.sin(t * Math.PI) * 0.02 - t * t * 0.06;
        for (let j = 0; j < segs; j++) {
          const { th, cosine, sine, rim, cliffHeight } = columns[j];
          const y = rimY[j] - cliffHeight * t;
          const old = rim * (k === 0 ? 1 : bulge * cliffRadial(cosine, sine, y));
          const [ox, oz] = local(cosine, sine, old);
          const ledge = d.hole ? 0 : geology.ledge(ox, y, oz, th, t);
          const R = old + ledge;
          const [lx, lz] = local(cosine, sine, R);
          lastCliffR.push(R);
          lastCliffY.push(y);
          const tint = 0.62 - t * 0.18 + noise2(th * 5, y * 0.3, s) * 0.08;
          pushV(lx, y, lz, tint + ledge * .087, .96 - t * .19 + clamp(ledge * .29, -.3, .15), 1, 0, t * 0.5, 0);
        }
      }

      // ── keel ──
      const kl = this.keel;
      const tipNoise = (lx: number, lz: number) => ridge2(lx * kl.freq + s, lz * kl.freq, s + 9, 3);
      for (let k = 1; k <= underRings; k++) {
        const t = k / underRings;
        const isLast = k === underRings;
        if (isLast && !hole01) break;
        rows.push({ start: P.length / 3, stitch: !isLast });
        for (let j = 0; j < segs; j++) {
          const { th, cosine, sine, rim } = columns[j];
          if (!hole01) {
            const field = geology.keel(th, t);
            const base = lastCliffR[j] * field.radius;
            const [bx, bz] = local(cosine, sine, base);
            const turn = t * (.42 + .58 * t);
            const lx = bx + kl.ox * turn;
            const lz = bz + kl.oz * turn;
            const lift = tipNoise(lx, lz) * (.14 + kl.spikes * .1);
            const y = lastCliffY[j] - this.depth * (field.drop + (lift - .094) * t);
            const ledge = geology.ledge(lx, y, lz, th, t * 3) * (1 - t);
            const ratio = Math.max(.22, 1 + ledge / Math.max(base, 1.7));
            const tint = .41 + field.face * .13 - .14 * t + .1 * ledge;
            const ao = .72 - .22 * t + .14 * field.face + .14 * ledge;
            pushV(bx * ratio + kl.ox * turn, y, bz * ratio + kl.oz * turn, tint, ao, 1, 0, .56 + .44 * Math.min(1, t * 2.7), 0);
            bottom = Math.min(bottom, y);
            continue;
          }
          const tt = clamp(t + kl.ledge * Math.sin(t * Math.PI * 3 + kl.ledgePh) * (1 - t), 0, 1);
          const shrink = hole01 ? hole01 * 1.25 + (0.94 - hole01 * 1.25) * Math.pow(1 - tt, 0.85) : 0.94 * Math.pow(1 - tt, 0.85);
          const R = rim * shrink * (1 + fbm2(cosine * 1.6 + k * 0.35, sine * 1.6, s + 21, 3) * 0.3 * (1 - t * 0.4));
          let [lx, lz] = local(cosine, sine, Math.max(R, 0.01));
          const sh = Math.pow(t, 1.4);
          lx += kl.ox * sh;
          lz += kl.oz * sh;
          const prof = Math.pow(1 - Math.pow(shrink / 0.94, kl.p1), kl.p2);
          const spikes = tipNoise(lx, lz) * this.depth * kl.spikes * t;
          const y = lastCliffY[j] - this.depth * prof * (0.82 + 0.3 * noise2(lx * 0.06, lz * 0.06, s + 5)) - spikes;
          bottom = Math.min(bottom, y);
          const tint = 0.42 - t * 0.1 + noise2(lx * 0.12, lz * 0.12, s + 8) * 0.08;
          pushV(lx, y, lz, tint, 0.78 - t * 0.2, 1, 0, 1, 0);
        }
      }
      if (!hole01) {
        const y = d.y - this.cliffH - this.depth * (geology.keel(.5, 1).drop + .09);
        bottom = Math.min(bottom, y);
        tip = pushV(kl.ox, y, kl.oz, 0.32, 0.55, 1, 0, 1, 0);
      }
    }

    // ── shaft wall (ring islands): from the keel's inner edge back up to the lip ──
    if (hole01) {
      const lastUnder = rows[rows.length - 1].start;
      rows[rows.length - 1].stitch = true;
      const shaftRings = 10;
      for (let k = 1; k <= shaftRings; k++) {
        const t = k / shaftRings;
        rows.push({ start: P.length / 3, stitch: k < shaftRings });
        for (let j = 0; j < segs; j++) {
          const { th, cosine, sine, rim } = columns[j];
          const yb = P[(lastUnder + j) * 3 + 1];
          const topIdx = rows[0].start + j;
          const yt = P[topIdx * 3 + 1];
          const y = yb + (yt - yb) * t;
          const wob = 1 + noise2(th * 3, y * 0.08, s + 31) * 0.08 * (1 - t) * (1 - t);
          const R0 = rim * hole01;
          const R = R0 * (1.25 + (1 - 1.25) * smoothstep(0, 0.25, t)) * wob;
          const [lx, lz] = local(cosine, sine, R);
          pushV(lx, y, lz, 0.5 - (1 - t) * 0.15, 0.55 + t * 0.3, 1, 0, 0.6 * (1 - t), 0.25 + 0.75 * t);
        }
      }
      // close the loop: last shaft row meets the top's first row (duplicate => crisp lip)
    }

    // stitch rows
    for (let r = 0; r < rows.length - 1; r++) {
      if (!rows[r].stitch) continue;
      const a0 = rows[r].start;
      const b0 = rows[r + 1].start;
      for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs;
        const a = a0 + j;
        const b = b0 + j;
        const c = b0 + j1;
        const dd = a0 + j1;
        idx.push(a, c, b, a, dd, c);
      }
    }
    // caps
    if (centerTop >= 0) {
      const a0 = rows[0].start;
      for (let j = 0; j < segs; j++) idx.push(centerTop, a0 + ((j + 1) % segs), a0 + j);
    }
    if (tip >= 0) {
      const a0 = rows[rows.length - 1].start;
      for (let j = 0; j < segs; j++) idx.push(a0 + j, a0 + ((j + 1) % segs), tip);
    }
    const rings = rows.slice(rows.findIndex((row) => row.start === rimRow) + 1,
      d.hole ? rows.length - 10 : undefined).map((row) => row.start);
    this.flank = { rings, segments:segs, foot:cliffRings };
    const before = P.length / 3;
    const blocks=idx.length;
    const distant:number[]=[];
    const wall = { pos:P, idx, ...this.flank, distant, vertex:pushV };
    cutCliffs(this, wall);
    // A sloping cleft under Highmeadow admits the low sun through
    // Tam's raised blind. Compress the existing beds along that cut
    // before collision and shading use them, leaving the crown alone.
    if (d.id === 'highmeadow') {
      bottom = d.y;
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i] + 125;
        const cross = P[i + 2] - 13.7 + .185 * x;
        const lift = Math.max(0, 265.3 + .25 * x - P[i + 1]);
        P[i + 1] += lift * .82 * (1 - smoothstep(3.1, 12.6, Math.abs(cross)));
        bottom = Math.min(bottom, P[i + 1]);
      }
    } else {
      // No work on the inner shaft can lower the authored gallery.
      for (let i=before*3+1; i<P.length; i+=3) bottom=Math.min(bottom,P[i]);
    }

    const colliderVertCount = P.length / 3;
    this.colliderIndices = new Uint32Array(idx);

    turf(this, wall);

    // ── normals ──
    const n = P.length / 3;
    const N = new Float32Array(n * 3);
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3;
      const b = idx[i + 1] * 3;
      const c = idx[i + 2] * 3;
      const e1x = P[b] - P[a];
      const e1y = P[b + 1] - P[a + 1];
      const e1z = P[b + 2] - P[a + 2];
      const e2x = P[c] - P[a];
      const e2y = P[c + 1] - P[a + 1];
      const e2z = P[c + 2] - P[a + 2];
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      N[a] += nx; N[a + 1] += ny; N[a + 2] += nz;
      N[b] += nx; N[b + 1] += ny; N[b + 2] += nz;
      N[c] += nx; N[c + 1] += ny; N[c + 2] += nz;
    }
    const nor = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const x = N[i * 3];
      const y = N[i * 3 + 1];
      const z = N[i * 3 + 2];
      const l = Math.sqrt(x * x + y * y + z * z) || 1;
      nor[i * 4] = Math.round((x / l) * 127);
      nor[i * 4 + 1] = Math.round((y / l) * 127);
      nor[i * 4 + 2] = Math.round((z / l) * 127);
    }
    const { col, mat } = bakeIslandColours(d, P, C, M, {
      small, first: small ? colliderVertCount : rings[0], end: colliderVertCount,
    });

    // Write the overlapping detail ranges straight into the upload
    // buffer. The unmodified centre is already in the collision copy.
    const Index = n > 65535 ? Uint32Array : Uint16Array;
    const ordered = new Index(idx.length + distant.length);
    let slabs = 0;
    if (distant.length) {
      const full = idx.length - blocks;
      for (let i = 0; i < full; i++) ordered[i] = idx[blocks + i];
      ordered.set(this.colliderIndices.subarray(0, blocks), full);
      ordered.set(distant, idx.length);
      this.bands = { full, light: distant.length, body: blocks };
      slabs = full;
    } else {
      ordered.set(idx);
    }
    const geo = new BufferGeometry();
    const positions = new Float32Array(P);
    geo.setAttribute('position', new BufferAttribute(positions, 3));
    geo.setAttribute('normal', new BufferAttribute(nor, 4, true));
    geo.setAttribute('color', new BufferAttribute(col, 4, true));
    geo.setAttribute('aMat', new BufferAttribute(mat, 4, true));
    geo.setIndex(new BufferAttribute(ordered, 1));
    geo.userData.slabs = slabs;      // so many indices are ledges and turf hung on the island, which the room leaves out past 205 m
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    this.geometry = geo;
    this.detail(0);
    // The fringe is appended after the solid vertices. Both readers use the same positions.
    this.colliderVerts = positions.subarray(0, colliderVertCount * 3);
    this.bottomY = bottom;
    this.topMaxY = topMax;
  }
}
