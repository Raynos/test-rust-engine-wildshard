import * as THREE from 'three';
import type { RAPIER } from '../core/physics.ts';
import { angleDiff, clamp, damp, rand, smooth } from '../core/util.ts';
import { ENEMIES } from '../data/enemies.ts';
import type { RobotKind, RobotVariant } from '../../cuts/types.ts';
import type { Game, System } from '../../cuts/types.ts';
import { SP } from '../gfx/fx.ts';
import { Geo } from '../gfx/geo.ts';
import { worldMat } from '../gfx/material.ts';
import { T } from '../gfx/textures.ts';
import { addEmitter } from '../../cuts/game.ts';
import { GUIDE_INTERIOR, GUIDE_TARGETS } from '../../cuts/game.ts';
import type { Target } from '../../cuts/types.ts';
import type { Mob } from '../../cuts/types.ts';
import type { InteriorLook } from './environment.ts';
import { pixelText } from './props.ts';
import { chestBody, chestHinge, chestLid } from './strongbox.ts';
import { TransferLift } from './transferlift.ts';
import { climbFaces } from './workings-climb.ts';
import { bronze, steel } from './workings-ironwork.ts';
import { BAYS, BENCHES, BOARD, buildWorkingsShell, CAGE, CARRY, DOOR23, HEAD, floorAt, HOIST, LIFT_X, MAST, MOUTH, PIT_LADDER, PITCH1, PITCH2, R1, R2, R3, X, Y } from './workings-build.ts';

/**
 * The High Workings: the quarry dungeon up the Plumb Heights' west cliff, 150 m up in the cube.
 *   outside: scramble up the first bench, ladder up the second, ride the cage in at the mouth
 *   WINDING ROOM: load the counterweight to 6 T with the jib crane (it lifts 4 T at most), release the hoist brake
 *   THE BENCHES: four quarry benches stepping up over a pit; each wakes its robots, and a robot shoved or charging
 *     over the edge falls to the pit floor and breaks
 *   THE CROWN: the Counterweight, a plated Pallet Jack, under a travelling crane whose load trails the player.
 *     Dropped on it, the load cracks the plating open; then the chest, and the cage down.
 * Progress is saved in flags (hw_stage 0..3, hw_cage, hw_benches, hw_chest); re-entering resumes at the room
 * reached.
 */
const LOOK: InteriorLook = { fog: 0x344c60, fogD: 0.0036, hemiSky: 0xbdd9f2, hemiGround: 0x78665b, hemiI: 1.44, exposure: 1.08, light: 0xffe4c5, lightI: 2.6, lightDir: [0.85, 1, 0.27] };
const ARRIVE = { x: X, z: 95, yaw: Math.PI };
const NEED = 6, JIB = 4, TOP = R1.gallery - 0.06;
const BLOCK_SIZE: Record<number, number> = { 1: 0.8, 2: 1.0, 4: 1.2, 5: 1.3 };
/** each bench's robots, bottom to top: [kind, count, variant, name] */
const GROUPS: Array<Array<[RobotKind, number, RobotVariant?, string?]>> = [
  [['mite', 4], ['pallet', 1]],
  [['pallet', 3], ['mite', 2]],
  [['drone', 3], ['mite', 2]],
  [['pallet', 1, 'elite', 'Bench Foreman'], ['welder', 1], ['mite', 2]],
];
const PLATED = [0.3, 0.3, 0.38];
/** the stairs between benches run up the west wall */
const STAIR_X = R2.x0 + 1.2;
type Stage = 'idle' | 'hoist' | 'benches' | 'bossWait' | 'boss' | 'done';

interface Block { i: number; t: number; size: number; mesh: THREE.Mesh; where: 'bay' | 'cage' | 'hook'; col: RAPIER.Collider | null }
interface Step { th?: number; r?: number; hy?: number; dur: number; then?: () => void }
interface BenchMob { mob: Mob; bench: number; fall: number | null }
const polar = (x: number, z: number) => ({ th: Math.atan2(x - MAST.x, z - MAST.z), r: Math.hypot(x - MAST.x, z - MAST.z) });
const _v = new THREE.Vector3();

export function build(game: Game) { buildWorkingsShell(game); }

export class Workings implements System {
  stage: Stage = 'idle';
  private group = new THREE.Group();
  private t = 0;
  // ---- winding room
  private blocks: Block[] = [];
  private stack: Block[] = [];
  private boom = new THREE.Group(); private trolley!: THREE.Mesh; private cable!: THREE.Mesh; private hook!: THREE.Mesh;
  private crane = { th: polar(CAGE.x, CAGE.z).th + 0.9, r: 5, hy: CARRY };
  private from = { th: 0, r: 0, hy: 0 }; private step: Step | null = null; private stepT = 0; private q: Step[] = [];
  private carry: Block | null = null;
  private cage = new THREE.Group(); private cageRope!: THREE.Mesh;
  private platform!: THREE.Mesh; private hoistRopes: THREE.Mesh[] = [];
  private dockPins: THREE.Mesh[] = [];
  private hoistY = 0; private hq: Array<{ y: number; dur: number; shake?: number; then?: () => void }> = []; private hStep: { y: number; dur: number; shake?: number; then?: () => void } | null = null;
  private hFrom = 0; private hT = 0; private hWait = 0;
  private lamps: THREE.MeshBasicMaterial[] = [];
  private brakePos = new THREE.Vector3();
  // ---- benches
  private groups: Array<{ spawned: boolean; mobs: Mob[] }> = GROUPS.map(() => ({ spawned: false, mobs: [] }));
  private benchMobs = new Map<THREE.Vector3, BenchMob>();
  private toldEdge = false;
  private door!: { mesh: THREE.Group; col: RAPIER.Collider | null; open: number; want: boolean };
  // ---- crown
  private boss: Mob | null = null; private plateT = 0;
  private bridge = new THREE.Group(); private ctrolley!: THREE.Mesh; private ccable!: THREE.Mesh; private load!: THREE.Mesh; private ring!: THREE.Mesh;
  private lag = new THREE.Vector3(); private cx = 0; private cz = 20;
  private loadState: 'up' | 'drop' | 'down' | 'rehoist' = 'up'; private loadT = 0; private loadY = 6;
  private rubbleT = 0; private dropMin = Infinity;
  private dropPos = new THREE.Vector3();
  private chest = new THREE.Group(); private chestLid!: THREE.Mesh; private chestOpen = 0;
  private exitLift!: TransferLift;

  private game: Game;
  constructor(game: Game) { this.game = game;
    const g = game;
    g.scene.add(this.group); this.group.visible = false;
    for (const n of ['workings', 'workings_roof']) { const m = g.chunks.namedMeshes.get(n); if (m) m.castShadow = false; }
    g.floors.push((x, z, y) => (g.interior === 'workings' ? Y + floorAt(x - X, z, y - Y) : null));
    this.buildOutside();
    this.buildWinding();
    // out of the Benches' pit: the ladder up the first bench's face
    climbFaces(g, [{ id: 'hw_pit', kind: 'ladder', x: X + PIT_LADDER.x, z: PIT_LADDER.z, nx: 1, nz: 0, half: 0.45, y0: Y, y1: Y + BENCHES[0].y }], () => g.interior === 'workings');
    this.buildCrown();
    // the door from the top bench into the Crown: an iron grille that rises into the lintel
    {
      const mesh = new THREE.Group(), lg = new Geo(), w = DOOR23.w, h = DOOR23.h;
      for (let x = -w / 2 + 0.17; x < w / 2; x += 0.34) lg.box(0.08, h, 0.08, { at: [x, h / 2, 0], color: 0x3d3a35, layer: T.METAL });
      for (const y of [0.4, h * 0.5, h - 0.3]) lg.box(w, 0.14, 0.12, { at: [0, y, 0], color: 0x4c4944, layer: T.METAL });
      mesh.add(lg.mesh(worldMat()));
      mesh.position.set(X + DOOR23.x, Y + DOOR23.y, DOOR23.z); this.group.add(mesh);
      this.door = { mesh, col: null, open: 1, want: true };
    }
    // the guide: the next thing to do, inside and out
    GUIDE_INTERIOR.workings = () => this.guideTarget();
    GUIDE_TARGETS.push((key) => {
      if (key === 'flag:hw_in') return this.outsideTarget();
      if (key === 'flag:hw_clear' && !g.interior) return g.state.flag('hw_in') ? this.outsideTarget() : null;
      return null;
    });
    g.pois.push({ id: 'workings', x: MOUTH.foot.x, z: MOUTH.foot.z, icon: 'shield', label: 'High Workings', color: '#ffb35e', big: true });
    g.addSystem(this);
  }

