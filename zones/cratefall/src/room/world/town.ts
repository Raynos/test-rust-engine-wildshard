import { stock } from '../../stock.ts';
import { either, GREAT, HALF_PAVED, travel } from '../../travel.ts';
import { Rng, vnoise } from '../core/util.ts';
import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import type { Chunks } from './chunks.ts';
import { buildWagonHall } from './wagonhall.ts';
import { bush, emberTree, poplar } from './flora.ts';
import { BLAST_WALL, FIELD_STANDARD, GATE, HALF, PAL, STANDARD_BRACKET_OVERHANG, TOWN } from './layout.ts';
import { Raw, anvil, barrel, bbox, bench, cart, cloth, crate, crateStack, doorUnit, face, fence, gableRoof, gear, hayBale, hipRoof, house, bounce, ladderProp, lampPost, lanternBody, marketStall, pixelIcon, pixelText, planter, sack, signPost, slab, stringLights, toWorld, trough, wallLantern, well, windowUnit, workbench, wpos } from './props.ts';
import type { hangingSign, glowPatch } from './props.ts';
import { buildGuildCourt } from './guildcourt.ts';
import { forgePorch } from './forge-porch.ts';
import { marketLanding } from './market-landing.ts';
import { civicRoof } from './civic-roof.ts';
import { civicPorch } from './civic-porch.ts';
import { clockHouse, CLOCK_EAVES } from './clock-house.ts';
import { armouryHouse } from './armoury-house.ts';
import { armouryCounter } from './armoury-counter.ts';
import { orreryBasin, orreryMeridians } from './orrery-basin.ts';
import { foundryPortal, gateTowerFront, quarryButtress, quarryCourses } from './foundrygate.ts';
import { cogExchange } from './exchange.ts';
import { hasPiece, piece } from './pieces.ts';
import type { HouseOut, HouseSpec } from './props.ts';
import type { Terrain } from './terrain.ts';

export interface NpcSpot { id: string; role: string; x: number; z: number; yaw: number; idle: 'stand' | 'hammer' | 'sweep' | 'sit' | 'talk' | 'carry' }
export interface TownInfo {
  /** ids: 'quest1','quest2','quest3','tinker','weapons','stable' + ambient townsfolk 'folk1'.. */
  npcs: NpcSpot[];
  lanterns: Array<{ x: number; y: number; z: number; color: number }>;
  board: { x: number; y: number; z: number; yaw: number };
  trophyWall: { x: number; y: number; z: number; yaw: number; w: number; h: number };
  ziplineLanding: { x: number; y: number; z: number };
  stableGate: { x: number; z: number };
  chimneys: Array<{ x: number; y: number; z: number }>;
  /** collision-free polylines along the streets, for wandering townsfolk */
  walkPaths: Array<Array<[number, number]>>;
  windows: number;
}

interface Glow { x: number; z: number; R: number; w: number; r: number; g: number; b: number }
interface Ctx { chunks: Chunks; terrain: Terrain; info: TownInfo; r: Rng; glow: Glow[] }
type P3 = [number, number, number];

/** Town wall: thickness, wall-walk height. */
const WT = 2.6, WALK = 5.0;
const STONE = 0xaaa59a, STONE_D = 0x7c8088, STONE_L = 0xd3ccbd, IRON = 0x343a44, BRASS = 0xc9973a, TIMBER = 0x86633f;
const PI = Math.PI;
/** Main-street building line (|z|) and carriageway half width. */
const FRONT = either(6.2, 8.2), ROADW = either(4, 6.1), STREET = either(3.6, HALF_PAVED), AVENUE = either(5, HALF_PAVED);

function addLantern(c: Ctx, g: Geo, x: number, y: number, z: number, color: number = 0xffcc94) {
  const p = wpos(g, x, y, z);
  c.info.lanterns.push({ x: p[0], y: p[1], z: p[2], color });
}
function npc(c: Ctx, id: string, role: string, x: number, z: number, yaw: number, idle: NpcSpot['idle'] = 'stand') {
  c.info.npcs.push({ id, role, x, z, yaw, idle });
}
/** Yaw (rig faces +Z at 0) that looks from (x,z) toward (tx,tz). */
function look(x: number, z: number, tx: number, tz: number) { return Math.atan2(tx - x, tz - z); }

// =============================================================================================
// Ground
// =============================================================================================
/**
 * Lamplight painted into the paving at (x,z): [emission, tint r, g, b]. It used to fake the pools
 * under the lanterns; the lamp map (gfx/lighting.ts) lights the paving for real now, so this
 * returns none. `c.glow` is still filled for anything that wants the lantern list.
 */
const _gl: [number, number, number, number] = [0, 1, 1, 1];
function glowAt(_c: Ctx, _x: number, _z: number) { return _gl; }
function pave(c: Ctx, x0: number, z0: number, x1: number, z1: number, y: number, color: number, layer: number, us = 0.3, swap = false, seed = 5, emit = 0) {
  const nx = Math.max(1, Math.ceil((x1 - x0) / 2.4)), nz = Math.max(1, Math.ceil((z1 - z0) / 2.4));
  const g = c.chunks.solid((x0 + x1) / 2, (z0 + z1) / 2);
  const r = new Raw(g, false).mat(color, layer, emit), br = r.r, bg = r.g, bb = r.b;
  const ids: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz;
    const k = emit ? 1 : 0.86 + 0.24 * vnoise(x * 0.13, z * 0.13, seed);
    if (!emit) { const G = glowAt(c, x, z); r.emit = G[0]; r.r = br * G[1]; r.g = bg * G[2]; r.b = bb * G[3]; }
    ids.push(r.v(x, y, z, 0, 1, 0, (swap ? z : x) * us, (swap ? x : z) * us, k));
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = ids[j * (nx + 1) + i], b = ids[j * (nx + 1) + i + 1], d = ids[(j + 1) * (nx + 1) + i], e = ids[(j + 1) * (nx + 1) + i + 1];
    r.quad(a, d, e, b);
  }
}
function ring(c: Ctx, g: Geo, cx: number, cz: number, r0: number, r1: number, y: number, color: number, layer: number, us = 0.3, seg = 56) {
  const r = new Raw(g, false).mat(color, layer), br = r.r, bg = r.g, bb = r.b;
  const nr = Math.max(1, Math.ceil((r1 - r0) / 1.7));
  let prev: number[] = [];
  for (let q = 0; q <= nr; q++) {
    const rad = r0 + ((r1 - r0) * q) / nr, row: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * PI * 2, ca = Math.cos(a), sa = Math.sin(a), x = cx + ca * rad, z = cz + sa * rad;
      const k = 0.9 + 0.16 * vnoise(ca * r1 * 0.3 + 40, sa * r1 * 0.3, 9);
      const G = glowAt(c, x, z); r.emit = G[0]; r.r = br * G[1]; r.g = bg * G[2]; r.b = bb * G[3];
      // radial UVs so the flags follow the circle
      row.push(r.v(x, y, z, 0, 1, 0, (i / seg) * Math.round(PI * 2 * r1 * us), rad * us, k));
    }
    if (q > 0) for (let i = 0; i < seg; i++) r.quad(prev[i], prev[i + 1], row[i + 1], row[i]);
    prev = row;
  }
}

function ground(c: Ctx) {
  const X0 = TOWN.x0 - 1.4, X1 = BLAST_WALL.x0, Z0 = TOWN.z0 - 1.4, Z1 = TOWN.z1 + 1.4;
  // base cobbles, split per chunk
  const xs = [X0, -62.5, 0, X1], zs = [Z0, 0, Z1];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) pave(c, xs[i], zs[j], xs[i + 1], zs[j + 1], 0.03, 0xa3978a, T.COBBLE, 0.5, false, 5);
  // main street: carriageway, flush kerb line, pavements
  const sx0 = TOWN.x0 + 1.3, sx1 = TOWN.plazaX - TOWN.plazaR + 0.6;
  pave(c, sx0, -ROADW, sx1, ROADW, 0.045, 0xc3b8a4, T.PAVER, 0.5, false, 6);
  for (const s of [-1, 1]) {
    pave(c, sx0, s > 0 ? ROADW : -ROADW - 0.35, sx1, s > 0 ? ROADW + 0.35 : -ROADW, 0.05, 0xe2d9c8, T.BRICK, 0.9, false, 7);
    pave(c, sx0, s > 0 ? ROADW + 0.35 : -FRONT - 0.4, sx1, s > 0 ? FRONT + 0.4 : -ROADW - 0.35, 0.045, 0xb9a98f, T.PAVER, 0.52, true, 8);
  }
  // north / south streets and the avenue to the East Gate
  for (const s of [-1, 1]) {
    const za = s * (TOWN.plazaR - 0.6), zb = s * (TOWN.z1 + 1.3);
    pave(c, TOWN.plazaX - STREET, Math.min(za, zb), TOWN.plazaX + STREET, Math.max(za, zb), 0.045, 0xc3b8a4, T.PAVER, 0.5, true, 6);
    for (const e of [-1, 1]) pave(c, TOWN.plazaX + e * STREET - (e < 0 ? 0.35 : 0), Math.min(za, zb), TOWN.plazaX + e * STREET + (e > 0 ? 0.35 : 0), Math.max(za, zb), 0.05, 0xe2d9c8, T.BRICK, 0.9, true, 7);
  }
  pave(c, TOWN.plazaX + TOWN.plazaR - 0.6, -AVENUE, BLAST_WALL.x1 + 2.4, AVENUE, 0.045, 0xc3b8a4, T.PAVER, 0.5, false, 6);
  for (const s of [-1, 1]) pave(c, TOWN.plazaX + TOWN.plazaR - 0.4, s > 0 ? AVENUE : -AVENUE - .5, BLAST_WALL.x1 + 2.4, s > 0 ? AVENUE + .5 : -AVENUE, 0.055, PAL.orange, T.STRIPE, 0.5, false, 7);
  // market square and well court
  pave(c, -48.5, -38.6, -28.6, -21, 0.045, 0xb7a183, T.COBBLE, 0.62, false, 11);
  pave(c, -48.5, 21, -28.6, 38.6, 0.045, 0xb7a183, T.COBBLE, 0.62, false, 12);
  // guide studs: inset brass markers from the west gate to the East Gate
  const gs = c.chunks.solid(-60, 1);
  for (let x = sx0 + 2; x < sx1 - 1; x += 4) {
    gs.box(0.5, 0.05, 0.5, { at: [x, 0.04, 0], rot: [0, PI / 4, 0], color: 0x4a4f58, layer: T.METAL, col: 'none' });
    gs.box(0.24, 0.05, 0.24, { at: [x, 0.06, 0], rot: [0, PI / 4, 0], color: BRASS, layer: T.BRASS, col: 'none' });
  }
}

// =============================================================================================
// Gate plaza + the Mainspring fountain
// =============================================================================================
function plaza(c: Ctx) {
  const cx = TOWN.plazaX, cz = TOWN.plazaZ, R = TOWN.plazaR;
  const g = c.chunks.solid(cx, cz + 1);
  // ---- the Mainspring: a brass orrery fountain. The moving instrument and water are built in mainspring.ts
  g.at(cx, 0, cz, 0, () => orreryBasin(g));

  // ---- rim furniture (the arc toward the main street stays clear: it is the first view from spawn)
  for (const deg of either([75, 105, 140, 220, 255, 285], [56, 114, 140, 220, 246, 304])) {
    const a = deg * PI / 180, rl = R + either(-1.6, 1.2), x = cx + Math.cos(a) * rl, z = cz + Math.sin(a) * rl;
    lamp(c, x, z, Math.atan2(cx - x, cz - z) - PI / 2, true, 4.2);
  }
  for (const deg of either([122, 238], [122])) {
    const a = deg * PI / 180, rb = either(14.3, R + 1.8), x = cx + Math.cos(a) * rb, z = cz + Math.sin(a) * rb;
    const gb = c.chunks.solid(x, z);
    gb.at(x, 0, z, look(x, z, cx, cz), () => bench(gb, 2.4));
  }
  for (const deg of either([68, 292], [])) {
    const a = deg * PI / 180, big = deg < 100 || deg > 260, rr = travel.on ? R - .4 : big ? 15.6 : 15.9, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
    const gp = c.chunks.solid(x, z);
    gp.at(x, 0, z, a, () => planter(gp, c.r, big ? 2.4 : 1.7, 0, { round: true }));
    if (big) tree(c, x, z, 1.31, 'ember', 0.5);
  }
}

/** Plaza paving: laid last so the lamplight can be baked into it. */
function plazaPaving(c: Ctx) {
  const cx = TOWN.plazaX, cz = TOWN.plazaZ, R = TOWN.plazaR;
  const g = c.chunks.solid(cx, cz + 1);
  const y = 0.05;
  ring(c, g, cx, cz, 0, 5.4, y, 0x8f8576, T.COBBLE, 0.4);
  // Three of these rings lie 6 mm under the flags of highland.ts, which the room keeps in front with a depth offset. The travel version has only the flags.
  if (!travel.on) ring(c, g, cx, cz, 5.4, 7.3, y, 0xdbcfb9, T.PAVER, 0.5);
  ring(c, g, cx, cz, 7.3, 7.75, y + 0.008, BRASS, T.BRASS, 0.5);
  if (!travel.on) ring(c, g, cx, cz, 7.75, 12.0, y, 0xb3a58e, T.PAVER, 0.5);
  ring(c, g, cx, cz, 12.0, 12.45, y + 0.008, 0x4f5761, T.BRICK, 0.8);
  if (!travel.on) ring(c, g, cx, cz, 12.45, R - 0.7, y, 0xcdc1ab, T.PAVER, 0.5);
  ring(c, g, cx, cz, R - 0.7, R, y + 0.012, 0xe5dccb, T.BRICK, 0.9);
  // the plaza is a clock face: twelve brass hour studs and four inlaid channels to the gates
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * PI * 2, big = i % 3 === 0;
    g.box(big ? 0.5 : 0.28, 0.05, big ? 1.5 : 0.9, { at: [cx + Math.sin(a) * 9.9, y + 0.01, cz + Math.cos(a) * 9.9], rot: [0, a, 0], color: BRASS, layer: T.BRASS, col: 'none' });
  }
  g.at(cx, 0, cz, 0, () => orreryMeridians(g, R));

}

