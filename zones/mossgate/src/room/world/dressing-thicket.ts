import { oldOakBough } from './oak-crown.ts';
// The Oldoak Thicket: the Great Oak over the way down, the Canopy Walk through
// the crowns of the old oaks, and the woodland's small stories.
import type * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';
import { C } from '../art/kit.ts';
import type { PropSet } from '../art/kit.ts';
import { COURSES_AT } from '../game/data/population.ts';
import { BARK, BARK_DARK, BARK_TOP, GOLDEN, GREENS, bigTrunk, cairn, flowers, hangingLantern, ladder, leafBall, logSeat, roundDeck, ropeNet, toadstool, walkway } from './dressing-kit.ts';
import type { Ground, V3 } from './dressing-kit.ts';
import { birdTable, campRing, forkPost, kiteTree, mushroomRing, owlPost, tinkerPack, toppledCart, bootPost, wayShrine, woodcutter } from './dressing-props.ts';
import { postById } from './posts.ts';
import type { Heights } from './heights.ts';
import { roadDist } from './layout.ts';

/** The way down under the Great Oak: the lead cuts this hole. */
export const OAK_HOLE = { x: -170, z: -28, r: 4.2, keep: 4.6 } as const;
export const OAK_TRUNK = { x: -177, z: -35, r: 2.5 } as const;

