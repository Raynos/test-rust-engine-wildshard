// Terrain meshes: faceted, vertex-coloured chunks for the upper islands, their hanging
// roots, and the Dry Deep floor. One flat colour per triangle, painted by biome.

import * as THREE from 'three';
import { CEIL, CELL, EXTENT, GRID_N, ISLES, ISLE_LIST, MAELSTROM, on, PLACES, THRONE, TRENCH } from '../world/layout.ts';
import { fbm, hash2, ridged, saturate, smoothstep, vnoise } from '../world/noise.ts';
import type { Terrain } from '../world/terrain.ts';
import { toonMaterial } from './toon.ts';
import { LOOK_NEW } from './look.ts';
import { LEAF_U } from './leafCards.ts';
import { CLIFF_PARS, CLIFF_U, STONE } from './cliffPaint.ts';
import { Ledges } from '../../ledges.ts';
import { SHADE_FRAG, SHADE_PARS, SHADE_U } from './groundShade.ts';

const c = (hex: number) => new THREE.Color(hex);
const P = {
  sand: c(0xf7e2a0), sandWet: c(0xd8b676), sandWhite: c(0xfff3d2), sandBlack: c(0x55484b), sandPink: c(0xf6cdb0),
  grass: c(0x93d94a), grass2: c(0x62c24f), grassDry: c(0xc4d657), jungle: c(0x2fa35a), jungle2: c(0x1f8a5c), moss: c(0x6fae52),
  rock: c(0xd9a878), rock2: c(0xb07a5c), rockWarm: c(0xc2a184), chalk: c(0xf3ede0), chalk2: c(0xd9d0c4),
  slate: c(0x6c6878), slate2: c(0x514d60), /** the reefs' slate, as their cliffs have it (cliffRocks.ts) */ reef: c(0x9698ac), reef2: c(0x8286a0), basalt: c(0x3a3038), ash: c(0x6b5148), rust: c(0x9a4f3a), lavaRock: c(0x7a2e22),
  cobble: c(0xc9b79a), dirt: c(0xa9825a),
  // Port Barnacle under the cel look: warm grey paving, and a cliff that is clearly another, redder stone
  pave: c(0xd2c0a8), pave2: c(0xc4ae98), karst: c(0xb4b6a4), karst2: c(0x9ea290), basaltWarm: c(0x8a6d70), basaltWarm2: c(0x745e68), terra: c(0xecaa7e), terra2: c(0xd8946e),
  cliffWarm: c(0xdcb48e), cliffWarm2: c(0xc89c78),
  bedSand: c(0xefe6b4), bedGreen: c(0xa9c79b), bedRock: c(0x5f7d8f), bedDeep: c(0x3d5a7a),
  coralPink: c(0xff8fa8), coralOrange: c(0xff9a55), coralPurple: c(0xa77bea), coralYellow: c(0xffd65a), coralTeal: c(0x45d6c2),
  root: c(0x4b4465), root2: c(0x362f4f), rootMoss: c(0x3f8f86), rootTip: c(0x7ad6d0),
  // the Dry Deep
  dSand: c(0x8d8fca), dSand2: c(0x7477b8), dRock: c(0x8a90cc), dRock2: c(0x666cac), dTrench: c(0x2a2852), dPearl: c(0xdcd6ec), dPearl2: c(0xb9b3d8),
  dKelp: c(0x2c6a67), dKelp2: c(0x1f4f58), dBone: c(0xcfc8da), dAsh: c(0x33293a), dEmber: c(0x8a3524), dHollow: c(0x2b1f4d), dHollow2: c(0x47307a),
  dSlate: c(0x6468a8), dSlate2: c(0x565a9c), dGlass: c(0x8fd8f0), dFalls: c(0x6fa9d6), dKelpShelf: c(0x46643a), dKelpShelf2: c(0x2f4a36), dWood: c(0x6d5a58), dKeep: c(0x4d5373),
};

// Glasswater Falls: a deep clear blue, so the falls and every lamp's pool are the light things there (it was the palest ground of the Deep)
if (LOOK_NEW) P.dFalls = c(0x4672c4);
// the colour script (palettes.ts; the painted Shell Dunes): the Deep's ground is rose sand and violet rock, where it was
// one lilac-blue with the water, and each place's own ground is of its palette
if (LOOK_NEW) Object.assign(P, {
  dSand: c(0xd2a2b0), dSand2: c(0xb486a4), dRock: c(0x9a76ac), dRock2: c(0x775a96), dTrench: c(0x3c2c64), dPearl: c(0xf2d2c8), dPearl2: c(0xe0b4b8),
  dBone: c(0xe2d2bc), dAsh: c(0x565266), dEmber: c(0xc05030), dHollow: c(0x44265e), dHollow2: c(0x6c3a86), dGlass: c(0xa4d8ee), dFalls: c(0x5a9cc0), dKelp: c(0x4a7c54), dKelp2: c(0x346450), dWood: c(0x8a6654), dKeep: c(0x4c6476),
});

const tmp = new THREE.Color();
const tmp2 = new THREE.Color();
const isleIdx = (id: string) => ISLE_LIST.findIndex((i) => i.id === id);
const IS = {
  driftwood: isleIdx('driftwood'), sands: isleIdx('sands'), wreck: isleIdx('wreck'), stiltwick: isleIdx('stiltwick'), lighthouse: isleIdx('lighthouse'),
  shoals: isleIdx('shoals'), port: isleIdx('port'), skull: isleIdx('skull'), ember: isleIdx('ember'), atoll: isleIdx('atoll'), mossback: isleIdx('mossback'),
  teeth: isleIdx('teeth'), stormwatch: isleIdx('stormwatch'),
};

// §6.1 turf under the cel look: off the neon lime (more yellow in it, a little less chroma), with a warm and a
// deep green that take over in patches so a hillside is several greens
const GRASS_WARM = c(0xb6cc58), GRASS_DEEP = c(0x4a9a52);
// (V3: beach sand is warm cream, as the painted camp has it; f7e2a0 came off the grade as mustard)
if (LOOK_NEW) Object.assign(P, { sand: c(0xf9deae), sandWet: c(0xdcc398), sandPink: c(0xf8d8ba), jungle: c(0x55a848), jungle2: c(0x2f8e4c) });
if (LOOK_NEW) Object.assign(P, { grass: c(0x94c652), grass2: c(0x66b250), grassDry: c(0xc0cc5e) });

function mix3(out: THREE.Color, a: THREE.Color, b: THREE.Color, t: number): THREE.Color {
  return out.copy(a).lerp(b, saturate(t));
}

