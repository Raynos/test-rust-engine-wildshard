// The island cliffs: which islands have them, of what stone, and where no rock may stand; the turf that rolls over
// their brows; the solid walls of the bedded ones; and the shore's big boulders.
//
// The rock itself is drawn by cliffSkin.ts (its shapes) and cliffPaint.ts (its cracks, ledges' green and the tide's
// mark): one mesh, one draw, an island or two. It casts no shadow, standing in the face's own. Port Barnacle's and
// Driftwood's walls are solid (cliffBeds.ts, laid by their sites) and the skin stands inside them; on the other islands
// the land is the solid, and the rock keeps close to it wherever a body can come. The shore's boulders collide: the
// island sites lay them (`shoreRocks`, through Site.piece with a shadow proxy).
import * as THREE from 'three';
import { T } from './geo.ts';
import { toonMaterial } from './toon.ts';
import { LOOK_NEW } from './look.ts';
import { LEAF_U } from './leafCards.ts';
import { upperColor } from './terrainMesh.ts';
import { bedPlan } from './cliffBeds.ts';
import type { BedMesh } from './cliffBeds.ts';
import { cliffSkin, sink } from './cliffSkin.ts';
import type { CliffSkin, SkinIsle } from './cliffSkin.ts';
import { CLIFF_PAINT, CLIFF_SKIN_PARS, CLIFF_U, STONE } from './cliffPaint.ts';
import type { StoneKind } from './cliffPaint.ts';
import { pageTier } from './tier.ts';
import { CELL, ISLES, moveOf, on, TRAILS } from '../world/layout.ts';
import type { IsleId } from '../world/layout.ts';
import type { Terrain } from '../world/terrain.ts';
import type { Site } from './models/kit.ts';
import { driftArch, paintOf, stoneMesh } from './cutStone.ts';
import type { StonePlan } from './cutStone.ts';

type G = (x: number, z: number) => number;
const hash = (a: number, b: number, c: number): number => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };

interface IsleCliffs {
  id: IsleId;
  /** how far from the isle's middle a face is looked for */
  reach: number;
  /** the stone, a few tints of it, each block or column one of them */
  rock: number[];
  /** what it is and how it breaks (cliffPaint.ts, cliffSkin.ts) */
  stone: StoneKind;
  /** the green on its ledges */
  green: number;
  /** the middle lines of its hills, [ax, az, bx, bz, radius] from the isle's middle, which buttresses stand round */
  spines?: [number, number, number, number, number][];
  /** metres a buttress at that radius, and the heights of its tiers */
  wide?: number; tiers?: number[];
  /** the island whose mesh this one's rock is drawn in (its own, if none) */
  mesh?: IsleId;
  /** its cliffs are solid walls traced along the land's contours (cliffBeds.ts) */
  beds?: boolean;
  /** a spot no rock is laid on (a built wall, a quay) */
  keep?: (x: number, z: number) => boolean;
  /** no rock below this height: the mountain's foot is left as a green apron down to the shore */
  floor?: number;
  /** discs no rock comes near, [x, z, r]: a ledge to land on, a marked way up */
  avoid?: [number, number, number][];
  /** discs, [x, z, r], left as the land's own bare stone: a bank a hero climbs */
  plain?: [number, number, number][];
  /** discs, [x, z, r], where no rock is drawn: a bank of sand (only over faces with no solid of their own) */
  sand?: [number, number, number][];
  /** a brow that carries no turf (paving, bare rock) */
  bare?: (x: number, z: number, y: number) => boolean;
}

/** the way up Emberpeak, as discs: the landing, the lantern path, the four vent ledges, the summit shrine */
const EMBER_WAY: [number, number, number][] = [[150, 22, 14], [169, 24, 9], [180, 19, 9], [188, 9, 9], [192.8, 1, 9], [213, 5, 12]];
{
  const way: [number, number][] = [[150, 22], [160, 20], [168, 15], [176, 12], [183, 14], [189, 9], [194, 3], [199, 6]];
  for (let i = 0; i < way.length - 1; i++) for (let k = 0; k < 3; k++) EMBER_WAY.push([way[i][0] + ((way[i + 1][0] - way[i][0]) * k) / 3, way[i][1] + ((way[i + 1][1] - way[i][1]) * k) / 3, 7]);
}