function lamp(c: Ctx, x: number, z: number, ry = 0, double = false, h = 3.7) {
  const g = c.chunks.solid(x, z);
  g.at(x, 0, z, ry, () => {
    const p = lampPost(g, h, 0xffce95, { double });
    addLantern(c, g, p[0], p[1], p[2]);
    if (double) addLantern(c, g, -p[0], p[1], p[2]);
  });
}

// =============================================================================================
// Town walls
// =============================================================================================
/** One stretch of curtain wall in a frame where +X runs along the wall and +Z points out of town. */
function wallPiece(c: Ctx, g: Geo, lg: Geo, L: number, feature: boolean) {
  g.box(L, 2.9, WT + 0.7, { at: [0, -0.05, 0], color: STONE_D, layer: T.BRICK, uvScale: 0.4, col: 'none', grad: 0.75 });
  g.box(L, WALK + 1.2, WT, { at: [0, (WALK - 0.3 - 1.5) / 2, 0], color: STONE, layer: T.BRICK, uvScale: 0.4, col: true });
  g.box(L, 0.3, WT + 0.5, { at: [0, WALK - 0.15, 0], color: STONE_L, layer: T.PAVER, uvScale: 0.5, col: true });
  g.box(L, 1.0, 0.46, { at: [0, WALK + 0.5, WT / 2 + 0.02], color: STONE, layer: T.BRICK, uvScale: 0.4, col: true });
  g.box(L, 0.16, 0.26, { at: [0, WALK + 0.08, -WT / 2 - 0.1], color: STONE_L, layer: T.BRICK, uvScale: 0.4, col: 'none' });
  const m = Math.max(1, Math.round(L / 1.9));
  for (let i = 0; i < m; i++) {
    const x = -L / 2 + ((i + 0.5) / m) * L;
    g.box((L / m) * 0.56, 0.62, 0.48, { at: [x, WALK + 1.3, WT / 2 + 0.02], color: STONE, layer: T.BRICK, uvScale: 0.4, col: 'none' });
    g.box((L / m) * 0.62, 0.1, 0.56, { at: [x, WALK + 1.64, WT / 2 + 0.02], color: STONE_L, layer: T.BRICK, uvScale: 0.4, col: 'none' });
    g.box(0.34, 0.32, 0.3, { at: [x, WALK - 0.46, WT / 2 + 0.14], color: STONE_D, layer: T.BRICK, uvScale: 0.4, col: 'none' });
  }
  if (feature) {
    // outer buttress + banner, inner pilaster + lantern
    g.box(1.6, 3.6, 0.9, { at: [0, 1.8, WT / 2 + 0.44], color: STONE_D, layer: T.BRICK, uvScale: 0.4, col: 'none', grad: 0.8 });
    g.box(1.3, 1.2, 0.9, { at: [0, 3.75, WT / 2 + 0.2], rot: [-0.45, 0, 0], color: STONE_D, layer: T.BRICK, uvScale: 0.4, col: 'none' });
    g.box(1.0, WALK - 0.3, 0.3, { at: [0, (WALK - 0.3) / 2, -WT / 2 - 0.14], color: STONE_D, layer: T.BRICK, uvScale: 0.4, col: 'none', grad: 0.8 });
    g.push().translate(0, 3.5, -WT / 2 - 0.3).rotateY(PI);
    const lp = wallLantern(g, 0xffcf9d, 1.1);
    addLantern(c, g, lp[0], lp[1], lp[2]);
    g.pop();
    g.box(1.5, 0.08, 0.08, { at: [0, WALK + 0.2, WT / 2 + 0.36], color: IRON, layer: T.METAL, col: 'none' });
    lg.push().translate(0, WALK + 0.16, WT / 2 + 0.4);
    cloth(lg, 3.0, 1.2, PAL.orange, 'banner', 0.14, 0xac9c79);
    lg.pop();
  } else {
    // arrow slit
    g.box(0.2, 1.3, 0.06, { at: [0, 3.1, WT / 2 + 0.01], color: 0x2a2d33, col: 'none' });
    g.box(0.6, 0.2, 0.06, { at: [0, 3.1, WT / 2 + 0.01], color: 0x2a2d33, col: 'none' });
  }
}
function wallRun(c: Ctx, ax: number, az: number, bx: number, bz: number, nx: number, nz: number) {
  const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 6)), L = len / n, ry = Math.atan2(nx, nz);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, mx = ax + (bx - ax) * t, mz = az + (bz - az) * t;
    const g = c.chunks.solid(mx, mz), lg = c.chunks.leaf(mx, mz);
    g.push().translate(mx, 0, mz).rotateY(ry); lg.push().translate(mx, 0, mz).rotateY(ry);
    wallPiece(c, g, lg, L + 0.02, n >= 2 && i % 3 === 1);
    g.pop(); lg.pop();
  }
}
/** Open pavilion (posts + pyramid roof + lantern) crowning a tower whose deck is at y. */
function pavilion(c: Ctx, g: Geo, lg: Geo, x: number, y: number, z: number, w: number, d: number, roofH: number, roofCol: number = PAL.orangeDeep) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.box(0.34, 3.0, 0.34, { at: [x + sx * (w / 2 - 0.55), y + 1.5, z + sz * (d / 2 - 0.55)], color: TIMBER, layer: T.PLANKS, uvScale: 0.3, col: true });
    g.box(0.14, 0.9, 0.14, { at: [x + sx * (w / 2 - 0.9), y + 2.62, z + sz * (d / 2 - 0.55)], rot: [0, 0, sx * -0.75], color: TIMBER, layer: T.PLANKS, uvScale: 0.3, col: 'none' });
  }
  g.box(w - 0.6, 0.24, d - 0.6, { at: [x, y + 3.0, z], color: TIMBER, layer: T.PLANKS, uvScale: 0.3, col: 'none' });
  g.push().translate(x, y + 3.1, z);
  hipRoof(g, w - 0.3, d - 0.3, roofH, { color: roofCol, ridge: Math.max(0, w - d) * 0.8 });
  g.cylUp(0.05, 0.09, 1.9, 5, { at: [0, roofH - 0.1, 0], color: IRON, layer: T.METAL, col: 'none' });
  g.ico(0.16, 0, { at: [0, roofH + 0.1, 0], color: BRASS, layer: T.BRASS, flat: true, col: 'none' });
  g.pop();
  lanternBody(g, x, y + 2.86, z, 0xffcf9d, 1.5);
  addLantern(c, g, x, y + 2.5, z);
  lg.push().translate(x, y + 3.1 + roofH + 1.7, z);
  cloth(lg, 1.7, 0.9, PAL.orange, 'flag', 0.55, 0xb7ab88);
  lg.pop();
}
/** Arched gate through the curtain wall with twin towers. Frame: +X along the wall, +Z out of town. */
const GATE_HALF = either(3.3, 6.7);
function townGate(c: Ctx, x: number, z: number, nx: number, nz: number, label: string) {
  const ry = Math.atan2(nx, nz), half = GATE_HALF, WALK = either(5, 7.8), tw = 4.8, td = 5.4, tc = half + tw / 2;
  const g = c.chunks.solid(x, z), lg = c.chunks.leaf(x, z);
  g.push().translate(x, 0, z).rotateY(ry); lg.push().translate(x, 0, z).rotateY(ry);
  for (const s of [-1, 1]) {
    bbox(g, tw + 0.6, 3.2, td + 0.6, { at: [s * tc, 0.1, 0], bevel: 0.14, color: STONE_D, layer: T.BRICK, uvScale: 0.4, col: 'none', grad: 0.75 });
    g.box(tw, WALK + 1.5, td, { at: [s * tc, (WALK - 1.5) / 2, 0], color: STONE, layer: T.BRICK, uvScale: 0.4, col: true });
    g.box(tw + 0.5, 0.3, td + 0.5, { at: [s * tc, WALK - 0.15, 0], color: STONE_L, layer: T.PAVER, uvScale: 0.5, col: 'none' });
    // parapets (leave the wall-walk free at z in [-1.3, 1.3] on both x sides)
    for (const sz of [-1, 1]) {
      g.box(tw + 0.3, 1.0, 0.46, { at: [s * tc, WALK + 0.5, sz * (td / 2 - 0.08)], color: STONE, layer: T.BRICK, uvScale: 0.4, col: true });
      for (const sx of [-1, 1]) g.box(0.46, 1.0, 1.3, { at: [s * tc + sx * (tw / 2 - 0.08), WALK + 0.5, sz * (td / 2 - 0.7)], color: STONE, layer: T.BRICK, uvScale: 0.4, col: true });
      for (let i = 0; i < 3; i++) g.box(0.9, 0.6, 0.48, { at: [s * tc + (i - 1) * 1.75, WALK + 1.3, sz * (td / 2 - 0.08)], color: STONE, layer: T.BRICK, uvScale: 0.4, col: 'none' });
    }
    g.box(tw + 0.12, 0.34, td + 0.12, { at: [s * tc, WALK - 0.9, 0], color: PAL.orangeDeep, layer: T.PLASTER, uvScale: 0.4, col: 'none' });
    g.box(0.2, 1.4, 0.06, { at: [s * tc, 2.6, td / 2 + 0.01], color: 0x2a2d33, col: 'none' });
    g.box(0.2, 1.4, 0.06, { at: [s * tc, 2.6, -td / 2 - 0.01], color: 0x2a2d33, col: 'none' });
    pavilion(c, g, lg, s * tc, WALK, 0, tw + 0.5, td + 0.5, 2.7);
    for (const sz of [-1, 1]) {
      g.push().translate(s * (half + 1.0), 3.3, sz * (td / 2 + 0.02)); if (sz < 0) g.rotateY(PI);
      const lp = wallLantern(g, 0xffcf9d, 1.2);
      addLantern(c, g, lp[0], lp[1], lp[2]);
      g.pop();
    }
    lg.push().translate(s * (tc + 0.9), 4.3, td / 2 + 0.06);
    cloth(lg, 2.9, 1.15, PAL.orange, 'banner', 0.14, 0xac9c79);
    lg.pop();
    // open gate leaves swung into town
    g.box(0.16, 4.0, 3.1, { at: [s * (half - 0.1), 2.05, -td / 2 - 1.0], rot: [0, s * 0.12, 0], color: 0x9a6a3c, layer: T.PLANKS, uvScale: 1.3, col: 'none' });
    for (const yy of [0.8, 2.1, 3.4]) g.box(0.2, 0.16, 3.14, { at: [s * (half - 0.1), yy, -td / 2 - 1.0], rot: [0, s * 0.12, 0], color: IRON, layer: T.METAL, col: 'none' });
    // haunch
    g.box(1.3, 0.55, WT, { at: [s * (half - 0.32), WALK - 1.14, 0], rot: [0, 0, s * 0.78], color: STONE_L, layer: T.BRICK, uvScale: 0.4, col: 'none' });
  }
  // bridge
  g.box(half * 2, 0.8, WT, { at: [0, WALK - 0.4, 0], color: STONE_L, layer: T.BRICK, uvScale: 0.4, col: true });
  g.box(half * 2, 1.6, 0.46, { at: [0, WALK + 0.8, WT / 2 + 0.02], color: STONE, layer: T.BRICK, uvScale: 0.4, col: true });
  g.box(half * 2, 1.0, 0.3, { at: [0, WALK + 0.5, -WT / 2 - 0.02], color: STONE, layer: T.BRICK, uvScale: 0.4, col: true });
  g.box(half * 2 + 0.3, 0.12, 0.6, { at: [0, WALK + 1.66, WT / 2 + 0.02], color: STONE_L, layer: T.BRICK, uvScale: 0.4, col: 'none' });
  // name plate (outside) + crest
  g.box(5.9, 1.0, 0.08, { at: [0, WALK + 0.85, WT / 2 + 0.28], color: PAL.slateDeep, layer: T.PANEL, uvScale: 0.4, col: 'none' });
  g.push().translate(0, WALK + 0.86, WT / 2 + 0.32); pixelText(g, label, 0.12, { color: PAL.amber, emit: 0.8, depth: 0.04 }); g.pop();
  g.push().translate(0, WALK - 0.4, WT / 2 + 0.1); gear(g, 0.62, 10, 0.16, BRASS, { spokes: false }); g.pop();
  g.ico(0.2, 1, { at: [0, WALK - 0.4, WT / 2 + 0.24], color: 0x8b7959, layer: T.BRASS, col: 'none' });
  // inside: the same crest
  g.push().translate(0, WALK - 0.4, -WT / 2 - 0.1).rotateY(PI); gear(g, 0.62, 10, 0.16, BRASS, { spokes: false }); g.pop();
  g.ico(0.2, 1, { at: [0, WALK - 0.4, -WT / 2 - 0.24], color: 0x8b7959, layer: T.BRASS, col: 'none' });
  // raised portcullis
  for (let px = .4 - half; px <= half - .39; px += 0.58) {
    g.box(0.1, 0.7, 0.1, { at: [px, WALK - 1.14, 0.55], color: IRON, layer: T.METAL, col: 'none' });
    g.cone(0.09, 0.26, 4, { at: [px, WALK - 1.6, 0.55], rot: [PI, 0, 0], color: IRON, layer: T.METAL, col: 'none' });
  }
  g.box(half * 2, 0.1, 0.12, { at: [0, WALK - 1.2, 0.55], color: IRON, layer: T.METAL, col: 'none' });
  g.pop(); lg.pop();
}
/** Round corner bastion with a walkable deck and a pavilion. */
function bastion(c: Ctx, x: number, z: number) {
  const g = c.chunks.solid(x, z), lg = c.chunks.leaf(x, z), R = 4.7;
  g.push().translate(x, 0, z); lg.push().translate(x, 0, z);
  g.cylUp(R + 0.5, R + 0.9, 3.0, 18, { at: [0, -1.5, 0], color: STONE_D, layer: T.BRICK, uvScale: 0.4, col: 'none', grad: 0.75 });
  g.cylUp(R, R + 0.25, WALK + (travel.on ? 1.3 : 1.5), 18, { at: [0, -1.5, 0], color: STONE, layer: T.BRICK, uvScale: 0.4, col: 'none' });
  g.colCyl(R, WALK + 1.5, { at: [0, (WALK - 1.5) / 2, 0] });
  g.cyl(R + 0.3, R + 0.3, 0.3, 18, { at: [0, WALK - 0.15, 0], color: STONE_L, layer: T.PAVER, uvScale: 0.5, col: 'none' });
  g.cyl(R + 0.06, R + 0.06, 0.34, 18, { at: [0, WALK - 0.9, 0], color: PAL.orangeDeep, layer: T.PLASTER, uvScale: 0.4, col: 'none' });
  const dirIn = Math.atan2(TOWN.plazaX - x, 0 - z); // roughly toward town
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * PI * 2;
    // leave the two wall-walk entries open (toward +x and toward the town side in z)
    const wx = Math.sin(a), wz = Math.cos(a);
    const towardEast = wx > 0.82, towardTown = (z < 0 ? wz : -wz) > 0.82;
    if (towardEast || towardTown) continue;
    g.box(2.05, 1.0, 0.46, { at: [wx * (R - 0.05), WALK + 0.5, wz * (R - 0.05)], rot: [0, a, 0], color: STONE, layer: T.BRICK, uvScale: 0.4, col: true });
    if (i % 2 === 0) g.box(1.1, 0.6, 0.48, { at: [wx * (R - 0.05), WALK + 1.3, wz * (R - 0.05)], rot: [0, a, 0], color: STONE, layer: T.BRICK, uvScale: 0.4, col: 'none' });
  }
  void dirIn;
  // pavilion with a conical roof
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2 + 0.3;
    g.box(0.3, 3.2, 0.3, { at: [Math.sin(a) * 2.3, WALK + 1.6, Math.cos(a) * 2.3], rot: [0, a, 0], color: TIMBER, layer: T.PLANKS, uvScale: 0.3, col: true });
  }
  g.cyl(2.75, 2.75, 0.22, 12, { at: [0, WALK + 3.2, 0], color: TIMBER, layer: T.PLANKS, uvScale: 0.3, col: 'none' });
  const rr = new Raw(g).mat(0x595a54, T.ROOF);
  const N = 12, RH = 4.4, RR = 3.5, y0 = WALK + 3.2;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * PI * 2, a1 = ((i + 1) / N) * PI * 2;
    face(rr, [[Math.sin(a0) * RR, y0 - 0.25, Math.cos(a0) * RR], [Math.sin(a1) * RR, y0 - 0.25, Math.cos(a1) * RR], [0, y0 + RH, 0]], 0.45, i % 2 ? 0.92 : 1);
  }
  g.cyl(RR, RR, 0.1, N, { at: [0, y0 - 0.3, 0], color: TIMBER, layer: T.PLANKS, uvScale: 0.3, col: 'none' });
  g.cylUp(0.05, 0.09, 2.2, 5, { at: [0, y0 + RH - 0.1, 0], color: IRON, layer: T.METAL, col: 'none' });
  g.ico(0.2, 0, { at: [0, y0 + RH + 0.1, 0], color: BRASS, layer: T.BRASS, flat: true, col: 'none' });
  lanternBody(g, 0, y0 - 0.1, 0, 0xffcf9d, 1.8);
  addLantern(c, g, 0, y0 - 0.6, 0);
  lg.push().translate(0, y0 + RH + 2.0, 0);
  cloth(lg, 2.2, 1.1, PAL.orange, 'flag', 0.6, 0xac9c79);
  lg.pop();
  g.pop(); lg.pop();
}
/**
 * Stair up the inside of the curtain wall. (x,z) is the foot of the stair on the wall centre line;
 * it climbs along the wall in direction `dir` (+1/-1 along local +X). Frame as wallPiece.
 */