/** Rock colour for a steep upper-world face. */
function upperRock(x: number, z: number, h: number, isle: number, out: THREE.Color, unbedded = false): THREE.Color {
  const n1 = fbm(x / 23, z / 23, 3, 7);
  const n2 = vnoise(x / 6.5, z / 6.5, 9);
  let rockA = P.rock, rockB = P.rock2;
  if (h < -3.4) { rockA = P.bedRock; rockB = P.bedDeep; }
  else if (isle === IS.lighthouse) { rockA = P.chalk; rockB = P.chalk2; }
  // (the bare stone between the cliffs' rock is the cliffs' own: cliffRocks.ts CLIFF_ISLES)
  else if (LOOK_NEW && isle === IS.ember) { rockA = P.basaltWarm; rockB = P.basaltWarm2; }
  else if (LOOK_NEW && isle === IS.mossback) { rockA = P.karst; rockB = P.karst2; }
  else if (LOOK_NEW && isle === IS.driftwood) { rockA = P.terra; rockB = P.terra2; }
  else if (isle === IS.ember) { rockA = h > 150 ? P.basalt : P.ash; rockB = h > 90 ? P.lavaRock : P.rust; }
  else if (LOOK_NEW && (isle === IS.skull || isle === IS.wreck || isle === IS.teeth || isle === IS.stormwatch)) { rockA = P.reef; rockB = P.reef2; }
  else if (isle === IS.skull || isle === IS.wreck || isle === IS.teeth || isle === IS.stormwatch) { rockA = P.slate; rockB = P.slate2; }
  else if (isle === IS.port) { rockA = LOOK_NEW ? P.cliffWarm : P.rockWarm; rockB = LOOK_NEW ? P.cliffWarm2 : P.rock; }
  else if (isle === IS.mossback) { rockA = P.rock2; rockB = P.moss; }
  // crisp strata: light and dark beds (the cel look beds the stone in the shader, from one mid tone)
  if (unbedded) return mix3(out, rockA, rockB, 0.38 + n2 * 0.2);
  const band = smoothstep(0.35, 0.65, Math.sin(h * 0.9 + n1 * 3) * 0.5 + 0.5);
  return mix3(out, rockA, rockB, band * 0.75 + n2 * 0.25);
}

function lowerRock(x: number, z: number, h: number, out: THREE.Color, unbedded = false): THREE.Color {
  const n1 = fbm(x / 27, z / 27, 3, 71);
  if (h > CEIL) return out.copy(P.bedRock);
  if (unbedded) return mix3(out, P.dRock, P.dRock2, 0.4 + n1 * 0.3);
  return mix3(out, P.dRock, P.dRock2, Math.sin(h * 0.4 + n1 * 5) * 0.5 + 0.5);
}

/**
 * The Deep's walls as the targets paint them (gap lists r3, Shell Dunes and Glasswater Falls: "fractured ravine
 * walls"): a mid slate (dRock, was a near-black indigo that read as one flat wedge), in broad fracture planes,
 * each a tone of its own, with a hard split between the planes that look toward the painted light (the side the
 * rock kit paints lit, render/cliffRocks.ts PAINT) and those that look away. `ex`, `ez` are the land's rise
 * across the vertex along x and z.
 */
function deepFacet(x: number, z: number, h: number, ex: number, ez: number): number {
  const l = Math.hypot(ex, ez) || 1, side = (ex * 0.8 - ez * 0.6) / l;
  const face = side < -0.3 ? 0.45 : side < 0.35 ? 0.78 : 1.35;
  // a plane is some 9 m across and 4.5 m tall, its edges wandering a little
  const w = 0.6 * vnoise(x / 13, z / 13, 471), u = Math.floor((x * 0.8 + z * 0.6) / 9 + w), v = Math.floor(h / 4.5 + w * 0.7);
  return face * (0.78 + 0.4 * hash2(u, v, 472));
}

/** Ground colour of an upper-world vertex. h = height, ny = normal.y (1 flat). */
export function upperColor(x: number, z: number, h: number, ny: number, isle: number, out: THREE.Color): THREE.Color {
  const n1 = fbm(x / 23, z / 23, 3, 7);
  const n2 = vnoise(x / 6.5, z / 6.5, 9);
  const steep = 1 - smoothstep(0.56, 0.72, ny + n2 * 0.03);
  // --- sea bed
  if (h < -3.4) {
    const d = -h;
    mix3(out, P.bedSand, P.bedGreen, smoothstep(6, 26, d) + n1 * 0.25);
    out.lerp(P.bedRock, saturate(smoothstep(22, 50, d)));
    out.lerp(P.bedDeep, smoothstep(45, 78, d));
    if (isle === IS.atoll && d < 30 && steep < 0.5) {
      // coral gardens: patches of colour
      const k = fbm(x / 9, z / 9, 3, 33);
      const pick = hash2(Math.floor(x / 7 + n2), Math.floor(z / 7 - n2), 5);
      if (k > 0.08) {
        const cc = pick < 0.22 ? P.coralPink : pick < 0.44 ? P.coralOrange : pick < 0.62 ? P.coralPurple : pick < 0.8 ? P.coralYellow : P.coralTeal;
        out.lerp(cc, smoothstep(0.08, 0.3, k) * 0.85);
      }
    } else if (isle === IS.ember) out.lerp(P.basalt, 0.55);
    else if (isle === IS.wreck || isle === IS.teeth) out.lerp(P.slate, 0.4);
    return out;
  }
  // --- ground
  let sandC = P.sand;
  if (isle === IS.atoll) sandC = P.sandWhite;
  else if (isle === IS.ember) sandC = P.sandBlack;
  else if (isle === IS.mossback) sandC = P.sandPink;
  if (h < 1.1) {
    // cel look: the sand dries without a step at h 1.1 (it showed as pale polygons on Halo Atoll)
    mix3(out, P.sandWet, sandC, smoothstep(-1.5, 1.1, h) * 0.6 + n2 * 0.08 + (LOOK_NEW ? 0.4 * smoothstep(0.2, 1.1, h) : 0));
    if (isle === IS.ember) out.lerp(P.basalt, 0.5);
    // cel look: Wrecker's Teeth's flat is sand, as its target has it; the slate is the rocks'
    if (isle === IS.wreck || isle === IS.shoals) out.lerp(P.slate, isle === IS.wreck ? (LOOK_NEW ? 0.12 : 0.55) : 0.2 + 0.3 * saturate(n1 * 2));
  } else {
    const beachTop = isle === IS.atoll ? 9 : isle === IS.sands ? 9 : 2.6 + n1 * 1.2;
    let g1 = P.grass, g2 = P.grass2;
    if (isle === IS.mossback) { g1 = P.jungle; g2 = P.jungle2; }
    else if (isle === IS.ember) { g1 = h > 50 ? P.ash : P.jungle2; g2 = h > 110 ? P.basalt : h > 40 ? P.rust : P.jungle; }
    else if (isle === IS.lighthouse) { g1 = P.grass; g2 = P.grassDry; }
    else if (isle === IS.port) { g1 = LOOK_NEW ? P.pave : P.cobble; g2 = h > 12 ? P.grass2 : LOOK_NEW ? P.pave2 : P.rockWarm; }
    else if (isle === IS.skull || isle === IS.teeth || isle === IS.stormwatch) { g1 = P.slate; g2 = P.moss; }
    else if (isle === IS.stiltwick) { g1 = P.rock; g2 = P.moss; }
    mix3(tmp, g1, g2, n1 * 0.9 + 0.5 + n2 * 0.25);
    // Port Barnacle is paved where it is level; a bank or a bench in the cliff is turf
    if (LOOK_NEW && isle === IS.port) tmp.lerp(n1 > 0 ? P.grass2 : P.grass, 1 - smoothstep(0.9, 0.975, ny + n2 * 0.02));
    if (LOOK_NEW && tmp.g - Math.max(tmp.r, tmp.b) > 0.08) {
      const n3 = fbm(x / 9, z / 9, 2, 151);
      tmp.lerp(n3 > 0 ? GRASS_WARM : GRASS_DEEP, saturate(Math.abs(n3) * 2.2 - 0.1) * 0.6);
    }
    mix3(out, sandC, tmp, smoothstep(beachTop - 0.5, beachTop + 0.9, h + n2 * 0.5));
  }
  // sun-bleach the heights a little
  out.multiplyScalar(0.93 + 0.1 * saturate(h / 60) + n2 * 0.04);
  return out;
}

