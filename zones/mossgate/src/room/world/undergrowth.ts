// What grows and stands under the hills: giant toadstools, glowing mushrooms,
// crystals, hanging roots, glowworms on the roof like stars, the Lantern
// Market's houses and stalls, the barrow roads' stone ribs.
import * as THREE from 'three';
import { C, PropSet, barrel, basket, bench, crate, hewnStone, stall } from '../art/kit.ts';
import { mulberry32 } from '../core/math.ts';
import type { Rng } from '../core/math.ts';
import { BOUNCERS, SWINGS, ZIPLINES } from '../game/data/rigs.ts';
import { G } from '../render/globals.ts';
import { landingShrine } from './stair-landings.ts';
import { marketLiftDock } from './market-lift-dock.ts';
import { drownedLandings } from './drowned-landing.ts';
import { crossingAt, crossingStone } from './glowworm-crossings.ts';
import type { CrossingStone } from './glowworm-crossings.ts';
import { caveEaves, caveFlagstones } from './cave-stone.ts';
import { matureCap } from './fungus-cap.ts';
import type { FungusHue } from './fungus-cap.ts';
import { UPDRAFT_FOOT } from '../game/updraftride.ts';
import { ventKerb, windColumn, windRibbons } from './dressing-props.ts';
import type { Heights } from './heights.ts';
import type { CaveLight } from './cave-light.ts';
import { ROOMS, SHAFTS, TUNNELS, UNDER_FIRE_XZ } from './under.ts';
import type { Under, UnderZone } from './under.ts';

const TAU = Math.PI * 2;
/** The Lantern Market's tall poles, a ring of lantern strings from one to the next. */
// (the fourth stands so far west that its string to the fifth passes the root lift's deck, and doesn't hang through it)
const LANTERN_POLES: readonly (readonly [number, number])[] = [[-52, 28], [-66, 12], [-56, -4], [-39.6, 3.2], [-36, 20]];
/** The root lift's foot in the Lantern Market (its shaft). */
const LIFT_FOOT: readonly [number, number] = (() => { const s = SHAFTS.find((q) => q.id === 'root_lift')!; return [s.x, s.z] as const; })();

/** Where the under-hill folk stand: [x, z, facing]. */
export const UNDER_NPCS: Record<string, [number, number, number]> = {
  rootwhistle: [-63, 4, 1.2],
  glim: [-44.5, 25.5, -2.6],
  burdock: [-39.5, 9.5, -1.0],
  nettle: [124.6, 167.4, 0.9],
  morel: [104, -92, 0.6],
};

/** The Toadstool Drop: caps down the pit, top first. */
export const TOAD_CAPS: { x: number; y: number; z: number; r: number }[] = [];

// ---------------------------------------------------------------- pieces
const HUES: Record<FungusHue, [cap: number, capTop: number, spot: number]> = {
  red: [0xb8402c, 0xe8683a, 0xfff0d0],
  amber: [0xc47a22, 0xf2b84a, 0xfff2c8],
  teal: [0x1f8a84, 0x58d8c0, 0xd8fff0],
  blue: [0x2a5cc0, 0x62a8f6, 0xdcf0ff],
  violet: [0x7040b8, 0xb07cf0, 0xf0dcff],
  pale: [0x9aa68a, 0xdce8c0, 0xffffff],
};

/** A toadstool at the origin. Caps a couple of metres across bounce you. */
function toadstool(ps: PropSet, h: number, r: number, hue: keyof typeof HUES, lit: number, seed: number, lean = 0, zone?: UnderZone): void {
  const [c0, c1, sp] = HUES[hue];
  const W = ps.wood, L = ps.leaf, rs = r * 0.2 + 0.05;
  const tx = Math.sin(seed * 1.7) * lean * h, tz = Math.cos(seed * 2.3) * lean * h;
  // the stalk is one skin: a swollen foot in the ground, a waist, and a bowed stem up to the cap
  const top = h * 0.84, bow = rs * 0.5 * Math.sin(seed * 3.1), ba = seed * 0.77;
  const sx = (u: number): number => tx * u + Math.cos(ba) * bow * Math.sin(u * Math.PI);
  const sz = (u: number): number => tz * u + Math.sin(ba) * bow * Math.sin(u * Math.PI);
  const prof: [number, number][] = [[0, 1.3], [0.05, 1.95], [0.12, 1.7], [0.22, 1.18], [0.42, 0.95], [0.7, 0.85], [1, 0.8]];
  W.sweep(prof.map(([u, k], i) => [sx(u), i ? u * top : -0.4, sz(u), rs * k]), 10, { color: 0xa89a7a, colorTop: 0xf0e6cc, lumpy: rs * 0.09, seed });
  // scales of the old skin left on the foot
  for (let i = 0; i < 6; i++) {
    const a = seed * 1.3 + i * 1.05 + (i % 2) * 0.4, u = 0.035 + ((i * 0.37) % 1) * 0.1, k = 1.82 - Math.abs(u - 0.06) * 3;
    W.ico(rs * (0.3 + ((i * 0.61) % 1) * 0.16), 0, [sx(u) + Math.cos(a) * rs * k, u * top, sz(u) + Math.sin(a) * rs * k, 0, a, 0, 1, 0.75, 1], { color: 0x7d6f52, colorTop: 0x9a8a68, lumpy: rs * 0.05, flat: true, seed: seed + i });
  }
  // the ring: what is left of the veil hangs off the stem under the cap, ragged at its hem
  const ru = 0.76, ry = ru * top, rw = Math.min(rs * 1.3, h * 0.13);
  L.lathe([[rs * 0.84, ry - h * 0.012], [rs * 0.84 + rw * 0.35, ry - h * 0.02], [rs * 0.84 + rw * 0.75, ry - h * 0.05], [rs * 0.84 + rw, ry - h * 0.09], [rs * 0.84 + rw * 0.9, ry - h * 0.045], [rs * 0.84 + rw * 0.5, ry - h * 0.004], [rs * 0.84, ry + h * 0.012]], 9, [sx(ru), 0, sz(ru)], { color: 0xc9bd9c, colorTop: 0xfff6e0, lumpy: rs * 0.12, seed: seed + 3 });
  ps.cyl(0, h * 0.4, 0, rs * 1.1, h * 0.42);
  if (r >= 1.3) ps.cyl(tx, h * 0.94, tz, r * 0.92, h * 0.1);
  if ((zone === 'market' || zone === 'glowworm') && r >= 1.3 && h >= 2.2 && r < h * 1.1) {
    ps.at(tx, 0, tz, 0, 1, () => matureCap(ps, {
      radius: r, crown: h * 1.071, edge: h * .88, neck: h * .705, collar: rs / r * .93,
      seed, colors: HUES[hue], hue, market: zone === 'market',
    }));
    // Ripened toes and moss collect inside the stalk's existing swollen foot.
    for(let i=0;i<4;i++){
      const a=seed+i*2.35, width=rs*(.26+.09*(i%3));
      W.ico(width,0,[Math.cos(a)*rs*1.60,width*.40,Math.sin(a)*rs*1.60,0,a,.16,1.4,.72,1],
        {color:i%3?0x786d53:0x718052,colorTop:i%3?0xb9a47b:0x92a366,plain:true});
    }
    return;
  }
  // under the cap: a pale funnel, and the gills hanging from it as thin dark blades from the stem to the rim
  L.cyl(r * 0.93, rs, h * 0.1, 12, [tx, h * 0.76, tz], { color: 0xd8c8a0, colorTop: c1, glow: lit * 0.5 }, true);
  {
    const n = Math.max(12, Math.min(44, Math.round(r * 10))), ri = rs * 1.02, ro = r * 0.9;
    const half = Math.min((Math.PI / n) * 0.4, 0.1 / ro), d = Math.min(r * 0.06, h * 0.04, 0.3);
    const fy = (q: number): number => h * 0.766 + ((q - rs) / (r * 0.93 - rs)) * h * 0.1;
    const gp: number[] = [], gn: number[] = [];
    // (a blade takes the funnel's own normal, so the paint's rule for what hangs over the lens cuts both as one)
    const run = r * 0.93 - rs, rise = h * 0.1, nl = Math.hypot(run, rise);
    const tri = (p0: number[], p1: number[], p2: number[], nx: number, ny: number, nz: number): void => {
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
      const f = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz;
      if (f >= 0) gp.push(...p0, ...p1, ...p2); else gp.push(...p0, ...p2, ...p1);
    };
    for (let i = 0; i < n; i++) {
      const a = seed + (i / n) * TAU, at = (q: number, da: number, y: number): number[] => [tx + Math.cos(a + da) * q, y, tz + Math.sin(a + da) * q];
      const dd = d * (0.75 + 0.5 * ((i * 0.618) % 1));
      const a1 = at(ri, -half, fy(ri)), a2 = at(ri, half, fy(ri)), a0 = at(ri, 0, fy(ri) - dd * 0.35);
      const b1 = at(ro, -half, fy(ro)), b2 = at(ro, half, fy(ro)), b0 = at(ro, 0, fy(ro) - dd);
      // each blade is a V in section: its two cheeks look down and to either side, and its outer end is closed
      const lx = Math.sin(a), lz = -Math.cos(a);
      tri(a1, b1, b0, lx, -0.6, lz); tri(a1, b0, a0, lx, -0.6, lz);
      tri(a2, b2, b0, -lx, -0.6, -lz); tri(a2, b0, a0, -lx, -0.6, -lz);
      tri(b1, b2, b0, Math.cos(a), 0, Math.sin(a));
      for (let k = 0; k < 15; k++) gn.push((Math.cos(a) * rise) / nl, -run / nl, (Math.sin(a) * rise) / nl);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(gn, 3));
    L.add(g, { color: lerpHex(0xd8c8a0, 0x2a1c26, 0.55), colorTop: lerpHex(c1, 0x2a1c26, 0.36) });
  }
  // Broad planes travel from the raised crown to a fluted, slightly rolled margin.
  // Sample the same surface for the pale scales so they follow each cap's folds.
  const capHeight = (u: number, angle: number) => {
    const flute = 0.54 * Math.sin(angle * 5 + seed) + 0.32 * Math.cos(angle * 8 - seed);
    return h * (1.071 - 0.18 * u * u - 0.023 * u ** 5)
      + Math.min(0.24, r * 0.045) * (flute * u * u + 0.8 * Math.cos(angle - seed) * u);
  };
  const segments = 18, cap = new THREE.BufferGeometry();
  const pos: number[] = [], ix: number[] = [];
  const radii = [0, 0.32, 0.62, 0.84, 1, 0.965, 0.925];
  for (let ring = 0; ring < radii.length; ring++) {
    const u = radii[ring];
    for (let j = 0; j < segments; j++) {
      const a = TAU * j / segments;
      const radial = r * u * (1 + (0.023 * Math.cos(a * 3 + seed) + 0.016 * Math.sin(a * 5)) * u);
      const y = ring <= 4 ? capHeight(u, a) : capHeight(1, a) - r * (ring === 5 ? 0.03 : 0.055);
      pos.push(tx + Math.cos(a) * radial, y, tz + Math.sin(a) * radial);
      if (!ring) continue;
      const b = ring * segments, next = (j + 1) % segments;
      if (ring > 1) ix.push(b - segments + j, b - segments + next, b + next);
      ix.push(b - segments + j, b + next, b + j);
    }
  }
  cap.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  cap.setIndex(ix);
  cap.computeVertexNormals();
  // This is a rigid, walkable roof. Keep its upper skin and scales together
  // through the near-camera foliage cutout used for brush and leaves.
  W.add(cap, { color: c0, colorTop: c1, speckle: 0.11, seed, plain: true });
  cap.dispose();
  const n = Math.max(3, Math.round(r * 3.2));
  for (let i = 0; i < n; i++) {
    const a = seed + i * 2.4, d = r * (0.25 + 0.55 * ((i * 0.618) % 1));
    const y = capHeight(d / r, a) - 0.009 * r;
    W.ico(r * (0.07 + 0.05 * ((i * 0.37) % 1)), 0, [tx + Math.cos(a)*d,y,tz + Math.sin(a)*d,0,0,0,1,0.34,1],
      {color:sp, glow:lit*0.48, plain:true});
  }
}

/** A huddle of little glowing mushrooms. */
function shrooms(ps: PropSet, r: Rng, n: number, s: number, hue: keyof typeof HUES, lit: number,
  footing: (x: number, z: number, capHeight: number) => number | null): void {
  const [c0, c1] = HUES[hue];
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = r() * s * 1.6, h = s * (0.35 + r() * 0.9), cr = h * (0.3 + r() * 0.2);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const tx = x + (r() - 0.5) * h * 0.3, tz = z + (r() - 0.5) * h * 0.3, g = lit * (0.7 + r() * 0.6);
    const foot = footing(x, z, h + cr * 0.7);
    if (foot === null) continue;
    ps.at(x, foot, z, 0, 1, () => ps.like(`mushroom ${hue}`, 4, cr, h, () => {
    ps.wood.limb(0, -0.1, 0, tx - x, h, tz - z, h * 0.07, h * 0.05, 4, { color: 0xb8ac8c, colorTop: 0xe8dcc0 });
    // a domed cap that sits on its stalk: dark gills underneath, the colour on top, and the light kept to a thin
    // lip round the rim, so a huddle of them reads as mushrooms and not as lit triangles
    ps.leaf.cyl(cr * 0.92, cr * 0.22, cr * 0.2, 7, [tx - x, h * 0.9, tz - z], { color: lerpHex(c0, 0x0e1420, 0.72), colorTop: lerpHex(c0, 0x0e1420, 0.5), flat: true });
    ps.leaf.lathe([[cr * 0.97, 0], [cr, cr * 0.07], [cr * 0.84, cr * 0.36], [cr * 0.5, cr * 0.6], [0, cr * 0.7]], 7, [tx - x, h * 0.99, tz - z], { color: lerpHex(c0, 0x0e1420, 0.25), colorTop: c1, glow: g * 0.42 });
    ps.leaf.cyl(cr * 1.03, cr * 1.03, cr * 0.07, 7, [tx - x, h, tz - z], { color: lerpHex(c1, 0xffffff, 0.45), glow: g * 1.5, flat: true }, true);
    }));
  }
}

const lerpHex = (a: number, b: number, t: number): number => {
  const f = (sh: number) => Math.round(((a >> sh) & 255) * (1 - t) + ((b >> sh) & 255) * t);
  return (f(16) << 16) | (f(8) << 8) | f(0);
};

/**
 * Dripstone, built as drip builds it: not a cone but a stack of courses, each narrower than the one under it and
 * a little off its centre, ending in a point, or sheared off flat where one fell. One joint carries a pale seam of
 * mineral. `dir` 1 stands on the floor from y0, -1 hangs from the roof.
 */
function dripstone(ps: PropSet, q: Rng, h: number, w: number, col: number, top: number, dir: 1 | -1, y0: number, lx: number, ry: number, lz: number, seed: number): void {
  const S = ps.stone;
  const sheared = q() < 0.3, n = 3 + Math.floor(q() * 2);
  const seamAt = 1 + Math.floor(q() * (n - 1));
  let y = y0, rad = w, ox = 0, oz = 0;
  const full = h * (sheared ? 0.62 : 1);
  for (let i = 0; i < n; i++) {
    const t = i / n, sh = (full / n) * (1.2 - t * 0.4);
    const r1 = rad * (0.6 + q() * 0.14);
    const c = lerpHex(col, top, t), c1 = lerpHex(col, top, Math.min(1, t + 1 / n));
    const last = i === n - 1;
    if (i === seamAt) S.cyl(rad * 1.03, rad * 1.07, sh * 0.16, 6, [ox, y + dir * sh * 0.05, oz, lx, ry + i * 0.9, lz], { color: lerpHex(top, 0xd8e2ee, 0.6), flat: true });
    if (last && !sheared) {
      // (each course is round and run like wax, nine sides and no ruled facets: six flat ones stood as a stack of dark prisms)
      S.cone(rad, sh * 1.5, 9, [ox, y, oz, (dir < 0 ? Math.PI : 0) + lx + (q() - 0.5) * 0.24, ry + i * 0.9, lz], { color: dir < 0 ? c1 : c, colorTop: dir < 0 ? c : c1, lumpy: rad * 0.12, seed: seed + i });
    } else {
      S.cyl(dir < 0 ? rad : r1, dir < 0 ? r1 : rad, sh, 9, [ox, y + dir * sh * 0.5, oz, lx, ry + i * 0.9, lz], { color: dir < 0 ? c1 : c, colorTop: dir < 0 ? c : c1, lumpy: rad * 0.15, seed: seed + i });
      // where it sheared, the break is a slanted pale face with a chip standing proud at one edge
      if (last) {
        S.cyl(r1 * 0.98, r1 * 0.98, sh * 0.12, 6, [ox, y + dir * sh, oz, lx + 0.32 * dir, ry, lz + 0.2], { color: lerpHex(top, 0xe4e8f0, 0.45), flat: true });
        S.cone(r1 * 0.34, sh * 0.5, 4, [ox + r1 * 0.5, y + dir * sh * 0.95, oz, (dir < 0 ? Math.PI : 0) + 0.2, ry, 0], { color: c1, flat: true });
      }
    }
    // a streak of mineral runs aslant across the joint over the seam, tying the two courses into one stone
    if (i === seamAt && !last) {
      const b = q() * TAU, yj = y + dir * sh * 0.92;
      S.limb(ox + Math.cos(b) * rad * 0.98, yj - dir * sh * 0.5, oz + Math.sin(b) * rad * 0.98, ox + Math.cos(b + 0.8) * r1 * 0.96, yj + dir * sh * 0.42, oz + Math.sin(b + 0.8) * r1 * 0.96, rad * 0.075, rad * 0.04, 4, { color: lerpHex(top, 0xd8e2ee, 0.7), flat: true });
    }
    y += dir * sh * 0.92; rad = r1;
    // (courses sit off one another's centres by up to a third of their width, never in a plumb stack)
    const off = i === seamAt - 1 || i === seamAt ? 0.7 : 0.38;
    ox += (q() - 0.5) * rad * off; oz += (q() - 0.5) * rad * off;
  }
  if (dir > 0) {
    // rock shoulders at its foot: what broke off it, and what the floor heaved up round it
    const k = 2 + Math.floor(q() * 3);
    for (let i = 0; i < k; i++) {
      const a = q() * TAU, d = w * (0.85 + q() * 0.5), rr = w * (0.28 + q() * 0.3);
      S.ico(rr, 0, [Math.cos(a) * d, y0 + rr * 0.3, Math.sin(a) * d, q() * 3, q() * 3, 0, 1.2, 0.62, 1], { color: lerpHex(col, 0x20242e, 0.2), colorTop: lerpHex(col, top, 0.5), lumpy: rr * 0.2, flat: true, seed: seed + 9 + i });
    }
  }
}

