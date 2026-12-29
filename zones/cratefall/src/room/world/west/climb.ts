import * as THREE from 'three';
import { climbTips } from '../../../cuts/game.ts';
import { IRON, OAK, summitRoof } from './millwork.ts';
import { RAPIER } from '../../core/physics.ts';
import { Rng, clamp, damp, lerp, smooth } from '../../core/util.ts';
import type { MoveMode, Player } from '../../../cuts/types.ts';
import type { Locomotion } from '../../entities/humanoid/types.ts';
import type { Game } from '../../../cuts/types.ts';
import { T } from '../../gfx/textures.ts';
import { Course } from '../../systems/world.ts';
import { PADS, PAL } from '../layout.ts';
import { barrel, bench, cloth, crate, crateStack, hayBale, lampPost, pixelText } from '../props.ts';
import { accessLadder as ladder, landing, landingRail as rail, nestFrame, ropeAnchor, wallHead, windingTower, yardBoard } from './climb-works.ts';
import { crestSills, quarryFace, scrambleHolds } from './quarry-rock.ts';
import { arch, dynMesh, kit, near, placePlayer } from './kitA.ts';

/**
 * CLIMB YARD (pad x -246..-190, z -100..-38; flat ground east of x -222, the rim cliff rises west of it).
 * Route: scramble wall (or ladder) up Tower A -> rope bridge -> Tower B -> ladder to the crow's nest ->
 * long rope bridge to the Summit Ledge on the cliff, where the bell finishes course 'climb'.
 */
const P = PADS.climb, Y = P.y;
const A = { x: -204, z: -50, half: 3, h: 10 };
const B = { x: -204, z: -76, half: 3, h: 10, nest: 15.5, nestHalf: 2.2 };
const S = { x: -230, z: -76, half: 3.8, h: 16.5 };
const BOULDER = { x: -197, z: -66, w: 4.6, h: 3.4, d: 2.4 };
const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _q = new THREE.Quaternion();

interface Surface {
  id: string; kind: 'wall' | 'ladder';
  /** base centre on the surface plane, outward normal (unit, axis aligned), half width, vertical extent */
  x: number; z: number; nx: number; nz: number; half: number; y0: number; y1: number;
  onTop?: () => void; onGrab?: () => void;
}