function rootColor(x: number, z: number, y: number, ny: number, out: THREE.Color): THREE.Color {
  const n = fbm(x / 11, z / 11, 3, 61);
  const depth = saturate((CEIL - y) / 55);
  mix3(out, P.root, P.root2, n + 0.5);
  out.lerp(P.rootMoss, saturate(0.5 - depth) * 0.6 * saturate(n * 2 + 0.6));
  out.lerp(P.rootTip, smoothstep(0.55, 0.95, depth) * 0.55);
  return out;
}

const placeW = (x: number, z: number, id: string, extra = 0): number => {
  const p = (PLACES as readonly { id: string; x: number; z: number; r: number }[]).find((q) => q.id === id)!;
  return 1 - smoothstep(p.r * 0.55 + extra, p.r * 1.15 + extra, Math.hypot(x - p.x, z - p.z));
};

/** Colour of a Dry Deep face. */
function lowerColor(x: number, z: number, h: number, ny: number, out: THREE.Color): THREE.Color {
  const n1 = fbm(x / 27, z / 27, 3, 71);
  const n2 = vnoise(x / 7, z / 7, 73);
  const steep = 1 - smoothstep(0.6, 0.82, ny);
  // above the ceiling: the trench massif top is sea bed (Kelpwood Shelf)
  if (h > CEIL) {
    mix3(out, P.dKelpShelf, P.dKelpShelf2, n1 + 0.5);
    return out;
  }
  mix3(out, P.dSand, P.dSand2, n1 + 0.5 + n2 * 0.2);
  let w: number;
  if ((w = placeW(x, z, 'dunes')) > 0) out.lerp(n2 > 0 ? P.dPearl : P.dPearl2, w * 0.9);
  if ((w = placeW(x, z, 'kelpwood')) > 0) out.lerp(n1 > 0 ? P.dKelp : P.dKelp2, w * 0.85);
  if ((w = placeW(x, z, 'falls')) > 0) out.lerp(P.dFalls, w * (LOOK_NEW ? 0.8 : 0.55));
  if ((w = placeW(x, z, 'bonefields')) > 0) out.lerp(P.dBone, w * 0.8);
  if ((w = placeW(x, z, 'forge', 10)) > 0) { out.lerp(P.dAsh, w * 0.9); out.lerp(P.dEmber, w * saturate(ridged(x / 14, z / 14, 2, 77) - 0.72) * 3); }
  if ((w = placeW(x, z, 'hollow')) > 0) out.lerp(n2 > 0.2 ? P.dHollow2 : P.dHollow, w * 0.9);
  if ((w = placeW(x, z, 'quarry')) > 0) out.lerp(P.dGlass, w * (0.25 + 0.5 * saturate(n2)));
  if ((w = placeW(x, z, 'fleet')) > 0) out.lerp(P.dWood, w * 0.45);
  // Lanternroot: under the cel look the ground is a mid slate, so every lantern's pool reads warm on it
  if ((w = placeW(x, z, 'lanternroot')) > 0) { if (LOOK_NEW) out.lerp(n2 > 0.1 ? P.dSlate : P.dSlate2, w * 0.75); else out.lerp(P.dPearl2, w * 0.5); }
  // the Throne: pale stone terraces
  const dT = Math.hypot(x - THRONE.x, z - THRONE.z);
  if (dT < 80) out.lerp(P.dPearl, (1 - smoothstep(60, 80, dT)) * (0.55 + 0.25 * Math.sin(dT * 1.05)));
  const dM = Math.hypot(x - MAELSTROM.x, z - MAELSTROM.z);
  if (dM < 60) out.lerp(P.dKeep, 1 - smoothstep(34, 60, dM));
  // trench walls go dark
  const e = Math.hypot((x - TRENCH.x) / TRENCH.rx, (z - TRENCH.z) / TRENCH.rz);
  if (e < 1.5) out.lerp(P.dTrench, (1 - smoothstep(1.0, 1.5, e)) * 0.7);
  out.multiplyScalar(0.92 + 0.14 * saturate((h + 245) / 120) + n2 * 0.04);
  return out;
}

export interface TerrainMeshes {
  upper: THREE.Group;
  roots: THREE.Group;
  lower: THREE.Group;
  /** R16F texture of upper heights for the water shader */
  heightTex: THREE.DataTexture;
  material: THREE.Material;
}

const CHUNK = 40; // cells per chunk side