function wallStair(c: Ctx, x: number, z: number, nx: number, nz: number, dir: number) {
  const ry = Math.atan2(nx, nz), g = c.chunks.solid(x, z);
  const run = 9, n = 25, rise = WALK / n, tread = run / n, width = 1.9, zc = -WT / 2 - width / 2, th = Math.atan2(WALK, run);
  g.push().translate(x, 0, z).rotateY(ry);
  for (let i = 0; i < n; i++) {
    g.box(tread + 0.01, (i + 1) * rise, width, { at: [dir * (i + 0.5) * tread, ((i + 1) * rise) / 2, zc], color: i % 2 ? STONE : 0xb4afa3, layer: T.BRICK, uvScale: 0.4, col: 'none' });
    g.box(tread + 0.03, 0.05, width + 0.04, { at: [dir * (i + 0.5) * tread, (i + 1) * rise, zc], color: STONE_L, layer: T.PAVER, uvScale: 0.6, col: 'none' });
  }
  g.box(1.7, WALK, width, { at: [dir * (run + 0.85), WALK / 2, zc], color: STONE, layer: T.BRICK, uvScale: 0.4, col: true });
  g.box(1.76, 0.06, width + 0.04, { at: [dir * (run + 0.85), WALK, zc], color: STONE_L, layer: T.PAVER, uvScale: 0.6, col: 'none' });
  // ramp collider through the tread midpoints, plus stepped blocks so nobody walks inside the stair mass
  const len = Math.hypot(run, WALK);
  g.colBox(len, 0.3, width, { at: [dir * (run / 2 - tread / 2 + 0.15 * Math.sin(th)), WALK / 2 - 0.15 * Math.cos(th), zc], rot: [0, 0, dir * th] });
  for (let k = 1; k <= 3; k++) g.colBox(run / 4, (WALK * k) / 4 - 0.25, width, { at: [dir * (run * (k + 0.5)) / 4, ((WALK * k) / 4 - 0.25) / 2, zc] });
  // balustrade
  const bz = zc - width / 2 + 0.1;
  g.box(len + 0.2, 0.12, 0.14, { at: [dir * run / 2, WALK / 2 + 1.0, bz], rot: [0, 0, dir * th], color: TIMBER, layer: T.PLANKS, uvScale: 0.3, col: 'none' });
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    g.box(0.12, 1.0, 0.12, { at: [dir * t * run, t * WALK + 0.5, bz], color: TIMBER, layer: T.PLANKS, uvScale: 0.3, col: 'none' });
  }
  g.box(0.12, 1.0, 0.12, { at: [dir * (run + 1.6), WALK + 0.5, bz], color: TIMBER, layer: T.PLANKS, uvScale: 0.3, col: 'none' });
  g.box(1.7, 0.12, 0.14, { at: [dir * (run + 0.8), WALK + 1.0, bz], color: TIMBER, layer: T.PLANKS, uvScale: 0.3, col: 'none' });
  g.pop();
}
/** The paddock gate through the south wall. */
function stableGate(c: Ctx, x: number, z: number) {
  const g = c.chunks.solid(x, z), hw = 2.5;
  g.push().translate(x, 0, z);
  for (const s of [-1, 1]) {
    g.box(1.3, WALK + 1.5, WT + 0.7, { at: [s * (hw + 0.65), (WALK - 1.5) / 2, 0], color: STONE_D, layer: T.BRICK, uvScale: 0.4, col: true, grad: 0.8 });
    g.box(1.5, 0.3, WT + 0.9, { at: [s * (hw + 0.65), WALK - 0.15, 0], color: STONE_L, layer: T.PAVER, uvScale: 0.5, col: 'none' });
    g.box(1.3, 1.0, 0.46, { at: [s * (hw + 0.65), WALK + 0.5, WT / 2 + 0.02], color: STONE, layer: T.BRICK, uvScale: 0.4, col: true });
    g.box(1.1, 0.5, WT, { at: [s * (hw - 0.3), 3.42, 0], rot: [0, 0, s * 0.78], color: STONE_L, layer: T.BRICK, uvScale: 0.4, col: 'none' });
    // gate leaves open onto the paddock
    g.box(0.12, 2.3, 2.3, { at: [s * (hw - 0.12), 1.3, WT / 2 + 1.1], rot: [0, s * -0.2, 0], color: 0xa9753f, layer: T.PLANKS, uvScale: 0.6, col: 'none' });
    g.box(0.16, 0.12, 2.5, { at: [s * (hw - 0.12), 1.3, WT / 2 + 1.1], rot: [s * 0.75, s * -0.2, 0], color: 0x8a5e36, layer: T.PLANKS, uvScale: 0.6, col: 'none' });
    g.push().translate(s * (hw + 0.65), 3.2, -WT / 2 - 0.37).rotateY(PI);
    const lp = wallLantern(g, 0xffcf9d, 1.1);
    addLantern(c, g, lp[0], lp[1], lp[2]);
    g.pop();
  }
  g.box(hw * 2, 1.2, WT, { at: [0, WALK - 0.6, 0], color: STONE, layer: T.BRICK, uvScale: 0.4, col: true });
  g.box(hw * 2, 1.0, 0.46, { at: [0, WALK + 0.5, WT / 2 + 0.02], color: STONE, layer: T.BRICK, uvScale: 0.4, col: true });
  g.box(hw * 2, 0.16, 0.26, { at: [0, WALK + 0.08, -WT / 2 - 0.1], color: STONE_L, layer: T.BRICK, uvScale: 0.4, col: 'none' });
  g.push().translate(0, WALK - 0.55, -WT / 2 - 0.04).rotateY(PI);
  g.box(3.9, 0.8, 0.08, { at: [0, 0, 0], color: 0x6e4a2a, layer: T.PLANKS, uvScale: 0.6, col: 'none' });
  g.translate(0, 0, 0.05);
  pixelText(g, 'STABLES', 0.1, { color: 0xfff1d6, emit: 0.3, depth: 0.03 });
  g.pop();
  g.pop();
}
function walls(c: Ctx) {
  const x0 = TOWN.x0, z0 = TOWN.z0, z1 = TOWN.z1, xe = BLAST_WALL.x0, gx = GATE.north.x, gh = GATE_HALF + 4.8; // gate half span incl. towers
  // north
  wallRun(c, x0 + 4.2, z0, gx - gh, z0, 0, -1);
  wallRun(c, gx + gh, z0, xe, z0, 0, -1);
  // south (with the paddock gate at x = -83)
  wallRun(c, x0 + 4.2, z1, -83 - 3.8, z1, 0, 1);
  wallRun(c, -83 + 3.8, z1, gx - gh, z1, 0, 1);
  wallRun(c, gx + gh, z1, xe, z1, 0, 1);
  // west
  wallRun(c, x0, z0 + 4.2, x0, -gh, -1, 0);
  wallRun(c, x0, gh, x0, z1 - 4.2, -1, 0);
  bastion(c, x0, z0); bastion(c, x0, z1);
  townGate(c, GATE.west.x, GATE.west.z, -1, 0, 'BRASSWICK');
  townGate(c, GATE.north.x, GATE.north.z, 0, -1, 'RANGE GATE');
  townGate(c, GATE.south.x, GATE.south.z, 0, 1, 'LAKE GATE');
  stableGate(c, -83, z1);
  c.info.stableGate = { x: -83, z: z1 };
  // stairs: west wall (north of the gate), south wall (west of the gate), north wall (toward the Blast Wall)
  wallStair(c, x0, either(-21, -23.6), -1, 0, 1);
  wallStair(c, -44.5, z1, 0, 1, 1);
  wallStair(c, either(-12.6, -9.6), z0, 0, -1, -1);
}

// =============================================================================================
// The Blast Wall and the East Gate
// =============================================================================================
const BW_GAP: [number, number] = [-26.0, -23.7]; // west parapet opening for the service stair
/** A fin of the great wall: `slab`, but with whole ends. The room's `face` fills four corners at most and an end has seven, so the room leaves
 * most of it open, and whoever comes from the side gets in. All corners can be seen from corner `foot`, so the ends are fans from there. */
