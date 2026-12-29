import * as THREE from 'three';
import type { RAPIER } from '../core/physics.ts';
import { TAU, damp } from '../core/util.ts';
import type { rand } from '../core/util.ts';
import { ELITES } from '../data/enemies.ts';
import { advanceCrack } from '../../cuts/game.ts';
import { LastShift } from '../../cuts/game.ts';
import type { RobotKind, RobotVariant } from '../../cuts/types.ts';
import type { Game, System } from '../../cuts/types.ts';
import { barrierMat, shaftMat } from '../gfx/energy.ts';
import { SP } from '../gfx/fx.ts';
import { Geo } from '../gfx/geo.ts';
import { worldMat } from '../gfx/material.ts';
import { addGlow } from '../gfx/lighting.ts';
import type { Glow } from '../gfx/lighting.ts';
import { T } from '../gfx/textures.ts';
import type { Mob } from '../../cuts/types.ts';
import type { Link, Overheat } from '../../cuts/types.ts';
import { courtCheckpoint, vaultPass } from './spots.ts';
import { BANDS, BAND_GATES, GAUNTLET, PAL, TITAN_GATE, VAULT_PORTAL } from './layout.ts';
import type { BandGate } from './layout.ts';
import { galleryLight } from './dispatch.ts';
import { TransferLift } from './transferlift.ts';
import { freightGateFrame, freightGateLift } from './freightgate.ts';
import { ShiftBell, shiftBellFrame } from './shiftbell.ts';
import { court3Backdrop, court3Threshold, fireBasket } from './court3.ts';
import { courtFeed } from './yard-instruments.ts';
import { piece, pieceShape } from './pieces.ts';
import { cloth, crate, pixelIcon, pixelText } from './props.ts';
import { addEmitter } from '../../cuts/game.ts';

const _v = new THREE.Vector3();

/** Rotation that maps local +Z onto the world direction (dx, dz). */
const yawOf = (dx: number, dz: number) => Math.atan2(dx, dz);
function gateDir(g: BandGate): [number, number] {
  const to = BANDS[g.to - 1], cx = (to.x0 + to.x1) / 2, cz = (to.z0 + to.z1) / 2;
  return g.axis === 'z' ? [0, Math.sign(cz - g.z) || 1] : [Math.sign(cx - g.x) || 1, 0];
}
export const TITAN_YARD = { x: TITAN_GATE.x, z: TITAN_GATE.z, side: 16, yaw: Math.atan2(26, -22) };
export const BEACONS = [
  { x: -11, z: -138, name: 'North Road Beacon' }, { x: -11, z: 146, name: 'South Road Beacon' },
  { x: -136, z: 150, name: 'Lakeshore Beacon' }, { x: 176, z: -62, name: 'Slagworks Beacon' },
];