function stalagmite(ps: PropSet, r: Rng, h: number, w: number, col: number, top: number, crossing?: CrossingStone): void {
  // (the same draws from the room's own dice as the plain cone took, so nothing else in the cave moves)
  const lx = (r() - 0.5) * 0.16, ry = r() * 6, lz = (r() - 0.5) * 0.16, seed = Math.floor(r() * 99);
  const twin = r() < 0.5, tz = twin ? w * 0.3 * (r() - 0.5) : 0, tr = twin ? r() * 6 : 0;
  const q = mulberry32(seed * 131 + Math.floor(h * 97) + 7);
  if (crossing) crossingStone(ps, crossing, h, w);
  else dripstone(ps, q, h, w, col, top, 1, -0.3, lx, ry, lz, seed);
  if (twin) ps.at(w * 0.95, 0, tz, tr, 1, () => dripstone(ps, q, h * 0.5, w * 0.5, col, top, 1, -0.3, 0, 0, (q() - 0.5) * 0.3, seed + 31));
  if (w > 0.5) ps.cyl(0, h * 0.25, 0, w * 0.6, h * 0.3);
}

function stalactite(ps: PropSet, r: Rng, h: number, w: number, col: number, tip: number): void {
  const lx = (r() - 0.5) * 0.12, ry = r() * 6, seed = Math.floor(r() * 99);
  const twin = r() < 0.6, tr = twin ? r() * 6 : 0;
  const q = mulberry32(seed * 173 + Math.floor(h * 89) + 3);
  dripstone(ps, q, h, w, col, tip, -1, 0.4, lx, ry, 0, seed);
  if (twin) ps.at(w, 0, w * 0.4, tr, 1, () => dripstone(ps, q, h * 0.5, w * 0.5, col, tip, -1, 0.4, 0, 0, 0, seed + 31));
}

function crystals(ps: PropSet, r: Rng, s: number, col: number, top: number, lit: number): void {
  const n = 3 + Math.floor(r() * 3);
  const rotation = new THREE.Euler(0, 0, 0, 'YXZ');
  const tip = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, lean = 0.15 + r() * 0.5, h = s * (0.6 + r() * 1.1) * (i ? 0.75 : 1.2), w = h * (0.13 + r() * 0.06);
    const x = Math.cos(a) * s * 0.25 * i * 0.6, z = Math.sin(a) * s * 0.25 * i * 0.6;
    const rx = Math.cos(a) * lean, rz = Math.sin(a) * lean;
    const tipHeight = w * 1.6;
    ps.leaf.cyl(w * 0.8, w, h, 6, [x, -0.15, z, rx, 0, rz], { color: col, colorTop: top, flat: true, glow: lit * (0.05 + r() * 0.12) });
    // Both parts stand on a local base. Follow the same rotated local Y
    // axis to the end of the shaft and seat the point slightly inside it.
    rotation.set(rx, 0, rz);
    tip.set(0, h - Math.min(0.04, tipHeight * 0.07), 0).applyEuler(rotation);
    ps.leaf.cone(w * 0.8, tipHeight, 6, [x + tip.x, -0.15 + tip.y, z + tip.z, rx, 0, rz], { color: top, flat: true, glow: lit * 0.3 });
  }
  ps.cyl(0, s * 0.4, 0, s * 0.3, s * 0.5);
}

/** A root from the roof: `drop` metres long. Reaches the floor when `pillar`. */
function root(ps: PropSet, r: Rng, drop: number, thick: number, pillar: boolean): void {
  // (the same draws from the room's dice as the old jointed root took, so nothing else in the cave moves)
  const n = Math.max(3, Math.round(drop / 3.2));
  const a0 = r() * TAU;
  const twigs: [number, number, number, number][] = [];
  for (let i = 0; i < n; i++) if (!pillar && i > 0 && r() < 0.55) twigs.push([i / n, r(), r(), r()]);
  const q = mulberry32(Math.floor(a0 * 9973) + 11), seed = Math.floor(a0 * 577);
  const bark = { color: 0x74604a, colorTop: 0xa48a66 };
  const W = ps.wood;
  if (pillar) {
    // A root that reached the floor and thickened into a post: one bowed skin, waisted in the middle and swelling
    // where it enters the rock at either end, with buttress roots curving out into the floor and smaller ones
    // gripping the roof. (It was a stack of straight six-sided bars with four straight struts for a foot.)
    const bow = thick * (0.5 + q()), y1 = 0.6 - drop;
    const at = (t: number): [number, number, number] => [Math.cos(a0) * bow * Math.sin(t * Math.PI), 0.6 - drop * t, Math.sin(a0) * bow * Math.sin(t * Math.PI)];
    const prof: [number, number][] = [[0, 1.5], [0.06, 1.15], [0.2, 0.84], [0.5, 0.68], [0.8, 0.82], [0.93, 1.12], [1, 1.5]];
    W.sweep(prof.map(([t, k]) => [...at(t), thick * k] as [number, number, number, number]), 8, { ...bark, lumpy: thick * 0.1, seed });
    for (let i = 0; i < 5; i++) {
      const a = a0 + i * 1.26 + q() * 0.5, R = thick * (2.3 + q() * 1.7), up = 1.3 + q() * 0.9, c = Math.cos(a), sn = Math.sin(a);
      W.sweep([[c * thick * 0.4, y1 + up, sn * thick * 0.4, thick * 0.44], [c * R * 0.42, y1 + up * 0.52, sn * R * 0.42, thick * 0.38], [c * R * 0.78, y1 + 0.2, sn * R * 0.78, thick * 0.27], [c * R, y1 - 0.3, sn * R, thick * 0.12]], 6, { ...bark, lumpy: thick * 0.05, seed: seed + 1 + i });
    }
    for (let i = 0; i < 3; i++) {
      const a = a0 + 0.7 + i * 2.1 + q() * 0.6, R = thick * (1.8 + q() * 1.2), c = Math.cos(a), sn = Math.sin(a);
      W.sweep([[c * thick * 0.4, -0.7 - q() * 0.5, sn * thick * 0.4, thick * 0.38], [c * R * 0.5, -0.1, sn * R * 0.5, thick * 0.3], [c * R, 0.7, sn * R, thick * 0.14]], 6, { ...bark, lumpy: thick * 0.05, seed: seed + 7 + i });
    }
    return;
  }
  // A hanging root: one tapering skin that wanders as it comes down, never two alike in length (the old ones all
  // stopped at the same height, a ruled line of bar ends over the floor), with side roots curling off it and a
  // few hairs at its tip.
  const len = drop * (0.6 + 0.4 * q());
  const w1 = thick * (1.0 + q() * 1.4), w2 = thick * (0.5 + q()), p1 = q() * TAU, p2 = q() * TAU, f1 = 1.1 + q() * 1.2, f2 = 2.6 + q() * 2;
  const at = (t: number): [number, number, number] => {
    const k = t * (0.3 + 0.7 * t), u = Math.sin(t * f1 * Math.PI + p1) * w1 * k, v = Math.sin(t * f2 * Math.PI + p2) * w2 * k;
    return [Math.cos(a0) * u - Math.sin(a0) * v, 0.6 - len * t, Math.sin(a0) * u + Math.cos(a0) * v];
  };
  const rad = (t: number): number => Math.max(0.035, thick * (1 - 0.9 * Math.pow(t, 0.8)));
  const m = Math.max(6, Math.round(len / 1.1));
  const path: [number, number, number, number][] = [];
  for (let j = 0; j <= m; j++) { const t = j / m; path.push([...at(t), rad(t)]); }
  W.sweep(path, 7, { ...bark, lumpy: thick * 0.1, seed });
  for (const [t, d1, d2, d3] of twigs) {
    const [x, y, z] = at(t), a = d1 * TAU, l = 1.1 + d2 * 2.4, r0 = rad(t) * 0.42, c = Math.cos(a), sn = Math.sin(a);
    W.sweep([[x, y, z, r0], [x + c * l * 0.45, y - l * 0.2, z + sn * l * 0.45, r0 * 0.75], [x + c * l * 0.8, y - l * 0.62, z + sn * l * 0.8, r0 * 0.45], [x + c * l * (0.86 + d3 * 0.2), y - l * 1.1, z + sn * l * (0.86 + d3 * 0.2), 0.02]], 5, { color: 0x86705a, colorTop: 0xae9470 });
  }
  const [tx, ty, tz] = at(1);
  for (let i = 0; i < 3; i++) { const a = a0 + i * 2.1, l = 0.5 + q() * 0.7; W.sweep([[tx, ty + 0.15, tz, 0.03], [tx + Math.cos(a) * l * 0.3, ty - l * 0.5, tz + Math.sin(a) * l * 0.3, 0.02], [tx + Math.cos(a) * l * 0.34, ty - l, tz + Math.sin(a) * l * 0.34, 0.01]], 4, { color: 0x9a846a }); }
}

/** A root-folk house: a fat toadstool with a round door and warm windows. Door faces +z. */
function shroomHouse(ps: PropSet, s: number, hue: keyof typeof HUES, seed: number): void {
  const W = ps.wood;
  ps.at(0, 0, 0, 0, s, () => {
    W.lathe([[0, -0.3], [2.5, -0.3], [2.25, 0.8], [1.95, 2.2], [2.05, 3.3], [0, 3.4]], 10, [0, 0, 0], { color: 0xcfc4a4, colorTop: 0xf4ecd4, lumpy: 0.07, seed });
    matureCap(ps, { radius:4.19, crown:5.86, edge:3.30, neck:3.02, collar:.44,
      seed, colors: HUES[hue], hue, market: true, house:true });
    // door, step, windows, a crooked chimney
    W.cyl(0.78, 0.78, 0.16, 10, [0, 1.05, 2.12, Math.PI / 2, 0, 0], { color: 0x6a3f24, colorTop: 0x9a6236 });
    W.cyl(0.92, 0.92, 0.1, 10, [0, 1.05, 2.06, Math.PI / 2, 0, 0], { color: 0x3c2a1c });
    for (const side of [-1,1]) {
      W.sweep([[side*1.06,0,2.10,0.18],[side*0.98,1.36,2.23,0.13],[side*0.69,1.99,2.16,0.105],[0,2.27,2.07,0.09]],
        5,{color:0x593e30,colorTop:0x976c4d});
      W.limb(side*0.24,0.42,2.28,side*0.24,1.69,2.28,0.024,0.018,4,{color:0x4d342b});
    }
    ps.glowG.ico(0.07, 0, [0.45, 1.05, 2.3], { color: C.glowWarm });
    ps.stone.box(1.5, 0.22, 0.8, [0, -0.02, 2.5], { color: C.stoneDark, colorTop: C.stoneLight, lumpy: 0.04 });
    for (const sx of [-1, 1]) {
      const a = sx * 0.95;
      ps.glowG.cyl(0.36, 0.36, 0.08, 8, [Math.sin(a) * 2.02, 1.9, Math.cos(a) * 2.02, Math.PI / 2, a, 0], { color: C.glowHot, colorTop: C.glowWarm });
      W.box(0.06, 0.74, 0.06, [Math.sin(a) * 2.08, 2.26, Math.cos(a) * 2.08, 0, a, 0], { color: 0x3c2a1c });
      W.box(0.74, 0.06, 0.06, [Math.sin(a) * 2.08, 2.26, Math.cos(a) * 2.08, 0, a, 0], { color: 0x3c2a1c });
    }
    W.limb(-1.6, 4.6, -1.2, -1.9, 6.4, -1.5, 0.24, 0.2, 5, { color: 0x6b5a4a });
    W.cyl(0.3, 0.26, 0.2, 5, [-1.9, 6.35, -1.5], { color: 0x4a3d32 });
    ps.spot(`smoke:shroom${seed}`, -1.9, 6.7, -1.5);
    ps.cyl(0, 1.6, 0, 2.3, 1.9);
  });
}

/** Distinct silhouettes on each shop counter, with folded hems over the awning rail. */
function marketGoods(ps: PropSet, shop: number, cloth: number, linen: number): void {
  const W = ps.wood;
  for (let k = 0; k < 6; k++) {
    const x = -1.02 + k * 0.41, color = k % 2 ? cloth : linen;
    W.loft([[1.78 + 0.04 * Math.cos(k), 0.07, 0.03, x, 0.83], [1.87, 0.20, 0.045, x, 0.83], [2.03, 0.205, 0.045, x, 0.83]], 6,
      { color, plain: true });
  }
  W.box(2.15, 0.10, 0.65, [0, 1.045, -0.05], { color: 0x684226, colorTop: 0xaf8256 });
  const colors = [0xb75836, 0x477e7b, 0xc18a47, 0x91543c];
  for (let k = 0; k < 5; k++) {
    const x = -0.81 + 0.395 * k, z = -0.08 + 0.12 * Math.sin(k * 2.2);
    const scale = 0.67 + 0.24 * Math.cos(k * 2 + shop);
    if (shop % 3 === 0) {
      W.lathe([[0.13, 0], [0.23, 0.13], [0.24, 0.33], [0.12, 0.46], [0.13, 0.54], [0.09, 0.54], [0.085, 0.45]], 9,
        [x, 1.09, z, 0, 0, 0, scale], { color: colors[(k + shop) % 4], colorTop: 0xe3bb80, plain: true });
    } else if (shop % 3 === 1) {
      for (let j = 0; j < 2 + k % 2; j++) {
        W.cyl(0.09, 0.09, 0.52, 8, [x + j % 2 * 0.09, 1.175 + 0.13 * j, z - 0.23, Math.PI / 2, 0, 0],
          { color: [cloth, linen, 0x975344][(k + j) % 3], plain: true });
      }
    } else {
      W.lathe([[0.10, 0], [0.2, 0.10], [0.20, 0.15], [0.15, 0.13]], 8, [x, 1.09, z], { color: C.plank, colorTop: C.plankLight });
      for (let j = 0; j < 3; j++) {
        const stem = 0.18 + j * 0.08, dx = x + (j - 1) * 0.085;
        W.limb(dx, 1.18, z, dx + 0.035, 1.18 + stem, z, 0.033, 0.025, 5, { color: 0xe4cba0 });
        W.lathe([[0.115, 0], [0.085, 0.066], [0.012, 0.085]], 7, [dx + 0.035, 1.18 + stem, z], { color: colors[(j + shop) % 4], plain: true });
      }
    }
  }
}

/** Exposed folds of limestone carrying colonies of amber cave larvae. */
function marketVault(ps: PropSet, H: Heights): void {
  const rng = mulberry32(817431);
  for (let rib = 0; rib < 7; rib++) {
    const points: [number, number, number, number][] = [];
    for (let j = 0; j < 10; j++) {
      const z = -20 + j * 6.8, x = -78 + rib * 9 + Math.sin(j * 0.61 + rib) * 3.4 + (j - 4) * 0.46;
      const c = H.ceilAt(x, z);
      if (!H.caveOpen(x, z) || H.isHole(x, z) || c - H.floorAt(x, z) < 13 || Math.hypot(x - LIFT_FOOT[0], z - LIFT_FOOT[1]) < 7) {
        if (points.length > 1) ps.stone.sweep(points, 8, {color: 0x644b46, colorTop: 0x947964, flat: true});
        points.length = 0;
        continue;
      }
      const width = 2 + rng() * 1.65;
      points.push([x, c - 0.48, z, width]);
      if (j % 3 !== rib % 3) continue;
      const y = c - width * 0.73;
      ps.stone.ico(1, 0, [x, y + 0.15, z, 0.14, rng(), 0.28, 2.1, 1.0, 2.75], {color: 0x896b57, colorTop: 0xb69a72, flat: true});
      for (let k = 0; k < 5; k++) {
        const xx = x + (rng() - 0.5) * 1.65, zz = z + (rng() - 0.5) * 1.8, end = y - 1.05 - rng() * 1.8;
        ps.wood.limb(xx, y, zz, xx + 0.08, end, zz, 0.035, 0.022, 4, {color: 0x97764e, plain: true});
        ps.glowG.ico(0.09 + rng() * 0.05, 0, [xx + 0.08, end, zz, 0, 0, 0, 0.83, 1.55, 0.83], {color: 0xf3c686});
      }
    }
    if (points.length > 1) ps.stone.sweep(points, 8, {color: 0x644b46, colorTop: 0x947964, flat: true});
  }
}