/** `drawn`: the upper land's heights as they are to be seen, where that is not what a body stands on (cliffRocks.ts drawnLand: let down under the cliffs' rock) */
export function buildTerrainMeshes(T: Terrain, drawn: Float32Array = T.upper): TerrainMeshes {
  const n = T.n;
  const paint = { rim: 0.35, vertexPars: GROUND_VERT_PARS, vertexExtra: GROUND_VERT, fragPars: GROUND_FRAG_PARS, fragColor: GROUND_PAINT, tiles: 'terrain', uniforms: { ...SHADE_U, ...GROUND_H_U, ...LEAF_U, ...CLIFF_U } } as const;
  const mat = toonMaterial(LOOK_NEW ? paint : { rim: 0.35 });
  // The Deep's shelves stand up to 1.8 m out of its walls and no solid knows of them, so the boom swept through one and left it
  // between the lens and the hero (the second review: "rock fills the frame", "the hero is behind a slab and stays there").
  // They are a mesh of their own, which opens before the lens as a trunk does; the wall behind, which the boom does stop at, stays.
  const shelfMat = LOOK_NEW ? toonMaterial({ ...paint, screenDoor: true }) : mat;
  let shelf: number[] = [], shelfC: number[] = [];
  const upper = new THREE.Group(), roots = new THREE.Group(), lower = new THREE.Group();
  upper.name = 'terrain-upper'; roots.name = 'terrain-roots'; lower.name = 'terrain-lower';
  const col = new THREE.Color();
  const X = (i: number) => T.origin + i * CELL;

  // the cel look's own attributes, filled by tri() beside each pos array and taken by its flush
  const extra = new WeakMap<number[], { nrm: number[]; rock: number[] }>();
  const extraOf = (pos: number[]) => { let e = extra.get(pos); if (!e) extra.set(pos, (e = { nrm: [], rock: [] })); return e; };
  const flush = (pos: number[], cols: number[], group: THREE.Group, cast: boolean, skin: THREE.Material = mat) => {
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    if (LOOK_NEW) {
      const e = extraOf(pos);
      g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(e.nrm), 3, true));
      g.setAttribute('aRock', new THREE.BufferAttribute(new Uint8Array(e.rock), 4, true));
    }
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const m = new THREE.Mesh(g, skin);
    if (skin !== mat) m.name = 'shelves';
    m.receiveShadow = true;
    m.castShadow = cast;
    m.matrixAutoUpdate = false;
    group.add(m);
  };

  // ---- colour per grid vertex (smooth blends between zones); lighting stays faceted
  const vcol = (grid: Float32Array, kind: 0 | 1 | 2): Float32Array => {
    const out = new Float32Array(n * n * 3);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      let h = grid[k];
      if (kind === 0) { if (h <= CEIL - 30) continue; h = Math.max(h, CEIL); }
      const i0 = Math.max(i - 1, 0), i1 = Math.min(i + 1, n - 1), j0 = Math.max(j - 1, 0), j1 = Math.min(j + 1, n - 1);
      const gx = (grid[j * n + i1] - grid[j * n + i0]) / ((i1 - i0) * CELL), gz = (grid[j1 * n + i] - grid[j0 * n + i]) / ((j1 - j0) * CELL);
      const ny = 1 / Math.sqrt(1 + gx * gx + gz * gz);
      const x = X(i), z = X(j);
      if (kind === 0) upperColor(x, z, h, ny, T.isle[k], col);
      else if (kind === 1) rootColor(x, z, h, ny, col);
      else lowerColor(x, z, h, ny, col);
      out[k * 3] = col.r; out[k * 3 + 1] = col.g; out[k * 3 + 2] = col.b;
    }
    return out;
  };
  const colU = vcol(T.upper, 0), colR = vcol(T.root, 1), colL = vcol(T.lower, 2);

  // ---- the cel look (bible §4.1): a rounded normal per grid vertex, so the land shades as one smooth form
  const vnrm = (grid: Float32Array, floor: number, sign: number): Float32Array => {
    const out = new Float32Array(n * n * 3);
    const H = (i: number, j: number) => Math.max(grid[j * n + i], floor);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const i0 = Math.max(i - 1, 0), i1 = Math.min(i + 1, n - 1), j0 = Math.max(j - 1, 0), j1 = Math.min(j + 1, n - 1);
      const gx = (H(i1, j) - H(i0, j)) / ((i1 - i0) * CELL), gz = (H(i, j1) - H(i, j0)) / ((j1 - j0) * CELL);
      const l = sign / Math.sqrt(1 + gx * gx + gz * gz), k = (j * n + i) * 3;
      out[k] = -gx * l; out[k + 1] = l; out[k + 2] = -gz * l;
    }
    return out;
  };
  const nrmOf: (Float32Array | null)[] = LOOK_NEW ? [vnrm(T.upper, CEIL, 1), vnrm(T.root, -1e9, -1), vnrm(T.lower, -1e9, 1)] : [null, null, null];
  // rock is painted in the shader from a weight per vertex (the steepest face that touches it) and a stone colour
  const rockOf: (Uint8Array | null)[] = [null, null, null];
  // Port Barnacle stands on cut stone (critic r4: its headland was a straight wedge of earth with turf laid on
  // the slope): there a bank is stone from about 40 degrees, where elsewhere it is from 50, so its slopes are
  // faces and the turf keeps to the level tops and their lips (the bedded rock itself is lane K3's modules,
  // render/cliffRocks.ts, laid over these faces)
  const STEEP_PORT = 0.75;
  // Driftwood Isle's stone starts steeper (50 degrees, not 53 fading from 46): a vertex takes the steepest face that
  // touches it, so the paint runs a cell past the face, and the camp's hill wore orange shoulders on slopes a
  // hero walks. Now the stone ends about where lane K3's cliff modules do, and the shoulders are turf.
  const STEEP_DRIFT: [number, number] = [0.56, 0.64];
  // the bank behind Castaway Camp is the frame's one rock face (gap lists r3: "cut the orange bank into oblique
  // planes beneath an overhanging turf edge"): there stone starts at about 38 degrees, so the whole bank under the
  // brow is stone in fracture planes (the shader), where elsewhere on the isle that slope is a turfed shoulder
  const CAMP_BANK: [number, number] = [0.74, 0.8];
  const CAMP_STONE = new THREE.Color(0xd48a76);
  const BANK = on('driftwood', -74, 93);
  const JETTY = on('driftwood', -61, 113);
  const campBank = (x: number, y: number, z: number): boolean => y > 2.6 && y < 16 && Math.hypot((x - BANK[0]) / 1.4, z - BANK[1]) < 11;
  // where lane K3's modules stand (faces over 50 degrees on these isles) the terrain lays no shelf of its own
  const K3_ISLE = (isle: number): boolean => isle === IS.driftwood || isle === IS.port || isle === IS.lighthouse || isle === IS.ember || isle === IS.mossback || isle === IS.wreck;
  const steepOf = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, lo = 0.6, hi = 0.7): number => {
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, nyv = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const ny = Math.abs(nyv) / (Math.hypot(nx, nyv, nz) || 1);
    return 1 - smoothstep(lo, hi, ny);
  };
  if (LOOK_NEW) {
    const stone = new THREE.Color();
    for (const kind of [0, 2] as const) {
      const grid = kind === 0 ? T.upper : T.lower, floor = kind === 0 ? CEIL : -1e9;
      const w = new Float32Array(n * n), out = new Uint8Array(n * n * 4);
      const H = (k: number) => Math.max(grid[k], floor);
      const face = (a: number, b: number, c2: number) => {
        const st = steepOf(X(a % n), H(a), X((a / n) | 0), X(b % n), H(b), X((b / n) | 0), X(c2 % n), H(c2), X((c2 / n) | 0), ...(kind === 0 && T.isle[a] === IS.port && Math.max(H(a), H(b), H(c2)) > 1.2 ? [STEEP_PORT, STEEP_PORT + 0.1] : kind === 0 && T.isle[a] === IS.driftwood ? (campBank(X(a % n), H(a), X((a / n) | 0)) ? CAMP_BANK : STEEP_DRIFT) : [0.6, 0.7]));
        if (st > w[a]) w[a] = st;
        if (st > w[b]) w[b] = st;
        if (st > w[c2]) w[c2] = st;
      };
      for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
        const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
        if (Math.abs(H(a) - H(e)) <= Math.abs(H(b) - H(d))) { face(a, e, b); face(a, d, e); } else { face(a, d, b); face(b, d, e); }
      }
      for (let k = 0; k < n * n; k++) {
        // a bank of the sea bed is sand, not stone (critic r7, the Coral Gardens' flat dark patch: lane K3 traced it to
        // this paint on the 45 to 53 degree bank above the Trench's lip, docs/look/cliffs/lip/paint-test-d.jpg; K3's
        // broken rock lies on that bank now). Stone is painted down to the low tide, and again on the walls of the
        // deep (the Trench) from 22 m down
        if (kind === 0 && LOOK_NEW) w[k] *= Math.max(smoothstep(-6.5, -3.4, H(k)), 1 - smoothstep(-30, -22, H(k)));
        if (w[k] <= 0) continue;
        const x = X(k % n), z = X((k / n) | 0);
        // (the bank of sand by the camp's jetty is sand, however steep the tide has cut it)
        if (kind === 0 && H(k) < 2.6 && Math.hypot(x - JETTY[0], z - JETTY[1]) < 14) { out[k * 4 + 3] = 0; continue; }
        if (kind === 0) upperRock(x, z, H(k), T.isle[k], stone, true); else lowerRock(x, z, H(k), stone, true);
        // (the camp's bank is a rosy terracotta, as the painting has it, warmer than the isle's tan)
        if (kind === 0 && T.isle[k] === IS.driftwood && campBank(x, H(k), z)) stone.lerp(CAMP_STONE, 0.6);
        if (kind === 2 && LOOK_NEW) stone.multiplyScalar(deepFacet(x, z, H(k), H(Math.min(n * n - 1, k + 1)) - H(Math.max(0, k - 1)), H(Math.min(n * n - 1, k + n)) - H(Math.max(0, k - n))));
        out[k * 4] = Math.min(255, stone.r * 255); out[k * 4 + 1] = Math.min(255, stone.g * 255); out[k * 4 + 2] = Math.min(255, stone.b * 255); out[k * 4 + 3] = w[k] * 255;
      }
      rockOf[kind] = out;
    }
  }

  // ---- the cel look's form (bible §5.13): geometry the height grid cannot hold, built into the same chunks
  // The Deep's spires lean. A spire is what a 20 m opening of the floor takes away (so a plateau or a terrace is
  // never one); the part of it more than 6 m above its own foot is pushed sideways, further the higher it goes,
  // each spire its own way. Drawn only: nothing walks there, and the height grid the game reads is untouched.
  let leanL: Float32Array | null = null;
  if (LOOK_NEW) {
    const R = 5;
    const pass = (src: Float32Array, lo: boolean, across: boolean): Float32Array => {
      const out = new Float32Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        let v = src[j * n + i];
        for (let d = -R; d <= R; d++) {
          const s = across ? src[j * n + Math.min(n - 1, Math.max(0, i + d))] : src[Math.min(n - 1, Math.max(0, j + d)) * n + i];
          if (lo ? s < v : s > v) v = s;
        }
        out[j * n + i] = v;
      }
      return out;
    };
    const open = pass(pass(pass(pass(T.lower, true, true), true, false), false, true), false, false);
    leanL = new Float32Array(n * n * 2);
    for (let k = 0; k < n * n; k++) {
      const s = T.lower[k] - open[k] - 6;
      if (s <= 0) continue;
      const x = X(k % n), z = X((k / n) | 0), a = vnoise(x / 60, z / 60, 211) * 3.2 + 0.7, L = Math.min(7, s * 0.24);
      leanL[k * 2] = Math.cos(a) * L; leanL[k * 2 + 1] = Math.sin(a) * L;
    }
  }
  /** one corner with everything a chunk keeps for it: x y z, r g b, normal */
  const pushV = (pos: number[], cols: number[], v: ArrayLike<number>, rock: ArrayLike<number>) => {
    const e = extraOf(pos);
    pos.push(v[0], v[1], v[2]); cols.push(v[3], v[4], v[5]);
    const l = 127 / (Math.hypot(v[6], v[7], v[8]) || 1);
    e.nrm.push(Math.round(v[6] * l), Math.round(v[7] * l), Math.round(v[8] * l));
    e.rock.push(rock[0], rock[1], rock[2], rock[3]);
  };
  /** a flat four-sided face that looks along (nx, ny, nz), whichever way its corners were handed over */
  const quad = (pos: number[], cols: number[], a: number[], b: number[], c: number[], d: number[], nx: number, ny: number, nz: number, rock: ArrayLike<number>) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const flip = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz < 0;
    const r = rock[0] / 255, g = rock[1] / 255, bl = rock[2] / 255;
    for (const p of flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) pushV(pos, cols, [p[0], p[1], p[2], r, g, bl, nx, ny, nz], rock);
  };
  // Ledges: stone lies in beds about 3.3 m thick that wander with the ground. Where a bed's top crosses a cliff
  // face a shelf stands out of it, up to 1.3 m, flat on top and cut back underneath, coming and going along
  // the face. Top, lip and underside take the light three ways, and the shelf throws a shadow down the cliff.
  const LBED = 3.3;
  const ledgeS = (x: number, y: number, z: number) => (y + fbm(x / 21, z / 21, 2, 131) * 3.2) / LBED;
  const ledgeD = (x: number, z: number, k: number) => 1.8 * saturate(vnoise(x / 10 + k * 3.71, z / 10 - k * 1.93, 137) * 3.4 + 0.15);
  // (zone: the pieces are gathered and laid as whole strips at the end, src/ledges.ts)
  const strips: Record<number, Ledges> = { 0: new Ledges(), 2: new Ledges() };
  const ledges = (kind: 0 | 1 | 2, P: number[][], ids: number[], nx: number, ny: number, nz: number, rock: ArrayLike<number>, minY: number) => {
    const hn = Math.hypot(nx, nz);
    if (hn < 1e-3) return;
    const ox = nx / hn, oz = nz / hn, run = ny / hn;
    const s = [ledgeS(P[0][0], P[0][1], P[0][2]), ledgeS(P[1][0], P[1][1], P[1][2]), ledgeS(P[2][0], P[2][1], P[2][2])];
    for (let k = Math.ceil(Math.min(s[0], s[1], s[2])); k <= Math.floor(Math.max(s[0], s[1], s[2])); k++) {
      const pts: number[][] = [], ends: string[] = [];
      for (let i = 0; i < 3; i++) {
        const a = s[i], b = s[(i + 1) % 3];
        if ((a - k) * (b - k) >= 0) continue;
        const u = (k - a) / (b - a), p = P[i], q = P[(i + 1) % 3];
        pts.push([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u]);
        ends.push(`${Math.min(ids[i], ids[(i + 1) % 3])} ${Math.max(ids[i], ids[(i + 1) % 3])}`);
      }
      if (pts.length !== 2 || pts[0][1] < minY || pts[1][1] < minY) continue;
      const d = [ledgeD(pts[0][0], pts[0][2], k), ledgeD(pts[1][0], pts[1][2], k)];
      if (Math.max(d[0], d[1]) < 0.14) continue;
      strips[kind].add(k, ends as [string, string], pts as [number[], number[]], d as [number, number], ox, oz, run, rock);
    }
  };
  // Roots: where an island's foot meets the sea's ceiling the grid ended in a stair of cells (teeth, critic r1 F5).
  // A cell the shore crosses is cut along it instead: the line where the island's bed passes through the ceiling.
  const NOROCK = [255, 0, 255, 0]; // a root: no stone share, and the mark look.ts DEEP_UNDER reads
  const rootClip = (pos: number[], cols: number[], k: number) => {
    const sn = nrmOf[1]!, g = T.root;
    const V = (i: number): number[] => [X(i % n), g[i], X((i / n) | 0), colR[i * 3], colR[i * 3 + 1], colR[i * 3 + 2], sn[i * 3], sn[i * 3 + 1], sn[i * 3 + 2], T.upper[i] - CEIL];
    const a = V(k), b = V(k + 1), d = V(k + n), e = V(k + n + 1);
    for (const t of Math.abs(a[1] - e[1]) <= Math.abs(b[1] - d[1]) ? [[a, b, e], [a, e, d]] : [[a, b, d], [b, e, d]]) {
      const poly: number[][] = [];
      for (let i = 0; i < 3; i++) {
        const p = t[i], q = t[(i + 1) % 3];
        if (p[9] > 0) poly.push(p);
        if ((p[9] > 0) === (q[9] > 0)) continue;
        const u = p[9] / (p[9] - q[9]), m = p.map((v, c) => v + (q[c] - v) * u);
        m[1] = CEIL;
        poly.push(m);
      }
      for (let i = 1; i + 1 < poly.length; i++) { pushV(pos, cols, poly[0], NOROCK); pushV(pos, cols, poly[i], NOROCK); pushV(pos, cols, poly[i + 1], NOROCK); }
    }
  };

  const rockC = new THREE.Color();
  const tri = (pos: number[], cols: number[], src: Float32Array, grid: Float32Array | null, ia: number, ib: number, ic: number, floor: number, kind: 0 | 1 | 2, isle: number) => {
    let ax = X(ia % n), az = X((ia / n) | 0), bx = X(ib % n), bz = X((ib / n) | 0), cx = X(ic % n), cz = X((ic / n) | 0);
    if (kind === 2 && leanL) { ax += leanL[ia * 2]; az += leanL[ia * 2 + 1]; bx += leanL[ib * 2]; bz += leanL[ib * 2 + 1]; cx += leanL[ic * 2]; cz += leanL[ic * 2 + 1]; }
    const g = grid!;
    const ay = Math.max(g[ia], floor), by = Math.max(g[ib], floor), cy = Math.max(g[ic], floor);
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    if (LOOK_NEW) {
      // colour stays the ground's own; rock and its edge are the shader's (GROUND_PAINT). Steep faces keep
      // their own plane as the normal: chiselled stone, lit in three values by GROUND_PAINT
      const sn = nrmOf[kind]!, rk = rockOf[kind], { nrm, rock } = extraOf(pos);
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      let fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl; fy /= fl; fz /= fl;
      const port = kind === 0 && isle === IS.port;
      // (zone: but for the port, the shader finds a steep face's own plane, shaders/land.ts `stand`, so the corners stay whole and the ground can be slimmed)
      const st = port ? 1 - smoothstep(STEEP_PORT, STEEP_PORT + 0.1, Math.abs(fy)) : 0;
      for (const iv of [ia, ib, ic]) {
        const x = sn[iv * 3] + (fx - sn[iv * 3]) * st, y = sn[iv * 3 + 1] + (fy - sn[iv * 3 + 1]) * st, z = sn[iv * 3 + 2] + (fz - sn[iv * 3 + 2]) * st;
        const l = 127 / (Math.hypot(x, y, z) || 1);
        nrm.push(Math.round(x * l), Math.round(y * l), Math.round(z * l));
        if (rk) rock.push(rk[iv * 4], rk[iv * 4 + 1], rk[iv * 4 + 2], Math.min(242, rk[iv * 4 + 3])); else if (kind === 1) rock.push(255, 0, 255, 0); else rock.push(0, 0, 0, 0);
        cols.push(src[iv * 3], src[iv * 3 + 1], src[iv * 3 + 2]);
      }
      // (where the ground carries no stone, beside a trail, its stone colour is nothing: a ledge there was a black box)
      const stoneAt = (i: number): boolean => rk![i * 4] + rk![i * 4 + 1] + rk![i * 4 + 2] > 24;
      if (rk && stoneAt(ia) && stoneAt(ib) && stoneAt(ic) && Math.abs(fy) < (port ? STEEP_PORT + 0.06 : 0.7) && !(kind === 0 && K3_ISLE(isle) && Math.abs(fy) < 0.64) && (kind === 2 ? Math.hypot(ax - THRONE.x, az - THRONE.z) > 66 && Math.hypot((ax - TRENCH.x) / TRENCH.rx, (az - TRENCH.z) / TRENCH.rz) > 1.3 && Math.min(ay, by, cy) < CEIL - 4 : Math.max(ay, by, cy) > 1.2)) { // (not the Throne's cut terraces, nor the trench's drowned walls)
        const sg = fy < 0 ? -1 : 1;
        ledges(kind, [[ax, ay, az], [bx, by, bz], [cx, cy, cz]], [ia, ib, ic], fx * sg, fy * sg, fz * sg, [rk[ia * 4], rk[ia * 4 + 1], rk[ia * 4 + 2], 255], kind === 2 ? -1e9 : 0.9);
      }
      return;
    }
    const j = 0.955 + 0.09 * hash2(ia + ib, ic * 7 + ib, 91);
    let r0 = src[ia * 3], g0 = src[ia * 3 + 1], b0 = src[ia * 3 + 2], r1 = src[ib * 3], g1 = src[ib * 3 + 1], b1 = src[ib * 3 + 2], r2 = src[ic * 3], g2 = src[ic * 3 + 1], b2 = src[ic * 3 + 2];
    if (kind !== 1) {
      // steep faces turn to rock, one crisp facet at a time
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy, nyv = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const ny = Math.abs(nyv) / (Math.hypot(nx, nyv, nz) || 1);
      const st = 1 - smoothstep(0.6, 0.7, ny);
      if (st > 0) {
        const my = (ay + by + cy) / 3;
        if (kind === 0) upperRock((ax + bx + cx) / 3, (az + bz + cz) / 3, my, isle, rockC); else lowerRock((ax + bx + cx) / 3, (az + bz + cz) / 3, my, rockC);
        r0 += (rockC.r - r0) * st; g0 += (rockC.g - g0) * st; b0 += (rockC.b - b0) * st;
        r1 += (rockC.r - r1) * st; g1 += (rockC.g - g1) * st; b1 += (rockC.b - b1) * st;
        r2 += (rockC.r - r2) * st; g2 += (rockC.g - g2) * st; b2 += (rockC.b - b2) * st;
      }
    }
    cols.push(r0 * j, g0 * j, b0 * j, r1 * j, g1 * j, b1 * j, r2 * j, g2 * j, b2 * j);
  };
  /** two triangles for a cell, split along its flatter diagonal (must match Terrain.sample) */
  const cell = (pos: number[], cols: number[], src: Float32Array, grid: Float32Array, k: number, floor: number, down: boolean, kind: 0 | 1 | 2, isle: number) => {
    const a = k, b = k + 1, d = k + n, e = k + n + 1;
    const ha = Math.max(grid[a], floor), hb = Math.max(grid[b], floor), hd = Math.max(grid[d], floor), he = Math.max(grid[e], floor);
    if (Math.abs(ha - he) <= Math.abs(hb - hd)) {
      if (!down) { tri(pos, cols, src, grid, a, e, b, floor, kind, isle); tri(pos, cols, src, grid, a, d, e, floor, kind, isle); }
      else { tri(pos, cols, src, grid, a, b, e, floor, kind, isle); tri(pos, cols, src, grid, a, e, d, floor, kind, isle); }
    } else {
      if (!down) { tri(pos, cols, src, grid, a, d, b, floor, kind, isle); tri(pos, cols, src, grid, b, d, e, floor, kind, isle); }
      else { tri(pos, cols, src, grid, a, b, d, floor, kind, isle); tri(pos, cols, src, grid, b, e, d, floor, kind, isle); }
    }
  };

  for (let cj = 0; cj < n - 1; cj += CHUNK) {
    for (let ci = 0; ci < n - 1; ci += CHUNK) {
      const up: number[] = [], upC: number[] = [], rt: number[] = [], rtC: number[] = [], lo: number[] = [], loC: number[] = [];
      for (let j = cj; j < Math.min(cj + CHUNK, n - 1); j++) {
        for (let i = ci; i < Math.min(ci + CHUNK, n - 1); i++) {
          const k = j * n + i;
          if (T.upper[k] > CEIL || T.upper[k + 1] > CEIL || T.upper[k + n] > CEIL || T.upper[k + n + 1] > CEIL) {
            cell(up, upC, colU, drawn, k, CEIL, false, 0, T.isle[k]);
            if (LOOK_NEW && !(T.upper[k] > CEIL && T.upper[k + 1] > CEIL && T.upper[k + n] > CEIL && T.upper[k + n + 1] > CEIL)) rootClip(rt, rtC, k);
            else cell(rt, rtC, colR, T.root, k, -1e9, true, 1, -1);
          }
          cell(lo, loC, colL, T.lower, k, -1e9, false, 2, -1);
        }
      }
      flush(up, upC, upper, true);
      flush(rt, rtC, roots, false);
      flush(lo, loC, lower, true);
      flush(shelf, shelfC, lower, true, shelfMat); shelf = []; shelfC = [];
    }
  }

  for (const [kind, group] of [[0, upper], [2, lower]] as const) {
    const pos: number[] = [], cols: number[] = []; strips[kind].lay(([a, b, c, d], nx, ny, nz) => {
      const u = [0, 1, 2].map((k) => b[0][k] - a[0][k]), v = [0, 1, 2].map((k) => c[0][k] - a[0][k]), flip = (u[1] * v[2] - u[2] * v[1]) * nx + (u[2] * v[0] - u[0] * v[2]) * ny + (u[0] * v[1] - u[1] * v[0]) * nz < 0;
      for (const [p, m, rock] of flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) pushV(pos, cols, [...p, rock[0] / 255, rock[1] / 255, rock[2] / 255, ...m], rock);
    });
    flush(pos, cols, group, true);
  }

  // height texture for the water shader (upper heights; CEIL where there is only sea)
  const data = new Uint16Array(n * n);
  for (let k = 0; k < n * n; k++) data[k] = THREE.DataUtils.toHalfFloat(Math.max(T.upper[k], CEIL));
  const heightTex = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.HalfFloatType);
  heightTex.magFilter = THREE.LinearFilter;
  heightTex.minFilter = THREE.LinearFilter;
  heightTex.wrapS = heightTex.wrapT = THREE.ClampToEdgeWrapping;
  heightTex.needsUpdate = true;
  GROUND_H_U.uGroundH.value = heightTex;

  return { upper, roots, lower, heightTex, material: mat };
}