/** (spots and tests are written in chart coordinates; the map at the end stands them with their islands) */
export const CLIFF_ISLES: IsleCliffs[] = ([
  // Driftwood Isle: warm sandstone under the camp's hill and the lookout (the disc in the west: the reef's slate is not its stone)
  { id: 'driftwood', reach: 84, stone: STONE.sand, green: 0x7cc24c, rock: [0xf2b184, 0xe8a076, 0xdf9470, 0xf0aa7c], beds: true, plain: [[-74, 93, 15]], sand: [[-61, 112, 9]], avoid: [[-154, 68, 14]] },
  // Lighthouse Rock: white chalk in tall bays, strings of flint across them
  { id: 'lighthouse', reach: 64, stone: STONE.chalk, green: 0x86c653, rock: [0xfffaf0, 0xf8f2e8, 0xfdf6ea], spines: [[0, -22, 0, 12, 16], [-6, -57, -6, -50, 7]], wide: 6.4, tiers: [7.5, 9, 6.5] },
  // Port Barnacle: tan sandstone on the headland and under the town; the quay's own dressed wall is left alone,
  // and a brow inside the town is paved
  { id: 'port', reach: 78, stone: STONE.sand, green: 0x86c24e, rock: [0xe8c69c, 0xdcb78c, 0xd2aa82, 0xe4bf94], beds: true,
    keep: (x, z) => !(Math.abs(x) < 30 && z > -192) && !(Math.abs(x) < 7 && z > -220 && z < -200),
    bare: (x, z, y) => y < 12 || (Math.abs(x) < 34 && z > -236 && z < -196) },
  // Emberpeak: black basalt in organ pipes, tier over tier; the pilgrims' way up the west flank (its lanterns, the
  // vents' ledges, the molten seam) and the shrine are left bare
  { id: 'ember', reach: 84, stone: STONE.basalt, green: 0x6fa64a, rock: [0x7c707e, 0x6e6478, 0x8a767c, 0x74687c], spines: [[0, 0, 0, 0, 50]], wide: 5.4, tiers: [15, 19, 13, 17], floor: 11, avoid: EMBER_WAY },
  // Wrecker's Teeth: blades of dark slate, all of one lean; the Marigold's berth is left bare
  { id: 'wreck', reach: 40, stone: STONE.slate, green: 0x8cc24e, rock: [0x6f7288, 0x62667c, 0x7a7c90, 0x686c84], avoid: [[-172, 52, 16]], mesh: 'driftwood' },
  // Mossback Isle: grey bellies of karst that overhang their feet, under cushions of moss; the ruins' terrace and the landing are left bare
  { id: 'mossback', reach: 58, stone: STONE.karst, green: 0x5f9f3e, rock: [0xb4b6a4, 0xa6a998, 0xc0bfa8, 0xacae9e], spines: [[-19, 3, -19, 3, 15], [22, 13, 22, 13, 15], [-8, -28, 6, -30, 10]], wide: 6.2, tiers: [7, 9, 6, 8], avoid: [[4, 205, 17], [-3, 172, 12], [-1, 231, 12]] },
] satisfies IsleCliffs[]).map((c: IsleCliffs) => {
  const [dx, dz] = moveOf(c.id), { keep, bare } = c;
  const spots = (s?: [number, number, number][]) => s?.map(([x, z, r]): [number, number, number] => [...on(c.id, x, z), r]);
  return { ...c, avoid: spots(c.avoid), plain: spots(c.plain), sand: spots(c.sand), keep: keep && ((x, z) => keep(x - dx, z - dz)), bare: bare && ((x, z, y) => bare(x - dx, z - dz, y)) };
});

const trailPts: [number, number][] = [];
for (const t of TRAILS) for (let i = 0; i < t.pts.length - 1; i++) {
  const [ax, az] = t.pts[i], [bx, bz] = t.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5));
  for (let k = 0; k <= n; k++) trailPts.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
}
const nearTrail = (x: number, z: number, r: number): boolean => trailPts.some(([tx, tz]) => (tx - x) * (tx - x) + (tz - z) * (tz - z) < r * r);

/** the turf rim of an island's brows as triangles: positions, normals and colours, three numbers a corner */
export interface CliffRim { pos: number[]; nor: number[]; col: number[] }

/**
 * The turf that rolls over a cliff's brow: one unbroken strip along the line where the land turns from turf
 * to a face (the contour of its slope at 45 degrees, traced a metre at a time), lying on the turf behind the
 * line, standing out over the drop and hanging in a ragged skirt, no two points of it the same length. It takes
 * the land's own turf colour at each point (`turf`; null where the land there is not turf), so it reads as
 * the same grass gone over the edge.
 */