/** Static geometry for the east: band gates, the Titan yard, portal plazas, beacons, gauntlet courts. */
export function buildEast(game: Game) {
  const { chunks, terrain } = game;
  galleryLight(terrain);
  // ---- band gates ----
  for (const bg of BAND_GATES) {
    const [dx, dz] = gateDir(bg), y = terrain.h(bg.x, bg.z) - 0.2;
    const g = chunks.solid(bg.x, bg.z);
    g.at(bg.x, y, bg.z, yawOf(dx, dz), () => {
      freightGateFrame(g, bg.half);
    });
  }
  // ---- Titan yard: a walled compound whose road opens after crew clearance ----
  {
    const Y = TITAN_YARD, y = 0.3, s = Y.side, h = 8;
    const g = chunks.solid(Y.x, Y.z);
    g.at(Y.x, y, Y.z, Y.yaw, () => {
      const wall = (x: number, z: number, w: number, d: number) => {
        g.box(w, h, d, { at: [x, h / 2, z], color: 0xa69782, layer: T.BRICK, col: true, bevel: 0.1, grad: 0.81, uvScale: 0.31 });
        g.box(w + 0.3, 0.6, d + 0.3, { at: [x, h + 0.3, z], color: PAL.slateDark, layer: T.METAL });
        g.box(w + 0.1, 0.6, d + 0.1, { at: [x, 1.6, z], color: PAL.orange, layer: T.STRIPE, uv: 'world', uvScale: 0.5 });
      };
      wall(0, -s / 2, s + 1, 1.2); wall(-s / 2, 0, 1.2, s + 1); wall(s / 2, 0, 1.2, s + 1);
      wall(-(s / 4 + 1.75), s / 2, s / 2 - 3.5, 1.2); wall(s / 4 + 1.75, s / 2, s / 2 - 3.5, 1.2);
      g.push().translate(0, 0, s / 2);
      // the gate's armoured frame stands round the door and through the wall; the sign rides its lintel
      const frame = piece(g, 'titan-gate', { at: [0, 0, 0], scale: [1.9, 2.44, 1.4] });
      const sy = frame ? h + 4.3 : h + 2.2, iz = frame ? 1.3 : 1.0;
      g.box(10, 1.6, 1.2, { at: [0, sy, 0], color: PAL.slateDeep, layer: T.PANEL, bevel: 0.08 });
      g.push().translate(0, sy, 0.62); pixelText(g, 'CRATE TITAN', 0.17, { color: PAL.red, emit: 2.2 }); g.pop();
      g.push().translate(-4.75, h - 2.6, iz); pixelIcon(g, 'skull', 0.16, { color: PAL.amber, emit: 1.8 }); g.pop();
      g.push().translate(4.75, h - 2.6, iz); pixelIcon(g, 'skull', 0.16, { color: PAL.amber, emit: 1.8 }); g.pop();
      g.pop();
      // floor + portal dais at the back
      g.box(s, 0.3, s, { at: [0, 0.05, 0], color: 0xa99d88, layer: T.PAVER, uvScale: 0.3 });
      g.cyl(4.6, 5, 0.5, 20, { at: [0, 0.35, -s / 2 + 5], color: 0xa99c83, layer: T.FREESTONE, col: true });
      g.cyl(3.9, 4.2, 0.3, 20, { at: [0, 0.75, -s / 2 + 5], color: 0xaa9e87, layer: T.PAVER, uvScale:.34, col:true });
      // crates stacked in the corners, the Titan's leftovers
      for (const [cx, cz, n] of [[-5.5, 4.5, 3], [5.6, 3.6, 2], [-5.8, -1, 2], [5.5, -2.5, 3]] as const) for (let i = 0; i < n; i++)
        crate(g, 1.5, { x: cx + (i % 2) * 0.3, y: 0.2 + i * 1.5, z: cz, ry: i * 0.5 + cx, color: i % 2 ? PAL.crate : 0xb98548, alt: i % 2 === 0, col: i === 0 });
    });
  }
  // ---- vault portal plaza ----
  {
    const P = VAULT_PORTAL, y = 0.2, g = chunks.solid(P.x, P.z);
    g.at(P.x, y, P.z, -Math.PI / 2, () => {
      g.cyl(7.5, 8, 0.5, 24, { at: [0, 0.25, 0], color: PAL.concrete, layer: T.CONCRETE, col: true });
      g.cyl(6, 6.4, 0.35, 24, { at: [0, 0.65, 0], color: 0xb4a995, layer: T.PAVER, uvScale:.34, col: true });
      // The passenger lift stands on the upper landing, with its own piers and signage.
    });
  }
  // ---- storm beacons ----
  for (const b of BEACONS) {
    const y = terrain.h(b.x, b.z) - 0.1, g = chunks.solid(b.x, b.z);
    g.at(b.x, y, b.z, 0, () => {
      g.cyl(1.9, 2.3, 0.7, 10, { at: [0, 0.35, 0], color: PAL.concrete, layer: T.CONCRETE, col: true });
      // the armoured tower with its ladder and open crown; the lamp in the crown is lit by the player (East.beaconFx)
      if (piece(g, 'beacon', { at: [0, 0.7, 0], rot: [0, b.x * 0.37 + b.z * 0.11, 0] })) {
        g.colCyl(1.55, 6.5, { at: [0, 3.9, 0] });
        g.cone(1.75, 0.95, 10, { at: [0, 10.15, 0], color: PAL.orangeDeep, layer: T.ROOF });
        for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4; g.box(0.12, 0.5, 0.12, { at: [Math.cos(a) * 1.3, 9.75, Math.sin(a) * 1.3], color: PAL.slateDark, layer: T.METAL }); }
        return;
      }
      g.cyl(0.55, 0.9, 6.5, 8, { at: [0, 3.9, 0], color: PAL.slate, layer: T.METAL, col: true, grad: 0.7 });
      for (let i = 0; i < 3; i++) g.cyl(0.74 - i * 0.07, 0.74 - i * 0.07, 0.22, 8, { at: [0, 1.8 + i * 1.7, 0], color: PAL.orange, layer: T.STRIPE, uv: 'fit' });
      g.cyl(1.5, 0.7, 0.8, 10, { at: [0, 7.5, 0], color: PAL.slateDark, layer: T.METAL });
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4; g.box(0.16, 1.9, 0.16, { at: [Math.cos(a) * 1.25, 8.8, Math.sin(a) * 1.25], color: PAL.slateDark, layer: T.METAL }); }
      g.cone(1.7, 1.0, 10, { at: [0, 10.2, 0], color: PAL.orangeDeep, layer: T.ROOF });
    });
  }
  // ---- gauntlet courts ----
  {
    const S = GAUNTLET.size, hs = S / 2, wallH = 6, y0 = GAUNTLET.y - 0.3;
    GAUNTLET.courts.forEach((c, ci) => {
      const g = chunks.solid(c.x, c.z);
      g.at(c.x, y0, c.z, 0, () => {
        g.box(S + 2, 0.8, S + 2, { at: [0, 0.2, 0], color: PAL.concrete, layer: T.CONCRETE, col: true, uvScale: 0.25 });
        g.box(S - 1, 0.1, S - 1, { at: [0, 0.62, 0], color: 0xa69d8a, layer: T.PAVER, uvScale: 0.35 });
        // centre ring marking
        g.torus(5, 0.12, 4, 36, { at: [0, 0.68, 0], rot: [Math.PI / 2, 0, 0], color: 0xa7875d, layer:T.METAL });
        g.torus(2.2, 0.08, 4, 24, { at: [0, 0.68, 0], rot: [Math.PI / 2, 0, 0], color: 0x797467, layer:T.METAL });
        const seg = (x: number, z: number, w: number, d: number) => {
          g.box(w, wallH, d, { at: [x, wallH / 2 + 0.6, z], color: ci===1?0x997d68:0xc3b8a1, layer: ci===1?T.REDBRICK:T.BRICK, col:true, bevel:0.08, grad:0.71, uvScale:0.36 });
          g.box(w + 0.2, 0.5, d + 0.2, { at: [x, wallH + 0.85, z], color: 0xaaa08a, layer:T.CONCRETE, uvScale:0.5 });
          // both faces (a wall between two courts is fought against from either side): a dark kick plate, a
          // rail, ribs every few metres with a lamp strip on every other one
          const alongX = w > d, L = alongX ? w : d, n = Math.max(1, Math.round(L / 3.3)), f = 0.5;
          for (const side of [-1, 1]) {
            const face = (u: number, out: number, y: number, bw: number, bh: number, bd: number, o: Record<string, unknown>) =>
              g.box(alongX ? bw : bd, bh, alongX ? bd : bw, { at: [x + (alongX ? u : side * (f + out)), y + 0.6, z + (alongX ? side * (f + out) : u)], col: 'none', ...o });
            face(0, 0.04, 0.6, L - 0.2, 1.2, 0.08, { color: 0x766f62, layer:T.BRICK, uv: 'world', uvScale: 0.4 });
            face(0, 0.08, 1.3, L - 0.2, 0.12, 0.16, { color: 0x988269, layer:T.METAL });
            for (let i = 0; i < n; i++) {
              const u = (i + 0.5 - n / 2) * (L / n);
              face(u, 0.14, wallH / 2, 0.5, wallH, 0.28, { color: 0xa99e85, layer:T.BRICK, grad:0.71 });
              face(u, 0.2, 0.3, 0.8, 0.6, 0.4, { color: PAL.concrete, layer: T.CONCRETE });
              face(u, 0.2, wallH - 0.25, 0.7, 0.3, 0.4, { color: 0x988269, layer:T.METAL });
              if ((i + n) % 2 === 0) face(u, 0.3, wallH / 2 + 0.5, 0.12, wallH - 3.2, 0.05, { color: 0x8d785d, layer:T.METAL });
            }
          }
        };
        const door = 5; // door half-width 2.5
        const split = (axis: 'x' | 'z', pos: number, hasDoor: boolean) => {
          const len = S + 1, w = (len - door) / 2;
          if (!hasDoor) { if (axis === 'z') seg(0, pos, len, 1); else seg(pos, 0, 1, len); return; }
          for (const s of [-1, 1]) { const o = s * (door / 2 + w / 2); if (axis === 'z') seg(o, pos, w, 1); else seg(pos, o, 1, w); }
          // door frame
          for (const s of [-1, 1]) { const o = s * (door / 2 + 0.1); const at: [number, number, number] = axis === 'z' ? [o, wallH / 2 + 0.9, pos] : [pos, wallH / 2 + 0.9, o]; g.box(axis === 'z' ? 0.5 : 1.4, wallH + 0.6, axis === 'z' ? 1.4 : 0.5, { at, color: PAL.slateDark, layer: T.METAL, bevel: 0.06 }); }
          g.at(axis==='z'?0:pos,0,axis==='z'?pos:0,axis==='z'?0:Math.PI/2,()=>{
            for(const side of [-1,1]){
              const x=side*(door/2+0.34);
              g.box(0.51,6.72,0.73,{at:[x,9.97,0],color:0x635b4b,layer:T.TIMBER});
              g.box(0.31,1.51,0.31,{at:[x-side*0.4,12.63,0],rot:[0,0,-side*0.65],color:0x635b4b,layer:T.TIMBER});
              g.cyl(0.48,0.48,0.28,12,{at:[x,12.76,0.45],rot:[Math.PI/2,0,0],color:0x817353,layer:T.METAL});
            }
            g.box(door+1.63,0.57,0.91,{at:[0,13.38,0],color:0x635b4b,layer:T.TIMBER});
          });
        };
        split('z', -hs, false);                    // north: solid
        split('z', hs, ci === 0);                  // south: entrance on court A only
        if (ci === 1) g.at(0,.6,hs+.5,0,() => courtFeed(g));
        split('x', hs, ci > 0);                    // east: door toward the previous court
        if (ci === 2) split('x', -hs, false);      // far west end
        // courts I and II run their north and south walls on west to the next court's door wall: the strip
        // in front of that wall was an open alley out of the courts mid-run
        // (from that wall's face, x = -hs - 3.5, into this court's corner tower)
        if (ci < 2) for (const z of [-hs, hs]) seg(-hs - 1.75, z, 3.5, 1);
        if (ci === 2) { g.at(hs, 0, 0, Math.PI / 2, () => court3Threshold(g)); g.at(-hs, 0, 0, Math.PI / 2, () => court3Backdrop(g)); }
        // Each court's machinery sits on its closed north wall. The centre stays open for the spawns.
        g.at(0,0,-hs,0,()=>{
          if(ci===0){
            // Stone spectator arcade and the inspection guild's pennants.
            for(const x of [-7.35,-2.45,2.45,7.35]){
              for(let i=0;i<9;i++){
                const a=(i+0.015)*Math.PI/9,b=(i+0.985)*Math.PI/9;
                const p=(a:number,r:number):[number,number]=>[x+Math.cos(a)*r,6.68+Math.sin(a)*r];
                g.extrude([p(a,1.95),p(a,2.50),p(b,2.50),p(b,1.95)],0.90,{color:i===4?0xc6bba3:0xa99f89,layer:T.CONCRETE,uvScale:0.55});
              }
            }
            for(const x of [-7.35,7.35])g.at(x,6.9,0.86,0,()=>cloth(g,3.1,1.55,0x3b4a50,'banner',0.10,0xc1a16c));
          }else if(ci===1){
            // Three fire mouths feed a pair of tapered brick furnace chimneys.
            for(const x of [-7.2,0,7.2]){
              g.box(3.7,3.5,0.18,{at:[x,2.52,0.62],color:0x504537,layer:T.METAL});
              g.box(2.75,1.72,0.20,{at:[x,2.44,0.77],color:0xdf9556,emit:0.85});
              for(let i=-2;i<=2;i++)g.box(0.12,1.84,0.14,{at:[x+i*0.55,2.44,0.90],color:0x403d35,layer:T.METAL});
              g.extrude([[-2.15,0],[2.15,0],[1.18,1.7],[-1.18,1.7]],1.07,{at:[x,4.0,0.34],color:0x6a6251,layer:T.METAL});
            }
            for(const x of [-6.4,6.4]){
              const height=x<0?8.6:6.9;
              g.cylUp(0.77,1.36,height,12,{at:[x,5.9,0],color:0xa99780,layer:T.REDBRICK,uvScale:0.43});
              for(const dy of [0.5,height*0.57,height-0.28])g.cyl(1.38-dy/height*0.57,1.38-dy/height*0.57,0.20,12,{at:[x,5.9+dy,0],color:0x585346,layer:T.METAL});
            }
          }else{
            // Bronze shift bell swung on trunnions between braced oak bents, high above the final encounter.
            shiftBellFrame(g);
          }
        });
        // corner towers
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          if (ci > 0 && sx === 1) continue;
          g.box(2, wallH + 2.4, 2, { at: [sx * hs, (wallH + 2.4) / 2 + 0.6, sz * hs], color: PAL.concrete, layer: T.CONCRETE, col: true, bevel: 0.12, grad: 0.7 });
          if (ci === 2) fireBasket(g, sx * hs, wallH + 3.0, sz * hs, 0.42);
          else g.sphere(0.35, 8, 6, { at: [sx * hs, wallH + 3.5, sz * hs], color: 0xc99758, emit:0.65 });
        }
        // spawn pads in the corners
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.cyl(1.5, 1.5, 0.08, 12, { at: [sx * (hs - 3.4), 0.68, sz * (hs - 3.4)], color: PAL.slateDeep, layer: T.GRATE });
        g.push().translate(0, wallH + 2.2, -hs + 0.55); pixelText(g, ['COURT I', 'COURT II', 'COURT III'][ci], 0.2, { color: 0xe1c89d, emit:0.20 }); g.pop();
      });
    });
    // entrance arch + sign on court A's south side, and the start console
    const A = GAUNTLET.courts[0], g = chunks.solid(A.x, A.z);
    g.at(A.x, y0, A.z + hs, 0, () => {
      g.box(8, 1.6, 1.6, { at: [0, wallH + 2.0, 0], color: PAL.slateDeep, layer: T.PANEL, bevel: 0.08 });
      g.push().translate(0, wallH + 2.0, 0.82); pixelText(g, 'THE GAUNTLET', 0.16, { color: 0xe4d0ac, emit:0.22 }); g.pop();
      g.box(6, 0.3, 4, { at: [0, 0.35, 2.4], rot: [0.1, 0, 0], color: PAL.slate, layer: T.PLATE, col: true });
    });
    g.at(A.x, y0 + 0.6, A.z, 0, () => {
      g.cyl(0.5, 0.7, 1.0, 8, { at: [0, 0.5, 0], color: PAL.slateDark, layer: T.METAL, col: true });
      g.box(1.0, 0.12, 0.7, { at: [0, 1.1, 0], rot: [-0.5, 0, 0], color: PAL.slateDeep, layer: T.PANEL });
      g.box(0.5, 0.04, 0.3, { at: [0, 1.17, 0.02], rot: [-0.5, 0, 0], color: PAL.red, emit: 2 });
    });
  }
}