// ------------------------------------------------------------------ the Great Oak
export function buildGreatOak(ps: PropSet, H: Heights): void {
  const g: Ground = (x, z) => H.h(x, z);
  const r = mulberry32(5150);
  const W = ps.wood, L = ps.leaf, Gl = ps.glowG;
  const tx = OAK_TRUNK.x, tz = OAK_TRUNK.z, y0 = g(tx, tz);
  const hx = OAK_HOLE.x, hz = OAK_HOLE.z, hy = g(hx, hz);

  // the trunk: a flared, gnarled lathe five metres thick
  W.lathe([[4.4, -0.8], [4.2, 0], [3.3, 1.2], [2.8, 3], [2.55, 6], [2.45, 10], [2.4, 13], [2.7, 15.5], [3.2, 17], [2.2, 18.2]], 16, [tx, y0, tz, 0, 0.3, 0], { color: BARK_DARK, colorTop: BARK_TOP, lumpy: 0.28, seed: 51, speckle: 0.1 });
  // bark ridges
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + r() * 0.2;
    const height = 12 + r()*4;
    const rib: [number,number,number,number][] = [];
    for (let j = 0; j < 7; j++) {
      const t = j/6, turn = a+.45*Math.sin(t*4.1+i)-.45*Math.sin(i)+.38*t;
      const width = 2.48+1.30*Math.pow(1-t,4);
      rib.push([tx+Math.cos(turn)*width,y0+.3+t*height,tz+Math.sin(turn)*width,.16+.31*(1-t)]);
    }
    W.sweep(rib,6,{color:BARK_DARK,colorTop:i%3 ? BARK : BARK_TOP});
  }
  L.cyl(3.55, 4.3, 1.4, 14, [tx, y0 - 0.3, tz], { color: 0x3a6e2a, colorTop: 0x6fa83e, lumpy: 0.1, seed: 52 }); // moss skirt
  ps.cyl(tx, y0 + 9, tz, 2.7, 9);
  ps.cyl(tx, y0 + 0.4, tz, 3.4, 0.8);

  // great boughs and the canopy: 45 m across, crown at 40 m
  const boughs = 7;
  const ends: V3[] = [];
  for (let i = 0; i < boughs; i++) {
    const a = (i / boughs) * Math.PI * 2 + 0.4 + r() * 0.3;
    const y1 = y0 + 15 + r() * 2, d = 10 + r() * 3;
    const e: V3 = [tx + Math.cos(a) * d, y0 + 23 + r() * 4, tz + Math.sin(a) * d];
    const f: V3 = [tx + Math.cos(a + 0.25) * (d + 6), e[1] + 3 + r() * 2, tz + Math.sin(a + 0.25) * (d + 6)];
    const c = Math.cos(a), sn = Math.sin(a);
    const shoulder: V3 = [tx+c*d*.38-sn*.95,y1+4.1,tz+sn*d*.38+c*.95];
    const elbow: V3 = [tx+c*d*.72+sn*.72,e[1]-.96,tz+sn*d*.72-c*.72];
    W.sweep([[tx+c,y1-.8,tz+sn,2.22],[...shoulder,1.61],[...elbow,1.22],
      [...e,.91],[(e[0]+f[0])*.5,e[1]+.75,(e[2]+f[2])*.5,.68],[...f,.26]],
      9,{color:BARK_DARK,colorTop:BARK_TOP},.94,(t,a)=>1+.09*Math.cos(3*a+t*4));
    W.sweep([[...shoulder,1.02],[elbow[0]-sn*2,elbow[1]+.1,elbow[2]+c*2,.72],
      [e[0]-sn*3.1,e[1]+1.9,e[2]+c*3.1,.46],[e[0]-sn*4.8,e[1]+5,e[2]+c*4.8,.16]],
      7,{color:BARK_DARK,colorTop:BARK_TOP});
    ends.push(e, f);
  }
  W.limb(tx, y0 + 17, tz, tx + 1, y0 + 30, tz - 1, 1.5, 0.7, 8, { color: BARK, colorTop: BARK_TOP, lumpy: 0.1, seed: 70 });
  const leafCol = (i: number): [number, number] => (i % 7 === 3 ? GOLDEN : GREENS[i % GREENS.length]);
  let k = 0;
  // outer ring of masses
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + r() * 0.2, d = 15 + r() * 3.5;
    const rad = 5.4 + r() * 2;
    oldOakBough(ps.oldOak, tx + Math.cos(a)*d, y0 + 24 + r()*4, tz + Math.sin(a)*d, rad, 0.73, r()*6,
      k, leafCol(k)[0], leafCol(k)[1], true, [0.02,0.10]);
    k++;
  }
  // middle ring, higher
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3 + r() * 0.3, d = 8 + r() * 3;
    const rad = 6.4 + r() * 1.8;
    oldOakBough(ps.oldOak, tx + Math.cos(a)*d, y0 + 31 + r()*3, tz + Math.sin(a)*d, rad, 0.79, r()*6,
      k, leafCol(k)[0], leafCol(k)[1], true, [0.02,0.08]);
    k++;
  }
  // the crown
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    oldOakBough(ps.oldOak, tx + Math.cos(a)*3, y0 + 36 + i, tz + Math.sin(a)*3, 6.5, 0.7, r()*6,
      120+i, GREENS[3][0], i === 1 ? GOLDEN[1] : GREENS[3][1], true, [0.02,0.08]);
  }
  // a few low hanging fronds and golden flecks under the canopy
  for (let i = 0; i < 10; i++) {
    const e = ends[i % ends.length];
    const length = 5+r()*3, x=e[0]+(r()-.5)*3, z=e[2]+(r()-.5)*3, yaw=r()*6;
    oldOakBough(ps.oldOak,x,e[1]-.68,z,length*.25,.86,yaw,800+i,0x164b38,0x749841,false,[.10,.32]);
  }

  // ---- great roots snaking out over the clearing (not toward the hole: the arch roots go there)
  const rootBearings = [0, 1.48, 2.27, 3.23, 4.45, 5.24];
  rootBearings.forEach((a0, i) => {
    let px = tx + Math.cos(a0) * 2.6, pz = tz + Math.sin(a0) * 2.6, py = y0 + 1.6, rad = 1.0;
    let a = a0;
    const len = 11 + r() * 3;
    const n = 4;
    for (let s = 0; s < n; s++) {
      a += (r() - 0.5) * 0.4;
      const step = len / n;
      const nx = px + Math.cos(a) * step, nz = pz + Math.sin(a) * step;
      const nr = rad * 0.78;
      const ny = g(nx, nz) + nr * 0.35;
      W.limb(px, py, pz, nx, ny, nz, rad, nr, 7, { color: BARK_DARK, colorTop: BARK, lumpy: 0.08, seed: 200 + i * 10 + s });
      if (s % 2 === 0) L.ico(rad * 0.7, 1, [(px + nx) / 2, (py + ny) / 2 + rad * 0.6, (pz + nz) / 2, 0, 0, 0, 1.4, 0.35, 1], { color: 0x3a6e2a, colorTop: 0x7db548, lumpy: 0.05, seed: 300 + i * 10 + s });
      // collider: a low box along this stretch, top at the root's top
      const mx = (px + nx) / 2, mz = (pz + nz) / 2;
      const top = Math.max(py, ny) + rad * 0.6 - g(mx, mz);
      if (Math.hypot(mx - hx, mz - hz) > OAK_HOLE.keep + 2) ps.box(mx, g(mx, mz) + top / 2 - 0.2, mz, step / 2, top / 2 + 0.2, rad * 0.8, -Math.atan2(nz - pz, nx - px));
      // glowing mushrooms in the crooks
      if (s === 1 || s === 2) {
        const sx = -Math.sin(a), sz = Math.cos(a);
        for (const side of [-1, 1]) toadstool(ps, mx + sx * side * (rad + 0.4), g(mx + sx * side * (rad + 0.4), mz + sz * side * (rad + 0.4)), mz + sz * side * (rad + 0.4), 0.8 + r() * 0.8, r() < 0.6 ? 0x9fe8d0 : null, 400 + i * 10 + s + side);
      }
      px = nx; pz = nz; py = ny; rad = nr;
    }
  });

  // ---- the two arch roots, springing from the trunk and plunging past the hole
  const arch = (baseA: number, land: number, peakOff: number, lift: number, seed: number) => {
    const p0: V3 = [tx + Math.cos(baseA) * 2.6, y0 + 3.2, tz + Math.sin(baseA) * 2.6];
    const p2: V3 = [hx + Math.cos(land) * 7.6, g(hx + Math.cos(land) * 7.6, hz + Math.sin(land) * 7.6) - 0.8, hz + Math.sin(land) * 7.6];
    // the curve's middle sits over the hole, a little to one side
    const mid: V3 = [hx + Math.cos(land + Math.PI / 2) * peakOff, hy + lift, hz + Math.sin(land + Math.PI / 2) * peakOff];
    const p1: V3 = [2 * mid[0] - 0.5 * (p0[0] + p2[0]), 2 * mid[1] - 0.5 * (p0[1] + p2[1]), 2 * mid[2] - 0.5 * (p0[2] + p2[2])];
    const B = (t: number): V3 => [0, 1, 2].map((j) => (1 - t) * (1 - t) * p0[j] + 2 * t * (1 - t) * p1[j] + t * t * p2[j]) as V3;
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = B(i / n), b = B((i + 1) / n);
      const ra = 1.15 - (i / n) * 0.5, rb = 1.15 - ((i + 1) / n) * 0.5;
      W.limb(a[0], a[1], a[2], b[0], b[1], b[2], ra, rb, 8, { color: BARK_DARK, colorTop: BARK_TOP, lumpy: 0.06, seed: seed + i });
      if (i % 3 === 1) L.ico(ra * 0.8, 1, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + ra * 0.75, (a[2] + b[2]) / 2, 0, 0, 0, 1.3, 0.3, 1], { color: 0x3a6e2a, colorTop: 0x7db548, seed: seed + 50 + i });
      // walk up the root as far as the hole lets you: ramps only clear of the lip
      const hw = rb * 0.7;
      const segD = distSeg(hx, hz, a[0], a[2], b[0], b[2]);
      if (segD > OAK_HOLE.keep + hw + 0.2) ps.ramp(a[0], a[1] + ra * 0.95, a[2], b[0], b[1] + rb * 0.95, b[2], hw, ra * 1.2);
    }
    // lanterns hung from the arch, over the drop
    for (const t of [0.42, 0.6]) {
      const p = B(t);
      hangingLantern(ps, p[0], p[1] - 0.8, p[2], 0.9 + t, true);
    }
    // ivy trailing off the arch
    for (let i = 0; i < 5; i++) {
      const p = B(0.3 + i * 0.1);
      L.cone(0.35, 1.6 + r() * 1.2, 4, [p[0] + (r() - 0.5) * 0.5, p[1] - 0.6, p[2] + (r() - 0.5) * 0.5, Math.PI, r() * 6, 0], { color: 0x7db548, colorTop: 0x3f7a2e, sway: [0.8, 0.1] });
    }
  };
  // bearings from the hole: the road comes in from the north-east (π/4), so the arch roots land either side of it
  arch(0.2, -0.35, 1.0, 6.6, 500);
  arch(1.35, 1.92, -1.0, 5.4, 520);

  // ---- the lip: little roots curling over the edge, toadstools and lantern-flowers
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + r() * 0.15;
    const road = Math.abs(angDiff(a, Math.PI / 4)) < 0.4;
    const c = Math.cos(a), s = Math.sin(a);
    if (i % 2 === 0 && !road) {
      // a root curling down into the dark
      const ra = 6.4 + r() * 1.2;
      W.limb(hx + c * ra, g(hx + c * ra, hz + s * ra) - 0.1, hz + s * ra, hx + c * 4.5, hy + 0.35, hz + s * 4.5, 0.32, 0.22, 5, { color: BARK_DARK, colorTop: BARK });
      W.limb(hx + c * 4.5, hy + 0.35, hz + s * 4.5, hx + c * 3.9, hy - 2.2, hz + s * 3.9, 0.22, 0.1, 5, { color: BARK });
    } else {
      const d = 4.8 + r() * 1.4;
      const x = hx + c * d, z = hz + s * d, y = g(x, z);
      if (r() < 0.55) toadstool(ps, x, y, z, 0.9 + r() * 1.3, r() < 0.6 ? (r() < 0.5 ? 0x9fe8d0 : 0xffc66e) : null, 600 + i);
      else {
        // a lantern-flower: a curved stalk with a glowing bell
        const tip: V3 = [x - c * 0.35, y + 0.9 + r() * 0.5, z - s * 0.35];
        L.limb(x, y - 0.05, z, tip[0], tip[1], tip[2], 0.035, 0.025, 4, { color: 0x4f9038, colorTop: 0x93c552, sway: [0, 0.4] });
        Gl.cone(0.16, 0.26, 6, [tip[0], tip[1] - 0.24, tip[2], 0, 0, 0], { color: 0xffd08a });
        L.cone(0.2, 0.3, 5, [x + 0.15, y, z, 0, r() * 6, 0], { color: 0x3f7a2e, colorTop: 0x6fae4a });
      }
    }
  }
  // glowing bracket fungus on the trunk and lanterns hung from stubs
  for (let i = 0; i < 9; i++) {
    const a = 0.2 + (i / 9) * 2.2, yy = y0 + 1.2 + (i % 4) * 1.1;
    Gl.cyl(0.42, 0.36, 0.1, 7, [tx + Math.cos(a) * 2.95, yy, tz + Math.sin(a) * 2.95, 0, 0, 0, 1, 1, 0.6], { color: i % 3 ? 0x9fe8d0 : 0xffc66e });
  }
  for (const a of [0.1, 1.5, 2.6, 4.2]) {
    const bx = tx + Math.cos(a) * 4.6, bz = tz + Math.sin(a) * 4.6;
    W.limb(tx + Math.cos(a) * 2.6, y0 + 6.2, tz + Math.sin(a) * 2.6, bx, y0 + 6.6, bz, 0.3, 0.12, 5, { color: BARK });
    hangingLantern(ps, bx, y0 + 6.5, bz, 1.0, true);
  }
  // great acorns lying about
  for (const [ax, az] of [[-183, -26], [-166, -40], [-187, -45], [-161, -14]] as [number, number][]) {
    const ay = g(ax, az), rot = r() * 6;
    ps.at(ax, ay, az, rot, 1.2, () => {
      W.ico(0.42, 1, [0, 0.35, 0, 0, 0, 1.2, 0.85, 1.15, 0.85], { color: 0x9a6a2a, colorTop: 0xc9934a });
      W.ico(0.44, 1, [0.32, 0.5, 0, 0, 0, 1.2, 1, 0.55, 1], { color: 0x6b4e34, colorTop: 0x8a6a48, lumpy: 0.04 });
    });
  }
  ps.spot('oak:lip', hx + 6, hy, hz + 6, Math.PI * 1.25);
}

function distSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
function angDiff(a: number, b: number): number { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }

// ------------------------------------------------------------------ the Canopy Walk
export interface CanopyDeck { gx: number; gz: number; top: number; tx: number; tz: number; }
export const CANOPY_DECK_R = 4.6;
const TRUNK_R0 = 1.7, TRUNK_R1 = 1.1;

/** Where each deck and its carrying trunk stands (decks at gates 1..7). */
export function canopyPlan(H: Heights): CanopyDeck[] {
  const c = COURSES_AT.canopy!;
  const pts: [number, number][] = [[c.start[0], c.start[1]], ...c.gates.map((q) => [q.x, q.z] as [number, number])];
  const out: CanopyDeck[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const q = c.gates[i - 1];
    const [px, pz] = pts[i - 1], [gx, gz] = pts[i], [nx, nz] = pts[i + 1];
    const li = Math.hypot(gx - px, gz - pz), lo = Math.hypot(nx - gx, nz - gz);
    const ui = [(gx - px) / li, (gz - pz) / li], uo = [(nx - gx) / lo, (nz - gz) / lo];
    let bx = ui[0] - uo[0], bz = ui[1] - uo[1];
    let bl = Math.hypot(bx, bz);
    if (bl < 0.2) { bx = -ui[1]; bz = ui[0]; bl = 1; }
    bx /= bl; bz /= bl;
    // the trunk stands outside the turn, unless that puts the deck over a road
    let best: [number, number, number] | null = null;
    for (const sign of [1, -1]) {
      let tx = gx, tz = gz, ok = false;
      for (let off = 2.6; off < 4.0; off += 0.1) {
        tx = gx + bx * sign * off; tz = gz + bz * sign * off;
        if (distSeg(tx, tz, px, pz, gx, gz) > TRUNK_R0 * 0.95 + 1.0 && distSeg(tx, tz, gx, gz, nx, nz) > TRUNK_R0 * 0.95 + 1.0) { ok = true; break; }
      }
      const rd = roadDist(tx, tz);
      if (ok && rd > CANOPY_DECK_R + 0.4) { best = [tx, tz, rd]; break; }
      if (!best || rd > best[2]) best = [tx, tz, rd];
    }
    out.push({ gx, gz, top: H.h(gx, gz) + q.y, tx: best![0], tz: best![1] });
  }
  return out;
}

