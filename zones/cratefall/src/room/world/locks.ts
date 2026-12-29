import * as THREE from 'three';
import type { RAPIER } from '../core/physics.ts';
import { clamp, rand, smooth } from '../core/util.ts';
import { ENEMIES } from '../data/enemies.ts';
import type { RobotKind, RobotVariant } from '../../cuts/types.ts';
import type { Game, System } from '../../cuts/types.ts';
import { SP } from '../gfx/fx.ts';
import type { Telegraph } from '../gfx/fx.ts';
import { Geo } from '../gfx/geo.ts';
import { worldMat } from '../gfx/material.ts';
import { T } from '../gfx/textures.ts';
import { addEmitter } from '../../cuts/game.ts';
import { GUIDE_INTERIOR, GUIDE_TARGETS } from '../../cuts/game.ts';
import type { Target } from '../../cuts/types.ts';
import type { Mob } from '../../cuts/types.ts';
import type { InteriorLook } from './environment.ts';
import { ARRIVE, buildLocksShell, CHEST3, CTRL, DECK, DOOR23, ENTRY2, floorAt, GATE_H, GATE_LIFT, HIGH_W, LEDGE, LIFT3, LOW_W, OUT, PONTOON, R1, R2, R3, STAIR, SWITCH, WATER, X, Y } from './locks-build.ts';
import { dial } from './locks-art.ts';
import { Sluice } from './locks-sluice.ts';
import { chestBody, chestHinge, chestLid } from './strongbox.ts';
import { TransferLift } from './transferlift.ts';
import { climbFaces } from './workings-climb.ts';

/**
 * The Drowned Locks: the dock dungeon 60 m under the Pallet Docks.
 *   outside: Culvert Nine's penstock is shut on a flooded culvert. Up the ladder, wind the gate up from the top of the
 *     headwall, and the culvert empties onto the apron; then go down it
 *   THE LOCK: a pontoon waits in the lower basin; the way on is across the upper canal. Work the lock the way a
 *     lock works (paddles to level the chamber with one side, then that side's gate, haul the pontoon through), and
 *     the pontoon, hauled into the upper canal, bridges it. A gate will not open against a head of water
 *   THE BILGE: three waves in a flooded hold. Every few seconds the switchgear arcs into the water: anything standing
 *     in it, robots too, takes the shock; the grates stay dry
 *   THE GRAVING DOCK: a spare sluice frees Old Barnacle, a Crate Mite grown huge in the flooded end. Its shell turns blades. It dives,
 *     marks the player with a ring, and breaches onto it; landed on dry stone it is stranded on its back and open.
 *     Under half health the tide turns: it dives sooner and its brood comes with it. Then the chest and the cage up.
 * Progress is saved in flags (dl_in, dl_stage 0..3, dl_lock, dl_bilge, dl_sluice, dl_clear, dl_chest); re-entering resumes at the
 * room reached, and the lock as it was left.
 */
const LOOK: InteriorLook = { fog: 0x1e373e, fogD: 0.0048, hemiSky: 0x9ed2dc, hemiGround: 0x65554b, hemiI: 1.45, exposure: 1.14, light: 0xe4f4ff, lightI: 2.25, lightDir: [-0.72, 1, 0.45] };
type Stage = 'idle' | 'lock' | 'bilge' | 'dockWait' | 'boss' | 'done';
type Pont = 'basin' | 'chamber' | 'slot';
/** the bilge's waves: [kind, count, variant, name] */
const WAVES: Array<Array<[RobotKind, number, RobotVariant?, string?]>> = [
  [['mite', 4]],
  [['pallet', 2], ['mite', 3]],
  [['welder', 1, 'elite', 'Pump Warden'], ['mite', 3]],
];
/** damage the boss takes through its shell, and out of it */
const SHELL = 0.2;
const AIM_T = 1.3, BREACH_T = 0.7;
const RATE = 0.6, LIFT_T = 2.2, HAUL_T = 7;
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const lampMat = (c: number) => new THREE.MeshBasicMaterial({ color: c });

export function build(game: Game) { buildLocksShell(game); }

export class Locks implements System {
  stage: Stage = 'idle';
  private group = new THREE.Group();
  private t = 0;
  // ---- outside
  private gate!: THREE.Mesh; private wheel!: THREE.Mesh; private gateLift = 0; private winding = false; private torrentT = 0; private washed = false;
  // ---- the lock
  private lk = { lowPad: false, lowGate: false, upPad: false, upGate: false, L: HIGH_W, pont: 'basin' as Pont, pz: PONTOON.basin, lowLift: 0, upLift: 0 };
  private haul: { to: Pont; from: number; t: number } | null = null;
  private leaves: THREE.Mesh[] = []; private leafCol: Array<RAPIER.Collider | null> = [null, null];
  private chamberWater!: THREE.Mesh; private pontoon = new THREE.Group(); private rope!: THREE.Mesh;
  private lamps: Record<string, THREE.MeshBasicMaterial> = {};
  private needle!: THREE.Mesh;
  private handles = {} as Record<keyof typeof CTRL, THREE.Mesh>;
  private toldWater = false;
  // ---- the bilge
  private wave = { k: 0, spawned: false, mobs: [] as Mob[], nextT: 0 };
  private liveT = 9; private liveOn = 0; private toldLive = false; private overlay!: THREE.Mesh;
  private arcs!: THREE.Mesh;
  private roomMobs = new Map<THREE.Vector3, Mob>();
  private door!: { mesh: THREE.Group; col: RAPIER.Collider | null; open: number; want: boolean };
  // ---- the graving dock
  private boss: Mob | null = null;
  private landingRing: Telegraph | null = null;
  private mode: 'intro' | 'land' | 'dive' | 'under' | 'aim' | 'breach' | 'stranded' = 'land';
  private modeT = 0; private landT = 0; private phase2 = false; private told = new Set<string>();
  private pin = new THREE.Vector3(); private pinY = 0; private pinned = false;
  private from = new THREE.Vector3(); private to = new THREE.Vector3(); private rippleT = 0;
  private brood: Mob[] = [];
  private chest = new THREE.Group(); private chestLid!: THREE.Mesh; private chestOpen = 0;
  private sluice!: Sluice;
  private exitLift!: TransferLift;

  private game: Game;
  constructor(game: Game) { this.game = game;
    const g = game;
    g.scene.add(this.group); this.group.visible = false;
    for (const n of ['locks', 'locks_roof']) { const m = g.chunks.namedMeshes.get(n); if (m) m.castShadow = false; }
    g.floors.push((x, z, y) => (g.interior === 'locks' ? Y + floorAt(x - X, z, y - Y) : null));
    this.buildOutside();
    this.buildLock();
    this.buildBilge();
    this.buildDock();
    // A dive suspends pursuit without ending the encounter.
    g.hooks.activeLocksBoss = () => this.stage === 'boss' ? this.boss : null;
    GUIDE_INTERIOR.locks = () => this.guideTarget();
    GUIDE_TARGETS.push((key) => {
      if (key === 'flag:dl_in') return this.outsideTarget();
      if (key === 'flag:dl_clear' && !g.interior) return this.outsideTarget();
      return null;
    });
    g.pois.push({ id: 'locks', x: OUT.x, z: OUT.z + 3, icon: 'shield', label: 'Drowned Locks', color: '#7fc4cc', big: true });
    g.addSystem(this);
  }