function fin(g: Geo, profile: P3[], foot: number, deep: number) {
  const n=profile.length,near=new Raw(g).mat(0xada18b,T.BRICK),rest=new Raw(g).mat(0xa99c85,T.BRICK);
  const behind=(p:P3):P3=>[p[0],p[1],p[2]+deep],at=(k:number)=>profile[(foot+k)%n];
  for(let k=1;k+1<n;k++) {
    face(near,[at(0),at(k),at(k+1)],.42);
    face(rest,[behind(at(k+1)),behind(at(k)),behind(at(0))],.5,.75);
  }
  for(let i=0;i<n;i++) { const p=profile[i],q=profile[(i+1)%n]; face(rest,[behind(p),behind(q),q,p],.5,1); }
}
function blastWall(c: Ctx) {
  const cx = (BLAST_WALL.x0 + BLAST_WALL.x1) / 2, H = BLAST_WALL.h, SEG = 12.5, CONC = 0xb5aa94;
  const gap = 11 * either(1, GREAT.scale), end = GREAT.z - 5.4 * GREAT.scale;
  for (let i = 0; i < Math.round((HALF * 2) / SEG); i++) {
    let z0 = -HALF + i * SEG, z1 = z0 + SEG;
    if (travel.on) { if (z0 >= end || z1 <= -end) continue; z0 = Math.max(z0, -end); z1 = Math.min(z1, end); }
    if (z0 < gap && z1 > -gap) { if (z0 < -gap) z1 = -gap; else if (z1 > gap) z0 = gap; else continue; }
    const zc = (z0 + z1) / 2, L = z1 - z0, full = L > 6;
    const g = c.chunks.solid(cx, zc);
    g.push().translate(cx, 0, zc);
    g.box(7.3, 3.4, L, { at: [0, -0.5, 0], color: 0x938b78, layer: T.BRICK, uvScale: 0.36, col: 'none', grad: 0.75 });
    g.box(6, H + 2, L, { at: [0, H / 2 - 1, 0], color: CONC, layer: T.BRICK, uvScale: 0.38, col: true, grad: 0.86 });
    g.box(6.5, 0.55, L, { at: [0, H - 0.3, 0], color: STONE_L, layer: T.PAVER, uvScale: 0.4, col: 'none' });
    g.box(4.9, 0.05, L, { at: [0, H + 0.03, 0], color: STONE, layer: T.PAVER, uvScale: 0.8, col: 'none' });
    if (Math.abs(zc) < 88) {
      // The road exposes the rough outer skin. Keep the structural core and
      // the service stair on the town side continuous between chunks.
      quarryCourses(g, 3.015, -L / 2, L / 2, H - 0.52, either(i, i % 3) * 173 + 85);
    }
    // parapets (the west one opens for the service stair)
    g.box(0.5, 1.1, L, { at: [2.75, H + 0.55, 0], color: CONC, layer: T.BRICK, uvScale: 0.3, col: true });
    const pieces: Array<[number, number]> = [];
    if (BW_GAP[1] <= z0 || BW_GAP[0] >= z1) pieces.push([z0, z1]);
    else { if (BW_GAP[0] > z0) pieces.push([z0, BW_GAP[0]]); if (BW_GAP[1] < z1) pieces.push([BW_GAP[1], z1]); }
    for (const [a, b] of pieces) g.box(0.5, 1.1, b - a, { at: [-2.75, H + 0.55, (a + b) / 2 - zc], color: CONC, layer: T.BRICK, uvScale: 0.3, col: true });
    for (const side of [-1,1]) {
      g.box(.36,.31,L,{at:[side*3.03,1.26,0],color:0xa39a87,layer:T.PAVER,uvScale:.55,col:'none'});
      if(!full) continue;
      const finZ=zc-L/2;
      if(side<0 && finZ>TOWN.z0-1 && finZ<BW_GAP[1]+1) continue;
      const foot=side>0?5.08:4.32;
      const profile:P3[]=[[side*2.95,-.38,-L/2-.84],[side*foot,-.38,-L/2-.84],
        [side*(foot-.18),3.7,-L/2-.84],[side*(foot-.75),4.15,-L/2-.84],
        [side*(foot-.89),7.25,-L/2-.84],[side*3.09,8.36,-L/2-.84],[side*2.95,8.36,-L/2-.84]];
      if(side>0)profile.reverse();
      fin(g,profile,side>0?profile.length-1:0,1.68);
      g.colBox(foot-3,6.2,1.66,{at:[side*(3+foot)/2,2.66,-L/2]});
      if(i%3===0) {
        // The last courses project to throw rain clear of the masonry.
        g.box(.74,.28,2.72,{at:[side*3.02,H-.62,L*.25],color:STONE_L,layer:T.PAVER,col:'none'});
        for (const offset of [-.83,.83]) {
          const corbel:P3[]=[[side*2.98,H-.66,L*.25+offset-.19],[side*3.34,H-.66,L*.25+offset-.19],[side*2.98,H-1.28,L*.25+offset-.19]];
          if(side>0)corbel.reverse();
          slab(g,corbel,[0,0,.38],{color:STONE,layer:T.PAVER},{color:STONE,layer:T.PAVER});
        }
      }
    }
    if (full && Math.abs(zc) < 88) {
      const primary = i % 3 !== 1;
      quarryButtress(g, -L / 2, primary ? H + 0.84 : H - 1.02, primary);
      g.box(0.69, 0.22, L, { at: [2.82, H + 1.14, 0], color: 0xb8af9b, layer: T.ROCK, col: 'none' });
      if (primary) {
        // Broad shoulders rise over alternate piers, between the lower lengths of coping.
        bbox(g, 0.94, 0.77, 3.23, { at: [2.85, H + 1.56, -L / 2], bevel: 0.09,
          color: 0xb2a790, layer: T.ROCK, col: 'none' });
        bbox(g, 1.09, 0.23, 3.40, { at: [2.90, H + 2.00, -L / 2], bevel: 0.06,
          color: 0xc7bca5, layer: T.ROCK, col: 'none' });
      }
    } else if(full) for(let k=0;k<3;k++){
      const z=-L/2+(k+.5)*L/3;
      g.box(.52,.78,1.88,{at:[2.75,H+1.47,z],color:CONC,layer:T.BRICK,uvScale:.46,col:'none'});
      g.box(.62,.14,1.99,{at:[2.75,H+1.92,z],color:0xc5bba5,layer:T.PAVER,col:'none'});
    }
    g.pop();
  }
  // ---- service stair from the north wall-walk up to the top of the Blast Wall
  const sx = 3.1, zA = TOWN.z0 + WT / 2 + 0.2, zB = zA + 2.2, zT = BW_GAP[0] + 0.1, rise = H - WALK, run = zT - zB, th = Math.atan2(rise, run), len = Math.hypot(rise, run);
  const g = c.chunks.solid(sx, -30);
  g.box(2.9, 0.12, zB - zA, { at: [2.5, WALK - 0.06, (zA + zB) / 2], color: 0x5a616b, layer: T.GRATE, uvScale: 0.8, col: 'none' });
  g.colBox(2.9, 0.3, zB - zA + 0.6, { at: [2.5, WALK - 0.15, (zA + zB) / 2 - 0.3] });
  const n = Math.round(rise / 0.2);
  for (let i = 0; i < n; i++) g.box(1.6, 0.06, run / n + 0.04, { at: [sx, WALK + (i + 1) * (rise / n) - 0.03, zB + (i + 0.5) * (run / n)], color: i % 5 === 4 ? PAL.orange : 0x5a616b, layer: T.GRATE, uvScale: 0.8, col: 'none' });
  for (const s of [-1, 1]) g.box(0.1, 0.34, len, { at: [sx + s * 0.8, WALK + rise / 2 - 0.2, zB + run / 2], rot: [-th, 0, 0], color: PAL.slateDark, layer: T.METAL, uvScale: 0.4, col: 'none' });
  g.colBox(1.7, 0.3, len, { at: [sx, WALK + rise / 2 - 0.15 * Math.cos(th), zB + run / 2 - (run / n) / 2 + 0.15 * Math.sin(th)], rot: [-th, 0, 0] });
  g.colBox(0.12, 1.3, len, { at: [sx - 0.85, WALK + rise / 2 + 0.6, zB + run / 2], rot: [-th, 0, 0] });
  g.box(0.07, 0.07, len, { at: [sx - 0.82, WALK + rise / 2 + 1.05, zB + run / 2], rot: [-th, 0, 0], color: PAL.orange, layer: T.METAL, col: 'none' });
  for (let i = 0; i <= 8; i++) {
    const t = i / 8, pz = zB + t * run, py = WALK + t * rise;
    g.box(0.06, 1.05, 0.06, { at: [sx - 0.82, py + 0.52, pz], color: PAL.slateDark, layer: T.METAL, col: 'none' });
    if (i % 2 === 1) {
      g.box(0.2, py, 0.2, { at: [sx - 0.7, py / 2 - 0.1, pz], color: PAL.slate, layer: T.METAL, uvScale: 0.4, col: true });
      g.box(0.1, 0.1, 1.5, { at: [sx, py - 0.3, pz], rot: [0, PI / 2, 0], color: PAL.slateDark, layer: T.METAL, col: 'none' });
    }
  }
  // top landing
  g.box(1.7, 0.12, BW_GAP[1] - BW_GAP[0] + 0.2, { at: [sx, H - 0.06, (BW_GAP[0] + BW_GAP[1]) / 2], color: 0x5a616b, layer: T.GRATE, uvScale: 0.8, col: 'none' });
  g.colBox(1.9, 0.3, BW_GAP[1] - BW_GAP[0] + 0.5, { at: [sx - 0.1, H - 0.15, (BW_GAP[0] + BW_GAP[1]) / 2 + 0.1] });
  g.colBox(0.12, 1.3, 2.6, { at: [sx - 0.85, H + 0.6, (BW_GAP[0] + BW_GAP[1]) / 2] });
  g.colBox(1.8, 1.3, 0.12, { at: [sx, H + 0.6, BW_GAP[1] + 0.2] });
  g.box(0.07, 0.07, 2.5, { at: [sx - 0.82, H + 1.05, (BW_GAP[0] + BW_GAP[1]) / 2], color: PAL.orange, layer: T.METAL, col: 'none' });
  g.box(1.7, 0.07, 0.07, { at: [sx, H + 1.05, BW_GAP[1] + 0.2], color: PAL.orange, layer: T.METAL, col: 'none' });
  g.box(0.2, H, 0.2, { at: [sx - 0.7, H / 2 - 0.1, BW_GAP[1]], color: PAL.slate, layer: T.METAL, uvScale: 0.4, col: true });
}

/** The gate through the great wall; in the travel version also at the wall's two ends, over the roads. */
function eastGate(c: Ctx, gx = GATE.east.x, gz = 0, turn = 0) {
  const H = BLAST_WALL.h, CONC = 0xbab5a9;
  const g = c.chunks.solid(gx, gz + 1);
  g.push().translate(gx, 0, gz); if (travel.on) g.rotateY(turn).scale(GREAT.scale);
  for (const s of [-1, 1]) {
    // Dressed stone pads bed each bracket flat against the split face of the wall.
    const f = FIELD_STANDARD;
    for (const end of [-1, 1]) {
      bbox(g, 0.32, 0.69, 0.33, {
        at: [f.wallX - GATE.east.x - 0.16, f.rodY - 0.16, s * f.z + end * (f.width / 2 + STANDARD_BRACKET_OVERHANG)],
        bevel: 0.018, color: 0xb8ac97, layer: T.FREESTONE, uvScale: 0.55, col: 'none',
      });
    }
    const tz = s * 8;
    bbox(g, 11.7, 5, 6.7, { at: [0, 1.0, tz], bevel: 0.18, color: 0xa19380, layer: T.BRICK, uvScale: 0.38, col: 'none', grad: 0.7 });
    g.box(11, H + 2, 6, { at: [0, H / 2 - 1, tz], color: CONC, layer: T.BRICK, uvScale: 0.42, col: true, grad: 0.9 });
    g.box(11.06, 0.9, 6.06, { at: [0, 4.05, tz], color: 0x7d7566, layer: T.METAL, uvScale: 0.5, col: 'none' });
    g.box(11.5, 0.6, 6.5, { at: [0, H - 0.3, tz], color: PAL.slate, layer: T.METAL, uvScale: 0.4, col: 'none' });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) g.box(0.8, H - 4.6, 0.8, { at: [sx * 5.2, 4.6 + (H - 4.6) / 2 - 0.3, tz + sz * 2.7], color: 0x5f6772, layer: T.METAL, uvScale: 0.4, col: 'none' });
      // Staggered limestone quoins stitch the watchtower corners into the gate masonry.
      for (const sign of [-1,1]) for (let row=0;row<12;row++) {
        g.box(row%2?0.49:0.73,0.85,row%2?0.81:0.53,{at:[sx*5.47,1.55+row*0.91,tz+sign*2.89],
          color:row%3?0xb6ad98:0xc2b8a2,layer:T.PAVER,uvScale:0.64,col:'none'});
      }
      // deck parapets and the corner piers of the watch post
      g.box(0.5, 1.1, 3.4, { at: [sx * 5.25, H + 0.55, tz], color: 0x8f959c, layer: T.CONCRETE, uvScale: 0.3, col: true });
      g.box(1.25, 1.1, 0.5, { at: [sx * 3.6, H + 0.55, tz + s * 2.75], color: 0x8f959c, layer: T.CONCRETE, uvScale: 0.3, col: true });
      for (const sz of [-1, 1]) bbox(g, 1.3, 3.5, 1.3, { at: [sx * 4.85, H + 1.75, tz + sz * 2.35], bevel: 0.08, color: 0x6b737e, layer: T.METAL, uvScale: 0.4, col: true });
    }
    g.box(12.0, 0.6, 7.0, { at: [0, H + 3.8, tz], color: PAL.slate, layer: T.METAL, uvScale: 0.4, col: true });
    g.box(12.04, 0.22, 7.04, { at: [0, H + 3.62, tz], color: 0xa69b83, layer: T.ROCK, col: 'none' });
    g.push().translate(0, H + 4.1, tz);
    hipRoof(g, 10.82, 6.04, s < 0 ? 3.45 : 2.68, { color: 0x696b64, ridge: 4.95, ov: 0.32, trim: 0x656157 });
    g.pop();
    gateTowerFront(g, tz, H);
    // bollards
    for (const bx of either([-7.4, 7.4], [7.4])) {
      g.cylUp(0.24, 0.28, 1.15, 8, { at: [bx, 0, s * 5.7], color: 0x7d7566, layer: T.METAL, uvScale: 1.2, col: true });
      g.cylUp(0.28, 0.24, 0.12, 8, { at: [bx, 1.15, s * 5.7], color: PAL.slateDark, layer: T.METAL, col: 'none' });
      g.cylUp(0.1, 0.1, 0.1, 6, { at: [bx, 1.27, s * 5.7], color: PAL.amber, emit: 1.0, col: 'none' });
    }
  }
  foundryPortal(g, H);
  for (const side of [-1, 1]) {
    g.box(0.48, 1.05, 10.2, { at: [side * 5.25, H + 0.52, 0], color: STONE_L, layer: T.BRICK, col: true });
  }
  // threshold of the field
  if (!gz) g.box(0.9, 0.05, 9.5, { at: [3.2, 0.07, 0], color: PAL.slateDark, layer: T.PLATE, uvScale: 0.6, col: 'none' });
  if (!gz) g.box(0.18, 0.05, 9.4, { at: [3.2, 0.09, 0], color: 0x8b7959, layer: T.BRASS, col: 'none' });
  g.pop();
}

// =============================================================================================
// Buildings
// =============================================================================================
function registerHouse(c: Ctx, g: Geo, out: HouseOut) {
  for (const l of out.lanterns) addLantern(c, g, l[0], l[1], l[2]);
  if (out.chimney) { const p = wpos(g, out.chimney[0], out.chimney[1], out.chimney[2]); c.info.chimneys.push({ x: p[0], y: p[1], z: p[2] }); }
  c.info.windows += out.windows;
}
function placeHouse(c: Ctx, x: number, z: number, ry: number, sp: HouseSpec, extras?: (g: Geo, lg: Geo, out: HouseOut) => void): HouseOut {
  const g = c.chunks.solid(x, z), lg = c.chunks.leaf(x, z);
  g.push().translate(x, 0, z).rotateY(ry); lg.push().translate(x, 0, z).rotateY(ry);
  const slate = [0x485559, 0x63584d, 0x565b5c, 0x715344];
  const roofCol = slate[Math.abs(Math.round(x * 3 + z * 7)) % slate.length];
  const out = house(g, c.r, { ...sp, roofCol });
  registerHouse(c, g, out);
  extras?.(g, lg, out);
  g.pop(); lg.pop();
  return out;
}
function tree(c: Ctx, x: number, z: number, s: number, kind: 'ember' | 'poplar' = 'ember', y = 0) {
  const lg = c.chunks.leaf(x, z);
  lg.at(x, y, z, c.r.range(0, 6), () => { if (kind === 'ember') stock(lg, c.r, 4, 6, s, (q, k) => emberTree(lg, q, k)); else stock(lg, c.r, 5, 5, s, (q, k) => poplar(lg, q, k)); });
  c.chunks.solid(x, z).colCyl(0.3 * s, 3, { at: [x, y + 1.5, z] });
}