// ---------------------------------------------------------------------------------------------
// Static geometry
// ---------------------------------------------------------------------------------------------
export function build(game: Game) {
  const { chunks, terrain } = game, rng = new Rng(5150);

  // ---- entrance ----
  let g = chunks.solid(-191, -60);
  g.at(-190.6, Y - 0.05, -60, Math.PI / 2, () => arch(g, 6, 4.4, 'CLIMB YARD'));
  g.at(-194.2, Y - 0.05, -54.4, Math.PI / 2 - 0.3, () => yardBoard(g));

  // ---- practice boulder ----
  g.at(BOULDER.x, Y, BOULDER.z, 0, () => {
    quarryFace(g, game.physics, true, BOULDER.h + 0.12);
    g.at(BOULDER.d / 2 + 0.07, 0, 0, Math.PI / 2, () => scrambleHolds(g, BOULDER.w - 0.2, BOULDER.h, rng));
    g.at(-2.4, 0, -2.25, -Math.PI / 2 + 0.3, () => {
      g.box(0.18, 1.31, 0.16, { at: [0, 0.63, 0], color: OAK, layer: T.TIMBER, col: true });
      g.box(1.57, 0.36, 0.12, { at: [0, 1.12, 0.10], color: OAK, layer: T.TIMBER });
      g.at(0, 1.12, 0.17, 0, () => pixelText(g, 'WARM-UP', 0.037, { color: PAL.cream }));
    });
  });

  // ---- Tower A: scramble wall on the east face, ladder on the south face ----
  g = chunks.solid(A.x, A.z);
  g.at(A.x, Y, A.z, 0, () => {
    quarryFace(g, game.physics, false, A.h - 0.55);
    crestSills(g, A.h);
    g.at(A.half + 0.02, 0, 0, Math.PI / 2, () => scrambleHolds(g, A.half * 2 - 0.3, A.h - 0.18, rng));
    g.push().translate(0, 0, A.half + 0.0); ladder(g, A.h); g.pop();
    // top deck with openings: east (wall top), south (ladder), north (bridge)
    g.at(0, A.h, 0, 0, () => {
      landing(g, A.half * 2 + 1.4, ['w']);
      const e = A.half + 0.64;
      rail(g, 2.4, [-2.4, 0, e], 0); rail(g, 2.4, [2.4, 0, e], 0);         // south side, gap for the ladder
      rail(g, 2.6, [-2.3, 0, -e], 0); rail(g, 2.6, [2.3, 0, -e], 0);       // north side, gap for the bridge
      g.box(0.14, 3.2, 0.14, { at: [-A.half, 1.6, -A.half], color: PAL.slateDark, layer: T.METAL });
      g.sphere(0.16, 8, 6, { at: [-A.half, 3.3, -A.half], color: PAL.cyan, emit: 1.1 });
      g.at(-2.4, 0, 1.5, 0.4, () => { crate(g, 0.8); barrel(g, 0.8, { x: 0.2, z: -1.1 }); });
    });
    // Crusher fines retained by sleepers at the original scramble foot.
    g.box(2.76, 0.35, 6.04, { at: [A.half + 1.37, 0.175, 0], color: 0xad9d86, layer: T.GRAVEL, uvScale: 0.65, bevel: 0.05, col: true });
    for (const side of [-1, 1]) g.box(2.76, 0.35, 0.15, { at: [A.half + 1.37, 0.175, side * 3.05], color: OAK, layer: T.TIMBER });
    g.at(A.half + 0.07, A.h, 0, Math.PI / 2, () => wallHead(g, 2 * A.half));
  });

  // ---- Tower B with the crow's nest ----
  g = chunks.solid(B.x, B.z);
  g.at(B.x, Y, B.z, 0, () => {
    windingTower(g, B.half, B.h);
    g.at(0, B.h, 0, 0, () => {
      landing(g, B.half * 2 + 1.0, ['n']);
      const e = B.half + 0.44;
      rail(g, 2.2, [-2.3, 0, e], 0); rail(g, 2.2, [2.3, 0, e], 0);          // south: bridge 1 arrives
      rail(g, 2.0, [-e, 0, -2.4], Math.PI / 2); rail(g, 2.0, [-e, 0, 2.4], Math.PI / 2); // west: open under bridge 2 (it is overhead)
      rail(g, 2.0, [e, 0, -2.5], Math.PI / 2); rail(g, 2.0, [e, 0, 2.5], Math.PI / 2);   // east: gap at the ladder
      const mh = B.nest - B.h;
      nestFrame(g, mh, B.nestHalf);
      g.at(B.nestHalf, 0, 0, Math.PI / 2, () => ladder(g, mh, true));
      // nest
      g.at(0, mh, 0, 0, () => {
        landing(g, B.nestHalf * 2, ['n', 's']);
        rail(g, 1.3, [B.nestHalf - 0.06, 0, -1.5], Math.PI / 2); rail(g, 1.3, [B.nestHalf - 0.06, 0, 1.5], Math.PI / 2);
        rail(g, 1.2, [-B.nestHalf + 0.06, 0, -1.55], Math.PI / 2); rail(g, 1.2, [-B.nestHalf + 0.06, 0, 1.55], Math.PI / 2);
        g.box(0.12, 3.4, 0.12, { at: [1.9, 1.7, -1.9], color: PAL.slateDark, layer: T.METAL });
        g.sphere(0.16, 8, 6, { at: [1.9, 3.5, -1.9], color: PAL.amber, emit: 1.1 });
      });
    });
  });

  // ---- Summit Ledge on the cliff ----
  g = chunks.solid(S.x, S.z);
  g.at(S.x, Y, S.z, 0, () => {
    g.at(0, S.h, 0, 0, () => {
      landing(g, S.half * 2, ['n', 'w']);
      rail(g, 2.6, [S.half - 0.06, 0, -2.5], Math.PI / 2); rail(g, 2.6, [S.half - 0.06, 0, 2.5], Math.PI / 2);   // east: bridge gap
      rail(g, 2.9, [-2.3, 0, S.half - 0.06], 0); rail(g, 2.9, [2.3, 0, S.half - 0.06], 0);                       // south: ladder gap
      // bell frame
      for (const s of [-1, 1]) g.box(0.2, 3.0, 0.2, { at: [-2.2, 1.5, -1.6 + s * 0.9], color: PAL.woodDark, layer: T.PLANKS });
      g.box(0.26, 0.26, 2.4, { at: [-2.2, 3.05, -1.6], color: PAL.woodDark, layer: T.PLANKS });
      g.at(-2.2,0,-1.6,0,()=>summitRoof(g));
      // lookout bench + telescope + crates
      g.at(-1.2, 0, 2.6, Math.PI / 2 + Math.PI, () => bench(g, 2.0));
      g.cylUp(0.06, 0.08, 1.2, 6, { at: [3.0, 0, -2.9], color: PAL.slateDark, layer: T.METAL });
      g.cyl(0.09, 0.12, 0.8, 8, { at: [3.0, 1.3, -2.9], rot: [0, 0, Math.PI / 2 - 0.2], color: 0xc9973a, layer: T.METAL });
      g.at(-2.9, 0, 2.6, 0.3, () => { crate(g, 0.8); crate(g, 0.6, { x: 0.1, y: 0.8, ry: 0.5, alt: true }); });
      g.cylUp(0.06, 0.09, 6.5, 6, { at: [-3.2, 0, -3.2], color: PAL.slateDark, layer: T.METAL });
      g.sphere(0.14, 6, 5, { at: [-3.2, 6.6, -3.2], color: PAL.amber, emit: 1.1 });
      // Keep the sightline over the rail clear when coming up the ladder or ringing the bell.
      g.at(0.6, 0.65, -S.half + 0.06, 0, () => {
        g.box(3.6, 0.74, 0.14, { color: IRON, layer: T.PANEL, bevel: 0.05 });
        for (const side of [-1, 1]) {
          g.at(0, 0, side * 0.085, side < 0 ? Math.PI : 0, () => pixelText(g, 'SUMMIT LEDGE', 0.065, { color: PAL.amber, emit: 0.6 }));
          g.box(3.48, 0.045, 0.16, { at: [0, side * 0.31, 0], color: 0xc29c62, layer: T.BRASS });
        }
      });
    });
    // stilts down into the slope + bracing
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const th = terrain.h(S.x + sx * 3.3, S.z + sz * 3.3) - Y;
      const len = S.h - 0.3 - th + 1.2;
      if (len > 0.5) g.box(0.4, len, 0.4, { at: [sx * 3.3, S.h - 0.3 - len / 2, sz * 3.3], color: PAL.woodDark, layer: T.PLANKS, uvScale: 0.6, grad: 0.75, col: true });
    }
    for (const sz of [-1, 1]) g.box(0.16, 9.5, 0.16, { at: [1.4, S.h - 4.6, sz * 3.3], rot: [0, 0, 0.75], color: PAL.woodDark, layer: T.PLANKS });
    g.box(0.16, 0.16, 6.6, { at: [3.3, S.h - 3.2, 0], color: PAL.woodDark, layer: T.PLANKS });
    g.box(0.16, 9.0, 0.16, { at: [3.3, S.h - 4.4, 0], rot: [0.72, 0, 0], color: PAL.woodDark, layer: T.PLANKS });
    // ladder down the south face to the slope
    const ly = terrain.h(S.x, S.z + S.half + 0.5) - Y;
    g.push().translate(0, ly, S.half); ladder(g, S.h - ly, true); g.pop();
    g.box(1.6, 0.2, 1.4, { at: [0, ly + 0.02, S.half + 0.75], color: 0xb98548, layer: T.PLANKS, col: true });
  });
  const lf = chunks.leaf(S.x, S.z);
  lf.at(S.x - 3.2, Y + S.h + 6.4, S.z - 3.2, 0.4, () => cloth(lf, 2.6, 1.3, PAL.orange, 'flag', 0.6));
  const lf2 = chunks.leaf(A.x, A.z);
  lf2.at(A.x - A.half, Y + A.h + 3.1, A.z - A.half, 0.2, () => cloth(lf2, 1.6, 0.8, PAL.teal, 'flag', 0.5));

  // ---- bridge anchor posts ----
  g = chunks.solid(A.x, -62);
  const anchor = (x: number, y: number, z: number, ry: number) => g.at(x, y, z, ry, () => ropeAnchor(g));
  anchor(A.x, Y + A.h, A.z - A.half - 0.6, 0); anchor(B.x, Y + B.h, B.z + B.half + 0.4, 0);
  anchor(B.x - B.nestHalf + 0.05, Y + B.nest, B.z, Math.PI / 2); anchor(S.x + S.half - 0.1, Y + S.h, S.z, Math.PI / 2);
  // a threshold board laid over each end of both bridges: the end planks sink below the deck edge under the
  // hero's weight, and the board keeps that a short slope up onto the deck rather than a lip to find a jump for
  const lipBoard = (x: number, y: number, z: number, ry: number) => g.at(x, y, z, ry, () =>
    g.box(1.24, 0.06, 1.6, { at: [0.59, -0.18, 0], rot: [0, 0, -0.245], color: OAK, layer: T.TIMBER, col: true, tag: 'wood' }));
  lipBoard(A.x, Y + A.h, A.z - A.half - 0.7, Math.PI / 2); lipBoard(B.x, Y + B.h, B.z + B.half + 0.5, -Math.PI / 2);
  lipBoard(B.x - B.nestHalf, Y + B.nest, B.z, Math.PI); lipBoard(S.x + S.half, Y + S.h, S.z, 0);

  // ---- dressing on the flat ----
  g = chunks.solid(-200, -88);
  g.at(0, Y, 0, 0, () => {
    g.at(-193, 0, -47, 0, () => lampPost(g, 4, PAL.cyan, { double: true }));
    g.at(-194, 0, -74, 0, () => lampPost(g, 4, PAL.amber));
    g.at(-212, 0, -62, 0, () => lampPost(g, 4, PAL.cyan));
    g.at(-214, 0, -90, 0, () => lampPost(g, 4, PAL.amber));
    g.at(-196, 0, -42.5, 0.2, () => crateStack(g, rng, 6, { stripe: true }));
    g.at(-212.5, 0, -44, -0.4, () => { crateStack(g, rng, 4); barrel(g, 1, { x: 2.2 }); });
    g.at(-197, 0, -84, 0.6, () => { hayBale(g); hayBale(g, { x: 1.4, ry: 0.3 }); hayBale(g, { x: 0.7, y: 0.75, ry: -0.2 }); barrel(g, 0.9, { x: -1.3, z: 0.4 }); });
    g.at(-210, 0, -96, 0, () => crateStack(g, rng, 5, { stripe: true }));
    // gear shed: rope coils, chalk barrels
    g.at(-195.5, 0, -93, -Math.PI / 2, () => {
      g.box(6, 0.14, 4, { at: [0, 0.02, 0], color: 0xb98548, layer: T.PLANKS, uvScale: 0.6 });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(0.18, 3.0, 0.18, { at: [sx * 2.8, 1.5, sz * 1.8], color: PAL.woodDark, layer: T.PLANKS, col: true });
      g.box(6.6, 0.12, 4.8, { at: [0, 3.1, 0.2], rot: [0.14, 0, 0], color: PAL.orangeDeep, layer: T.CANVAS, uvScale: 0.6 });
      g.box(6, 2.3, 0.12, { at: [0, 1.25, -1.9], color: 0xa9753f, layer: T.PLANKS, uvScale: 0.7, col: true });
      for (let i = 0; i < 4; i++) g.torus(0.32, 0.07, 5, 12, { at: [-2.1 + i * 1.4, 1.7, -1.78], color: i % 2 ? 0xb89a6a : PAL.orange });
      barrel(g, 0.9, { x: -2, z: 0.4 }); barrel(g, 0.9, { x: 2.1, z: 0.6, color: PAL.cream as number });
      crate(g, 0.9, { x: 0.3, z: 0.2, ry: 0.3 });
    });
  });
}