/** Where a ray from G along u leaves the circle (T, R). */
function exitOf(gx: number, gz: number, ux: number, uz: number, tx: number, tz: number, R: number): [number, number] {
  const wx = gx - tx, wz = gz - tz;
  const b = wx * ux + wz * uz, cc = wx * wx + wz * wz - R * R;
  const t = -b + Math.sqrt(Math.max(0, b * b - cc));
  return [gx + ux * t, gz + uz * t];
}

// A forked timber bracket carries each threshold of the first landing. The
// short sill crosses the two joists directly beneath the ladder or bridge.
function firstLandingBracket(ps: PropSet, d: CanopyDeck, opening: number): void {
  const w = ps.wood;
  const hewn = { color: 0x60442d, colorTop: 0x9e7750, flat: true };
  ps.at(d.tx, d.top, d.tz, Math.PI / 2 - opening, 1, () => {
    w.box(2.84, 0.30, 0.42, [0, -0.37, 3.96], hewn);
    for (const side of [-1, 1]) {
      const x = side * 0.91;
      w.box(0.30, 0.36, 3.3, [x, -0.66, 2.81], hewn);
      // The two knees spread from the bole to meet the joists under the sill.
      w.limb(side * 0.65, -3.50, 1.16, x, -0.74, 3.85,
        0.28, 0.21, 5, { color: 0x543e2b, colorTop: 0x906b48, flat: true });
      w.box(0.32, 0.19, 0.035, [x, -0.66, 4.47],
        { color: 0xaf865a, plain: true });
      w.limb(x - 0.19, -0.69, 3.80, x + 0.19, -0.69, 3.80,
        0.078, 0.078, 6, { color: 0x443526, plain: true });
    }
  });
}

