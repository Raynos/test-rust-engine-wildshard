import { Vector3 } from 'three';
import type { Matrix4 } from 'three';
import { Rng } from '../core/util.ts';
import { CELL, LEAF_CARD, cellRect } from '../gfx/foliage.ts';
import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { PAL } from './layout.ts';

/**
 * Trees and shrubs built at the origin of the current Geo transform. Woody stems bear
 * cutout sprays of aspen leaves, compound rowan leaves or conifer needles.
 *
 * Every function draws from the caller's generator exactly as the lumpy-blob trees it replaces
 * did, value for value, because the town shares one generator between its trees and everything
 * built after them. Whatever else a tree needs comes from a private generator seeded from those
 * same values.
 */

const TAU = Math.PI * 2;
type V3 = [number, number, number];

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
/** hex colour to the linear RGB that vertex colours are stored in */
function rgb(hex: number): V3 { return [lin(((hex >> 16) & 255) / 255), lin(((hex >> 8) & 255) / 255), lin((hex & 255) / 255)]; }
function mix3(a: V3, b: V3, t: number): V3 { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
function seedOf(...v: number[]) { let h = 2166136261; for (const x of v) h = Math.imul(h ^ Math.floor(x * 9973), 16777619); return h >>> 0; }

type Ring = [number, number, number, number];

/** The card and stem writers pack the same transformed attributes as Geo's stock primitives. */
function transform(g: Geo): Matrix4 { return (g as unknown as { cur: Matrix4 }).cur; }

/** A continuous bark sleeve around a bent centreline. Shared rings close the elbows. */
function stem(g: Geo, rings: Ring[], sides: number, color: V3, twist: number, foot = false) {
  const matrix = transform(g), first = rings[0], last = rings[rings.length - 1];
  const side = new Vector3(first[2] - last[2], 0, last[0] - first[0]);
  if (side.lengthSq() < 0.0001) side.set(1, 0, 0);
  else side.normalize();
  const tangent = new Vector3(), across = new Vector3(), up = new Vector3();
  const normal = new Vector3(), position = new Vector3();
  g.group(() => {
    const base = g.pos.length / 3;
    let along = 0;
    for (let k = 0; k < rings.length; k++) {
      const [x, y, z, radius] = rings[k];
      const a = rings[Math.max(0, k - 1)], b = rings[Math.min(rings.length - 1, k + 1)];
      tangent.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      across.copy(side).addScaledVector(tangent, -tangent.dot(side)).normalize();
      up.crossVectors(tangent, across);
      if (k) along += Math.hypot(x - a[0], y - a[1], z - a[2]);
      for (let i = 0; i <= sides; i++) {
        const phi = TAU * i / sides + twist;
        normal.copy(across).multiplyScalar(Math.cos(phi)).addScaledVector(up, Math.sin(phi));
        const rib = Math.cos(phi * 3 + 0.31) * 0.6 + Math.sin(phi * 5 + 1.2) * 0.4;
        const r = radius * (1 + rib * (foot && k < 2 ? 0.23 / (1 + k) : 0.045));
        position.set(x, y, z).addScaledVector(normal, r).applyMatrix4(matrix);
        normal.transformDirection(matrix);
        g.pos.push(position.x, position.y, position.z);
        g.nor.push(normal.x, normal.y, normal.z);
        const shade = (foot && k === 0 ? 0.72 : 1) * (0.96 + 0.08 * rib);
        g.col.push(color[0] * shade, color[1] * shade, color[2] * shade);
        g.uv.push(i / sides * (foot ? 1.9 : 0.75), along * 0.62);
        g.lay.push(T.BARK); g.emi.push(0); g.swy.push(0);
        if (k && i < sides) {
          const top = base + k * (sides + 1) + i, low = top - sides - 1;
          g.idx.push(low, low + 1, top + 1, low, top + 1, top);
        }
      }
    }
  });
}
/**
 * One foliage card: a quad centred on c spanning ±right ±up, showing atlas cell `cell` with the
 * top of the picture at +up. Normals fan out from `nc` with an upward bias, so a crown of flat
 * cards shades like one rounded mass, lit on top and dark beneath. kUp and kDown scale the
 * colour at the top and bottom edge; swayUp and swayDown are the wind amounts there.
 */
function card(g: Geo, c: V3, right: V3, up: V3, cell: number, flip: boolean, col: V3, kUp: number, kDown: number, nc: V3, lift: number, swayUp: number, swayDown: number) {
  const e = transform(g).elements;
  const [u0, v0, u1, v1] = cellRect(cell);
  const base = g.pos.length / 3;
  for (let i = 0; i < 4; i++) {
    const sr = i === 0 || i === 3 ? -1 : 1, su = i < 2 ? -1 : 1;
    const x = c[0] + right[0] * sr + up[0] * su, y = c[1] + right[1] * sr + up[1] * su, z = c[2] + right[2] * sr + up[2] * su;
    let nx = x - nc[0], ny = y - nc[1], nz = z - nc[2];
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny = ny / nl + lift; nz /= nl;
    // the builder's transform is a rotation, a translation and one uniform scale
    const wx = e[0] * nx + e[4] * ny + e[8] * nz, wy = e[1] * nx + e[5] * ny + e[9] * nz, wz = e[2] * nx + e[6] * ny + e[10] * nz;
    const wl = Math.hypot(wx, wy, wz) || 1;
    g.pos.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
    g.nor.push(wx / wl, wy / wl, wz / wl);
    const k = su > 0 ? kUp : kDown;
    g.col.push(col[0] * k, col[1] * k, col[2] * k);
    g.uv.push((sr < 0) !== flip ? u0 : u1, su > 0 ? v0 : v1);
    g.lay.push(LEAF_CARD); g.emi.push(0); g.swy.push(su > 0 ? swayUp : swayDown);
  }
  g.hasSway = true;
  g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

interface ClumpOpts {
  /** radius, and vertical stretch of the clump */
  R: number; tall?: number;
  /** leaf colour, the colour its lit top leans toward */
  col: V3; hi: V3;
  cells: readonly number[]; cards: number;
  sway: number;
  /** the crown's centre: card normals fan out from a point between it and the clump's own */
  crown: V3;
  /** brightness of the whole clump, for shading a crown from its top to its skirts */
  k?: number;
}

/**
 * Base and fill sprays are separate LOD groups. Both retain real openings against the sky.
 */
function clump(g: Geo, q: Rng, c: V3, o: ClumpOpts) {
  const R = o.R, tall = o.tall ?? 0.90, k0 = o.k ?? 1;
  const nc: V3 = [c[0] + (o.crown[0] - c[0]) * 0.45, c[1] + (o.crown[1] - c[1]) * 0.45 - R * 0.25, c[2] + (o.crown[2] - c[2]) * 0.45];
  const rest: Array<() => void> = [];
  g.group(() => {
    const ph = q.range(0, TAU);
    for (let i = 0; i < o.cards; i++) {
      // even over the sphere, top first; the lowest cards are left out, nothing looks up at them
      const y = 1 - (1.72 * (i + 0.5)) / o.cards, rr = Math.sqrt(Math.max(0, 1 - y * y)), az = ph + i * 2.39996;
      const d: V3 = [rr * Math.cos(az), y, rr * Math.sin(az)];
      const p: V3 = [c[0] + d[0] * R * 0.5, c[1] + d[1] * R * 0.5 * tall, c[2] + d[2] * R * 0.5];
      // face outward, turned a little so no two cards are parallel and the silhouette breaks up
      let fx = d[0] + q.range(-0.45, 0.45), fy = d[1] * 0.8 + q.range(-0.3, 0.3), fz = d[2] + q.range(-0.45, 0.45);
      const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
      let rx = fz, rz = -fx; // right = up × facing
      const rl = Math.hypot(rx, rz);
      if (rl < 0.2) { rx = 1; rz = 0; } else { rx /= rl; rz /= rl; }
      const ux = fy * rz, uy = fz * rx - fx * rz, uz = -fy * rx; // up = facing × right
      const roll = q.range(-0.7, 0.7), cs = Math.cos(roll), sn = Math.sin(roll), hs = R * q.range(0.81, 1.02);
      const right: V3 = [(rx * cs + ux * sn) * hs, uy * sn * hs, (rz * cs + uz * sn) * hs];
      const up: V3 = [(ux * cs - rx * sn) * hs, uy * cs * hs * tall, (uz * cs - rz * sn) * hs];
      const top = d[1] * 0.5 + 0.5;
      const col = mix3(o.col, o.hi, Math.max(0, d[1]) * 0.55 + q.range(0, 0.12));
      // Interior leaf area sees less sky. Peripheral sprays get the full seasonal pigment.
      const radial = Math.hypot(p[0] - o.crown[0], p[2] - o.crown[2]) / R;
      const exposure = Math.min(1, Math.max(0, 0.32 * radial + 0.37 * (p[1] - o.crown[1]) / R + 0.34));
      const k = k0 * (0.47 + 0.47 * top + 0.26 * exposure) * q.range(0.90, 1.10);
      col[0] *= 0.86 + 0.21 * exposure;
      col[2] *= 0.80 + 0.17 * (1 - exposure);
      const sw = o.sway * q.range(0.85, 1.2);
      const cell = q.pick(o.cells), flip = q.chance(0.5);
      if (i % 2 === 0) card(g, p, right, up, cell, flip, col, k * 1.06, k * 0.9, nc, 0.35, sw, sw * 0.8);
      else rest.push(() => card(g, p, right, up, cell, flip, col, k * 1.06, k * 0.9, nc, 0.35, sw, sw * 0.8));
    }
  });
  if (rest.length) {
    // the fill group is told apart by its first card's layer, one above the card layer (still a card to the shaders)
    const v0 = g.pos.length / 3;
    g.group(() => { for (const f of rest) f(); });
    for (let i = 0; i < 4; i++) g.lay[v0 + i] = LEAF_CARD + 1;
  }
}

/** Broad rowan and aspen crowns on irregular scaffold boughs. */
export function emberTree(g: Geo, r: Rng, s = 1, palette: [number, number, number] = [0x716634, 0xa38c37, 0xb79c46]) {
  const h = (4.2 + r.range(0, 2.2)) * s, tr = (0.26 + r.range(0, 0.1)) * s;
  const lean = r.range(-0.07, 0.07), lean2 = r.range(-0.07, 0.07);
  const kink = r.range(-0.2, 0.2);
  const nb = r.int(2, 3);
  for (let i = 0; i < nb; i++) { r.range(0, 1.2); r.range(0, 0.3); }
  const cy = h * 0.92, cr = (1.9 + r.range(0, 0.7)) * s;
  const blobs = r.int(5, 7);
  const ring: Array<{ a: number; d: number; y: number; R: number; col: number; sway: number }> = [];
  for (let i = 0; i < blobs; i++) {
    const main = i === 0;
    const a = (i / (blobs - 1)) * TAU + r.range(0, 0.9);
    const d = main ? 0 : cr * r.range(0.55, 0.85);
    const br = main ? cr * 1.05 : cr * r.range(0.55, 0.8);
    const by = main ? cy + cr * 0.25 : cy + r.range(-0.35, 0.3) * cr;
    const col = palette[main ? 1 : r.int(0, 2)];
    r.range(0, 3); r.range(0, 3); r.range(0, 0.12); r.int(0, 5);
    const sway = 0.16 + r.range(0, 0.06);
    if (!main) ring.push({ a, d, y: by, R: br, col, sway });
  }
  const q = new Rng(seedOf(h, tr, cr, lean, kink));

  g.push().rotateZ(lean).rotateX(lean2);
  const tk = tr * 0.9, bark = rgb(0x877c65), twig = rgb(0x796e54);
  const fork: V3 = [kink*h*0.16, h*0.48, q.range(-0.055,0.055)*h];
  const crown: V3 = [fork[0]*1.5 + cr*q.range(-0.15,0.15), cy+cr*0.15, fork[2]*1.6];
  const leader: Ring[] = [[0,-0.08*s,0,tk*1.65],[fork[0]*0.15,h*0.10,fork[2]*0.15,tk*1.0],
    [fork[0],fork[1],fork[2],tk*0.78],[crown[0]+tk*0.44,h*0.73,crown[2]-tk*0.57,tk*0.59],
    [crown[0],cy+cr*0.31,crown[2],tk*0.32],[crown[0]+cr*0.18,cy+cr*1.03,crown[2]-cr*0.15,tk*0.055]];
  const phase = q.range(0,TAU);
  stem(g,leader,8,bark,phase,true);
  // Root flares roll into the soil outside the collar.
  for (let i = 0; i < 3; i++) {
    const a = phase + i * TAU / 3 + q.range(-0.22,0.22), ca = Math.cos(a), sa = Math.sin(a);
    const reach = tk * q.range(2.1,3.1);
    stem(g, [[ca*tk*0.56,tk*1.62,sa*tk*0.56,tk*0.32],
      [ca*tk*1.25,tk*0.29,sa*tk*1.25,tk*0.36], [ca*reach,-tk*0.19,sa*reach,tk*0.08]], 4, bark, a);
  }
  const gold=rgb(palette[2]), main=rgb(palette[1]);
  const big = Math.pow(s,0.52);
  // Each lower crown segment grows from its own scaffold limb.
  for (let i = 0; i < ring.length; i++) {
    const b = ring[i];
    const R = Math.min(1.75, Math.max(1.25, b.R * 0.8)) * big;
    const reach = Math.max(b.d, cr * 0.7) * 1.32;
    const c: V3 = [crown[0] + Math.cos(b.a) * reach, b.y - cr * 0.1, crown[2] + Math.sin(b.a) * reach];
    // boughs leave the trunk at staggered heights, run out, then turn up into their leaves
    const t = (i + 0.3) / ring.length;
    const launch = 0.32 + t*0.38;
    const span = launch < 0.48 ? 1 : 2, a = leader[span], z = leader[span+1];
    const f = (h*launch-a[1])/(z[1]-a[1]);
    const from: V3 = [a[0]+(z[0]-a[0])*f,h*launch,a[2]+(z[2]-a[2])*f];
    const bend=q.range(-0.27,0.27)*reach, ca=Math.cos(b.a), sa=Math.sin(b.a);
    const elbow: V3 = [from[0]+(c[0]-from[0])*0.42-sa*bend,from[1]+(c[1]-from[1])*0.48,from[2]+(c[2]-from[2])*0.42+ca*bend];
    const wrist: V3 = [c[0]-ca*reach*0.18,c[1]-R*0.42,c[2]-sa*reach*0.18];
    stem(g,[[...from,tk*(0.51-t*0.13)],[...elbow,tk*0.28],[...wrist,tk*0.16],[c[0]+ca*R*0.32,c[1]+R*0.20,c[2]+sa*R*0.32,tk*0.028]],5,bark,phase+b.a);
    const side = i%2 ? -1 : 1;
    stem(g,[[...elbow,tk*0.18],[wrist[0]-sa*side*R*0.43,wrist[1]+R*0.17,wrist[2]+ca*side*R*0.43,tk*0.075],
      [c[0]-sa*side*R*0.65,c[1]+R*0.30,c[2]+ca*side*R*0.65,tk*0.018]],4,twig,b.a);
    // A forked terminal shoot carries the outer leaves past the bearing limb.
    const tip: V3 = [c[0]+ca*R*.32, c[1]+R*.2, c[2]+sa*R*.32];
    for (const flank of [-1,1]) {
      const reachOut = R * (flank === side ? .74 : .51);
      const endX = tip[0] + ca*reachOut - sa*flank*R*.24;
      const endZ = tip[2] + sa*reachOut + ca*flank*R*.24;
      stem(g, [[...tip,tk*.046],[(tip[0]+endX)*.5,tip[1]+R*.21,(tip[2]+endZ)*.5,tk*.028],
        [endX,tip[1]+R*(flank===side ? .38 : .28),endZ,tk*.009]],3,twig,b.a);
    }
    const col = rgb(b.col);
    clump(g, q, c, { R, col, hi: mix3(col, gold, 0.6), cells: [CELL.leafA, CELL.leafA, CELL.leafB], cards: 10, sway: b.sway, crown, k: 0.9 + 0.2 * Math.min(1, Math.max(0, (c[1] - cy) / cr + 0.5)) });
  }
  // Interleave upper sprays with the bough tips and the central leader.
  const up = ring.length >= 5 ? 4 : 3, ua = ring[0].a + Math.PI / ring.length;
  for (let i = 0; i < up; i++) {
    const a = ua + (i / up) * TAU + q.range(-0.25, 0.25), d = cr * q.range(0.56, 0.7);
    const col = mix3(main, i % 2 ? gold : rgb(palette[0]), 0.3);
    clump(g, q, [crown[0] + Math.cos(a) * d, cy + cr * q.range(0.42, 0.6), crown[2] + Math.sin(a) * d], { R: Math.min(1.75, cr * 0.68) * big, col, hi: mix3(col, gold, 0.65), cells: [CELL.leafA, CELL.leafB], cards: 10, sway: 0.19, crown, k: 1.05 });
  }
  clump(g, q, [crown[0] + q.range(-0.2, 0.2) * s, cy + cr * 1.05, crown[2] + q.range(-0.2, 0.2) * s], { R: Math.min(1.75, cr * 0.66) * big, col: mix3(main, gold, 0.4), hi: gold, cells: [CELL.leafA, CELL.leafB], cards: 11, sway: 0.21, crown, k: 1.14 });
  clump(g, q, [crown[0], cy + cr * 0.2, crown[2]], { R: Math.min(1.5, cr * 0.6) * big, col: main, hi: main, cells: [CELL.leafA], cards: 6, sway: 0.17, crown, k: 0.8 });
  g.pop();
  g.sway(0);
  return { h, r: tr * 1.2 };
}

/** Tall narrow gold poplar. */
export function poplar(g: Geo, r: Rng, s = 1) {
  const h = (7.5 + r.range(0, 3)) * s, tr = 0.2 * s;
  const tones: number[] = [], jit: number[] = [];
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    jit.push(r.range(-0.08, 0.08), r.range(-0.15, 0.15), r.range(-0.15, 0.15));
    r.range(0, 3); r.int(0, 5);
    tones.push(t > 0.6 ? 0xbba762 : r.chance(0.5) ? 0x9e8e4b : 0x91854b);
  }
  const q = new Rng(seedOf(h, jit[0], jit[1]));
  const bark = rgb(0x89877a), phase = q.range(0,TAU), lean = q.range(-0.16,0.16)*s;
  stem(g,[[0,-0.08,0,tr*1.42],[0,h*0.16,0,tr],[lean,h*0.45,0,tr*0.70],
    [lean*1.55,h*0.70,s*0.12,tr*0.42],[lean*1.3,h*0.97,s*0.18,tr*0.045]],6,bark,phase,true);
  const crown: V3 = [lean, h * 0.62, 0], gold = rgb(0xbba762);
  // a column of clumps, widest a third of the way up, each a little off the axis
  const n = 6, a0 = q.range(0, TAU);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const R = (0.92 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.22))) * s * (1 + jit[(i % 4) * 3]);
    const off = (0.28 - 0.2 * t) * s, a = a0 + i * 2.2;
    const col = rgb(tones[Math.min(3, Math.floor(t * 3.99))]);
    const y = h*(0.27+t*0.68);
    const ca=Math.cos(a), sa=Math.sin(a);
    if(i<5) stem(g,[[lean,y-h*0.15,0,tr*0.33],[ca*R*0.52,y-R*0.62,sa*R*0.52,tr*0.16],
      [ca*R*0.74,y+R*0.3,sa*R*0.74,tr*0.025]],4,bark,phase+a);
    clump(g, q, [ca*off+lean, y, sa*off], {
      R, tall: 1.3, col, hi: mix3(col, gold, 0.6), cells: [CELL.leafA, CELL.leafB], cards: 9,
      sway: 0.14 + t * 0.2, crown, k: 0.88 + 0.26 * t,
    });
  }
  g.sway(0);
  return { h, r: tr * 1.3 };
}