// ---------------------------------------------------------------------------------------------
// Climbing mode
// ---------------------------------------------------------------------------------------------
class ClimbMode implements MoveMode {
  name: Locomotion = 'climb';
  s!: Surface; u = 0; y = 0;
  private mantle = 0; private from = new THREE.Vector3(); private to = new THREE.Vector3();
  private stepAcc = 0;
  cooldown = 0;
  private hint: () => void;
  private game: Game;
  constructor(game: Game) { this.game = game; this.hint = climbTips(game); }
  begin(s: Surface, u: number, y: number) {
    this.s = s; this.name = s.kind === 'ladder' ? 'ladder' : 'climb';
    this.u = clamp(u, -s.half, s.half); this.y = clamp(y, s.y0, s.y1 - 1.0); this.mantle = 0; this.stepAcc = 0;
    this.game.player.setMode(this);
    this.hint();
    s.onGrab?.();
  }
  enter(p: Player) { p.vel.set(0, 0, 0); p.grounded = false; this.game.sfx('ladder_step', { vol: 0.7 }); }
  private place(p: Player) {
    const s = this.s, fz = -s.nz, fx = -s.nx;
    const off = s.kind === 'ladder' ? 0.5 : 0.44;
    placePlayer(this.game, s.x + fz * this.u + s.nx * off, this.y, s.z - fx * this.u + s.nz * off);
    p.yaw = Math.atan2(fx, fz);
  }
  update(p: Player, dt: number) {
    const g = this.game, s = this.s, inp = g.input;
    if (this.mantle > 0) {
      this.mantle = Math.min(1, this.mantle + dt / 0.42);
      const k = this.mantle;
      const ky = Math.min(1, k * 1.7), kh = smooth(0.4, 1, k);
      placePlayer(g, lerp(this.from.x, this.to.x, kh), lerp(this.from.y, this.to.y, ky), lerp(this.from.z, this.to.z, kh));
      p.pose.climbPhase += dt * 1.5;
      if (k >= 1) { p.setMode(null); p.teleport(this.to.x, this.to.y + 0.02, this.to.z, p.yaw); this.cooldown = 0.5; g.sfx('land', { vol: 0.5 }); s.onTop?.(); }
      return;
    }
    const can = p.controllable && !p.dead;
    const my = can ? inp.moveY : 0, mx = can && s.kind === 'wall' ? inp.moveX : 0;
    const ladder = s.kind === 'ladder';
    const vy = my * (my > 0 ? (ladder ? 3.6 : 2.7) : (ladder ? 5.0 : 3.4));
    const vu = mx * 2.3;
    this.y += vy * dt; this.u = clamp(this.u + vu * dt, -s.half, s.half);
    p.vel.set(0, vy, 0);
    const moved = (Math.abs(vy) + Math.abs(vu)) * dt;
    p.pose.climbPhase += moved;
    this.stepAcc += moved;
    if (this.stepAcc > (ladder ? 0.68 : 0.8)) { this.stepAcc = 0; g.sfx(ladder ? 'ladder_step' : 'step_stone', { vol: 0.55, pitch: 0.9 + Math.random() * 0.25 }); if (!ladder && Math.random() < 0.5) { _v.set(p.pos.x - s.nx * 0.3, p.pos.y + 1.2, p.pos.z - s.nz * 0.3); g.fx.dust(_v, 1, 0.35, 0xf3e3c8); } }
    // bottom: step off
    if (this.y <= s.y0 && my < -0.2) {
      this.y = s.y0; this.place(p);
      p.setMode(null); p.teleport(p.pos.x + s.nx * 0.15, s.y0 + 0.02, p.pos.z + s.nz * 0.15, p.yaw); this.cooldown = 0.6;
      return;
    }
    this.y = Math.max(this.y, s.y0);
    // top: mantle over the edge
    if (this.y >= s.y1 - 1.0) {
      this.y = s.y1 - 1.0; this.place(p);
      this.from.copy(p.pos);
      const fz = -s.nz, fx = -s.nx;
      this.to.set(s.x + fz * this.u - s.nx * 0.75, s.y1, s.z - fx * this.u - s.nz * 0.75);
      this.mantle = 0.001;
      return;
    }
    // jump: push off
    if (can && inp.consume('jump')) {
      this.place(p);
      p.setMode(null);
      p.yaw = Math.atan2(s.nx, s.nz);
      p.launch(s.nx * 5.2, 6.6, s.nz * 5.2);
      this.cooldown = 0.55;
      g.sfx('jump');
      return;
    }
    this.place(p);
  }
  exit(p: Player) { p.vel.y = Math.max(0, p.vel.y); }
}