// ---- the cel look's ground paint (toonMaterial's fragColor splice). Law 1 holds: the cliff is in the
// mesh; this only chooses stone or turf per pixel, so their meeting line is crisp and organic, not a
// row of triangles (bible §4.1's harlequin trap), and beds the stone in two values (§4.2).
const GROUND_VERT_PARS = /* glsl */ `attribute vec4 aRock; varying vec4 vRock; varying float vStone;`;
/** the kind of stone an island is (cliffPaint.ts), by where a corner of the land lies; sandstone if it is none of these */
const STONE_AT = ([['lighthouse', STONE.chalk], ['shoals', STONE.chalk], ['ember', STONE.basalt], ['mossback', STONE.karst], ['wreck', STONE.slate], ['skull', STONE.slate], ['teeth', STONE.slate], ['stormwatch', STONE.slate]] as const)
  .map(([id, k]) => `if (distance(position.xz, vec2(${ISLES[id].x.toFixed(1)}, ${ISLES[id].z.toFixed(1)})) < ${(Math.max(ISLES[id].r, 30) + 26).toFixed(1)}) vStone = ${k.toFixed(1)};`).join(' ');
const GROUND_VERT = /* glsl */ `vRock = aRock; vStone = 0.0; ${STONE_AT}`;
/** The ground's height as a curve (lane T2's reading of Halo Atoll: the edge of the dry sand ran in straight
 *  pieces 4 to 6 m long). A contour of the drawn mesh is a polygon on the 2 m grid, whatever is painted along
 *  it; the same heights read from the height texture through a cubic B-spline (four bilinear taps) have curved
 *  contours. The painted tiles (tiles.ts) read this for the shore's wet margin. */