  // ======================================================================= outside
  private buildOutside() {
    const g = this.game, footY = g.terrain.h(PITCH1.x + 0.6, PITCH1.z);
    const near = () => !g.interior && Math.abs(g.player.pos.x - 128) < 14 && Math.abs(g.player.pos.z - 90) < 14;
    // (the scramble begins 0.6 m under the ground at its middle: at its right edge the ground lies that much lower, and whoever climbs down there would drop)
    climbFaces(g, [
      { id: 'hw_scramble', kind: 'wall', x: PITCH1.x, z: PITCH1.z, nx: 1, nz: 0, half: PITCH1.half, y0: footY - 0.6, y1: MOUTH.bench },
      { id: 'hw_ladder', kind: 'ladder', x: PITCH2.x, z: PITCH2.z, nx: 1, nz: 0, half: 0.45, y0: MOUTH.bench, y1: MOUTH.y, onTop: () => this.reachedMouth() },
    ], near);
    // The cage also reaches the ladder landing. Let the nearer prompt win
    // there so Climb down is available at the striped gate.
    g.interact.add({ id: 'hw_mouth', pos: new THREE.Vector3(LIFT_X + 0.9, MOUTH.y + 1, MOUTH.z), radius: 3.4, icon: 'star',
      label: 'Ride the cage up to the High Workings', enabled: () => !g.interior, onUse: () => { this.reachedMouth(); this.enter(); } });
    g.triggers.add({ x: LIFT_X + 1.4, y: MOUTH.y + 1, z: MOUTH.z, half: [1.6, 1.4, 3.4], onEnter: () => this.reachedMouth() });
    addEmitter(g, { loop: 'portal', x: LIFT_X - 0.5, y: MOUTH.y + 2, z: MOUTH.z, r: 12, vol: 0.3 });
  }
  private reachedMouth() {
    const st = this.game.state;
    if (!st.flag('hw_in')) { st.setFlag('hw_in'); this.game.hud.toast('The cliff mouth', 'good', 'The cage rides up to the High Workings'); }
  }
  private outsideTarget(): Target {
    const p = this.game.player.pos;
    return p.y > MOUTH.bench - 0.5 && p.x < PITCH1.x + 0.5 && Math.abs(p.z - MOUTH.z) < 6
      ? { x: LIFT_X + 1, z: MOUTH.z, y: MOUTH.y + 2.2, label: 'Cliff mouth' }
      : { x: PITCH1.x + 1.2, z: PITCH1.z, y: this.game.terrain.h(PITCH1.x + 1.2, PITCH1.z) + 2.2, label: 'Climb to the mouth' };
  }