// ---------------------------------------------------------------------------------------------
// Rope bridges: a chain of kinematic plank segments that sag, sway and dip under the player
// ---------------------------------------------------------------------------------------------
interface Bridge { ax: number; ay: number; az: number; bx: number; by: number; bz: number; n: number; sag: number; alongX: boolean; load: number; tp: number; len: number; creak: number }

function bridgeSegMesh(seg: number, alongX: boolean): THREE.Mesh {
  return dynMesh((g) => {
    if (alongX) g.rotateY(Math.PI / 2);
    const count = Math.max(3, Math.round(seg / 0.48)), step = seg / count;
    for (let i = 0; i < count; i++) {
      const z = (i + 0.5) * step - seg / 2;
      g.box(1.76, 0.12, step - 0.024, { at: [0, -0.06, z], color: i % 3 === 1 ? 0x998165 : OAK, layer: T.TIMBER, uvScale: 0.60 });
      for (const side of [-1, 1]) g.cyl(0.035, 0.035, 0.016, 6, { at: [side * 0.68, 0.005, z], color: IRON, layer: T.METAL });
    }
    for (const side of [-1, 1]) {
      g.box(0.13, 0.14, seg, { at: [side * 0.73, -0.15, 0], color: OAK, layer: T.TIMBER });
      g.cyl(0.028, 0.028, 1.16, 6, { at: [side * 0.85, 0.445, 0], color: 0x957a54, layer: T.CANVAS });
      for (const y of [-0.11, 1.02]) g.sphere(0.067, 6, 4, { at: [side * 0.85, y, 0], color: 0xb6a07b, layer: T.CANVAS });
    }
  });
}

