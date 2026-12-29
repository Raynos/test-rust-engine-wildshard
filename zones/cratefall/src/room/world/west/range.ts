import * as THREE from 'three';
import { distancePost, firingGallery, proofButts, proofTarget, targetBed, targetCarriage, witnessSignal } from './proof-range.ts';
import { ASHLAR, BRASS, IRON, OAK } from './millwork.ts';
import { Rng, TAU, clamp, easeOutBack, rand } from '../../core/util.ts';
import { RANGE_RING as RING } from '../../data/range.ts';
import { enemyHp } from '../../data/balance.ts';
import type { Game } from '../../../cuts/types.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import type { HitInfo, Hittable } from '../../../cuts/types.ts';
import { rangeMeter } from './range-meter.ts';
import { BellDrill } from '../../../cuts/game.ts';
import { GuidedCourse } from './guided-course.ts';
import { PADS, PAL } from '../layout.ts';
import { barrel, cloth, crate, crateStack, hayBale, lampPost, pixelText, sack, stringLights, workbench } from '../props.ts';
import { arch, courseBoard, dynMesh, kit, near, sandbags } from './kitA.ts';
import { freightDrill, freightRails } from './pike-bays.ts';

/**
 * WEAPON RANGE (pad x -100..-38, z -118..-62). The trail from town crosses it east to west.
 * North: four long shooting lanes with pop-up and moving targets (10 to 52 m).
 * South-east: the dummy ring with a live DPS board. South-west: the Target Rush timed course.
 */
const P = PADS.range, Y = P.y;
const FIRE_X = -44;                                   // firing line; lanes run toward -X
const LANES = [-101.75, -106.25, -110.75, -115.25];
const MARKS = [10, 20, 30, 40, 52];
const BACK_X = -99.45, MID_Z = -108.5;
export { RING };
const RUSH = { x: -84, z: -75.5, r: 10.5 };           // target rush arena
const RUSH_N = 10;
const _v = new THREE.Vector3();