  // ======================================================================= outside
  private buildOutside() {
    const g = this.game, zf = OUT.z;
    const near = () => !g.interior && Math.abs(g.player.pos.x - OUT.x) < 12 && Math.abs(g.player.pos.z - zf) < 10;
    climbFaces(g, [{ id: 'dl_ladder', kind: 'ladder', x: OUT.ladderX, z: zf, nx: 0, nz: 1, half: 0.45, y0: OUT.sill, y1: OUT.top }], near);
    // the penstock gate and its handwheel (live meshes: they move)
    const gg = new Geo();
    gg.box(3.1, 3.0, 0.14, { at: [0, 0, 0], color: 0x4a5054, layer: T.PLATE, uvScale: 0.6 });
    for (const y of [-1, 0, 1]) gg.box(3.1, 0.12, 0.2, { at: [0, y, 0.06], color: 0x3a3f42, layer: T.METAL });
    gg.box(3.1, 0.9, 0.16, { at: [0, -1.05, 0.01], color: 0x55603f, layer: T.ROCK });
    gg.box(0.12, 4.2, 0.12, { at: [0, 3.4, 0], color: 0x8a8f94, layer: T.METAL });
    for (const s of [-1, 1]) {
      gg.beam([s * 1.42, 1.38, 0.16], [0, 0, 0.16], 0.16, 0.08, { color: 0xc39654, layer: T.BRASS });
      gg.box(0.14, 2.96, 0.08, { at: [s * 1.4, 0, 0.16], color: 0x254149, layer: T.METAL });
    }
    this.gate = gg.mesh(worldMat());
    g.scene.add(this.gate);
    const wg = new Geo();
    wg.torus(0.5, 0.06, 6, 18, { at: [0, 0, 0], color: 0xb83a2a, layer: T.METAL });
    for (let i = 0; i < 3; i++) wg.box(1.0, 0.05, 0.05, { at: [0, 0, 0], rot: [0, 0, (i * Math.PI) / 3], color: 0x8a8f94, layer: T.METAL });
    this.wheel = wg.mesh(worldMat()); this.wheel.position.set(OUT.x, OUT.top + 1.15, zf - 0.8); g.scene.add(this.wheel);
    g.interact.add({ id: 'dl_wheel', pos: new THREE.Vector3(OUT.x, OUT.top + 1, zf - 0.8), radius: 1.9, icon: 'cog', priority: 1,
      label: 'Wind up the penstock', enabled: () => !g.interior && !g.state.flag('dl_in') && !this.winding, onUse: () => this.windGate() });
    g.interact.add({ id: 'dl_enter', pos: new THREE.Vector3(OUT.x, OUT.sill + 1, zf + 1.2), radius: 2.6, icon: 'star', priority: 1,
      label: 'Go down the culvert', enabled: () => !g.interior && !!g.state.flag('dl_in') && !this.winding, onUse: () => this.enter() });
    addEmitter(g, { loop: 'portal', x: OUT.x, y: OUT.sill + 1.5, z: zf - 1, r: 10, vol: 0.25 });
    this.gateLift = g.state.flag('dl_in') ? 1 : 0;
    this.poseGate();
  }
  private poseGate() {
    this.gate.position.set(OUT.x, OUT.sill + 1.5 + this.gateLift * 3.3, OUT.z + 0.2);
  }
  private windGate() {
    const g = this.game;
    if (this.winding || g.state.flag('dl_in')) return;
    this.winding = true; this.washed = false;
    g.sfx('lever', { pos: this.wheel.position }); g.sfx('rope_creak', { pos: this.wheel.position, vol: 0.8 });
    g.hud.toast('The penstock rises', 'info', 'Stand clear of the apron');
  }
  private updateOutside(dt: number) {
    const g = this.game;
    if (this.winding) {
      this.gateLift = Math.min(1, this.gateLift + dt / 3.2);
      this.wheel.rotation.z += dt * 5;
      if (this.gateLift > 0.12 && this.torrentT === 0) { this.torrentT = 4.5; g.sfx('splash', { pos: this.gate.position, vol: 1 }); g.cameraRig.shake(0.25); }
      if (this.gateLift >= 1 && this.torrentT <= 0.01) {
        this.winding = false; this.torrentT = 0;
        g.state.setFlag('dl_in'); g.sfx('secret');
        g.hud.toast('Culvert Nine is open', 'good');
      }
    }
    if (this.torrentT > 0) {
      this.torrentT = Math.max(0.0001, this.torrentT - dt);
      const k = this.torrentT / 4.5;
      _v.set(OUT.x + rand(-1.3, 1.3), OUT.sill + 0.3 + rand(0, 1.2 * k), OUT.z + 0.4);
      g.fx.emit(_v, { count: Math.ceil(10 * k + 2), speed: [4, 9 * k + 2], dir: _w.set(0, 0.15, 1), spread: 0.35, life: [0.6, 1.2], size: [0.3, 0.85], color: 0xb8e0e4, color2: 0x6f9ea4, gravity: 12, alpha: 0.85 });
      if (Math.random() < dt * 6) g.fx.dust(_w.set(OUT.x + rand(-2, 2), OUT.sill + 0.1, OUT.z + rand(2, 5)), 2, 1.2, 0x9fc0c4);
      // anyone on the apron in front of the arch is knocked off their feet
      const p = g.player.pos;
      if (!this.washed && k > 0.4 && Math.abs(p.x - OUT.x) < 2.2 && p.z > OUT.z && p.z < OUT.z + 5 && p.y < OUT.sill + 2) {
        this.washed = true; g.combat.hurtPlayer(g.state.maxHp * 0.06, _v.set(OUT.x, OUT.sill, OUT.z), 9, null, false, 'Sluice surge', 'Stand clear of the arch');
      }
    }
    this.poseGate();
  }
  private outsideTarget(): Target {
    const g = this.game, p = g.player.pos;
    if (g.state.flag('dl_in')) return { x: OUT.x, z: OUT.z + 1, y: OUT.sill + 2.4, label: 'Culvert Nine' };
    if (p.y > OUT.top - 0.6 && Math.abs(p.z - OUT.z) < 3) return { x: OUT.x, z: OUT.z - 0.8, y: OUT.top + 2.2, label: 'Penstock wheel' };
    return { x: OUT.ladderX, z: OUT.z + 0.8, y: OUT.sill + 2.2, label: 'Ladder' };
  }