/** Four continuous ropes pass through the moving lashings and finish on the fixed mooring pins. */
function suspendBridge(game: Game, points: THREE.Vector3[], alongX: boolean) {
  const spans = points.length - 1;
  const rope = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 7),
    new THREE.MeshStandardMaterial({ color: 0xa78c65, roughness: 1 }), spans * 4);
  rope.name = 'Climb bridge ropes';
  rope.position.copy(points[0]);
  rope.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const start = new THREE.Vector3(), end = new THREE.Vector3(), axis = new THREE.Vector3();
  const pose = new THREE.Object3D();
  const update = () => {
    let instance = 0;
    for (const side of [-1, 1]) for (const y of [-0.11, 1.02]) {
      for (let i = 0; i <= spans; i++) {
        end.copy(points[i]).sub(rope.position);
        end[alongX ? 'z' : 'x'] += side * (i === 0 || i === spans ? 0.96 : 0.85);
        end.y += y;
        if (i > 0) {
          axis.subVectors(end, start);
          pose.scale.set(0.036, axis.length(), 0.036);
          pose.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, axis.normalize());
          pose.position.lerpVectors(start, end, 0.5);
          pose.updateMatrix();
          rope.setMatrixAt(instance++, pose.matrix);
        }
        start.copy(end);
      }
    }
    rope.instanceMatrix.needsUpdate = true;
  };
  update();
  rope.computeBoundingSphere();
  rope.boundingSphere!.radius += 1;
  game.scene.add(rope);
  return update;
}