// ---------------------------------------------------------------------------------------------
// Static geometry
// ---------------------------------------------------------------------------------------------
export function build(game: Game) {
  const { chunks } = game, rng = new Rng(4711);

  // ---- entrance arch on the trail + welcome board ----
  let g = chunks.solid(-39.5, -78);
  g.at(-39.2, Y - 0.05, -78.3, Math.PI / 2 + 0.33, () => arch(g, 6, 4.4, 'WEAPON RANGE'));
  g.at(-45.5, Y - 0.05, -74.2, Math.PI / 2 + 0.2, () => courseBoard(g, 'WEAPON RANGE', ['LANES NORTH', 'DUMMIES SOUTH', 'TARGET RUSH WEST'], { w: 5.4 }));

  // ---- firing shed ----
  g = chunks.solid(-42, -108);
  g.at(-41.6, Y, -108.5, 0, () => firingGallery(g));

  g = chunks.solid(-70, -108);
  g.at(0, Y, 0, 0, () => {
    for (const z of [-99.5, -104, -108.5, -113, -117.5]) {
      // Low courses of dressed stone mark the lane edges, with breaks at each distance.
      for (let section = 0; section < MARKS.length; section++) {
        const end = MARKS[section], start = section ? MARKS[section - 1] : 0;
        const span = end - start - 1.8;
        g.box(span, 0.14, 0.24, { at: [FIRE_X - (end + start) / 2, 0.035, z], color: ASHLAR, layer: T.FREESTONE, uvScale: 0.65 });
      }
    }
    for (const m of MARKS) {
      const x = FIRE_X - m;
      for (const z of [-99.1, -117.9]) g.at(x, 0, z, 0, () => distancePost(g, m));
    }
  });
  // The front of the coping clears the full downstroke of the 52 m silhouettes.
  g = chunks.solid(BACK_X, -108.5);
  g.at(BACK_X, Y, MID_Z, Math.PI / 2, () => proofButts(g));

  for (const t of LANE_TARGETS) {
    g = chunks.solid(t.x, t.z);
    if (t.move === undefined) {
      g.at(t.x, Y, t.z, Math.PI / 2, () => targetBed(g));
      continue;
    }
    const travel = Math.abs(t.move - t.z);
    g.at(t.x, Y, (t.z + t.move) / 2, 0, () => {
      const ties = Math.ceil(travel / 0.85);
      for (let i = 0; i <= ties; i++) {
        g.box(2.25, 0.10, 0.26, { at: [-0.80, -0.028, (i / ties - 0.5) * (travel + 1.5)], color: OAK, layer: T.TIMBER });
      }
      for (const x of [0, -1.6]) {
        g.box(0.12, 0.056, travel + 2.13, { at: [x, 0.047, 0], color: IRON, layer: T.METAL });
        for (const side of [-1, 1]) g.box(0.25, 0.30, 0.18, { at: [x, 0.17, side * (travel / 2 + 0.94)], color: BRASS, layer: T.BRASS });
      }
    });
  }

  // ---- dummy ring ----
  g = chunks.solid(RING.x, RING.z);
  g.at(RING.x, Y, RING.z, 0, () => {
    g.cyl(7.2, 7.2, 0.1, 28, { at: [0, 0.0, 0], color: 0xb09a78, layer: T.PAVER, uvScale: 0.35 });
    g.torus(7.2, 0.14, 4, 36, { at: [0, 0.06, 0], rot: [Math.PI / 2, 0, 0], color: 0xbb9161, layer: T.STRIPE });
    g.torus(3.2, 0.06, 4, 28, { at: [0, 0.07, 0], rot: [Math.PI / 2, 0, 0], color: PAL.cyan, emit: 0.8 });
    freightRails(g);
  });
  for (const d of DUMMIES) g.at(d.x, Y, d.z, 0, () => {
    g.cyl(0.62, 0.74, 0.2, 12, { at: [0, 0.1, 0], color: PAL.slateDark, layer: T.METAL, col: 'none' });
    g.cyl(0.66, 0.66, 0.06, 12, { at: [0, 0.2, 0], color: 0xbb9161, layer: T.STRIPE, uv: 'fit' });
  });
  // DPS board frame (the live face is a canvas mesh added in start)
  g.at(RING.x + 0.5, Y, RING.z + 8.0, Math.PI, () => {
    for (const s of [-1, 1]) g.box(0.24, 4.2, 0.24, { at: [s * 2.3, 2.1, 0], color: PAL.slateDark, layer: T.METAL, col: true, bevel: 0.03, grad: 0.7 });
    g.box(5.0, 2.7, 0.2, { at: [0, 2.85, -0.03], color: PAL.slateDeep, layer: T.PANEL, bevel: 0.05 });
    g.box(5.1, 0.3, 0.28, { at: [0, 4.3, 0], color: 0xbb9161, layer: T.STRIPE, uv: 'fit' });
    // Bolt a bell frame to the meter. Keep the whole mechanism above
    // the board and clear of the player's jump and the dummy sightline.
    for (const s of [-1, 1]) {
      g.box(.14, 1.68, .19, { at: [s*.91, 5.22, 0], color: IRON, layer: T.METAL });
      g.box(.9, .14, .16, { at: [s*1.24, 4.79, 0], rot: [0, 0, -s*.81], color: OAK, layer: T.TIMBER });
      g.cyl(.11, .11, .235, 8, { at: [s*.91, 5.93, 0], rot: [Math.PI/2,0,0], color: BRASS, layer: T.BRASS });
    }
    g.box(2.26, .21, .21, { at: [0, 6.09, 0], color: OAK, layer: T.TIMBER });
    g.box(2.37, .055, .27, { at: [0, 6.22, 0], color: BRASS, layer: T.BRASS });
    g.push().translate(0, 4.3, 0.15); pixelText(g, 'DAMAGE METER', 0.05, { color: PAL.slateDeep, depth: 0.02 }); g.pop();
    for (const s of [-1, 1]) g.sphere(0.16, 8, 6, { at: [s * 2.3, 4.35, 0], color: PAL.cyan, emit: 2.4 });
    g.at(-3.4, 0, 0.3, 0.3, () => { barrel(g, 1); sack(g, 1, { x: 0.8, z: 0.3 }); });
    g.at(3.5, 0, 0.2, -0.2, () => crateStack(g, rng, 4, { stripe: true }));
  });
  // armoury awning by the east edge
  g = chunks.solid(-42, -69);
  g.at(-41.2, Y, -68.5, -Math.PI / 2, () => {
    g.box(7, 0.14, 4, { at: [0, 0.02, 0], color: 0xb98548, layer: T.PLANKS, uvScale: 0.6 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(0.18, 3.0, 0.18, { at: [sx * 3.3, 1.5, sz * 1.8], color: PAL.woodDark, layer: T.PLANKS, col: true });
    g.box(7.6, 0.12, 4.8, { at: [0, 3.1, 0.2], rot: [0.14, 0, 0], color: PAL.teal, layer: T.CANVAS, uvScale: 0.6 });
    g.box(7.6, 0.4, 0.06, { at: [0, 2.6, 2.55], color: 0xbb9161, layer: T.STRIPE, uv: 'world', uvScale: 0.6 });
    g.box(7, 2.3, 0.12, { at: [0, 1.25, -1.9], color: 0xa9753f, layer: T.PLANKS, uvScale: 0.7, col: true });
    for (let i = 0; i < 3; i++) rack(g, -2.3 + i * 2.3, 0.1, -1.7, 0, i + 2);
    g.at(-2.2, 0.08, 0.6, 0, () => workbench(g, 2));
    g.at(2.4, 0.08, 0.8, 0.4, () => { crate(g, 0.9); crate(g, 0.7, { x: 0.9, z: -0.2, ry: 0.5, alt: true }); barrel(g, 0.9, { x: -0.9, z: 0.3 }); });
    stringLights(g, [-3.3, 2.9, 1.8], [3.3, 2.9, 1.8], 8, 0.4);
  });
  g.at(-48.5, Y, -63.6, 0, () => lampPost(g, 3.8, PAL.cyan, { double: true }));
  g.at(-63.5, Y, -64.2, 0, () => lampPost(g, 3.8, PAL.amber));
  g.at(-47, Y, -97.2, 0, () => lampPost(g, 3.8, PAL.cyan, { double: true }));

  // ---- target rush arena ----
  g = chunks.solid(RUSH.x, RUSH.z);
  g.at(RUSH.x, Y, RUSH.z, 0, () => {
    g.cyl(RUSH.r, RUSH.r, 0.1, 36, { at: [0, 0, 0], color: 0x8f8a80, layer: T.CONCRETE, uvScale: 0.3 });
    g.torus(RUSH.r, 0.16, 4, 44, { at: [0, 0.06, 0], rot: [Math.PI / 2, 0, 0], color: 0xbb9161, layer: T.STRIPE });
    g.torus(1.9, 0.07, 4, 24, { at: [0, 0.07, 0], rot: [Math.PI / 2, 0, 0], color: PAL.cyan, emit: 0.9 });
    // start pedestal
    g.cyl(0.55, 0.75, 0.9, 10, { at: [0, 0.45, 0], color: PAL.slateDark, layer: T.METAL, col: true });
    g.cyl(0.62, 0.62, 0.08, 10, { at: [0, 0.92, 0], color: 0xbb9161, layer: T.STRIPE, uv: 'fit' });
    g.cyl(0.3, 0.34, 0.14, 10, { at: [0, 1.02, 0], color: PAL.red, emit: 1.8 });
    // sandbag crescents around the rim with three gaps
    for (let i = 0; i < 9; i++) {
      if (i % 3 === 0) continue;
      const a = (i / 9) * TAU + 0.35;
      g.at(Math.sin(a) * (RUSH.r + 0.5), 0, Math.cos(a) * (RUSH.r + 0.5), a + Math.PI / 2, () => sandbags(g, 6.4, 2));
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.35 + TAU / 18;
      g.at(Math.sin(a) * (RUSH.r + 2.6), 0, Math.cos(a) * (RUSH.r + 2.6), a, () => { if (i === 1) crateStack(g, rng, 5, { stripe: true }); else { barrel(g, 1, { x: -0.6 }); barrel(g, 0.9, { x: 0.5, z: 0.3 }); hayBale(g, { x: 0, z: -1.1, ry: 0.4 }); } });
    }
    for (const t of RUSH_TARGETS) g.at(t.x - RUSH.x, 0, t.z - RUSH.z, t.yaw, () => targetBed(g));
  });
  g.at(RUSH.x + RUSH.r + 3.2, Y - 0.05, RUSH.z + 1.0, Math.PI / 2, () => courseBoard(g, 'TARGET RUSH', ['TIMED - 10 TARGETS', 'ANY WEAPON'], { w: 5 }));
  // flags
  for (const [x, z, c] of [[-39.6, -99.2, PAL.orange], [-39.6, -118, PAL.teal], [RUSH.x - 7.5, RUSH.z + 8.2, PAL.orange], [RING.x - 7.6, RING.z + 6.5, PAL.teal]] as const) {
    const s = chunks.solid(x, z);
    s.at(x, Y, z, 0, () => { s.cylUp(0.06, 0.09, 6, 6, { color: PAL.slateDark, layer: T.METAL }); s.sphere(0.13, 6, 5, { at: [0, 6.08, 0], color: PAL.amber, emit: 1.6 }); });
    const lf = chunks.leaf(x, z);
    lf.at(x, Y + 5.9, z, 0.5, () => cloth(lf, 2.2, 1.1, c, 'flag', 0.6));
  }
}

function rack(g: Geo, x: number, y: number, z: number, ry: number, seed: number) {
  g.at(x, y, z, ry, () => {
    g.box(1.8, 0.1, 0.3, { at: [0, 0.3, 0], color: PAL.woodDark, layer: T.PLANKS });
    g.box(1.8, 0.08, 0.2, { at: [0, 1.5, -0.05], color: PAL.woodDark, layer: T.PLANKS });
    for (const s of [-1, 1]) g.box(0.1, 1.9, 0.14, { at: [s * 0.9, 0.95, -0.05], color: PAL.woodDark, layer: T.PLANKS });
    for (let i = 0; i < 4; i++) {
      const px = -0.6 + i * 0.4, kind = (i + seed) % 3;
      if (kind === 0) { // sword
        g.box(0.07, 1.0, 0.03, { at: [px, 1.0, 0.05], rot: [0.12, 0, 0], color: PAL.steel, layer: T.METAL });
        g.box(0.26, 0.05, 0.06, { at: [px, 0.52, 0.0], color: PAL.orange, layer: T.METAL }); g.box(0.05, 0.2, 0.05, { at: [px, 0.42, -0.01], color: PAL.woodDark });
      } else if (kind === 1) { // spear
        g.box(0.04, 2.1, 0.04, { at: [px, 1.3, 0.05], rot: [0.1, 0, 0], color: 0x8a5e34, layer: T.PLANKS });
        g.cone(0.07, 0.3, 4, { at: [px, 2.48, 0.17], rot: [0.1, 0, 0], color: PAL.cyan, emit: 0.9, layer: T.METAL });
      } else { // bow
        g.torus(0.42, 0.025, 4, 12, { at: [px, 1.05, 0.05], rot: [0, Math.PI / 2, 0], arc: Math.PI, color: 0x8a5e34, layer: T.PLANKS });
        g.box(0.012, 0.84, 0.012, { at: [px, 1.05, 0.05], color: PAL.cream });
      }
    }
  });
}

// ---------------------------------------------------------------------------------------------
// Targets and dummies
// ---------------------------------------------------------------------------------------------
interface LaneT { x: number; z: number; m: number; move?: number; bot?: boolean }
const LANE_TARGETS: LaneT[] = [
  { x: FIRE_X - 10, z: LANES[0], m: 10 }, { x: FIRE_X - 30, z: LANES[0], m: 30 },
  { x: FIRE_X - 20, z: LANES[1], m: 20 }, { x: FIRE_X - 40, z: LANES[1], m: 40, bot: true },
  { x: FIRE_X - 10, z: LANES[2], m: 10, bot: true }, { x: FIRE_X - 30, z: LANES[2] + 1.6, m: 30, move: LANES[3] - 1.6 },
  { x: FIRE_X - 20, z: LANES[3], m: 20 }, { x: FIRE_X - 52, z: LANES[3], m: 52 }, { x: FIRE_X - 52, z: LANES[2], m: 52, bot: true },
];
const RUSH_TARGETS = (() => {
  const out: Array<{ x: number; z: number; yaw: number }> = [], r = new Rng(77);
  for (let i = 0; i < RUSH_N; i++) {
    const a = (i / RUSH_N) * TAU + 0.2, rad = i % 2 ? 8.2 : 5.4 + r.range(0, 0.8);
    out.push({ x: RUSH.x + Math.sin(a) * rad, z: RUSH.z + Math.cos(a) * rad, yaw: a + Math.PI });
  }
  return out;
})();
const DUMMIES: Array<{ x: number; z: number; tier: 0 | 1 | 2 | 3 }> = [
  { x: RING.x - 5.0, z: RING.z + 2.6, tier: 0 }, { x: RING.x - 2.7, z: RING.z + 4.6, tier: 1 }, { x: RING.x + 0.5, z: RING.z + 5.4, tier: 3 },
  { x: RING.x + 3.6, z: RING.z + 4.5, tier: 1 }, { x: RING.x + 5.6, z: RING.z + 2.2, tier: 2 },
];

class PopTarget implements Hittable {
  pos = new THREE.Vector3(); radius = 0.62; height = 2.0; alive = false; targetable = false;
  name = 'Range Target'; cls = 'normal'; hpFrac = 1; drill = true;
  mesh: THREE.Mesh; up = 0; want = false; auto = -1; autoDelay = 1.5;
  carriage?: THREE.Mesh;
  /** lane mover: slide between z0 and z1 */
  z0 = 0; z1 = 0; moveT = 0;
  onHit: ((h: HitInfo, t: PopTarget) => void) | null = null;
  private game: Game;
  public yaw: number;
  public bot: boolean;
  public dist = 0;
  constructor(game: Game, x: number, y: number, z: number, yaw: number, bot: boolean, dist = 0) { this.game = game; this.yaw = yaw; this.bot = bot; this.dist = dist;
    this.pos.set(x, y, z); this.z0 = this.z1 = z;
    this.mesh = dynMesh(g => proofTarget(g, bot));
    this.mesh.rotation.order = 'YXZ'; this.mesh.rotation.y = yaw; this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.copy(this.pos);
    game.scene.add(this.mesh);
  }
  get level() { return this.game.state.d.level; }
  center(out: THREE.Vector3) { return out.set(this.pos.x, this.pos.y + (this.bot ? 1.45 : 1.5), this.pos.z); }
  raise() { if (this.want) return; this.want = true; this.game.sfx('lever', { pos: this.pos, vol: 0.5, pitch: 1.5 }); }
  drop() { this.want = false; this.alive = false; this.targetable = false; }
  takeHit(h: HitInfo): number {
    if (!this.alive) return 0;
    const g = this.game;
    this.drop(); this.auto = this.autoDelay;
    this.center(_v);
    g.fx.chunks(_v, 6, [0xc49052, 0xf28a2e, 0xf3e3c8], 4, 0.09, T.TIMBER);
    g.sfx('hit_wood', { pos: this.pos, pitch: rand(0.95, 1.15) });
    g.sfx('ring_pass', { pos: this.pos, vol: 0.6, pitch: 1.2 });
    this.onHit?.(h, this);
    return Math.max(1, Math.round(h.dmg));
  }
  update(dt: number, t: number) {
    if (this.z0 !== this.z1) {
      this.moveT += dt;
      this.pos.z = this.z0 + (this.z1 - this.z0) * (0.5 - 0.5 * Math.cos(this.moveT * 0.9));
      this.mesh.position.z = this.pos.z;
      if (this.carriage) this.carriage.position.z = this.pos.z;
    }
    if (this.auto > 0 && !this.want) { this.auto -= dt; if (this.auto <= 0) this.raise(); }
    const target = this.want ? 1 : 0;
    if (this.up !== target) {
      this.up = target > this.up ? Math.min(1, this.up + dt / 0.28) : Math.max(0, this.up - dt / 0.16);
      this.mesh.rotation.x = -Math.PI / 2 * (1 - (target ? easeOutBack(this.up) : this.up));
      if (this.up >= 0.75 && this.want && !this.alive) { this.alive = true; this.targetable = true; }
    }
    void t;
  }
}

const TIERS = [
  { name: 'Straw Dummy', hp: 0.5, cls: 'normal', scale: 0.92 },
  { name: 'Training Dummy', hp: 1.0, cls: 'normal', scale: 1.0 },
  { name: 'Plated Dummy', hp: 3.2, cls: 'elite', scale: 1.14 },
  // the meter dummy only reads damage: a plain practice plate, never a rare, and targeting passes it over
  { name: 'Damage Meter Dummy', hp: 0, cls: 'practice', scale: 1.08 },
] as const;

function dummyMesh(tier: number): THREE.Mesh {
  return dynMesh((g) => {
    const wood = tier === 0 ? 0xd6a66a : 0xb07a45;
    for (let i = 0; i < 3; i++) g.torus(0.17, 0.035, 5, 12, { at: [0, 0.08 + i * 0.11, 0], rot: [Math.PI / 2, 0, 0.2], color: PAL.steel, layer: T.METAL });
    g.cyl(0.08, 0.1, 1.0, 7, { at: [0, 0.85, 0], color: 0x7a5a3c, layer: T.PLANKS });
    // torso
    if (tier === 0) g.ico(0.46, 1, { at: [0, 1.28, 0], scale: [0.95, 1.05, 0.72], lump: 0.1, seed: 5, color: 0xd9c8a2, layer: T.CANVAS, uvScale: 1.4, grad: 0.8 });
    else g.box(0.82, 0.86, 0.56, { at: [0, 1.28, 0], color: wood, layer: tier === 3 ? T.CRATE2 : T.CRATE, uv: 'fit', bevel: 0.05, grad: 0.85 });
    if (tier >= 2) {
      g.box(0.9, 0.5, 0.1, { at: [0, 1.36, 0.3], color: tier === 3 ? PAL.cyanDeep : PAL.slate, layer: T.PANEL, bevel: 0.03 });
      g.box(0.92, 0.12, 0.62, { at: [0, 0.92, 0], color: 0xbb9161, layer: T.STRIPE, uv: 'fit' });
      for (const s of [-1, 1]) g.box(0.3, 0.26, 0.5, { at: [s * 0.56, 1.66, 0], rot: [0, 0, s * -0.3], color: PAL.slate, layer: T.METAL, bevel: 0.05 });
    }
    // bullseye
    const zf = tier >= 2 ? 0.36 : tier === 0 ? 0.34 : 0.29;
    g.cyl(0.24, 0.24, 0.03, 14, { at: [0, 1.32, zf], rot: [Math.PI / 2, 0, 0], color: PAL.cream });
    g.cyl(0.16, 0.16, 0.035, 12, { at: [0, 1.32, zf + 0.004], rot: [Math.PI / 2, 0, 0], color: PAL.orange });
    g.cyl(0.07, 0.07, 0.04, 10, { at: [0, 1.32, zf + 0.008], rot: [Math.PI / 2, 0, 0], color: PAL.cyan, emit: 1.0 });
    if (tier === 3) {
      // The instrument has low-hung counterweights instead of a high
      // guard. The blade on a regular dummy would cut across BEST.
      for (const side of [-1, 1]) {
        g.box(.12, .57, .13, { at:[side*.58, 1.29, 0], rot:[0,0,side*.16], color:IRON, layer:T.METAL });
        g.cyl(.137,.14,.16,8,{ at:[side*.61,1.04,0], color:BRASS, layer:T.BRASS });
        g.cyl(.067,.067,.06,8,{ at:[side*.54,1.66,.25], rot:[Math.PI/2,0,0], color:BRASS, layer:T.BRASS });
      }
    } else {
      // arms: crossbar with a buckler and a wooden blade
      g.box(1.7, 0.11, 0.11, { at: [0, 1.56, -0.05], color: 0x7a5a3c, layer: T.PLANKS });
      g.cyl(0.3, 0.3, 0.07, 12, { at: [-0.84, 1.42, 0.12], rot: [Math.PI / 2, 0, 0], color: tier >= 2 ? PAL.slate : 0xc49052, layer: tier >= 2 ? T.METAL : T.PLANKS });
      g.cyl(0.09, 0.09, 0.09, 8, { at: [-0.84, 1.42, 0.14], rot: [Math.PI / 2, 0, 0], color: PAL.orange, layer: T.METAL });
      g.box(0.09, 0.9, 0.05, { at: [0.84, 1.86, 0.06], rot: [0.25, 0, -0.2], color: 0xd6a66a, layer: T.PLANKS });
      g.box(0.26, 0.06, 0.08, { at: [0.82, 1.5, 0.0], color: 0x7a5a3c, layer: T.PLANKS });
    }
    // head: bucket helm with an eye slit
    if (tier === 0) { g.ico(0.25, 1, { at: [0, 1.98, 0], lump: 0.08, seed: 2, color: 0xd9c8a2, layer: T.CANVAS, uvScale: 1.6 }); g.box(0.07, 0.07, 0.03, { at: [-0.09, 2.02, 0.23], color: PAL.slateDeep }); g.box(0.07, 0.07, 0.03, { at: [0.09, 2.02, 0.23], color: PAL.slateDeep }); }
    else {
      g.cyl(0.22, 0.26, 0.38, 10, { at: [0, 1.98, 0], color: tier === 3 ? PAL.cyanDeep : PAL.slate, layer: T.METAL, grad: 0.8 });
      g.box(0.3, 0.07, 0.04, { at: [0, 2.0, 0.235], color: tier === 2 ? PAL.red : PAL.cyan, emit: 1.4 });
      g.torus(0.2, 0.02, 4, 10, { at: [0, 2.2, 0], rot: [0.5, 0, 0], arc: Math.PI, color: PAL.steel, layer: T.METAL });
      if (tier === 3) { g.box(0.03, 0.4, 0.03, { at: [0.12, 2.36, 0], color: PAL.steel }); g.sphere(0.06, 6, 5, { at: [0.12, 2.58, 0], color: 0xe7be8a, emit: 0.93 }); }
    }
  });
}

class Dummy implements Hittable {
  pos = new THREE.Vector3(); radius = 0.55; height = 2.1; alive = true; targetable = true;
  name: string; cls: string; hp = 1; maxHp = 1; practice = false; drill = true;
  mesh: THREE.Mesh;
  private ax = 0; private az = 0; private vx = 0; private vz = 0;   // tilt angles (local) and velocities
  private downT = 0; private dx = 0; private dz = 1;
  private game: Game;
  public yaw: number;
  public tier: number;
  private onDmg: (n: number, crit: boolean) => void;
  constructor(game: Game, x: number, y: number, z: number, yaw: number, tier: number, onDmg: (n: number, crit: boolean) => void) { this.game = game; this.yaw = yaw; this.tier = tier; this.onDmg = onDmg;
    const tr = TIERS[tier];
    this.name = tr.name; this.cls = tr.cls; this.practice = tier === 3;
    this.pos.set(x, y, z);
    this.mesh = dummyMesh(tier);
    this.mesh.scale.setScalar(tr.scale);
    this.mesh.rotation.order = 'YXZ'; this.mesh.rotation.y = yaw;
    this.mesh.position.set(x, y + 0.2, z);
    game.scene.add(this.mesh);
    this.reset();
  }
  get level() { return this.game.state.d.level; }
  get hpFrac() { return this.tier === 3 ? 1 : clamp(this.hp / this.maxHp, 0, 1); }
  private reset() { this.maxHp = Math.max(1, Math.round(enemyHp(this.level) * TIERS[this.tier].hp)); this.hp = this.maxHp; this.alive = true; this.targetable = true; }
  center(out: THREE.Vector3) { return out.set(this.pos.x, this.pos.y + 1.45, this.pos.z); }
  takeHit(h: HitInfo): number {
    if (!this.alive) return 0;
    const g = this.game, dmg = Math.max(1, Math.round(h.dmg));
    // tilt impulse in the dummy's local frame
    const c = Math.cos(-this.yaw), s = Math.sin(-this.yaw);
    const lx = h.dirX * c + h.dirZ * s, lz = -h.dirX * s + h.dirZ * c;
    const k = (h.heavy ? 9 : 5.5) * (h.crit ? 1.3 : 1) / TIERS[this.tier].scale;
    this.vx += lz * k; this.vz += -lx * k;
    this.onDmg(dmg, h.crit);
    g.sfx('hit_wood', { pos: this.pos, pitch: rand(0.85, 1.05), vol: 0.8 });
    this.center(_v);
    if (h.heavy || h.crit) g.fx.chunks(_v, 4, [0xc49052, 0xd9c8a2], 3.5, 0.08, T.TIMBER);
    if (this.tier === 3) return dmg;
    this.hp -= dmg;
    if (this.hp <= 0) {
      this.hp = 0; this.alive = false; this.targetable = false; this.downT = 2.2; this.dx = lx; this.dz = lz;
      g.fx.dust(this.pos, 8, 1.1); g.fx.chunks(_v, 9, [0xc49052, 0xd9c8a2, 0xf28a2e], 5, 0.1, T.TIMBER);
      g.sfx('crate_break', { pos: this.pos, vol: 0.7 });
      g.hud.damage({ x: this.pos.x, y: this.pos.y + 2.5, z: this.pos.z }, 'FLAT!', 'crit');
      g.state.addKill('dummy');
      g.state.events.emit('kill', { kind: 'dummy', variant: 'normal', level: this.level, name: this.name });
    }
    return dmg;
  }
  update(dt: number) {
    let tx = 0, tz = 0;
    if (this.downT > 0) {
      this.downT -= dt;
      tx = this.dz * 1.38; tz = -this.dx * 1.38;
      if (this.downT <= 0) { this.reset(); this.vx -= this.dz * 4; this.vz += this.dx * 4; this.game.sfx('servo', { pos: this.pos, vol: 0.5 }); }
    }
    const K = this.downT > 0 ? 70 : 85, C = this.downT > 0 ? 13 : 4.2;
    this.vx += (-(this.ax - tx) * K - this.vx * C) * dt; this.vz += (-(this.az - tz) * K - this.vz * C) * dt;
    this.ax = clamp(this.ax + this.vx * dt, -1.45, 1.45); this.az = clamp(this.az + this.vz * dt, -1.45, 1.45);
    this.mesh.rotation.x = this.ax; this.mesh.rotation.z = this.az;
  }
}

// ---------------------------------------------------------------------------------------------
// Dynamic systems
// ---------------------------------------------------------------------------------------------
export function start(game: Game) {
  const k = kit(game);
  const meter = rangeMeter(game, RING.x + .5, Y + 2.85, RING.z + 8 - .14);
  const onDmg = meter.record;

  // ---- dummies ----
  // One pivot and one shared-material draw up close. The flared lip
  // curls back inside so the swinging bell has a real hollow mouth.
  const bell = dynMesh(g => {
    g.cyl(.073, .073, .43, 8, { at:[0, -.07, 0], color: IRON, layer:T.METAL });
    g.lathe([[.18,-.4],[.28,-.55],[.33,-.87],[.48,-1.04],[.51,-1.04],[.51,-.96],[.4,-.86],
      [.34,-.55],[.31,-.44],[.21,-.35],[.09,-.33],[.08,-.24],[0,-.24]], 14,
      { color:0xe3b45f, layer:T.BRASS, grad:.66 });
    g.cyl(.365,.377,.085,14,{ at:[0,-.71,0], color:PAL.slateDeep, layer:T.PANEL });
    g.cyl(.39,.401,.032,14,{ at:[0,-.83,0], color:PAL.cyan, emit:.9 });
    g.cyl(.04,.04,.72,6,{ at:[0,-.72,0],color:IRON,layer:T.METAL });
    g.sphere(.115,8,5,{ at:[0,-1.09,0],color:BRASS,layer:T.BRASS });
  }, false);
  bell.position.set(RING.x+.5, Y+5.96, RING.z+8);
  bell.visible = false;
  game.scene.add(bell);
  let stroke = 3;
  const drill = new BellDrill(game, new THREE.Vector3(RING.x, Y+.12, RING.z), () => { stroke = 0; });
  const dummyHit = (n: number, crit: boolean) => { onDmg(n,crit); drill.hit(); };
  const dummies = DUMMIES.map((d) => new Dummy(game, d.x, Y, d.z, Math.atan2(RING.x - d.x, RING.z - 1 - d.z), d.tier, dummyHit));
  for (const d of dummies) game.combat.extras.push(d);
  const freight=freightDrill(game,RING,Y,onDmg);

  // ---- lane targets ----
  const signals = [-2.25, 2.25].map(offset => witnessSignal(game.scene, BACK_X + 1.2, Y, MID_Z - offset));
  const lanes = LANE_TARGETS.map((t) => {
    const p = new PopTarget(game, t.x, Y + 0.12, t.z, Math.PI / 2, !!t.bot, t.m);
    p.name = `${t.m} m Target`;
    if (t.move !== undefined) {
      p.z1 = t.move;
      p.name = 'Moving Target';
      p.carriage = dynMesh(targetCarriage);
      p.carriage.rotation.y = p.yaw;
      p.carriage.position.set(t.x, Y, t.z);
      game.scene.add(p.carriage);
    }
    p.auto = 0.2 + Math.random();
    p.onHit = (h, tt) => {
      signals[t.z > MID_Z ? 0 : 1].strike();
      onDmg(Math.round(h.dmg), h.crit);
      const d = Math.round(Math.hypot(game.player.pos.x - tt.pos.x, game.player.pos.z - tt.pos.z));
      if (d >= 8) game.hud.damage({ x: tt.pos.x, y: tt.pos.y + 2.6, z: tt.pos.z }, d + ' m', d >= 30 ? 'crit' : '');
      if (d >= 38 && game.state.markFound('range_longshot')) { game.hud.toast('Long shot!', 'secret', 'Hit a target from 38 m or more'); game.sfx('secret'); game.state.addXp(40 + 10 * game.state.d.level); }
    };
    game.combat.extras.push(p);
    return p;
  });

  // ---- target rush ----
  const course = new GuidedCourse(game, 'range', 'Target Rush', RUSH_N);
  const pointer = dynMesh(g => {
    for (const side of [-1, 1]) {
      const rot = side * .63;
      g.box(.53, .16, .1, { at: [side*.19, 0, 0], rot: [0, 0, rot], color: PAL.slateDeep });
      g.box(.47, .09, .12, { at: [side*.19, 0, 0], rot: [0, 0, rot], color: PAL.cyan, emit: 1.9 });
    }
  }, false);
  pointer.visible = false;
  game.scene.add(pointer);
  const rushT = RUSH_TARGETS.map((t) => { const p = new PopTarget(game, t.x, Y + 0.12, t.z, t.yaw, false); p.name = 'Rush Target'; game.combat.extras.push(p); return p; });
  const rush = { active: false, i: 0, order: [] as number[] };
  const endRush = () => {
    rush.active = false; pointer.visible = false;
    for (const t of rushT) {
      if (game.combat.target === t) game.combat.target = null;
      t.auto = -1; t.drop();
    }
  };
  const popNext = () => {
    const t = rushT[rush.order[rush.i]];
    t.raise();
    game.fx.ring(t.pos, 2.4, 0x3fe3ff, 0.45, 2.2);
    pointer.position.copy(t.pos); pointer.position.y += 2.75;
    pointer.visible = true;
  };
  rushT.forEach((t) => {
    t.onHit = () => {
      t.auto = -1;
      if (!rush.active || !course.running || t !== rushT[rush.order[rush.i]]) return;
      course.checkpoint(); rush.i++;
      if (rush.i >= RUSH_N) {
        endRush(); course.finish();
        _v.set(RUSH.x, Y + 1.2, RUSH.z); game.fx.explosion(_v, 0.8, 0x3fe3ff);
      } else popNext();
    };
  });
  game.interact.add({
    id: 'range_rush', pos: new THREE.Vector3(RUSH.x, Y + 0.6, RUSH.z), radius: 2.6, icon: 'target', priority: 1,
    label: () => (isFinite(course.pb) ? 'Retry Target Rush' : 'Start Target Rush'),
    enabled: () => !rush.active,
    onUse: () => {
      course.start();
      if (!course.running) return;
      rush.active = true; rush.i = 0;
      // Open in the current view, then keep the three-place hops around the ring.
      const f = game.cameraRig.forward(_v), p = game.player.pos;
      let s = 0, best = -Infinity;
      rushT.forEach((t, i) => {
        const dx = t.pos.x - p.x, dz = t.pos.z - p.z;
        const facing = (dx * f.x + dz * f.z) / Math.hypot(dx, dz);
        if (facing > best) { best = facing; s = i; }
      });
      rush.order = Array.from({ length: RUSH_N }, (_, i) => (s + i * 3) % RUSH_N);
      game.player.action = 'interact'; game.player.actionT = 0;
      game.sfx('lever');
      popNext();
    },
  });

  game.addSystem({
    update(dt: number) {
      if (rush.active) {
        if (!course.running) endRush();
        else if (Math.hypot(game.player.pos.x - RUSH.x, game.player.pos.z - RUSH.z) > RUSH.r + 9) { course.cancel(); endRush(); }
      }
      drill.update(dt);
      bell.visible = near(game, RING.x, RING.z + 8, 50);
      if (stroke < 3) {
        stroke = Math.min(3, stroke + dt);
        bell.rotation.z = stroke === 3 || game.view?.still ? 0 : .54 * Math.exp(-1.9*stroke) * Math.sin(12*stroke);
      }
      if (!near(game, -69, -90, 90)) return;
      freight(dt);
      for (const d of dummies) d.update(dt);
      for (const signal of signals) signal.update(dt);
      for (const t of lanes) t.update(dt, game.time);
      const target = rush.active ? rushT[rush.order[rush.i]] : null;
      for (const t of rushT) {
        const was = t.alive;
        t.update(dt, game.time);
        // Combat clears targets while the plate is still lifting.
        if (!was && t.alive && target === t) game.combat.target = t;
      }
      if (target) {
        const f = game.cameraRig.forward(_v), p = game.player.pos;
        const x = target.pos.x - p.x, z = target.pos.z - p.z;
        const angle = Math.atan2(z * f.x - x * f.z, x * f.x + z * f.z);
        const dir = Math.abs(angle) < .30 ? 'Ahead' : angle < 0 ? 'Turn left' : 'Turn right';
        course.cue = `${dir} · ${Math.round(Math.hypot(x,z))} m`;
        pointer.position.y = target.pos.y + 2.75 + .09 * Math.sin(game.time * 5);
        pointer.quaternion.copy(game.camera.quaternion);
      }
      meter.update(dt);
    },
  });
  game.plateFns.push(() => {
    if (!near(game, RING.x, RING.z, 26)) return;
    meter.reserve();
    if (drill.live) return;
    dummies.forEach((d, i) => {
      if (!d.alive || (d.practice && meter.behind(d.pos))) return;
      game.hud.plate('dummy' + i, d.center(_v).setY(d.pos.y + 2.55), {
        name: d.name, level: d.level, hp: d.hp < d.maxHp ? d.hpFrac : undefined,
        cls: d.cls, focus: game.combat.target === d || undefined, title: d.practice ? 'Practice · reads damage' : undefined,
      });
    });
  });

  // secrets
  k.cog('cog_range_backstop', -98.4, Y + 5.6, -98.0, 'Top of the backstop');
  k.cog('cog_range_roof', -41.4, Y + 5.0, -103.5, 'On the firing shed roof');
  game.pois.push({ id: 'range', x: -69, z: -90, icon: 'target', label: 'Weapon Range', color: '#ffb347', big: true });
  game.pois.push({ id: 'range_rush', x: RUSH.x, z: RUSH.z, icon: 'star', label: 'Target Rush', color: '#5ef0ff' });
}