export function rimPlan(g: G, isle: IsleCliffs, turf: (x: number, z: number, y: number, ny: number, out: THREE.Color) => boolean): CliffRim {
  const I = ISLES[isle.id], n = Math.ceil(isle.reach), w = 2 * n + 1, TH = 1.0;
  const rim: CliffRim = { pos: [], nor: [], col: [] };
  const slope = (x: number, z: number): number => {
    const a = g(x + 1, z), b = g(x - 1, z), c = g(x, z + 1), d = g(x, z - 1);
    return a > -4 && b > -4 && c > -4 && d > -4 ? Math.hypot(a - b, c - d) / 2 : 0;
  };
  const S = new Float32Array(w * w);
  for (let iz = 0; iz < w; iz++) for (let ix = 0; ix < w; ix++) S[iz * w + ix] = Math.hypot(ix - n, iz - n) <= isle.reach ? slope(I.x + ix - n, I.z + iz - n) : 0;
  const c0 = new THREE.Color(), c1 = new THREE.Color();
  /** a point of the rim: where it leaves the turf (c), its outer edge (o), the tip of its skirt (h), its colour */
  interface V { c: number[]; o: number[]; h: number[]; d: number[]; col: number[] }
  const vert = (x: number, z: number, long: number): V | null => {
    const dx = (g(x + 1, z) - g(x - 1, z)) / 2, dz = (g(x, z + 1) - g(x, z - 1)) / 2, sl = Math.hypot(dx, dz);
    if (!(sl > 0.3)) return null;
    const ux = -dx / sl, uz = -dz / sl, r = hash(Math.round(x * 16), Math.round(z * 16), 21), r2 = hash(Math.round(x * 16), Math.round(z * 16), 22);
    const cx = x - ux * 0.45, cz = z - uz * 0.45, cy = g(cx, cz) + 0.06, out = 0.22 + r * 0.3;
    if (!turf(x - ux * 1.5, z - uz * 1.5, cy, 1 / Math.sqrt(1 + slope(x - ux * 1.5, z - uz * 1.5) ** 2), c0)) return null;
    return {
      c: [cx, cy, cz], o: [x + ux * out, cy - 0.06 - 0.05 * r2, z + uz * out],
      h: [x + ux * (out + 0.1), cy - 0.3 - (0.25 + 0.75 * r2) * long, z + uz * (out + 0.1)], d: [ux, uz], col: [c0.r, c0.g, c0.b],
    };
  };
  const quad = (a: number[], b: number[], c: number[], d: number[], nx: number, ny: number, nz: number, ca: number[], cb: number[], ka: number, kb: number): void => {
    // (wound so the face looks the way of its normal)
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], fx = d[0] - a[0], fy = d[1] - a[1], fz = d[2] - a[2];
    const flip = (ey * fz - ez * fy) * nx + (ez * fx - ex * fz) * ny + (ex * fy - ey * fx) * nz < 0;
    const P = flip ? [a, d, c, a, c, b] : [a, b, c, a, c, d], K = flip ? [0, 1, 1, 0, 1, 0] : [0, 0, 1, 0, 1, 1];
    // corners a, d are of the first point (ca), b, c of the second (cb); a, b the upper edge (ka), c, d the lower (kb)
    const who = flip ? [0, 0, 1, 0, 1, 1] : [0, 1, 1, 0, 1, 0];
    for (let i = 0; i < 6; i++) {
      rim.pos.push(P[i][0], P[i][1], P[i][2]); rim.nor.push(nx, ny, nz);
      const cc = who[i] ? cb : ca, k = K[i] ? kb : ka;
      rim.col.push(Math.min(1, cc[0] * k), Math.min(1, cc[1] * k), Math.min(1, cc[2] * k));
    }
  };
  for (let iz = 0; iz < w - 1; iz++) for (let ix = 0; ix < w - 1; ix++) {
    const s = [S[iz * w + ix], S[iz * w + ix + 1], S[(iz + 1) * w + ix + 1], S[(iz + 1) * w + ix]];
    const E: [number, number, number, number][] = [[0, 0, 1, 0], [1, 0, 1, 1], [0, 1, 1, 1], [0, 0, 0, 1]], si = [[0, 1], [1, 2], [3, 2], [0, 3]];
    const pts: [number, number][] = [];
    for (let e = 0; e < 4; e++) {
      const a = s[si[e][0]], b = s[si[e][1]];
      if ((a - TH) * (b - TH) >= 0) continue;
      const u = (TH - a) / (b - a);
      pts.push([I.x + ix - n + E[e][0] + (E[e][2] - E[e][0]) * u, I.z + iz - n + E[e][1] + (E[e][3] - E[e][1]) * u]);
    }
    if (pts.length !== 2) continue;
    const mx = (pts[0][0] + pts[1][0]) / 2, mz = (pts[0][1] + pts[1][1]) / 2, y = g(mx, mz);
    const dx = (g(mx + 1, mz) - g(mx - 1, mz)) / 2, dz = (g(mx, mz + 1) - g(mx, mz - 1)) / 2, sl = Math.hypot(dx, dz);
    if (!(sl > 0.3) || y < 3.2) continue;
    const ux = -dx / sl, uz = -dz / sl;
    // a brow: gentle and higher behind the line, a drop in front of it
    if (slope(mx - ux * 1.6, mz - uz * 1.6) > 0.75 || g(mx - ux * 1.6, mz - uz * 1.6) < y || y - g(mx + ux * 2.2, mz + uz * 2.2) < 1.7) continue;
    // the tip of a knoll is no brow: the strips of its two sides met there and stood up through each other
    if (g(mx - ux * 3.4, mz - uz * 3.4) < y - 0.4 || slope(mx - ux * 3, mz - uz * 3) > TH) continue;
    if ((isle.bare && isle.bare(mx, mz, y)) || nearTrail(mx, mz, 3.6)) continue;
    const a = vert(pts[0][0], pts[0][1], 1), b = vert(pts[1][0], pts[1][1], 1), m = vert(mx, mz, 0.45);
    if (!a || !b || !m) continue;
    c1.setRGB(m.col[0], m.col[1], m.col[2]);
    for (const [p, q] of [[a, m], [m, b]] as [V, V][]) {
      quad(p.c, q.c, q.o, p.o, 0, 1, 0, p.col, q.col, 1, 1.04);
      // (the skirt is lit as turf that leans out: mostly up, so it stays in the turf's own tone, a step darker)
      const nx = (p.d[0] + q.d[0]) * 0.22, nz = (p.d[1] + q.d[1]) * 0.22, nl = Math.hypot(nx, 0.9, nz);
      quad(p.o, q.o, q.h, p.h, nx / nl, 0.9 / nl, nz / nl, p.col, q.col, 0.9, 0.74);
    }
  }
  return rim;
}