export function start(game: Game) {
  const k = kit(game), terrain = game.terrain, pl = game.player;
  const course = new Course(game, 'climb', 'Summit Climb', 2);
  const mode = new ClimbMode(game);
  const startRun = () => {
    if (!course.running) course.start();
  };
  const mark = (n: number) => {
    if (!course.running || course.progress !== n - 1) return;
    course.checkpoint();
    game.hud.toast(n === 1 ? 'Tower top' : "Crow's nest", 'pb', n === 1 ? "Next · Crow's nest" : 'Ring the summit bell');
  };

  const sLadderY = terrain.h(S.x, S.z + S.half + 0.5);
  const surfaces: Surface[] = [
    { id: 'wallA', kind: 'wall', x: A.x + A.half + 0.05, z: A.z, nx: 1, nz: 0, half: A.half - 0.45, y0: Y + 0.35, y1: Y + A.h, onGrab: startRun, onTop: () => mark(1) },
    { id: 'ladderA', kind: 'ladder', x: A.x, z: A.z + A.half + 0.14, nx: 0, nz: 1, half: 0.3, y0: Y, y1: Y + A.h, onGrab: startRun, onTop: () => mark(1) },
    { id: 'ladderB', kind: 'ladder', x: B.x + B.nestHalf + 0.14, z: B.z, nx: 1, nz: 0, half: 0.3, y0: Y + B.h, y1: Y + B.nest, onTop: () => mark(2) },
    { id: 'ladderS', kind: 'ladder', x: S.x, z: S.z + S.half + 0.14, nx: 0, nz: 1, half: 0.3, y0: sLadderY + 0.2, y1: Y + S.h },
    { id: 'boulder', kind: 'wall', x: BOULDER.x + BOULDER.d / 2 + 0.13, z: BOULDER.z, nx: 1, nz: 0, half: BOULDER.w / 2 - 0.4, y0: Y, y1: Y + BOULDER.h + 0.12 },
  ];
  (game as any).climbs.push(...surfaces);
  for (const s of surfaces) {
    const fz = -s.nz, fx = -s.nx;
    const uOf = () => (pl.pos.x - s.x) * fz + (pl.pos.z - s.z) * -fx;
    game.interact.add({
      id: 'climb#' + s.id, pos: new THREE.Vector3(s.x + s.nx * 0.7, s.y0 + 0.2, s.z + s.nz * 0.7), radius: s.kind === 'wall' ? s.half + 1.0 : 1.7, icon: 'grapple', priority: 0.5,
      label: s.kind === 'wall' ? 'Climb' : 'Climb the ladder', enabled: () => !pl.mode && pl.pos.y < s.y0 + 1.5,
      onUse: () => mode.begin(s, uOf(), s.y0 + 0.05),
    });
    game.interact.add({
      id: 'climbdown#' + s.id, pos: new THREE.Vector3(s.x - s.nx * 0.8, s.y1 + 0.2, s.z - s.nz * 0.8), radius: s.kind === 'wall' ? s.half + 0.6 : 1.6, icon: 'grapple',
      label: 'Climb down', enabled: () => { if (pl.mode || !pl.grounded || Math.abs(pl.pos.y - s.y1) > 0.8) return false; const d = (pl.pos.x - s.x) * s.nx + (pl.pos.z - s.z) * s.nz; return d > -1.9 && d < 0.3 && Math.abs(uOf()) < s.half + 0.5; },
      onUse: () => mode.begin(s, uOf(), s.y1 - 1.05),
    });
  }

  // ---- bridges ----
  const bridges: Bridge[] = [
    { ax: A.x, ay: Y + A.h, az: A.z - A.half - 0.75, bx: B.x, by: Y + B.h, bz: B.z + B.half + 0.55, n: 9, sag: 0.75, alongX: false, load: 0, tp: 0.5, len: 0, creak: 0 },
    { ax: B.x - B.nestHalf - 0.05, ay: Y + B.nest, az: B.z, bx: S.x + S.half + 0.05, by: Y + S.h, bz: S.z, n: 10, sag: 0.9, alongX: true, load: 0, tp: 0.5, len: 0, creak: 0 },
  ];
  const rigging: (() => void)[] = [];
  for (const b of bridges) {
    const knots = [new THREE.Vector3(b.ax + (b.alongX ? 0.1 : 0), b.ay, b.az + (b.alongX ? 0 : 0.15))];
    b.len = Math.hypot(b.bx - b.ax, b.bz - b.az);
    const seg = b.len / b.n;
    for (let i = 0; i < b.n; i++) {
      const mesh = bridgeSegMesh(seg, b.alongX); game.scene.add(mesh);
      const t = (i + 0.5) / b.n, w = Math.sin(Math.PI * t);
      const half: [number, number, number] = b.alongX ? [seg / 2 + 0.03, 0.08, 0.85] : [0.85, 0.08, seg / 2 + 0.03];
      const m = game.movers.add(mesh, half, (time, out) => {
        const sway = Math.sin(time * 0.9 + i * 0.28) * (0.1 + 0.16 * b.load) * w;
        const dip = b.load * 0.32 * Math.exp(-Math.pow((t - b.tp) * b.n / 2.4, 2)) * (0.35 + 0.65 * w) + Math.sin(time * 2.1 + i * 0.7) * 0.035 * w;
        out.set(lerp(b.ax, b.bx, t) + (b.alongX ? 0 : sway), lerp(b.ay, b.by, t) - b.sag * w - dip, lerp(b.az, b.bz, t) + (b.alongX ? sway : 0));
      }, { tag: 'wood', offsetY: -0.08 });
      knots.push(mesh.position);
      // each plank segment lies on the chord of the hanging curve, not flat: flat ones stood a step of 0.2 to 0.4 m
      // above the one before on the climb to either end (the summit lip among them), and the hero stopped dead there
      {
        const yAt = (u: number) => lerp(b.ay, b.by, u) - b.sag * Math.sin(Math.PI * u);
        const slope = Math.atan2(yAt((i + 1) / b.n) - yAt(i / b.n), seg);
        const tilt = b.alongX ? Math.sign(b.bx - b.ax) * slope : -Math.sign(b.bz - b.az) * slope;
        if (b.alongX) mesh.rotation.z = tilt; else mesh.rotation.x = tilt;
        _q.setFromEuler(mesh.rotation);
        m.collider.setRotationWrtParent(_q);
      }
      // rope rails so you cannot simply stroll off the side
      for (const s of [-1, 1]) game.physics.world.createCollider((b.alongX ? RAPIER.ColliderDesc.cuboid(seg / 2 + 0.03, 0.75, 0.04).setTranslation(0, 0.7, s * 0.88) : RAPIER.ColliderDesc.cuboid(0.04, 0.75, seg / 2 + 0.03).setTranslation(s * 0.88, 0.7, 0)), m.body);
    }
    knots.push(new THREE.Vector3(b.bx - (b.alongX ? 0.15 : 0), b.by, b.bz - (b.alongX ? 0 : 0.15)));
    rigging.push(suspendBridge(game, knots, b.alongX));
  }

  // ---- summit bell ----
  const bell = dynMesh((g) => {
    g.box(0.06, 0.5, 0.06, { at: [0, -0.25, 0], color: PAL.slateDark });
    g.lathe([[0.0, -0.45], [0.16, -0.5], [0.24, -0.7], [0.3, -1.0], [0.42, -1.18], [0.4, -1.22], [0.0, -1.22]], 14, { color: 0xffc04a, layer: T.METAL, emit: 0.25 });
    g.sphere(0.09, 8, 6, { at: [0, -1.2, 0], color: PAL.slateDark, layer: T.METAL });
    g.box(0.02, 0.8, 0.02, { at: [0, -1.6, 0], color: 0xb89a6a });
  });
  bell.position.set(S.x - 2.2, Y + S.h + 2.95, S.z - 1.6); game.scene.add(bell);
  let bellW = 0, bellA = 0;
  game.interact.add({
    id: 'climb_bell', pos: new THREE.Vector3(S.x - 1.6, Y + S.h + 0.3, S.z - 1.6), radius: 2.2, icon: 'star', priority: 1, label: 'Ring the summit bell',
    onUse: () => {
      pl.action = 'interact'; pl.actionT = 0;
      bellW += 5.5; game.sfx('checkpoint', { pitch: 0.62 }); game.sfx('checkpoint', { pitch: 0.47, delay: 0.42, vol: 0.8 }); game.haptic(20);
      _v.set(S.x - 2.2, Y + S.h + 1.9, S.z - 1.6); game.fx.ring(_v, 3, 0xffc04a, 0.6, 2);
      if (course.running) {
        if (course.progress === 2) course.finish();
        else game.hud.toast('Climb unfinished', 'warn', course.progress ? "Reach the crow's nest first" : 'Climb the first tower');
      }
      if (game.state.markFound('vista_climb')) { game.hud.banner('SUMMIT LEDGE', 'The whole yard at your feet', ''); game.sfx('vista'); game.state.addXp(50 + 12 * game.state.d.level); }
    },
  });

  // ---- auto-grab: run or jump into a climbable surface ----
  let push = 0;
  game.addSystem({
    update(dt: number) {
      if (!near(game, -212, -68, 80)) { if (course.running) course.cancel(true); return; }
      mode.cooldown = Math.max(0, mode.cooldown - dt);
      // bell swing
      bellW += (-bellA * 30 - bellW * 1.6) * dt; bellA += bellW * dt; bell.rotation.x = clamp(bellA, -0.9, 0.9);
      for (const update of rigging) update();
      // bridge load
      for (const b of bridges) {
        const dx = b.bx - b.ax, dz = b.bz - b.az;
        const t = ((pl.pos.x - b.ax) * dx + (pl.pos.z - b.az) * dz) / (b.len * b.len);
        const lat = Math.abs((pl.pos.x - b.ax) * dz - (pl.pos.z - b.az) * dx) / b.len;
        const on = t > -0.02 && t < 1.02 && lat < 1.3 && Math.abs(pl.pos.y - lerp(b.ay, b.by, clamp(t, 0, 1))) < 1.8 && pl.grounded;
        b.load = damp(b.load, on ? 1 : 0, on ? 6 : 2, dt);
        if (on) { b.tp = clamp(t, 0, 1); b.creak -= dt * (0.4 + pl.speed2d * 0.25); if (b.creak <= 0) { b.creak = 1.1 + Math.random() * 0.8; game.sfx('rope_creak', { pos: pl.pos, vol: 0.55 }); } }
      }
      if (course.running && Math.hypot(pl.pos.x + 212, pl.pos.z + 66) > 60) course.cancel();
      if (pl.mode || !pl.controllable || pl.dead || mode.cooldown > 0) { push = 0; return; }
      const inp = game.input, mag = Math.hypot(inp.moveX, inp.moveY);
      if (mag < 0.4) { push = 0; return; }
      game.cameraRig.forward(_f);
      const wx = (-_f.z * inp.moveX + _f.x * inp.moveY) / mag, wz = (_f.x * inp.moveX + _f.z * inp.moveY) / mag;
      let hit: Surface | null = null, hu = 0;
      for (const s of surfaces) {
        const dx = pl.pos.x - s.x, dz = pl.pos.z - s.z;
        const dist = dx * s.nx + dz * s.nz;
        if (dist < 0.15 || dist > 0.8) continue;
        const fz = -s.nz, fx = -s.nx, u = dx * fz - dz * fx;
        if (Math.abs(u) > s.half + 0.25 || pl.pos.y < s.y0 - 0.4 || pl.pos.y > s.y1 - 1.3) continue;
        if (wx * fx + wz * fz < 0.55) continue;
        hit = s; hu = u; break;
      }
      if (!hit) { push = 0; return; }
      push += dt;
      if (!pl.grounded || push > 0.22) { push = 0; mode.begin(hit, hu, Math.max(pl.pos.y, hit.y0 + 0.02)); }
    },
  });

  k.cog('cog_climb_boulder', BOULDER.x, Y + BOULDER.h + 1.3, BOULDER.z, 'Top of the warm-up boulder');
  k.cog('cog_climb_nest', B.x - 1.2, Y + B.nest + 1.3, B.z + 1.2, "In the crow's nest");
  k.chest('climb_summit', S.x + 2.4, Y + S.h, S.z + 2.3, -Math.PI / 2 - 0.4, { scrip: 110, items: [['wire', 3], ['kit', 1]], xp: 90 }, { label: 'Open summit cache' });
  game.pois.push({ id: 'climb', x: A.x + A.half + 1.5, z: A.z, icon: 'grapple', label: 'Climb Yard', color: '#ffb347', big: true });
  game.pois.push({ id: 'climb_summit', x: S.x, z: S.z, icon: 'star', label: 'Summit Ledge', color: '#5ef0ff' });
  if (game.dev) (window as any).waClimb = { mode, surfaces, course, bridges };
}