interface Gate { def: BandGate; pose: (open: number) => void; open: number; want: boolean; x: number; y: number; z: number; yaw: number; half: number; warnT: number }
interface Door { mesh: THREE.Mesh; mat: THREE.ShaderMaterial | null; col: RAPIER.Collider | null; open: number; want: boolean; x: number; y: number; z: number; yaw: number; half: number; h: number }
interface WaveDef { court: number; spawns: Array<[RobotKind, number, RobotVariant?, string?]>; title: string; advice: string }
const WAVES: WaveDef[] = [
  { court: 0, title: 'Wave 1 · Swarm', spawns: [['mite', 7], ['pallet', 2]], advice: 'Circle the pack and strike its edge' },
  { court: 0, title: 'Wave 2 · Crossfire', spawns: [['drone', 4], ['welder', 2]], advice: 'Shoot the drones first' },
  { court: 1, title: 'Wave 3 · The Shift Lead', spawns: [['welder', 1, 'elite', 'Shift Lead Cinder'], ['drone', 3]], advice: 'Dodge out of the vent, then hit Cinder' },
  { court: 1, title: 'Wave 4 · The Overseer', spawns: [['sentry', 1, 'elite', 'Overseer Volt'], ['riveter', 2]], advice: 'Roll across links or kill the Riveters' },
  { court: 2, title: 'Final Wave · All Hands', spawns: [['sentry', 2], ['riveter', 3], ['mite', 5]], advice: 'Roll across the beams and keep moving' },
];
const COURT = ['I', 'II', 'III'];
const COURT_ADVICE: Record<string, string> = {
  arc: 'Roll across the beam as the red line fills',
  pulse: 'Jump or roll through the spreading ring',
  storm: 'Keep moving out of the lightning circles',
  burst: 'Strafe past the burst and hit the Riveter',
  mortar: 'Leave the marked circles before impact',
  torch: 'Roll sideways past the flame',
  slam: 'Back out of the circle, then strike',
  slag: 'Step out of the landing circle',
  charge: 'Dodge sideways out of the red lane',
  dive: 'Leave the circle as the drone dives',
};