/** Cool highland pine with tapered whorls of lateral boughs. */
export function slatePine(g: Geo, r: Rng, s = 1) {
  const h = (6.5 + r.range(0, 3.5)) * s, tr = 0.22 * s;
  const tones: number[] = [], turn: number[] = [];
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    r.range(-0.05, 0.05); turn.push(r.range(0, 3)); r.range(-0.05, 0.05);
    tones.push(t > 0.6 ? 0x4f9aa0 : r.chance(0.5) ? PAL.leafTeal : 0x2f6a76);
  }
  const q = new Rng(seedOf(h, turn[0], turn[1]));
  const bark=rgb(0x655d4e), tilt=q.range(-0.10,0.10)*s;
  stem(g,[[0,-0.08,0,tr*1.42],[0,h*0.12,0,tr],[tilt,h*0.46,0,tr*0.72],
    [tilt*0.6,h*0.76,tilt,tr*0.34],[0,h*0.99,tilt,tr*0.035]],7,bark,turn[0],true);
  // Each principal bough carries a tapered midrib and paired, drooping
  // needle sprays. Individual laterals keep the outline ragged at close range.
  const dark = rgb(tones[0] === 0x2f6a76 ? 0x40584b : 0x485e4b), light = rgb(0x697d61);
  const branches=36;
  for (let i=0; i<branches; i++) {
    const t=(i+0.5)/branches, a=turn[0]+i*2.39996+q.range(-0.22,0.22);
    const ca=Math.cos(a), sa=Math.sin(a), reach=(0.18+2.06*Math.pow(1-t,0.67))*s*q.range(0.83,1.17);
    const y=h*(0.29+t*0.65+q.range(-0.018,0.018)), drop=reach*(0.32+0.18*(1-t));
    const mid: V3=[tilt+ca*reach*0.46,y-drop*0.75,tilt+sa*reach*0.46];
    const col=mix3(dark,light,t*0.40+q.range(0,0.16));
    if (i%4===0 && t<0.55) {
      stem(g,[[tilt,y,tilt,tr*(0.24-0.12*t)],[...mid,tr*0.10],
        [tilt+ca*reach,y-drop,tilt+sa*reach,tr*0.025]],4,bark,a);
    }
    const crown: V3=[-ca*reach*0.2,y-reach*0.86,-sa*reach*0.2];
    g.group(() => {
      for (let j=0; j<5; j++) {
        // The main spray extends upward near its tip. The secondary shoots
        // begin partway along the bough and hang below it under their own load.
        const pair=Math.max(0,Math.floor((j-1)/2)), side=j%2 ? -1 : 1;
        const at=j===0 ? 0.13 : 0.27+pair*0.30;
        const angle=j===0 ? a : a+side*q.range(0.40,0.87);
        const length=reach*(j===0 ? 0.89 : (0.74-pair*0.18)*q.range(0.86,1.12));
        const fall=j===0 ? drop*0.77 : length*q.range(0.52,0.99);
        const width=length*(j===0 ? 0.32 : 0.42);
        const tiltSide=j===0 ? q.range(-0.59,0.59) : side*q.range(0.37,0.65);
        const up: V3=[-Math.cos(angle)*length*0.5,fall*0.5,-Math.sin(angle)*length*0.5];
        const center: V3=[tilt+ca*reach*at-up[0],y-drop*at-up[1],tilt+sa*reach*at-up[2]];
        const right: V3=[-Math.sin(angle)*width,tiltSide*width,Math.cos(angle)*width];
        card(g,center,right,up,CELL.bough,(i+j)%2===0,col,0.78+0.08*t,0.97+0.08*t,crown,0.45,0.06,0.12+t*0.12);
      }
    });
  }
  // The top bud carries the single narrow, upright terminal spray.
  g.group(() => {
    for (let j=0; j<3; j++) {
      const a=turn[1]+j*TAU/3, ca=Math.cos(a), sa=Math.sin(a);
      const rise=(0.48+j*0.09)*s, reach=(0.18-j*0.03)*s;
      card(g,[ca*reach*0.5,h*0.91+rise*0.5,tilt+sa*reach*0.5],
        [-sa*s*0.11,0,ca*s*0.11],[-ca*reach*0.5,-rise*0.5,-sa*reach*0.5],CELL.bough,j===1,light,
        0.78,0.97,[0,h*0.86,0],0.4,0.10,0.21);
    }
  });
  g.sway(0);
  return { h, r: tr * 1.3 };
}