  // ======================================================================= winding room
  private buildWinding() {
    const g = this.game;
    // arrival: the cage from the mouth, and the way back down
    new TransferLift(g, this.group, X, Y + 0.02, 97.2, Math.PI, 1.1, 'Cliff Mouth', 'HIGH WORKINGS  ·  DOWN CAGE', false, 1);
    g.interact.add({ id: 'hw_leave', pos: new THREE.Vector3(X, Y + 1, 96.6), radius: 2.6, icon: 'star', label: 'Take the cage down', enabled: () => g.interior === 'workings', onUse: () => this.leave() });
    // ballast blocks, tons painted on four faces
    BAYS.forEach((b, i) => {
      const s = BLOCK_SIZE[b.t], bg = new Geo();
      bg.box(s, s, s, { color: b.t === 5 ? 0x8a8178 : 0xa49884, layer: T.CONCRETE, uvScale: 0.6, bevel: 0.04 });
      bg.box(s + 0.02, 0.1, s + 0.02, { at: [0, s * 0.32, 0], color: b.t > JIB ? 0xc8452e : 0xd4b04a, layer: T.STRIPE });
      // A recessed lifting eye with a clear opening for the hook.
      for (const side of [-1, 1]) bg.box(0.085, 0.26, 0.12, { ...steel, at: [side * 0.2, s / 2 + 0.13, 0] });
      bg.box(0.485, 0.08, 0.12, { ...steel, at: [0, s / 2 + 0.26, 0] });
      for (let k = 0; k < 4; k++) bg.at(0, -s * 0.08, 0, k * Math.PI / 2, () => { bg.push().translate(0, 0, s / 2 + 0.01); pixelText(bg, `${b.t} T`, s * 0.055, { color: 0x24211d }); bg.pop(); });
      const mesh = bg.mesh(worldMat()); this.group.add(mesh);
      const blk: Block = { i, t: b.t, size: s, mesh, where: 'bay', col: null };
      this.blocks.push(blk);
      g.interact.add({ id: 'hw_block' + i, pos: new THREE.Vector3(X + b.x, Y + 1, b.z), radius: 2.3, icon: 'cog',
        label: () => `Hoist the ${b.t} T block`, enabled: () => this.canWork() && blk.where === 'bay', onUse: () => this.hoistBlock(blk) });
    });
    g.interact.add({ id: 'hw_cage', pos: new THREE.Vector3(X + CAGE.x, Y + 1, CAGE.z + CAGE.well + 0.7), radius: 2.4, icon: 'cog',
      label: () => `Lift the ${this.stack[this.stack.length - 1]?.t ?? 0} T block out`, enabled: () => this.canWork() && this.stack.length > 0, onUse: () => this.unloadBlock() });
    g.interact.add({ id: 'hw_brake', pos: this.brakePos, radius: 2.6, icon: 'cog', priority: 0.6,
      label: 'Release the hoist brake', enabled: () => this.canWork(), onUse: () => this.releaseBrake() });
    // once it runs: a rider works it from the deck, and it comes down (or up) to whoever waits at the other end
    g.interact.add({ id: 'hw_ride', pos: this.brakePos, radius: 2.2, icon: 'cog', priority: 0.6,
      label: () => (this.hoistY > TOP / 2 ? 'Ride the hoist down' : 'Ride the hoist up'), enabled: () => this.canRide() && this.onPlatform(), onUse: () => this.moveHoist() });
    // the jib: mast head, boom along +z, a trolley, the cable and the hook block
    {
      const bg = new Geo(), L = MAST.boom;
      bg.box(0.5, 0.6, L + 0.4, { at: [0, 0, L / 2], color: 0xc49a3a, layer: T.METAL, bevel: 0.03 });
      for (let z = 0.6; z < L; z += 0.8) bg.box(0.52, 0.06, 0.06, { at: [0, -0.28, z], color: 0x7b6233, layer: T.METAL });
      bg.box(0.5, 0.5, 3.0, { at: [0, 0, -1.5], color: 0xc49a3a, layer: T.METAL });
      bg.box(1.2, 1.0, 1.0, { at: [0, -0.6, -2.6], color: 0x7d776c, layer: T.CONCRETE, bevel: 0.04 });
      bg.beam([0, 0.3, -2.8], [0, 2.2, 0], 0.08, 0.08, { color: 0x4c4944, layer: T.METAL });
      bg.beam([0, 2.2, 0], [0, 0.3, L], 0.08, 0.08, { color: 0x4c4944, layer: T.METAL });
      bg.cyl(0.3, 0.3, 2.3, 10, { at: [0, 1.1, 0], color: 0x4c4944, layer: T.METAL });
      this.boom.add(bg.mesh(worldMat()));
      this.boom.position.set(X + MAST.x, Y + MAST.boomY, MAST.z); this.group.add(this.boom);
      const tg = new Geo(); tg.box(0.7, 0.35, 0.8, { color: 0x4c4944, layer: T.METAL, bevel: 0.03 });
      this.trolley = tg.mesh(worldMat()); this.trolley.position.y = -0.45; this.boom.add(this.trolley);
      this.cable = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1, 0.05).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ color: 0x23211e }));
      this.group.add(this.cable);
      const hg = new Geo(); hg.box(0.42, 0.4, 0.3, { at: [0, 0.2, 0], color: 0xd4b04a, layer: T.STRIPE, bevel: 0.03 }); hg.torus(0.16, 0.04, 6, 12, { at: [0, -0.05, 0], color: 0x4c4944, layer: T.METAL });
      this.hook = hg.mesh(worldMat()); this.group.add(this.hook);
    }
    // the counterweight cage, hung by one rope at its west side
    {
      const cg = new Geo(), w = 1.9, h = 2.4;
      cg.box(w, 0.16, w, { at: [0, -0.08, 0], color: 0x4c4944, layer: T.METAL });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cg.box(0.1, h, 0.1, { at: [sx * w / 2, h / 2, sz * w / 2], color: 0x3d3a35, layer: T.METAL });
      for (const y of [1.1, h]) for (const s of [-1, 1]) { cg.box(w, 0.08, 0.08, { at: [0, y, s * w / 2], color: 0x3d3a35, layer: T.METAL }); cg.box(0.08, 0.08, w, { at: [s * w / 2, y, 0], color: 0x3d3a35, layer: T.METAL }); }
      cg.box(0.12, 0.7, 0.12, { at: [CAGE.rope, h + 0.3, 0], color: 0x3d3a35, layer: T.METAL });
      this.cage.add(cg.mesh(worldMat()));
      this.cage.position.set(X + CAGE.x, Y + 0.1, CAGE.z); this.group.add(this.cage);
      this.cageRope = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1, 0.05).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0x23211e }));
      this.group.add(this.cageRope);
    }
    // the hoist platform: a rideable deck between its two ropes
    {
      const pg = new Geo(), w = HOIST.half * 2;
      pg.box(w, 0.5, w, { at: [0, -0.25, 0], color: 0x8e6e4c, layer: T.PLANKS, uvScale: 0.45 });
      for (const s of [-1, 1]) pg.box(w + 0.05, 0.14, 0.14, { at: [0, 0.07, s * (w / 2 - 0.07)], color: 0xd4b04a, layer: T.STRIPE });
      for (const s of [-1, 1]) pg.box(0.12, 1.1, 0.12, { at: [s * (w / 2 - 0.1), 0.55, 0], color: 0x3d3a35, layer: T.METAL });
      pg.box(0.3, 0.9, 0.2, { ...steel, at: [w / 2 - 0.3, 0.45, -0.98] });
      pg.box(0.06, 0.6, 0.06, { at: [w / 2 - 0.3, 1.1, -0.98], rot: [0.4, 0, 0], color: 0xc8452e, layer: T.METAL });
      // Sliding bolts go through the deck cheeks into the two landing posts.
      // Their green bands emerge from the sleeves only when seated.
      const bolt = new Geo();
      bolt.box(0.76, 0.16, 0.16, bronze);
      bolt.box(0.19, 0.17, 0.17, { at: [0, 0, 0], color: 0x61ffb6, emit: 1.8 });
      bolt.box(0.1, 0.36, 0.24, { ...bronze, at: [-0.36, 0.08, 0] });
      for (const s of [-1, 1]) {
        pg.box(0.39, 0.62, 0.38, { ...steel, at: [s * 1.34, 0.31, -1.48], bevel: 0.03 });
        pg.box(0.44, 0.29, 0.43, { ...bronze, at: [s * 1.34, 0.48, -1.48] });
      }
      this.platform = pg.mesh(worldMat()); this.group.add(this.platform);
      const pin = bolt.mesh(worldMat());
      this.dockPins = [pin, pin.clone()];
      this.platform.add(...this.dockPins);
      this.dockPins[0].rotation.y = Math.PI;
      g.movers.add(this.platform, [HOIST.half, 0.25, HOIST.half], (_t, out) => { out.set(X + HOIST.x, Y + 0.06 + this.hoistY, HOIST.z); }, { tag: 'wood', offsetY: -0.25 });
      for (let i = 0; i < 2; i++) {
        const rope = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1, 0.05).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0x23211e }));
        this.group.add(rope); this.hoistRopes.push(rope);
      }
    }
    // the load board's six lamps
    for (let i = 0; i < NEED; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x1d1b18 });
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), mat);
      lamp.position.set(X + BOARD.x + (i - 2.5) * 0.36, Y + BOARD.y - 0.12, BOARD.z - 0.02);
      this.group.add(lamp); this.lamps.push(mat);
    }
  }
  private canWork() { return this.game.interior === 'workings' && this.stage === 'hoist' && !this.step && !this.q.length && !this.hStep && !this.hq.length; }
  private tons() { return this.stack.reduce((a, b) => a + b.t, 0); }
  private bayPos(b: Block, out: THREE.Vector3) { const bay = BAYS[b.i]; return out.set(X + bay.x, Y + 0.07 + b.size / 2, bay.z); }
  private place(b: Block, where: 'bay' | 'cage') {
    const g = this.game;
    b.where = where;
    if (b.col) { g.physics.remove(b.col); b.col = null; }
    if (where === 'bay') { this.bayPos(b, b.mesh.position); b.col = g.physics.toggle(g.physics.addBox(b.mesh.position.x, b.mesh.position.y, b.mesh.position.z, b.size / 2, b.size / 2, b.size / 2)); }
    b.mesh.rotation.set(0, 0, 0);
  }
  /** Local height of the top of the cage's stack. */
  private stackTop() { return 0.1 - this.hoistY + this.stack.reduce((a, b) => a + b.size, 0); }
  private hoistBlock(b: Block) {
    const g = this.game, bay = BAYS[b.i], p = polar(bay.x, bay.z), c = polar(CAGE.x, CAGE.z), grab = 0.07 + b.size + 0.25;
    g.sfx('lift_start', { pos: this.boom.position, vol: 0.6 });
    this.q.push({ th: p.th, r: p.r, hy: CARRY, dur: this.swingDur(p.th, p.r) }, { hy: grab, dur: 0.9, then: () => { b.where = 'hook'; this.carry = b; if (b.col) { g.physics.remove(b.col); b.col = null; } } });
    if (b.t > JIB) {
      // over the jib's rating: it takes the strain, groans, and lets go
      this.q.push({ hy: grab + 0.12, dur: 0.6, then: () => {
        g.cameraRig.shake(0.25); g.sfx('ui_error'); g.sfx('enemy_crash', { pos: this.hook.position, vol: 0.5 });
        g.hud.toast(`${b.t} T is over the jib's ${JIB} T rating`, 'warn', 'It will not lift that block');
      } }, { hy: grab, dur: 0.5, then: () => { this.carry = null; this.place(b, 'bay'); } }, { hy: CARRY, dur: 0.9 });
      return;
    }
    this.q.push({ hy: CARRY, dur: 1.1 }, { th: c.th, r: c.r, dur: this.swingDur(c.th, c.r, p.th, p.r) },
      { hy: this.stackTop() + b.size + 0.25, dur: 1.0, then: () => {
        this.carry = null; this.stack.push(b); this.place(b, 'cage'); this.saveCage();
        g.sfx('enemy_crash', { pos: this.cage.position, vol: 0.35 }); g.fx.dust(this.cage.position, 4, 0.6, 0xbdb19a);
        this.reportLoad();
      } }, { hy: CARRY, dur: 0.9 });
  }
  private unloadBlock() {
    const g = this.game, b = this.stack[this.stack.length - 1]; if (!b) return;
    const bay = BAYS[b.i], p = polar(bay.x, bay.z), c = polar(CAGE.x, CAGE.z);
    g.sfx('lift_start', { pos: this.boom.position, vol: 0.6 });
    this.q.push({ th: c.th, r: c.r, hy: CARRY, dur: this.swingDur(c.th, c.r) }, { hy: this.stackTop() + 0.25, dur: 1.0, then: () => { this.stack.pop(); b.where = 'hook'; this.carry = b; this.saveCage(); this.reportLoad(); } },
      { hy: CARRY, dur: 1.0 }, { th: p.th, r: p.r, dur: this.swingDur(p.th, p.r, c.th, c.r) },
      { hy: 0.07 + b.size + 0.25, dur: 1.0, then: () => { this.carry = null; this.place(b, 'bay'); g.sfx('enemy_crash', { pos: b.mesh.position, vol: 0.3 }); } }, { hy: CARRY, dur: 0.9 });
  }
  private swingDur(th: number, r: number, th0 = this.crane.th, r0 = this.crane.r) { return clamp(0.5 + Math.abs(angleDiff(th0, th)) * 0.55 + Math.abs(r - r0) * 0.08, 0.6, 2.2); }
  private reportLoad() {
    const n = this.tons(), g = this.game;
    g.hud.toast(`Cage ${n} / ${NEED} T`, n === NEED ? 'good' : 'info',
      n === NEED ? 'Release the brake' : this.nextBallast() ? 'Add ballast' : 'Lift the top block out');
  }
  /** Only suggest a block if the remaining bays can finish the load.
   * The 1 T block fits, but its 5 T partner exceeds the jib rating. */
  private nextBallast() {
    const need = NEED - this.tons();
    // While unloading, reportLoad runs as soon as the hook clears the cage.
    const free = this.blocks.filter(b => b.where !== 'cage' && b.t <= JIB);
    return free.find(b => b.t === need) ?? free.find(b => free.some(other => other !== b && other.t + b.t === need));
  }
  /** The cage's blocks in the order they went in, as bay numbers (bays 1..4): 34 is the 2 T, then the 4 T. */
  private saveCage() { this.game.state.setFlag('hw_cage', Number(this.stack.map((b) => b.i + 1).join('') || 0)); }
  private releaseBrake() {
    const g = this.game, n = this.tons();
    g.sfx('gate_open', { pos: this.platform.position, vol: 0.7 });
    if (n === NEED) {
      this.hq.push({ y: TOP, dur: 5.5, then: () => this.hoistSolved() });
      g.hud.toast('The hoist runs true', 'good', 'Ride it up to the gallery');
    } else if (n < NEED) {
      this.hq.push({ y: 0.35, dur: 0.6, shake: 0.04 }, { y: 0.3, dur: 0.5, shake: 0.06 }, { y: 0, dur: 0.6 });
      g.mobs.after(1.4, null, () => g.hud.toast(`Too light: ${n} T of ${NEED} T`, 'warn', 'The counterweight cannot lift the hoist'));
    } else {
      this.hq.push({ y: 2.3, dur: 0.55 }, { y: 2.3, dur: 0.6, shake: 0.12, then: () => { g.cameraRig.shake(0.35); g.sfx('ui_error'); g.sfx('enemy_crash', { pos: this.platform.position }); } }, { y: 0, dur: 2.2 });
      g.mobs.after(1.2, null, () => g.hud.toast(`Too heavy: ${n} T of ${NEED} T`, 'warn', 'The brake bites. Take a block off'));
    }
  }
  private hoistSolved() {
    const g = this.game;
    if (this.stage === 'hoist') {
      this.stage = 'benches';
      g.state.setFlag('hw_stage', Math.max(1, g.state.flag('hw_stage')));
      g.hud.banner('HOIST PINNED', 'Cross the gallery to the Benches', '');
      g.sfx('secret'); g.state.addXp(250);
      this.checkpoint(X, Y + R1.gallery, 74.4);
    }
  }
  private canRide() { return this.game.interior === 'workings' && this.stage !== 'hoist' && this.stage !== 'idle' && !this.hStep && !this.hq.length; }
  private onPlatform() {
    const p = this.game.player.pos;
    return Math.abs(p.x - (X + HOIST.x)) < HOIST.half + 0.1 && Math.abs(p.z - HOIST.z) < HOIST.half + 0.1 && Math.abs(p.y - (Y + this.hoistY)) < 1.2;
  }
  private moveHoist() {
    this.game.sfx('lift_start', { pos: this.platform.position, vol: 0.6 });
    this.hq.push({ y: this.hoistY > TOP / 2 ? 0 : TOP, dur: 4.5 });
  }
  /** After the puzzle the hoist is the way between the floor and the gallery: it comes to whoever waits at the other end. */
  private runHoist(dt: number) {
    const g = this.game, p = g.player.pos;
    if (!this.canRide() || this.onPlatform()) { this.hWait = 0; return; }
    const up = this.hoistY > TOP / 2;
    const near = Math.hypot(p.x - (X + HOIST.x), p.z - HOIST.z) < 6;
    const call = near && g.player.grounded && (up ? p.y < Y + 2 : p.y > Y + R1.gallery - 0.5 && p.z < R1.galleryZ + 0.5);
    this.hWait = call ? this.hWait + dt : 0;
    if (this.hWait > 0.8) { this.hWait = 0; this.moveHoist(); }
  }
  /** Nobody stands under the deck as it comes down: one who does is eased out to the room side of the shaft. */
  private clearUnderDeck() {
    const pl = this.game.player, p = pl.pos, top = Y + 0.06 + this.hoistY;
    const inside = Math.abs(p.x - (X + HOIST.x)) < HOIST.half + 0.35 && Math.abs(p.z - HOIST.z) < HOIST.half + 0.35;
    if (inside && p.y < top - 0.6 && top - 0.5 < p.y + 2.1) pl.teleport(p.x, p.y + 0.05, HOIST.z + HOIST.half + 0.75, pl.yaw);
  }

  // ======================================================================= the benches
  private spawnGroup(k: number) {
    const g = this.game, b = BENCHES[k], grp = this.groups[k], lvl = clamp(g.state.d.level, 8, 9);
    grp.spawned = true; grp.mobs.length = 0;
    let n = 0;
    for (const [kind, count, variant, name] of GROUPS[k]) for (let j = 0; j < count; j++) {
      const x = X + rand(-8.2, 0.8), z = rand(b.z0 + 1.6, b.z1 - 1.6), i = n++;
      g.mobs.after(0.25 * i, null, () => {
        if (this.stage !== 'benches' || g.interior !== 'workings') return;
        const m = g.mobs.spawn(kind, { level: lvl, variant: variant ?? 'normal', name, x, z, floor: Y + b.y, aggro: true, leash: 400, xpMul: 0.9 });
        grp.mobs.push(m); this.benchMobs.set(m.pos, { mob: m, bench: k, fall: null });
        g.fx.ring(m.pos, 2.4, 0xffd27a, 0.5, 2);
      });
    }
    if (k === 0) g.hud.banner('THE BENCHES', 'Climb the benches. Mind the drop', 'danger');
    g.sfx('wave_start', { vol: 0.6 });
  }
  private updateBenches(dt: number) {
    const g = this.game, p = g.player.pos, st = g.state;
    const done = st.flag('hw_benches');
    // a bench's robots wake as the player comes up to it
    for (let k = 0; k < BENCHES.length; k++) {
      const grp = this.groups[k];
      if (grp.spawned || done & (1 << k) || g.player.dead) continue;
      const b = BENCHES[k], prev = BENCHES[k - 1];
      const wake = k === 0 ? p.z < R2.z1 + 0.2 && p.y > Y + b.y - 1 : p.y > Y + prev.y + 1.2 || (p.z < b.z1 + 1.5 && p.y > Y + b.y - 1.5 && p.x < X + R2.pitX);
      if (wake && p.z < R2.z1 + 0.2) this.spawnGroup(k);
    }
    // the falls
    for (const bm of this.benchMobs.values()) {
      const m = bm.mob;
      if (bm.fall === null || !m.alive || m.floor === null) continue;
      bm.fall += 26 * dt; m.floor -= bm.fall * dt;
      if (m.floor <= Y) {
        m.floor = Y;
        _v.set(m.pos.x, Y + 0.2, m.pos.z);
        g.fx.dust(_v, 10, 1.4, 0xbdb19a); g.cameraRig.shake(0.2); g.sfx('enemy_crash', { pos: m.pos });
        m.takeHit({ dmg: m.maxHp * 50, crit: false, dirX: 0, dirZ: 0, knock: 0, heavy: true, source: 'skill', color: 0xffd27a });
        if (!this.toldEdge) { this.toldEdge = true; g.hud.toast('Over the edge', 'good', 'Robots that go over the benches do not get up'); }
      }
    }
    // cleared groups
    let alive = 0, cleared = 0;
    for (let k = 0; k < BENCHES.length; k++) {
      const grp = this.groups[k];
      if (done & (1 << k)) { cleared++; continue; }
      if (!grp.spawned) continue;
      const left = grp.mobs.filter((m) => m.alive).length;
      alive += left;
      if (left === 0 && grp.mobs.length === GROUPS[k].reduce((a, c) => a + c[1], 0)) {
        st.setFlag('hw_benches', st.flag('hw_benches') | (1 << k)); cleared++;
        g.sfx('quest_progress');
        st.d.hp = Math.min(st.maxHp, st.d.hp + st.maxHp * 0.2);
      }
    }
    if (p.z < R2.z1 + 0.5 && p.z > R2.z0) g.hud.setTimer('The Benches', `${cleared} / ${BENCHES.length}`, alive ? `${alive} robot${alive > 1 ? 's' : ''} on the benches` : 'benches cleared', undefined, this);
    if (cleared >= BENCHES.length) {
      this.stage = 'bossWait'; this.setDoor(true);
      st.setFlag('hw_stage', Math.max(2, st.flag('hw_stage')));
      g.hud.banner('BENCHES CLEARED', 'The Crown is open', ''); g.sfx('wave_clear');
      st.d.hp = st.maxHp; g.fx.heal(p);
      this.checkpoint(X + DOOR23.x, Y + DOOR23.y, 38.5);
      this.benchMobs.clear();
    }
  }
  /** Each robot keeps to its own bench; one shoved or charging over the pit's edge goes over. */
  private clampMob(pos: THREE.Vector3, r: number) {
    if (pos.z < R3.z1) { pos.x = clamp(pos.x, X + R3.x0 + r, X + R3.x1 - r); pos.z = clamp(pos.z, R3.z0 + 0.5 + r, R3.z1 - r); return; }
    const bm = this.benchMobs.get(pos);
    if (!bm) { pos.x = clamp(pos.x, X + R2.x0 + r, X + R2.x1 - r); pos.z = clamp(pos.z, R2.z0 + r, R2.z1 - r); return; }
    if (bm.fall !== null) { pos.x = clamp(pos.x, X + R2.pitX + r * 0.5, X + R2.x1 - r); pos.z = clamp(pos.z, R2.z0 + r, R2.z1 - r); return; }
    const b = BENCHES[bm.bench], m = bm.mob;
    pos.z = clamp(pos.z, b.z0 + r, b.z1 - r);
    pos.x = Math.max(pos.x, X + R2.x0 + r);
    const lunging = m.state === 'active' && (m.atk?.type === 'charge' || m.atk?.type === 'leap');
    const pushed = m.kind !== 'drone' && (m.knockX > 0.5 || lunging);
    if (!pushed) pos.x = Math.min(pos.x, X + R2.pitX - r * 0.8);
    else if (pos.x > X + R2.pitX + 0.15) { bm.fall = 0; m.knockX = Math.max(m.knockX, 2); }
  }

  // ======================================================================= the crown
  private buildCrown() {
    const g = this.game, y = Y + R3.y;
    // the travelling crane: a bridge on the two wall rails, a crab on the bridge, the load on its rope
    {
      const bg = new Geo(), w = R3.x1 - R3.x0 - 1.0;
      bg.box(w, 0.7, 0.5, { at: [0, 0, -0.45], color: 0xc49a3a, layer: T.METAL, bevel: 0.03 });
      bg.box(w, 0.7, 0.5, { at: [0, 0, 0.45], color: 0xc49a3a, layer: T.METAL, bevel: 0.03 });
      for (const s of [-1, 1]) bg.box(0.9, 0.9, 1.8, { at: [s * (w / 2 - 0.2), 0.05, 0], color: 0x4c4944, layer: T.METAL, bevel: 0.04 });
      for (let x = -w / 2 + 1; x < w / 2; x += 1.6) bg.box(0.06, 0.06, 1.4, { at: [x, -0.36, 0], color: 0x7b6233, layer: T.METAL });
      this.bridge.add(bg.mesh(worldMat()));
      this.bridge.position.set(X, y + 9.35, this.cz); this.group.add(this.bridge);
      const tg = new Geo(); tg.box(1.3, 0.6, 1.5, { at: [0, 0.6, 0], color: 0x4c4944, layer: T.METAL, bevel: 0.04 }); tg.cyl(0.32, 0.32, 1.2, 10, { at: [0, 0.6, 0], rot: [0, 0, Math.PI / 2], color: 0xd4b04a, layer: T.STRIPE });
      this.ctrolley = tg.mesh(worldMat()); this.bridge.add(this.ctrolley);
      this.ccable = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1, 0.08).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ color: 0x23211e }));
      this.group.add(this.ccable);
      const lg = new Geo();
      lg.box(2.0, 1.3, 2.0, { at: [0, 0.65, 0], color: 0x6f6a60, layer: T.CONCRETE, bevel: 0.06, uvScale: 0.5 });
      lg.box(2.04, 0.18, 2.04, { at: [0, 0.95, 0], color: 0xd4b04a, layer: T.STRIPE });
      lg.box(0.9, 0.35, 0.3, { at: [0, 1.45, 0], color: 0x4c4944, layer: T.METAL });
      this.load = lg.mesh(worldMat()); this.group.add(this.load);
      this.ring = new THREE.Mesh(new THREE.RingGeometry(1.75, 2.0, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb35e, transparent: true, opacity: 0.85, depthWrite: false }));
      this.ring.renderOrder = 2; this.group.add(this.ring);
    }
    g.interact.add({ id: 'hw_drop', pos: this.dropPos, radius: 60, icon: 'target', priority: 3, label: 'Drop the load',
      enabled: () => g.interior === 'workings' && this.stage === 'boss' && this.loadState === 'up' && !!this.boss?.alive, onUse: () => this.dropLoad() });
    // the chest and the cage down
    {
      const cg = new Geo(), lg = new Geo();
      const sx = 1.7 / 1.3, sy = 0.8 / chestHinge.y, sz = 1.1 / 0.86;
      cg.scale(sx, sy, sz); chestBody(cg, true);
      lg.scale(sx, sy, sz); chestLid(lg, true);
      this.chest.add(cg.mesh(worldMat()));
      this.chestLid = lg.mesh(worldMat());
      this.chestLid.position.set(0, sy * chestHinge.y, sz * chestHinge.z);
      this.chest.add(this.chestLid);
      this.chest.position.set(X, y + 0.5, 11); this.chest.rotation.y = 0; this.chest.visible = false; this.group.add(this.chest);
    }
    g.interact.add({ id: 'hw_chest', pos: new THREE.Vector3(X, y + 1, 12.3), radius: 2.8, icon: 'bag', priority: 2, label: "Open the quarry master's chest",
      enabled: () => g.interior === 'workings' && this.stage === 'done' && !g.state.flag('hw_chest'), onUse: () => this.loot() });
    this.exitLift = new TransferLift(g, this.group, X, y + 0.02, 7.2, 0, 1.1, 'Cliff Mouth', 'THE CROWN  ·  DOWN CAGE', false, 0);
    g.interact.add({ id: 'hw_exit', pos: new THREE.Vector3(X, y + 1, 7.9), radius: 3, icon: 'star', priority: 1, label: 'Take the cage down',
      enabled: () => g.interior === 'workings' && this.stage === 'done', onUse: () => this.leave() });
  }
  private startBoss() {
    const g = this.game, y = Y + R3.y;
    this.stage = 'boss'; this.setDoor(false);
    const m = g.mobs.spawn('pallet', { level: 9, variant: 'elite', x: X, z: 16, floor: y, aggro: false, leash: 400, name: 'Counterweight', hpMul: 3.6, scale: 1.9 });
    m.def = { ...ENEMIES.pallet, name: 'Counterweight', boss: true };
    m.dmgTakenMul = PLATED[0]; m.yaw = 0;
    this.boss = m; this.plateT = 0; this.rubbleT = 6;
    this.lag.set(g.player.pos.x, y, g.player.pos.z); this.cx = this.lag.x - X; this.cz = this.lag.z;
    this.loadState = 'rehoist'; this.loadT = 1.5;
    g.musicOverride = 'boss'; g.sfx('elite_roar', { pos: m.pos }); g.bossSub = 'Phase 1 of 2 · Level 9 · the quarry master';
    g.hud.banner('COUNTERWEIGHT', 'The quarry master', 'danger');
    g.mobs.after(1.6, null, () => {
      if (!this.boss?.alive) return;
      this.boss.aggro = true;
      g.hud.toast('The load follows you', 'info', 'Drop it on the boss and dodge');
    });
    m.onPhase = (ph) => {
      if (ph !== 2) return;
      g.hud.banner('THE CROWN SHAKES', 'Faster rams · the roof comes down', 'danger');
      g.sfx('elite_roar', { pos: m.pos }); g.cameraRig.shake(0.5);
      m.def = { ...m.def, speed: 4.6 };
      m.attacks = m.attacks.map((a) => (a.id === 'charge' ? { ...a, cd: 3.2, windup: 0.8, speed: 21 } : a));
      if (this.plateT <= 0) m.dmgTakenMul = PLATED[2];
    };
    m.onDeath = () => {
      const st = g.state;
      this.stage = 'done'; this.setDoor(true); this.boss = null; g.bossSub = null;
      g.mobs.clear((x) => x !== m);
      g.musicOverride = 'victory';
      g.mobs.after(4.2, null, () => { if (g.interior === 'workings') g.musicOverride = 'dungeon'; });
      g.slowMo(0.25, 1.6); g.cameraRig.shake(0.8);
      g.hud.banner('THE CROWN', 'The Counterweight is down', 'level');
      const first = !st.flag('hw_clear');
      st.setFlag('hw_stage', 3); st.setFlag('hw_clear');
      if (first) st.addXp(1800);
      this.chest.visible = true; g.fx.levelUp(this.chest.position);
    };
  }
  private dropLoad() {
    if (this.loadState !== 'up') return;
    this.loadState = 'drop'; this.loadT = 0; this.dropMin = Infinity;
    this.game.sfx('gate_close', { pos: this.load.position, vol: 0.8 });
  }
  private landLoad() {
    const g = this.game, y = Y + R3.y, lx = X + this.cx, lz = this.cz;
    _v.set(lx, y + 0.1, lz);
    g.fx.dust(_v, 16, 2.0, 0xbdb19a); g.fx.chunks(_v, 6, [0x6f6a60, 0x8d7860], 5, 0.2, T.CONCRETE);
    g.cameraRig.shake(0.45); g.sfx('boss_slam', { pos: _v }); g.haptic(40);
    const m = this.boss, pl = g.player;
    // the robot counts as under the load if it was there at any point in the second half of the fall
    if (m?.alive && Math.min(this.dropMin, Math.hypot(m.pos.x - lx, m.pos.z - lz)) < 2.3 + m.radius * 0.5) {
      const cut = m.maxHp * 0.08;
      m.takeHit({ dmg: cut / Math.max(0.05, m.dmgTakenMul), crit: true, dirX: 0, dirZ: 0, knock: 0, heavy: true, source: 'skill', color: 0xffd27a, forced: true });
      if (m.alive) {
        m.forceBreak(); m.holdBroken(3.5);
        this.plateT = 5; m.dmgTakenMul = 1;
        g.fx.chunks(m.center(new THREE.Vector3()), 8, [0x927551, 0x5b6470, 0xc0a36c], 6.5, 0.22, T.METAL, 'plate', 0.2);
        g.hud.toast('Plating cracked', 'good', 'Hit it while it is open');
        g.slowMo(0.35, 0.3);
      }
    }
    if (!pl.dead && Math.hypot(pl.pos.x - lx, pl.pos.z - lz) < 1.9 && Math.abs(pl.pos.y - y) < 2) g.combat.hurtPlayer(g.state.maxHp * 0.3, _v, 6, null, false, 'Dropped load', 'Step clear of the hoist');
  }
  private updateCrown(dt: number) {
    const g = this.game, y = Y + R3.y, p = g.player.pos, m = this.boss;
    // the load trails the player by a beat: bridge and crab chase a lagged copy of the player's position
    this.lag.x = damp(this.lag.x, p.x, 1.3, dt); this.lag.z = damp(this.lag.z, p.z, 1.3, dt);
    if (this.loadState === 'up' || this.loadState === 'rehoist') {
      const tx = clamp(this.lag.x - X, R3.x0 + 1.5, R3.x1 - 1.5), tz = clamp(this.lag.z, R3.z0 + 2, R3.z1 - 1.5);
      const speed = m && m.phase >= 2 ? 6.5 : 5.2;
      this.cx += clamp(tx - this.cx, -speed * dt, speed * dt); this.cz += clamp(tz - this.cz, -speed * dt, speed * dt);
    }
    this.loadT += dt;
    if (this.loadState === 'drop') {
      const k = Math.min(1, this.loadT / 0.35);
      this.loadY = 6 - 6 * k * k;
      if (k > 0.5 && m?.alive) this.dropMin = Math.min(this.dropMin, Math.hypot(m.pos.x - X - this.cx, m.pos.z - this.cz));
      if (k >= 1) { this.loadState = 'down'; this.loadT = 0; this.landLoad(); }
    } else if (this.loadState === 'down') {
      if (this.loadT > 1.1) { this.loadState = 'rehoist'; this.loadT = 0; }
    } else if (this.loadState === 'rehoist') {
      this.loadY = Math.min(6, this.loadY + dt * 2.2);
      if (this.loadT > 4.2 && this.loadY >= 6) { this.loadState = 'up'; this.loadT = 0; if (this.stage === 'boss') g.sfx('plate_click', { vol: 0.6 }); }
    }
    // plating
    if (m?.alive && this.plateT > 0) { this.plateT -= dt; if (this.plateT <= 0) { m.dmgTakenMul = PLATED[m.phase >= 2 ? 2 : 0]; g.hud.toast('Plating back on', 'warn', 'Drop the load on it again'); } }
    // the finisher once it is broken and nearly done
    if (m?.alive && m.state === 'broken' && m.hpFrac <= 0.25) m.freeFinish = Math.max(m.freeFinish, 0.3);
    // two phases (the bar's own count is three; its third threshold does nothing here)
    if (m?.alive) g.bossSub = `Phase ${Math.min(2, m.phase)} of 2 · Level ${m.level} · the quarry master`;
    // phase two: the roof comes down in rings
    if (m?.alive && m.phase >= 2 && m.aggro) {
      this.rubbleT -= dt;
      if (this.rubbleT <= 0) {
        this.rubbleT = rand(3.6, 5.0);
        const spots: Array<[number, number]> = [[p.x + rand(-1, 1), p.z + rand(-1, 1)]];
        for (let i = 0; i < 2; i++) spots.push([X + rand(R3.x0 + 2, R3.x1 - 2), rand(R3.z0 + 4, R3.z1 - 2)]);
        for (const [sx, sz] of spots) {
          g.fx.telegraph({ shape: 0, x: sx, y: y + 0.05, z: sz, radius: 1.7, dur: 1.3, color: 0xff3a22 });
          g.mobs.after(1.3, null, () => {
            if (this.stage !== 'boss' || g.interior !== 'workings') return;
            _v.set(sx, y + 0.1, sz);
            g.fx.chunks(_v, 7, [0xa8987e, 0x8d7860], 4, 0.22, T.FREESTONE); g.fx.dust(_v, 8, 1.2, 0xc4b497); g.sfx('enemy_crash', { pos: _v, vol: 0.7 });
            if (!g.player.dead && Math.hypot(g.player.pos.x - sx, g.player.pos.z - sz) < 1.8) g.combat.hurtPlayer(g.state.maxHp * 0.12, _v, 3, null, false, 'Rockfall', 'Move out of the rings');
          });
        }
      }
    }
    this.poseCrown();
  }
  private poseCrown() {
    const y = Y + R3.y, lx = X + this.cx;
    this.bridge.position.z = this.cz;
    this.ctrolley.position.x = this.cx;
    this.load.position.set(lx, y + this.loadY, this.cz);
    const top = y + 9.35 + 0.3, bot = y + this.loadY + 1.6;
    this.ccable.position.set(lx, top, this.cz); this.ccable.scale.y = Math.max(0.1, top - bot);
    this.ring.position.set(lx, y + 0.07, this.cz);
    this.ring.visible = this.stage === 'boss';
    const c = (this.ring.material as THREE.MeshBasicMaterial).color;
    if (this.loadState === 'up') c.setHex(0xffb35e).multiplyScalar(1.4 + 0.4 * Math.sin(this.t * 6));
    else if (this.loadState === 'drop') c.setHex(0xff3a22).multiplyScalar(2);
    else c.setHex(0x6c6258);
  }
  private loot() {
    const g = this.game, st = g.state, pos = this.chest.position.clone().add(new THREE.Vector3(0, 0.8, 0.6));
    if (st.flag('hw_chest')) return;
    st.setFlag('hw_chest'); g.sfx('chest_open'); g.haptic(30);
    g.loot.scrip(pos, 600, 1.6); g.loot.item(pos, 'core', 1, 1.4); g.loot.item(pos, 'cell', 2, 1.4); g.loot.item(pos, 'lens', 2, 1.4); g.loot.item(pos, 'kit', 2, 1.4);
    g.fx.emit(pos, { count: 26, speed: [2, 6], up: 5, life: [0.5, 1.1], size: [0.15, 0.4], color: 0xffd23a, color2: 0xffb35e, glow: 3, gravity: 6, sprite: SP.STAR });
    g.hud.toast('The way out is open', 'good', 'The cage behind the chest goes down to the cliff');
  }

  // ======================================================================= run
  private setDoor(open: boolean, snap = false) {
    const d = this.door, g = this.game;
    if (d.want !== open && !snap) g.sfx(open ? 'gate_open' : 'gate_close', { pos: d.mesh.position });
    d.want = open;
    if (!open && !d.col) d.col = g.physics.toggle(g.physics.addBox(X + DOOR23.x, Y + DOOR23.y + DOOR23.h / 2, DOOR23.z, DOOR23.w / 2 + 0.3, DOOR23.h / 2 + 0.3, 0.5));
    else if (open && d.col) { g.physics.remove(d.col); d.col = null; }
    if (snap) d.open = open ? 1 : 0;
  }
  private checkpoint(x: number, y: number, z: number) { const c = this.game.combat.checkpoint; if (c) { c.x = x; c.y = y; c.z = z; } }
  enter() {
    const g = this.game;
    void g.travel({ x: ARRIVE.x, y: Y, z: ARRIVE.z, yaw: ARRIVE.yaw, interior: 'workings', look: LOOK, sound: 'lift_start', onArrive: () => {
      this.group.visible = true;
      this.reset();
      g.zoneName = 'High Workings'; g.zoneDanger = true;
      const s = g.state.flag('hw_stage');
      g.hud.banner('THE HIGH WORKINGS', ['Winding Room · Benches · Crown', 'The Benches', 'The Crown', 'Cleared'][s] ?? '', '');
      if (s === 0) g.mobs.after(1.2, null, () => {
        if (this.stage !== 'hoist' || g.interior !== 'workings') return;
        if (this.stack.length) this.reportLoad();
        else g.hud.toast(`Jib limit ${JIB} T`, 'info', `Load exactly ${NEED} T into the cage`);
      });
    } });
  }
  leave() {
    const g = this.game;
    void g.travel({ x: LIFT_X + 2.0, y: MOUTH.y, z: MOUTH.z, yaw: Math.PI / 2, interior: null, sound: 'lift_start', onArrive: () => this.shutdown() });
  }
  private shutdown() {
    const g = this.game;
    this.group.visible = false; this.stage = 'idle';
    g.combat.checkpoint = null; g.mobs.bounds = null; g.musicOverride = null; g.bossSub = null;
    this.boss = null; this.benchMobs.clear();
    this.q.length = 0; this.step = null; this.hq.length = 0; this.hStep = null;
    if (this.carry) { this.place(this.carry, 'bay'); this.carry = null; }
  }
  /** Resume from the saved flags: the room reached, the cage's blocks, the benches cleared. */
  private reset() {
    const g = this.game, st = g.state, s = st.flag('hw_stage');
    this.stage = s >= 3 ? 'done' : s === 2 ? 'bossWait' : s === 1 ? 'benches' : 'hoist';
    this.q.length = 0; this.step = null; this.carry = null; this.hq.length = 0; this.hStep = null; this.hWait = 0;
    this.hoistY = 0;
    this.setPins(s >= 1 ? 1 : 0);
    // the cage: the solved load once the hoist runs, else what the save holds, in the order it went in
    this.stack.length = 0;
    const order = s >= 1 ? [2, 3] : String(st.flag('hw_cage') || '').split('').map((c) => +c - 1).filter((i) => i >= 0 && i < 4 && BAYS[i].t <= JIB);
    for (const b of this.blocks) this.place(b, 'bay');
    for (const i of order) { const b = this.blocks[i]; this.stack.push(b); this.place(b, 'cage'); }
    this.crane.th = polar(CAGE.x, CAGE.z).th + 0.9; this.crane.r = 5; this.crane.hy = CARRY;
    // benches
    this.benchMobs.clear(); this.toldEdge = false;
    for (const grp of this.groups) { grp.spawned = false; grp.mobs.length = 0; }
    // crown
    this.boss = null; this.plateT = 0; this.loadState = 'up'; this.loadY = 6; this.cx = 0; this.cz = 22;
    this.chest.visible = s >= 3; this.chestOpen = st.flag('hw_chest') ? 1 : 0; this.chestLid.rotation.x = st.flag('hw_chest') ? -1.9 : 0;
    this.exitLift.setOpen(s >= 3 ? 1 : 0);
    this.setDoor(s >= 2, true);
    g.musicOverride = 'dungeon';
    const at = s >= 2 ? { x: X + DOOR23.x, y: Y + DOOR23.y, z: 38.5 } : s === 1 ? { x: X, y: Y + R1.gallery, z: 74.4 } : { x: ARRIVE.x, y: Y, z: ARRIVE.z };
    g.combat.checkpoint = { ...at, yaw: Math.PI, onRespawn: () => this.onRespawn() };
    g.mobs.bounds = (pos, r) => this.clampMob(pos, r);
  }
  private onRespawn() {
    const g = this.game;
    g.mobs.clear(); g.combat.clearShots();
    this.benchMobs.clear(); this.boss = null; g.bossSub = null;
    for (let k = 0; k < this.groups.length; k++) { this.groups[k].spawned = false; this.groups[k].mobs.length = 0; }
    if (this.stage === 'boss') { this.stage = 'bossWait'; this.setDoor(true); g.musicOverride = 'dungeon'; this.loadState = 'up'; this.loadY = 6; this.plateT = 0; }
  }

  private guideTarget(): Target | null {
    const g = this.game, p = g.player.pos, s = this.stage;
    const at = (x: number, y: number, z: number, label: string): Target => ({ x: X + x, y: Y + y, z, label });
    if (s === 'hoist') {
      if (!this.canWork()) return null;
      if (this.tons() === NEED) return at(HOIST.x, 2.2, HOIST.z, 'Hoist brake');
      const next = this.nextBallast();
      return next ? at(BAYS[next.i].x, 2.2, BAYS[next.i].z, `${next.t} T ballast`)
        : at(CAGE.x, 2.2, CAGE.z + CAGE.well + 0.7, 'Unload cage');
    }
    // The pit stays open after the last bench and on a return trip.
    if (p.z >= R2.z0 && p.z <= R2.z1 && p.y < Y + 3)
      return { ...at(PIT_LADDER.x + 0.8, 2.2, PIT_LADDER.z, 'Ladder'), recovery: true };
    if (s === 'benches') {
      if (p.z > R1.z0) return p.y < Y + R1.gallery - 1 ? at(HOIST.x, 2.2, HOIST.z, 'Hoist') : at(0, R1.gallery + 2.2, R2.z1 - 3.5, 'The Benches');
      // the bench the player stands on: its robots first, then the stair up to the next
      let kb = 0;
      for (let k = 0; k < BENCHES.length; k++) if (p.y > Y + BENCHES[k].y - 1 && p.z < BENCHES[k].z1 + 1) kb = k;
      const live = this.groups[kb].mobs.filter((m) => m.alive);
      if (live.length) return { x: live[0].pos.x, y: live[0].pos.y + 2.2, z: live[0].pos.z, label: 'Robots' };
      if (kb < BENCHES.length - 1) return at(STAIR_X, BENCHES[kb + 1].y + 2.2, BENCHES[kb].z0 - 1, 'Stairs up');
      return at(DOOR23.x, DOOR23.y + 2.2, DOOR23.z - 1.5, 'The Crown');
    }
    if (s === 'bossWait') return p.z > R2.z0 ? at(DOOR23.x, DOOR23.y + 2.2, DOOR23.z, 'The Crown') : at(0, R3.y + 2.2, 20, 'The Crown');
    if (s === 'done') {
      if (!g.state.flag('hw_chest')) return at(0, R3.y + 2.2, 12.3, 'Chest');
      if (p.z >= R1.z0 && p.y < Y + R1.gallery - 1) return at(0, 2.2, 96.6, 'Cage down');
      return at(0, R3.y + 2.2, 7.9, 'Cage down');
    }
    return null;
  }

  update(dt: number, rdt: number) {
    const g = this.game;
    if (this.stage === 'idle') return;
    if (g.interior !== 'workings') { if (!g.travelling) this.shutdown(); return; }
    this.t += rdt;
    const p = g.player.pos;
    // a fall out of the rooms (there is nothing under them for 150 m): back to the last checkpoint
    if (p.y < Y - CAGE.depth - 2 && !g.player.dead) {
      const c = g.combat.checkpoint;
      if (c) { g.player.teleport(c.x, c.y + 0.2, c.z, c.yaw); g.cameraRig.snap(c.yaw + Math.PI, 0.2); }
    }
    this.updateCrane(dt);
    this.updateHoist(dt);
    this.runHoist(dt);
    if (this.hStep) this.clearUnderDeck();
    // the load board
    const n = this.tons();
    for (let i = 0; i < NEED; i++) {
      const c = this.lamps[i].color;
      if (n > NEED) c.setHex(0xff3a22).multiplyScalar(0.6 + 1.6 * (0.5 + 0.5 * Math.sin(this.t * 8)));
      else if (n === NEED) c.setHex(0x5cff8a).multiplyScalar(2.2);
      else c.setHex(i < n ? 0xffb35e : 0x1d1b18).multiplyScalar(i < n ? 2 : 1);
    }
    this.brakePos.set(X + HOIST.x, Y + 1 + this.hoistY, HOIST.z);
    // the door
    const d = this.door, target = d.want ? 1 : 0;
    if (d.open !== target) d.open = target > d.open ? Math.min(1, d.open + rdt / 1.0) : Math.max(0, d.open - rdt / 0.45);
    d.mesh.position.y = Y + DOOR23.y + d.open * (DOOR23.h - 0.3);
    if (this.stage === 'benches') this.updateBenches(dt);
    if (this.stage === 'bossWait' && p.z < R3.z1 - 1.5 && p.y > Y + R3.y - 1 && !g.player.dead) this.startBoss();
    if (this.stage === 'boss' || this.stage === 'bossWait' || this.stage === 'done') this.updateCrown(dt);
    if (this.stage === 'done') {
      this.exitLift.setOpen(Math.min(1, this.exitLift.open + rdt * 0.8));
      if (g.state.flag('hw_chest') && this.chestOpen < 1) { this.chestOpen = Math.min(1, this.chestOpen + rdt * 3); this.chestLid.rotation.x = -1.9 * (1 - Math.pow(1 - this.chestOpen, 3)); }
    }
    this.dropPos.set(p.x, p.y + 1, p.z);
  }
  private updateCrane(dt: number) {
    if (!this.step && this.q.length) {
      this.step = this.q.shift()!; this.stepT = 0;
      this.from.th = this.crane.th; this.from.r = this.crane.r; this.from.hy = this.crane.hy;
    }
    const s = this.step;
    if (s) {
      this.stepT += dt;
      const k = smooth(0, 1, Math.min(1, this.stepT / s.dur));
      if (s.th !== undefined) this.crane.th = this.from.th + angleDiff(this.from.th, s.th) * k;
      if (s.r !== undefined) this.crane.r = this.from.r + (s.r - this.from.r) * k;
      if (s.hy !== undefined) this.crane.hy = this.from.hy + (s.hy - this.from.hy) * k;
      if (this.stepT >= s.dur) { this.step = null; s.then?.(); }
    }
    const c = this.crane, hx = X + MAST.x + Math.sin(c.th) * c.r, hz = MAST.z + Math.cos(c.th) * c.r;
    this.boom.rotation.y = c.th;
    this.trolley.position.z = c.r;
    const top = Y + MAST.boomY - 0.6, hy = Y + c.hy;
    this.hook.position.set(hx, hy, hz);
    this.cable.position.set(hx, top, hz); this.cable.scale.y = Math.max(0.1, top - hy - 0.4);
    if (this.carry) { this.carry.mesh.position.set(hx, hy - 0.25 - this.carry.size / 2, hz); this.carry.mesh.rotation.y = c.th; }
  }
  private setPins(extension: number) {
    const reach = 1.3 + 0.35 * extension;
    this.dockPins[0].position.set(-reach, 0.48, -1.48);
    this.dockPins[1].position.set(reach, 0.48, -1.48);
  }
  private updateHoist(dt: number) {
    if (!this.hStep && this.hq.length) { this.hStep = this.hq.shift()!; this.hT = 0; this.hFrom = this.hoistY; }
    const s = this.hStep;
    if (s) {
      this.hT += dt;
      const k = smooth(0, 1, Math.min(1, this.hT / s.dur));
      this.hoistY = this.hFrom + (s.y - this.hFrom) * k + (s.shake ? Math.sin(this.hT * 60) * s.shake : 0);
      // Slide the pins home in the last centimetres of the ride. Only
      // the full lift and subsequent rides dock, never an overload bounce.
      const docking = s.y === TOP || (s.y === 0 && this.stage !== 'hoist');
      if (docking) {
        const release = this.stage === 'hoist' ? 0 : 1 - smooth(0, 0.16, this.hT);
        this.setPins(release + smooth(s.dur - 0.18, s.dur, this.hT));
      }
      if (this.hT >= s.dur) {
        this.hoistY = s.y;
        this.hStep = null;
        if (docking) this.game.sfx('crate_bump', { pos: this.platform.position });
        s.then?.();
      }
    }
    // the cage sinks into its well as the hoist rises (one rope over the head sheaves)
    const cy = Y + 0.1 - this.hoistY;
    this.cage.position.y = cy;
    let h = cy;
    for (const b of this.stack) { b.mesh.position.set(X + CAGE.x, h + b.size / 2, CAGE.z); h += b.size; }
    const head = Y + HEAD - 0.1;
    this.cageRope.position.set(X + CAGE.x + CAGE.rope, cy + 2.7, CAGE.z); this.cageRope.scale.y = Math.max(0.1, head - cy - 2.7);
    const py = Y + 0.06 + this.hoistY + 1.1;
    this.hoistRopes.forEach((r, i) => { r.position.set(X + HOIST.x + (i ? 1 : -1) * (HOIST.half - 0.1), py, HOIST.z); r.scale.y = Math.max(0.1, head - py); });
  }
}

export function start(game: Game) { (game as any).workings = new Workings(game); }