/** where an island's rock may stand: clear of its ways and of what is built into it */
const openOf = (isle: IsleCliffs, drawn = false) => {
  const I = ISLES[isle.id], shut = [...(isle.avoid ?? []), ...(isle.plain ?? []), ...(drawn ? isle.sand ?? [] : [])];
  return (x: number, z: number): boolean => Math.hypot(x - I.x, z - I.z) < isle.reach && (!isle.keep || isle.keep(x, z)) && !nearTrail(x, z, 3.4) && !shut.some(([ax, az, r]) => Math.hypot(ax - x, az - z) < r);
};

/** the solid walls of an island's cliffs in beds (cliffBeds.ts); null where the land itself is the solid */
export function cliffBedsOf(g: G, isle: IsleCliffs): BedMesh | null {
  if (!isle.beds) return null;
  const I = ISLES[isle.id];
  return bedPlan(g, { x: I.x, z: I.z, reach: isle.reach, rock: isle.rock, open: openOf(isle) });
}

/** an island's rock as it is drawn (cliffSkin.ts) */
export function cliffSkinOf(g: G, isle: IsleCliffs, lite = false): CliffSkin {
  const I = ISLES[isle.id];
  const at: SkinIsle = { x: I.x, z: I.z, reach: isle.reach, rock: isle.rock, open: openOf(isle, true), stone: isle.stone, green: isle.green, wide: isle.wide, beds: isle.tiers, floor: isle.floor, lite,
    spines: isle.spines?.map(([ax, az, bx, bz, r]) => [I.x + ax, I.z + az, I.x + bx, I.z + bz, r]) };
  return cliffSkin(g, at);
}

