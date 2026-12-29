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

type Ring = [number, number, number, number, number?]; // x, y, z, radius, flex in metres

/** The card and stem writers pack the same transformed attributes as Geo's stock primitives. */
function transform(g: Geo): Matrix4 { return (g as unknown as { cur: Matrix4 }).cur; }

/** A continuous bark sleeve around a bent centreline. Shared rings close the elbows. */
function stem(g: Geo, rings: Ring[], sides: number, color: V3, twist: number, foot = false, detail = 1) {
  const matrix = transform(g), first = rings[0], last = rings[rings.length - 1];
  const side = new Vector3(first[2] - last[2], 0, last[0] - first[0]);
  if (side.lengthSq() < 0.0001) side.set(1, 0, 0);
  else side.normalize();
  const tangent = new Vector3(), across = new Vector3(), up = new Vector3();
  const normal = new Vector3(), position = new Vector3();
  // A fork spans metres, but only its diameter matters once it is inside
  // the crown. Keep the load-bearing limbs and drop fine twigs first.
  const lod = g.lodK, trim = g.trim;
  g.lodK *= detail;
  if (detail < .2) g.trim = true;
  g.group(() => {
    const base = g.pos.length / 3;
    let along = 0;
    for (let k = 0; k < rings.length; k++) {
      const [x, y, z, radius, flex = 0] = rings[k];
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
        const shade = (foot && k === 0 ? 0.58 : 1) * (0.94 + 0.14 * rib);
        g.col.push(color[0] * shade, color[1] * shade, color[2] * shade);
        g.uv.push(i / sides * (foot ? 1.9 : 0.75), along * 0.62);
        // Keep structural wood below the leaf dissolve threshold (.02)
        // even after the chunk builder quantises the weight to one byte.
        g.lay.push(T.BARK); g.emi.push(0); g.swy.push(detail >= .2 ? Math.min(.019,flex) : flex);
        if (k && i < sides) {
          const top = base + k * (sides + 1) + i, low = top - sides - 1;
          g.idx.push(low, low + 1, top + 1, low, top + 1, top);
        }
      }
    }
  });
  g.lodK = lod; g.trim = trim;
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
      const roll = q.range(-0.7, 0.7), cs = Math.cos(roll), sn = Math.sin(roll), hs = R * q.range(0.76, 1.10);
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
      const sw = o.sway * q.range(0.82, 1.16);
      const cell = q.pick(o.cells), flip = q.chance(0.5);
      // Tip sprays lift from the branch, the lower skirt hangs from it.
      const spray = () => card(g, p, right, up, cell, flip, col, k * 1.13, k * .81, nc, .36,
        sw * (.61 + .54*top), sw * (.94 - .53*top));
      if (i % 2 === 0) spray();
      else rest.push(spray);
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
export function emberTree(g: Geo, r: Rng, s = 1, palette: [number, number, number] = [0x696732, 0xb2832b, 0xdfab40]) {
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
  const fork: V3 = [kink*h*0.24, h*0.48, q.range(-0.055,0.055)*h];
  const crown: V3 = [fork[0]*1.5 + cr*q.range(-0.15,0.15), cy+cr*0.15, fork[2]*1.6];
  const leader: Ring[] = [[0,-0.08*s,0,tk*1.65],[fork[0]*0.15,h*0.10,fork[2]*0.15,tk*1.0],
    [fork[0],fork[1],fork[2],tk*0.78,.008],[crown[0]+tk*0.44,h*0.73,crown[2]-tk*0.57,tk*0.59,.018],
    [crown[0],cy+cr*0.31,crown[2],tk*0.32,.026],[crown[0]+cr*0.18,cy+cr*1.03,crown[2]-cr*0.15,tk*0.055,.03]];
  const phase = q.range(0,TAU);
  stem(g,leader,8,bark,phase,true);
  // Root flares roll into the soil outside the collar.
  for (let i = 0; i < 3; i++) {
    const a = phase + i * TAU / 3 + q.range(-0.22,0.22), ca = Math.cos(a), sa = Math.sin(a);
    const reach = tk * q.range(2.1,3.1);
    stem(g, [[ca*tk*0.56,tk*1.62,sa*tk*0.56,tk*0.32],
      [ca*tk*1.25,tk*0.29,sa*tk*1.25,tk*0.36], [ca*reach,-tk*0.19,sa*reach,tk*0.08]], 3, bark, a, false, .16);
  }
  const gold=rgb(palette[2]), main=rgb(palette[1]);
  const big = Math.pow(s,0.52);
  // A dominant limb opens the crown to one side. Narrow trees keep their
  // leader, spreading trees put that growth into longer outer limbs.
  const spread = q.range(.85,1.16), axis = q.range(0,TAU);
  // Each lower crown segment grows from its own scaffold limb.
  for (let i = 0; i < ring.length; i++) {
    const b = ring[i];
    const R = Math.min(1.75, Math.max(1.25, b.R * 0.8)) * big;
    const exposure = Math.cos(b.a-axis);
    const reach = Math.max(b.d, cr * 0.68) * 1.36 * spread * (1+.18*exposure);
    const c: V3 = [crown[0] + Math.cos(b.a) * reach, b.y - cr * (.06+.14*exposure), crown[2] + Math.sin(b.a) * reach];
    // boughs leave the trunk at staggered heights, run out, then turn up into their leaves
    const t = (i + 0.3) / ring.length;
    const launch = 0.32 + t*0.38;
    const span = launch < 0.48 ? 1 : 2, a = leader[span], z = leader[span+1];
    const f = (h*launch-a[1])/(z[1]-a[1]);
    const from: V3 = [a[0]+(z[0]-a[0])*f,h*launch,a[2]+(z[2]-a[2])*f];
    const bend=q.range(-0.27,0.27)*reach, ca=Math.cos(b.a), sa=Math.sin(b.a);
    const elbow: V3 = [from[0]+(c[0]-from[0])*0.42-sa*bend,from[1]+(c[1]-from[1])*0.48,from[2]+(c[2]-from[2])*0.42+ca*bend];
    const wrist: V3 = [c[0]-ca*reach*0.18,c[1]-R*0.42,c[2]-sa*reach*0.18];
    const tip: V3 = [c[0]+ca*R*.32, c[1]+R*.2, c[2]+sa*R*.32];
    const flex = (a[4] ?? 0)*(1-f) + (z[4] ?? 0)*f;
    stem(g,[[...from,tk*(.51-t*.13),flex],[...elbow,tk*.28,.019],[...wrist,tk*.16,.026],
      [...tip,tk*.028,.031]],4,bark,phase+b.a,false,.31);
    const side = i%2 ? -1 : 1;
    stem(g,[[...elbow,tk*.18,.019],[wrist[0]-sa*side*R*.43,wrist[1]+R*.17,wrist[2]+ca*side*R*.43,tk*.075,.055],
      [c[0]-sa*side*R*.65,c[1]+R*.30,c[2]+ca*side*R*.65,tk*.018,.10]],3,twig,b.a,false,.075);
    // One tapered shoot runs beyond the main mass. Small, tilted sprays
    // break its outline and catch gusts at their free ends.
    const end: V3 = [tip[0] + ca*R*.69 - sa*side*R*.24, tip[1]+R*q.range(-.18,.38),
      tip[2] + sa*R*.69 + ca*side*R*.24];
    stem(g, [[...tip,tk*.058,.031],[...end,tk*.012,.13]],3,twig,b.a,false,.11);
    const col = rgb(b.col);
    const hi = mix3(col, gold, .6);
    clump(g, q, c, { R, tall: q.range(.72,1.02), col, hi, cells: [CELL.leafA, CELL.leafA, CELL.leafB],
      cards: 8, sway: b.sway, crown, k: .9 + .2 * Math.min(1, Math.max(0, (c[1] - cy) / cr + .5)) });
    clump(g, q, end, { R: R*q.range(.38,.56), tall: .72, col: mix3(col,hi,.3), hi,
      cells: [CELL.leafB], cards: 3, sway: b.sway*1.33, crown });
  }
  // Interleave upper sprays with the bough tips and the central leader.
  const up = ring.length >= 5 ? 4 : 3, ua = ring[0].a + Math.PI / ring.length;
  for (let i = 0; i < up; i++) {
    const a = ua + (i / up) * TAU + q.range(-0.25, 0.25), d = cr * q.range(0.56, 0.7);
    const col = mix3(main, i % 2 ? gold : rgb(palette[0]), 0.3);
    clump(g, q, [crown[0] + Math.cos(a) * d, cy + cr * q.range(.34, .69), crown[2] + Math.sin(a) * d],
      { R: Math.min(1.75, cr * .68) * big, col, hi: mix3(col, gold, .65), cells: [CELL.leafA, CELL.leafB], cards: 8, sway: .22, crown, k: 1.05 });
  }
  clump(g, q, [crown[0] + cr*.18, cy + cr * (1.05/spread), crown[2] - cr*.15],
    { R: Math.min(1.75, cr * .62) * big, tall: 1.1/spread, col: mix3(main, gold, .4), hi: gold, cells: [CELL.leafA, CELL.leafB], cards: 9, sway: .28, crown, k: 1.14 });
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
  stem(g,[[0,-0.08,0,tr*1.42],[0,h*0.16,0,tr],[lean,h*0.45,0,tr*0.70,.009],
    [lean*1.55,h*0.70,s*0.12,tr*0.42,.02],[lean*1.3,h*0.97,s*0.18,tr*0.045,.031]],6,bark,phase,true);
  const crown: V3 = [lean, h * 0.62, 0], gold = rgb(0xe0bc52);
  // a column of clumps, widest a third of the way up, each a little off the axis
  const n = 6, a0 = q.range(0, TAU);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const R = (.82 + .6 * Math.sin(Math.PI * Math.min(1, t * .84 + .19))) * s * (1 + jit[(i % 4) * 3]);
    const off = (.39 - .28 * t) * s, a = a0 + i * 2.2;
    const col = mix3(rgb(tones[Math.min(3, Math.floor(t * 3.99))]),rgb(0x587038),.64*(1-t));
    const y = h*(0.27+t*0.68);
    const ca=Math.cos(a), sa=Math.sin(a);
    if(i<5) stem(g,[[lean,y-h*.15,0,tr*.33,.02*t],[ca*R*.52,y-R*.62,sa*R*.52,tr*.16,.046],
      [ca*R*.74,y+R*.3,sa*R*.74,tr*.025,.12]],3,bark,phase+a,false,.11);
    clump(g, q, [ca*off+lean, y, sa*off], {
      R, tall: 1.18+.39*t, col, hi: mix3(col, gold, .38+.39*t), cells: [CELL.leafA, CELL.leafB], cards: 7,
      sway: .13 + t * .21, crown, k: .84 + .28 * t,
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
  stem(g,[[0,-0.08,0,tr*1.42],[0,h*0.12,0,tr],[tilt,h*0.46,0,tr*0.72,.008],
    [tilt*.6,h*.76,tilt,tr*.34,.02],[0,h*.99,tilt,tr*.035,.03]],6,bark,turn[0],true);
  // Each principal bough carries a tapered midrib and paired, drooping
  // needle sprays. Individual laterals keep the outline ragged at close range.
  const dark = rgb(tones[0] === 0x2f6a76 ? 0x294d48 : 0x395540), light = rgb(0x83a079);
  const branches=34;
  const spread=q.range(.88,1.11);
  for (let i=0; i<branches; i++) {
    const t=(i+0.5)/branches, a=turn[0]+i*2.39996+q.range(-0.22,0.22);
    // Long shelves separated by shorter shoots leave glimpses of the trunk.
    const whorl = Math.sin(t*TAU*5+turn[2]);
    const ca=Math.cos(a), sa=Math.sin(a), reach=(.33+2.02*Math.pow(1-t,.73))*s*spread*(1+.12*whorl)*q.range(.90,1.08);
    const y=h*(.30+t*.65+q.range(-.015,.015)), drop=reach*(.21+.21*(1-t));
    const mid: V3=[tilt+ca*reach*.46,y-drop*.70,tilt+sa*reach*.46];
    const col=mix3(dark,light,t*.47+q.range(0,.13));
    if (i%4===0 && t<0.55) {
      stem(g,[[tilt,y,tilt,tr*(.24-.12*t),.012*t],[...mid,tr*.10,.039],
        [tilt+ca*reach,y-drop,tilt+sa*reach,tr*.025,.11]],3,bark,a,false,.095);
    }
    const crown: V3=[-ca*reach*0.2,y-reach*0.86,-sa*reach*0.2];
    // Paired pendulous fans carry the silhouette to distance. The smaller
    // new shoot turns up from the outer third and catches the light.
    const spray = (j: number) => {
        const side=j===1 ? -1 : 1, tip=j===3;
        const at=tip ? .66 : j===0 ? .01 : .22;
        const angle=j===0 ? a : a+side*(tip ? .08 : q.range(.39,.74));
        const length=reach*(tip ? .49 : j===0 ? 1.02 : q.range(.74,.94));
        const fall=tip ? -.14*length : j===0 ? drop : length*q.range(.52,.91);
        const width=length*(j===0 ? .41 : .49);
        const tiltSide=j===0 ? q.range(-.49,.49) : side*q.range(.40,.73);
        const up: V3=[-Math.cos(angle)*length*0.5,fall*0.5,-Math.sin(angle)*length*0.5];
        const center: V3=[tilt+ca*reach*at-up[0],y-drop*at-up[1],tilt+sa*reach*at-up[2]];
        const right: V3=[-Math.sin(angle)*width,tiltSide*width,Math.cos(angle)*width];
        const flex = .115+t*.12;
        card(g,center,right,up,CELL.bough,(i+j)%2===0,tip ? mix3(col,light,.28) : col,
          .68+.12*t,1.10+.11*t,crown,.45,.016*t+at*flex,flex);
    };
    g.group(() => { spray(0); spray(1); spray(2); });
    if (i%2 === 0) {
      const v = g.vertexCount;
      g.group(() => spray(3));
      for (let k=v; k<v+4; k++) g.lay[k] = LEAF_CARD+1;
    }
  }
  // The top bud carries the single narrow, upright terminal spray.
  g.group(() => {
    for (let j=0; j<3; j++) {
      const a=turn[1]+j*TAU/3, ca=Math.cos(a), sa=Math.sin(a);
      const rise=(.071+j*.018)*h, reach=(.24-j*.04)*s;
      card(g,[ca*reach*0.5,h*0.91+rise*0.5,tilt+sa*reach*0.5],
        [-sa*s*.21,0,ca*s*.21],[-ca*reach*.5,-rise*.5,-sa*reach*.5],CELL.bough,j===1,light,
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
    const col = mix3(rgb(p.col),rgb(teal ? 0x345a43 : 0x708041),.63);
    clump(g, q, p.c, {
      R: p.R, tall: q.range(.62,.97), col, hi: mix3(col, teal ? rgb(0x89a35e) : rgb(0xd59c43), .52),
      cells: [CELL.shrub, CELL.shrub, CELL.leafB], cards: 5, sway: .096, crown,
    });
  }
  g.sway(0);
}

/** A wall-trained rowan in a reclaimed cask. The forks clear the footway
 * before reaching for the sun. Foliage uses the wind and cutouts of the hills. */
export function caskRowan(g: Geo) {
  const q = new Rng(3412), wood = rgb(0x715246), twig = rgb(0x704539);
  // Local X points out from the shop, negative Z around its corner.
  stem(g, [[0,-.09,0,.245],[.034,.32,-.026,.201],[-.13,.87,.035,.166],[-.102,1.46,-.05,.179],
    [.21,1.91,-.31,.141],[.24,2.63,-.45,.136],[.64,3.04,-.52,.095],[.84,3.43,-.78,.082],
    [1.08,4.29,-.76,.057],[.96,4.84,-.66,.018]],8,wood,1.88);
  stem(g, [[.23,2.28,-.41,.112],[.34,2.68,-.73,.098],[.85,2.82,-1.39,.091],
    [1.42,3.05,-1.61,.062],[1.87,3.46,-2.19,.054],[2.68,3.53,-2.47,.016]],6,wood,2.3);
  stem(g, [[-.08,1.29,0,.11],[.27,1.54,.41,.097],[.44,2.13,.53,.076],
    [.39,2.64,1.03,.059],[.81,2.97,1.46,.015]],6,wood,.4);

  const crown: V3 = [1.4,3.56,-.82];
  const branch = (root: V3, p: V3, size: number, shade: number, tip: number) => {
    const [x,y,z] = p;
    const elbow: Ring = [(x+root[0])*.5+q.range(-.1,.1), root[1]*.61+y*.39-.1,
      (z+root[2])*.5+q.range(-.14,.14), .039*size, .01];
    stem(g, [[...root,.041*size],elbow,[x,y,z,.008*size,.027]],5,twig,1,false,.39);
    const col = rgb(shade), hi = rgb(tip);
    for (let i=0;i<5;i++) {
      const a = i*2.4+x;
      const c: V3 = [x+size*.57*Math.cos(a),y+size*q.range(-.29,.28),z+size*.7*Math.sin(a)];
      const R = q.range(.49,.80)*size;
      clump(g,q,c,{ R,tall:.8,col,hi,cells:[CELL.leafB,CELL.leafA],cards:8,sway:.14,crown });
    }
    clump(g,q,[x,y+size*.35,z],{ R:size*.88,tall:.73,col:mix3(col,hi,.65),hi,
      cells:[CELL.leafB,CELL.leafA],cards:9,sway:.19,crown });
  };
  branch([.41,2.29,.74],[.80,2.63,1.54],.88,0x917735,0xe89535);
  branch([.60,3.05,-.52],[1.36,3.12,.87],1.03,0xb33c1b,0xef9424);
  branch([.44,2.69,-.86],[1.56,2.18,-.84],.68,0x96812e,0xf7a52d);
  branch([.82,2.81,-1.38],[.65,3.26,-2.25],.79,0xa73222,0xd9491b);
  branch([1.42,3.05,-1.61],[2.73,2.93,-1.81],1.07,0xc03524,0xf06b23);
  branch([1.88,3.43,-2.14],[3.15,3.56,-2.93],.80,0xb52917,0xf98635);
  branch([1.88,3.43,-2.14],[2.05,4.18,-2.29],1.21,0xc34e29,0xf88424);
  branch([.88,3.64,-.77],[2.23,4.42,-.88],.97,0xbc2920,0xff8032);
  branch([1.04,4.18,-.76],[1.17,5.03,-.75],1.13,0xf06818,0xffcd4c);
  branch([.64,3.04,-.52],[.68,4.07,.72],.91,0xc34610,0xe99420);
}

/** Apricot trumpet vine tucked under the stone return above the stacked cases. */
export function apronVine(g: Geo) {
  const q = new Rng(2611), wood=rgb(0x846031);
  for (const s of [-1,1]) {
    stem(g, [[0,-.14,.17,.078],[.11,.4,s*.26,.055],[.22,.65,s*1.08,.041],
      [.43,1.24,s*1.18,.032],[.54,1.53,s*1.44,.014]],5,wood,.79);
    const crown: V3=[.46,.7,s*.99];
    for(let k=0;k<7;k++) {
      const a = k*1.8;
      const c: V3 = [.45+.26*Math.cos(a),.72+.39*Math.sin(a)+.14*k,s*(.2*k+.32)];
      const top = k>3;
      clump(g,q,c,{R:top?.75:.66,tall:.95,col:rgb(top?0xcc6522:0x53661f),hi:rgb(top?0xf6c742:0xc2b43d),
        cells:[CELL.leafA,CELL.leafB,CELL.shrub],cards:10,sway:.123,crown});
    }
    for(let i=0;i<3;i++){
      const z=s*(i*.53+.14);
      for(let k=0;k<3;k++)clump(g,q,[.35,-k*.27,z+.09*Math.sin(i+k)],{
        R:.53-k*.119,tall:1.5,col:rgb(0x5b821f),hi:rgb(0xb5bb31),
        cells:[CELL.leafB,CELL.shrub],cards:6,sway:.08,crown});
    }
  }
}

/** Two shelf pines. A bent pine carries short, sunlit parasols while a
 * spruce keeps a drooping skirt. Tapered trunks, individual sprays
 * and the hill wind replace the three intersecting full-tree cutouts. */
export function ledgePine(g: Geo, h: number, spruce: boolean, seed: number) {
  const q = new Rng(seed);
  const bark = rgb(q.pick([0x64503f,0x5a483a,0x735443]));
  const low = rgb(spruce ? 0x1d423d : 0x293c27);
  const high = rgb(spruce ? q.pick([0x707c48,0x558461,0x539487]) : 0x91a148);
  const lean = h * q.range(.03,.09), phase = q.range(0,TAU);
  const tr = h * (spruce ? .022 : .032);
  function axis(t:number): V3 {
    const x = spruce ? lean * t*t : h*.068*Math.sin(t*9)*Math.min(1,t*2) - t*lean;
    return [x,t*h,.5*lean*t];
  }
  const wood: Ring[] = [[0,-.18,0,tr*1.33]];
  for (const t of [.09,.31,.55,.74,.92,.986])
    wood.push([...axis(t), tr*(1-t*.96),t*t*.018]);
  stem(g,wood,6,bark,phase,true);
  const spray = (start: V3, a:number, length:number, drop:number, width:number, tone:number, t:number) => {
    const ca = Math.cos(a), sa = Math.sin(a);
    const p: V3 = [start[0]+ca*length*.5,start[1]-drop*.5,start[2]+sa*length*.5];
    const up: V3 = [-ca*length*.54,drop*.54,-sa*length*.54];
    const right: V3 = [-sa*width,width*q.range(-.74,.74),ca*width];
    const n: V3 = [start[0],start[1]-length*.71,start[2]];
    const colour = mix3(low,high,tone);
    card(g,p,right,up,CELL.bough,q.chance(.5),colour,.65+.32*t,1.12,n,.45,.013*t,.095+t*.10);
  };
  const levels = spruce ? 26 : 11;
  for (let i = 0; i < levels; i++) {
    const d = (i+.3)/levels, t = (spruce ? .29+.68*d : .36+.58*d) + q.range(-.022,.022);
    const a = phase + i*2.39996 + q.range(-.23,.23);
    const len = h * q.range(.84,1.16) * (spruce ? .04+.22*(1-d)**.7 : .138+.18*(1-d));
    const drop = len * (spruce ? q.range(.21,.69) : q.range(-.21,.19));
    const p = axis(t);
    const joint = (r:number, rY:number): V3 => [p[0]+Math.cos(a)*len*r,p[1]-drop*rY,p[2]+Math.sin(a)*len*r];
    if (!spruce || (i%5===0 && d<.69))
      stem(g,[[...p,tr*.22],[...joint(.51,.8),tr*.13,.022],[...joint(.87,1),tr*.035,.045]],3,bark,a,false,spruce ? .1 : .38);
    const tone = q.range(.04,.20)+d*.44;
    g.group(() => {
      if (spruce) {
        spray(p,a,len,drop,len*.50,tone,t);
        for (const s of [-1,1]) spray(joint(.15,.23),a+s*q.range(.38,.58),len*.81,drop*1.46,len*.45,tone,t);
      } else {
        for (const s of [-1,1]) {
          spray(joint(.27,.45),a+s*.27,len*.81,len*.11,len*.36,tone,t);
          spray(joint(.48,.78),a+s*.85,len*.48,len*.18,len*.34,tone+.1,t);
          spray(joint(.53,.73),a+s*.19,len*.42,-len*.32,len*.32,tone+.19,t);
        }
      }
    });
  }
  g.group(() => {
    for (let i=0;i<3;i++)
      spray(axis(.99),phase+i*TAU/3,h*.058,h*.1,h*.048,.8,1);
  });
  g.sway(0);
}