export const GROUND_H_U = { uGroundH: { value: null as THREE.Texture | null } };
const GROUND_FRAG_PARS = /* glsl */ `varying vec4 vRock; varying float vStone;
${CLIFF_PARS}
uniform sampler2D uGroundH;
uniform sampler2D uLeafTex;
float groundHSmooth(vec2 xz) {
  vec2 st = (xz + ${EXTENT.toFixed(1)}) / ${CELL.toFixed(1)};
  vec2 i = floor(st), f = st - i;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (3.0 * f * f * f - 6.0 * f * f + 4.0) / 6.0;
  vec2 w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 p0 = (i - 0.5 + w1 / g0) / ${GRID_N.toFixed(1)}, p1 = (i + 1.5 + w3 / g1) / ${GRID_N.toFixed(1)};
  return g0.y * (g0.x * texture2D(uGroundH, vec2(p0.x, p0.y)).r + g1.x * texture2D(uGroundH, vec2(p1.x, p0.y)).r)
       + g1.y * (g0.x * texture2D(uGroundH, vec2(p0.x, p1.y)).r + g1.x * texture2D(uGroundH, vec2(p1.x, p1.y)).r);
}
${SHADE_PARS}`;
const GROUND_PAINT = /* glsl */ `
  vec3 gpWx = dFdx(vWPos), gpWy = dFdy(vWPos);
  float gpRockW = 0.0; // the stone's share, read by the painted tiles (toon.ts TILES)
  {
    vec2 gpN = texture2D(uNoiseTex, vWPos.xz * 0.021 + vWPos.y * 0.013).rg;
    float gpF = texture2D(uNoiseTex, vWPos.xz * 0.11 + vWPos.y * 0.07).r;
    float gpRockA = vRock.a + (gpN.r - 0.5) * 0.5 + (gpF - 0.5) * 0.3;
    float gpRock = smoothstep(0.47, 0.53, gpRockA);
    gpRockW = gpRock;
    // under an island's brow the turf hangs over the stone (gap lists r3, the camp's bank: "beneath an overhanging
    // turf edge"): a dark band of the stone just below where the turf meets it, only where the turf lies above
    // (the stone's share falls as the world rises, read across the pixel), never along a face's foot or its sides
    float gpLip = 0.0;
    if (vWPos.y > -60.0) {
      vec2 gpDa = vec2(dFdx(gpRockA), dFdy(gpRockA)), gpDy = vec2(dFdx(vWPos.y), dFdy(vWPos.y));
      float gpUp = -dot(gpDa, gpDy) / (length(gpDa) * length(gpDy) + 1e-6);
      gpLip = smoothstep(0.3, 0.7, gpUp) * smoothstep(0.5, 0.54, gpRockA) * (1.0 - smoothstep(0.8, 0.9, gpRockA));
    }
    // stone in blocks and beds (bible §4.2): cells of the world, wider than tall and bent by the noise, each
    // with its own tilt to the sun, so a face reads as chiselled planes in three values with dark joints
    vec3 gpNw = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
    vec3 gpQ = vWPos * vec3(0.37, 0.55, 0.37) + vec3(gpN.r, gpF, gpN.g) * 1.3;
    float gpH = fract(sin(dot(floor(gpQ), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float gpL = dot(normalize(gpNw + (vec3(gpH, fract(gpH * 7.13), fract(gpH * 13.7)) - 0.5) * 1.1), uSunDir);
    vec3 gpJ = abs(fract(gpQ) - 0.5);
    float gpTone = 0.76 + 0.2 * smoothstep(0.3, 0.36, gpL) + 0.1 * smoothstep(0.62, 0.68, gpL) + 0.06 * step(0.55, gpH);
    gpTone *= 1.0 - 0.2 * smoothstep(0.455, 0.485, max(gpJ.x, max(gpJ.y, gpJ.z)));
    vec3 gpStone = vRock.rgb * gpTone;
    // the islands' bare stone is their cliffs' stone (cliffPaint.ts): the same drawn cracks and planes, in metres along
    // the slope and up it, over three tones by the way each face looks, and the tide's mark at its foot
    if (vWPos.y > -60.0 && gpRock > 0.003) {
      // (along whichever of four compass lines lies nearest the face)
      vec2 gpA = abs(gpNw.xz), gpT = gpA.y > gpA.x * 2.414 ? vec2(1.0, 0.0) : gpA.x > gpA.y * 2.414 ? vec2(0.0, 1.0) : gpNw.x * gpNw.z > 0.0 ? vec2(0.7071, -0.7071) : vec2(0.7071, 0.7071);
      vec2 gpM = vec2(dot(vWPos.xz, gpT), vWPos.y * 1.2);
      vec2 gpMx = vec2(dot(gpWx.xz, gpT), gpWx.y * 1.2), gpMy = vec2(dot(gpWy.xz, gpT), gpWy.y * 1.2);
      // (a rock's top has no up to be measured by: read by its height the drawing was drawn out into blank stripes)
      if (gpNw.y > 0.74 + 0.1 * (gpF - 0.5)) { gpM = vWPos.xz + 3.7; gpMx = gpWx.xz; gpMy = gpWy.xz; }
      float gpSd = dot(normalize(gpNw.xz + 1e-4), vec2(-0.8, 0.6));
      gpStone = cliffStone(vRock.rgb * (gpNw.y > 0.8 ? 1.0 : gpSd < -0.3 ? 0.84 : gpSd < 0.4 ? 0.95 : 1.05), gpM, vStone, gpMx, gpMy);
      gpStone = cliffTide(gpStone, vWPos.y - uSeaLevel, gpF, gpM.x, 1.0 - smoothstep(0.55, 0.7, gpNw.y));
    }
    gpStone *= 1.0 - 0.45 * gpLip;
    // turf and sand in broad soft patches, light and dark
    vec3 gpGround = diffuseColor.rgb * (0.94 + 0.12 * smoothstep(0.38, 0.62, gpN.g));
    // turf is painted as grass (§6.1, the painted room: three values, combed): short strokes of lit blade and of
    // the shade between tufts, all lying one way, so the carpet reads between the tufts that stand on it
    float gpTurf = smoothstep(0.05, 0.16, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * (1.0 - smoothstep(45.0, 120.0, length(cameraPosition - vWPos)));
    // (V3: with the same drawn leaves the bushes wear, leafCards.ts: a spray to a cell of the world, each turned its
    // own way, so a bank and the plants on it are one painting. One read, in place of two of noise)
    vec2 gpC = vec2(vWPos.x + vWPos.y * 0.35, vWPos.z - vWPos.y * 0.35) * 0.95 + (gpN - 0.5) * 1.6, gpCi = floor(gpC);
    float gpCh = fract(sin(dot(gpCi, vec2(127.1, 311.7))) * 43758.5453), gpCa = gpCh * 6.2832;
    mat2 gpCr = mat2(cos(gpCa), sin(gpCa), -sin(gpCa), cos(gpCa));
    vec2 gpCu = clamp(gpCr * (fract(gpC) - 0.5) * 0.86 + 0.5, 0.01, 0.99), gpCx = gpCr * dFdx(gpC) * 0.43, gpCy = gpCr * dFdy(gpC) * 0.43;
    vec2 gpLf = textureGrad(uLeafTex, vec2(0.5 + gpCu.x * 0.5, gpCu.y * 0.5), gpCx, gpCy).rg;
    float gpIn = smoothstep(0.45, 0.55, gpLf.g);
    gpGround *= mix(vec3(1.0), mix(vec3(0.8, 0.86, 0.9), vec3(1.2, 1.17, 1.0) * (0.5 + 0.66 * gpLf.r), gpIn), gpTurf * 0.85);
    // far off, where no tuft is drawn (scatter culls them at 75 m), the carpet is still painted (§6.11): clumps of
    // lit and shaded grass a few metres across, and the meadow's flowers as specks lying in drifts
    float gpDist = length(cameraPosition - vWPos);
    float gpFar = smoothstep(0.05, 0.16, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * smoothstep(50.0, 90.0, gpDist);
    float gpK = texture2D(uNoiseTex, vWPos.xz * 0.031).b, gpK2 = texture2D(uNoiseTex, vWPos.xz * 0.013 + 0.61).r;
    gpGround *= 1.0 + gpFar * (vec3(0.15, 0.12, 0.03) * smoothstep(0.54, 0.6, gpK) - 0.12 * smoothstep(0.46, 0.4, gpK) + (gpK2 - 0.5) * 0.16);
    vec2 gpFc = vWPos.xz * 0.62, gpFi = floor(gpFc);
    float gpFh = fract(sin(dot(gpFi, vec2(127.1, 311.7))) * 43758.5453);
    vec2 gpFo = fract(gpFc) - 0.5 - (vec2(fract(gpFh * 17.3), fract(gpFh * 41.7)) - 0.5) * 0.5;
    float gpDrift = smoothstep(0.5, 0.62, texture2D(uNoiseTex, vWPos.xz * 0.009 + 0.23).g);
    float gpSpeck = (1.0 - smoothstep(0.1, 0.2, length(gpFo))) * step(0.72, gpFh) * gpDrift * gpFar * (1.0 - smoothstep(260.0, 420.0, gpDist));
    gpGround = mix(gpGround, gpFh > 0.9 ? vec3(1.0, 0.62, 0.78) : gpFh > 0.8 ? vec3(1.0, 0.98, 0.92) : vec3(1.0, 0.88, 0.4), gpSpeck);
    diffuseColor.rgb = mix(gpGround, gpStone, gpRock);
    // §2.4: the shade baked where things meet the ground and in the land's hollows (lane G, groundShade.ts)${SHADE_FRAG}
  }`;

/** GLSL: world xz -> height-texture uv. */
export const HEIGHT_UV_GLSL = /* glsl */ `
vec2 heightUV(vec2 xz) {
  return ((xz + ${EXTENT.toFixed(1)}) / ${CELL.toFixed(1)} + 0.5) / ${(EXTENT * 2 / CELL + 1).toFixed(1)};
}`;