export interface CliffPlan { id: IsleId; skin: CliffSkin; rim: CliffRim }
/** every island's cliffs, by island (made once a land) */
export function cliffPlans(terrain: Terrain): CliffPlan[] {
  let plans = planned.get(terrain);
  if (!plans) {
    const g: G = (x, z) => terrain.upperAt(x, z), lite = pageTier().name === 'phone';
    // the rim takes the colour of the turf it hangs from (render/terrainMesh.ts, as lane G's grass does), and is laid only where that is green
    const turf = (x: number, z: number, y: number, ny: number, out: THREE.Color): boolean => { upperColor(x, z, y, ny, terrain.isleAt(x, z), out); return out.g > out.r * 1.1 && out.g > out.b * 1.25; };
    planned.set(terrain, (plans = CLIFF_ISLES.map((isle) => ({ id: isle.id, skin: cliffSkinOf(g, isle, lite), rim: rimPlan(g, isle, turf) }))));
  }
  return plans;
}
const planned = new WeakMap<Terrain, CliffPlan[]>();
/** The cliffs stand and nobody asks for their plans again: 14 MB of loose numbers go. */
export function dropCliffPlans(terrain: Terrain): void { planned.delete(terrain); }

/** The land's heights as they are drawn: let down out of the way wherever the cliffs' rock covers them (what a body stands on is not touched). */
export function drawnLand(terrain: Terrain): Float32Array {
  if (!LOOK_NEW) return terrain.upper;
  const H = terrain.upper.slice();
  for (const { id, skin } of cliffPlans(terrain)) sink(skin, { x: ISLES[id].x, z: ISLES[id].z, reach: CLIFF_ISLES.find((c) => c.id === id)!.reach }, H, terrain.n, CELL, terrain.origin);
  // a lone point that stands far over all eight round it draws as a goblet on a stalk (Kraken's Teeth): it is a tooth, no more
  const n = terrain.n, U = terrain.upper;
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const k = j * n + i; if (!(U[k] > 6)) continue;
    let top = -Infinity; for (const o of [-n - 1, -n, -n + 1, -1, 1, n - 1, n, n + 1]) top = Math.max(top, U[k + o]);
    if (U[k] > top + 3) H[k] = Math.min(H[k], top + 3);
  }
  return H;
}

// ---------------------------------------------------------------- the meshes

/**
 * The cliff rock of every island as a group for the upper world, one mesh (one draw) an island or two. Empty
 * under `?look=old`: the land's own painted faces stand as before.
 */