type LanternGlow = (position: THREE.Vector3, color: number, scale: number) => void;

/** A hanging lantern: a little glass gourd on a thread. */
function hangLantern(ps: PropSet, emit: LanternGlow, x: number, y: number, z: number, col: number, s = 1): void {
  ps.at(x, y, z, 0, s, () => {
    emit(ps.world(0, 0, 0), col, s);
    ps.leaf.lathe([[.045,-.23],[.13,-.17],[.17,.07],[.095,.19]],8,[0,0,0],{color:col,glow:.82});
    ps.wood.lathe([[.05,-.27],[.12,-.22],[.14,-.17]],8,[0,0,0],{color:C.iron});
    ps.wood.lathe([[.20,.14],[.15,.20],[.045,.27]],8,[0,0,0],{color:C.iron,colorTop:C.plank});
    for(let k=0;k<4;k++){
      const a=k*Math.PI*.5;
      ps.wood.limb(Math.cos(a)*.12,-.18,Math.sin(a)*.12,Math.cos(a)*.16,.15,Math.sin(a)*.16,.016,.012,4,{color:C.iron});
    }
  });
}

/** A string of lanterns sagging between two points. */
function lanternString(ps: PropSet, emit: LanternGlow, ax: number, ay: number, az: number, bx: number, by: number, bz: number, n: number, cols: number[]): void {
  let px = ax, py = ay, pz = az;
  for (let i = 1; i <= n; i++) {
    const t = i / n, sag = Math.sin(t * Math.PI) * Math.hypot(bx - ax, bz - az) * 0.13;
    const x = ax + (bx - ax) * t, y = ay + (by - ay) * t - sag, z = az + (bz - az) * t;
    ps.wood.limb(px, py, pz, x, y, z, 0.022, 0.022, 3, { color: 0x3a2c20 });
    if (i < n) hangLantern(ps, emit, x, y - 0.26, z, cols[i % cols.length], 0.9);
    px = x; py = y; pz = z;
  }
}

/** A ring cut in a stone's face and lit: a flat band you can read from in front, standing in the plane z = at[2]. */
function ringGlyph(ps: PropSet, r: number, x: number, y: number, z: number, color: number, band = 0.028): void {
  ps.glowG.lathe([[r - band, -0.015], [r + band, -0.015], [r + band, 0.015], [r - band, 0.015], [r - band, -0.015]], 12, [x, y, z, Math.PI / 2, 0, 0], { color });
}

/** Two uprights and a lintel across a barrow road, with a carved sign that glows a little. */
function rib(ps: PropSet, w: number, head: number, seed: number): void {
  const S = ps.stone, o = { color: 0x7a725e, colorTop: 0xb0a88e, lumpy: 0.07, seed };
  for (const s of [-1, 1]) { S.box(0.8, head + 0.4, 0.95, [s * w, head / 2 - 0.2, 0, 0, 0, s * 0.03], o); ps.box(s * w, head / 2, 0, 0.4, head / 2, 0.48); }
  S.box(w * 2 + 1.5, 0.75, 1.1, [0, head + 0.2, 0, 0, 0, 0.012 * ((seed % 5) - 2)], { ...o, seed: seed + 1 });
  // a spiral, three rings, on the face you meet going down and the face you meet coming back; and a pale line down each post at the height of a hand
  for (const f of [-1, 1]) {
    for (let i = 0; i < 3; i++) ringGlyph(ps, 0.11 + i * 0.1, 0, head + 0.2, f * 0.56, i % 2 ? 0x8fd8ff : 0xc8f0ff);
    for (const q of [-1, 1]) ps.glowG.box(0.05, 0.5, 0.02, [q * w, 1.25, f * 0.485], { color: 0x8fd8ff });
  }
}

/** The climbing caps grow from the pit wall. Their broad, folded undersides
 * turn up into a scalloped margin visible from the preceding landing. */
function dropCapGills(ps: PropSet, radius: number, hue: FungusHue, seed: number): void {
  const positions: number[] = [], colors: number[] = [], index: number[] = [];
  const [cap, capTop] = HUES[hue];
  const flesh = new THREE.Color(lerpHex(0xe3c9a8, capTop, 0.22));
  const tint = new THREE.Color(), capLight = new THREE.Color(capTop), folds = 12;
  // Stations run from where the stalk enters the flesh to the edge of the crown.
  const stations = [[0.15, 2.40, 0.02], [0.54, 2.42, 0.24], [0.89, 2.62, 0.16],
    [0.99, 2.72, 0.065], [0.90, 2.92, 0]];
  for (let ring = 0; ring < stations.length; ring++) {
    const [reach, y, depth] = stations[ring];
    for (let j = 0; j <= folds * 2; j++) {
      const crest = j % 2 === 1;
      const angle = j * Math.PI / folds;
      const twist = ring === 1 ? 0.13 * Math.sin(angle + seed) : 0;
      // The last station meets the twelve-sided crown, including its flat chords.
      const r = radius * reach * (crest ? Math.cos(Math.PI / folds) : 1);
      const relief = crest ? depth * (0.89 + 0.11 * Math.cos(3 * angle + seed)) : 0;
      positions.push(Math.cos(angle + twist) * r, y - relief, Math.sin(angle + twist) * r);
      if (ring >= 3) tint.setHex(cap);
      else tint.copy(flesh).lerp(capLight, ring / 6);
      // The lit blade edges guide the descent; their recessed pleats retain
      // enough reflected colour to show where the stalk joins the cap.
      const light = ring >= 3 ? 1.64 : crest ? 1.91 : ring === 0 ? 1.54 : 1.42;
      tint.multiplyScalar(light / Math.max(tint.r, tint.g, tint.b));
      colors.push(tint.r, tint.g, tint.b);
      if (ring && j) {
        const outer = positions.length / 3 - 1, inner = outer - (folds * 2 + 1);
        index.push(inner - 1, outer - 1, inner, inner, outer - 1, outer);
      }
    }
  }
  const foldsMesh = new THREE.BufferGeometry();
  foldsMesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  foldsMesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  foldsMesh.setIndex(index);
  foldsMesh.computeVertexNormals();
  ps.leaf.add(foldsMesh, { painted: true, flat: true });
  foldsMesh.dispose();
}

// ---------------------------------------------------------------- the planting
const rgb = (hex: number, k: number): [number, number, number] => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };

export function buildUndergrowth(H: Heights, U: Under): { sets: Map<UnderZone, PropSet>; stars: THREE.Points; glows: CaveLight[] } {
  const glows: CaveLight[] = [];
  const pool = (x: number, z: number, radius: number, hex: number, k: number, y = H.floorAt(x, z) + 1,
    verticalReach = Math.max(3.5, radius * 0.58)): void => {
    const [r, g, b] = rgb(hex, k);
    glows.push({ x, y, z, radius, verticalReach, r, g, b });
  };
  const lantern: LanternGlow = ({ x, y, z }, color, scale) =>
    pool(x, z, 3.8 + scale, color, 0.42, y, 2.3 + scale * 1.4);
  const sets = new Map<UnderZone, PropSet>();
  const set = (z: UnderZone): PropSet => { let s = sets.get(z); if (!s) sets.set(z, (s = new PropSet())); return s; };
  const r = mulberry32(8807);

  // places to keep clear: fires, folk, the foot of every shaft, the middle of every passage
  const keep: [number, number, number][] = [];
  for (const k of Object.values(UNDER_FIRE_XZ)) if (k) keep.push([k[0], k[1], 4]);
  for (const k of Object.values(UNDER_NPCS)) keep.push([k[0], k[1], 3]);
  for (const s of SHAFTS) keep.push([s.x, s.z, s.r + 5]);
  keep.push([100, 32, 30], [-52, 14, 15], [-140, 120, 15], [-198, 108, 7], [196, -92, 9], [194, 214, 14]);
  // the shrines and pilgrims' camps on the Long Stair's landings, the bier and the toll table at the Crossroads, the two crypts
  keep.push([154, -48.6, 4.6], [159.8, -42.6, 4], [192.2, 67.3, 4.6], [193.5, 60.3, 3.6], [-192.4, 101.6, 3.6], [-206, 103, 3], [-232, 104, 6.5], [-235, 152, 6.5]);
  // the Sunken Mill's quay, its wheel and the mill wall
  keep.push([182, 228, 7.5], [189, 228, 7.5], [196, 228, 7.5], [206.5, 212, 13], [210, 200, 6], [210, 224, 6]);
  const axis = (x: number, z: number): number => {
    let best = 9;
    for (const T of TUNNELS) for (let q = 0; q < T.pts.length - 1; q++) {
      const a = T.pts[q], b = T.pts[q + 1], vx = b[0] - a[0], vz = b[1] - a[1];
      const u = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / (vx * vx + vz * vz)));
      best = Math.min(best, Math.hypot(x - a[0] - vx * u, z - a[1] - vz * u) / T.w);
    }
    return best;
  };
  for (const room of ROOMS) {
    caveFlagstones(set(room.zone), H, room);
    caveEaves(set(room.zone), H, room, axis);
  }
  const free = (x: number, z: number, pad = 0): boolean => {
    for (const k of keep) if (Math.hypot(x - k[0], z - k[1]) < k[2] + pad) return false;
    return axis(x, z) > 0.66;
  };
  const at = (x: number, z: number): { f: number; c: number; head: number; zone: UnderZone } | null => {
    const zone = U.zoneAt(x, z);
    if (!zone || !H.caveOpen(x, z)) return null;
    const f = H.floorAt(x, z), c = H.ceilAt(x, z);
    return { f, c, head: c - f, zone };
  };
  const flat = (x: number, z: number): boolean => Math.abs(H.floorAt(x + 1.2, z) - H.floorAt(x - 1.2, z)) + Math.abs(H.floorAt(x, z + 1.2) - H.floorAt(x, z - 1.2)) < 1.5;

  // what each land grows
  const FLORA: Record<UnderZone, { hues: (keyof typeof HUES)[]; rock: [number, number]; big: number; small: number; crystal: number; mites: number; tites: number; roots: number; lit: number; cry: [number, number] }> = {
    roothalls: { hues: ['teal', 'amber', 'red', 'pale'], rock: [0x4c4034, 0x7c6a52], big: 0.9, small: 2.2, crystal: 0.1, mites: 0.5, tites: 0.3, roots: 1.5, lit: 0.9, cry: [0x2f9e8a, 0x80f0c8] },
    market: { hues: ['amber', 'red', 'teal'], rock: [0x5a4634, 0x8a7052], big: 0.35, small: 1.0, crystal: 0, mites: 0.2, tites: 0.25, roots: 0.9, lit: 0.8, cry: [0xe0a040, 0xfff0b0] },
    drowned: { hues: ['pale', 'teal'], rock: [0x40524e, 0x6c8478], big: 0.2, small: 1.2, crystal: 0.3, mites: 0.5, tites: 0.6, roots: 0.3, lit: 1.0, cry: [0x2fa890, 0x88f0d0] },
    glowworm: { hues: ['blue', 'violet', 'teal'], rock: [0x333a66, 0x5a66a0], big: 0.45, small: 1.8, crystal: 0.7, mites: 0.9, tites: 1.0, roots: 0.1, lit: 1.1, cry: [0x2f6fe0, 0x78c0ff] },
    barrowroads: { hues: ['pale'], rock: [0x6a6252, 0x9a927a], big: 0, small: 0.5, crystal: 0, mites: 0.1, tites: 0, roots: 0.15, lit: 0.7, cry: [0x9ad0ff, 0xe0f4ff] },
    deep: { hues: ['violet', 'blue'], rock: [0x4a4658, 0x7a768c], big: 0.05, small: 0.7, crystal: 0.6, mites: 0.6, tites: 0.5, roots: 0, lit: 0.9, cry: [0x7a5ce0, 0xb8a4ff] },
    coldhearth: { hues: ['blue', 'pale'], rock: [0x41465c, 0x767c98], big: 0, small: 0.6, crystal: 0.9, mites: 0.8, tites: 0.9, roots: 0, lit: 0.9, cry: [0x5a9ae0, 0xa8d8ff] },
  };

  // ---- scatter, room by room and passage by passage
  const scatter = (cx: number, cz: number, rx: number, rz: number, zone: UnderZone, mul: number): void => {
    const F = FLORA[zone], ps = set(zone);
    const area = Math.PI * rx * rz, n = Math.round((area / 60) * mul);
    const pick = (): keyof typeof HUES => F.hues[Math.floor(r() * F.hues.length)];
    const tryAt = (fn: (x: number, z: number, p: { f: number; c: number; head: number }) => void, need = 0, wallish = false): void => {
      for (let k = 0; k < 6; k++) {
        const a = r() * TAU, d = Math.sqrt(r()) * (wallish ? 0.55 + r() * 0.5 : 1);
        const x = cx + Math.cos(a) * rx * d, z = cz + Math.sin(a) * rz * d;
        const p = at(x, z);
        if (!p || p.zone !== zone || p.head < 2.2 || !free(x, z, need)) continue;
        fn(x, z, p);
        return;
      }
    };
    for (let i = 0; i < n * F.big; i++) tryAt((x, z, p) => {
      if (p.head < 7 || !flat(x, z)) return;
      const h = Math.min(p.head * 0.6, 2.4 + r() * r() * 7), cr = h * (0.42 + r() * 0.2), hue = pick();
      ps.at(x, p.f, z, r() * TAU, 1, () => ps.like(`toadstool ${hue}${(zone === 'market' || zone === 'glowworm') && cr >= 1.3 && h >= 2.2 && cr < h * 1.1 ? ' ripe' : ''}`, 3, cr, h, () => toadstool(ps, h, cr, hue, 0.25 + r() * 0.3 * F.lit, Math.floor(r() * 1e4), 0.06 + r() * 0.1, zone)));
      pool(x, z, cr * 2.2 + 3, HUES[hue][1], 0.75, p.f + h);
      if (cr >= 1.3) BOUNCERS.push({ x, y: p.f + h * 1.04, z, r: cr * 0.9, power: 11 + Math.min(5, h * 0.5) });
    }, 2.5);
    for (let i = 0; i < n * F.small; i++) tryAt((x, z, p) => {
      const hue = pick();
      ps.at(x, p.f, z, 0, 1, () => shrooms(ps, r, 3 + Math.floor(r() * 5), 0.35 + r() * 0.5, hue, (0.7 + r() * 0.9) * F.lit,
        (dx, dz, capHeight) => {
          const stemX = x + dx, stemZ = z + dz;
          const floor = H.floorAt(stemX, stemZ);
          const foot = floor + U.treadLift(stemX, floor, stemZ);
          return foot + capHeight <= H.ceilAt(stemX, stemZ) ? foot - p.f : null;
        }));
      // The ambient pool shades the actual rock and stair meshes.
      pool(x, z, 4.5, HUES[hue][1], 0.6, p.f + 0.55);
    });
    for (let i = 0; i < n * F.crystal; i++) tryAt((x, z, p) => {
      const yaw = r() * TAU, height = 0.7 + r() * r() * 2.2;
      ps.at(x, p.f, z, yaw, 1, () => ps.like(`crystals ${F.cry[0]}`, 3, height, height, () => crystals(ps, r, height, F.cry[0], F.cry[1], (0.5 + r() * 0.7) * F.lit)));
      pool(x, z, 7, F.cry[0], 0.8, p.f + height * 0.6);
    }, 0.5, true);
    for (let i = 0; i < n * F.mites; i++) tryAt((x, z, p) => {
      const h = Math.min(p.head * 0.5, 1 + r() * r() * 5);
      const crossing = zone === 'glowworm' ? crossingAt(x, z) : undefined;
      ps.at(x, p.f, z, 0, 1, () => crossing ? stalagmite(ps, r, h, 0.3 + h * 0.16, F.rock[0], F.rock[1], crossing) : ps.like(`stalagmite ${zone}`, 5, 0.3 + h * 0.16, h, () => stalagmite(ps, r, h, 0.3 + h * 0.16, F.rock[0], F.rock[1])));
    }, 1, true);
    for (let i = 0; i < n * F.tites; i++) tryAt((x, z, p) => {
      if (p.head < 6) return;
      const h = Math.min(p.head * 0.4, 1.2 + r() * r() * 7);
      ps.at(x, p.c, z, 0, 1, () => ps.like(`stalactite ${zone}`, 5, 0.3 + h * 0.13, h, () => stalactite(ps, r, h, 0.3 + h * 0.13, F.rock[0], F.rock[1])));
    }, -3);
    for (let i = 0; i < n * F.roots; i++) tryAt((x, z, p) => {
      const pillar = p.head < 16 && r() < 0.4 && flat(x, z);
      const drop = pillar ? p.head + 0.6 : Math.min(p.head - 3.4, 3 + r() * 12);
      if (drop < 2.5) return;
      ps.at(x, p.c, z, 0, 1, () => { const thick = pillar ? 0.5 + r() * 0.5 : 0.22 + r() * 0.3; ps.like(pillar ? 'root pillar' : 'root', pillar ? 4 : 8, thick, drop, () => root(ps, r, drop, thick, pillar)); });
      if (pillar) ps.cyl(x, p.f + p.head / 2, z, 0.6, p.head / 2);
    }, 1.5);
  };
  for (const R of ROOMS) if (!R.pit) scatter(R.x, R.z, R.r * 0.97, (R.rz ?? R.r) * 0.97, R.zone, 1);
  for (const T of TUNNELS) for (let q = 0; q < T.pts.length - 1; q++) {
    const a = T.pts[q], b = T.pts[q + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 12));
    for (let i = 0; i < n; i++) { const u = (i + 0.5) / n; scatter(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, T.w * 1.1 + 2, T.w * 1.1 + 2, T.zone, T.stairs ? 1.4 : 2.2); }
  }

  // Long passages have different roof silhouettes. Root bundles follow the
  // vaulted ceiling. In the drowned channels, calcite curtains rise from the
  // wall; they leave the middle open to swimmers and the light at either end.
  const eaveDice = mulberry32(72091);
  for (const tunnel of TUNNELS) {
    if (!['roothalls','drowned','glowworm'].includes(tunnel.zone)) continue;
    const ps = set(tunnel.zone);
    for (let i=1;i<tunnel.pts.length;i++) {
      const a=tunnel.pts[i-1], b=tunnel.pts[i], dx=b[0]-a[0], dz=b[1]-a[1], len=Math.hypot(dx,dz);
      for (let along=4;along<len;along+=10+eaveDice()*7) {
        const dir=eaveDice()<0.5?-1:1, reach=tunnel.w*(0.60+eaveDice()*0.18);
        const x=a[0]+dx*along/len-dz*reach*dir/len, z=a[1]+dz*along/len+dx*reach*dir/len;
        const roof=H.ceilAt(x,z), head=roof-H.floorAt(x,z);
        if(head<3.6 || H.isHole(x,z)) continue;
        const drop=Math.min(head-2.7,1.15+eaveDice()*1.20);
        ps.at(x,roof,z,Math.atan2(dx,dz),1,()=>{
          if(tunnel.zone==='roothalls') {
            root(ps,eaveDice,drop,0.19+eaveDice()*0.16,false);
            return;
          }
          const colors=FLORA[tunnel.zone].rock;
          for(let flute=0;flute<4;flute++) {
            const offset=(flute-1.5)*0.38, length=drop*(0.50+eaveDice()*0.50);
            ps.stone.sweep([[0,0.36,offset,0.40],[-dir*0.16,-length*0.38,offset,0.29],
              [-dir*0.25,-length*0.78,offset+0.05,0.14],[-dir*0.29,-length,offset+0.06,0.02]],
              5,{color:colors[1],colorTop:colors[0],flat:true},0.62);
          }
        });
      }
    }
  }

  // ---- where the roots part: a great soft cap to land on, a ring of lesser ones
  {
    const ps = set('roothalls'), sx = -170, sz = -28, f = H.floorAt(sx, sz);
    ps.at(sx, f, sz, 0.4, 1, () => toadstool(ps, 3.2, 6.2, 'red', 0.45, 77));
    BOUNCERS.push({ x: sx, y: f + 3.2 * 1.04, z: sz, r: 5.8, power: 8.5 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.3, d = 9.5 + (i % 3) * 2.6, x = sx + Math.cos(a) * d, z = sz + Math.sin(a) * d, h = 1.4 + (i % 4) * 0.8;
      ps.at(x, H.floorAt(x, z), z, a, 1, () => toadstool(ps, h, h * 0.62, (['teal', 'amber', 'red'] as const)[i % 3], 0.5, i * 13, 0.1));
      if (h * 0.62 >= 1.3) BOUNCERS.push({ x, y: H.floorAt(x, z) + h * 1.04, z, r: h * 0.56, power: 11 });
    }
    // the oak's own roots come down round the hole
    const c = H.ceilAt(sx + 8, sz);
    for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU, x = sx + Math.cos(a) * 7.5, z = sz + Math.sin(a) * 7.5; ps.at(x, H.ceilAt(x, z), z, 0, 1, () => root(ps, r, 10 + (i % 3) * 7, 0.6, false)); }
    void c;
  }

  // ---- the Toadstool Drop: caps down the pit, each a hop from the last
  {
    const ps = set('roothalls'), pit = U.room('toad_pit');
    const top = U.room('toad_top').floor;
    let a = Math.atan2(-89 - pit.z, -219 - pit.x) + 0.5;
    for (let y = top - 7, i = 0; y > pit.floor + 5; y -= 7.5, i++) {
      const d = 6.2 - (i % 2) * 1.6, x = pit.x + Math.cos(a) * d, z = pit.z + Math.sin(a) * d, cr = 3.3 - (i % 3) * 0.3;
      const wx = pit.x + Math.cos(a) * 12.5, wz = pit.z + Math.sin(a) * 12.5;
      const hue = (['red', 'amber', 'teal', 'violet'] as const)[i % 4];
      ps.wood.limb(wx, y - 5, wz, x, y - 0.5, z, 0.75, 0.5, 7, { color: 0xb8ac8c, colorTop: 0xf0e6cc, lumpy: 0.07, seed: i });
      ps.at(x, y - 3, z, a, 1, () => {
        const [c0, c1, sp] = HUES[hue];
        dropCapGills(ps, cr, hue, i);
        ps.leaf.lathe([[cr * 0.9, 2.92], [cr * 0.6, 3.1], [cr * 0.25, 3.17], [0, 3.18]], 12, [0, 0, 0], { color: c0, colorTop: c1, glow: 0.45 });
        for (let k = 0; k < 8; k++) { const b = k * 2.4 + i, dd = cr * (0.25 + 0.55 * ((k * 0.618) % 1)); ps.leaf.ico(cr * 0.09, 0, [Math.cos(b) * dd, 3.18 - 0.5 * (dd / cr) * (dd / cr), Math.sin(b) * dd, 0, 0, 0, 1, 0.4, 1], { color: sp, glow: 0.9 }); }
        ps.cyl(0, 2.85, 0, cr * 0.92, 0.3);
      });
      BOUNCERS.push({ x, y: y + 0.18, z, r: cr * 0.9, power: 7.5 });
      TOAD_CAPS.push({ x, y: y + 0.18, z, r: cr });
      a += 1.25;
    }
    // a soft bed at the bottom, and a root to ride back up
    ps.at(pit.x, pit.floor, pit.z, 0, 1, () => toadstool(ps, 1.6, 5.5, 'pale', 0.6, 5));
    BOUNCERS.push({ x: pit.x, y: pit.floor + 1.66, z: pit.z, r: 5, power: 7 });
    const bx = pit.x + 9.5, bz = pit.z + 3, tx = -218, tz = -87.5;
    ps.wood.limb(bx, pit.floor - 0.5, bz, tx + 1, top + 9, tz - 1, 0.3, 0.2, 6, { color: 0x4a3626, colorTop: 0x6e5236, lumpy: 0.05 });
    ZIPLINES.push({ id: 'toad_root', a: [bx, pit.floor + 0.2, bz], b: [tx, top + 0.3, tz], speed: 11, label: 'Ride the root up' });
  }

  // ---- the Updraft Hall's west vent, where the warm wind takes a rider up (src/game/updraftride.ts): a kerbed mouth
  // in the floor, the air over it drawn rising all the way to the roof, and ribbon poles that stream straight up
  {
    const ps = set('glowworm'), { x, z } = UPDRAFT_FOOT, f = H.floorAt(x, z), top = Math.min(60, H.ceilAt(x, z) - f - 1);
    ps.at(x, f, z, 0, 1, () => { ventKerb(ps, 2.1, 10, 5300); windColumn(ps, top, 1.5, 5301); });
    for (const [dx, dz, sd] of [[-3.4, 1.2, 5302], [-2.2, -3.1, 5303], [1.6, 3.4, 5304]] as const) {
      if (H.caveOpen(x + dx, z + dz)) ps.at(x + dx, H.floorAt(x + dx, z + dz), z + dz, 0.6, 1, () => windRibbons(ps, sd));
    }
    pool(x, z, 9, 0xffc66e, 0.9);
  }

  // ---- the Root Swings: hanging roots over the chasm, and a root to climb out by
  {
    const ps = set('glowworm'), pit = U.room('swing_pit');
    const ax = 86, az = -126, bx = 44, bz = -162, len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
    const mid = (pit.x - ax) * dx + (pit.z - az) * dz, yaw = Math.atan2(dx, dz);
    for (let i = 0; i < 5; i++) {
      const s = mid + (i - 2) * 6.6, x = ax + dx * s, z = az + dz * s;
      const tip = 100.6 - (i - 2) * 0.5, L = 13, py = tip + L, c = H.ceilAt(x, z);
      ps.wood.limb(x, c + 0.6, z, x, py, z, 0.45, 0.22, 6, { color: 0x4a3626, colorTop: 0x6e5236, lumpy: 0.05, seed: i });
      ps.leaf.ico(0.5, 1, [x, py, z, 0, 0, 0, 1, 0.7, 1], { color: 0x3f7a4a, colorTop: 0x7fc06a, lumpy: 0.2 });
      SWINGS.push({ id: `swing_${i}`, pivot: [x, py, z], length: L, yaw });
    }
    const ex = pit.x - dz * 11, ez = pit.z + dx * 11, lx = ax + dx * (mid - 19) - dz * 3, lz = az + dz * (mid - 19) + dx * 3;
    ps.wood.limb(ex, pit.floor - 0.5, ez, lx, H.floorAt(lx, lz) + 7, lz, 0.3, 0.2, 6, { color: 0x4a3626, colorTop: 0x6e5236 });
    ZIPLINES.push({ id: 'swing_root', a: [ex, pit.floor + 0.2, ez], b: [lx, H.floorAt(lx, lz) + 0.3, lz], speed: 10, label: 'Climb the root' });
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, x = pit.x + Math.cos(a) * 9, z = pit.z + Math.sin(a) * 9; ps.at(x, pit.floor, z, a, 1, () => toadstool(ps, 2 + (i % 3), 2.2 + (i % 2) * 0.8, i % 2 ? 'blue' : 'violet', 0.6, i * 7, 0.08, 'glowworm')); BOUNCERS.push({ x, y: pit.floor + (2 + (i % 3)) * 1.04, z, r: 2 + (i % 2) * 0.7, power: 12 }); }
  }

  // The flooded gallery of the Drowned Steps stands along the south wall of
  // the basin. The raft sweeps north of it; the oldest broken bay opens onto
  // the water and the tide line runs across the surviving piers.
  {
    const ps = set('drowned'), stone = ps.stone;
    drownedLandings(ps, H, U.waterAt(146, 186));
    const deck = 123.83, z = 206.0, x0 = 136.5, span = 5.4;
    for (let i = 0; i < 4; i++) {
      const x = x0 + i*span, foot = H.floorAt(x,z)-0.42;
      const top = i === 0 ? 121.64 : deck;
      if (H.ceilAt(x,z) < top + 2.9) continue;
      stone.lathe([[0.93,foot],[0.87,foot+0.52],[0.68,foot+0.68],[0.57,top-0.36],
        [0.80,top-0.22],[0.89,top]],8,[x,0,z,0,0.21,0],{color:0x334e52,colorTop:0x899384,flat:true});
      if (foot < 120.49) stone.lathe([[0.72,120.36],[0.73,120.48],[0.69,120.65]],8,
        [x,0,z,0,0.21,0],{color:0x36554c,colorTop:0x78835e});
      for (let j = 0; j < 3; j++) {
        const a = 1.2 + j * 1.88 + i * 0.44, y = top - 0.19 - j * 0.29;
        const lx = x + Math.cos(a)*0.65, lz = z + Math.sin(a)*0.65;
        ps.leaf.ico(1,0,[lx,y,lz,0,-a,0,0.41,0.105,0.28],
          {color:0x638d7d,colorTop:0x9ac8ae,glow:j===1?0.08:0});
      }
      if (i === 1 || i === 3) pool(x,z,8,0x86c9ac,0.55,top - 0.45);
      ps.cyl(x,(foot+top)/2,z,0.65,(top-foot)/2);
    }
    for (let spanIndex = 1; spanIndex < 3; spanIndex++) {
      const x = x0 + (spanIndex+0.5)*span, radius = span/2;
      for (let j = 0; j < 9; j++) {
        const angle = (j+0.5)*Math.PI/9;
        stone.box(1.03,0.70,j===4?1.42:1.20,[x+Math.cos(angle)*radius,deck+Math.sin(angle)*radius*0.84,z,
          0,0,angle-Math.PI/2],{color:j%3?0x687770:0x5c6f6b,colorTop:0x9e9f88,lumpy:0.042,flat:true,seed:31+j});
      }
      for(let j = 0; j < 3; j++) {
        const px = x+(j-1)*0.91;
        ps.leaf.sweep([[px,deck+2.52,z+0.13,0.20],[px+0.13,deck+2.28,z+0.56,0.16],
          [px+0.11,deck+1.92-j*0.09,z+0.61,0.054]],4,{color:0x7c9770,colorTop:0x476b53});
      }
    }
  }

  // ---- the Lantern Market
  {
    const ps = set('market'), cx = -50, cz = 10;
    const fl = (x: number, z: number): number => H.floorAt(x, z);
    const face = (x: number, z: number): number => Math.atan2(-52 - x, 14 - z);
    const houses: [number, number, number, keyof typeof HUES][] = [[-78, -6, 1.15, 'red'], [-82, 16, 1.0, 'amber'], [-70, 34, 1.1, 'teal'], [-48, 41, 0.95, 'red'], [-26, 30, 1.05, 'violet'], [-22, -8, 1.0, 'amber'], [-40, -22, 1.2, 'red'], [-62, -19, 0.9, 'teal']];
    houses.forEach(([x, z, s, hue], i) => { ps.at(x, fl(x, z), z, face(x, z), 1, () => shroomHouse(ps, s, hue, i + 1)); keep.push([x, z, 5]); });
    marketVault(ps, H);
    // stalls in a ring round the hearth, each with its clutter
    const cols: [number, number][] = [[0xb8402c, 0xf2ead8], [C.clothGreen, 0xf2ead8], [0x3a6ea8, 0xf2ead8], [0xd8a030, 0x7a3a26], [0x8a4aa8, 0xf2e2f0], [0x2a8a80, 0xf2ead8]];
    for (let i = 0; i < 6; i++) {
      // (the one that would stand in the root lift's doorway steps back along the ring)
      let a = 0.5 + (i / 6) * TAU;
      const d = 13.5 + (i % 2) * 2.5;
      if (Math.hypot(-52 + Math.cos(a) * d - LIFT_FOOT[0], 14 + Math.sin(a) * d - LIFT_FOOT[1]) < 7) a -= 0.4;
      const x = -52 + Math.cos(a) * d, z = 14 + Math.sin(a) * d;
      ps.at(x, fl(x, z), z, face(x, z), 1, () => {
        stall(ps, cols[i][0], cols[i][1]);
        if (i % 2) { barrel(ps, 1.9, 0.3); basket(ps, -1.8, 0.5, 0, 1.1); } else { crate(ps, -1.9, 0.2); crate(ps, -1.8, 0.3, 0.7, 0.5, 0.4); basket(ps, 1.8, 0.6); }
        marketGoods(ps, i, cols[i][0], cols[i][1]);
        for (const s of [-1, 1]) hangLantern(ps, lantern, s * 1.1, 2.2, 0.75, [0xffc46b, 0x8fe8c8][(i + (s > 0 ? 1 : 0)) % 2]);
      });
    }
    ps.spot('npc:glim', UNDER_NPCS.glim[0], fl(UNDER_NPCS.glim[0], UNDER_NPCS.glim[1]), UNDER_NPCS.glim[1], UNDER_NPCS.glim[2]);
    // lantern strings from tall poles to the housetops
    LANTERN_POLES.forEach(([x, z], i) => {
      const y = fl(x, z);
      ps.wood.limb(x, y - 0.3, z, x + 0.15, y + 7.2, z, 0.16, 0.1, 5, { color: C.timber, colorTop: C.plank });
      ps.cyl(x, y + 1.5, z, 0.2, 1.6);
      hangLantern(ps, lantern, x + 0.15, y + 7.5, z, 0xffd27a, 1.6);
      const [nx, nz] = LANTERN_POLES[(i + 1) % LANTERN_POLES.length];
      lanternString(ps, lantern, x + 0.15, y + 7.1, z, nx + 0.15, fl(nx, nz) + 7.1, nz, 9, [0xffc46b, 0xff9a6a, 0x8fe8c8, 0xffe2a0]);
      lanternString(ps, lantern, x + 0.15, y + 7.1, z, -52, fl(-52, 18) + 9.5, 18 - 0.01 * i, 7, [0xffc46b, 0xffe2a0]);
    });
    // the elder's seat: a throne of roots on a low mound
    {
      const [x, z, ry] = UNDER_NPCS.rootwhistle, y = fl(x, z);
      ps.at(x, y, z, ry, 1, () => {
        ps.stone.cyl(2.6, 3.0, 0.4, 10, [0, -0.1, 0], { color: 0x6a5a48, colorTop: 0x9a8668, lumpy: 0.05, flat: true });
        for (let i = 0; i < 7; i++) { const a = Math.PI + (i - 3) * 0.32; ps.wood.limb(Math.sin(a) * 1.9, 0.2, Math.cos(a) * 1.9, Math.sin(a) * (1.2 - Math.abs(i - 3) * 0.1), 3.4 - Math.abs(i - 3) * 0.5, Math.cos(a) * 1.3, 0.24, 0.1, 5, { color: 0x4a3626, colorTop: 0x7a5a3a, lumpy: 0.03 }); }
        ps.leaf.ico(0.9, 1, [0, 3.5, -1.2, 0, 0, 0, 1.6, 0.6, 1], { color: 0x3f7a4a, colorTop: 0x8fd070, lumpy: 0.2 });
        hangLantern(ps, lantern, -1.5, 2.6, -0.6, 0x8fe8c8, 1.3); hangLantern(ps, lantern, 1.5, 2.3, -0.7, 0xffc46b, 1.3);
        ps.cyl(0, 0.1, 0, 2.7, 0.2);
        ps.box(0, 1.2, -1.6, 1.6, 1.4, 0.3);
        ps.spot('npc:rootwhistle', 0, 0.3, -0.3, 0);
      });
    }
    // benches, a well of glow-water, barrels of mushroom ale
    for (const [x, z] of [[-58, 22], [-46, 8], [-60, 8]] as const) ps.at(x, fl(x, z), z, face(x, z) + Math.PI, 1, () => bench(ps));
    ps.at(-44, fl(-44, 14), 14, 0.3, 1, () => { barrel(ps, 0, 0); barrel(ps, 0.95, 0.2); barrel(ps, 0.45, 0.1, 0.95, 0.9); crate(ps, -1.1, 0.3); });
    // the root lift's foot: a ring of roots and its keeper's post
    {
      const [lx, lz] = LIFT_FOOT, y = fl(lx, lz);
      marketLiftDock(ps, H, lx, lz);

      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.3; ps.wood.limb(lx + Math.cos(a) * 3.3, y - 0.4, lz + Math.sin(a) * 3.3, lx + Math.cos(a + 0.4) * 2.9, y + 2.2 + (i % 2), lz + Math.sin(a + 0.4) * 2.9, 0.3, 0.14, 5, { color: 0x4a3626, colorTop: 0x7a5a3a }); if (i !== 2 && i !== 3) ps.cyl(lx + Math.cos(a) * 3.2, y + 1, lz + Math.sin(a) * 3.2, 0.3, 1.2); }
      ps.spot('npc:burdock', UNDER_NPCS.burdock[0], fl(UNDER_NPCS.burdock[0], UNDER_NPCS.burdock[1]), UNDER_NPCS.burdock[1], UNDER_NPCS.burdock[2]);
      ps.spot('lift:bottom', lx, y, lz);
    }
    void cx; void cz;
  }

  // ---- the barrow roads: stone ribs down every passage, pillars and a high seat in the King's Hall
  {
    const ps = set('barrowroads');
    let k = 0;
    for (const T of TUNNELS) {
      if (T.zone !== 'barrowroads') continue;
      for (let q = 0; q < T.pts.length - 1; q++) {
        const a = T.pts[q], b = T.pts[q + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 7.5));
        const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
        for (let i = 0; i < n; i++) {
          const u = (i + 0.5) / n, x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u;
          if (!H.caveOpen(x, z) || H.isHole(x, z)) continue;
          ps.at(x, H.floorAt(x, z), z, yaw, 1, () => rib(ps, T.w * 0.78, Math.min(T.head * 0.72, H.ceilAt(x, z) - H.floorAt(x, z) - 0.9), k++));
        }
      }
    }
    const K = U.room('kings_hall'), fy = (x: number, z: number): number => H.floorAt(x, z);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + 0.31, x = K.x + Math.cos(a) * 15.5, z = K.z + Math.sin(a) * 15.5, y = fy(x, z), top = H.ceilAt(x, z) - y;
      ps.at(x, y, z, a, 1, () => {
        ps.stone.cyl(1.0, 1.25, 0.6, 8, [0, -0.2, 0], { color: 0x6a6252, colorTop: 0x9a927a, flat: true });
        ps.stone.cyl(0.72, 0.82, top, 8, [0, 0.3, 0], { color: 0x7a725e, colorTop: 0xb0a88e, lumpy: 0.05, seed: i });
        for (let q = 0; q < 2; q++) ps.glowG.cyl(0.84, 0.84, 0.06, 8, [0, 2.2 + q * 0.5, 0], { color: 0x8fd8ff }, true);
        ps.cyl(0, top / 2, 0, 0.85, top / 2);
      });
    }
    const tx = K.x + 17, tz = K.z - 2;
    ps.at(tx, fy(tx, tz), tz, -Math.PI / 2, 1, () => {
      const S = ps.stone, o = { color: 0x7a725e, colorTop: 0xb8b094, lumpy: 0.05 };
      S.box(7, 0.45, 5, [0, 0.05, 0], o); S.box(5.4, 0.45, 3.6, [0, 0.45, -0.4], o);
      S.box(2.0, 0.9, 1.6, [0, 1.1, -0.8], o); S.box(2.4, 3.6, 0.6, [0, 2.4, -1.8], { ...o, seed: 4 });
      for (const s of [-1, 1]) S.box(0.5, 1.6, 1.6, [s * 1.2, 1.4, -0.8], o);
      for (let i = 0; i < 5; i++) S.box(0.3, 0.5 + (i % 2) * 0.3, 0.3, [-0.9 + i * 0.45, 4.4, -1.8], { color: 0xb09a52, colorTop: 0xf0d27a, glow: 0.3 });
      ps.box(0, 0.25, 0, 3.5, 0.25, 2.5); ps.box(0, 1.2, -1.2, 1.3, 1.6, 0.9);
      ps.spot('boss:barrow', 0, 0.7, 2.2, 0);
    });

    // ---- the hall is a king's grave, and was furnished like one
    const kr = mulberry32(4117), S = ps.stone, W = ps.wood, Gl = ps.glowG;
    const rockO = { color: 0x7a725e, colorTop: 0xb0a88e, lumpy: 0.06, flat: true };
    const ang = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    const DOOR = Math.PI, CAMP = Math.atan2(102 - K.z, -145 - K.x);
    const candle = (x: number, y: number, z: number, h: number): void => {
      W.cyl(0.05, 0.06, h, 6, [x, y, z], { color: 0xe9dfc2, colorTop: 0xfaf3dc });
      Gl.ico(0.055, 0, [x, y + h + 0.07, z, 0, 0, 0, 0.8, 1.5, 0.8], { color: C.glowHot });
    };
    // a ring of orthostats against the rock, every other pair bridged by a lintel, the old spirals cut in their faces
    const NO = 22;
    for (let i = 0; i < NO; i++) {
      const a = (i / NO) * TAU + 0.14;
      if (ang(a, DOOR) < 0.4) continue;
      const x = K.x + Math.cos(a) * 21.4, z = K.z + Math.sin(a) * 21.4;
      if (!H.caveOpen(x, z)) continue;
      const y = fy(x, z), top = H.ceilAt(x, z) - y, h = Math.min(top + 0.4, 5.6 + kr() * 2.4), w = 3.3 + kr() * 0.7;
      ps.at(x, y, z, Math.atan2(-Math.cos(a), -Math.sin(a)), 1, () => {
        S.box(w, h + 0.5, 0.95, [0, h / 2 - 0.25, 0, (kr() - 0.5) * 0.05, (kr() - 0.5) * 0.08, (kr() - 0.5) * 0.04], { ...rockO, seed: 4200 + i });
        ps.box(0, h / 2, 0, w / 2, h / 2, 0.5);
        if (i % 2 === 0) for (let k = 0; k < 30; k++) { const t = k * 0.5, rr = 0.07 + k * 0.021; Gl.box(0.07, 0.07, 0.03, [Math.cos(t) * rr, Math.min(h - 0.9, 3.3) + Math.sin(t) * rr, 0.5, 0, 0, t], { color: 0x6fc8e8 }); }
        else if (h > 4.6) S.box(w + 3.2, 0.8, 1.2, [w * 0.5 + 0.2, h + 0.1, 0, 0, 0, (kr() - 0.5) * 0.04], { ...rockO, seed: 4240 + i });
      });
    }
    // six sleepers on their biers in the aisle behind the pillars, a pale line of the old light round every lid
    let lain = 0;
    for (let i = 0; i < 10 && lain < 6; i++) {
      const a = ((i + 0.5) / 10) * TAU + 0.31;
      if (ang(a, DOOR) < 0.5 || ang(a, 0) < 0.55 || ang(a, CAMP) < 0.3) continue;
      const x = K.x + Math.cos(a) * 18.7, z = K.z + Math.sin(a) * 18.7;
      if (!H.caveOpen(x, z)) continue;
      const n = lain++;
      ps.at(x, fy(x, z), z, Math.atan2(-Math.cos(a), -Math.sin(a)) + Math.PI / 2, 1, () => {
        S.box(1.5, 0.3, 3.0, [0, 0.1, 0], rockO);
        S.box(1.15, 0.6, 2.6, [0, 0.52, 0], { ...rockO, seed: 4300 + n });
        S.box(1.3, 0.16, 2.75, [0, 0.9, 0], { color: 0x8a826c, colorTop: 0xc4bca0, flat: true });
        Gl.box(1.34, 0.035, 2.79, [0, 0.82, 0], { color: 0x8fd8ff });
        // the sleeper, carved: head, breast, the long line of the legs, a round shield and a sword laid along it
        S.ico(0.2, 1, [0, 1.12, 1.02, 0, 0, 0, 1, 0.8, 1.1], { color: 0x9a927a, colorTop: 0xc8c0a6 });
        S.ico(0.34, 1, [0, 1.06, 0.42, 0, 0, 0, 1.15, 0.5, 1.5], { color: 0x9a927a, colorTop: 0xc8c0a6 });
        S.ico(0.28, 1, [0, 1.02, -0.55, 0, 0, 0, 1.0, 0.45, 2.6], { color: 0x9a927a, colorTop: 0xc8c0a6 });
        W.cyl(0.36, 0.36, 0.07, 10, [0, 1.2, 0.3, 0.08, 0, 0], { color: n % 2 ? 0x3f6fae : 0x8a3f3a, colorTop: n % 2 ? 0x5a8fd0 : 0xb85a4a });
        W.cyl(0.09, 0.11, 0.06, 6, [0, 1.27, 0.3, 0.08, 0, 0], { color: C.brass });
        W.box(0.07, 0.03, 1.5, [0.34, 1.12, -0.2], { color: 0xb8bcc4 }); W.box(0.3, 0.04, 0.07, [0.34, 1.13, 0.42], { color: C.brass });
        candle(-0.5, 0.98, 1.2, 0.2 + kr() * 0.15); candle(0.52, 0.98, -1.2, 0.16 + kr() * 0.15);
        ps.box(0, 0.5, 0, 0.75, 0.5, 1.5);
      });
    }
    // grave goods heaped at the feet of the orthostats: jars, a spill of gold, shields and spears, and candles still burning
    for (let i = 0; i < NO; i++) {
      const a = (i / NO) * TAU + 0.14 + (kr() - 0.5) * 0.08;
      if (ang(a, DOOR) < 0.45 || ang(a, 0) < 0.3) continue;
      const x = K.x + Math.cos(a) * 20.2, z = K.z + Math.sin(a) * 20.2;
      if (!H.caveOpen(x, z)) continue;
      ps.at(x, fy(x, z), z, Math.atan2(-Math.cos(a), -Math.sin(a)), 1, () => {
        const kind = i % 4;
        if (kind === 0) {
          for (let k = 0; k < 3; k++) { const sc = 0.7 + kr() * 0.6, jx = -0.8 + k * 0.8 + (kr() - 0.5) * 0.2; W.lathe([[0, 0], [0.2, 0], [0.34, 0.3], [0.3, 0.62], [0.16, 0.74], [0.2, 0.84], [0, 0.84]], 8, [jx, 0, (kr() - 0.5) * 0.4, 0, 0, 0, sc, sc, sc], { color: [0x9a6a4a, 0x7a5a48, 0xa87a52][k], colorTop: 0xc49a6a, flat: true }); }
          candle(0.9, 0, 0.5, 0.3); candle(1.05, 0, 0.3, 0.2);
        } else if (kind === 1) {
          S.ico(0.7, 1, [0, 0.05, 0.1, 0, kr() * 6, 0, 1.3, 0.34, 1], { color: 0xb8922e, colorTop: 0xf0cf62, lumpy: 0.12, flat: true, glow: 0.12 });
          for (let k = 0; k < 9; k++) { const t = kr() * TAU, d = 0.5 + kr() * 0.7; W.cyl(0.07, 0.07, 0.025, 6, [Math.cos(t) * d, 0.02 + (d < 0.8 ? 0.16 : 0), 0.1 + Math.sin(t) * d * 0.7, kr() * 0.4, 0, kr() * 0.4], { color: 0xe8c04a, glow: 0.2 }); }
          W.cyl(0.19, 0.17, 0.14, 8, [0.1, 0.3, 0.1, 0.1, 0, 0.12], { color: 0xe8c04a, glow: 0.3 }, true);
          for (let k = 0; k < 5; k++) { const t = (k / 5) * TAU; W.cone(0.035, 0.1, 4, [0.1 + Math.cos(t) * 0.18, 0.43, 0.1 + Math.sin(t) * 0.18], { color: 0xf0cf62, glow: 0.3 }); }
        } else if (kind === 2) {
          W.cyl(0.62, 0.62, 0.08, 10, [-0.4, 0.62, -0.42, Math.PI / 2 - 0.28, 0, 0], { color: 0x3f6fae, colorTop: 0x5a8fd0 });
          W.cyl(0.16, 0.2, 0.08, 6, [-0.4, 0.64, -0.36, Math.PI / 2 - 0.28, 0, 0], { color: C.brass });
          for (const sx of [0.5, 0.85]) { W.limb(sx, 0, -0.1, sx + 0.1, 3.1, -0.5, 0.03, 0.03, 4, { color: 0x6a4e34 }); W.cone(0.06, 0.34, 4, [sx + 0.1, 3.1, -0.5, -0.13, 0, 0], { color: 0xb8bcc4 }); }
        } else {
          S.box(1.1, 0.5, 0.7, [0, 0.25, 0, 0, 0.2, 0], { ...rockO, seed: 4400 + i });
          W.lathe([[0, 0], [0.22, 0], [0.3, 0.1], [0.26, 0.14], [0, 0.05]], 8, [0, 0.5, 0], { color: 0x8a5a3a });
          for (let k = 0; k < 4; k++) candle(-0.42 + k * 0.28 + (kr() - 0.5) * 0.06, 0.5, 0.2 * (k % 2 ? 1 : -1), 0.14 + kr() * 0.22);
        }
      });
    }
    // banners down every pillar, the king's blue and his gold turn about
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + 0.31, x = K.x + Math.cos(a) * 14.55, z = K.z + Math.sin(a) * 14.55, y = fy(x, z);
      ps.at(x, y, z, Math.atan2(-Math.cos(a), -Math.sin(a)), 1, () => {
        const blue = i % 2 === 0;
        W.box(1.25, 0.08, 0.08, [0, 6.6, 0], { color: 0x4a3626 });
        W.box(1.05, 2.9, 0.04, [0, 5.1, 0.02, 0.03, 0, 0], { color: blue ? 0x2f5590 : 0xb8882e, colorTop: blue ? 0x4d7fc4 : 0xe2b23c, sway: [0.5, 0.04] });
        W.box(1.05, 0.14, 0.05, [0, 6.2, 0.03], { color: blue ? 0xe2b23c : 0x2f5590 });
        for (let k = 0; k < 3; k++) W.cone(0.19, 0.42, 3, [-0.35 + k * 0.35, 3.66, 0.02, Math.PI, 0, 0, 1, 1, 0.12], { color: blue ? 0x2f5590 : 0xb8882e });
        for (let k = 0; k < 16; k++) { const t = k * 0.6, rr = 0.05 + k * 0.016; W.box(0.05, 0.05, 0.02, [Math.cos(t) * rr, 5.2 + Math.sin(t) * rr, 0.05, 0, 0, t], { color: blue ? 0xf0cf62 : 0x2f5590 }); }
      });
    }
    // a great wheel of candles hung over the middle of the floor on four chains
    {
      const cy = fy(K.x, K.z), roof = H.ceilAt(K.x, K.z) - cy, hy = Math.min(8.2, roof - 3);
      ps.at(K.x, cy, K.z, 0, 1, () => {
        for (let k = 0; k < 16; k++) {
          const t0 = (k / 16) * TAU, t1 = ((k + 1) / 16) * TAU;
          W.limb(Math.cos(t0) * 3.1, hy, Math.sin(t0) * 3.1, Math.cos(t1) * 3.1, hy, Math.sin(t1) * 3.1, 0.09, 0.09, 5, { color: C.iron });
          candle(Math.cos(t0) * 3.1, hy + 0.08, Math.sin(t0) * 3.1, 0.3 + (k % 3) * 0.08);
        }
        for (let k = 0; k < 4; k++) {
          const t = (k / 4) * TAU + 0.4;
          W.limb(Math.cos(t) * 3.1, hy, Math.sin(t) * 3.1, -Math.cos(t) * 3.1, hy, -Math.sin(t) * 3.1, 0.05, 0.05, 4, { color: C.iron });
          W.limb(Math.cos(t) * 3.1, hy, Math.sin(t) * 3.1, 0, Math.min(roof + 0.5, hy + 4.2), 0, 0.035, 0.035, 4, { color: C.iron });
        }
        W.limb(0, Math.min(roof + 0.5, hy + 4.2), 0, 0, roof + 0.6, 0, 0.05, 0.05, 4, { color: C.iron });
        Gl.ico(0.26, 1, [0, hy - 0.5, 0, 0, 0, 0, 1, 1.4, 1], { color: 0x8fd8ff });
        W.limb(0, hy, 0, 0, hy - 0.3, 0, 0.03, 0.03, 4, { color: C.iron });
        // and under it, the king's spiral set in the floor in pale stones
        for (let t = 2.6, k = 0; k < 190; k++) {
          const rr = 0.36 * t;
          if (rr > 8.6) break;
          const px = Math.cos(t) * rr, pz = Math.sin(t) * rr;
          S.box(0.56, 0.06, 0.42, [px, fy(K.x + px, K.z + pz) - cy - 0.008, pz, 0, -t, 0], { color: k % 6 === 0 ? 0xb8b094 : 0x8f876f, colorTop: k % 6 === 0 ? 0xe0d8bc : 0xb4ac92, flat: true, seed: 4500 + k });
          if (k % 6 === 0) Gl.box(0.12, 0.02, 0.12, [px, fy(K.x + px, K.z + pz) - cy + 0.028, pz, 0, -t + 0.78, 0], { color: 0x6fc8e8 });
          t += 0.66 / rr;
        }
      });
    }
  }

  // ---- the Crossroads: a meeting stone and a waystone where the three roads part, a bier left where its bearers set it down, a toll bar on the west road
  {
    const ps = set('barrowroads'), S = ps.stone, W = ps.wood, Gl = ps.glowG, X = U.room('crossroads'), cr = mulberry32(5521);
    const fy = (x: number, z: number): number => H.floorAt(x, z);
    const rockO = { color: 0x7a725e, colorTop: 0xb0a88e, lumpy: 0.06, flat: true };
    const JAR: [number, number][] = [[0, 0], [0.2, 0], [0.34, 0.3], [0.3, 0.62], [0.16, 0.74], [0.2, 0.84], [0, 0.84]];
    const candle = (x: number, y: number, z: number, h: number): void => {
      W.cyl(0.05, 0.06, h, 6, [x, y, z], { color: 0xe9dfc2, colorTop: 0xfaf3dc });
      Gl.ico(0.055, 0, [x, y + h + 0.07, z, 0, 0, 0, 0.8, 1.5, 0.8], { color: C.glowHot });
    };
    const mx = X.x, mz = X.z + 0.6, ROADS: [number, number][] = [[-204, 114], [-188, 110], [-210, 106]];
    // setts down each road to the meeting
    for (const [dx, dz] of ROADS) {
      const len = Math.hypot(dx - mx, dz - mz), yaw = Math.atan2(dx - mx, dz - mz);
      for (let d = 2.3; d < len + 2.5; d += 0.64) for (const t of [-0.64, 0, 0.64]) {
        if (cr() < 0.14) continue;
        const x = mx + Math.sin(yaw) * d + Math.cos(yaw) * t, z = mz + Math.cos(yaw) * d - Math.sin(yaw) * t;
        if (!H.caveOpen(x, z)) continue;
        ps.at(x, fy(x, z), z, yaw + (cr() - 0.5) * 0.14, 1, () => S.box(0.55, 0.07, 0.55, [0, -0.008, 0], { color: t === 0 ? 0x9a927a : 0x8f876f, colorTop: t === 0 ? 0xd0c8ac : 0xb4ac92, flat: true }));
      }
    }
    // the meeting stone, flush in the floor: the king's spiral, and a groove toward every road
    ps.at(mx, fy(mx, mz), mz, 0, 1, () => {
      S.cyl(2.0, 2.0, 0.14, 16, [0, -0.07, 0], { color: 0x8f876f, colorTop: 0xc8c0a6, flat: true });
      S.cyl(2.25, 2.25, 0.1, 16, [0, -0.08, 0], { color: 0x6a6252, colorTop: 0x9a927a, flat: true });
      for (let k = 0; k < 34; k++) { const t = k * 0.42, rr = 0.12 + k * 0.03; Gl.box(0.08, 0.02, 0.08, [Math.cos(t) * rr, 0.075, Math.sin(t) * rr, 0, -t, 0], { color: 0x6fc8e8 }); }
      for (const [dx, dz] of ROADS) { const yaw = Math.atan2(dx - mx, dz - mz); Gl.box(0.07, 0.02, 0.56, [Math.sin(yaw) * 1.55, 0.075, Math.cos(yaw) * 1.55, 0, yaw, 0], { color: 0x8fd8ff }); }
    });
    // the waystone: a finger for each road, the crown for the king, the coin for the toll, the door for the way out
    const wx = X.x + 0.4, wz = X.z - 4.2;
    ps.at(wx, fy(wx, wz), wz, 0, 1, () => {
      S.cyl(1.2, 1.45, 0.42, 8, [0, -0.12, 0], rockO);
      S.cyl(0.36, 0.6, 4.0, 4, [0, 0.3, 0, 0, Math.PI / 4, 0], { color: 0x7a725e, colorTop: 0xb8b094, lumpy: 0.04, seed: 77 });
      ROADS.forEach(([dx, dz], k) => {
        const f = Math.atan2(dx - wx, dz - wz), h = 2.25 + k * 0.52, sx = Math.sin(f), sz = Math.cos(f);
        S.box(1.5, 0.38, 0.16, [sx * 0.95, h, sz * 0.95, 0, f - Math.PI / 2, 0], { color: 0x8a826c, colorTop: 0xc4bca0, flat: true, seed: 80 + k });
        S.cone(0.27, 0.5, 4, [sx * 1.7, h, sz * 1.7, Math.PI / 2, f, 0, 0.3, 1, 1], { color: 0x8a826c, colorTop: 0xc4bca0, flat: true });
        Gl.box(1.1, 0.05, 0.18, [sx * 0.95, h, sz * 0.95, 0, f - Math.PI / 2, 0], { color: 0x8fd8ff });
        const ox = sx * 1.25, oz = sz * 1.25, oy = h + 0.19;
        if (k === 1) for (let q = 0; q < 3; q++) W.cone(0.055, 0.2 + (q === 1 ? 0.08 : 0), 4, [ox + sx * (q - 1) * 0.13, oy, oz + sz * (q - 1) * 0.13], { color: 0xf0cf62, glow: 0.3 });
        else if (k === 2) W.cyl(0.15, 0.15, 0.04, 10, [ox, oy + 0.16, oz, Math.PI / 2, f - Math.PI / 2, 0], { color: 0xe8c04a, glow: 0.3 });
        else { for (const q of [-1, 1]) S.box(0.07, 0.24, 0.07, [ox + sx * q * 0.11, oy + 0.12, oz + sz * q * 0.11], rockO); S.box(0.34, 0.07, 0.1, [ox, oy + 0.27, oz, 0, f - Math.PI / 2, 0], rockO); }
      });
      // a cold lamp in an iron cage on its head
      for (let q = 0; q < 4; q++) { const t = q * (TAU / 4) + 0.4; W.limb(Math.cos(t) * 0.3, 4.3, Math.sin(t) * 0.3, 0, 5.0, 0, 0.022, 0.022, 3, { color: C.iron }); }
      W.cyl(0.36, 0.4, 0.07, 8, [0, 4.26, 0], { color: C.iron });
      Gl.ico(0.2, 1, [0, 4.6, 0, 0, 0, 0, 1, 1.3, 1], { color: 0xc8f0ff });
      ps.cyl(0, 2.2, 0, 0.62, 2.2);
    });
    pool(wx, wz, 12, 0x9ad0ff, 1.0, fy(wx, wz) + 4.6);
    // lamps on chains over the meeting
    ps.at(mx, 0, mz, 0, 1, () => {
      for (let q = 0; q < 5; q++) {
        const t = (q / 5) * TAU + 0.5, d = 5.6 + (q % 2) * 1.2, x = Math.cos(t) * d, z = Math.sin(t) * d;
        if (!H.caveOpen(mx + x, mz + z)) continue;
        const f = fy(mx + x, mz + z), c = H.ceilAt(mx + x, mz + z), y = f + Math.min(c - f - 1.6, 4.4 + (q % 3) * 0.5);
        W.limb(x, c + 0.3, z, x, y + 0.2, z, 0.02, 0.02, 3, { color: C.iron });
        hangLantern(ps, lantern, x, y, z, q % 2 ? 0x9ad0ff : 0xd8f4ff, 1.5);
      }
    });
    pool(mx, mz, 15, 0x8fc8f0, 0.85);
    // the bier, set down and never taken up: a sleeper under the king's blue, the cart's shafts on the floor
    const bx = X.x + 5.6, bz = X.z - 6.4;
    ps.at(bx, fy(bx, bz), bz, 0.62, 1, () => {
      const tim = { color: 0x5a4430, colorTop: 0x8a6a48 };
      W.box(1.5, 0.14, 2.7, [0, 0.9, 0], tim);
      for (const q of [-1, 1]) {
        W.box(0.1, 0.3, 2.7, [q * 0.75, 1.08, 0], tim);
        W.cyl(0.64, 0.64, 0.1, 12, [q * 0.92 + 0.05, 0.64, -0.25, 0, 0, Math.PI / 2], { color: 0x4a3626, colorTop: 0x7a5a3a });
        W.cyl(0.14, 0.14, 0.2, 6, [q * 0.92 + 0.1, 0.64, -0.25, 0, 0, Math.PI / 2], { color: C.iron });
        for (let k = 0; k < 4; k++) W.box(0.045, 1.2, 0.07, [q * 0.94, 0.64, -0.25, k * (Math.PI / 4), 0, 0], { color: 0x6a4e34 });
        W.limb(q * 0.5, 0.9, 1.3, q * 0.56, 0.08, 3.5, 0.06, 0.05, 5, tim);
      }
      W.box(1.3, 0.07, 0.09, [0, 0.1, 3.4], tim);
      W.box(1.36, 0.1, 0.1, [0, 0.66, -0.25], { color: C.iron });
      W.ico(0.4, 1, [0, 1.2, 0.1, 0, 0, 0, 1.25, 0.55, 2.9], { color: 0xcfc7b2, colorTop: 0xf0ead8 });
      W.ico(0.21, 1, [0, 1.26, 1.14, 0, 0, 0, 1, 0.85, 1.1], { color: 0xcfc7b2, colorTop: 0xf0ead8 });
      W.ico(0.42, 1, [0, 1.21, -0.35, 0, 0, 0, 1.4, 0.58, 1.8], { color: 0x2f5590, colorTop: 0x4d7fc4 });
      W.box(1.52, 0.5, 0.5, [0, 0.95, -0.9, 0.1, 0, 0], { color: 0x2f5590, colorTop: 0x4d7fc4, sway: [0.25, 0] });
      W.cyl(0.34, 0.34, 0.07, 10, [0, 1.42, 0.38, 0.1, 0, 0], { color: 0x8a3f3a, colorTop: 0xb85a4a });
      W.cyl(0.09, 0.11, 0.06, 6, [0, 1.49, 0.38, 0.1, 0, 0], { color: C.brass });
      for (const [qx, qz] of [[-0.66, 1.25], [0.66, 1.25], [-0.66, -1.25], [0.66, -1.25]]) candle(qx, 1.23, qz, 0.1 + cr() * 0.16);
      for (let k = 0; k < 3; k++) { const sc = 0.7 + cr() * 0.5; W.lathe(JAR, 8, [-1.7 - k * 0.5, 0, 0.9 - k * 0.7, 0, 0, 0, sc, sc, sc], { color: [0x9a6a4a, 0x7a5a48, 0xa87a52][k], colorTop: 0xc49a6a, flat: true }); }
      W.lathe(JAR, 8, [-1.5, 0.26, -1.2, Math.PI / 2 - 0.1, 0.7, 0, 0.8, 0.8, 0.8], { color: 0x9a6a4a, colorTop: 0xc49a6a, flat: true });
      ps.box(0, 0.7, 0, 1.0, 0.7, 1.45);
    });
    pool(bx, bz, 8, 0xffc66e, 0.8);
    // urn shelves cut along the north wall
    for (const a of [-2.25, -1.72, -0.55]) {
      const x = X.x + Math.cos(a) * 10.9, z = X.z + Math.sin(a) * 10.9;
      if (!H.caveOpen(x, z) || axis(x, z) < 1.2) continue;
      ps.at(x, fy(x, z), z, Math.atan2(-Math.cos(a), -Math.sin(a)), 1, () => {
        const top = Math.min(4.3, H.ceilAt(x, z) - fy(x, z) + 0.3);
        S.box(3.3, top, 0.8, [0, top / 2 - 0.2, -0.1, 0.02, 0, 0], { ...rockO, seed: 5600 + Math.round(a * 10) });
        for (const sh of [0.95, 1.95, 2.9]) {
          if (sh > top - 0.9) continue;
          S.box(3.0, 0.14, 0.62, [0, sh, 0.5], { color: 0x8a826c, colorTop: 0xc4bca0, flat: true });
          for (let k = 0; k < 4; k++) {
            const qx = -1.15 + k * 0.76 + (cr() - 0.5) * 0.12;
            if (cr() < 0.24) candle(qx, sh + 0.07, 0.56, 0.12 + cr() * 0.2);
            else { const sc = 0.5 + cr() * 0.26; W.lathe(JAR, 8, [qx, sh + 0.07, 0.5, 0, 0, 0, sc, sc, sc], { color: [0x9a6a4a, 0x7a5a48, 0xa87a52, 0x6a6660][Math.floor(cr() * 4)], colorTop: 0xc49a6a, flat: true }); }
          }
        }
        ps.box(0, top / 2, 0.15, 1.65, top / 2, 0.7);
      });
      pool(x, z, 6, 0xffc66e, 0.55);
    }
    // the toll bar on the west road, lifted; the keeper's table, his dish and his book
    const tx = -207.4, tz = 103.5;
    ps.at(tx, fy(tx, tz), tz, 0, 1, () => {
      const tim = { color: 0x5a4430, colorTop: 0x8a6a48 };
      W.cyl(0.13, 0.16, 1.5, 6, [0, -0.1, 0], tim);
      W.limb(0, 1.3, -0.7, 0, 3.7, 1.9, 0.075, 0.05, 5, { color: 0xb8b0a0 });
      for (let k = 0; k < 3; k++) { const u = 0.3 + k * 0.28; W.limb(0, 1.3 + 2.4 * u, -0.7 + 2.6 * u, 0, 1.3 + 2.4 * (u + 0.1), -0.7 + 2.6 * (u + 0.1), 0.078, 0.07, 5, { color: 0x9a3a32 }); }
      S.ico(0.25, 1, [0, 1.2, -0.8], { color: 0x6a6252, colorTop: 0x9a927a, flat: true });
      W.limb(0, 2.6, 0.7, 0, 2.2, 0.7, 0.012, 0.012, 3, { color: C.iron });
      W.cyl(0.2, 0.2, 0.04, 10, [0.02, 2.0, 0.7, 0, 0, Math.PI / 2], { color: 0xe8c04a, glow: 0.3 });
      // the table
      W.box(1.4, 0.08, 0.75, [1.7, 0.82, -0.5], tim);
      for (const qx of [1.1, 2.3]) for (const qz of [-0.8, -0.2]) W.box(0.08, 0.8, 0.08, [qx, 0.4, qz], tim);
      W.lathe([[0, 0], [0.12, 0], [0.26, 0.09], [0.24, 0.12], [0, 0.04]], 8, [1.45, 0.86, -0.5], { color: C.brass });
      for (let k = 0; k < 6; k++) W.cyl(0.05, 0.05, 0.018, 6, [1.45 + (cr() - 0.5) * 0.28, 0.93 + k * 0.006, -0.5 + (cr() - 0.5) * 0.28, cr() * 0.5, 0, cr() * 0.5], { color: 0xe8c04a, glow: 0.25 });
      W.box(0.36, 0.07, 0.5, [2.0, 0.9, -0.5, 0, 0.3, 0], { color: 0x6a3a32, colorTop: 0x9a5a48 });
      W.box(0.32, 0.02, 0.46, [2.0, 0.94, -0.5, 0, 0.3, 0], { color: 0xe9dfc2 });
      candle(2.25, 0.86, -0.75, 0.24);
      W.cyl(0.22, 0.2, 0.46, 8, [1.7, 0, -1.3], tim);
      ps.cyl(0, 0.8, 0, 0.2, 0.8); ps.box(1.7, 0.45, -0.5, 0.7, 0.45, 0.4);
    });
    pool(tx + 1.7, tz - 0.5, 6, 0xffc66e, 0.6);
  }

  // ---- the two crypts off the roads: the Tollkeeper's counting-house in the west, a chamber of sleepers in the south
  {
    const ps = set('barrowroads'), S = ps.stone, W = ps.wood, Gl = ps.glowG, cr = mulberry32(5733);
    const fy = (x: number, z: number): number => H.floorAt(x, z);
    const rockO = { color: 0x7a725e, colorTop: 0xb0a88e, lumpy: 0.06, flat: true }, tim = { color: 0x5a4430, colorTop: 0x8a6a48 };
    const JAR: [number, number][] = [[0, 0], [0.2, 0], [0.34, 0.3], [0.3, 0.62], [0.16, 0.74], [0.2, 0.84], [0, 0.84]];
    const candle = (x: number, y: number, z: number, h: number): void => {
      W.cyl(0.05, 0.06, h, 6, [x, y, z], { color: 0xe9dfc2, colorTop: 0xfaf3dc });
      Gl.ico(0.055, 0, [x, y + h + 0.07, z, 0, 0, 0, 0.8, 1.5, 0.8], { color: C.glowHot });
    };
    const coins = (x: number, y: number, z: number, n: number, spread: number): void => {
      for (let k = 0; k < n; k++) { const t = cr() * TAU, d = Math.sqrt(cr()) * spread; W.cyl(0.055, 0.055, 0.02, 6, [x + Math.cos(t) * d, y + (spread - d) * 0.35 + cr() * 0.02, z + Math.sin(t) * d, cr() * 0.5, 0, cr() * 0.5], { color: 0xe8c04a, glow: 0.25 }); }
    };
    const wall = (R: { x: number; z: number; r: number }, a: number, d: number, fn: (top: number) => void): boolean => {
      const x = R.x + Math.cos(a) * d, z = R.z + Math.sin(a) * d;
      if (!H.caveOpen(x, z) || axis(x, z) < 1.15) return false;
      ps.at(x, fy(x, z), z, Math.atan2(-Math.cos(a), -Math.sin(a)), 1, () => fn(H.ceilAt(x, z) - fy(x, z)));
      return true;
    };
    const lamp = (R: { x: number; z: number }, dx: number, dz: number, col: number): void => {
      const x = R.x + dx, z = R.z + dz;
      if (!H.caveOpen(x, z)) return;
      const f = fy(x, z), c = H.ceilAt(x, z), y = f + Math.min(c - f - 1.2, 3.5);
      ps.at(x, 0, z, 0, 1, () => { W.limb(0, c + 0.3, 0, 0, y + 0.2, 0, 0.02, 0.02, 3, { color: C.iron }); hangLantern(ps, lantern, 0, y, 0, col, 1.4); });
    };

    // -- the counting-house
    const T = U.room('crypt_west');
    // the strong wall: coffers stacked three high, sacks, and a spill of what he has taken
    wall(T, Math.PI, 6.0, () => {
      for (const [bx, by, bw, sd] of [[-1.2, 0, 1.3, 1], [0.2, 0, 1.2, 2], [1.5, 0, 1.1, 3], [-0.6, 0.72, 1.2, 4], [0.8, 0.72, 1.25, 5], [0.1, 1.44, 1.1, 6]] as const) {
        const turn = (cr() - 0.5) * 0.12;
        W.push().move(bx, by, 0).rot(0, turn, 0);
        W.box(bw, 0.7, 0.8, [0, 0.35, 0], { color: 0x62412c, colorTop: 0x926940, seed: sd });
        W.box(bw * 0.97, 0.08, 0.84, [0, 0.64, 0], { color: 0x795032, colorTop: 0xb77f49 });
        W.box(bw * 0.94, 0.06, 0.014, [0, 0.18, 0.402], { color: 0x4c3226, colorTop: 0x89603c });
        for (const q of [-1, 1]) {
          const x = q * bw * 0.32;
          W.box(0.078, 0.7, 0.828, [x, 0.35, 0], { color: 0x555154, colorTop: 0x8d795e });
          W.ico(0.034, 0, [x, 0.58, 0.424], { color: 0xa68e63, colorTop: 0xd3b985 });
        }
        W.box(0.17, 0.14, 0.045, [0, 0.48, 0.423], { color: 0x8a663b, colorTop: 0xbf965d });
        W.box(0.035, 0.06, 0.012, [0, 0.474, 0.449], { color: 0x352a28 });
        W.pop();
      }
      W.box(1.1, 0.5, 0.78, [0.1, 2.3, -0.05, -0.5, 0, 0], { color: 0x4a3626, colorTop: 0x7a5a3a });
      S.ico(0.48, 1, [0.1, 2.12, 0.05, 0, 0, 0, 0.85, 0.23, 0.6], { color: 0x936338, colorTop: 0xc39556, lumpy: 0.11, flat: true });
      for (const [sx, sz, sc] of [[-2.2, 0.4, 1], [2.4, 0.3, 0.85], [2.0, 0.9, 0.7]] as const) { W.ico(0.42 * sc, 1, [sx, 0.3 * sc, sz, 0, 0, 0, 1, 0.85, 1], { color: 0x9a8a62, colorTop: 0xc8b88a }); W.cone(0.14 * sc, 0.2 * sc, 5, [sx, 0.62 * sc, sz], { color: 0x8a7a52 }); }
      // Set each small pile on the sloped floor in front of the coffers.
      const base = fy(T.x - 6, T.z);
      for (let i = 0; i < 16; i++) {
        const angle = cr() * TAU, d = Math.sqrt(cr()), stacked = cr();
        const x = -0.4 + Math.cos(angle) * d, z = 1.1 + Math.sin(angle) * d;
        const height = fy(T.x - 6 + z, T.z - x) - base;
        const turn = cr() * TAU, tint = cr();
        for (let layer = 0; layer < 1 + Math.floor(stacked * (3 - 2 * d)); layer++) {
          W.cyl(0.057, 0.057, 0.019, 8, [x + layer * 0.009, height + 0.007 + layer * 0.019, z, 0, turn, 0],
            { color: tint > 0.5 ? 0xa67c42 : 0x937044, colorTop: 0xe0bd75 });
        }
      }
      ps.box(0.1, 0.9, 0, 2.0, 0.9, 0.5);
    });
    pool(T.x - 5, T.z, 7, 0xffc66e, 0.9);
    // the counting desk: scales, the book, a row of tallies notched on the board behind
    wall(T, -1.05, 6.0, (top) => {
      W.box(2.0, 0.1, 0.9, [0, 0.9, 0], tim);
      for (const qx of [-0.85, 0.85]) W.box(0.12, 0.9, 0.8, [qx, 0.45, 0], tim);
      W.box(2.3, Math.min(2.6, top - 1.2), 0.1, [0, 1.0 + Math.min(2.6, top - 1.2) / 2, -0.6, -0.04, 0, 0], { color: 0x4a3626, colorTop: 0x6a4e34 });
      for (let k = 0; k < 14; k++) Gl.box(0.035, 0.26 + (k % 5 === 4 ? 0.14 : 0), 0.02, [-0.95 + k * 0.146, 2.2 + (k % 5 === 4 ? 0.07 : 0), -0.54, 0, 0, k % 5 === 4 ? 0.9 : 0], { color: 0xffc66e });
      // the scales
      W.cyl(0.03, 0.05, 0.8, 6, [-0.45, 0.95, 0], { color: C.brass }); W.cyl(0.16, 0.2, 0.05, 8, [-0.45, 0.95, 0], { color: C.brass });
      W.limb(-0.95, 1.7, 0, 0.05, 1.8, 0, 0.02, 0.02, 4, { color: C.brass });
      for (const [qx, qy, full] of [[-0.95, 1.7, 1], [0.05, 1.8, 0]] as const) {
        for (const t of [0, 2.1, 4.2]) W.limb(qx, qy, 0, qx + Math.cos(t) * 0.16, qy - 0.42, Math.sin(t) * 0.16, 0.008, 0.008, 3, { color: C.iron });
        W.lathe([[0, 0], [0.1, 0], [0.2, 0.05], [0.18, 0.07], [0, 0.03]], 8, [qx, qy - 0.46, 0], { color: C.brass });
        if (full) for (let k = 0; k < 5; k++) W.cyl(0.05, 0.05, 0.018, 6, [qx + (cr() - 0.5) * 0.14, qy - 0.4 + k * 0.012, (cr() - 0.5) * 0.14], { color: 0xe8c04a, glow: 0.25 });
      }
      W.box(0.44, 0.08, 0.6, [0.55, 0.99, 0.05, 0, -0.25, 0], { color: 0x6a3a32, colorTop: 0x9a5a48 });
      W.box(0.4, 0.02, 0.56, [0.55, 1.04, 0.05, 0, -0.25, 0], { color: 0xe9dfc2 });
      candle(0.9, 0.95, -0.25, 0.3); candle(0.75, 0.95, -0.32, 0.18);
      W.cyl(0.24, 0.22, 0.5, 8, [0.2, 0, 1.0], tim);
      ps.box(0, 0.5, -0.1, 1.05, 0.5, 0.55);
    });
    pool(T.x + 3, T.z - 5.2, 6, 0xffc66e, 0.8);
    // what the dead paid with, shelved along the south wall
    for (const a of [1.2, 2.05]) wall(T, a, 6.2, (top) => {
      const h = Math.min(3.4, top + 0.2);
      S.box(2.6, h, 0.7, [0, h / 2 - 0.2, -0.1], { ...rockO, seed: 5740 + Math.round(a * 10) });
      for (const sh of [0.9, 1.8, 2.65]) {
        if (sh > h - 0.8) continue;
        S.box(2.4, 0.13, 0.6, [0, sh, 0.45], { color: 0x8a826c, colorTop: 0xc4bca0, flat: true });
        for (let k = 0; k < 3; k++) {
          const qx = -0.8 + k * 0.8 + (cr() - 0.5) * 0.12, pick = cr();
          if (pick < 0.3) candle(qx, sh + 0.07, 0.5, 0.12 + cr() * 0.2);
          else if (pick < 0.55) { W.lathe([[0, 0], [0.12, 0], [0.24, 0.08], [0.22, 0.11], [0, 0.04]], 8, [qx, sh + 0.07, 0.48], { color: C.brass }); coins(qx, sh + 0.12, 0.48, 4, 0.12); }
          else { const sc = 0.5 + cr() * 0.24; W.lathe(JAR, 8, [qx, sh + 0.07, 0.46, 0, 0, 0, sc, sc, sc], { color: [0x9a6a4a, 0x7a5a48, 0xa87a52][Math.floor(cr() * 3)], colorTop: 0xc49a6a, flat: true }); }
        }
      }
      ps.box(0, h / 2, 0.1, 1.3, h / 2, 0.6);
    });
    lamp(T, 1.5, 2.2, 0xffd08a); lamp(T, -2.6, -2.4, 0xffd08a);
    pool(T.x, T.z + 1, 10, 0xffc66e, 0.6);

    // -- the chamber of sleepers
    const D = U.room('crypt_south');
    let n = 0;
    for (const a of [Math.PI, -2.05, -0.95, 1.05]) wall(D, a, 5.6, () => {
      const k = n++;
      hewnStone(S, 0, -0.05, 0, 3.0, 0.30, 1.50, 0x62636a, 0x9d9f96);
      hewnStone(S, 0, 0.22, 0, 2.6, 0.60, 1.15, 0x686b71, 0x9d9c8f);
      hewnStone(S, 0, 0.81, 0, 2.75, 0.17, 1.30, 0x82837a, 0xc5c2af);
      // Narrow wax-filled cuts along the front of each lid mark the burial.
      for (const x of [-0.81, -0.4, 0, 0.42, 0.84]) {
        S.box(0.21, 0.045, 0.018, [x, 0.875, 0.649], { color: 0x596674 });
        Gl.box(0.085, 0.017, 0.019, [x - 0.022, 0.875, 0.661], { color: 0x72b9cb });
      }
      S.ico(0.2, 1, [1.02, 1.12, 0, 0, 0, 0, 1.1, 0.8, 1], { color: 0x9a927a, colorTop: 0xc8c0a6 });
      S.ico(0.34, 1, [0.42, 1.06, 0, 0, 0, 0, 1.5, 0.5, 1.15], { color: 0x9a927a, colorTop: 0xc8c0a6 });
      S.ico(0.28, 1, [-0.55, 1.02, 0, 0, 0, 0, 2.6, 0.45, 1.0], { color: 0x9a927a, colorTop: 0xc8c0a6 });
      W.cyl(0.36, 0.36, 0.07, 10, [0.3, 1.2, 0, 0, 0, -0.08], { color: k % 2 ? 0x3f6fae : 0x8a3f3a, colorTop: k % 2 ? 0x5a8fd0 : 0xb85a4a });
      W.cyl(0.09, 0.11, 0.06, 6, [0.3, 1.27, 0, 0, 0, -0.08], { color: C.brass });
      W.box(1.5, 0.03, 0.07, [-0.2, 1.12, 0.34], { color: 0xb8bcc4 }); W.box(0.07, 0.04, 0.3, [0.42, 1.13, 0.34], { color: C.brass });
      candle(1.2, 0.98, -0.5, 0.2 + cr() * 0.15); candle(-1.2, 0.98, 0.52, 0.16 + cr() * 0.15);
      // the wall behind: the sleeper's own stone, his spiral cut in it
      hewnStone(S, 0, -0.2, -1.25, 2.58, 3.2, 0.58, 0x77766d, 0xb1afa0);
      S.box(2.2, 0.13, 0.07, [0, 2.84, -0.928], { color: 0x626879, colorTop: 0xa8aca5 });
      for (let q = 0; q < 19; q++) {
        const a = q * 0.65 + k * 0.14, b = a + (q % 5 === 4 ? 0.48 : 0.66);
        const r = 0.06 + q * 0.025, next = r + 0.023;
        const x1 = Math.cos(a) * r, y1 = 2.14 + Math.sin(a) * r;
        const x2 = Math.cos(b) * next, y2 = 2.14 + Math.sin(b) * next;
        Gl.limb(x1, y1, -0.943, x2, y2, -0.943, 0.014, 0.023, 4, { color: 0x6fc8e8 });
      }
      ps.box(0, 0.5, 0, 1.5, 0.5, 0.75); ps.box(0, 1.6, -1.25, 1.3, 1.6, 0.35);
    });
    // a banner hung either side of the door, and a cold lamp over the middle
    for (const q of [-1, 1]) wall(D, q * 0.62, 6.6, () => {
      W.box(1.25, 0.08, 0.08, [0, 3.9, 0.1], { color: 0x4a3626 });
      W.box(1.05, 2.3, 0.04, [0, 2.7, 0.12, 0.03, 0, 0], { color: q > 0 ? 0x2f5590 : 0xb8882e, colorTop: q > 0 ? 0x4d7fc4 : 0xe2b23c, sway: [0.5, 0.04] });
      for (let k = 0; k < 3; k++) W.cone(0.19, 0.42, 3, [-0.35 + k * 0.35, 1.56, 0.12, Math.PI, 0, 0, 1, 1, 0.12], { color: q > 0 ? 0x2f5590 : 0xb8882e });
    });
    lamp(D, 0.4, 0.3, 0x9ad0ff); lamp(D, -3.2, 2.6, 0xd8f4ff);
    pool(D.x, D.z, 11, 0x8fc8f0, 0.9);
  }

  // ---- the Long Stair's landings: where those who carried flame down stopped to rest
  {
    const ps = set('deep'), S = ps.stone, W = ps.wood, Gl = ps.glowG, dr = mulberry32(6203);
    const rock = { color: 0x4a4658, colorTop: 0x8a86a0, lumpy: 0.07, flat: true };
    const fy = (x: number, z: number): number => H.floorAt(x, z);
    const candle = (x: number, y: number, z: number, h: number): void => {
      W.cyl(0.05, 0.06, h, 6, [x, y, z], { color: 0xe9dfc2, colorTop: 0xfaf3dc });
      Gl.ico(0.055, 0, [x, y + h + 0.07, z, 0, 0, 0, 0.8, 1.5, 0.8], { color: C.glowHot });
    };
    const FLAGS = [0xc9493a, 0xe9dfc2, 0x3f6fae, 0xe2b23c, 0x4d8a4a];
    const rest = (id: 'landing_1' | 'landing_2', shrineA: number, campA: number, exitA: number, here: number): void => {
      const R = U.room(id), face = (a: number): number => Math.atan2(-Math.cos(a), -Math.sin(a));
      const on = (a: number, d: number, ry: number, fn: () => void): boolean => {
        const x = R.x + Math.cos(a) * d, z = R.z + Math.sin(a) * d;
        if (!H.caveOpen(x, z)) return false;
        ps.at(x, fy(x, z), z, ry, 1, fn);
        return true;
      };
      // the shrine: the whole stair cut in one stone, well at the top and hearth at the foot, and a lamp set where you stand
      const sd = R.r - 2.3;
      on(shrineA, sd, face(shrineA), () => {
        landingShrine(ps, here === 1);
        const P: [number, number][] = [[-1.5, 4.5], [1.35, 3.5], [-1.35, 2.35], [1.0, 1.25]], zf = 0.19;
        for (let k = 0; k < 3; k++) {
          const a = P[k], b = P[k + 1], n = 11;
          for (let i = 0; i <= n; i++) { const u = i / n; Gl.box(0.1, 0.06, 0.03, [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, zf], { color: 0xb8a4ff }); }
        }
        // the well-house up top
        for (const q of [-1, 1]) Gl.box(0.06, 0.3, 0.03, [P[0][0] + q * 0.17, P[0][1] + 0.2, zf], { color: 0xb8a4ff });
        Gl.box(0.46, 0.06, 0.03, [P[0][0], P[0][1] + 0.38, zf], { color: 0xb8a4ff });
        // the two landings
        for (const k of [1, 2]) {
          ringGlyph(ps, 0.2, P[k][0], P[k][1], zf, k === here ? C.glowHot : 0xb8a4ff);
          if (k === here) Gl.ico(0.11, 1, [P[k][0], P[k][1], zf + 0.02], { color: C.glowHot });
        }
        // and the hearth at the foot
        ringGlyph(ps, 0.3, P[3][0], P[3][1] - 0.2, zf, 0xffc66e);
        Gl.ico(0.15, 1, [P[3][0], P[3][1] - 0.12, zf, 0, 0, 0, 0.8, 1.5, 0.3], { color: C.glowHot });
        // what was left on the step
        for (let k = 0; k < 9; k++) candle(-2.3 + k * 0.56 + (dr() - 0.5) * 0.2, 0.2, 0.75 + (dr() - 0.5) * 0.9, 0.12 + dr() * 0.28);
        for (const q of [-1, 1]) {
          W.lathe([[0, 0], [0.14, 0], [0.3, 0.1], [0.27, 0.14], [0, 0.05]], 8, [q * 1.5, 0.2, 1.3], { color: 0x8a5a3a });
          for (let k = 0; k < 4; k++) S.ico(0.3 - k * 0.055, 0, [q * 2.2, 0.3 + k * 0.2, 1.5, 0, k * 1.1, 0, 1, 0.5, 0.9], { color: 0x5a566a, colorTop: 0x9a96b0, flat: true, seed: 6330 + k });
          Gl.ico(0.06, 0, [q * 2.2, 1.06, 1.5], { color: q > 0 ? 0xb8a4ff : C.glowHot });
        }
        ps.box(0, 2.5, -0.3, 2.9, 2.5, 0.55);
      });
      pool(R.x + Math.cos(shrineA) * (sd - 1.5), R.z + Math.sin(shrineA) * (sd - 1.5), 10, 0xffc66e, 1.0);
      // a line of pilgrims' flags before it
      ps.at(R.x, 0, R.z, 0, 1, () => {
        const A = shrineA - 0.82, B = shrineA + 0.82, d = R.r - 3.3;
        const ax = Math.cos(A) * d, az = Math.sin(A) * d, bx = Math.cos(B) * d, bz = Math.sin(B) * d;
        if (!H.caveOpen(R.x + ax, R.z + az) || !H.caveOpen(R.x + bx, R.z + bz)) return;
        const ay = fy(R.x + ax, R.z + az), by = fy(R.x + bx, R.z + bz), top = 4.3, yaw = Math.atan2(-(bz - az), bx - ax);
        W.limb(ax, ay - 0.2, az, ax, ay + top, az, 0.09, 0.06, 5, { color: 0x5a4430 });
        W.limb(bx, by - 0.2, bz, bx, by + top, bz, 0.09, 0.06, 5, { color: 0x5a4430 });
        let px = ax, py = ay + top - 0.1, pz = az;
        const n = 15;
        for (let i = 1; i <= n; i++) {
          const u = i / n, x = ax + (bx - ax) * u, z = az + (bz - az) * u, y = ay + top - 0.1 + (by - ay) * u - Math.sin(u * Math.PI) * 0.75;
          W.limb(px, py, pz, x, y, z, 0.015, 0.015, 3, { color: 0x3a2c20 });
          if (i < n) W.cone(0.2, 0.46, 3, [x, y - 0.02, z, Math.PI, yaw, 0, 1, 1, 0.1], { color: FLAGS[i % 5], sway: [0, 0.35] });
          px = x; py = y; pz = z;
        }
        ps.cyl(ax, ay + 2, az, 0.14, 2); ps.cyl(bx, by + 2, bz, 0.14, 2);
      });
      // where they slept: bedrolls, a pack, staffs against the rock, a cold kettle on its three stones
      on(campA, R.r - 5.2, face(campA), () => {
        const pole = { color: 0x5a4430, colorTop: 0x8a6a48 };
        // a lean-to: two forked poles, a ridge, an old sail pegged down behind
        for (const q of [-1, 1]) { W.limb(q * 1.45, -0.1, 0, q * 1.4, 1.75, -0.1, 0.06, 0.045, 5, pole); W.limb(q * 1.4, 1.2, -0.1, q * 1.4, 0.0, -1.9, 0.03, 0.03, 4, pole); }
        W.limb(-1.6, 1.7, -0.1, 1.6, 1.7, -0.1, 0.045, 0.045, 5, pole);
        W.box(2.9, 0.05, 2.5, [0, 0.84, -1.0, -0.76, 0, 0], { color: here === 1 ? 0xa8563e : 0x5a7a9a, colorTop: here === 1 ? 0xd88a5a : 0x8ab0c8 });
        W.box(2.9, 0.06, 0.3, [0, 1.52, -0.3, -0.76, 0, 0], { color: 0xe9dfc2 });
        for (const q of [-1.3, 0, 1.3]) W.cone(0.04, 0.22, 4, [q, 0, -1.95, 0.4, 0, 0], pole);
        // under it: a mat, a bedroll, a pillow, a pack
        W.box(0.85, 0.05, 1.9, [-0.6, 0.03, -0.75, 0, 0.1, 0], { color: 0x8a7a5a, colorTop: 0xb8a67a });
        W.box(0.8, 0.12, 1.3, [-0.6, 0.1, -0.6, 0, 0.1, 0], { color: 0x3f6fae, colorTop: 0x5a8fd0 });
        W.ico(0.24, 1, [-0.66, 0.2, -1.4, 0, 0, 0, 1.2, 0.5, 0.8], { color: 0xcfc7b2 });
        W.cyl(0.19, 0.19, 0.9, 8, [1.1, 0.19, -1.0, 0, 0.3, Math.PI / 2], { color: 0xc9493a, colorTop: 0xe0604a });
        W.box(0.5, 0.56, 0.34, [0.75, 0.28, -0.35, 0, -0.4, 0], { color: 0x7a5a3a, colorTop: 0xa87a52 });
        W.box(0.52, 0.2, 0.36, [0.75, 0.5, -0.35, 0, -0.4, 0], { color: 0x5a4430 });
        W.cyl(0.11, 0.11, 0.5, 6, [1.0, 0.64, -0.3, 0, -0.4, Math.PI / 2], { color: 0x4d8a4a });
        // staffs against the pole, a cold kettle on its three stones, a stack of sticks, a lantern left burning low
        for (const q of [0, 1]) { W.limb(1.9 + q * 0.3, 0, 0.5 - q * 0.3, 1.5, 1.95, -0.1, 0.035, 0.03, 4, { color: 0x6a4e34 }); }
        for (let k = 0; k < 3; k++) { const t = k * (TAU / 3); S.ico(0.2, 0, [Math.cos(t) * 0.34, 0.1, 1.5 + Math.sin(t) * 0.34], { color: 0x5a566a, colorTop: 0x9a96b0, flat: true, seed: k }); }
        for (let k = 0; k < 5; k++) W.ico(0.09, 0, [(dr() - 0.5) * 0.4, 0.05, 1.5 + (dr() - 0.5) * 0.4], { color: C.coal });
        W.lathe([[0, 0], [0.16, 0], [0.24, 0.14], [0.2, 0.3], [0.09, 0.34], [0, 0.34]], 8, [0, 0.26, 1.5], { color: C.iron });
        W.limb(0.2, 0.46, 1.5, 0.42, 0.56, 1.5, 0.025, 0.02, 4, { color: C.iron });
        for (let k = 0; k < 5; k++) W.cyl(0.07, 0.07, 0.7, 5, [1.3 + (k % 2) * 0.16, 0.07 + Math.floor(k / 2) * 0.13, 1.6, 0, 0.9, Math.PI / 2], { color: 0x6a4e34, colorTop: 0x8a6a48 });
        W.cyl(0.12, 0.14, 0.05, 6, [-0.9, 0, 0.7], { color: C.iron }); W.cone(0.15, 0.12, 6, [-0.9, 0.34, 0.7], { color: C.iron });
        Gl.cyl(0.09, 0.09, 0.28, 6, [-0.9, 0.05, 0.7], { color: C.glowWarm, colorTop: C.glowHot });
        // a log to sit on
        W.cyl(0.24, 0.26, 1.7, 7, [-1.1, 0.24, 2.2, 0, 0.5, Math.PI / 2], { color: 0x5a4430, colorTop: 0x7a5a3a });
        ps.box(0, 0.5, -1.3, 1.45, 0.5, 0.6); ps.cyl(-1.45, 0.9, 0, 0.12, 0.9); ps.cyl(1.45, 0.9, 0, 0.12, 0.9);
      });
      pool(R.x + Math.cos(campA) * (R.r - 5.6), R.z + Math.sin(campA) * (R.r - 5.6), 8, 0xffc66e, 0.8);
      // two light-stones at the head of the next flight
      for (const q of [-1, 1]) {
        const a = exitA + q * 0.52, d = R.r - 1.6, x = R.x + Math.cos(a) * d, z = R.z + Math.sin(a) * d;
        if (!H.caveOpen(x, z) || axis(x, z) < 1.05) continue;
        ps.at(x, fy(x, z), z, face(a), 1, () => {
          S.cyl(0.36, 0.52, 2.2, 5, [0, -0.2, 0], { ...rock, seed: 6350 + q });
          S.cyl(0.56, 0.4, 0.22, 5, [0, 2.0, 0], rock);
          S.cone(0.5, 0.5, 5, [0, 2.78, 0], rock);
          for (let k = 0; k < 5; k++) { const t = (k / 5) * TAU; S.box(0.09, 0.56, 0.09, [Math.cos(t) * 0.4, 2.5, Math.sin(t) * 0.4], rock); }
          Gl.ico(0.2, 1, [0, 2.46, 0, 0, 0, 0, 1, 1.25, 1], { color: C.glowHot });
          for (let k = 0; k < 2; k++) Gl.cyl(0.47 - k * 0.035, 0.49 - k * 0.035, 0.05, 5, [0, 0.9 + k * 0.4, 0], { color: 0xb8a4ff }, true);
          ps.cyl(0, 1.4, 0, 0.5, 1.5);
        });
        pool(x, z, 9, 0xffc66e, 0.9, fy(x, z) + 2.46);
      }
    };
    rest('landing_1', -Math.PI / 2, -0.1, Math.atan2(-34 + 42, 158 - 154), 1);
    rest('landing_2', 0.9, -0.3, Math.PI, 2);
  }

  // ---- the Cold Hearth: a ring of old stones standing watch
  {
    const ps = set('coldhearth'), R = U.room('cold_hearth');
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + 0.12, d = 32 + (i % 2) * 2.5, x = R.x + Math.cos(a) * d, z = R.z + Math.sin(a) * d;
      if (!H.caveOpen(x, z) || axis(x, z) < 1.3) continue;
      const h = 7 + (i % 3) * 2.5;
      ps.at(x, H.floorAt(x, z), z, -a, 1, () => {
        // each stone is a menhir in three courses, six-sided and flattened, every course narrower than the one it
        // stands on, the middle one set off to a side and the top one leaning back the other way to a broken,
        // slanted point: from across the chamber a stone reads as a tapering tooth, never as stacked blocks, and
        // the tallest taper hardest
        const sx = (i % 2 ? 1 : -1) * (0.17 + (i % 3) * 0.05), lean = 0.04 * ((i % 3) - 1);
        const h0 = h * 0.4, h1 = h * 0.34, h2 = h * 0.28, rb = 1.42, tp = 1 - (i % 3) * 0.07, tw = 0.52 + (i % 4) * 0.09;
        ps.stone.cyl(rb * 0.83, rb, h0, 6, [0, h0 / 2 - 0.5, 0, 0.03 * ((i % 5) - 2), tw, 0, 1, 1, 0.6], { color: 0x363a50, colorTop: 0x5c6282, lumpy: 0.14, flat: true, seed: i });
        ps.stone.cyl(rb * 0.58 * tp, rb * 0.8, h1 + 0.12, 6, [sx, h0 + h1 / 2 - 0.5, 0, 0, tw + 0.3, lean, 1, 1, 0.6], { color: 0x4a5070, colorTop: 0x6c7494, lumpy: 0.12, flat: true, seed: i + 20 });
        ps.stone.cyl(rb * 0.27 * tp, rb * 0.56 * tp, h2 + 0.12, 6, [sx * -0.55, h0 + h1 + h2 / 2 - 0.5, 0.02, 0.02, tw - 0.2 + 0.05 * ((i % 4) - 1.5), 0.05 - lean * 1.6, 1, 1, 0.62], { color: 0x5a6284, colorTop: 0x848cac, lumpy: 0.12, flat: true, seed: i + 40 });
        ps.stone.cyl(0.06, rb * 0.26 * tp, 0.95, 5, [sx * -0.55 + (i % 2 ? 0.16 : -0.16), h0 + h1 + h2 - 0.2, 0, 0, tw, i % 2 ? 0.34 : -0.34, 1, 1, 0.62], { color: 0x6a7294, colorTop: 0x9098b8, lumpy: 0.1, flat: true, seed: i + 60 });
        for (const s of [1, -1]) ps.stone.ico(0.42 + (i % 3) * 0.1, 0, [s * 1.45, -0.25, 0.3 * s, i, i * 2, 0, 1.2, 0.7, 1], { color: 0x2e3246, colorTop: 0x565c7a, lumpy: 0.1, flat: true, seed: i + 80 + s });
        for (let q = 0; q < 3; q++) ringGlyph(ps, 0.16 + q * 0.14, sx, h * 0.56, 0.66, 0x9ad0ff, 0.035);
        ps.box(0, h / 2, 0, 1.1, h / 2, 0.65);
      });
    }
  }

  // ---- glowworms on the roofs, like stars
  const pos: number[] = [], seed: number[] = [], colr: number[] = [];
  const starry = (cx: number, cz: number, rad: number, n: number, col: [number, number, number], minHead: number, market = false): void => {
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * rad, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (!H.caveOpen(x, z) || H.isHole(x, z)) continue;
      const c = H.ceilAt(x, z);
      if (c - H.floorAt(x, z) < minHead) continue;
      // in clusters and trails, as glowworms are
      const cl = Math.sin(x * 0.31 + z * 0.17) * Math.sin(x * 0.11 - z * 0.29);
      if (cl < -0.15 && r() < 0.8) continue;
      const y = c - 0.12 - r() * 0.5, phase = r(), size = 0.6 + r() * 1.2;
      const v = 0.7 + r() * 0.6, w = r() < 0.12 ? 1 : 0;
      // Leave small colonies between the market's exposed limestone folds.
      if (market && cl < 0.72) continue;
      pos.push(x, y, z);
      seed.push(phase, size);
      colr.push((col[0] + w * 0.4) * v, (col[1] + w * 0.2) * v, col[2] * v);
    }
  };
  for (const R of ROOMS) {
    const big = Math.max(R.r, R.rz ?? 0);
    if (R.zone === 'glowworm') starry(R.x, R.z, big, R.id === 'glow_sky' ? 5200 : 1500, [0.45, 0.95, 1.5], 5);
    else if (R.zone === 'roothalls') starry(R.x, R.z, big, R.id === 'root_fall' ? 2600 : 700, [0.6, 1.4, 1.0], 6);
    else if (R.zone === 'market') starry(R.x, R.z, big, 900, [1.4, 1.1, 0.6], 10, true);
    else if (R.zone === 'coldhearth') starry(R.x, R.z, big, 1400, [0.7, 0.9, 1.6], 10);
    else if (R.zone === 'drowned') starry(R.x, R.z, big, 600, [0.5, 1.3, 1.1], 6);
  }
  for (const T of TUNNELS) if (T.zone === 'glowworm' || T.zone === 'roothalls') for (let q = 0; q < T.pts.length - 1; q++) {
    const a = T.pts[q], b = T.pts[q + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(len / 10);
    for (let i = 0; i < n; i++) { const u = (i + 0.5) / n; starry(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, T.w, 60, T.zone === 'glowworm' ? [0.45, 0.95, 1.5] : [0.6, 1.4, 1.0], 3); }
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  sg.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 2));
  sg.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  const stars = new THREE.Points(sg, new THREE.ShaderMaterial({
    uniforms: { uTime: G.uTime, uCamPos: G.uCamPos, uScale: { value: 1700 }, uSwirl: { value: 0 }, uSwirlAt: { value: new THREE.Vector4(115, 130, -110, 26) } },
    vertexShader: /* glsl */ `
      attribute vec2 aSeed; attribute vec3 color;
      uniform float uTime; uniform float uScale; uniform float uSwirl; uniform vec4 uSwirlAt;
      varying vec3 vCol; varying float vTw;
      void main() {
        vec3 p = position;
        // the glowworm sky: near the flame they let go of the roof and wheel in one great cloud
        float near = 1.0 - smoothstep(uSwirlAt.w * 1.2, uSwirlAt.w * 1.7, distance(p.xz, uSwirlAt.xz));
        float k = uSwirl * near;
        // three spiral arms winding down toward the flame, like a slow whirlpool of stars
        float rr = 0.12 + 0.88 * fract(aSeed.x * 7.31);
        float arm = floor(aSeed.x * 3.0) / 3.0 * 6.2831 + (fract(aSeed.x * 91.7) - 0.5) * 0.9;
        float a = arm + rr * 4.2 - uTime * (0.55 + 0.25 * (1.0 - rr)) + sin(uTime * 0.7 + aSeed.x * 30.0) * 0.08;
        float rad = uSwirlAt.w * rr;
        float fy = uSwirlAt.y - (1.0 - rr) * (1.0 - rr) * 15.0 + sin(a * 2.0 + aSeed.y * 5.0) * 1.2 + (fract(aSeed.x * 3.7) - 0.5) * 3.0;
        vec3 q = vec3(uSwirlAt.x + cos(a) * rad, fy, uSwirlAt.z + sin(a) * rad);
        p = mix(p, q, k * k * (3.0 - 2.0 * k));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float tw = 0.6 + 0.4 * sin(uTime * (0.8 + aSeed.y) + aSeed.x * 40.0);
        vTw = tw; vCol = color;
        gl_PointSize = clamp(uScale * (0.070 + 0.043 * aSeed.y) * (0.74 + 0.46 * tw) * (1.0 + k * 0.55) / -mv.z, 1.65, 21.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol; varying float vTw;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float core = smoothstep(0.42, 0.0, d), halo = smoothstep(1.0, 0.0, d);
        gl_FragColor = vec4(vCol * (core * 2.35 + halo * halo * 0.32) * vTw, 1.0);
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  stars.frustumCulled = false;
  stars.name = 'glowworms';
  pool(-170, -28, 16, 0xe8683a, 0.7);
  for (const [x, z] of LANTERN_POLES) pool(x, z, 14, 0xffc878, 0.8);
  return { sets, stars, glows };
}