/** Dynamic east: freight gates, portals, beacons, the storm, and the gauntlet. */
export class East implements System {
  gates: Gate[] = [];
  private doors: Door[] = [];
  private titanDoor!: Door;
  private beaconLit: boolean[] = [];
  private beaconFx: Array<{ shaft: THREE.Mesh; lamp: THREE.Mesh; glow: Glow; x: number; y: number; z: number }> = [];
  private t = 0; private checkT = 0;
  // gauntlet
  gWave = -1; private gMobs: Mob[] = []; private gDelay = 0; private gRun = 0; private gState: 'idle' | 'pre' | 'fight' | 'between' | 'done' = 'idle';
  private gSwitch = new THREE.Vector3();
  private retryCourt: number | null = null;
  get retrying() { return this.retryCourt !== null; }
  private lifts: Array<{ lift: TransferLift, ready: () => boolean }> = [];
  /** Court III's shift bell: rung as the final wave is called and again when the gauntlet falls. */
  bell: ShiftBell;

  private game: Game;
  constructor(game: Game) { this.game = game;
    const g = game, st = g.state, terrain = g.terrain;
    // The threshold is the boundary, including the approach to the switch and the walk back out.
    g.mobs.instanced.push(() => this.insideCourts());
    { const c = GAUNTLET.courts[2]; this.bell = new ShiftBell(g, c.x, GAUNTLET.y - 0.3, c.z - GAUNTLET.size / 2); }
    // ---- band gate lifts ----
    for (const def of BAND_GATES) {
      const [dx, dz] = gateDir(def), y = terrain.h(def.x, def.z) - 0.2, yaw = yawOf(dx, dz);
      const want = this.gateUnlocked(def);
      const gate: Gate = { def, pose: freightGateLift(g, def, y, yaw), open: want ? 1 : 0, want,
        x: def.x, y, z: def.z, yaw, half: def.half, warnT: 0 };
      gate.pose(gate.open);
      this.gates.push(gate);
      const to = BANDS[def.to - 1];
      g.pois.push({ id: 'gate_' + def.id, x: def.x, z: def.z, icon: 'lock', label: `Gate: ${to.name}`, show: () => !this.gateUnlocked(def) });
    }
    st.events.on('kill', (k) => {
      const e = ELITES.find((x) => x.id === k.id);
      if (e?.gate && !st.flag('gate_' + e.gate)) {
        st.setFlag('gate_' + e.gate);
        // the "sealed, defeat X" warning raised during the fight is no longer true
        g.hud.notices.withdraw('Gate sealed');
        const bg = BAND_GATES.find((b) => b.id === e.gate)!;
        g.hud.banner('GATE OPEN', `The way to ${BANDS[bg.to - 1].name} is clear`, '');
        g.sfx('gate_open');
        g.sfx('shift_call', { delay: .84, vol: .74 });
      }
    });
    // ---- Titan yard road gate + boss portal ----
    {
      const Y = TITAN_YARD, s = Y.side, sy = Math.sin(Y.yaw), cy = Math.cos(Y.yaw);
      const gx = Y.x + sy * s / 2, gz = Y.z + cy * s / 2;
      this.titanDoor = this.makeDoor(gx, 0.3, gz, Y.yaw, 3.3, 9.5, 0xff3c1a);
      this.titanDoor.want = !!st.flag('shift_road');
      st.events.on('flag', ({ key }) => {
        if (key !== 'shift_road' || !st.flag(key)) return;
        this.titanDoor.want = true;
        this.doorCollider(this.titanDoor);
        g.hud.notices.withdraw('Titan road sealed');
      });
      this.snapDoor(this.titanDoor);
      const px = Y.x - sy * (s / 2 - 4.5), pz = Y.z - cy * (s / 2 - 4.5);
      const ready = () => !!st.flag('shift_road');
      const lift = new TransferLift(g, g.scene, px, 1.20, pz, Y.yaw, 1.42, 'Titan Works', 'TEST HALL  ·  FREIGHT LIFT', true, +ready());
      this.lifts.push({ lift, ready });
      addEmitter(g, { loop: 'portal', x:px, y:3, z:pz, r:15, vol:.32 });
      g.interact.add({ id: 'boss_portal', pos: new THREE.Vector3(Y.x - sy * (s / 2 - 5), 1, Y.z - cy * (s / 2 - 5)), radius: 4.5, icon: 'skull', priority: 1,
        label: () => st.flag('titan_dead') ? 'Run the Titan drill' : 'Enter the Titan Works', enabled: ready, onUse: () => { if (ready()) g.hooks.enterArena?.(); } });
      g.triggers.add({ x: gx + sy * 4, y: 1.5, z: gz + cy * 4, r: 6, onEnter: () => { if (!ready()) g.hud.toast('Titan road sealed', 'warn', st.flag('gauntlet_clear') ? 'Certify the crew and return the last tag to Brask' : 'Clear the gauntlet, then relieve Foreman'); } });
      g.pois.push({ id: 'titan', x: Y.x, z: Y.z, icon: 'skull', label: 'Titan Works', color: '#ff7a3a', big: true, show: () => ready() || st.d.level >= 16 });
    }
    // ---- vault portal ----
    {
      const P = VAULT_PORTAL;
      const ready = () => !!(st.count('vault_key') || st.flag('vault_open'));
      const lift = new TransferLift(g, g.scene, P.x + 1.1, 1.025, P.z, -Math.PI/2, 1.30, 'Training Vault', 'LOWER STATION  ·  PASSENGER LIFT', false, +ready());
      this.lifts.push({ lift, ready });
      addEmitter(g, { loop:'portal', x:P.x+1.1, y:3, z:P.z, r:15, vol:.32 });
      g.interact.add({ id: 'vault_portal', pos: new THREE.Vector3(P.x + 0.5, 1, P.z), radius: 4, icon: 'star', priority: 1,
        label: () => vaultPass(st) ? 'Resume the Training Vault' : 'Enter the Training Vault',
        onUse: () => {
          if (!st.count('vault_key') && !st.flag('vault_open')) { g.hud.toast('The portal is locked', 'warn', 'Chief Engineer Ines holds the keycard (level 10)'); g.sfx('ui_deny'); return; }
          st.setFlag('vault_open');
          g.hooks.enterVault?.();
        } });
      g.pois.push({ id: 'vault', x: P.x, z: P.z, icon: 'star', label: 'Training Vault', color: '#5ef0ff', big: true });
    }
    // ---- beacons ----
    BEACONS.forEach((b, i) => {
      const y = terrain.h(b.x, b.z) - 0.1;
      const lamp = new THREE.Mesh(pieceShape('beacon-lamp', 1.5) ?? new THREE.SphereGeometry(0.85, 12, 8), new THREE.MeshBasicMaterial({ color: 0x2a3038 }));
      lamp.rotation.y = b.x * 0.37 + b.z * 0.11;
      lamp.position.set(b.x, y + 8.8, b.z); g.scene.add(lamp);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 0.9, 150, 14, 1, true), shaftMat(0xffb04a, 1.6));
      shaft.position.set(b.x, y + 8.8 + 75, b.z); shaft.visible = false; shaft.renderOrder = 4; g.scene.add(shaft);
      // a lit beacon is a hero light: it rays through rain and lights its tower, the ground and whoever stands by it (gfx/lighting.ts)
      const glow = addGlow(b.x, y + 8.8, b.z, 0xffa64a, { power: 4.2, size: 1.7, rays: 1, reach: 44, on: false });
      this.beaconFx.push({ shaft, lamp, glow, x: b.x, y: y + 8.8, z: b.z });
      addEmitter(g, { loop: 'fire', x: b.x, y: y + 4, z: b.z, r: 24, vol: 0.7, on: () => this.beaconLit[i] });   // a lit beacon burns
      this.beaconLit[i] = !!st.flag('beacon_' + i);
      if (this.beaconLit[i]) this.lightBeacon(i, true);
      g.interact.add({ id: 'beacon#' + i, pos: new THREE.Vector3(b.x, y + 1, b.z), radius: 3.6, icon: 'bolt', label: () => (st.count('beacon_fuse') ? 'Fit a fuse and light the beacon' : 'Light the beacon'),
        enabled: () => !this.beaconLit[i] && g.quests.status('q_storm') === 'active',
        onUse: () => {
          st.removeItem('beacon_fuse', 1);   // one fuse per beacon; a pack without one (an older save) still lights it
          st.setFlag('beacon_' + i); this.lightBeacon(i, false);
          // the grid holds the moment the fourth beacon burns: the storm breaks here, not back in town at turn-in
          if (this.beaconLit.length === BEACONS.length && this.beaconLit.every(Boolean)) {
            st.setFlag('storm', 0);
            advanceCrack(st, 3);
          }
          st.save();
        } });
      g.pois.push({ id: 'beacon' + i, x: b.x, z: b.z, icon: 'bolt', label: b.name, color: '#ffb04a', show: () => g.quests.status('q_storm') === 'active' && !this.beaconLit[i] });
    });
    // ---- gauntlet doors: 0 entrance, 1 A|B, 2 B|C ----
    {
      const S = GAUNTLET.size, hs = S / 2, y = GAUNTLET.y + 0.3, C = GAUNTLET.courts;
      this.doors.push(this.makeDoor(C[0].x, y, C[0].z + hs, 0, 2.5, 6.4));
      this.doors.push(this.makeDoor(C[1].x + hs, y, C[1].z, Math.PI / 2, 2.5, 6.4));
      this.doors.push(this.makeDoor(C[2].x + hs, y, C[2].z, Math.PI / 2, 2.5, 6.4));
      // every door stands open while the gauntlet is idle: a reload must never find the player behind a sealed one
      for (const d of this.doors) { d.want = true; this.snapDoor(d); }
      this.gSwitch.set(C[0].x, y + 0.5, C[0].z);
      g.interact.add({ id: 'gauntlet_start', pos: this.gSwitch, radius: 3, icon: 'skull', priority: 1,
        label: () => this.retryCourt !== null ? `Retry Court ${COURT[this.retryCourt]} · ${['Waves 1–2', 'Waves 3–4', 'Wave 5'][this.retryCourt]}`
          : st.flag('gauntlet_clear') ? 'Run the gauntlet again' : 'Start the gauntlet',
        enabled: () => this.gState === 'idle' && !this.crewPending(), onUse: () => this.startGauntlet() });
      g.pois.push({ id: 'gauntlet', x: GAUNTLET.x, z: GAUNTLET.z, icon: 'skull', label: 'The Gauntlet', color: '#ff5a3c', big: true });
      st.events.on('respawn', () => {
        if (this.gState === 'idle') return;
        // The door opening earns the next court. Nothing survives a clear, exit or reload.
        const earned = this.gState === 'done' ? null : WAVES[this.gWave + Number(this.gState === 'between')].court;
        this.resetGauntlet();
        if (earned === null || !this.insideCourts()) return;
        this.setRetry(earned);
        g.hud.toast(`Court ${COURT[earned]} held`, 'good', 'Walk out to reset');
        g.fx.ring({ ...C[earned], y: this.courtFloor() + 0.08 }, 2.2, 0xffbd53, 1.4, 1.5);
      });
      // Always resume an interrupted visit outside the first door, even from a connecting passage.
      g.safeSpots.push((x, _y, z) => {
        if (this.gState === 'idle' && !this.retrying || !this.inFootprint(x, z, 0.6)) return null;
        return { x: C[0].x, z: C[0].z + hs + 6, yaw: Math.PI };
      });
    }
    // The Titan yard is closed until the crew and final tag are signed off.
    g.safeSpots.push((x, _y, z) => {
      if (st.flag('shift_road')) return null;
      const Y = TITAN_YARD, sy = Math.sin(Y.yaw), cy = Math.cos(Y.yaw), dx = x - Y.x, dz = z - Y.z, h = Y.side / 2 + 0.6;
      if (Math.abs(dx * cy - dz * sy) > h || Math.abs(dx * sy + dz * cy) > h) return null;
      return { x: Y.x + sy * (h + 6), z: Y.z + cy * (h + 6), yaw: Y.yaw };
    });
    // Field respawns: the nearest opened band gate (on its safe side), or town.
    g.hooks.respawnPoint = () => {
      const p = g.player.pos;
      let best = { x: -30, y: terrain.h(-30, 6), z: 6, yaw: -Math.PI / 2 }, bd = Math.hypot(p.x + 30, p.z - 6);
      for (const gt of this.gates) {
        if (!this.gateUnlocked(gt.def)) continue;
        const [dx, dz] = gateDir(gt.def), back = gt.def.back ?? 9, x = gt.x - dx * back, z = gt.z - dz * back, d = Math.hypot(p.x - x, p.z - z);
        if (d < bd) { bd = d; best = { x, y: terrain.h(x, z), z, yaw: yawOf(dx, dz) }; }
      }
      return best;
    };
    // a Storm Hour job in progress carries one fuse per unlit beacon (saves from before the fuses were handed out get theirs here)
    {
      const unlit = this.beaconLit.filter((l) => !l).length, storming = g.quests.status('q_storm') === 'active';
      const want = storming ? unlit : 0, have = st.count('beacon_fuse');
      if (have < want) st.addItem('beacon_fuse', want - have, true); else if (have > want) st.removeItem('beacon_fuse', have - want);
    }
    // storm state restored from the save (a save from before the storm ended at the fourth beacon may still carry it)
    if (st.flag('storm') === 1 && this.beaconLit.every(Boolean)) st.setFlag('storm', 0);
    this.applyStorm(false);
    st.events.on('flag', (f) => { if (f.key === 'storm') this.applyStorm(true); });
    new LastShift(g);
    g.addSystem(this);
  }

  private gateUnlocked(def: BandGate): boolean {
    const st = this.game.state;
    if (def.lock === 'level10') return st.d.level >= 10 || !!st.flag('gate_service');
    return !!st.flag('gate_' + def.id);
  }
  private makeDoor(x: number, y: number, z: number, yaw: number, half: number, h: number, color?: number): Door {
    const mat = color !== undefined ? barrierMat(color,[half*2,h]) : null;
    let mesh: THREE.Mesh;
    if(mat){
      mesh=new THREE.Mesh(new THREE.PlaneGeometry(half*2,h),mat);
      mesh.renderOrder=6;
    }else{
      const grille=new Geo();
      for(let i=0;i<9;i++){
        const px=(i/8-0.5)*(half*2-0.24);
        grille.box(0.13,h-0.3,0.19,{at:[px,h/2+0.12,0],color:0x56574b,layer:T.METAL});
        grille.cone(0.13,0.36,4,{at:[px,0.18,0],rot:[0,0,Math.PI],color:0x7f7762,layer:T.METAL});
      }
      for(const py of [0.65,h*0.53,h-0.27])grille.box(half*2,0.23,0.27,{at:[0,py,0],color:0x8d7a56,layer:T.METAL});
      mesh=grille.mesh(worldMat());
    }
    mesh.position.set(x,mat?y+h/2:y,z);mesh.rotation.y=yaw;
    this.game.scene.add(mesh);
    const d: Door = { mesh, mat, col: null, open: 0, want: false, x, y, z, yaw, half, h };
    if(mat)addEmitter(this.game, { loop: 'arc', x, y: y + h / 2, z, r: 15, vol: 0.5, on: () => !d.want });
    return d;
  }
  private poseDoor(d:Door) {
    if(d.mat){
      d.mat.uniforms.uOpen.value=d.open;
      d.mesh.visible=d.open<1;
    }else{
      d.mesh.position.y=d.y+d.h*d.open;
    }
  }
  private snapDoor(d: Door) { d.open = d.want ? 1 : 0; this.poseDoor(d); this.doorCollider(d); }
  private doorCollider(d: Door) {
    const g = this.game, closed = !d.want;
    if (closed && !d.col) d.col = g.physics.toggle(g.physics.addBox(d.x, d.y + 6, d.z, d.half + 0.2, 7, 0.4, d.yaw));
    else if (!closed && d.col) { g.physics.remove(d.col); d.col = null; }
  }
  private lightBeacon(i: number, silent: boolean) {
    const g = this.game, b = this.beaconFx[i];
    this.beaconLit[i] = true;
    (b.lamp.material as THREE.MeshBasicMaterial).color.setRGB(6, 3.2, 1.0);
    b.shaft.visible = true; b.glow.on = true;
    if (!silent) {
      _v.set(b.x, b.y, b.z);
      g.fx.explosion(_v, 1.6, 0xffb04a); g.cameraRig.shake(0.3); g.sfx('beacon_lit');
      const n = this.beaconLit.filter(Boolean).length;
      g.hud.banner(`BEACON ${n} / 4`, n >= 4 ? 'The storm grid holds' : 'The storm weakens', '');
    }
  }
  /** > 0 while the storm is drawing the clock to dusk; > 0 while the sky is held clear after it breaks */
  private duskT = 0; private clearT = 0;
  private applyStorm(changed: boolean) {
    const g = this.game, env = g.env, on = g.state.flag('storm') === 1;
    if (this.duskT > 0) { this.duskT = 0; env.forcedHour = null; }
    this.clearT = 0;
    env.forcedWeather = on ? 'storm' : null;
    if (on) {
      // The storm rolls in at dusk and then the clock runs on. Pinning it at 19:24 held the yard short of
      // nightfall (20:12) for as long as the quest was open, which stalled every night-only objective.
      if (changed && !env.isNight() && !(env.hour >= 19.4)) { env.forcedHour = 19.4; this.duskT = 12; }
      g.hud.banner('STORM HOUR', 'Light the four beacons', 'danger');
    } else if (changed) { env.forcedWeather = 'clear'; this.clearT = 240; }   // the weather stays ours for a while
  }
  private updateStorm(rdt: number) {
    const env = this.game.env;
    if (this.duskT > 0) {
      this.duskT -= rdt;
      if (this.duskT <= 0 || Math.abs(env.hour - 19.4) < 0.02) { this.duskT = 0; env.forcedHour = null; }
    }
    if (this.clearT > 0 && (this.clearT -= rdt) <= 0 && env.forcedWeather === 'clear') env.forcedWeather = null;
  }

  // ---- gauntlet ----
  private courtFloor() { return GAUNTLET.y + 0.33; }
  private crewPending() {
    const g = this.game;
    return !!g.state.flag('gauntlet_clear') && !g.state.flag('shift_crew') && g.quests.status('q_gauntlet') === 'active';
  }
  private inFootprint(x: number, z: number, pad = 0) {
    const { courts, size } = GAUNTLET, h = size / 2 + pad;
    // The north and south walls are continuous, including the strips in front of the doors.
    return x >= courts[2].x - h && x <= courts[0].x + h && Math.abs(z - GAUNTLET.z) <= h;
  }
  private insideCourts() {
    const g = this.game, p = g.player.pos;
    return !g.interior && p.y > GAUNTLET.y - 2 && this.inFootprint(p.x, p.z);
  }
  /** Keep the route to the desk on the centre line through both doors, then turn to the south wall. */
  crewApproach() {
    const c = GAUNTLET.courts[0], h = GAUNTLET.size / 2;
    if (!this.insideCourts()) return { x: c.x, z: c.z + h - 2.5 };
    if (this.game.player.pos.x < c.x - h) return { x: c.x - h + 1, z: c.z };
  }
  private setRetry(court: number | null) {
    this.retryCourt = court;
    const c = GAUNTLET.courts[court ?? 0];
    this.gSwitch.set(c.x, GAUNTLET.y + 0.8, c.z);
  }
  /**
   * Where a live run wants the player: the court of the wave in hand, or of the next one between waves.
   * A court through a door is walked to by the door's mouth first: the threshold piers stand proud of the
   * wall, and a straight line from a corner of the court before runs into the pocket beside a pier.
   */
  runWay(): { x: number; z: number; label: string; via?: { x: number; z: number } } | null {
    if (this.gState === 'idle' || this.gState === 'done') return null;
    const k = this.gState === 'between' ? this.gWave + 1 : Math.max(0, this.gWave);
    const ci = WAVES[Math.min(k, WAVES.length - 1)].court, c = GAUNTLET.courts[ci], p = this.game.player.pos;
    const way = { x: c.x, z: c.z, label: `Court ${['I', 'II', 'III'][ci]}` };
    if (ci === 0) return way;
    // the door is on the court's east wall; lined up on the opening, the court itself is a straight walk
    const door = c.x + GAUNTLET.size / 2, lined = p.x < door + 7 && Math.abs(p.z - c.z) < 1.6;
    return p.x > door + 0.5 && !lined ? { ...way, via: { x: door + 4.5, z: c.z } } : way;
  }
  startGauntlet() {
    const g = this.game;
    if (this.gState !== 'idle' || g.player.dead || g.combat.checkpoint || !this.insideCourts() || this.crewPending()) return;
    if (Math.hypot(g.player.pos.x - this.gSwitch.x, g.player.pos.z - this.gSwitch.z) > 3.1) return;
    const court = this.retryCourt ?? 0;
    this.setRetry(null);
    this.gState = 'pre'; this.gWave = WAVES.findIndex(w => w.court === court); this.gDelay = 2.2;
    this.doors[0].want = false; this.doors[1].want = false; this.doors[2].want = false;
    for (const d of this.doors) this.doorCollider(d);
    g.hud.banner('THE GAUNTLET', court === 0 ? 'Three courts · five waves' : `Court ${COURT[court]} · ${WAVES[this.gWave].advice}`, 'danger');
    g.sfx('gauntlet_start'); g.musicOverride = 'gauntlet';
    g.combat.checkpoint = courtCheckpoint(court);
    g.mobs.bounds = (pos, r) => this.clampCourt(pos, r);
  }
  private clampCourt(pos: THREE.Vector3, r: number) {
    const w = this.gWave < 0 ? 0 : WAVES[Math.min(this.gWave, WAVES.length - 1)].court, c = GAUNTLET.courts[w], h = GAUNTLET.size / 2 - 0.8 - r;
    // Court III's west wall carries a stage 1.6 m deep: robots keep off it
    const west = w === 2 ? 0.85 : 0;
    pos.x = Math.min(c.x + h, Math.max(c.x - h + west, pos.x)); pos.z = Math.min(c.z + h, Math.max(c.z - h, pos.z));
  }
  private spawnWave(i: number) {
    const g = this.game, w = WAVES[i], c = GAUNTLET.courts[w.court], hs = GAUNTLET.size / 2 - 3.4;
    if (i === 3) g.hud.notices.withdraw('Next · Overseer Volt');
    g.hud.banner(w.title.split(' · ')[0].toUpperCase(), w.title.split(' · ')[1] ?? '', 'danger');
    g.sfx('wave_start');
    if (i === WAVES.length - 1) this.bell.ring(7, 0.85);
    // Leave one open lane where the player entered. Spread the wave around the ring so
    // the shooters have separate tells and the two Riveters form a readable V with Volt.
    const count = w.spawns.reduce((n, group) => n + group[1], 0), p = g.player.pos;
    const facing = Math.atan2(p.x - c.x, p.z - c.z);
    const gap = Math.max(Math.PI / count, 0.64), step = (TAU - 2 * gap) / (count - 1);
    let k = 0;
    const lvl = Math.max(16, Math.min(18, g.state.d.level)), run = this.gRun;
    for (const [kind, n, variant, name] of w.spawns) for (let j = 0; j < n; j++) {
      const slot = (Math.floor(count / 2) + (k % 2 ? -1 : 1) * Math.ceil(k / 2)) % count;
      const angle = facing + gap + step * slot;
      const x = c.x + Math.sin(angle) * hs, z = c.z + Math.cos(angle) * hs;
      k++;
      g.fx.ring({ x, y: this.courtFloor() + .08, z }, 1.35, 0xff9c37, 0.25 * k + .35, 1.7);
      g.mobs.after(0.25 * k, null, () => {
        if (run !== this.gRun || g.player.dead) return;
        const m = g.mobs.spawn(kind, { level: lvl, variant: variant ?? 'normal', name, x, z, floor: this.courtFloor(), aggro: true, leash: 400, xpMul: 0.8 });
        m.downAdvice = id => COURT_ADVICE[id] ?? w.advice;
        this.gMobs.push(m);
        g.fx.ring(m.pos, 3, 0xff5a2a, 0.5, 2);
      });
    }
    this.gDelay = 0.25 * k + 0.5;
  }
  private waveHint(alive: number) {
    const lead = this.gMobs.find(m => m.alive && m.variant === 'elite');
    if (lead) {
      for (const t of lead.mech?.tricks ?? []) {
        if (t.id === 'overheat') {
          if (lead.atk?.id === 'vent' && lead.state === 'windup') return 'Leave the vent ring';
          if ((t as Overheat).venting && lead.state === 'stun') return 'Vent open · Hit Cinder';
        }
        if (t.id === 'link') {
          const link = t as Link;
          if (link.count) return `${link.count} link${link.count === 1 ? '' : 's'} · Hit Riveters`;
          if (link.relinkIn) return `Links return · ${Math.ceil(link.relinkIn)}s`;
          if (!link.scanned) return 'Riveters power Volt';
          return this.game.combat.target === lead ? `${alive} left` : 'Shield down · Hit Volt';
        }
      }
    }
    return `${alive} left`;
  }
  private clearCourt() {
    for (const m of this.gMobs) if (m.alive) this.game.mobs.remove(m);
    this.gMobs.length = 0; this.gRun++;
    this.game.combat.clearShots();
  }
  private resetGauntlet() {
    const g = this.game;
    this.clearCourt();
    this.gState = 'idle'; this.gWave = -1;
    for (const d of this.doors) { d.want = true; this.doorCollider(d); }
    g.mobs.bounds = null; g.combat.checkpoint = null;
    if (g.musicOverride === 'gauntlet') g.musicOverride = null;
    this.bell.hush();
  }
  private updateGauntlet(dt: number) {
    const g = this.game, st = g.state;
    if (this.gState === 'idle') {
      if (this.retrying && !this.insideCourts()) this.setRetry(null);
      return;
    }
    // The death report owns the screen. Do not call another wave, open a door or pay
    // a clear while down, even if the last enemy and the player fell in the same frame.
    if (g.player.dead) { if (this.gMobs.length) this.clearCourt(); return; }
    // the player left some other way (Return to Brasswick, a portal): stand the run down instead of holding sealed courts
    const p = g.player.pos;
    if (g.interior || Math.abs(p.x - GAUNTLET.x) > GAUNTLET.size * 1.5 + 22 || Math.abs(p.z - GAUNTLET.z) > GAUNTLET.size / 2 + 22) {
      const live = this.gState !== 'done';
      this.resetGauntlet();
      if (live) g.hud.toast('Gauntlet abandoned', 'warn', 'The courts have reset');
      return;
    }
    this.gDelay -= dt;
    const alive = this.gMobs.filter((m) => m.alive).length;
    if (this.gState !== 'done') g.hud.setTimer('The Gauntlet', this.gState === 'pre' ? 'READY' : `WAVE ${Math.min(5, this.gWave + 1)} / 5`, this.gState === 'fight' ? this.waveHint(alive) : '');
    if (this.gState === 'pre' && this.gDelay <= 0) { this.spawnWave(this.gWave); this.gState = 'fight'; }
    else if (this.gState === 'fight' && this.gDelay <= 0 && alive === 0) {
      for (const m of this.gMobs) if (m.variant === 'elite') g.hud.notices.withdraw(m.name);
      this.gMobs.length = 0;
      if (this.gWave >= WAVES.length - 1) {
        this.gState = 'done'; this.gDelay = 4;
        if (g.musicOverride === 'gauntlet') g.musicOverride = null;   // the victory sting plays over the zone's own music
        const first = !st.flag('gauntlet_clear');
        g.hud.banner('GAUNTLET CLEARED', first ? 'Five waves clear · certify the crew' : 'Well fought', 'level');
        g.sfx('victory_sting'); g.slowMo(0.3, 1.2);
        this.bell.ring(12, 1.05);
        const c = GAUNTLET.courts[2];
        _v.set(c.x, this.courtFloor() + 1, c.z);
        g.loot.scrip(_v, first ? 900 : 300, 1.8); g.loot.item(_v, 'core', first ? 2 : 1, 1.5); g.loot.item(_v, 'kit', 2, 1.5); g.loot.item(_v, 'cell', 3, 1.5);
        if (first) { st.setFlag('gauntlet_clear'); st.addXp(6000); st.save(); }
        g.fx.levelUp(_v);
      } else {
        this.gState = 'between'; this.gDelay = 3.2;
        const next = WAVES[this.gWave + 1];
        if (next.court !== WAVES[this.gWave].court) {
          const d = this.doors[next.court]; d.want = true; this.doorCollider(d);
          g.combat.checkpoint = courtCheckpoint(next.court);
          g.hud.toast(`Court ${COURT[next.court]} is open`, 'good', 'Checkpoint reached · Move up');
          g.sfx('gate_open');
        } else if (next.court === 1) g.hud.toast('Next · Overseer Volt', 'good', next.advice);
        else g.hud.toast('Wave cleared', 'good');
        st.d.hp = Math.min(st.maxHp, st.d.hp + st.maxHp * 0.25);
      }
    } else if (this.gState === 'between' && this.gDelay <= 0) {
      const next = WAVES[this.gWave + 1], c = GAUNTLET.courts[next.court];
      // wait until the player has stepped into the next court, then seal it behind them
      if (Math.abs(p.x - c.x) < GAUNTLET.size / 2 - 1.5 && Math.abs(p.z - c.z) < GAUNTLET.size / 2 - 1.5) {
        if (next.court !== WAVES[this.gWave].court) { const d = this.doors[next.court]; d.want = false; this.doorCollider(d); }
        this.gWave++; this.spawnWave(this.gWave); this.gState = 'fight';
      }
    } else if (this.gState === 'done' && this.gDelay <= 0) {
      this.gState = 'idle'; this.gWave = -1;
      for (const d of this.doors) { d.want = true; this.doorCollider(d); }
      g.mobs.bounds = null; g.combat.checkpoint = null;
    }
  }

  update(dt: number, rdt: number) {
    const g = this.game, p = g.player.pos;
    this.t += rdt;
    // gates
    this.checkT -= rdt;
    const check = this.checkT <= 0;
    if (check) this.checkT = 0.5;
    for (const {lift, ready} of this.lifts) {
      const target = +ready(), rate = rdt * 1.15;
      lift.setOpen(lift.open + Math.max(-rate, Math.min(rate, target - lift.open)));
    }
    for (const gt of this.gates) {
      if (check && !gt.want && this.gateUnlocked(gt.def)) {
        gt.want = true;
        g.hud.notices.withdraw('Gate sealed');
        if (gt.def.lock === 'level10') { g.state.setFlag('gate_service'); g.hud.toast('Service gate unlocked', 'good', 'The main road now runs straight to the Slagworks'); }
      }
      if (gt.want && gt.open < 1) {
        gt.open = Math.min(1, gt.open + rdt / 1.4);
        gt.pose(gt.open);
      }
      if (!gt.want && check) {
        const d = Math.hypot(p.x - gt.x, p.z - gt.z);
        gt.warnT -= 0.5;
        if (d < gt.half + 3 && g.mobs.list.some(m => m.alive && m.aggro && m.elite?.gate === gt.def.id)) {
          // Keep the objective on approach. Once the guard engages, its health
          // strip and counter have this space until the fight breaks off.
          g.hud.notices.withdraw('Gate sealed');
          continue;
        }
        if (d < gt.half + 3 && gt.warnT <= 0) {
          gt.warnT = 6;
          const e = ELITES.find((x) => x.gate === gt.def.id);
          g.hud.toast('Gate sealed', 'warn', gt.def.lock === 'level10' ? 'Opens at level 10' : e ? `Defeat ${e.name} to open it` : '');
          g.sfx('ui_deny');
        }
      }
    }
    for (const d of [...this.doors, this.titanDoor]) {
      const target = d.want ? 1 : 0;
      if (d.open !== target) {
        d.open = target > d.open ? Math.min(1, d.open + rdt / 0.9) : Math.max(0, d.open - rdt / 0.5);
        this.poseDoor(d);
      }
    }
    // lit beacons breathe embers
    for (let i = 0; i < this.beaconFx.length; i++) {
      if (!this.beaconLit[i]) continue;
      const b = this.beaconFx[i];
      if (Math.abs(b.x - p.x) < 90 && Math.abs(b.z - p.z) < 90 && Math.random() < rdt * 14)
        g.fx.emit({ x: b.x, y: b.y, z: b.z }, { count: 1, speed: [0.4, 1.4], up: 3, life: [0.6, 1.3], size: [0.2, 0.5], grow: 0.2, color: 0xffb04a, color2: 0xffe6a0, glow: 3, gravity: -1.5, sprite: SP.EMBER, radius: 0.6 });
    }
    this.updateStorm(rdt);
    this.updateGauntlet(dt);
    this.bell.update(dt);
    void damp;
  }
}