export function buildCanopyWalk(ps: PropSet, H: Heights): void {
  const g: Ground = (x, z) => H.h(x, z);
  const c = COURSES_AT.canopy!;
  const decks = canopyPlan(H);
  const R = CANOPY_DECK_R;
  const start: [number, number] = [c.start[0], c.start[1]];
  const last = c.gates[c.gates.length - 1];
  const gaps: number[][] = decks.map(() => []);
  const unit = (ax: number, az: number, bx: number, bz: number): [number, number] => { const l = Math.hypot(bx - ax, bz - az); return [(bx - ax) / l, (bz - az) / l]; };

  // up from the ground: a ladder to the first deck
  {
    const d = decks[0];
    const [ux, uz] = unit(start[0], start[1], d.gx, d.gz);
    const [ex, ez] = exitOf(d.gx, d.gz, -ux, -uz, d.tx, d.tz, R);
    gaps[0].push(Math.atan2(ez - d.tz, ex - d.tx));
    let run = 6;
    for (let i = 0; i < 8; i++) run = (d.top - g(ex - ux * run, ez - uz * run)) / Math.tan((49 * Math.PI) / 180);
    const fx = ex - ux * run, fz = ez - uz * run;
    ladder(ps, [fx, g(fx, fz), fz], [ex + ux * 0.15, d.top, ez + uz * 0.15], 0.55);
    // a start post with pennants at its foot
    ps.wood.limb(fx - 1.2, g(fx - 1.2, fz) - 0.2, fz, fx - 1.2, g(fx - 1.2, fz) + 2.8, fz, 0.08, 0.06, 5, { color: C.timber });
    ps.leaf.box(0.9, 0.45, 0.03, [fx - 0.7, g(fx - 1.2, fz) + 2.5, fz, 0, 0, 0], { color: C.clothGreen, sway: [0.1, 0.6] });
  }
  // deck to deck
  for (let i = 0; i < decks.length - 1; i++) {
    const a = decks[i], b = decks[i + 1];
    const [ux, uz] = unit(a.gx, a.gz, b.gx, b.gz);
    const [ax, az] = exitOf(a.gx, a.gz, ux, uz, a.tx, a.tz, R);
    const [bx, bz] = exitOf(b.gx, b.gz, -ux, -uz, b.tx, b.tz, R);
    gaps[i].push(Math.atan2(az - a.tz, ax - a.tx));
    gaps[i + 1].push(Math.atan2(bz - b.tz, bx - b.tx));
    const lh = Math.hypot(bx - ax, bz - az);
    const steep = Math.abs(b.top - a.top) / lh;
    // overlap the decks a little so there is no seam
    const A: V3 = [ax - ux * 0.25, a.top, az - uz * 0.25], B: V3 = [bx + ux * 0.25, b.top, bz + uz * 0.25];
    walkway(ps, A, B, 0.8, { rails: 'rope', railWalls: true, sag: steep < 0.18 ? 0.55 : 0.12, seed: 40 + i });
    // ropes from the trunks out to the middle of each bridge, like stays. They come down to 1 m over the deck, and the room gives them no collider
    const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2, mz = (A[2] + B[2]) / 2;
    for (const d of [a, b]) ps.stays.limb(d.tx, d.top + 4.5, d.tz, mx, my + 1.0, mz, 0.025, 0.025, 3, { color: C.rope });
  }
  // down to the ground at the end: a rope net
  {
    const d = decks[decks.length - 1];
    const [ux, uz] = unit(d.gx, d.gz, last.x, last.z);
    const [ex, ez] = exitOf(d.gx, d.gz, ux, uz, d.tx, d.tz, R);
    gaps[decks.length - 1].push(Math.atan2(ez - d.tz, ex - d.tx));
    let run = 8;
    for (let i = 0; i < 8; i++) run = (d.top - g(ex + ux * run, ez + uz * run)) / Math.tan((44 * Math.PI) / 180);
    const fx = ex + ux * run, fz = ez + uz * run;
    ropeNet(ps, [fx, g(fx, fz), fz], [ex - ux * 0.2, d.top, ez - uz * 0.2], 0.9);
    // anchor stakes
    for (const s of [-1, 1]) ps.wood.limb(fx - uz * s * 1.1, g(fx, fz) - 0.3, fz + ux * s * 1.1, fx - uz * s * 1.1 + ux * 0.2, g(fx, fz) + 0.6, fz + ux * s * 1.1 + uz * 0.2, 0.08, 0.06, 4, { color: C.timber });
  }
  // decks and the old oaks that carry them
  decks.forEach((d, i) => {
    const ty = g(d.tx, d.tz);
    bigTrunk(ps, d.tx, ty, d.tz, d.top - ty + 6.5, TRUNK_R0, TRUNK_R1, 900 + i * 17, true, 0.82);
    roundDeck(ps, d.tx, d.top, d.tz, R, TRUNK_R1, gaps[i], 30 + i);
    if (i === 0) for (const opening of gaps[i]) firstLandingBracket(ps, d, opening);
    // a lantern on a bracket, and a pennant on the trunk
    const a = gaps[i].length ? gaps[i][0] + Math.PI : 0;
    const lx = d.tx + Math.cos(a) * (TRUNK_R1 + 0.9), lz = d.tz + Math.sin(a) * (TRUNK_R1 + 0.9);
    ps.wood.limb(d.tx + Math.cos(a) * TRUNK_R1, d.top + 2.6, d.tz + Math.sin(a) * TRUNK_R1, lx, d.top + 2.7, lz, 0.06, 0.05, 4, { color: C.iron });
    hangingLantern(ps, lx, d.top + 2.7, lz, 0.5, true);
    ps.spot(`canopy:deck${i + 1}`, d.gx, d.top, d.gz);
  });
  // more of the oldest oaks standing round the walk, crowns at the bridges' height
  const legs: [number, number, number, number][] = [];
  const line: [number, number][] = [start, ...decks.map((d) => [d.gx, d.gz] as [number, number]), [last.x, last.z]];
  for (let i = 0; i < line.length - 1; i++) legs.push([line[i][0], line[i][1], line[i + 1][0], line[i + 1][1]]);
  const r = mulberry32(950);
  for (const [x, z] of [[-127, 46], [-147, 44], [-151, 15], [-178, 54], [-136, 80], [-104, 50], [-166, 72]] as [number, number][]) {
    const clear = Math.min(...legs.map(([ax, az, bx, bz]) => distSeg(x, z, ax, az, bx, bz)));
    if (clear < 5.5 || roadDist(x, z) < 5 || decks.some((d) => Math.hypot(d.tx - x, d.tz - z) < 9)) continue;
    bigTrunk(ps, x, g(x, z), z, 13 + r() * 5, 1.5 + r() * 0.3, 0.9, 960 + Math.round(x), true, 0.7);
  }
}