function weaponsShop(c: Ctx) {
  const x = -48, d = 10, z = -FRONT - d / 2;
  const g = c.chunks.solid(x, z);
  g.at(x, 0, z, 0, () => {
    registerHouse(c, g, armouryHouse(g, c.r));
    for (const [lx, ly, lz] of armouryCounter(g)) addLantern(c, g, lx, ly, lz, 0xffc88f);
    const p = wpos(g, -1.2, 0, d / 2 - 1.75);
    npc(c, 'weapons', 'Weaponsmith', p[0], p[2], 0);
  });
}

function tinkerShop(c: Ctx) {
  const x = -48, w = 10, d = 10, z = FRONT + d / 2;
  placeHouse(c, x, z, PI, {
    w, d, floors: 2, h0: 3.7, base: 'stone', wall: 0xead9c0, roof: 'front', roofCol: 0xc8551c, open: 3.1, sign: 'gear', signCol: PAL.teal, tiles: true,
    wins: 2, shutters: 0x5e6259, lit: 0.30, roofH: 4.2,
  }, (g) => {
    const zf = d / 2, zb = zf - 3.1, h0 = 3.7;
    const vent = wpos(g, ...forgePorch(g));
    c.info.chimneys.push({ x: vent[0], y: vent[1], z: vent[2] });
    // The hearth, smoke chamber and flue share a centreline with the roof stack.
    g.push().translate(-3.3,0,zb+0.70);
    bbox(g,2.38,1.02,1.78,{at:[0,0.61,0.18],bevel:0.045,color:0x918474,layer:T.BRICK,uvScale:0.86,col:true});
    g.box(2.46,0.15,1.92,{at:[0,1.18,0.21],color:0x625e56,layer:T.ROCK,col:'none'});
    const hearthStone={color:0x948775,layer:T.BRICK,uvScale:0.82,col:'none' as const};
    for(const side of [-1,1]){
      g.box(0.52,0.75,1.26,{...hearthStone,at:[side*0.90,1.62,-0.06]});
    }
    g.box(2.32,1.45,0.36,{...hearthStone,at:[0,1.90,-0.57],color:0x48433a});
    // Nine cut voussoirs carry the inclined gathering hood above the open fire.
    for(let k=0;k<9;k++){
      const a=(k+0.5)*PI/9;
      g.box(0.33,0.32,1.22,{...hearthStone,at:[0.85*Math.cos(a),1.94+0.85*Math.sin(a),-0.05],rot:[0,0,a-PI/2],bevel:0.018});
    }
    g.cylUp(0.47,1.39,0.82,4,{at:[0,2.62,-0.04],rot:[0,PI/4,0],color:0x676054,layer:T.BRICK,uvScale:0.8,col:'none'});
    g.box(0.76,4.0,0.76,{at:[0,5.38,-0.04],color:0x787162,layer:T.BRICK,uvScale:1,col:'none'});
    for(let i=0;i<29;i++){
      const a=i*2.39996, r=0.63*Math.sqrt((i+0.5)/29), hot=i%5===1;
      g.ico(0.12+(i%4)*0.018,1,{at:[r*Math.cos(a),1.27+0.12*(1-r),r*Math.sin(a)*0.78+0.09],
        scale:[1.2,0.72,1],color:hot?0xcc5726:i%3===0?0x653522:0x36312d,emit:hot?0.69:0,col:'none'});
    }
    // The stock rests in the coals with its cool end accessible from the apron.
    g.box(0.09,0.055,0.9,{at:[0.18,1.38,0.72],rot:[0,0.22,0],color:0x514c46,layer:T.METAL,col:'none'});
    g.pop();
    addLantern(c, g, -3.3, 1.6, zb + 1.0, 0xff8a3a);
    g.push().translate(-1.1, 0.12, zf - 1.0); anvil(g); g.pop();
    g.push().translate(2.5, 0.12, zb + 0.55); workbench(g, 2.6); g.pop();
    // tool wall
    g.box(3.6, 1.5, 0.08, { at: [2.4, 2.3, zb + 0.1], color: 0x9a6f44, layer: T.PLANKS, uvScale: 1.0, emit: 0.14, col: 'none' });
    // (three racks of spanners on pegs; without the kit, six stick tools)
    if (hasPiece('tool-rack')) for (let i = 0; i < 3; i++) piece(g, 'tool-rack', { at: [1.2 + i * 1.2, 1.72, zb + 0.14], scale: 1.05, tone: 0.94 + i * 0.05 });
    else for (let i = 0; i < 6; i++) {
      g.box(0.07, 0.6 + (i % 3) * 0.14, 0.05, { at: [1.0 + i * 0.55, 2.3, zb + 0.13], rot: [0, 0, (i % 2 ? 0.2 : -0.15)], color: i % 2 ? 0x9a6a3c : PAL.steel, layer: T.METAL, col: 'none' });
      g.box(0.24, 0.14, 0.07, { at: [1.0 + i * 0.55 + (i % 2 ? -0.06 : 0.05), 2.62 + (i % 3) * 0.07, zb + 0.13], color: i % 3 ? PAL.steel : PAL.orange, layer: T.METAL, col: 'none' });
    }
    // arc tank
    g.cylUp(0.5, 0.56, 0.3, 10, { at: [4.1, 0.12, zf - 0.9], color: PAL.slateDark, layer: T.METAL, col: true });
    g.cylUp(0.42, 0.42, 1.5, 10, { at: [4.1, 0.42, zf - 0.9], color: 0x8b7959, layer: T.BRASS, col: 'none' });
    g.cylUp(0.5, 0.5, 0.2, 10, { at: [4.1, 1.92, zf - 0.9], color: PAL.slateDark, layer: T.METAL, col: 'none' });
    for (const a of [0, 2.1, 4.2]) g.box(0.06, 1.5, 0.06, { at: [4.1 + Math.sin(a) * 0.46, 1.17, zf - 0.9 + Math.cos(a) * 0.46], color: BRASS, layer: T.BRASS, col: 'none' });
    g.tube([[4.1, 2.1, zf - 0.9], [4.1, 2.9, zf - 0.9], [3.6, 3.3, zf - 1.6], [3.0, 3.4, zb + 0.2]], 0.07, 6, { color: BRASS, layer: T.BRASS, col: 'none', div: 10 });
    addLantern(c, g, 4.1, 1.3, zf - 0.9);
    lanternBody(g, 1.0, h0 - 0.35, zf - 1.3, PAL.amber, 1.4);
    addLantern(c, g, 1.0, h0 - 0.8, zf - 1.3, PAL.amber);
    if (!travel.on) crate(g, 0.8, { x: -4.3, z: zf + 0.75, ry: 0.2 }); if (!travel.on) crate(g, 0.6, { x: -4.2, z: zf + 0.72, y: 0.8, ry: -0.3, alt: true });
    const p = wpos(g, -1.1, 0, zf - 1.95);
    npc(c, 'tinker', 'Tinker', p[0], p[2], PI, 'hammer');
  });
}

function tavern(c: Ctx) {
  const x = -61.75, w = 12.5, d = 11, z = FRONT + d / 2;
  placeHouse(c, x, z, PI, {
    w, d, floors: 3, base: 'stone', wall: 0xf4e6cf, roof: 'side', roofCol: 0xe0702a, dormers: 3, jetty: 0.5, balcony: true, sign: 'mug', signCol: PAL.orangeDeep, tiles: true,
    chimney: [4.2, -2.2], wins: 5, shutters: 0x466a78, flowers: true, door: { x: 0, double: true, color: 0x8a5a34 }, winsG: [-4.2, -2.4, 2.4, 4.2], lit: 0.9,
  }, (g) => {
    const zf = d / 2;
    // barrel tables and stools on the pavement
    for (const tx of [-3.6, 3.7]) {
      barrel(g, 0.95, { x: tx, z: zf + 1.15 });
      g.cyl(0.62, 0.62, 0.07, 12, { at: [tx, 1.1, zf + 1.15], color: 0xc49052, layer: T.PLANKS, uvScale: 1, col: 'none' });
      g.cylUp(0.09, 0.07, 0.2, 6, { at: [tx + 0.15, 1.13, zf + 1.1], color: 0xd9a441, layer: T.METAL, col: 'none' });
      g.cylUp(0.09, 0.07, 0.2, 6, { at: [tx - 0.2, 1.13, zf + 1.3], color: 0xd9a441, layer: T.METAL, col: 'none' });
      for (const s of [-1, 1]) g.cylUp(0.2, 0.17, 0.5, 8, { at: [tx + s * 0.95, 0, zf + 1.1], color: 0x8a5e36, layer: T.PLANKS, col: 'none' });
    }
    g.push().translate(-5.4, 0, zf + 0.5); barrel(g, 1); barrel(g, 1, { x: 0.3, z: 0.75 }); barrel(g, 0.9, { x: 0.15, z: 0.35, y: 1.08, col: false }); g.pop();
    // chalk board
    g.box(0.8, 1.1, 0.06, { at: [1.75, 0.62, zf + 0.45], rot: [-0.22, 0, 0], color: 0x2c3238, col: 'none' });
    g.box(0.9, 1.2, 0.04, { at: [1.75, 0.62, zf + 0.42], rot: [-0.22, 0, 0], color: 0x8a5a34, layer: T.PLANKS, col: 'none' });
    g.push().translate(1.75, 0.75, zf + 0.5).rotateX(-0.22); pixelIcon(g, 'mug', 0.07, { color: 0xfff1d6, depth: 0.02 }); g.pop();
    // string lights across the street to the quest hall
    stringLights(g, [-5.6, 5.7, zf + 0.6], [-5.6, 6.6, zf + FRONT * 2 + 0.4], 11, 1.0);
    stringLights(g, [5.6, 5.7, zf + 0.6], [5.6, 6.6, zf + FRONT * 2 + 0.4], 11, 1.0);
    stringLights(g, [-5.6, 5.7, zf + 0.6], [5.6, 6.6, zf + FRONT * 2 + 0.4], 13, 1.3);
  });
  npc(c, 'folk1', 'Innkeeper', x + 2.6, FRONT - 1.0, PI, 'sweep');
}

function questHall(c: Ctx) {
  const cx = -61.75;
  const g = c.chunks.solid(cx, -FRONT - 5);
  g.push().translate(cx, 0, -FRONT);
  for (const [x, y, z] of civicPorch(g, c.r)) addLantern(c, g, x, y, z);
  c.info.windows += 8;
  civicRoof(g);
  g.pop();
  npc(c, 'quest2', 'Yardmaster', cx + 4.6, -FRONT + 1.5, 0.2);
}