export function bush(g: Geo, r: Rng, s = 1, color?: number) {
  const n = r.int(2, 4);
  const parts: Array<{ c: V3; R: number; col: number }> = [];
  for (let i = 0; i < n; i++) {
    const a = r.range(0, TAU), d = i === 0 ? 0 : r.range(0.3, 0.7) * s;
    const br = (i === 0 ? 0.7 : r.range(0.4, 0.6)) * s;
    r.range(0, 3); r.int(0, 5);
    const col = color ?? r.pick([PAL.leafRust, PAL.leafOrange, 0xd9962e, PAL.leafTeal]);
    parts.push({ c: [Math.cos(a) * d, br * 0.6, Math.sin(a) * d], R: br * 1.12, col });
  }
  const q = new Rng(seedOf(n, parts[0].R, parts[n - 1].c[0]));
  const crown: V3 = [0, 0.1 * s, 0];
  for (const p of parts) {
    const teal=p.col===PAL.leafTeal;
    const col = mix3(rgb(p.col),rgb(teal ? 0x526548 : 0x827541),0.61);
    clump(g, q, p.c, {
      R: p.R, tall: 0.8, col, hi: mix3(col, teal ? rgb(0x84916a) : rgb(0xaa965d), 0.36),
      cells: [CELL.shrub, CELL.shrub, CELL.leafB], cards: 6, sway: 0.06, crown,
    });
  }
  g.sway(0);
}