  // ======================================================================= the lock
  private buildLock() {
    const g = this.game;
    g.interact.add({ id: 'dl_leave', pos: new THREE.Vector3(X + ARRIVE.x, Y + 1, R1.z0 + 0.9), radius: 2.2, icon: 'star', label: 'Climb back up the culvert',
      enabled: () => g.interior === 'locks', onUse: () => this.leave() });
    // the two gate leaves: lifted straight up in their towers
    for (const z of [R1.lowGate, R1.upGate]) {
      const lg = new Geo(), w = R1.cx1 - R1.cx0;
      lg.box(w, GATE_H, 0.5, { at: [0, GATE_H / 2, 0], color: 0x4f4a42, layer: T.TIMBER, uvScale: 0.4 });
      for (let y = 0.8; y < GATE_H; y += 1.6) lg.box(w + 0.1, 0.2, 0.62, { at: [0, y, 0], color: 0x3a3f42, layer: T.METAL });
      lg.box(w, 3.8, 0.54, { at: [0, 1.9, 0], color: 0x55603f, layer: T.ROCK });
      for (const s of [-1, 1]) {
        lg.box(w, 0.23, 0.1, { at: [0, GATE_H - 0.16, s * 0.3], color: 0xd3aa63, layer: T.BRASS });
        for (const d of [-1, 1]) lg.beam([d * 2.76, 9.24, s * 0.3], [0, 5.9, s * 0.3], 0.26, 0.12, { color: 0xad7740, layer: T.BRASS });
      }
      const m = lg.mesh(worldMat()); m.position.set(X + (R1.cx0 + R1.cx1) / 2, Y + R1.bed, z); this.group.add(m); this.leaves.push(m);
    }
    // the chamber's water, which rises and falls
    {
      const wg = new Geo(); wg.box(R1.cx1 - R1.cx0, 0.06, R1.upGate - R1.lowGate, { at: [0, -0.03, 0], color: WATER, layer: T.FLAT, emit: 0.12 });
      this.chamberWater = wg.mesh(worldMat()); this.chamberWater.position.set(X + (R1.cx0 + R1.cx1) / 2, Y + HIGH_W, (R1.lowGate + R1.upGate) / 2); this.group.add(this.chamberWater);
    }
    // the pontoon: a timber deck on a steel hull, a bollard at each end; it rides the water, and carries whoever stands on it
    {
      const pg = new Geo(), w = PONTOON.w, l = PONTOON.l;
      pg.box(w, 1.1, l, { at: [0, -0.65, 0], color: 0x3f4448, layer: T.PLATE, uvScale: 0.5 });
      pg.box(w - 0.1, 0.12, l - 0.1, { at: [0, -0.06, 0], color: 0xa57a4d, layer: T.PLANKS, uvScale: 0.6 });
      for (const s of [-1, 1]) {
        pg.box(w, 0.08, 0.16, { at: [0, 0.02, s * (l / 2 - 0.1)], color: 0xd4b04a, layer: T.STRIPE });
        pg.cyl(0.16, 0.2, 0.4, 8, { at: [0, 0.2, s * (l / 2 - 0.45)], color: 0x2b2d30, layer: T.METAL });
      }
      for (const s of [-1, 1]) pg.box(0.3, 0.5, l - 0.6, { at: [s * (w / 2 + 0.05), -0.55, 0], color: 0x1d1f21, layer: T.RUBBER });
      // Fairlead on the quay side, at the actual end of the hauling line.
      pg.cyl(0.12, 0.15, 0.32, 8, { at: [-w / 2 + 0.5, 0.16, l / 2 - 0.45], color: 0x2b353b, layer: T.METAL });
      pg.cyl(0.18, 0.18, 0.08, 8, { at: [-w / 2 + 0.5, 0.36, l / 2 - 0.45], color: 0xd8a35a, layer: T.BRASS });
      for (const s of [-1, 1]) {
        pg.box(w - 0.16, 0.034, 0.12, { at: [0, 0.017, s * 1.48], color: 0xf3d186, emit: 0.16 });
        for (const d of [-1, 1]) pg.beam([s * 0.46, 0.02, d * 0.66], [s * 1.04, 0.02, 0], 0.15, 0.026, { color: 0xffda84, emit: 0.24 });
      }
      this.pontoon.add(pg.mesh(worldMat())); this.group.add(this.pontoon);
      g.movers.add(this.pontoon, [w / 2, 0.25, l / 2], (_t, out) => { out.set(X + PONTOON.x, Y + this.deckY(), this.lk.pz); }, { tag: 'wood', offsetY: -0.25 });
      this.rope = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: 0xa78c65 }));
      this.rope.visible = false; this.group.add(this.rope);
    }
    const pointer = new Geo();
    pointer.box(0.14, 1.94, 0.09, { at: [0, 0.62, 0], color: 0xff663e, emit: 0.82 });
    pointer.cyl(0.24, 0.24, 0.22, 12, { rot: [Math.PI / 2, 0, 0], color: 0xe4a75a, layer: T.BRASS });
    this.needle = pointer.mesh(worldMat());
    this.needle.position.set(X + dial.x - 0.38, Y + dial.y, dial.z);
    this.needle.rotation.y = -Math.PI / 2;
    this.group.add(this.needle);
    // the lamps on the controls: a gate's lamp is green when the water either side of it stands level, red when it holds the gate shut
    for (const [k, c] of Object.entries(CTRL)) {
      const handle = new Geo(), haul = k.startsWith('haul'), paddle = k.endsWith('Pad');
      if (haul) {
        for (let i = 0; i < 4; i++) handle.box(1.9, 0.08, 0.08, { rot: [0, i * Math.PI / 4, 0], color: 0xa5764c, layer: T.TIMBER });
      } else if (paddle) {
        handle.torus(0.42, 0.055, 6, 18, { rot: [Math.PI / 2, 0, 0], color: 0xd64b2d, layer: T.METAL });
        for (let i = 0; i < 3; i++) handle.box(0.82, 0.042, 0.052, { rot: [0, i * Math.PI / 3, 0], color: 0xdaae60, layer: T.BRASS });
        handle.cyl(0.065, 0.05, 0.19, 8, { at: [-0.42, 0.07, 0], color: 0xffcf77, layer: T.BRASS });
      } else {
        handle.box(0.1, 0.85, 0.1, { at: [0, 0.4, 0], color: 0xade2df, layer: T.METAL });
        handle.sphere(0.135, 10, 6, { at: [0, 0.82, 0], color: 0xde4726, emit: 0.24 });
      }
      const arm = handle.mesh(worldMat());
      arm.position.set(X + c.x, Y + R1.hi + (haul ? 0.82 : paddle ? 1.04 : 0.98), c.z);
      this.handles[k as keyof typeof CTRL] = arm;
      this.group.add(arm);
      const mat = lampMat(0x1d1b18); this.lamps[k] = mat;
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), mat);
      m.position.set(X + c.x + (haul ? 0 : 0.64), Y + R1.hi + (k.startsWith('haul') ? 1.2 : 1.55), c.z); this.group.add(m);
    }
    const ctl = (id: keyof typeof CTRL, label: () => string, enabled: () => boolean, onUse: () => void) =>
      g.interact.add({ id: 'dl_' + id, pos: new THREE.Vector3(X + CTRL[id].x, Y + R1.hi + 1, CTRL[id].z), radius: 1.45, icon: 'cog', priority: 0.5, label, enabled: () => g.interior === 'locks' && this.stage === 'lock' && enabled(), onUse });
    const lk = this.lk;
    ctl('lowPad', () => (lk.lowPad ? 'Shut the lower paddles' : 'Open the lower paddles'), () => true, () => this.paddle('low'));
    ctl('upPad', () => (lk.upPad ? 'Shut the upper paddles' : 'Open the upper paddles'), () => true, () => this.paddle('up'));
    ctl('lowGate', () => (lk.lowGate ? 'Close the lower gate' : 'Open the lower gate'), () => !this.haul, () => this.gateLever('low'));
    ctl('upGate', () => (lk.upGate ? 'Close the upper gate' : 'Open the upper gate'), () => !this.haul, () => this.gateLever('up'));
    ctl('haulIn', () => 'Haul the pontoon into the lock', () => lk.pont === 'basin' && !this.haul, () => this.startHaul('chamber'));
    ctl('haulOut', () => 'Haul the pontoon up the canal', () => lk.pont === 'chamber' && !this.haul, () => this.startHaul('slot'));
    // a way out of the chamber, from the water that stands in it
    climbFaces(g, [{ id: 'dl_chamber', kind: 'ladder', x: X + R1.cx0, z: 126.5, nx: 1, nz: 0, half: 0.45, y0: Y + lk.L, y1: Y + R1.hi }], () => g.interior === 'locks');
  }
  /** the pontoon's deck height (local): on whichever water it floats */
  private deckY() {
    const z = this.lk.pz;
    return (z < R1.lowGate ? LOW_W : z > R1.upGate ? HIGH_W : this.lk.L) + DECK;
  }
  private level(want: number) { return Math.abs(this.lk.L - want) < 0.05; }
  private paddle(which: 'low' | 'up') {
    const g = this.game, lk = this.lk;
    if (which === 'low') lk.lowPad = !lk.lowPad; else lk.upPad = !lk.upPad;
    const open = which === 'low' ? lk.lowPad : lk.upPad;
    g.sfx('lever', { pos: g.player.pos }); g.sfx('splash', { pos: g.player.pos, vol: open ? 0.6 : 0.3 });
    if (open && lk.lowPad && lk.upPad) g.hud.toast('Both paddles open', 'warn', 'Shut one to change the level');
    else if (open && (lk.lowGate || lk.upGate)) g.hud.toast('Gate open', 'info', 'Close it to change the level');
    else if (open) g.hud.toast(which === 'low' ? 'Draining the lock' : 'Filling the lock', 'info', 'Wait for the green lamp');
    this.saveLock();
  }
  private gateLever(which: 'low' | 'up') {
    const g = this.game, lk = this.lk, low = which === 'low';
    const isOpen = low ? lk.lowGate : lk.upGate;
    if (!isOpen && !this.level(low ? LOW_W : HIGH_W)) {
      g.sfx('ui_error'); g.cameraRig.shake(0.12);
      g.hud.toast('Gate held shut', 'warn', low ? 'Drain the lock first' : 'Fill the lock first');
      return;
    }
    if (low) lk.lowGate = !lk.lowGate; else lk.upGate = !lk.upGate;
    g.sfx(isOpen ? 'gate_close' : 'gate_open', { pos: this.leaves[low ? 0 : 1].position });
    this.saveLock();
  }
  private startHaul(to: Pont) {
    const g = this.game, lk = this.lk;
    if (to === 'chamber' && !lk.lowGate) { g.sfx('ui_error'); g.hud.toast('Open the lower gate first', 'warn'); return; }
    if (to === 'slot' && !lk.upGate) { g.sfx('ui_error'); g.hud.toast('Open the upper gate first', 'warn'); return; }
    this.haul = { to, from: lk.pz, t: 0 };
    g.sfx('rope_creak', { pos: g.player.pos, vol: 0.9 });
  }
  private saveLock() {
    const lk = this.lk;
    const bits = 128 | (lk.lowPad ? 1 : 0) | (lk.lowGate ? 2 : 0) | (lk.upPad ? 4 : 0) | (lk.upGate ? 8 : 0) | (lk.pont === 'chamber' ? 16 : 0) | (lk.pont === 'slot' ? 32 : 0) | (lk.L > 1 ? 64 : 0);
    this.game.state.setFlag('dl_lock', bits);
  }
  private loadLock() {
    const st = this.game.state, b = st.flag('dl_lock'), lk = this.lk, solved = st.flag('dl_stage') >= 1;
    if (solved) Object.assign(lk, { lowPad: false, lowGate: false, upPad: false, upGate: true, L: HIGH_W, pont: 'slot' });
    else if (!(b & 128)) Object.assign(lk, { lowPad: false, lowGate: false, upPad: false, upGate: false, L: HIGH_W, pont: 'basin' });
    else {
      lk.lowPad = !!(b & 1); lk.lowGate = !!(b & 2); lk.upPad = !!(b & 4); lk.upGate = !!(b & 8);
      lk.pont = b & 32 ? 'slot' : b & 16 ? 'chamber' : 'basin';
      lk.L = lk.lowGate ? LOW_W : lk.upGate ? HIGH_W : lk.lowPad && lk.upPad ? 1 : lk.lowPad ? LOW_W : lk.upPad ? HIGH_W : b & 64 ? HIGH_W : LOW_W;
    }
    lk.pz = PONTOON[lk.pont];
    lk.lowLift = lk.lowGate ? 1 : 0; lk.upLift = lk.upGate ? 1 : 0;
    this.haul = null;
    this.handles.lowPad.rotation.y = lk.lowPad ? Math.PI * 1.5 : 0;
    this.handles.upPad.rotation.y = lk.upPad ? Math.PI * 1.5 : 0;
    this.handles.haulIn.rotation.y = this.handles.haulOut.rotation.y = 0;
  }
  private lockSolved() {
    const g = this.game;
    if (this.stage !== 'lock') return;
    this.stage = 'bilge';
    g.state.setFlag('dl_stage', Math.max(1, g.state.flag('dl_stage')));
    g.hud.banner('LOCK 9', 'The pontoon bridges the upper canal', '');
    g.sfx('secret'); g.state.addXp(150);
    this.checkpoint(X + 9.8, Y + R1.hi, 140, Math.PI / 2);
  }
  private updateLock(dt: number) {
    const g = this.game, lk = this.lk, p = g.player.pos;
    // the chamber's water: a gate open ties it to that side; paddles let it run toward one side or the other
    const want = lk.lowGate ? LOW_W : lk.upGate ? HIGH_W : lk.lowPad && lk.upPad ? 1 : lk.lowPad ? LOW_W : lk.upPad ? HIGH_W : lk.L;
    if (lk.L !== want) {
      const was = lk.L;
      lk.L += clamp(want - lk.L, -RATE * dt, RATE * dt);
      if (Math.random() < dt * 4) g.fx.emit(_v.set(X + (R1.cx0 + R1.cx1) / 2 + rand(-2.5, 2.5), Y + lk.L + 0.05, want < was ? R1.lowGate + 0.6 : R1.upGate - 0.6), { count: 3, speed: [1, 2.5], up: 2, life: [0.4, 0.8], size: [0.2, 0.45], color: 0xa8d4d8, gravity: 6, alpha: 0.7 });
      if (Math.abs(lk.L - want) < 1e-3) { lk.L = want; this.saveLock(); g.sfx('plate_click', { vol: 0.6 }); }
    }
    // the gates ride up and down their towers; a closed one is a wall
    lk.lowLift = clamp(lk.lowLift + (lk.lowGate ? 1 : -1) * dt / LIFT_T, 0, 1);
    lk.upLift = clamp(lk.upLift + (lk.upGate ? 1 : -1) * dt / LIFT_T, 0, 1);
    [lk.lowLift, lk.upLift].forEach((lift, i) => {
      const m = this.leaves[i], z = i ? R1.upGate : R1.lowGate;
      m.position.y = Y + R1.bed + smooth(0, 1, lift) * GATE_LIFT;
      const shut = lift < 0.5;
      if (shut && !this.leafCol[i]) this.leafCol[i] = g.physics.toggle(g.physics.addBox(X + (R1.cx0 + R1.cx1) / 2, Y + R1.bed + GATE_H / 2, z, (R1.cx1 - R1.cx0) / 2, GATE_H / 2, 0.3));
      else if (!shut && this.leafCol[i]) { g.physics.remove(this.leafCol[i]!); this.leafCol[i] = null; }
    });
    // hauling: the rope runs from the capstan to the pontoon's near bollard
    if (this.haul) {
      const h = this.haul, target = PONTOON[h.to];
      h.t += dt;
      const k = smooth(0, 1, Math.min(1, h.t / HAUL_T));
      lk.pz = h.from + (target - h.from) * k;
      if (k > 0.02 && k < 0.98 && Math.floor(8 * h.t) !== Math.floor(8 * (h.t - dt))) {
        for (const side of [-1, 1]) {
          _v.set(X + PONTOON.x + side * 2.56, Y + this.deckY() - DECK, lk.pz + PONTOON.l / 2);
          g.fx.emit(_v, { count: 3, speed: [0.3, 0.8], up: 0.85, life: [0.3, 0.52], size: [0.09, 0.21], color: 0xc8f6f3, gravity: 3, alpha: 0.68 });
        }
      }
      const c = h.to === 'chamber' ? CTRL.haulIn : CTRL.haulOut;
      const a = _v.set(X + c.x, Y + R1.hi + 0.6, c.z), b = _w.set(X + PONTOON.x - PONTOON.w / 2 + 0.5, Y + this.deckY() + 0.3, lk.pz + PONTOON.l / 2 - 0.45);
      this.handles[h.to === 'chamber' ? 'haulIn' : 'haulOut'].rotation.y = k * Math.PI * 8;
      this.rope.visible = true; this.rope.position.copy(a); this.rope.lookAt(b); this.rope.scale.z = a.distanceTo(b);
      if (Math.random() < dt * 1.5) g.sfx('rope_creak', { pos: a, vol: 0.5 });
      if (h.t >= HAUL_T) {
        lk.pont = h.to; lk.pz = target; this.haul = null; this.rope.visible = false; this.saveLock();
        g.sfx('plate_click');
        if (h.to === 'slot') this.lockSolved();
      }
    } else this.rope.visible = false;
    this.chamberWater.position.y = Y + lk.L;
    this.needle.rotation.z = dial.sweep * (1 - 2 * (lk.L - LOW_W) / (HIGH_W - LOW_W));
    this.handles.lowGate.rotation.x = lk.lowLift - 0.5;
    this.handles.upGate.rotation.x = lk.upLift - 0.5;
    for (const k of ['lowPad', 'upPad'] as const) {
      const wheel = this.handles[k].rotation;
      wheel.y += clamp((lk[k] ? Math.PI * 1.5 : 0) - wheel.y, -dt * 6, dt * 6);
    }
    // the control lamps
    const set = (k: string, c: number, on = true) => this.lamps[k].color.setHex(c).multiplyScalar(on ? 2.2 : 1);
    const okLow = lk.lowGate || this.level(LOW_W), okUp = lk.upGate || this.level(HIGH_W);
    set('lowGate', okLow ? 0x5cff8a : 0xff3a22); set('upGate', okUp ? 0x5cff8a : 0xff3a22);
    set('lowPad', lk.lowPad ? 0xffb35e : 0x2a2622, lk.lowPad); set('upPad', lk.upPad ? 0xffb35e : 0x2a2622, lk.upPad);
    set('haulIn', lk.pont === 'basin' && lk.lowGate ? 0x5cff8a : 0x2a2622); set('haulOut', lk.pont === 'chamber' && lk.upGate ? 0x5cff8a : 0x2a2622);
    // anyone in the canal's water is helped out onto the nearest quay
    const lx = p.x - X;
    if (lx > R1.cx0 && lx < R1.cx1 && p.z > R1.z0 && p.z < R1.z1 && !g.player.mode && !g.player.dead) {
      const surf = p.z < R1.lowGate ? LOW_W : p.z > R1.upGate ? HIGH_W : lk.L;
      if (p.y < Y + surf - 0.35) {
        const hi = p.z >= STAIR.z1;
        g.player.teleport(X + R1.cx0 - 1.2, Y + (hi ? R1.hi : 0) + 0.1, clamp(p.z, R1.z0 + 1.5, R1.z1 - 1), -Math.PI / 2);
        g.sfx('splash', { pos: p });
        if (!this.toldWater) { this.toldWater = true; g.hud.toast('Out of the water', 'info', 'The lock is deep and cold. Work it from the quays'); }
      }
    }
  }

  // ======================================================================= the bilge
  private buildBilge() {
    // the live water: a sheet of blue over the bilge that flickers before the switchgear arcs
    const og = new THREE.PlaneGeometry(R2.x1 - R2.x0, R2.z1 - R2.z0).rotateX(-Math.PI / 2);
    this.overlay = new THREE.Mesh(og, new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.overlay.position.set(X + (R2.x0 + R2.x1) / 2, Y + R2.water + 0.03, (R2.z0 + R2.z1) / 2); this.overlay.renderOrder = 3; this.group.add(this.overlay);
    // The same warning that lights the surface runs down the three switchboard leads.
    const arcs = new Geo();
    for (const s of [-1, 0, 1]) {
      arcs.tube([[0.45, 1.2, s ? s * 1.8 : 0.6], [-0.37, 0.52, s * 1.6], [-0.15, 0.13, s * 1.6 + 0.29],
        [-0.34, -0.7, s * 1.6 - 0.17], [-0.26, -1.65, s * 1.6], [-0.8, -2.42, s * 2.24], [-2, -2.72, s * 2.88]], 0.06, 5, { curve: false });
    }
    this.arcs = arcs.mesh(new THREE.MeshBasicMaterial({ color: 0xbdefff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.arcs.position.set(X + SWITCH.x - 0.82, Y + SWITCH.y, SWITCH.z);
    this.arcs.visible = false;
    this.group.add(this.arcs);
    // the door to the dock: an iron grille that rises into its lintel
    const mesh = new THREE.Group(), lg = new Geo(), w = DOOR23.w, h = DOOR23.h;
    for (let x = -w / 2 + 0.17; x < w / 2; x += 0.34) lg.box(0.08, h, 0.08, { at: [x, h / 2, 0], color: 0x3d3a35, layer: T.METAL });
    for (const y of [0.4, h * 0.5, h - 0.3]) lg.box(w, 0.14, 0.12, { at: [0, y, 0], color: 0x4c4944, layer: T.METAL });
    mesh.add(lg.mesh(worldMat())); mesh.position.set(X + DOOR23.x, Y + DOOR23.y, DOOR23.z); this.group.add(mesh);
    this.door = { mesh, col: null, open: 0, want: false };
  }
  private spawnWave() {
    const g = this.game, k = this.wave.k, lvl = clamp(g.state.d.level, 5, 6);
    this.wave.spawned = true; this.wave.mobs.length = 0;
    let n = 0;
    for (const [kind, count, variant, name] of WAVES[k]) for (let j = 0; j < count; j++) {
      const x = X + rand(24, 39), z = rand(R2.z0 + 4, R2.z1 - 6), i = n++;
      g.mobs.after(0.3 * i, null, () => {
        if (this.stage !== 'bilge' || g.interior !== 'locks') return;
        const m = g.mobs.spawn(kind, { level: lvl, variant: variant ?? 'normal', name, x, z, floor: Y + floorAt(x - X, z), aggro: true, leash: 400, xpMul: 0.9 });
        this.wave.mobs.push(m); this.roomMobs.set(m.pos, m);
        g.fx.ring(m.pos, 2.2, 0x9fd8e0, 0.5, 2); g.sfx('splash', { pos: m.pos, vol: 0.6 });
      });
    }
    g.hud.banner(k === 0 ? 'THE BILGE' : `WAVE ${k + 1} OF ${WAVES.length}`, k === 0 ? 'The water goes live. Keep to the grates' : 'More come up out of the bilge', 'danger');
    g.sfx('wave_start', { vol: 0.6 });
    if (k === 0) this.liveT = 7;
  }
  private updateBilge(dt: number) {
    const g = this.game, st = g.state, p = g.player.pos, lx = p.x - X;
    const inRoom = lx > R2.x0 && lx < R2.x1 && p.z > R2.z0 && p.z < R2.z1;
    const w = this.wave;
    w.k = st.flag('dl_bilge');
    if (w.k >= WAVES.length) { this.bilgeCleared(); return; }
    if (!w.spawned && inRoom && !g.player.dead) {
      w.nextT -= dt;
      if (w.nextT <= 0) this.spawnWave();
    }
    if (w.spawned) {
      const total = WAVES[w.k].reduce((a, c) => a + c[1], 0), left = w.mobs.filter((m) => m.alive).length;
      if (w.mobs.length === total && left === 0) {
        st.setFlag('dl_bilge', w.k + 1); g.sfx('quest_progress');
        st.d.hp = Math.min(st.maxHp, st.d.hp + st.maxHp * 0.2);
        w.spawned = false; w.nextT = 2.5; w.mobs.length = 0;
        if (w.k + 1 >= WAVES.length) { this.bilgeCleared(); return; }
      }
      // the live water
      this.liveT -= dt;
      if (this.liveT < 2.0 && this.liveT > 0) {
        if (!this.toldLive) { this.toldLive = true; g.hud.toast('The bilge is going live', 'warn', 'Get up on a grate before it arcs'); }
        if (Math.random() < dt * 8) { g.fx.emit(_v.set(X + SWITCH.x - 0.4, Y + SWITCH.y + rand(-1.5, 1.5), SWITCH.z + rand(-2.4, 2.4)), { count: 4, speed: [2, 5], life: [0.1, 0.25], size: [0.1, 0.25], color: 0xbff0ff, glow: 3, additive: true, stretch: 2, sprite: SP.ARC }); }
        if (Math.random() < dt * 2) g.sfx('shockwave', { pos: _v.set(X + SWITCH.x, Y + SWITCH.y, SWITCH.z), vol: 0.35 });
      }
      if (this.liveT <= 0) { this.liveT = rand(8, 10); this.shock(); }
    }
    const warn = this.liveT < 2.0 && w.spawned ? (0.08 + 0.1 * Math.max(0, Math.sin(this.t * 30))) * (1 - this.liveT / 2) : 0;
    this.liveOn = Math.max(0, this.liveOn - dt * 1.6);
    (this.overlay.material as THREE.MeshBasicMaterial).opacity = Math.min(0.7, warn + this.liveOn * 0.6);
    this.arcs.visible = warn > 0 || this.liveOn > 0;
    (this.arcs.material as THREE.MeshBasicMaterial).opacity = Math.min(1, 7 * warn + 2 * this.liveOn);
    if (inRoom) {
      const alive = w.mobs.filter((m) => m.alive).length;
      g.hud.setTimer('The Bilge', `${Math.min(w.k, WAVES.length)} / ${WAVES.length}`, alive ? `${alive} robot${alive > 1 ? 's' : ''} in the bilge` : 'waves cleared', undefined, this);
    }
  }
  /** The switchgear arcs: everything standing in the water takes it. */
  private shock() {
    const g = this.game, p = g.player.pos, wet = Y + R2.floor + 0.2;
    this.liveOn = 1;
    g.sfx('shockwave', { pos: _v.set(X + SWITCH.x, Y + SWITCH.y, SWITCH.z), vol: 1 }); g.cameraRig.shake(0.3);
    for (let i = 0; i < 14; i++) g.fx.emit(_v.set(X + rand(R2.x0 + 1, R2.x1 - 1), Y + R2.water + 0.1, rand(R2.z0 + 1, R2.z1 - 1)), { count: 3, speed: [2, 6], life: [0.12, 0.3], size: [0.15, 0.35], color: 0xbff0ff, glow: 3.5, additive: true, stretch: 2.5, sprite: SP.ARC });
    const lx = p.x - X;
    if (!g.player.dead && lx > R2.x0 && lx < R2.x1 && p.z > R2.z0 && p.z < R2.z1 && p.y < wet && floorAt(lx, p.z) === R2.floor) {
      g.combat.hurtPlayer(g.state.maxHp * 0.16, _v.set(p.x, p.y, p.z), 0, null, false, 'Live water', 'Cross on the dry platforms');
      g.hud.toast('Shocked', 'warn', 'The grates stay dry');
    }
    for (const m of this.wave.mobs) {
      if (!m.alive || m.floor === null || Math.abs(m.floor - (Y + R2.floor)) > 0.05 || m.hover > 0) continue;
      m.takeHit({ dmg: m.maxHp * 0.3, crit: false, dirX: 0, dirZ: 0, knock: 0, heavy: true, source: 'skill', color: 0x9fe6ff, forced: true });
      m.interrupt(1.4);
      g.fx.emit(m.center(_w), { count: 8, speed: [2, 5], life: [0.15, 0.35], size: [0.15, 0.35], color: 0xbff0ff, glow: 3, additive: true, stretch: 2, sprite: SP.ARC });
    }
  }
  private bilgeCleared() {
    const g = this.game, st = g.state;
    if (this.stage !== 'bilge') return;
    this.stage = 'dockWait'; this.setDoor(true);
    st.setFlag('dl_stage', Math.max(2, st.flag('dl_stage')));
    g.hud.banner('BILGE CLEARED', 'The dock gate is open', ''); g.sfx('wave_clear');
    st.d.hp = st.maxHp; g.fx.heal(g.player.pos);
    if (!st.flag('dl_bilgexp')) { st.setFlag('dl_bilgexp'); st.addXp(200); }
    this.checkpoint(X + DOOR23.x, Y + R3.floor, 164.4, 0);
  }

  // ======================================================================= the graving dock
  private buildDock() {
    const g = this.game, y = Y + R3.floor;
    this.sluice = new Sluice(g, this.group);
    const cg = new Geo(), lg = new Geo();
    const sx = 1.7 / 1.3, sy = 0.8 / chestHinge.y, sz = 1.1 / 0.86;
    cg.scale(sx, sy, sz); chestBody(cg, true);
    lg.scale(sx, sy, sz); chestLid(lg, true);
    this.chest.add(cg.mesh(worldMat()));
    this.chestLid = lg.mesh(worldMat()); this.chestLid.position.set(0, sy * chestHinge.y, sz * chestHinge.z); this.chest.add(this.chestLid);
    this.chest.position.set(X + CHEST3.x, y + 0.3, CHEST3.z); this.chest.rotation.y = Math.PI; this.chest.visible = false; this.group.add(this.chest);
    g.interact.add({ id: 'dl_chest', pos: new THREE.Vector3(X + CHEST3.x, y + 1, CHEST3.z + 1.2), radius: 2.8, icon: 'bag', priority: 2, label: "Open the dockmaster's chest",
      enabled: () => g.interior === 'locks' && this.stage === 'done' && !g.state.flag('dl_chest'), onUse: () => this.loot() });
    this.exitLift = new TransferLift(g, this.group, X + LIFT3.x, y + 0.02, LIFT3.z, 0, 1.1, 'Culvert Nine', 'GRAVING DOCK  ·  UP CAGE', false, 0);
    g.interact.add({ id: 'dl_exit', pos: new THREE.Vector3(X + LIFT3.x, y + 1, LIFT3.z + 0.7), radius: 3, icon: 'star', priority: 1, label: 'Ride the cage up to the docks',
      enabled: () => g.interior === 'locks' && this.stage === 'done', onUse: () => this.leave() });
  }
  private startBoss() {
    const g = this.game, y = Y + R3.floor;
    this.stage = 'boss'; this.setDoor(false);
    const m = g.mobs.spawn('mite', { level: 6, variant: 'elite', x: X + 28, z: 206, floor: Y + R3.bed, aggro: false, leash: 400, name: 'Old Barnacle', hpMul: 2.4, dmgMul: 0.5, scale: 2.6 });
    m.def = { ...ENEMIES.mite, name: 'Old Barnacle', boss: true };
    m.dmgTakenMul = SHELL; m.yaw = Math.PI; m.invuln = true;
    this.boss = m; this.roomMobs.set(m.pos, m); this.phase2 = false; this.brood.length = 0;
    // it comes up out of the flooded end onto the dock floor: the first breach, at nobody
    this.pinned = true; this.pin.set(X + 28, 0, 204); this.pinY = Y + R3.bed;
    this.mode = 'intro'; this.modeT = 0;
    this.from.set(X + 28, Y + R3.water - 1, R3.pool + 1.5); this.to.set(X + 28, y, 186);
    g.musicOverride = 'boss'; g.bossSub = 'Phase 1 of 2 · Level 6 · the dock\'s old tenant';
    g.hud.banner('OLD BARNACLE', 'The dock\'s old tenant', 'danger');
    g.sfx('splash', { pos: this.from, vol: 1 });
    m.onDeath = () => {
      const st = g.state;
      this.endLandingRing();
      this.stage = 'done'; this.setDoor(true); this.boss = null; g.bossSub = null; this.pinned = false;
      g.mobs.clear((x) => x !== m);
      g.musicOverride = 'victory';
      g.mobs.after(4.2, null, () => { if (g.interior === 'locks') g.musicOverride = 'dungeon'; });
      g.slowMo(0.25, 1.6); g.cameraRig.shake(0.8);
      g.hud.banner('THE GRAVING DOCK', 'Old Barnacle is done', 'level');
      const first = !st.flag('dl_clear');
      st.setFlag('dl_stage', 3); st.setFlag('dl_clear');
      if (first) st.addXp(900);
      this.chest.visible = true; g.fx.levelUp(this.chest.position);
    };
  }
  private tip(id: string, title: string, sub: string, kind: 'info' | 'warn' | 'good' = 'info') {
    if (this.told.has(id)) return;
    this.told.add(id); this.game.hud.toast(title, kind, sub);
  }
  private setMode(mode: Locks['mode']) { this.mode = mode; this.modeT = 0; }
  private startDive() {
    const g = this.game, m = this.boss!;
    m.aggro = false; m.invuln = true; m.targetable = false;
    this.from.set(m.pos.x, m.pos.y, m.pos.z);
    this.to.set(clamp(m.pos.x, X + R3.x0 + 3, X + R3.x1 - 3), Y + R3.bed, R3.pool + 3.5);
    this.pinned = true; this.pin.copy(this.from); this.pinY = this.from.y;
    this.setMode('dive');
    g.sfx('enemy_attack_tell', { pos: m.pos });
    if (this.phase2) {
      for (let i = 0; i < 2; i++) {
        const x = X + clamp(m.pos.x - X + (i ? 4 : -4), R3.x0 + 3, R3.x1 - 3), z = R3.pool - 1.5;
        const b = g.mobs.spawn('mite', { level: 5, x, z, floor: Y + R3.floor, aggro: true, leash: 400, xpMul: 0.5, noLoot: true });
        this.brood.push(b); this.roomMobs.set(b.pos, b);
        g.fx.ring(b.pos, 1.8, 0x9fd8e0, 0.5, 2); g.sfx('splash', { pos: b.pos, vol: 0.6 });
      }
    }
  }
  private endLandingRing() {
    this.game.fx.endTelegraph(this.landingRing);
    this.landingRing = null;
  }
  private landBoss(intro: boolean) {
    this.endLandingRing();
    const g = this.game, m = this.boss!, y = Y + R3.floor, p = g.player.pos;
    this.pinned = false; m.floor = y;
    _v.set(this.to.x, y + 0.1, this.to.z);
    g.fx.dust(_v, 18, 2.2, 0x9a9a92); g.fx.chunks(_v, 7, [0x8a8a84, 0x55603f], 5, 0.2, T.FREESTONE);
    g.fx.emit(_v, { count: 20, speed: [3, 7], up: 4, life: [0.5, 1.0], size: [0.2, 0.5], color: 0xa8d4d8, gravity: 12, alpha: 0.8 });
    g.cameraRig.shake(0.5); g.sfx('boss_slam', { pos: _v }); g.haptic(40);
    if (!g.player.dead && Math.hypot(p.x - this.to.x, p.z - this.to.z) < 2.8 && Math.abs(p.y - y) < 2) g.combat.hurtPlayer(g.state.maxHp * 0.22, _v, 7, null, false, 'Barnacle breach', 'Leave the splash zone');
    m.invuln = false; m.targetable = true;
    if (intro) {
      this.setMode('land'); this.landT = 2;
      g.mobs.after(1.2, null, () => {
        if (!this.boss?.alive) return;
        this.boss.aggro = true;
        this.tip('shell', 'Armored shell', 'Strike after it lands');
      });
      return;
    }
    m.forceBreak(); m.holdBroken(this.phase2 ? 3.2 : 3.8);
    m.dmgTakenMul = 1;
    this.setMode('stranded');
    g.slowMo(0.3, 0.25);
    this.tip('strand', 'Stranded', 'It landed on its back on dry stone: hit it now', 'good');
  }
  private updateBoss(dt: number) {
    const g = this.game, m = this.boss, p = g.player.pos;
    if (!m?.alive) return;
    this.modeT += dt;
    if (!this.phase2 && m.hpFrac <= 0.5) {
      this.phase2 = true;
      g.hud.banner('THE TIDE TURNS', 'It dives sooner · its brood comes up with it', 'danger');
      g.sfx('elite_roar', { pos: m.pos }); g.cameraRig.shake(0.5);
    }
    g.bossSub = `Phase ${this.phase2 ? 2 : 1} of 2 · Level ${m.level} · the dock's old tenant`;
    const arc = (dur: number, peak: number) => {
      const k = Math.min(1, this.modeT / dur);
      this.pin.set(this.from.x + (this.to.x - this.from.x) * k, 0, this.from.z + (this.to.z - this.from.z) * k);
      this.pinY = this.from.y + (this.to.y - this.from.y) * k + Math.sin(k * Math.PI) * peak;
      m.yaw = Math.atan2(this.to.x - this.from.x, this.to.z - this.from.z);
      return k >= 1;
    };
    switch (this.mode) {
      case 'intro': if (arc(0.9, 6)) this.landBoss(true); break;
      case 'land': {
        m.dmgTakenMul = SHELL;
        this.landT += dt;
        const busy = m.state === 'windup' || m.state === 'active' || m.state === 'broken';
        if (this.landT > (this.phase2 ? 4.5 : 6) && !busy && m.aggro) this.startDive();
        break;
      }
      case 'dive':
        if (arc(0.8, 3.5)) {
          g.sfx('splash', { pos: this.to, vol: 1 });
          g.fx.emit(_v.set(this.to.x, Y + R3.water, this.to.z), { count: 24, speed: [3, 7], up: 6, life: [0.5, 1.1], size: [0.25, 0.6], color: 0xa8d4d8, gravity: 12, alpha: 0.8 });
          this.pinY = Y + R3.bed; this.setMode('under');
          this.tip('dive', 'It went under', 'Step out of the red ring');
        }
        break;
      case 'under': case 'aim': {
        // its wake runs along the flooded end toward the player
        const tx = clamp(p.x, X + R3.x0 + 3, X + R3.x1 - 3);
        this.pin.x += clamp(tx - this.pin.x, -9 * dt, 9 * dt); this.pin.z = R3.pool + 2.2;
        this.rippleT -= dt;
        if (this.rippleT <= 0) { this.rippleT = 0.22; g.fx.ring(_v.set(this.pin.x, Y + R3.water + 0.05, this.pin.z), 1.6, 0x9fd8e0, 0.5, 1.2); }
        if (this.mode === 'under' && this.modeT > 1.1) {
          this.to.set(clamp(p.x, X + R3.x0 + 3, X + R3.x1 - 3), Y + R3.floor, clamp(p.z, R3.z0 + 3, R3.pool - 3));
          this.landingRing = g.fx.telegraph({ shape: 0, x: this.to.x, y: Y + R3.floor + 0.05, z: this.to.z, radius: 2.8, dur: AIM_T + BREACH_T, hold: true, color: 0xff3a22 });
          g.sfx('boss_windup', { pos: this.to });
          this.setMode('aim');
        } else if (this.mode === 'aim' && this.modeT > AIM_T) {
          this.from.set(this.pin.x, Y + R3.water - 1, this.pin.z);
          g.sfx('splash', { pos: this.from, vol: 1 });
          this.setMode('breach');
        }
        break;
      }
      case 'breach': if (arc(BREACH_T, 6)) this.landBoss(false); break;
      case 'stranded':
        if (m.hpFrac <= 0.25) m.freeFinish = Math.max(m.freeFinish, 0.3);
        if (this.modeT > (this.phase2 ? 3.2 : 3.8) && m.state !== 'broken') {
          this.setMode('land'); this.landT = 0; m.dmgTakenMul = SHELL; m.aggro = true;
          this.tip('closed', 'It rights itself', 'Shell shut again: keep clear until it dives');
        }
        break;
    }
  }
  private loot() {
    const g = this.game, st = g.state, pos = this.chest.position.clone().add(new THREE.Vector3(0, 0.8, 0.6));
    if (st.flag('dl_chest')) return;
    st.setFlag('dl_chest'); g.sfx('chest_open'); g.haptic(30);
    g.loot.scrip(pos, 350, 1.6); g.loot.item(pos, 'servo', 2, 1.4); g.loot.item(pos, 'cell', 1, 1.4); g.loot.item(pos, 'kit', 2, 1.4);
    g.fx.emit(pos, { count: 26, speed: [2, 6], up: 5, life: [0.5, 1.1], size: [0.15, 0.4], color: 0xffd23a, color2: 0x9fd8e0, glow: 3, gravity: 6, sprite: SP.STAR });
    g.hud.toast('The way out is open', 'good', 'The cage by the north wall goes up to the docks');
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
  private checkpoint(x: number, y: number, z: number, yaw: number) { const c = this.game.combat.checkpoint; if (c) { c.x = x; c.y = y; c.z = z; c.yaw = yaw; } }
  /** Where a room reached is resumed from: the foot of the culvert steps, the ledge over the lock, or the dock's gate. */
  private startAt(s: number) {
    return s >= 2 ? { x: X + DOOR23.x, y: Y + R3.floor, z: 164.4, yaw: 0 } : s === 1 ? { x: X + 9.8, y: Y + R1.hi, z: 140, yaw: Math.PI / 2 } : { x: X + ARRIVE.x, y: Y, z: ARRIVE.z, yaw: ARRIVE.yaw };
  }
  enter() {
    const g = this.game, at = this.startAt(g.state.flag('dl_stage'));
    void g.travel({ ...at, interior: 'locks', look: LOOK, sound: 'lift_start', onArrive: () => {
      this.group.visible = true;
      this.reset();
      g.zoneName = 'Drowned Locks'; g.zoneDanger = true;
      const s = g.state.flag('dl_stage');
      g.hud.banner('THE DROWNED LOCKS', ['Lock · Bilge · Graving Dock', 'The Bilge', 'The Graving Dock', 'Cleared'][s] ?? '', '');
      if (s === 0) g.mobs.after(1.2, null, () => {
        if (g.interior !== 'locks' || this.stage !== 'lock') return;
        if (this.lk.pont === 'chamber') g.hud.toast('Pontoon in lock', 'info', 'Raise it to the upper canal');
        else g.hud.toast('Work the lock', 'info', 'Use the paddles on the quay');
      });
    } });
  }
  leave() {
    const g = this.game;
    void g.travel({ x: OUT.x, y: OUT.sill, z: OUT.z + 3.2, yaw: 0, interior: null, sound: 'lift_start', onArrive: () => this.shutdown() });
  }
  private shutdown() {
    const g = this.game;
    this.endLandingRing();
    this.group.visible = false; this.stage = 'idle';
    this.sluice.release();
    g.combat.checkpoint = null; g.mobs.bounds = null; g.musicOverride = null; g.bossSub = null;
    this.boss = null; this.pinned = false; this.roomMobs.clear(); this.brood.length = 0;
    this.wave.spawned = false; this.wave.mobs.length = 0; this.haul = null;
  }
  /** Resume from the saved flags: the room reached, the lock as it was left, the waves cleared. */
  private reset() {
    const g = this.game, st = g.state, s = st.flag('dl_stage');
    this.endLandingRing();
    this.stage = s >= 3 ? 'done' : s === 2 ? 'dockWait' : s === 1 ? 'bilge' : 'lock';
    this.loadLock();
    this.sluice.reset();
    this.roomMobs.clear(); this.brood.length = 0;
    this.wave.k = st.flag('dl_bilge'); this.wave.spawned = false; this.wave.mobs.length = 0; this.wave.nextT = 1.2;
    this.liveT = 9; this.liveOn = 0;
    this.boss = null; this.pinned = false; this.mode = 'land';
    this.chest.visible = s >= 3; this.chestOpen = st.flag('dl_chest') ? 1 : 0; this.chestLid.rotation.x = st.flag('dl_chest') ? -1.9 : 0;
    this.exitLift.setOpen(s >= 3 ? 1 : 0);
    this.setDoor(s >= 2, true);
    g.musicOverride = 'dungeon';
    const at = this.startAt(s);
    g.combat.checkpoint = { ...at, onRespawn: () => this.onRespawn() };
    g.mobs.bounds = (pos, r) => this.clampMob(pos, r);
  }
  private onRespawn() {
    const g = this.game;
    this.endLandingRing();
    g.mobs.clear(); g.combat.clearShots();
    this.roomMobs.clear(); this.brood.length = 0; this.boss = null; this.pinned = false; g.bossSub = null;
    this.wave.spawned = false; this.wave.mobs.length = 0; this.wave.nextT = 1.2;
    if (this.stage === 'boss') { this.stage = 'dockWait'; this.setDoor(true); g.musicOverride = 'dungeon'; }
  }
  /** Each room's robots keep to that room; the boss goes where its dive puts it, and walks on the bilge's grates. */
  private clampMob(pos: THREE.Vector3, r: number) {
    const m = this.roomMobs.get(pos);
    if (m && m === this.boss && this.pinned) { pos.x = this.pin.x; pos.z = this.pin.z; m.floor = this.pinY; return; }
    const lx = pos.x - X;
    if (pos.z > DOOR23.z) {
      pos.x = clamp(pos.x, X + R3.x0 + r + 0.3, X + R3.x1 - r - 0.3);
      pos.z = clamp(pos.z, R3.z0 + r + 0.3, R3.pool - Math.min(r, 1.2));
      if (m) m.floor = Y + R3.floor;
      return;
    }
    pos.x = clamp(pos.x, X + Math.max(R2.x0, ENTRY2.x1 + 1.7) + r * 0.5, X + R2.x1 - 4.2);
    pos.z = clamp(pos.z, R2.z0 + r + 0.3, R2.z1 - r - 0.3);
    if (m && m.hover === 0) m.floor = Y + floorAt(pos.x - X, pos.z);
    void lx;
  }

  /** Off the low quay: to the foot of the west stair, and from near its foot to its head (so a follower is never left at the foot). */
  private stairsUp(): Target {
    const p = this.game.player.pos, mx = X + (STAIR.x0 + STAIR.x1) / 2, foot = STAIR.z0 - 1;
    const onIt = p.x > X + STAIR.x0 - 0.5 && p.x < X + STAIR.x1 + 0.5 && p.z > foot - 0.5;
    return onIt || Math.hypot(p.x - mx, p.z - foot) < 3.5 ? { x: mx, y: Y + R1.hi + 2.2, z: STAIR.z1 + 1.2, label: 'Stairs up' } : { x: mx, y: Y + 2.2, z: foot, label: 'Stairs up' };
  }
  private guideTarget(): Target | null {
    const g = this.game, p = g.player.pos, s = this.stage, lk = this.lk;
    const at = (x: number, y: number, z: number, label: string): Target => ({ x: X + x, y: Y + y, z, label });
    if (s === 'lock') {
      const c = (k: keyof typeof CTRL, label: string) => at(CTRL[k].x, R1.hi + 2.2, CTRL[k].z, label);
      let t: Target;
      if (this.haul) t = at(PONTOON.x, R1.hi + 2.6, lk.pz, 'Pontoon');
      else if (lk.pont === 'basin' && lk.upGate) t = c('upGate', 'Close upper gate');
      else if (lk.pont === 'basin') {
        if (lk.lowGate) t = c('haulIn', 'Capstan');
        else if (lk.upPad) t = c('upPad', 'Shut upper paddles');
        else if (this.level(LOW_W) || lk.lowPad) t = c('lowGate', 'Lower gate');
        else t = c('lowPad', 'Lower paddles');
      }
      else if (lk.lowGate) t = c('lowGate', 'Close lower gate');
      else if (lk.upGate) t = c('haulOut', 'Capstan');
      else if (lk.lowPad) t = c('lowPad', 'Shut lower paddles');
      else if (this.level(HIGH_W) || lk.upPad) t = c('upGate', 'Upper gate');
      else t = c('upPad', 'Upper paddles');
      if (p.y < Y + R1.hi - 0.6 && p.x - X < R1.cx0) return this.stairsUp();
      return t;
    }
    if (s === 'bilge') {
      if (p.x - X < LEDGE.x1 - 0.5) return p.y < Y + R1.hi - 0.6 ? this.stairsUp() : at(ENTRY2.x1 + 1, R2.grate + 2.2, (ENTRY2.z0 + ENTRY2.z1) / 2, 'The Bilge');
      const live = this.wave.mobs.filter((m) => m.alive);
      if (live.length) return { x: live[0].pos.x, y: live[0].pos.y + 2.2, z: live[0].pos.z, label: 'Robots' };
      return at(30, R2.grate + 2.2, 134, 'The Bilge');
    }
    // Clear the approach pin while the replacement comes down behind Barnacle.
    if (s === 'dockWait' && p.z > R3.z0 + 3) return null;
    if (s === 'dockWait') return p.z < DOOR23.z - 0.5 ? at(DOOR23.x, DOOR23.y + 2.2, DOOR23.z, 'Graving Dock') : at(28, R3.floor + 2.2, 182, 'Graving Dock');
    if (s === 'done') return g.state.flag('dl_chest') ? at(LIFT3.x, R3.floor + 2.2, LIFT3.z + 0.5, 'Cage up') : at(CHEST3.x, R3.floor + 2.2, CHEST3.z, 'Chest');
    return null;
  }

  update(dt: number, rdt: number) {
    const g = this.game;
    this.t += rdt;
    if (!g.interior) this.updateOutside(dt);
    if (this.stage === 'idle') return;
    if (g.interior !== 'locks') { if (!g.travelling) this.shutdown(); return; }
    const p = g.player.pos;
    // a fall out of the rooms: back to the last checkpoint
    if (p.y < Y - 8 && !g.player.dead) {
      const c = g.combat.checkpoint;
      if (c) { g.player.teleport(c.x, c.y + 0.2, c.z, c.yaw); g.cameraRig.snap(c.yaw + Math.PI, 0.2); }
    }
    this.updateLock(dt);
    // the door to the dock
    const d = this.door, target = d.want ? 1 : 0;
    if (d.open !== target) d.open = target > d.open ? Math.min(1, d.open + rdt / 1.0) : Math.max(0, d.open - rdt / 0.45);
    d.mesh.position.y = Y + DOOR23.y + d.open * (DOOR23.h - 0.3);
    if (this.stage === 'bilge') this.updateBilge(dt);
    if (this.stage !== 'bilge') {
      this.arcs.visible = false;
      (this.overlay.material as THREE.MeshBasicMaterial).opacity = 0;
    }
    if (this.stage === 'dockWait' && !g.player.dead) {
      const atDock = p.z > R3.z0 + 3;
      if (this.sluice.update(dt, atDock) && atDock) this.startBoss();
    }
    if (this.stage === 'boss') this.updateBoss(dt);
    // the flooded end of the dock throws a player back onto the stone
    const lx = p.x - X;
    if (p.z > R3.pool + 0.3 && lx > R3.x0 && lx < R3.x1 && p.y < Y + R3.water - 0.3 && !g.player.dead) {
      g.player.teleport(p.x, Y + R3.floor + 0.1, R3.pool - 1.6, Math.PI);
      g.combat.hurtPlayer(g.state.maxHp * 0.06, _v.set(p.x, Y + R3.floor, R3.pool), 0, null, false, 'Flooded dock', 'Keep to the apron');
      g.sfx('splash', { pos: p });
      this.tip('pool', 'The dock water throws you back', 'Old Barnacle lives in there. Keep to the stone');
    }
    if (this.stage === 'done') {
      this.exitLift.setOpen(Math.min(1, this.exitLift.open + rdt * 0.8));
      if (g.state.flag('dl_chest') && this.chestOpen < 1) { this.chestOpen = Math.min(1, this.chestOpen + rdt * 3); this.chestLid.rotation.x = -1.9 * (1 - Math.pow(1 - this.chestOpen, 3)); }
    }
  }
}

export function start(game: Game) { (game as any).locks = new Locks(game); }