export function buildCliffRocks(terrain: Terrain): THREE.Group {
  const group = new THREE.Group();
  group.name = 'cliffRocks';
  if (!LOOK_NEW) return group;
  const mat = toonMaterial({ rim: 0.4, screenDoor: true, side: THREE.DoubleSide, uniforms: { ...CLIFF_U, ...LEAF_U }, vertexPars: 'attribute vec4 aRk; varying vec4 vRk;', vertexExtra: 'vRk = aRk;', fragPars: CLIFF_SKIN_PARS, fragColor: CLIFF_PAINT, inkKeep: 'cliffInk' });
  // (islands that share a mesh are drawn as one: Wrecker's Teeth with Driftwood Isle, a strait apart)
  const plans = cliffPlans(terrain), meshOf = (id: IsleId): IsleId => CLIFF_ISLES.find((c) => c.id === id)?.mesh ?? id;
  for (const key of new Set(plans.map((p) => meshOf(p.id)))) {
    const mine = plans.filter((p) => meshOf(p.id) === key), n = mine.reduce((a, p) => a + p.skin.pos.length + p.rim.pos.length, 0) / 3;
    const pos = new Float32Array(n * 3), nor = new Int8Array(n * 3), col = new Float32Array(n * 3), rk = new Float32Array(n * 4);
    let v = 0;
    for (const { skin, rim } of mine) {
      pos.set(skin.pos, v * 3); col.set(skin.col, v * 3); rk.set(skin.rk, v * 4);
      for (let i = 0; i < skin.nor.length; i++) nor[v * 3 + i] = Math.round(skin.nor[i] * 127);
      v += skin.pos.length / 3;
      // (the rim is turf: its colour is its own)
      pos.set(rim.pos, v * 3); col.set(rim.col, v * 3);
      for (let i = 0; i < rim.nor.length; i++) nor[v * 3 + i] = Math.round(rim.nor[i] * 127);
      for (let i = 0; i < rim.pos.length / 3; i++) rk[(v + i) * 4 + 2] = STONE.turf;
      v += rim.pos.length / 3;
    }
    if (!v) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aRk', new THREE.BufferAttribute(rk, 4));
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  // the made and the weathered stones of its own kind (cutStone.ts), one mesh a place; these cast
  // (the Shoals' hand is a kit piece now, sitesGrown.ts shoalsHand; cutStone.ts handPlan is the same hand in this stone)
  for (const [id, plan] of [['driftwood', driftArch]] as [IsleId, (g: G) => StonePlan][]) {
    const [dx, dz] = moveOf(id);
    group.add(stoneMesh(paintOf(plan((x, z) => terrain.upperAt(x + dx, z + dz))), dx, dz, mat));
  }
  return group;
}

// ---------------------------------------------------------------- the shore's boulders
/** a boulder for an island site: `r` and `h` are its collider (a cylinder on the piece's origin) */
export interface ShoreRock { name: string; m: THREE.Matrix4; tint: number; x: number; y: number; z: number; r: number; h: number }
const BOULDER: Record<string, [number, number]> = { 'shore-boulder-a': [1.25, 2.2], 'shore-boulder-b': [0.85, 1.4], 'shore-boulder-c': [1.3, 1.3] };
/** where the big boulders stand: [x, z, piece (a, b, c), scale, yaw], by island, in the chart coordinates of its site; each is set on the land there */
const SHORE: Partial<Record<IsleId, { tint: number[]; at: [number, number, string, number, number][] }>> = {
  // the camp's beach: the big grey boulder in the shallows west of the jetty, its two mates, and a pair by the east rocks
  // (and angular stones in loose groups along the sand, one beside the jetty's approach)
  driftwood: { tint: [0x9a94a8, 0x8c8698, 0xa8a0ae], at: [[-67.4, 115.0, 'a', 1.0, 0.6], [-70.6, 116.4, 'b', 0.8, 2.1], [-88, 113, 'c', 1.0, 1.2], [-90.5, 111.2, 'b', 0.8, 0.3], [-48.5, 106.5, 'c', 0.9, 2.6],
    [-87, 125, 'b', 0.55, 1.0], [-85.3, 126.3, 'c', 0.42, 2.2], [-76.7, 122.8, 'c', 0.5, 0.4], [-55.5, 99.5, 'b', 0.55, 1.9], [-53.8, 97.7, 'c', 0.42, 0.7], [-62.2, 115.6, 'b', 0.5, 2.8]] },
  // Port Barnacle: loose blocks where the east headland's wall meets the sand, and a pair on the west beach
  port: { tint: [0xc4ac92, 0xb49c86, 0xaa9684], at: [[31, -194.6, 'b', 0.95, 0.5], [33.6, -192.4, 'c', 0.7, 2.0], [28.6, -197.6, 'b', 0.6, 1.3], [35.2, -190.2, 'b', 0.5, 2.9], [-43, -206, 'a', 0.8, 1.1], [-34.5, -199.5, 'b', 0.8, 0.2]] },
};

/** an island site's boulders, laid into it: kit rock with a collider each, casting from a plain cylinder */
/** the solid rock of an island's bedded cliffs (`g` and the site are in chart coordinates; the plan is made where the island stands) */
export function layBedSolids(s: Site, g: G, id: IsleId): void {
  const isle = CLIFF_ISLES.find((c) => c.id === id)!, [dx, dz] = moveOf(id);
  for (const f of cliffBedsOf((x, z) => g(x - dx, z - dz), isle)?.faces ?? []) if (f.solid) s.solidSlab(f.solid.map(([x, y, z]) => [x - dx, y, z - dz] as const));
}

export function layShoreRocks(s: Site, g: G, isle: IsleId): void {
  for (const p of shoreRocks(g, isle)) s.piece(p.name, p.m, () => { s.b.cyl(p.r * 0.8, p.r, p.h, 6, 0x808080, T(p.x, p.y, p.z)); s.solidCyl(p.r, p.h, T(p.x, p.y, p.z)); }, p.tint, true);
}

export function shoreRocks(g: G, isle: IsleId): ShoreRock[] {
  const S = SHORE[isle];
  if (!S) return [];
  return S.at.map(([x, z, v, s, yaw], i) => {
    const name = `shore-boulder-${v}`, y = Math.min(g(x - 0.8, z), g(x + 0.8, z), g(x, z - 0.8), g(x, z + 0.8)) - 0.12 * s, [r, h] = BOULDER[name];
    return { name, m: T(x, y, z, 0, yaw, 0, s), tint: S.tint[i % S.tint.length], x, y, z, r: r * s, h: h * s };
  });
}