function clockTower(c: Ctx) {
  const tx = -72.5, g = c.chunks.solid(tx, 1), lg = c.chunks.leaf(tx, 1);
  g.push().translate(tx, 0, 0); lg.push().translate(tx, 0, 0);
  // base block with the street arch (profile in the z-y plane, 7 m thick along the street)
  const AW = either(3.25, 6.5), AS = 3.5, BH = either(7.2, 10.9), OW = AW + 3.25, o: Array<[number, number]> = [[-OW, -0.6], [-AW, -0.6], [-AW, AS]];
  for (let i = 1; i < 12; i++) { const a = PI - (i / 12) * PI; o.push([Math.cos(a) * AW, AS + Math.sin(a) * AW]); }
  o.push([AW, AS], [AW, -0.6], [OW, -0.6], [OW, BH], [-OW, BH]);
  g.push().rotateY(PI / 2);
  g.extrude(o, 7, { color: STONE, layer: T.BRICK, uvScale: 0.4, col: 'none' });
  // voussoirs
  for (const fz of [-3.56, 3.56]) for (let i = 0; i <= 12; i++) {
    const a = PI - (i / 12) * PI;
    g.box(either(0.55, 1.05), 0.78, 0.14, { at: [Math.cos(a) * (AW + 0.28), AS + Math.sin(a) * (AW + 0.28), fz], rot: [0, 0, a - PI / 2], color: i % 2 ? STONE_L : 0xe9e1d0, layer: T.BRICK, uvScale: 0.6, col: 'none' });
  }
  g.pop();
  for (const s of [-1, 1]) {
    g.colBox(7, BH + 0.6, OW - AW, { at: [0, BH / 2 - 0.3, s * (AW + (OW - AW) / 2)] });
    bbox(g, 7.5, 1.5, OW - AW + 0.3, { at: [0, 0.4, s * (AW + (OW - AW) / 2 + 0.12)], bevel: 0.1, color: STONE_D, layer: T.BRICK, uvScale: 0.4, col: 'none', grad: 0.75 });
    for (const sx of [-1, 1]) {
      g.box(0.36, BH, 0.7, { at: [sx * 3.5, BH / 2, s * (OW - .3)], color: STONE_L, layer: T.BRICK, uvScale: 0.5, col: 'none' });
      g.push().translate(sx * 3.52, 4.3, s * (OW - 1.6)).rotateY(sx * PI / 2);
      const lp = wallLantern(g, 0xffcf9d, 1.3);
      addLantern(c, g, lp[0], lp[1], lp[2]);
      g.pop();
    }
    // lean-to roofs over the wings
    slab(g, s > 0 ? [[-3.8, BH + 0.05, OW + .5], [3.8, BH + 0.05, OW + .5], [3.8, BH + 2.3, 3.4], [-3.8, BH + 2.3, 3.4]] : [[3.8, BH + 0.05, -OW - .5], [-3.8, BH + 0.05, -OW - .5], [-3.8, BH + 2.3, -3.4], [3.8, BH + 2.3, -3.4]],
      [0, -0.16, 0], { color: 0xd9641a, layer: T.ROOF, uvScale: 0.42 }, { color: TIMBER });
  }
  g.colBox(7, 1.5, AW * 2, { at: [0, BH - 0.75 + 0.3, 0] });
  // crest + name over the arch, both sides
  for (const sx of [-1, 1]) {
    g.push().translate(sx * 3.56, BH + 1.25, 0).rotateY(sx * PI / 2);
    bbox(g, 5.4, 1.1, 0.16, { at: [0, 0, 0], bevel: 0.04, color: PAL.slateDeep, layer: T.PANEL, uvScale: 0.3, col: 'none' });
    g.translate(0, 0, 0.1); pixelText(g, 'BRASSWICK', 0.125, { color: PAL.amber, emit: 0.9, depth: 0.04 });
    g.pop();
  }
  lanternBody(g, 0, AS + AW - 0.1, 0, 0xffcf9d, 2.0);
  addLantern(c, g, 0, AS + AW - 0.7, 0);
  // shaft
  const S1 = BH, S2 = 14.4;
  g.box(7, S2 - S1, 7, { at: [0, (S1 + S2) / 2, 0], color: 0xb4afa3, layer: T.BRICK, uvScale: 0.4, col: 'none' });
  g.colBox(7, S2 + .6 - S1, 7, { at: [0, (S1 + S2 + .6) / 2, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(0.75, S2 - S1, 0.75, { at: [sx * 3.2, (S1 + S2) / 2, sz * 3.2], color: STONE_L, layer: T.BRICK, uvScale: 0.6, col: 'none' });
  for (let i = 0; i < 4; i++) {
    g.push().rotateY(i * PI / 2).translate(0, 11.6, 3.5);
    if (!travel.on || i % 2 === 0) windowUnit(g, 1.0, 2.4, { lit: true, frame: 0x4a4038 });
    g.pop(); c.info.windows++;
  }
  bbox(g, 8.0, 0.6, 8.0, { at: [0, S2 + 0.3, 0], bevel: 0.1, color: STONE_L, layer: T.BRICK, uvScale: 0.5, col: 'none' });
  for (let i = 0; i < 4; i++) for (const k of [-2.6, -0.9, 0.9, 2.6]) g.box(0.4, 0.5, 0.45, { at: [Math.sin(i * PI / 2) * 3.62 + Math.cos(i * PI / 2) * k, S2 - 0.2, Math.cos(i * PI / 2) * 3.62 - Math.sin(i * PI / 2) * k], rot: [0, i * PI / 2, 0], color: STONE_D, layer: T.BRICK, col: 'none' });
  clockHouse(g);
  for (const side of [-1, 1]) addLantern(c, g, side * 1.58, 25.00, side * 1.32, 0xffc591);
  bbox(g, 8.0, 0.5, 8.0, { at: [0, CLOCK_EAVES + .25, 0], bevel: .10, color: STONE_L, layer: T.FREESTONE, uvScale: .74, col: true });
  // spire
  const R0 = CLOCK_EAVES + .5, RH = 7.4;
  g.push().translate(0, R0, 0);
  // Eight bays of folded copper over a deep eave. The concave spire and its
  // corner pinnacles give the clock a distinct outline from every street.
  const courses = [[0,4.53],[0.26,4.68],[0.48,4.45],[1.05,3.55],[2.0,2.56],[3.25,1.64],[4.7,0.87],[6.4,0.36],[7.35,0.10]];
  for (let j=1; j<courses.length; j++) {
    const [lo,r0]=courses[j-1], [hi,r1]=courses[j];
    g.cylUp(r1,r0,hi-lo,8,{at:[0,lo,0],rot:[0,PI/8,0],color:0x66716d,layer:T.METAL,uvScale:0.42,col:'none'});
    for (let k=0;k<8;k++) {
      const a=PI/8+k*PI/4;
      g.tube([[Math.cos(a)*r0,lo,Math.sin(a)*r0],[Math.cos(a)*r1,hi,Math.sin(a)*r1]],
        0.044,5,{color:0x9c9075,layer:T.BRASS,col:'none'});
    }
  }
  for (const sx of [-1,1]) for (const sz of [-1,1]) {
    const px=sx*3.28, pz=sz*3.28;
    g.cylUp(0.39,0.55,2.0,8,{at:[px,0,pz],color:STONE_L,layer:T.BRICK,col:'none'});
    g.cylUp(0.02,0.51,2.0,8,{at:[px,2.0,pz],color:0x55615e,layer:T.METAL,col:'none'});
  }
  g.cylUp(0.07, 0.16, 3.2, 6, { at: [0, RH - 0.2, 0], color: IRON, layer: T.METAL, col: 'none' });
  g.ico(0.3, 1, { at: [0, RH + 0.5, 0], color: BRASS, layer: T.BRASS, col: 'none' });
  g.ico(0.36, 1, { at: [0, RH + 1.6, 0], color: 0x8b7959, layer: T.BRASS, col: 'none' });
  g.box(1.5, 0.08, 0.08, { at: [0, RH + 2.4, 0], color: BRASS, layer: T.BRASS, col: 'none' });
  g.cone(0.16, 0.4, 4, { at: [0.85, RH + 2.4, 0], rot: [0, 0, -PI / 2], color: BRASS, layer: T.BRASS, col: 'none' });
  g.pop();
  addLantern(c, g, 0, R0 + RH + 1.6, 0);
  lg.push().translate(0, R0 + RH + 2.9, 0); cloth(lg, 2.6, 1.3, PAL.orange, 'flag', 0.6, 0xac9c79); lg.pop();
  // banners flanking the arch
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    lg.push().translate(sx * 3.6, 6.6, sz * (OW - 1.5)).rotateY(sx * PI / 2); cloth(lg, 3.4, 1.2, PAL.orange, 'banner', 0.12, 0xb7ab88); lg.pop();
  }
  g.pop(); lg.pop();
}

function stable(c: Ctx) {
  const x = -95.25, z = 31, w = 16, d = 10.5;
  placeHouse(c, x, z, PI / 2, {
    w, d, floors: 1, h0: 3.5, base: 'planks', roof: 'side', roofCol: 0xc8551c, roofH: 3.9, open: 3.4, door: null, sign: 'shoe', signCol: PAL.teal, sideWins: false,
  }, (g) => {
    const zf = d / 2, zb = zf - 3.4;
    for (let i = 0; i < 5; i++) {
      const px = -w / 2 + 0.2 + (i / 4) * (w - 0.4);
      g.box(0.14, 1.6, 3.0, { at: [px, 0.9, zf - 1.75], color: 0x8a5e36, layer: T.PLANKS, uvScale: 0.6, col: i > 0 && i < 4 });
      if (i < 4) {
        const bx = px + (w - 0.4) / 8;
        // half door, feed, bedding
        if (i % 2 === 0) {
          g.box(3.4, 1.15, 0.1, { at: [bx, 0.75, zf - 0.2], color: 0xa9753f, layer: T.PLANKS, uvScale: 0.6, col: true });
          g.box(3.5, 0.1, 0.14, { at: [bx, 1.36, zf - 0.2], color: IRON, layer: T.METAL, col: 'none' });
          g.box(0.1, 3.6, 0.06, { at: [bx, 0.75, zf - 0.13], rot: [0, 0, 1.25], color: 0x8a5e36, layer: T.PLANKS, col: 'none' });
        }
        g.box(3.6, 0.1, 2.8, { at: [bx, 0.17, zf - 1.8], color: 0xdcb75a, layer: T.CANVAS, uvScale: 2.6, col: 'none' });
        if (i === 1) { hayBale(g, { x: bx - 0.7, z: zb + 0.7, y: 0.12 }); hayBale(g, { x: bx + 0.75, z: zb + 0.6, y: 0.12, ry: 0.3 }); hayBale(g, { x: bx, z: zb + 0.65, y: 0.87, ry: 0.1 }); }
        if (i === 3) { g.box(1.4, 0.5, 0.5, { at: [bx, 1.0, zb + 0.4], color: 0x8a5e36, layer: T.PLANKS, col: 'none' }); sack(g, 1, { x: bx - 1.0, z: zb + 0.6, y: 0.12 }); }
      }
    }
    for (const lx of [-4, 4]) { lanternBody(g, lx, 3.3, zf - 0.5, PAL.amber, 1.3); addLantern(c, g, lx, 2.9, zf - 0.5, PAL.amber); }
    // hayloft hatch with a hoist beam
    g.box(2.6, 1.9, 1.6, { at: [0, 3.5 + 1.2, zf - 1.5], color: 0xa9753f, layer: T.PLANKS, uvScale: 0.5, col: 'none' });
    g.push().translate(0, 3.5 + 0.95, zf - 0.7); doorUnit(g, 1.5, 1.6, { color: 0x8a5a34, double: true, step: false }); g.pop();
    g.push().translate(0, 3.5 + 2.15, zf - 1.5); gableRoof(g, 2.6, 2.0, 1.0, { color: 0xc8551c, gable: { color: 0xa9753f, layer: T.PLANKS }, ov: 0.25, ovG: 0.3 }); g.pop();
    g.box(0.16, 0.16, 1.7, { at: [0, 3.5 + 2.9, zf + 0.1], color: TIMBER, layer: T.PLANKS, col: 'none' });
    g.box(0.03, 1.3, 0.03, { at: [0, 3.5 + 2.2, zf + 0.8], color: 0x2a2a2e, col: 'none' });
    hayBale(g, { x: 0, z: zf + 0.8, y: 3.5 + 0.85 });
  });
  // yard
  const g = c.chunks.solid(-84, 30);
  g.at(-88.6, 0, 25.4, PI / 2, () => trough(g, 2.4));
  g.at(-89.3, 0, 38.9, 0, () => { hayBale(g); hayBale(g, { x: 1.4, ry: 0.2 }); hayBale(g, { x: 0.7, y: 0.75, ry: -0.1 }); });
  g.at(-78.6, 0, 37.2, 0.5, () => cart(g, c.r, { load: 'hay' }));
  g.at(-77.2, 0, 24.3, 0, () => { barrel(g); barrel(g, 0.9, { x: 0.9, z: 0.3 }); sack(g, 1, { x: 0.3, z: 1.1 }); });
  g.at(-89.6, 0, 21.9, 0, () => fence(g, 5.0));
  g.at(-81.4, 0, 21.9, 0, () => fence(g, 5.4));
  g.at(-76, 0, 21.9, -PI / 2, () => fence(g, 18.6));
  // hitching rail
  lamp(c, -80.4, 23.2, PI);
  npc(c, 'stable', 'Stablemaster', -85.6, 31.5, look(-85.6, 31.5, -80, 26));
  npc(c, 'folk13', 'Stablehand', -87.2, 37.6, 0.4, 'carry');
}

function zipline(c: Ctx) {
  const x = -34, z = -16, Y = 3.0, g = c.chunks.solid(x, z), lg = c.chunks.leaf(x, z), wood = 0xa9753f;
  g.push().translate(x, 0, z); lg.push().translate(x, 0, z);
  const lantern = marketLanding(g, lg, Y);
  addLantern(c, g, ...lantern);
  // stair down the west side
  const n = 15, run = 4.6, rise = Y / n, tread = run / n, th = Math.atan2(Y, run), len = Math.hypot(Y, run), sw = 1.7;
  for (let i = 0; i < n; i++) g.box(tread + 0.06, 0.07, sw, { at: [-2.15 - (i + 0.5) * tread, Y - i * rise - 0.035, 0], color: 0xc49052, layer: T.PLANKS, uvScale: 0.6, col: i === 0 });
  for (const sz of [-1, 1]) {
    g.box(len, 0.3, 0.1, { at: [-2.15 - run / 2, Y / 2 - 0.05, sz * (sw / 2)], rot: [0, 0, th], color: TIMBER, layer: T.PLANKS, uvScale: 0.3, col: 'none' });
    g.box(len, 0.09, 0.09, { at: [-2.15 - run / 2, Y / 2 + 1.05, sz * (sw / 2)], rot: [0, 0, th], color: wood, layer: T.PLANKS, uvScale: 0.3, col: 'none' });
    for (let i = 0; i <= 3; i++) { const t = i / 3; g.box(0.1, 1.1, 0.1, { at: [-2.15 - t * run, Y - t * Y + 0.5, sz * (sw / 2)], color: wood, layer: T.PLANKS, col: 'none' }); }
  }
  // The top face passes through the centres of the nosings and ends flush
  // with the first tread. A projecting upper end catches a descending capsule.
  g.colBox(len, 0.3, sw, { at: [-2.15 - (run + tread) / 2 + 0.15 * Math.sin(th), Y / 2 - 0.15 * Math.cos(th), 0], rot: [0, 0, th] });
  g.push().translate(-7.4, 0, 1.5).rotateY(-PI / 2 + 0.3); signPost(g, 'ZIPLINE', { cell: 0.06, h: 2.0 }); g.pop();
  g.pop(); lg.pop();
  c.info.ziplineLanding = { x, y: Y, z };
}

function board(c: Ctx) {
  const x = either(-9.6, -4.6), z = either(-13.4, -16.4), yaw = look(x, z, TOWN.plazaX, 0), g = c.chunks.solid(x, z);
  g.push().translate(x, 0, z).rotateY(yaw);
  for (const s of [-1, 1]) {
    g.box(0.3, 3.9, 0.3, { at: [s * 2.3, 1.95, 0], color: TIMBER, layer: T.PLANKS, uvScale: 0.3, col: true });
    bbox(g, 0.6, 0.6, 0.6, { at: [s * 2.3, 0.3, 0], bevel: 0.06, color: STONE, layer: T.BRICK, uvScale: 0.6, col: 'none' });
    g.push().translate(s * 2.3, 3.0, 0.16);
    const lp = wallLantern(g, 0xffcf9d, 1.0);
    addLantern(c, g, lp[0], lp[1], lp[2]);
    g.pop();
  }
  g.box(4.3, 2.3, 0.14, { at: [0, 1.95, 0], color: 0x8a5e36, layer: T.PLANKS, uvScale: 0.6, col: true });
  g.box(4.5, 0.14, 0.2, { at: [0, 0.78, 0], color: TIMBER, layer: T.PLANKS, uvScale: 0.3, col: 'none' });
  g.box(4.5, 0.56, 0.18, { at: [0, 3.36, 0.02], color: PAL.slateDeep, col: 'none' });
  g.push().translate(0, 3.34, 0.12); pixelText(g, 'CONTRACTS', 0.085, { color: PAL.amber, emit: 0.9, depth: 0.03 }); g.pop();
  g.push().translate(0, 3.8, 0).rotateY(PI / 2); gableRoof(g, 1.0, 5.3, 0.5, { color: 0xd9641a, ov: 0.08, ovG: 0.1, thick: 0.1 }); g.pop();
  // contracts: parchment sheets with a mark and a wax seal
  const papers: Array<[number, number, number, string, number]> = [[-1.6, 2.4, 0.06, 'skull', 0xf3e3c8], [-0.55, 2.55, -0.05, 'bolt', 0xe8d3a8], [0.5, 2.45, 0.04, 'skull', 0xf3e3c8], [1.55, 2.5, -0.07, 'crate', 0xead9b4],
    [-1.25, 1.45, -0.04, 'bolt', 0xead9b4], [-0.1, 1.5, 0.07, 'crate', 0xf3e3c8], [1.15, 1.42, 0.02, 'skull', 0xffd9a0]];
  for (const [px, py, rz, icon, col] of papers) {
    g.push().translate(px, py, 0.08).rotateZ(rz);
    g.box(0.78, 0.92, 0.02, { color: col, layer: T.CANVAS, uvScale: 3, col: 'none' });
    g.translate(0, 0.1, 0.012); pixelIcon(g, icon, 0.065, { color: 0x3a2a1c, depth: 0.012 });
    g.box(0.5, 0.04, 0.012, { at: [0, -0.36, 0.004], color: 0x3a2a1c, col: 'none' });
    g.cyl(0.07, 0.07, 0.03, 8, { at: [0.26, -0.44, 0.01], rot: [PI / 2, 0, 0], color: PAL.red, col: 'none' });
    g.ico(0.035, 0, { at: [0, 0.34, 0.01], color: BRASS, layer: T.BRASS, flat: true, col: 'none' });
    g.pop();
  }
  // the elite contract glows
  g.box(0.9, 1.04, 0.015, { at: [1.15, 1.42, 0.072], rot: [0, 0, 0.02], color: BRASS, layer: T.BRASS, col: 'none' });
  g.pop();
  c.info.board = { x: x + Math.sin(yaw) * 0.4, y: 1.95, z: z + Math.cos(yaw) * 0.4, yaw };
}

function trophyWall(c: Ctx) {
  const x = either(-9.6, -4.6), z = either(13.4, 16.4), yaw = look(x, z, TOWN.plazaX, 0), g = c.chunks.solid(x, z), W = 9.4, H = 4.7;
  g.push().translate(x, 0, z).rotateY(yaw);
  bbox(g, W + 0.6, 0.9, 1.5, { at: [0, 0.45, 0], bevel: 0.08, color: STONE_D, layer: T.BRICK, uvScale: 0.42, col: true, grad: 0.8 });
  g.box(W, H, 0.9, { at: [0, H / 2, 0], color: STONE, layer: T.BRICK, uvScale: 0.42, col: true });
  for (const s of [-1, 1]) {
    bbox(g, 1.1, H + 0.7, 1.2, { at: [s * (W / 2 - 0.1), (H + 0.7) / 2, 0], bevel: 0.07, color: STONE_L, layer: T.BRICK, uvScale: 0.5, col: true });
    // brazier
    g.cylUp(0.2, 0.3, 0.3, 8, { at: [s * (W / 2 - 0.1), H + 0.7, 0], color: IRON, layer: T.METAL, col: 'none' });
    g.cylUp(0.5, 0.26, 0.4, 8, { at: [s * (W / 2 - 0.1), H + 1.0, 0], color: IRON, layer: T.METAL, col: 'none' });
    g.ico(0.36, 1, { at: [s * (W / 2 - 0.1), H + 1.62, 0], scale: [1, 1.5, 1], lump: 0.2, seed: 2, color: 0x8b7959, layer: T.BRASS, col: 'none' });
    addLantern(c, g, s * (W / 2 - 0.1), H + 1.6, 0);
  }
  g.push().translate(0, H, 0).rotateY(PI / 2); gableRoof(g, 1.6, W - 1.2, 0.8, { color: 0xd9641a, ov: 0.15, ovG: 0, thick: 0.12, gable: null }); g.pop();
  // display field
  g.box(W - 1.6, 3.5, 0.1, { at: [0, 2.55, 0.5], color: 0x2e5863, layer: T.CANVAS, uvScale: 2.4, col: 'none' });
  g.box(W - 1.4, 0.16, 0.16, { at: [0, 4.35, 0.52], color: BRASS, layer: T.BRASS, col: 'none' });
  g.box(W - 1.4, 0.16, 0.16, { at: [0, 0.78, 0.52], color: BRASS, layer: T.BRASS, col: 'none' });
  for (let r = 0; r < 2; r++) for (let i = 0; i < 5; i++) {
    const px = (i - 2) * 1.5, py = 1.75 + r * 1.55;
    g.cyl(0.42, 0.42, 0.06, 10, { at: [px, py, 0.57], rot: [PI / 2, 0, 0], color: 0xc9a06a, layer: T.PLANKS, uvScale: 2.6, col: 'none' });
    g.torus(0.42, 0.045, 4, 12, { at: [px, py, 0.6], color: BRASS, layer: T.BRASS, col: 'none' });
    g.box(0.08, 0.12, 0.08, { at: [px, py + 0.1, 0.62], color: IRON, layer: T.METAL, col: 'none' });
    g.box(0.5, 0.13, 0.03, { at: [px, py - 0.58, 0.57], color: BRASS, layer: T.BRASS, col: 'none' });
  }
  g.push().translate(0, H + 0.2, 0.5); gear(g, 0.95, 12, 0.18, BRASS); g.translate(0, 0, 0.14); pixelIcon(g, 'sword', 0.11, { color: 0xfff1d6, emit: 0.4, depth: 0.04 }); g.pop();
  g.push().translate(0, 4.02, 0.56); pixelText(g, 'YARD TROPHIES', 0.06, { color: BRASS, emit: 0.3, depth: 0.03 }); g.pop();
  g.pop();
  c.info.trophyWall = { x: x + Math.sin(yaw) * 0.6, y: 2.5, z: z + Math.cos(yaw) * 0.6, yaw, w: W - 1.8, h: 3.2 };
}

function buildings(c: Ctx) {
  weaponsShop(c); tinkerShop(c); tavern(c); questHall(c); clockTower(c); stable(c);
  const teal = 0x2b7f8c, slateRoof = 0x56707c;
  // main street, west of the clock tower
  placeHouse(c, -82, -FRONT - 4.5, 0, { w: 8, d: 9, floors: 2, roof: 'front', jetty: 0.45, door: { x: -1.7 }, shutters: teal, flowers: true, chimney: [2.4, -2] });
  placeHouse(c, -92, -FRONT - 5, 0, { w: 8.5, d: 10, floors: 3, roof: 'side', dormers: 2, jetty: 0.4, door: { x: 1.9 }, shutters: 0xb84a20, base: 'brick', chimney: [-2.8, -2.5] });
  placeHouse(c, -82, FRONT + 4.5, PI, { w: 8, d: 9, floors: 3, roof: 'front', jetty: 0.5, door: { x: 1.9 }, awning: 0xf3e3c8, sign: 'crate', signCol: PAL.teal, flowers: true, winsG: [-1.6], hu: 2.6 });
  placeHouse(c, -92, FRONT + 5, PI, { w: 8.5, d: 10, floors: 2, roof: 'hip', door: { x: -1.8 }, shutters: 0x466a78, chimney: [2.6, 1], base: 'plaster', roofCol: 0xc8551c });
  placeHouse(c, -99.4, either(12.6, 15.2), PI / 2, { w: 4.8, d: 4.6, floors: 1, base: 'stone', roof: 'hip', door: { x: 0 }, winsG: [], sideWins: false, roofCol: slateRoof, roofH: 2.4 });
  // back row north
  placeHouse(c, -55.5, -26, 0, { w: 9, d: 9, floors: 2, roof: 'side', dormers: 1, door: { x: 2 }, shutters: 0xb84a20, chimney: [-3, -2], flowers: true });
  placeHouse(c, -66.5, -26.5, 0, { w: 9, d: 10, floors: 2, roof: 'front', jetty: 0.4, door: { x: -2 }, shutters: teal, base: 'brick' });
  placeHouse(c, -77.5, -26, 0, { w: 9, d: 9, floors: 3, roof: 'hip', door: { x: 2 }, chimney: [3, -2], roofCol: slateRoof, jetty: 0.35 });
  placeHouse(c, -88.5, -26.5, 0, { w: 9, d: 10, floors: 2, roof: 'side', dormers: 2, door: { x: -2 }, shutters: 0x466a78, flowers: true, base: 'plaster' });
  // back row south
  placeHouse(c, -56, 26, PI, { w: 9, d: 9, floors: 2, roof: 'front', jetty: 0.45, door: { x: 2 }, shutters: 0xb84a20, chimney: [-2.6, 2] });
  placeHouse(c, -67, 26.5, PI, { w: 9, d: 10, floors: 3, roof: 'side', dormers: 2, door: { x: -2 }, shutters: teal, flowers: true, jetty: 0.4, base: 'brick' });
  // wardens' barracks (north-east) and the supply depot (south-east)
  placeHouse(c, -8.5, -28, 0, {
    w: 13, d: 12, floors: 2, h0: 3.5, base: 'stone', wall: 0xe6d8c0, roof: 'hip', roofCol: slateRoof, door: { x: 0, double: true, color: 0x466a78 }, wins: 4, shutters: teal,
    sign: 'bolt', signCol: PAL.slate, chimney: [4.2, -2.5], winsG: [-4.4, 4.4],
  }, (g, lg) => {
    const zf = 6;
    // weapon rack and a practice dummy out front
    g.box(2.4, 0.1, 0.1, { at: [-4.4, 1.3, zf + 0.5], color: TIMBER, layer: T.PLANKS, col: 'none' });
    for (const s of [-1, 1]) g.box(0.1, 1.4, 0.4, { at: [-4.4 + s * 1.15, 0.7, zf + 0.5], color: TIMBER, layer: T.PLANKS, col: 'none' });
    for (let i = 0; i < 4; i++) g.cyl(0.03, 0.03, 2.1, 5, { at: [-5.2 + i * 0.55, 1.1, zf + 0.42], rot: [-0.14, 0, 0], color: i % 2 ? 0x9a6a3c : PAL.steel, col: 'none' });
    g.colBox(2.5, 1.4, 0.5, { at: [-4.4, 0.7, zf + 0.5] });
    for (const s of [-1, 1]) {
      g.box(0.07, 0.07, 1.2, { at: [s * 2.2, 5.6, zf + 0.6], color: IRON, layer: T.METAL, col: 'none' });
      lg.push().translate(s * 2.2, 5.56, zf + 1.1); cloth(lg, 2.6, 1.0, s > 0 ? PAL.orange : PAL.teal, 'banner', 0.14, s > 0 ? 0xb7ab88 : PAL.orange); lg.pop();
    }
  });
  placeHouse(c, -8.5, 27.2, PI, {
    w: 13, d: 11, floors: 1, h0: 5.0, base: 'brick', roof: 'side', roofCol: slateRoof, roofH: 3.3, door: { x: -2.4, w: 3.6, double: true, color: 0x466a78 }, winsG: [3.6], sign: 'crate', signCol: PAL.orange,
  }, (g) => {
    const zf = 5.5;
    g.box(13.06, 0.9, 0.08, { at: [0, 1.0, zf + 0.02], color: PAL.orange, layer: T.STRIPE, uvScale: 0.5, col: 'none' });
    // hoist
    g.box(0.24, 0.24, 2.4, { at: [-2.4, 4.6, zf + 0.9], color: PAL.slate, layer: T.METAL, col: 'none' });
    g.box(0.14, 1.4, 0.14, { at: [-2.4, 4.0, zf + 0.5], rot: [0.75, 0, 0], color: PAL.slate, layer: T.METAL, col: 'none' });
    g.box(0.03, 1.5, 0.03, { at: [-2.4, 3.8, zf + 1.9], color: 0x2a2a2e, col: 'none' });
    crate(g, 0.9, { x: -2.4, z: zf + 1.9, y: 2.15, ry: 0.4, col: false });
    g.push().translate(3.6, 3.5, zf + 0.06); pixelText(g, 'DEPOT 7', 0.11, { color: 0xfff1d6, depth: 0.03 }); g.pop();
    g.push().translate(4.8, 0, zf + 1.3); crateStack(g, c.r, 5, { stripe: true }); g.pop();
    g.push().translate(1.6, 0, zf + 0.8); barrel(g, 1, { color: PAL.teal }); barrel(g, 1, { x: 0.9, z: 0.1, color: PAL.orangeDeep }); g.pop();
  });
}

// =============================================================================================
// Market square, well court and street dressing
// =============================================================================================
function market(c: Ctx) {
  const stalls: Array<[number, number, number, number, 'fruit' | 'parts' | 'cloth' | 'bread', string]> = [
    [-44.6, -35.7, 0, PAL.orange, 'fruit', 'folk11'], [-39.0, -35.7, 0, PAL.teal, 'parts', 'folk12'], [-33.2, -35.7, 0, 0xf3e3c8, 'bread', ''],
    [-46.7, -27.6, PI / 2, PAL.rust, 'cloth', ''], [-30.4, -29.4, -PI / 2, PAL.orangeLight, 'fruit', ''],
  ];
  for (const [x, z, ry, col, goods, who] of stalls) {
    const g = c.chunks.solid(x, z);
    g.at(x, 0, z, ry, () => marketStall(g, c.r, col, goods));
    if (who) { const p = toWorld(x, z, ry, 0, -0.42); npc(c, who, 'Vendor', p[0], p[1], ry); }
  }
  const g = c.chunks.solid(-40, -29);
  g.at(-43.6, 0, -28.2, 0, () => { g.cylUp(1.5, 1.35, 0.6, 12, { color: STONE_L, layer: T.BRICK, uvScale: 0.6, col: true, grad: 0.75 }); g.cyl(1.38, 1.38, 0.05, 12, { at: [0, 0.6, 0], color: 0x6a4a34, layer: T.DIRT, col: 'none' }); });
  g.at(-36.4, 0, -23.4, 0.5, () => cart(g, c.r, { load: 'sacks' }));
  g.at(-47.2, 0, -33.0, 0, () => crateStack(g, c.r, 4));
  g.at(-29.6, 0, -36.9, 0, () => { barrel(g); barrel(g, 0.9, { x: -0.9, z: 0.2 }); sack(g, 1, { x: -0.4, z: 0.95 }); });
  g.at(-41.8, 0, -36.6, 0, () => { sack(g, 1); sack(g, 0.9, { x: 0.6, z: 0.3, color: 0xcdb58a }); });
  // lantern poles with string lights along the west side
  const poles: Array<[number, number]> = [[-48.0, -21.6], [-48.0, -37.9], [-43.6, -28.2]];
  for (const [px, pz] of poles.slice(0, 2)) {
    g.cylUp(0.08, 0.12, 5.2, 6, { at: [px, 0, pz], color: TIMBER, layer: T.PLANKS, uvScale: 0.3, col: 'none' });
    g.colCyl(0.14, 5, { at: [px, 2.5, pz] });
  }
  stringLights(g, [-48, 5.1, -21.6], [-48, 5.1, -37.9], 13, 0.9);
  stringLights(g, [-48, 5.1, -21.6], [-43.6, 5.4, -28.2], 7, 0.5);
  stringLights(g, [-48, 5.1, -37.9], [-43.6, 5.4, -28.2], 8, 0.5);
  tree(c, -43.6, -28.2, 0.85, 'ember', 0.5);
  lamp(c, -29.6, -22.0, PI);
  lamp(c, -37.0, -37.6, -PI / 2);
  npc(c, 'folk3', 'Townsfolk', -38.6, -30.6, look(-38.6, -30.6, -37.4, -31.4), 'talk');
  npc(c, 'folk4', 'Townsfolk', -37.4, -31.4, look(-37.4, -31.4, -38.6, -30.6), 'talk');
}

function wellCourt(c: Ctx) {
  const g = c.chunks.solid(-38, 30);
  g.at(-38.4, 0, 29.6, 0.4, () => well(g));
  g.at(-44.2, 0, 34.2, 0, () => { g.cylUp(1.7, 1.5, 0.6, 12, { color: STONE_L, layer: T.BRICK, uvScale: 0.6, col: true, grad: 0.75 }); g.cyl(1.55, 1.55, 0.05, 12, { at: [0, 0.6, 0], color: 0x6a4a34, layer: T.DIRT, col: 'none' }); });
  g.at(-33.6, 0, 36.6, PI, () => bench(g, 2.4));
  g.at(-46.9, 0, 27.0, PI / 2, () => bench(g, 2.4));
  g.at(-30.4, 0, 24.2, 0, () => planter(g, c.r, 2.4, 0.8));
  g.at(-30.4, 0, 33.0, PI / 2, () => planter(g, c.r, 2.6, 0.8, { tall: true }));
  g.at(-40.5, 0, 37.6, 0, () => planter(g, c.r, 3.0, 0.8));
  g.at(-47.0, 0, 22.4, 0, () => { barrel(g); crate(g, 0.8, { x: 1.0, z: 0.1, ry: 0.3 }); });
  tree(c, -44.2, 34.2, 1.05, 'ember', 0.5);
  tree(c, -31.0, 37.4, 0.8, 'poplar');
  tree(c, -47.0, 37.2, 0.75, 'poplar');
  const lg = c.chunks.leaf(-38, 30);
  for (const [bx, bz] of [[-35.2, 26.4], [-41.9, 24.0], [-36.6, 33.4]] as Array<[number, number]>) lg.at(bx, 0, bz, 0, () => bush(lg, c.r, 0.7));
  lamp(c, -29.8, 21.9, PI);
  lamp(c, -41.2, 22.0, 0);
  npc(c, 'folk8', 'Townsfolk', -33.6, 36.1, PI, 'sit');
  npc(c, 'folk9', 'Townsfolk', -40.6, 31.6, look(-40.6, 31.6, -38.4, 29.6), 'stand');
}

function dressing(c: Ctx) {
  const r = c.r;
  // street lamps down the main street (on the pavement, away from doors)
  for (const [x, s] of [[-41.5, -1], [-54.6, 1], [-54.6, -1], [-67.2, 1], [-67.2, -1], [-78.0, 1], [-78.0, -1], [-87.3, 1], [-87.3, -1], [-97.2, -1], [-96.8, 1]] as Array<[number, number]>)
    lamp(c, x, s * (ROADW + 0.75), s > 0 ? PI / 2 : -PI / 2);
  // north / south streets and the East Gate approach
  for (const z of [-21, -31, 21, 31]) for (const s of [-1, 1]) lamp(c, TOWN.plazaX + s * (STREET + .9), z, s > 0 ? PI : 0);
  lamp(c, -3.2, either(-6.3, -9.4), -PI / 2, true, 4.4); lamp(c, -3.2, either(6.3, 9.4), PI / 2, true, 4.4);

  const put = (x: number, z: number, ry: number, f: (g: Geo) => void) => { const g = c.chunks.solid(x, z); g.at(x, 0, z, ry, () => f(g)); };
  // East Gate yard
  put(-0.2, -8.2, 0.2, (g) => crateStack(g, r, 5, { stripe: true }));
  // a clear lane between these and the gate tower's footing (its face is at x 1.5): with a hand's gap
  // the hero walked into the pocket on the way to the gate and could not leave it southward
  put(-0.6, either(8.0, 9.6), 0, (g) => { barrel(g, 1, { color: PAL.orangeDeep }); barrel(g, 1, { x: -0.95, z: 0.2, color: PAL.teal }); barrel(g, 0.9, { x: -0.4, z: 1.0 }); });
  if (!travel.on) put(-13.8, 18.4, -0.4, (g) => cart(g, r, { load: 'crates' }));
  if (!travel.on) put(-15.6, -20.2, 0, (g) => planter(g, r, 2.6, 0.8));
  put(-1.6, -19.6, 0, (g) => planter(g, r, 2.6, 0.8, { tall: true }));
  if (!travel.on) put(-16.4, 19.8, 0, (g) => bench(g, 2.2));
  // alleys and corners
  put(-54.3, -9.4, 0, (g) => { barrel(g); barrel(g, 0.9, { z: 0.9 }); });
  put(-54.3, 12.5, 0, (g) => crateStack(g, r, 3));
  put(-41.8, -8.6, 0.3, (g) => { crate(g, 0.9); crate(g, 0.7, { x: 0.2, y: 0.9, ry: 0.5, alt: true }); sack(g, 1, { x: 1.0, z: 0.3 }); });
  put(-41.6, 13.4, 0, (g) => { barrel(g, 1, { lying: true }); barrel(g, 1, { x: 0.3, z: 1.2 }); g.push().translate(-0.9, 0, -0.9); ladderProp(g, 3.2); g.pop(); });
  put(-77.0, -14.6, 0, (g) => { barrel(g); crate(g, 0.8, { x: 0.2, z: -1.0, ry: 0.4 }); });
  put(-76.9, 14.4, 0.2, (g) => crateStack(g, r, 3));
  put(-100.6, either(5.8, 9.2), 0, (g) => { crateStack(g, r, 4); });
  put(-100.4, either(-6.6, -9.4), 0, (g) => { barrel(g); barrel(g, 0.9, { x: 0.2, z: -0.9 }); sack(g, 1, { x: 1.0, z: -0.3 }); });
  put(-61.0, -20.5, PI / 2 + 0.06, (g) => cart(g, r, { load: 'crates' }));
  put(-72.6, -20.4, 0, (g) => { hayBale(g); barrel(g, 1, { x: 1.4 }); });
  put(-83.2, -19.2, 0, (g) => bench(g, 2));
  put(-61.6, 19.6, 0, (g) => { crate(g, 1); crate(g, 0.8, { x: 1.1, ry: 0.3, alt: true }); barrel(g, 1, { x: -1.1 }); });
  put(-50.5, 19.6, 0, (g) => planter(g, r, 2.2, 0.8));
  put(-97.6, -33.5, 0, (g) => crateStack(g, r, 6, { stripe: true }));
  put(-98.4, -25.6, 0.3, (g) => cart(g, r, { load: 'sacks' }));
  // pavement planters and benches on the main street
  put(-88.6, FRONT - 0.55, 0, (g) => planter(g, r, 1.8, 0.6));
  put(-85.4, -FRONT + 0.55, 0, (g) => planter(g, r, 1.8, 0.6));
  put(-95.2, -FRONT + 0.75, 0, (g) => bench(g, 2));
  put(-79.2, FRONT - 0.7, PI, (g) => bench(g, 2));
  // gardens behind the north row
  for (const [x, s] of [[-55.5, 0.7], [-66.5, 0.65], [-77.5, 0.75], [-88.5, 0.7]] as Array<[number, number]>) {
    tree(c, x + r.range(-2, 2), -36.6 + r.range(-0.6, 0.6), s);
    put(x - 4.4, -32.2, -PI / 2, (g) => fence(g, 7.0, { h: 1.0 }));
    put(x + r.range(-3, 3), -33.2, 0, (g) => { barrel(g, 0.9); });
    const lg = c.chunks.leaf(x, -35);
    lg.at(x + 3, 0, -38.2, 0, () => bush(lg, r, 0.7));
  }
  tree(c, -99.0, -38.0, 0.8); tree(c, -68.0, 37.6, 0.7); tree(c, -56.0, 37.4, 0.75, 'poplar');
  tree(c, either(-17.0, -13), -36.4, 0.8, 'poplar'); tree(c, either(-17.2, -13), 36.6, 0.8, 'poplar'); tree(c, -0.6, 36.6, 0.7);
}

// =============================================================================================
export function buildTown(chunks: Chunks, terrain: Terrain): TownInfo {
  const info: TownInfo = {
    npcs: [], lanterns: [], board: { x: 0, y: 0, z: 0, yaw: 0 }, trophyWall: { x: 0, y: 0, z: 0, yaw: 0, w: 0, h: 0 },
    ziplineLanding: { x: 0, y: 0, z: 0 }, stableGate: { x: 0, z: 0 }, chimneys: [], walkPaths: [], windows: 0,
  };
  const c: Ctx = { chunks, terrain, info, r: new Rng(4107), glow: [] };
  // remember where each town chunk's geometry starts so the whole town can take a baked "street glow" at the end
  const starts = new Map<Geo, number>();
  for (let x = TOWN.x0 - 8; x <= BLAST_WALL.x1 + 14; x += 20) for (let z = TOWN.z0 - 8; z <= TOWN.z1 + 8; z += 20) {
    const g = chunks.solid(x, z);
    if (!starts.has(g)) starts.set(g, g.emi.length);
  }
  plaza(c);
  walls(c);
  blastWall(c);
  eastGate(c);
  if (travel.on) for (const s of [-1, 1]) eastGate(c, GREAT.x, s * GREAT.z, -s * PI / 2);
  buildings(c);
  buildGuildCourt(chunks);
  buildWagonHall(chunks);
  zipline(c);
  board(c);
  trophyWall(c);
  market(c);
  wellCourt(c);
  dressing(c);
  // paving goes down last: every lantern below roof height throws a pool of light onto it
  const col = { r: 0, g: 0, b: 0 };
  for (const L of info.lanterns) {
    if (L.y > 8.2) continue;
    col.r = ((L.color >> 16) & 255) / 255; col.g = ((L.color >> 8) & 255) / 255; col.b = (L.color & 255) / 255;
    c.glow.push({ x: L.x, z: L.z, R: Math.min(10.5, 3.6 + L.y * 0.9), w: L.y < 3 ? 0.75 : 1, r: col.r, g: col.g, b: col.b });
  }
  for (const [g, v0] of starts) bounce(g, v0, 0.075, 0.02, 11);
  ground(c);
  plazaPaving(c);

  // ---- people
  const px = TOWN.plazaX;
  npc(c, 'quest1', 'Foreman Tully', -35.6, 3.6, look(-35.6, 3.6, -30, 6));
  npc(c, 'quest3', 'Gate Warden', -2.4, 4.4, look(-2.4, 4.4, -12, 2));
  npc(c, 'folk2', 'Townsfolk', px + Math.cos(122 * PI / 180) * 13.8, Math.sin(122 * PI / 180) * 13.8, look(px + Math.cos(122 * PI / 180) * 13.8, Math.sin(122 * PI / 180) * 13.8, px, 0), 'sit');
  // Old Bram's cog exchange (systems/tally.ts): his cart stands beside the bench he sits on, under a hanging cog
  {
    const rb = either(13.8, TOWN.plazaR + 1.3), bx = px + Math.cos(122 * PI / 180) * rb, bz = Math.sin(122 * PI / 180) * rb, yaw = look(bx, bz, px, 0);
    const [sx, sz] = toWorld(bx, bz, yaw, -2.75, 0.1), g = c.chunks.solid(sx, sz);
    g.at(sx, 0.05, sz, yaw, () => { const l = cogExchange(g); addLantern(c, g, l[0], l[1], l[2], PAL.amber); });
  }
  npc(c, 'folk5', 'Porter', -10.4, 19.4, 2.2, 'carry');
  npc(c, 'folk6', 'Gate Guard', 0.4, -4.3, -PI / 2);
  npc(c, 'folk7', 'Gate Guard', -100.8, 3.9, PI / 2);
  npc(c, 'folk10', 'Townsfolk', -67.0, -3.7, look(-67.0, -3.7, -65.9, -3.2), 'talk');
  npc(c, 'folk14', 'Townsfolk', -65.9, -3.2, look(-65.9, -3.2, -67.0, -3.7), 'talk');
  npc(c, 'folk15', 'Fountain Keeper', px - 6.4, -3.6, look(px - 6.4, -3.6, px, 0), 'sweep');
  npc(c, 'folk16', 'Townsfolk', -84.6, 5.2, 0.3, 'stand');

  // ---- strolling routes (all on open paving)
  const ringPath: Array<[number, number]> = [];
  for (let i = 0; i <= 12; i++) { const a = (i / 12) * PI * 2; ringPath.push([px + Math.cos(a) * 10.8, Math.sin(a) * 10.8]); }
  info.walkPaths = [
    [[-39, 2.2], [-52, 2.4], [-66, 1.8], [-72.5, 1.2], [-80, 2.2], [-98, 2.2], [-98, -2.2], [-80, -2.2], [-72.5, -1.2], [-66, -1.8], [-52, -2.4], [-39, -2.2]],
    ringPath,
    [[px, -19], [px, -39], [px - 1.5, -33], [-27.5, -31], [-36, -32.6], [-41, -31.6], [-40, -24.5], [-31, -24.6], [-27, -20]],
    [[px, 19], [px, 39], [px - 1.5, 33], [-27.5, 28], [-34.5, 25.5], [-41.5, 26.2], [-35.5, 33.4], [-32.6, 30.4], [-27.2, 29.6]],
    [[-50, -18.6], [-58, -18.5], [-70, -18.4], [-80, -18.2], [-95, -18.6]],
    [[-6, 2.6], [1.5, 2.6], [1.5, -2.6], [-6, -2.6]],
  ];
  return info;
}