// ------------------------------------------------------------------ the thicket's small stories
export function buildThicketDressing(ps: PropSet, H: Heights): void {
  const g: Ground = (x, z) => H.h(x, z);
  const put = (x: number, z: number, ry: number, fn: () => void, sink = 0) => ps.at(x, g(x, z) - sink, z, ry, 1, fn);
  const yaw = (dx: number, dz: number) => Math.atan2(dx, dz);
  // signpost where the Great Oak path leaves the west road
  { const p = postById('thicket_oak'); put(p.x, p.z, 0, () => forkPost(ps, p.id)); }
  put(-110, 7, 0.4, () => woodcutter(ps, 62, 'thicket_stump'), 0.1);
  put(-140, -19, 0, () => mushroomRing(ps, 2.6, 63));
  put(-137, -3, 0, () => owlPost(ps));
  put(-191, -3, 1.2, () => tinkerPack(ps, 64), 0.1);
  put(-209, 16, 0, () => campRing(ps, 'thicket_camp', 65), 0.05);
  put(-164, 25, 0.8, () => kiteTree(ps, 66), 0.2);
  put(-119, 8, 0.3, () => birdTable(ps, 67));
  put(-155, -3, yaw(5, 8), () => wayShrine(ps, 68));
  put(-101, 34, 2.2, () => toppledCart(ps, 69), 0.1);
  put(-83, 106, 0, () => bootPost(ps));
  // a fallen log across a fern hollow, with toadstools along it
  put(-182, -3, 0.6, () => {
    ps.wood.limb(-3.5, 0.45, 0, 3.5, 0.6, 0.3, 0.55, 0.45, 8, { color: BARK, colorTop: BARK_TOP, lumpy: 0.05 });
    ps.wood.cyl(0.5, 0.5, 0.03, 8, [3.52, 0.6, 0.3, 0, 0, -Math.PI / 2], { color: 0xc9a46e });
    for (let i = 0; i < 6; i++) toadstool(ps, -2.8 + i * 1.1, 0.95, 0.1, 0.7, i % 2 ? 0x9fe8d0 : null, 70 + i);
    ps.box(0, 0.5, 0.15, 3.5, 0.5, 0.55);
    ps.spot('seat:thicket_log', 0.5, 1.0, 0.15);
  }, 0.1);
  // a forester's lean-to
  put(-200, -12, 0.3, () => {
    for (const s of [-1, 1]) ps.wood.limb(s * 1.6, -0.2, 1.0, s * 1.6, 2.2, 0.9, 0.08, 0.07, 5, { color: C.timber });
    ps.wood.limb(-1.8, 2.2, 0.9, 1.8, 2.2, 0.9, 0.07, 0.07, 5, { color: C.timber });
    for (let i = 0; i < 9; i++) ps.wood.limb(-1.6 + i * 0.4, 2.25, 0.9, -1.6 + i * 0.4, -0.1, -1.0, 0.07, 0.07, 4, { color: i % 2 ? 0x6b4e34 : 0x7a5a3c });
    leafBall(ps, 0, 1.6, -0.2, 1.6, GREENS[0], 71, 0.35, 0.05);
    logSeat(ps, 0, 0, 1.6, 0, 'forester', 1.4);
    ps.box(0, 1.0, -0.1, 1.8, 1.1, 1.0);
  }, 0.1);
  // a little cairn and a moss spirit's offering bowl near the oak path
  put(-146, -12, 0, () => { cairn(ps, 0, 0, 0, 1.2, 72); flowers(ps, 0.8, 0, 0.6, 73, 4); });
}
