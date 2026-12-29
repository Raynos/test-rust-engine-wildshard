import { chestBody, chestHinge, chestLid } from './strongbox.ts';
import { examinerColumn, examinersLoft } from './exam-portal.ts';
import { vaultPass } from './spots.ts';
import { vaultApproachPortal } from './vault-approach.ts';
import { BOSS_TAKEN } from '../data/bosses.ts';
import * as THREE from 'three';
import type { RAPIER } from '../core/physics.ts';
import { TAU, clamp, rand } from '../core/util.ts';
import type { RobotKind, RobotVariant } from '../../cuts/types.ts';
import type { Game, System } from '../../cuts/types.ts';
import { TransferLift } from './transferlift.ts';
import { ARCADE_ROWS, ARCADE_X, boardingArrows, combatArcade, examGallery, liftApron, liftDeck, liftDrive, liftRack, landingLight, pressureTread, regulator, shuttleAprons, shuttleBogie, shuttleSignal, shuttleTrack, shuttleWays } from './vault-fittings.ts';
import type { ShuttleWay } from './vault-fittings.ts';
import { Ascent, EAST_LANDING, galleryPath, GALLERY_LIFT, LIFT_STEP, NORTH_GALLERY, onGallery, railProgress, SHUTTLES, ShuttleSignals, SOUTH_BALCONY } from './vault-ascent.ts';
import { certification, consignment, differential, orders, shaftWorks, standard } from './vault-finishes.ts';
import { drillSand, examFloor, inlay, runner, shadeFlags } from './vault-inlay.ts';
import { flagFloor } from './flagstone.ts';
import { SP } from '../gfx/fx.ts';
import { Geo } from '../gfx/geo.ts';
import { worldMat } from '../gfx/material.ts';
import { T } from '../gfx/textures.ts';
import { GUIDE_INTERIOR } from '../../cuts/game.ts';
import type { Target } from '../../cuts/types.ts';
import type { Mob } from '../../cuts/types.ts';
import type { InteriorLook } from './environment.ts';
import { PAL, VAULT, VAULT_PORTAL } from './layout.ts';
import { barrel, bench, cloth, crate, gear, hayBale, pipeRun, pixelText, sack, workbench } from './props.ts';
import { addPool } from '../gfx/lighting.ts';
import { addEmitter } from '../../cuts/game.ts';
import { EXAM_LAMP_HEIGHT, EXAM_PILLARS, WardenExam } from '../../cuts/game.ts';

/**
 * The Training Vault: four chambers strung north along x = VAULT.x, 70 m under the Slagworks.
 *   entry (z 60..78) -> LOGIC plates (30..60) -> COMBAT (-8..26) -> ASCENT shaft (-42..-12, +16 m)
 *   -> EXAMINATION hall with the Vault Warden (-88..-42, on the upper level)
 */
const X = VAULT.x, Y = VAULT.y, UP = 16;
// The fixed upper landing spans -42 to -38.5. The shuttle can be anywhere on a retry.
const EXAM_Z = -40.15;
const STATIONS = [
  { z: 69, y: Y, yaw: Math.PI, name: 'Receiving hall' },
  { z: 40, y: Y, yaw: Math.PI, name: 'Combat hall' },
  { z: -10, y: Y, yaw: Math.PI, name: 'Ascent' },
  { z: -39.65, y: Y + 9, yaw: 0, name: 'North gallery' },
  { z: EXAM_Z, y: Y + UP, yaw: Math.PI, name: 'Warden exam' },
] as const;
const LOOK: InteriorLook = {
  mirrorHeight: z => z < -42 ? Y + UP + .035 : null,
  reflectionAt: z => z < -42 ? 'vault-exam' : 'vault-works',
  floorFinish: z => .11 + .44*clamp((-40-z)/6,0,1),
  fog: 0x203044, fogD: .0031, hemiSky: 0xaccee8, hemiGround: 0x947661, hemiI: 1.47,
  exposure: 1.075, light: 0xffe4c1, lightI: 3.38, lightDir: [.88, 1, .44],
};
const PLATE_COL = [0x3fe3ff, 0xff8a2e, 0xffd23a, 0xb07cff];
const PLATE_POS: Array<[number, number]> = [[-6.5, 51.5], [6.5, 51.5], [-6.5, 38.5], [6.5, 38.5]];

interface RoomDoor { side: 'n' | 's'; w: number; h: number; y?: number; sharedArch?: boolean }
const LIMESTONE = 0xb2aa99, BASALT = 0x716e65, CAST_IRON = 0x544f43, BRONZE = 0x9c8053;
const STONE_COURSES = [0xc5bca9, 0xb0a795, 0xbcb3a0, 0xa7a08f, 0xb3ae9f];

/** Individual tapering voussoirs support a shallow elliptical vault. Local floor lies in XY. */
function stoneArch(g: Geo, rx: number, rise: number, spring: number, depth: number, thickness: number, count = 13) {
  const point = (a: number, t: number): [number, number] => [(rx + t) * Math.cos(a), spring + (rise + t) * Math.sin(a)];
  for (let i = 0; i < count; i++) {
    const a = (i + 0.018) * Math.PI / count, b = (i + 0.982) * Math.PI / count;
    const key = i === (count - 1) / 2;
    const t = thickness * (key ? 1.23 : 1);
    g.extrude([point(a,0),point(a,t),point(b,t),point(b,0)],depth + (key ? 0.11 : 0),
      {color:STONE_COURSES[i % STONE_COURSES.length],layer:T.CONCRETE,uvScale:0.55,col:'none'});
  }
}

/** A shielded glass lamp under a pitched hood, against the wall in local XY. */
function wallLamp(g: Geo, x: number, y: number, z: number, yaw: number, color = 0xffcd85, emit = 0.90) {
  g.at(x,y,z,yaw,()=>{
    g.box(0.55,0.93,0.26,{at:[0,0,-0.03],color:CAST_IRON,layer:T.METAL});
    g.cyl(0.28,0.20,0.66,6,{at:[0,0,0.22],color,emit});
    g.cyl(0.16,0.43,0.28,6,{at:[0,0.45,0.22],color:BRONZE,layer:T.METAL});
    g.cyl(0.26,0.16,0.16,6,{at:[0,-0.40,0.22],color:CAST_IRON,layer:T.METAL});
    for(const side of [-1,1]) g.box(0.04,0.66,0.04,{at:[side*0.16,0,0.39],color:CAST_IRON,layer:T.METAL});
  });
}

/**
 * What one chamber is built of and lit by. The four chambers share a plan (piers, a barrel vault,
 * wall lamps) and differ in this: the receiving hall and the examination hall are dressed limestone
 * under warm lamps, the logic chamber is cold slate under blue-white lamps, the combat chamber is
 * sooty red brick under ember lamps, the ascent is a cast shaft under green signal lamps.
 */
interface RoomStyle { floor?: number; gauge?: number; shading?: 'arcade' | 'exam'; wall?: number; wallLayer?: number; pier?: number; soffit?: number; soffitLayer?: number; lamp?: number; lampEmit?: number }
const LOGIC_STYLE: RoomStyle = { floor: 0x788896, gauge: 1.56, wall: 0x62758a, pier: 0x9db3bd, soffit: 0x66707c, lamp: 0xa9e2ff, lampEmit: 1.3 };
const COMBAT_STYLE: RoomStyle = { floor: 0x8d7b6d, gauge: 1.7, shading: 'arcade', wall: 0x964f3a, wallLayer: T.REDBRICK, pier: 0x77695c, soffit: 0x6a5446, lamp: 0xff8d3a, lampEmit: 1.4 };
const ASCENT_STYLE: RoomStyle = { floor: 0x687974, gauge: 1.73, wall: 0x506866, wallLayer: T.CONCRETE, pier: 0x626866, soffit: 0x59605d, lamp: 0x9df0c4, lampEmit: 1.3 };

function room(g: Geo, roof: Geo, x0: number, x1: number, z0: number, z1: number, y: number, h: number, doors: RoomDoor[], o: RoomStyle = {}) {
  const w=x1-x0, d=z1-z0, cx=(x0+x1)/2, cz=(z0+z1)/2, th=1.6;
  g.box(w+th*2,1.2,d+th*2,{at:[cx,y-0.6,cz],color:BASALT,layer:T.CONCRETE,col:true,uvScale:0.4});
  const first = g.pos.length;
  g.group(() => flagFloor(g,x0,x1,z0,z1,y,o.floor??0xa89176,o.gauge));
  shadeFlags(g,first,X+cx,z0,z1,w/2,o.shading);
  const wall = (x:number,z:number,sw:number,sd:number,py=y,ph=h) => {
    g.box(sw,ph,sd,{at:[x,py+ph/2,z],color:o.wall??LIMESTONE,layer:o.wallLayer??T.BRICK,col:true,grad:0.71,uvScale:0.29});
  };
  const rise=Math.min(h*0.31,w*0.22), spring=h-rise-0.60;
  const bays=Math.max(2,Math.round(d/8.5));
  for(const side of [-1,1]){
    const face=cx+side*w/2;
    wall(face+side*th/2,cz,th,d+th*2);
    g.box(0.25,0.95,d,{at:[face-side*0.1,y+0.47,cz],color:0x41474b,layer:T.BRICK,uvScale:0.35,grad:.48});
    g.box(0.32,0.19,d,{at:[face-side*0.13,y+1.02,cz],color:0xb4a489,layer:T.FREESTONE,bevel:.025});
    for(let i=0;i<bays;i++){
      const z=z0+(i+0.5)*d/bays;
      g.box(0.65,spring,0.84,{at:[face-side*0.28,y+spring/2,z],color:o.pier??0xa8a08e,layer:T.BRICK,uvScale:0.34,grad:0.72});
      g.box(0.91,0.54,1.15,{at:[face-side*0.31,y+0.28,z],color:BASALT,layer:T.FREESTONE,bevel:.045});
      g.box(0.91,0.32,1.1,{at:[face-side*0.31,y+spring-0.13,z],color:0xc3bba7,layer:T.FREESTONE,bevel:.04});
      wallLamp(g,face-side*0.57,y+Math.min(3.65,spring-0.75),z,-side*Math.PI/2,o.lamp,o.lampEmit);
    }
  }
  for(const side of ['n','s'] as const){
    const face=side==='n'?1:-1, pz=side==='n'?z0-th/2:z1+th/2;
    const door=doors.find(d=>d.side===side);
    if(!door){wall(cx,pz,w,th);continue;}
    const dy=door.y??0, sw=(w-door.w)/2;
    wall(cx-door.w/2-sw/2,pz,sw,th);wall(cx+door.w/2+sw/2,pz,sw,th);
    if(dy>0.01)wall(cx,pz,door.w,th,y,dy);
    if(h-dy-door.h>0.01)wall(cx,pz,door.w,th,y+dy+door.h,h-dy-door.h);
    if (door.sharedArch) continue;
    const trimZ=pz+face*(th/2+0.15);
    for(const s of [-1,1]){
      const x=cx+s*(door.w/2+0.42);
      g.box(0.84,door.h,0.65,{at:[x,y+dy+door.h/2,trimZ],color:STONE_COURSES[2],layer:T.FREESTONE,uvScale:0.41,bevel:.045,grad:.48});
      g.box(1.08,0.28,0.79,{at:[x,y+dy+door.h-0.12,trimZ],color:LIMESTONE,layer:T.FREESTONE,bevel:.05});
      for (const h of [.39,door.h-.47]) g.box(.98,.16,.75,{at:[x,y+dy+h,trimZ],color:BRONZE,layer:T.BRASS});
    }
    g.at(cx,y+dy,trimZ,0,()=>stoneArch(g,door.w/2+0.02,Math.min(0.72,h-dy-door.h-0.46),door.h,0.70,0.52,9));
    if(w>=22){
      for(const s of [-1,1]){
        const x=cx+s*(door.w/2+sw*0.48), hanger=y+dy+Math.min(door.h+1.35,h-dy-0.6);
        // a door is not flanked by a matched pair: the room's colour hangs on one side, the orders board on the other
        if (s === (side==='n' ? 1 : -1)) g.at(x,hanger,trimZ+face*0.37,side==='n'?0:Math.PI,()=>{
          standard(g,Math.min(4.05,hanger-y-.6),1.82,dy>0?0x35444a:0x922c1d,0xe6b362);
        });
        else g.at(x,y+dy,trimZ+face*0.2,side==='n'?0:Math.PI,()=>{
          g.box(1.9,1.4,0.07,{at:[0,2.25,0],color:0x5d4a34,layer:T.TIMBER,col:'none'});
          g.box(1.66,1.16,0.03,{at:[0,2.25,0.04],color:0x3a3027,layer:T.PLANKS,col:'none',uvScale:0.8});
          for(const [sx,sy,sw2,sh,tilt] of [[-0.48,2.42,0.5,0.66,0.03],[0.12,2.36,0.56,0.74,-0.02],[0.58,2.02,0.34,0.42,0.05],[-0.5,1.9,0.44,0.3,-0.04]] as const){
            g.box(sw2,sh,0.012,{at:[sx,sy,0.062],rot:[0,0,tilt],color:0xe6dcc4,layer:T.FLAT,col:'none'});
            for(let i=0;i<Math.floor(sh/0.11)-1;i++)g.box(sw2*0.74,0.02,0.006,{at:[sx,sy+sh*0.32-i*0.1,0.07],rot:[0,0,tilt],color:0x4b453c,layer:T.FLAT,col:'none'});
          }
          g.box(0.5,0.34,0.3,{at:[-1.3,3.05,0.16],color:BRONZE,layer:T.METAL,col:'none',bevel:0.03});
          g.box(0.34,0.22,0.2,{at:[-1.3,3.0,0.2],color:0xffc27a,emit:1.5,col:'none'});
        });
      }
    }
  }
  // Continuous curved soffit, with transverse ribs below it and supports at each spring.
  roof.at(cx,y+h-rise-0.2,cz,0,()=>{
    const arc:Array<[number,number]>=[];
    for(let i=0;i<=14;i++){const a=i*Math.PI/14;arc.push([w/2*Math.cos(a),rise*Math.sin(a)]);}
    arc.push([-w/2, rise+0.8],[w/2,rise+0.8]);
    roof.extrude(arc,d+0.14,{color:o.soffit??0x887e6d,layer:o.soffitLayer??T.REDBRICK,uvScale:0.29,col:'none'});
  });
  for(let i=0;i<bays;i++){
    const z=z0+(i+0.5)*d/bays;
    roof.at(cx,y,z,0,()=>stoneArch(roof,w/2-0.57,rise,spring,0.76,0.52));
  }
}
/**
 * A hung ring of lamps over the middle of a chamber: an iron hoop on three chains, a lamp at every
 * spoke. Its pool on the floor is baked from the ring's own height. Local floor is the builder's.
 */
function corona(g: Geo, x: number, y: number, z: number, R: number, hang: number, color: number, n = 8, power = 8, reach = 20) {
  g.torus(R, 0.07, 5, 28, { at: [x, y, z], rot: [Math.PI / 2, 0, 0], color: CAST_IRON, layer: T.METAL, col: 'none' });
  g.torus(R * 0.55, 0.045, 4, 20, { at: [x, y + 0.5, z], rot: [Math.PI / 2, 0, 0], color: BRONZE, layer: T.METAL, col: 'none' });
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n, cx = x + R * Math.cos(a), cz = z + R * Math.sin(a);
    g.cyl(0.11, 0.08, 0.3, 6, { at: [cx, y - 0.24, cz], color, emit: 1.5, col: 'none' });
    g.cyl(0.15, 0.05, 0.12, 6, { at: [cx, y - 0.03, cz], color: CAST_IRON, layer: T.METAL, col: 'none' });
    if (i % 2 === 0) g.tube([[cx, y, cz], [x + R * 0.55 * Math.cos(a), y + 0.5, z + R * 0.55 * Math.sin(a)]], 0.022, 4, { color: CAST_IRON, layer: T.METAL, col: 'none' });
  }
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3 + 0.4, cx = x + R * 0.55 * Math.cos(a), cz = z + R * 0.55 * Math.sin(a);
    g.box(0.035, hang, 0.035, { at: [cx, y + 0.5 + hang / 2, cz], color: CAST_IRON, layer: T.METAL, col: 'none' });
  }
  const c = new THREE.Color(color);
  addPool(X + x, Y + y, z, c.r, c.g, c.b, power, reach);
}
/** A long banner on a side wall (`side` -1 west, 1 east), hung from a bronze rail at height `top`. */
function wallBanner(g: Geo, face: number, side: number, top: number, z: number, len: number, color: number, emblem = 0xc7a875) {
  g.at(face - side * 0.42, top, z, -side * Math.PI / 2, () => {
    standard(g, len, 1.82, color, emblem);
  });
}

function platMesh(w: number, d: number, trim: number = 0xba9d68, way?: ShuttleWay, paint?: (g: Geo) => void): THREE.Mesh {
  const g = new Geo();
  g.box(w, 0.5, d, { at: [0, -0.25, 0], color: PAL.slate, layer: T.PLATE, uvScale: 0.4, bevel: 0.06 });
  g.box(w + 0.16, 0.18, d + 0.16, { at: [0, -0.3, 0], color: BRONZE, layer: T.METAL, uvScale: 0.6 });
  g.box(w * 0.5, 0.3, d * 0.5, { at: [0, -0.62, 0], color: PAL.slateDeep, layer: T.METAL });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(0.3, 0.06, 0.3, { at: [sx * (w / 2 - 0.3), 0.02, sz * (d / 2 - 0.3)], color: trim, emit: 0.60 });
  if (way) shuttleBogie(g, way);
  paint?.(g);
  const m = g.mesh(worldMat());
  m.frustumCulled = false;
  return m;
}

/** Static shell. */
export function build(game: Game) {
  const g = game.chunks.named('vault'), roof = game.chunks.named('vault_roof');
  g.at(X, Y, 0, 0, () => {
    roof.push().translate(X, Y, 0);
    // -------- entry hall --------
    room(g, roof, -6, 6, 60, 78, 0, 7, [{ side: 'n', w: 5, h: 5, sharedArch: true }]);
    g.cyl(3.2, 3.5, 0.3, 20, { at: [0, 0.15, 74], color: PAL.concrete, layer: T.CONCRETE, col: true });
    for (const [cx, cz, n] of [[-4.6, 64, 2], [4.5, 66.5, 3], [-4.4, 70.5, 1]] as const) for (let i = 0; i < n; i++) {
      crate(g, 1.3, { x: cx, y: i * 1.3, z: cz, ry: cx + i * 0.6, color: i % 2 ? 0xb98548 : PAL.crate, alt: i % 2 === 0, col: i === 0 });
      if (i === 0 || i === 2) consignment(g,cx,i*1.3,cz,cx+i*.6);
    }
    runner(g);
    for (const s of [-1,1]) {
      wallLamp(g,s*3.05,2.91,62.1,0,0xffbe68,1.35);
      addPool(X+s*2.93,Y+2.9,62.63,1,.62,.34,3.25,5);
      addPool(X+s*4.91,Y+3.25,65,1,.62,.33,4,6);
    }
    // These adjoining end walls form one deep passage. Each order of the arch
    // faces into its room and lines half the reveal to the shared centreline.
    g.at(0,0,61.6,0,()=>vaultApproachPortal(g,1.6,'CHAMBER 1  LOGIC'));
    g.at(0,0,58.4,Math.PI,()=>vaultApproachPortal(g,1.6,'RECEIVING HALL'));
    // -------- chamber 1: logic plates --------
    room(g, roof, -12, 12, 30, 60, 0, 9, [{ side: 's', w: 5, h: 5, sharedArch: true }, { side: 'n', w: 5, h: 5 }], LOGIC_STYLE);
    // the regulator's own room: a lamp ring round its head, each plate's colour hung on the wall beside
    // it, the works' gearing on the end walls, and the examiners' benches under the lamps
    corona(g, 0, 7.05, 45, 2.5, 1.2, 0x94d9ff, 8, 12, 14);
    PLATE_POS.forEach(([px, pz], i) => wallBanner(g, Math.sign(px) * 12, Math.sign(px), 6.4, pz + (pz > 45 ? 1.3 : -1.3), 4.3, PLATE_COL[i], 0xe8e2d0));
    for (const sx of [-1, 1]) {
      // Keep the wheel and its axle outside the projecting receiving wall.
      g.at(sx*9.61,4.4,59.6,Math.PI,()=>{
        g.cyl(.19,.19,.75,8,{rot:[Math.PI/2,0,0],at:[0,0,-.14],color:CAST_IRON,layer:T.METAL});
        gear(g,1.37,14,.2,0xb5935a,{spokes:true});
      });
      addPool(X+sx*9.6,Y+4.55,58.4,.59,.84,1,5,5);
      g.at(sx*11.55,1.62,30,-Math.PI/2,()=>pipeRun(g,30,.09,0x8a7a55));
    }
    differential(g);
    for (const s of [-1,1]) {
      addPool(X+s*4.2,Y+5.4,31.9,.55,.79,1,8,7);
      for (const z of [37,53]) addPool(X+s*10.7,Y+3.65,z,.36,.71,1,4.6,6);
    }
    // the gear train on the far wall, west of the door: one great wheel, two that it drives
    // (a gear is built facing along z: turned again it lay flat, and showed from the floor as a dash on the wall)
    g.at(-5.0, 5.3, 30.93, 0, () => { gear(g, 1.7, 16, 0.22, 0xb5935a, { spokes: true }); });
    g.at(-3.25, 7.35, 30.93, 0, () => { gear(g, 0.85, 9, 0.2, 0x9c8053, { spokes: true }); });
    g.at(-7.4, 6.6, 30.93, 0, () => { gear(g, 0.95, 10, 0.2, 0x9c8053); });
    g.at(-8.9, 4.6, 30.93, 0, () => { gear(g, 0.7, 8, 0.2, 0x9c8053); });
    g.at(-11.1, 0, 33.6, Math.PI / 2, () => workbench(g, 2.4));
    g.at(11.3, 0, 56.4, -Math.PI / 2, () => bench(g, 2.2));
    g.at(11.3, 0, 34.2, -Math.PI / 2, () => bench(g, 2.2));
    // the air main: from a receiver against the west wall, up it, and across under the vault to the regulator's head
    g.cylUp(0.62, 0.62, 2.5, 14, { at: [-10.9, 0.3, 54.6], color: 0x6f6a5c, layer: T.METAL, col: true });
    g.cylUp(0.3, 0.62, 0.3, 14, { at: [-10.9, 2.8, 54.6], color: 0x6f6a5c, layer: T.METAL });
    g.cylUp(0.7, 0.7, 0.3, 14, { at: [-10.9, 0, 54.6], color: CAST_IRON, layer: T.METAL });
    for (const y of [0.9, 2.2]) g.torus(0.635, 0.035, 5, 18, { at: [-10.9, y, 54.6], rot: [Math.PI / 2, 0, 0], color: BRONZE, layer: T.METAL });
    // (it crosses the room on the skew, toward the entrance side: the receiver stands clear of the plates)
    g.tube([[-10.9, 3.0, 54.6], [-10.9, 6.3, 54.6], [-0.8, 6.3, 45.6]], 0.2, 8, { curve: false, color: 0xa08a58, layer: T.METAL, col: 'none' });
    for (const t of [0.33, 0.66]) g.box(0.05, 2.7, 0.05, { at: [-10.9 + 10.1 * t, 7.75, 54.6 - 9 * t], color: CAST_IRON, layer: T.METAL, col: 'none' });
    // the hoist that changes the regulator's bands: a rail under the vault, and a spare band hanging from its block
    g.box(24, 0.22, 0.16, { at: [0, 8.35, 48.6], color: CAST_IRON, layer: T.METAL, col: 'none' });
    g.at(3.3, 0, 48.6, 0, () => {
      g.box(0.5, 0.34, 0.4, { at: [0, 8.1, 0], color: 0x5c5a50, layer: T.METAL, col: 'none' });
      for (const sx of [-0.09, 0.09]) g.box(0.03, 4.5, 0.03, { at: [sx, 5.7, 0], color: 0x3a3b3f, layer: T.METAL, col: 'none' });
      g.torus(0.16, 0.045, 5, 12, { at: [0, 3.35, 0], color: CAST_IRON, layer: T.METAL, arc: Math.PI * 1.5 });
      // (a band is a drum of coloured glass in an iron frame, dark until the regulator lights it)
      g.cylUp(0.9, 0.9, 0.56, 20, { at: [0, 2.2, 0], color: 0x6a4f9a, layer: T.FLAT, col: 'none' });
      for (const y of [2.2, 2.76]) g.torus(0.92, 0.05, 5, 22, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], color: BRONZE, layer: T.METAL });
      for (let k = 0; k < 8; k++) g.box(0.06, 0.56, 0.06, { at: [Math.cos(k * 0.785) * 0.92, 2.48, Math.sin(k * 0.785) * 0.92], color: CAST_IRON, layer: T.METAL, col: 'none' });
      for (const a of [0.4, 2.5, 4.6]) g.beam([0,3.2,0],[Math.cos(a)*.92,2.76,Math.sin(a)*.92],.044,.044,{color:CAST_IRON,layer:T.METAL});
    });
    g.at(-5.6, 6.3, 49.9, Math.atan2(10.1, -9), () => {                       // the stop valve, its wheel toward the door
      g.box(0.5, 0.5, 0.42, { color: CAST_IRON, layer: T.METAL, col: 'none' });
      g.torus(0.34, 0.035, 5, 16, { at: [0, 0, 0.42], color: 0xa33b2e, layer: T.METAL });
      g.cyl(0.04, 0.04, 0.4, 6, { at: [0, 0, 0.25], rot: [Math.PI / 2, 0, 0], color: CAST_IRON, layer: T.METAL });
    });
    // the examiners' tally on the east wall: a slate in an oak frame, a row of chalk strokes for each candidate
    g.box(0.08, 2.5, 4.5, { at: [11.9, 3.3, 45], color: 0x2f3438, layer: T.FLAT, col: 'none' });
    for (const [y, h, z, d] of [[4.6, 0.12, 45, 4.74], [2.0, 0.12, 45, 4.74], [3.3, 2.72, 42.69, 0.12], [3.3, 2.72, 47.31, 0.12]]) g.box(0.14, h, d, { at: [11.88, y, z], color: 0x6a5238, layer: T.TIMBER, col: 'none' });
    for (let row = 0; row < 5; row++) for (let k = 0; k < [9, 6, 11, 4, 8][row]; k++)
      g.box(0.02, k % 5 === 4 ? 0.05 : 0.3, k % 5 === 4 ? 0.5 : 0.035, { at: [11.84, 4.25 - row * 0.44, 43.2 + k * 0.17 - (k % 5 === 4 ? 0.34 : 0)], rot: [k % 5 === 4 ? 0 : 0.12, 0, 0], color: 0xd9d6cb, layer: T.FLAT, col: 'none' });
    g.box(0.3, 0.06, 4.5, { at: [11.75, 1.9, 45], color: 0x6a5238, layer: T.TIMBER, col: 'none' });
    // central pylon
    regulator(g,45);
    g.at(0,0,45,0,()=>inlay(g,2.15,.155,.045,0xd19a53,40));
    // Differential regulator. The four rods meet their respective indicator on the central shaft.
    g.cyl(0.23,0.32,1.62,10,{at:[0,5.78,45],color:BRONZE,layer:T.METAL});
    for(const r of [0.86,1.20]) g.torus(r,0.085,6,24,{at:[0,5.94,45],rot:[Math.PI/2,0,0],color:BRONZE,layer:T.METAL});
    for(const [px,pz] of PLATE_POS){
      const a=Math.atan2(px,pz-45);
      g.at(0,5.94,45,a,()=>{
        g.box(0.12,0.11,1.38,{at:[0,0,0.6],color:CAST_IRON,layer:T.METAL});
        g.cyl(0.09,0.09,1.63,8,{at:[0,-0.85,1.12],color:BRONZE,layer:T.METAL});
      });
    }
    PLATE_POS.forEach(([px, pz]) => {
      g.box(3.78,.055,3.78,{at:[px,.036,pz],bevel:.018,color:CAST_IRON,layer:T.METAL});
      for(const side of [-1,1]){
        g.box(.13,.058,3.72,{at:[px+side*1.79,.074,pz],color:BRONZE,layer:T.METAL});
        g.box(3.46,.058,.13,{at:[px,.074,pz+side*1.79],color:BRONZE,layer:T.METAL});
      }
      // cable trench from plate to pylon
      const dx = -px, dz = 45 - pz, len = Math.hypot(dx, dz);
      g.at(0,0,45,Math.atan2(px,pz-45),()=>{
        const end = len - 2.48;
        g.box(.37,.024,end-1.76,{at:[0,.058,(end+1.76)/2],color:0x34383d,layer:T.PLATE});
        for(const s of [-1,1]) g.box(.073,.024,end-1.76,{at:[s*.117,.08,(end+1.76)/2],color:0xe3ad70,layer:T.METAL});
        for(const d of [2.68,4.32,5.96]) g.box(.43,.041,.12,{at:[0,.082,d],color:BRONZE,layer:T.METAL});
      });
    });
    orders(g,4.76,6.32,30.73,2,'COMBAT');
    // -------- chamber 2: combat --------
    room(g, roof, -14, 14, -8, 26, 0, 10, [{ side: 's', w: 5, h: 5 }, { side: 'n', w: 5, h: 5 }], COMBAT_STYLE);
    // the pit: raked sand inside the ring under a ring of fire lamps, black and gold colours on the walls,
    // and what a drill hall keeps against them (bales, sandbags, water butts). Nothing here has a
    // collider: the fight has the whole floor.
    g.at(0,0,9,0,()=>drillSand(g));
    // the ring lights the pit and no further; each wall lamp and the lantern over each door lights its own
    // piece of brick, so the walls fall away into shade between them
    corona(g, 0, 7.4, 9, 3.4, 1.6, 0xffbb82, 10, 12, 11);
    for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) addPool(X + sx * 13.1, Y + 3.3, -8 + (i + 0.5) * 8.5, 1, 0.55, 0.23, 9, 6);
    for (const [lz, yaw] of [[-7.35, 0], [25.35, Math.PI]] as const) {
      wallLamp(g, 0, 6.75, lz, yaw, 0xffb066, 1.5);
      addPool(X, Y + 6.2, lz + (yaw ? -0.6 : 0.6), 1, 0.62, 0.3, 11, 7);
    }
    // the two long walls are not a pair. West: the hall's four colours, the bales, the sandbags and the bench the
    // waiting sit on. East: the armourer's side, with two colours, two racks of drill spears, a tally of bouts
    // chalked on a board, the grindstone bench and the crated stock.
    for (const bz of [-3.2, 4.6, 13.4, 21.2]) wallBanner(g, -14, -1, 7.2, bz, 4.6, 0x2b2623, 0xd8b673);
    for (const bz of [4.6, 21.2]) wallBanner(g, 14, 1, 7.2, bz, 4.6, 0x2b2623, 0xd8b673);
    hayBale(g, { x: -12.9, z: 24.3, ry: -0.2, col: false }); hayBale(g, { x: -12.7, z: 22.6, ry: 1.4, col: false }); hayBale(g, { x: -12.85, y: 0.55, z: 23.6, ry: 0.5, col: false });
    for (let i = 0; i < 4; i++) sack(g, 1, { x: -(13.1 - (i % 2) * 0.55), z: -6.3 + i * 0.5, y: i > 1 ? 0.32 : 0 });
    barrel(g, 1, { x: -13.0, z: -4.3, col: false }); barrel(g, 0.9, { x: -12.2, z: -6.9, col: false });
    g.at(-13.35, 0, 9, Math.PI / 2, () => bench(g, 2.6));
    for (const [rz, n] of [[-3.2, 5], [13.4, 4]] as const) g.at(13.55, 0, rz, -Math.PI / 2, () => {
      // a rack: two posts, two rails, the spears stood in it butt down and leaning on the top rail
      for (const px of [-1.5, 1.5]) g.box(0.14, 2.5, 0.14, { at: [px, 1.25, 0], color: 0x6f5639, layer: T.TIMBER, col: 'none' });
      for (const ry of [0.5, 2.2]) g.box(3.2, 0.1, 0.12, { at: [0, ry, 0.06], color: 0x6f5639, layer: T.TIMBER, col: 'none' });
      for (let i = 0; i < n; i++) {
        const sx = -1.1 + (i * 2.2) / (n - 1) + (i % 2) * 0.07, lean = 0.06 + (i % 3) * 0.015;
        g.cyl(0.024, 0.028, 3.3, 6, { at: [sx, 1.66, 0.3 - lean * 1.6], rot: [-lean, 0, (i % 2 ? 1 : -1) * 0.012], color: 0xb39a6c, layer: T.TIMBER, col: 'none' });
        g.cyl(0.0, 0.05, 0.3, 6, { at: [sx, 3.44, 0.3 - lean * 3.4], rot: [-lean, 0, 0], color: 0x9aa0a4, layer: T.METAL, col: 'none' });
      }
    });
    g.at(13.5, 0, 9, -Math.PI / 2, () => {
      // the tally board: a slate in an oak frame, the bouts chalked in fives, this week's name over them
      g.box(2.9, 1.9, 0.08, { at: [0, 2.3, 0], color: 0x6f5639, layer: T.TIMBER, col: 'none' });
      g.box(2.6, 1.6, 0.04, { at: [0, 2.3, 0.05], color: 0x23272a, layer: T.FLAT, col: 'none' });
      g.push().translate(0, 2.9, 0.08); pixelText(g, 'BOUTS', 0.035, { color: 0xd9d4c6, layer: T.FLAT, depth: 0.01 }); g.pop();
      for (let i = 0; i < 17; i++) {
        const five = Math.floor(i / 5), k = i % 5, row = Math.floor(five / 2), bx = -0.95 + (five % 2) * 1.1 + k * 0.13;
        if (k < 4) g.box(0.018, 0.26, 0.012, { at: [bx, 2.5 - row * 0.42, 0.08], rot: [0, 0, (i % 3 - 1) * 0.04], color: 0xd9d4c6, layer: T.FLAT, col: 'none' });
        else g.box(0.018, 0.62, 0.012, { at: [bx - 0.33, 2.5 - row * 0.42, 0.08], rot: [0, 0, 1.05], color: 0xd9d4c6, layer: T.FLAT, col: 'none' });
      }
    });
    g.at(13.2, 0, 22.9, -Math.PI / 2, () => {
      workbench(g, 2.4);
      // the grindstone on the bench end, in its trough
      g.box(0.5, 0.2, 0.34, { at: [0.75, 1.05, 0], color: 0x4a3b2c, layer: T.TIMBER, col: 'none' });
      g.cyl(0.26, 0.26, 0.09, 16, { at: [0.75, 1.3, 0], rot: [Math.PI / 2, 0, 0], color: 0x9c9a92, layer: T.FREESTONE, col: 'none' });
    });
    crate(g, 1.1, { x: 12.9, z: -5.4, ry: 0.15, col: false }); crate(g, 0.9, { x: 12.95, y: 1.1, z: -5.3, ry: -0.3, alt: true, col: false }); crate(g, 1, { x: 12.8, z: -6.9, ry: 0.5, alt: true, col: false });
    barrel(g, 0.95, { x: 12.9, z: 20.6, col: false });
    // left on the sand since the last bout: the rake, and a bucket by the ring
    g.at(-2.9, 0.075, 11.6, 0.7, () => {
      g.cyl(0.02, 0.02, 1.9, 6, { at: [0, 0.03, 0], rot: [Math.PI / 2, 0, 0], color: 0xb39a6c, layer: T.TIMBER, col: 'none' });
      g.box(0.62, 0.04, 0.05, { at: [0, 0.03, 0.95], color: 0x5a4a38, layer: T.TIMBER, col: 'none' });
      for (let i = 0; i < 7; i++) g.box(0.014, 0.09, 0.014, { at: [-0.27 + i * 0.09, 0.0, 0.95], color: 0x3d4248, layer: T.METAL, col: 'none' });
    });
    g.cyl(0.17, 0.13, 0.3, 10, { at: [4.9, 0.2, 5.6], color: 0x6f5639, layer: T.TIMBER, col: 'none' });
    // thresholds: two rooms' end walls stand 0.8 m apart, and the floor slabs stop at the walls, so
    // each doorway had a 5 x 0.8 m slot the hero's capsule (0.72 m across) could drop through
    // (QA 2026-11-26: walking south at x 199.9, the hero sank at z 28.2 and fell to y -260)
    for (const tz of [28, -10]) {
      g.box(6.2, 1.2, 4.2, { at: [0, -0.6, tz], color: PAL.slateDeep, layer: T.CONCRETE, col: true, uvScale: 0.25 });
      g.box(5, 0.05, 0.8, { at: [0, 0.025, tz], color: PAL.slate, layer: T.PLATE, uvScale: 0.3 });
      // Engine 2: the slot between the two walls went on sideways past this plate, and whoever stepped into it fell. A pier closes it on each side.
      for (const sx of [-1, 1]) g.box(0.6, 5.4, 0.8, { at: [sx * 2.83, 2.7, tz], color: BASALT, layer: T.CONCRETE, col: true, uvScale: 0.25 });
    }
    for (const side of [-1,1]) {
      const x = side * ARCADE_X;
      combatArcade(g,x);
      for (const z of ARCADE_ROWS) {
        wallLamp(g,x-side*1.06,4.98,z,-side*Math.PI/2,0xffa64e,1.54);
        addPool(X+x-side*1.62,Y+4.98,z,1,.42,.13,9,7);
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.cyl(1.6, 1.6, 0.08, 12, { at: [sx * 11, 0.07, 9 + sz * 13.5], color: PAL.slateDeep, layer: T.GRATE });
    wallLamp(g,-5.04,7.24,-7.72,0,0xffbf6c,1.1);
    addPool(X-5.04,Y+6.88,-6.45,1,.61,.34,8,5.2);
    // West of the door hang three bucklers over crossed
    // drill spears. East of it the next chamber's name, and the bout bell on its bracket. From the vault, off
    // the pit's axis, hangs the long colour of the last champion.
    orders(g,4.82,6.67,-7.28,3,'ASCENT');
    for (const s of [-1, 1]) g.box(0.07, 4.4, 0.07, { at: [-4.9, 4.9, -7.12], rot: [0, 0, s * 0.62], color: 0x6f5639, layer: T.TIMBER, col: 'none' });
    [[-6.25, 4.6, 0x8c2f24], [-4.9, 5.1, 0xb08a3c], [-3.55, 4.6, 0x8c2f24]].forEach(([bx, by, c]) => {
      g.box(.18,.18,.98,{at:[bx,by,-7.53],color:CAST_IRON,layer:T.METAL});
      g.cyl(0.58, 0.58, 0.07, 16, { at: [bx, by, -7.02], rot: [Math.PI / 2, 0, 0], color: c, layer: T.TIMBER, col: 'none' });
      g.torus(0.58, 0.035, 4, 16, { at: [bx, by, -6.98], color: BRONZE, layer: T.METAL });
      g.cyl(0.15, 0.1, 0.12, 10, { at: [bx, by, -6.93], rot: [Math.PI / 2, 0, 0], color: BRONZE, layer: T.METAL, col: 'none' });
    });
    g.box(0.07, 0.07, 1.62, { at: [3.35, 4.9, -7.25], color: CAST_IRON, layer: T.METAL, col: 'none' });
    g.box(0.05, 0.6, 0.05, { at: [3.35, 4.62, -7.1], rot: [0.7, 0, 0], color: CAST_IRON, layer: T.METAL, col: 'none' });
    g.cylUp(0.1, 0.27, 0.36, 12, { at: [3.35, 4.42, -6.5], color: 0xb5935a, layer: T.METAL });
    g.cyl(0.03, 0.03, 0.14, 6, { at: [3.35, 4.84, -6.5], color: CAST_IRON, layer: T.METAL, col: 'none' });
    g.at(-3.4, 9.3, 1.5, 0.22, () => {
      g.box(1.7, 0.09, 0.09, { color: BRONZE, layer: T.METAL, col: 'none' });
      for (const sx of [-0.7, 0.7]) g.box(0.025, 0.7, 0.025, { at: [sx, 0.35, 0], color: 0x3a3b3f, layer: T.METAL, col: 'none' });
      cloth(g, 2.9, 1.5, 0x2b2623, 'banner', 0, 0xd8b673);
    });
    // -------- chamber 3: the ascent shaft --------
    room(g, roof, -10, 10, -42, -12, 0, UP + 9, [{ side: 's', w: 5, h: 5 }, { side: 'n', w: 6, h: 5.5, y: UP, sharedArch:true }], ASCENT_STYLE);
    shaftWorks(g);
    addPool(X,Y+4.36,-40.6,.17,1,.71,7,8);
    addPool(X-6.85,Y+3.6,-17.3,1,.66,.23,7,5.2);
    // the shaft: hoist chains hang its full height and the stores for the lift stand at its foot
    for (const [cx, cz, len] of [[-3.5, -30, 13], [2.5, -20, 16], [7.2, -17.5, 10], [-7.5, -33, 8]] as const) {
      g.box(0.05, len, 0.05, { at: [cx, UP + 8.2 - len / 2, cz], color: CAST_IRON, layer: T.METAL, col: 'none' });
      g.torus(0.16, 0.035, 5, 10, { at: [cx, UP + 8.2 - len - 0.12, cz], color: CAST_IRON, layer: T.METAL, col: 'none' });
    }
    for (const [cx, cz, n] of [[8.7, -14.2, 2], [-8.6, -30.5, 2], [8.6, -39.6, 1]] as const) for (let i = 0; i < n; i++)
      crate(g, 1.1, { x: cx, y: i * 1.1, z: cz, ry: cx * 0.3 + i * 0.5, color: i % 2 ? 0x8a8f7c : PAL.crate, alt: i % 2 === 0, col: false });
    barrel(g, 1, { x: 7.4, z: -13.6, color: 0x5d6b63, col: false }); barrel(g, 1, { x: -8.9, z: -28.6, color: 0x5d6b63, col: false });
    const ledge = (x0: number, x1: number, z0: number, z1: number, h: number, sup = true) => {
      const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      g.box(w, 0.5, d, { at: [cx, h - 0.25, cz], color: PAL.slate, layer: T.PLATE, col: true, uvScale: 0.35, bevel: 0.05 });
      g.box(w + 0.14, 0.2, d + 0.14, { at: [cx, h - 0.34, cz], color: BRONZE, layer: T.METAL, uvScale: 0.6 });
      g.box(w - 0.5, 0.05, 0.14, { at: [cx, h + 0.02, z0 + 0.25], color: 0xbfaa72, emit: 0.42 }); g.box(w - 0.5, 0.05, 0.14, { at: [cx, h + 0.02, z1 - 0.25], color: 0xbfaa72, emit: 0.42 });
      // Brass corner shoes and a pale lip identify the fixed landings
      // from the side, even when the rail obscures their upper surface.
      if (sup) for (const sign of [-1,1]) {
        const x = cx + sign*(w/2-.36);
        g.box(.54,.39,d+.17,{at:[x,h-.24,cz],color:0xc48038,layer:T.METAL});
        g.box(.56,.13,d+.19,{at:[x,h-.126,cz],color:0xffcb6c,emit:.62});
      }
      if (sup) g.box(0.5, h - 0.5, 0.5, { at: [cx, (h - 0.5) / 2, cz], color: PAL.slateDeep, layer: T.METAL, col: true });
    };
    // warm-up steps on the west side
    ledge(-9.5, -5.5, -19.5, -15.5, 1.3); ledge(-9.5, -5.5, -25.5, -21, 2.6);
    ledge(...EAST_LANDING);
    ledge(...LIFT_STEP);
    liftApron(g);
    shuttleAprons(g);
    ledge(...NORTH_GALLERY, false);
    // A brass return at the north corner catches short diagonal jumps.
    // Leave daylight between the lip and the lift's moving counterframe.
    g.box(.84,.47,3.34,{at:[5.92,8.765,-39.83],color:BRONZE,layer:T.METAL,col:true,bevel:.04});
    g.box(.68,.045,3.12,{at:[5.92,9.015,-39.83],color:0xc3a56d,layer:T.PLATE});
    g.box(.68,.052,.14,{at:[5.92,9.02,-38.34],color:0xffca59,emit:.66});
    g.box(15, 0.5, 0.5, { at: [-2, 8.3, -41.2], color: PAL.slateDeep, layer: T.METAL });
    ledge(...SOUTH_BALCONY, false);
    g.box(19, 0.5, 0.5, { at: [0, 11.9, -12.9], color: PAL.slateDeep, layer: T.METAL });
    ledge(-9.5, 9.5, -42, -38.5, UP, false);      // top landing in front of the exit door
    // Keep the nose of each car open. Paired lamps bracket the landing
    // even when the moving platform hides the edge stripe.
    for (const [z,h,docks] of [[-16,12.6,[-.5,5.5]],[-38.5,UP,[3.5]]] as const) {
      const ends = [-9.2, ...docks.flatMap(x=>[x-1.84,x+1.84]), 9.2];
      for (let i=0; i<ends.length; i+=2) {
        const x=ends[i], span=ends[i+1]-x;
        g.box(span,.082,.085,{at:[x+span/2,h+.94,z],color:BRONZE,layer:T.METAL});
        const n=Math.ceil(span/2.65);
        for (let j=0;j<=n;j++) {
          const px=x+j*span/n;
          g.box(.1,1,.1,{at:[px,h+.5,z],color:PAL.slateDeep,layer:T.METAL});
          if (!j && i || j===n && i+2<ends.length) {
            g.box(.18,.14,.18,{at:[px,h+.99,z],color:BRONZE,layer:T.METAL});
            g.box(.132,.21,.132,{at:[px,h+1.165,z],color:0x7effe2,emit:1.14});
            g.box(.18,.05,.18,{at:[px,h+1.29,z],color:0xc6a467,layer:T.METAL});
          }
        }
      }
    }
    // The lowest markers light the first footholds. Each successive lamp
    // is mounted above the landing it marks on the way up.
    for(const [sx,h,z] of [[-1,2.7,-17.5],[1,5.7,-24.5],[-1,10.6,-39.5],[1,14.15,-14.3],[-1,17.7,-40.1]]) {
      landingLight(g,sx*9.96,h,z,-sx*Math.PI/2);
      addPool(X+sx*8.93,Y+h,z,1,.56,.19,5+.15*h*h,6);
    }
    for (const way of shuttleWays) shuttleTrack(g, way);
    liftRack(g, 1, GALLERY_LIFT.z, GALLERY_LIFT.high);
    liftRack(g, -1, -35.6, 9);
    g.box(18, 0.04, 1.2, { at: [0, 0.06, -27], color: BRONZE, layer: T.METAL, uvScale: 0.5 });
    for (const sx of [-1, 1]) for (const pz of [-18, -27, -36]) g.box(0.5, 0.2, 0.5, { at: [sx * 9.3, 0.1, pz], color: 0xeac493, emit: 0.68 });
    g.at(0,UP,-40.4,0,()=>vaultApproachPortal(g,1.6,'EXAMINATION',6,5.5));
    for(const s of [-1,1]) {
      wallLamp(g,s*3.54,UP+3.26,-39.92,0,0xffcb77,1.44);
      addPool(X+s*3.54,Y+UP+3.26,-39.48,1,.59,.26,56,5);
    }
    // -------- chamber 4: examination hall (upper level) --------
    room(g, roof, -18, 18, -88, -42, UP, 14, [{ side: 's', w: 6, h: 5.5, sharedArch:true }], { floor: 0xb6ac98, gauge: 1.98, shading: 'exam', wall: 0x64717e, pier: 0xb9a584, soffit: 0x484656 });
    g.at(0,UP,-43.60,Math.PI,()=>{
      vaultApproachPortal(g,1.6,'EXAMINERS GALLERY',6,5.5);
      examinersLoft(g);
    });
    g.at(0,UP,-65,0,()=>examFloor(g));
    // The lamp atlas measures height from the lower vault floor. Compensate
    // for the gallery's 16 m rise while keeping the throw local to each bay.
    addPool(X,Y+UP+10,-65,.59,.76,1,82,15);
    for (const s of [-1,1]) {
      addPool(X+s*4,Y+UP+6,-85.43,1,.57,.25,114,10);
      addPool(X+s*12,Y+UP+6,-86.8,1,.54,.24,94,9);
      addPool(X+s*5,Y+UP+7,-45.24,1,.59,.31,98,9);
      for (const z of [-72,-58]) addPool(X+s*16.53,Y+UP+4.1,z,1,.56,.24,83,8);
    }
    for (const { i, x: px, z, yaw, lampX, lampZ } of EXAM_PILLARS) {
      const pz = z - 65;
      g.at(px,UP,pz,0,()=>examinerColumn(g,i));
      g.lathe([[1.24,0.02],[1.37,0.12],[1.37,0.40],[1.20,0.52],[1.14,0.74]],12,
        {at:[px,UP,pz],color:0xa99e87,layer:T.CONCRETE});
      g.lathe([[0.95,0],[1.06,0.15],[1.07,0.57],[1.23,0.72],[1.28,0.88]],12,
        {at:[px,UP+12.94,pz],color:0xb6aa93,layer:T.CONCRETE});
      g.cyl(1.22,1.22,0.18,10,{at:[px,UP+2,pz],color:BRONZE,layer:T.METAL});
      g.at(lampX, UP + EXAM_LAMP_HEIGHT, lampZ - 65, yaw, () => {
        g.cyl(.53,.56,.38,16,{at:[0,0,-.30],rot:[Math.PI/2,0,0],color:CAST_IRON,layer:T.METAL});
        g.torus(.46,.082,5,18,{at:[0,0,-.025],color:BRONZE,layer:T.METAL});
        g.sphere(.40,12,6,{at:[0,0,-.03],scale:[1,1,.53],color:0x484c46,layer:T.METAL});
        for (const y of [-.18,.18]) {
          g.cyl(.023,.023,.80,6,{at:[0,y,.235],rot:[0,0,Math.PI/2],color:BRONZE,layer:T.METAL});
        }
      });
    }
    examGallery(g, EXAM_PILLARS, UP, -65);
    // The standards flank the columns instead of hiding directly behind them.
    g.at(0,UP,0,0,()=>certification(g));
    for(const side of [-1,1]){
      g.at(side*7.89,UP+10.8,-87.57,0,()=>standard(g,8.1,2.45,0x952919,0xf2c46f));
      for (const z of [-78.8,-69.6,-60.4,-51.2]) wallBanner(g,side*18,side,UP+9.4,z,6.7,0x86261f,0xeab66a);
    }
    g.at(0,UP,-87.19,0,()=>stoneArch(g,5.35,4.50,4.35,0.78,0.76));
    g.cyl(5, 5.6, 0.5, 20, { at: [0, UP + 0.25, -82], color: PAL.concrete, layer: T.CONCRETE, col: true });
    // chest plinth
    g.box(2.4, 0.5, 1.8, { at: [0, UP + 0.75, -78.5], color: PAL.slateDeep, layer: T.METAL, bevel: 0.08, col: true });
    roof.pop();
  });
}

interface Door { mesh: THREE.Group; col: RAPIER.Collider | null; open: number; want: boolean; x: number; y: number; z: number; half: number }
type Stage = 'idle' | 'logic' | 'combatWait' | 'combat' | 'ascent' | 'bossWait' | 'intro' | 'boss' | 'done';
const FIGHT: Array<Array<[RobotKind, number, RobotVariant?, string?]>> = [
  [['mite', 5], ['pallet', 2]],
  [['drone', 3], ['welder', 2]],
  [['welder', 1, 'elite', 'Proctor Slagjaw'], ['drone', 2], ['mite', 3]],
];

export class Vault implements System {
  private doors: Door[] = [];
  private stage: Stage = 'idle';
  private t = 0;
  // logic
  private treads: THREE.Mesh[] = [];
  private plateGlow: THREE.Mesh[] = []; private lamps: THREE.Mesh[] = []; private pips: THREE.Mesh[] = [];
  /** each band's light on its own brass rims and the shaft beyond them */
  private spill: THREE.MeshBasicMaterial[] = [];
  private bounce = new THREE.MeshBasicMaterial({ color: 0x000000, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });
  private seq: number[] = []; private round = 0; private step = 0; private showT = 0; private on = -1; private plateT = [0, 0, 0, 0]; private errT = 0;
  // combat
  private wave = -1; private waveMobs: Mob[] = []; private waveDelay = 0;
  // ascent
  private ascent: Ascent;
  private remindExpress = false;
  private liftDrives: Array<(floorY: number) => void> = [];
  private express!: import('../systems/world.ts').Mover; private expressLamp!: THREE.Mesh; private reachedGallery = false;
  // boss
  private warden: Mob | null = null; private chest!: THREE.Group; private chestLid!: THREE.Mesh; private chestOpen = 0; private looted = false;
  private exitLift: TransferLift;
  private group = new THREE.Group();
  /** the Warden's final: the lamp question on the pillars and the marking lines (systems/mechanics/exam.ts) */
  readonly exam: WardenExam;

  private game: Game;
  constructor(game: Game) { this.game = game;
    const g = game;
    g.scene.add(this.group); this.group.visible = false;
    this.exam = new WardenExam(g, this.group, X, Y + UP, -65);
    const roof = g.chunks.namedMeshes.get('vault_roof');
    if (roof) roof.castShadow = false;
    // the shell is lit evenly from above; only characters and platforms cast shadows down here
    const shell = g.chunks.namedMeshes.get('vault');
    if (shell) shell.castShadow = false;
    // floors for mobs / fx / loot
    g.floors.push((_x, z) => (g.interior === 'vault' ? (z < -42 ? Y + UP : Y) : null));
    // doors: 0 logic exit, 1 combat entry, 2 combat exit, 3 boss entry
    this.doors.push(this.door(30 - 0.8, 0, 2.5, 5), this.door(26 + 0.8, 0, 2.5, 5), this.door(-8 - 0.8, 0, 2.5, 5), this.door(-42 - 0.8, UP, 3, 5.5));
    // arrival portal (the way back out)
    new TransferLift(g, this.group, X, Y + .3, 74.6, Math.PI, 1.10, 'Surface Landing', 'SLAGWORKS  ·  UP SERVICE', false, 1);
    addEmitter(g, { loop: 'portal', x: X, y: Y + 3.2, z: 76.9, r: 18, vol: 0.7, interior: 'vault' });
    addEmitter(g, { loop: 'portal', x: X, y: Y + UP + 5.6, z: -86.9, r: 22, vol: 0.7, interior: 'vault', on: () => this.stage === 'done' });
    g.interact.add({ id: 'vault_leave', pos: new THREE.Vector3(X, Y + 1, 74.5), radius: 3, icon: 'star',
      label: () => this.stage !== 'done' && !vaultPass(g.state) && (this.round > 0 || this.step > 0) ? 'Leave and reset this run' : 'Leave the vault',
      enabled: () => g.interior === 'vault', onUse: () => this.leave() });
    GUIDE_INTERIOR.vault = () => this.guideTarget();
    // ---- logic plates ----
    PLATE_POS.forEach(([px, pz], i) => {
      const {tread,glass}=pressureTread(i,PLATE_COL[i]);
      tread.position.set(X+px,Y+.135,pz);
      this.group.add(tread); this.treads.push(tread); this.plateGlow.push(glass);
      // (a drum of lit glass is not one flat colour: it is brightest where it faces you and along its middle, and
      // falls off toward the edge of the drum and the rims that hold it, or it is a stripe painted on a cylinder)
      const glassMat = new THREE.MeshBasicMaterial({color:PLATE_COL[i]});
      // (the band that is lit is 2.5 times over white: a gentle falloff toward the drum's edge was lost in it and the lit band
      // read as a flat stripe. The glow is a core seen through a round shell, and the brighter the core the tighter it shows)
      glassMat.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDrum;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDrum = vec2(normalize(normalMatrix * vec3(position.x, 0.0, position.z)).z, position.y / 0.17);');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vDrum;')
          .replace('#include <color_fragment>', '#include <color_fragment>\nfloat drumL = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));\ndiffuseColor.rgb *= (0.1 + 0.9 * pow(max(vDrum.x, 0.0), 1.2 + 1.6 * drumL)) * (1.0 - 0.45 * vDrum.y * vDrum.y);');
      };
      glassMat.customProgramCacheKey = () => 'vault-drum-glass';
      const lens=new THREE.Mesh(new THREE.CylinderGeometry(1.073,1.073,.34,32,1,true), glassMat);
      lens.position.set(X,Y+1.73+i*.78,45); this.group.add(lens); this.lamps.push(lens);
    });
    // the bands' light on what stands under them: the plinth's shoulder and a ring of floor, fading outward.
    // It is the bands' own colour and strength, so it changes when they do.
    {
      const fade = (geo: THREE.BufferGeometry, bright: (v: THREE.Vector3) => number) => {
        const pos = geo.getAttribute('position'), col = new Float32Array(pos.count * 3), v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) { const k = bright(v.fromBufferAttribute(pos, i)); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k * k; }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        return geo;
      };
      const shoulder = new THREE.Mesh(fade(new THREE.CylinderGeometry(1.535, 1.865, .55, 32, 3, true), (v) => 0.35 + 0.65 * (v.y / .55 + .5)), this.bounce);
      shoulder.position.set(X, Y + .275, 45);
      const floor = new THREE.Mesh(fade(new THREE.RingGeometry(1.86, 4.4, 40, 4).rotateX(-Math.PI / 2), (v) => 0.8 * clamp(1 - (Math.hypot(v.x, v.z) - 1.86) / 2.54, 0, 1)), this.bounce);
      floor.position.set(X, Y + .03, 45);
      for (const m of [shoulder, floor]) { m.renderOrder = 2; this.group.add(m); }
      // and on the machine itself: a band of lit glass shows on the brass rims that hold it and a hand's breadth of
      // the shaft beyond them, or it is a painted stripe
      for (let i = 0; i < 4; i++) {
        const mat = this.bounce.clone(); this.spill.push(mat);
        for (const side of [-1, 1]) {
          const rim = new THREE.Mesh(fade(new THREE.CylinderGeometry(1.127, 1.127, .1, 32, 1, true), (v) => 0.6 - 0.25 * (side * v.y / .1 + .5)), mat);
          rim.position.set(X, Y + 1.73 + i * .78 + side * .22, 45);
          const shaft = new THREE.Mesh(fade(new THREE.CylinderGeometry(.947, .947, .2, 32, 2, true), (v) => 0.5 * clamp(.5 - side * v.y / .2, 0, 1)), mat);
          shaft.position.set(X, Y + 1.73 + i * .78 + side * .3675, 45);
          for (const m of [rim, shaft]) { m.renderOrder = 2; this.group.add(m); }
        }
      }
    }
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), new THREE.MeshBasicMaterial({ color: 0x20262c }));
      p.position.set(X + (i - 1) * 1.1, Y + 6.3, 30.95); this.group.add(p); this.pips.push(p);
    }
    // ---- ascent movers ----
    const mv = (w: number, d: number, path: (t: number, out: THREE.Vector3) => void, trim?: number, way?: ShuttleWay, paint?: (g: Geo) => void) => {
      const mesh = platMesh(w, d, trim, way, paint); this.group.add(mesh);
      return g.movers.add(mesh, [w / 2, 0.25, d / 2], path, { tag: 'metal', offsetY: -0.25 });
    };
    const shuttle = (index: number) => {
      const {size, phase, period} = SHUTTLES[index];
      const way = shuttleWays[index];
      return mv(size, size, (t, out) => {
        const e = railProgress(t + phase, period);
        out.set(X + way.a[0] + e * (way.b[0] - way.a[0]),
          Y + way.a[1] + e * (way.b[1] - way.a[1]),
          way.a[2] + e * (way.b[2] - way.a[2]));
      }, undefined, way);
    };
    const east = shuttle(0);
    const size = GALLERY_LIFT.half * 2;
    const galleryLift = mv(size, size, galleryPath, 0x81d9c4, undefined, liftDeck);
    const arrows = boardingArrows();
    arrows.position.set(X + GALLERY_LIFT.x, Y + GALLERY_LIFT.low, 0);
    this.group.add(arrows);
    const green = shuttleSignal();
    this.group.add(green);
    const signals = new ShuttleSignals(g,[east,shuttle(1),shuttle(2)],green);
    this.ascent = new Ascent(g, galleryLift, arrows,
      h => this.stage === 'ascent' && (!this.reachedGallery || h > GALLERY_LIFT.high), signals);
    // express lift (unlocks once the gallery has been reached): floor -> gallery
    this.express = mv(3.6, 3.6, (t, o) => { o.set(X - 7.5, Y + 0.3 + railProgress(t, 9, 0.2) * 8.7, -35.6); }, PAL.amber);
    this.liftDrives.push(liftDrive(galleryLift.obj, 1, GALLERY_LIFT.x), liftDrive(this.express.obj, -1, -7.5));
    this.express.active = false;
    this.expressLamp = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3c1a }));
    this.expressLamp.position.set(X - 9.4, Y + 2.2, -35.6); this.group.add(this.expressLamp);
    // ---- boss hall: chest + exit portal ----
    this.chest = new THREE.Group();
    {
      const cg = new Geo(), lg = new Geo();
      const sx = 1.7 / 1.3, sy = 0.8 / chestHinge.y, sz = 1.1 / 0.86;
      cg.scale(sx, sy, sz); chestBody(cg, true);
      lg.scale(sx, sy, sz); chestLid(lg, true);
      this.chest.add(cg.mesh(worldMat()));
      this.chestLid = lg.mesh(worldMat());
      this.chestLid.position.set(0, sy * chestHinge.y, sz * chestHinge.z);
      this.chest.add(this.chestLid);
    }
    this.chest.position.set(X, Y + UP + 1.0, -78.5); this.chest.visible = false; this.group.add(this.chest);
    g.interact.add({ id: 'vault_chest', pos: new THREE.Vector3(X, Y + UP + 1, -77.2), radius: 2.8, icon: 'bag', priority: 2, label: "Open the examiner's chest",
      enabled: () => g.interior === 'vault' && this.stage === 'done' && !this.looted, onUse: () => this.loot() });
    this.exitLift = new TransferLift(g, this.group, X, Y + UP + .5, -84.2, 0, 1.22, 'Surface Landing', 'EXAMINATION HALL  ·  UP SERVICE', false, 0);
    g.interact.add({ id: 'vault_exit', pos: new THREE.Vector3(X, Y + UP + 1, -83.5), radius: 3.2, icon: 'star', priority: 1, label: 'Return to the surface',
      enabled: () => g.interior === 'vault' && this.stage === 'done', onUse: () => this.leave() });

    g.hooks.enterVault = () => this.enter();
    g.addSystem(this);
  }

  private door(z:number, y:number, half:number, h:number):Door {
    const mesh=new THREE.Group();
    for(const side of [-1,1]){
      const leaf=new Geo(), cx=side*half/2;
      for(let i=0;i<5;i++) leaf.box(half/5-0.015,h-0.04,0.32,
        {at:[side*(i+0.5)*half/5,h/2,0],color:i%3?0x635744:0x70614a,layer:T.TIMBER,uvScale:0.62});
      for(const face of [-1,1]){
        for(const py of [0.46,h*0.54,h-0.43]){
          leaf.box(half,0.25,0.12,{at:[cx,py,face*0.20],color:CAST_IRON,layer:T.METAL});
          for(const i of [0.16,0.80])leaf.cyl(0.078,0.084,0.10,6,
            {at:[side*i*half,py,face*0.29],rot:[Math.PI/2,0,0],color:BRONZE,layer:T.METAL});
        }
        leaf.box(0.13,h,0.14,{at:[side*0.09,h/2,face*0.21],color:BRONZE,layer:T.METAL});
        leaf.torus(0.25,0.048,6,14,{at:[side*0.39,h*0.47,face*0.26],color:BRONZE,layer:T.METAL});
      }
      mesh.add(leaf.mesh(worldMat()));
    }
    mesh.position.set(X,Y+y,z);this.group.add(mesh);
    return {mesh,col:null,open:0,want:false,x:X,y:Y+y,z,half};
  }
  private poseDoor(d:Door){
    const offset=d.open*d.open*(3-2*d.open)*(d.half+0.12);
    d.mesh.children[0].position.x=-offset;
    d.mesh.children[1].position.x=offset;
    d.mesh.visible=d.open<1;
  }
  private setDoor(i: number, open: boolean, snap = false) {
    const d = this.doors[i], g = this.game;
    if (d.want !== open && !snap) g.sfx(open ? 'gate_open' : 'gate_close', { pos: d.mesh.position });
    d.want = open;
    if (!open && !d.col) d.col = g.physics.toggle(g.physics.addBox(d.x, d.y + 4, d.z, d.half + 0.4, 5, 0.5));
    else if (open && d.col) { g.physics.remove(d.col); d.col = null; }
    if (snap) { d.open = open ? 1 : 0; this.poseDoor(d); }
  }

  private guideTarget(): Target | null {
    const g = this.game;
    if (this.stage === 'logic') {
      // A cleared character can return straight to the surface or start a replay.
      if (g.state.flag('vault_clear') && g.player.pos.z >= 67)
        return { x: X, y: Y + 2.2, z: 74.5, label: 'Surface lift' };
      // Keep the map objective, but clear the lamps while they are being read.
      return { x: X, y: Y + 2.2, z: 46, label: 'Repeat the lights', mapOnly: g.player.pos.z < 63 };
    }
    if (this.stage === 'done' && !this.looted)
      return { x: X, y: Y + UP + 2.2, z: -77.2, label: "Examiner's chest" };
    return null;
  }
  /** Hold completed tests on the first trip. A replay after the chest is always a fresh run. */
  private certify(n: 1 | 2 | 3 | 4) {
    const s = this.game.state;
    if (s.flag('vault_clear') || n <= vaultPass(s)) return;
    s.setFlag('vault_pass', n);
    s.save();
  }
  private enableExpress() {
    this.reachedGallery = this.express.active = true;
    (this.expressLamp.material as THREE.MeshBasicMaterial).color.setRGB(0.5, 5, 1.2);
  }
  private resume(n: 1 | 2 | 3 | 4) {
    const g = this.game, at = STATIONS[n];
    this.stage = n === 1 ? 'combatWait' : n === 4 ? 'bossWait' : 'ascent';
    this.round = 3;
    this.setDoor(0, true, true);
    for (const pip of this.pips) (pip.material as THREE.MeshBasicMaterial).color.setRGB(.6, 4, 5);
    if (n >= 2) this.setDoor(2, true, true);
    if (n >= 3) { this.enableExpress(); this.remindExpress = false; }
    this.checkpoint(at.z, at.y);
    if (g.combat.checkpoint) g.combat.checkpoint.yaw = at.yaw;
    if (g.state.flag('vault_clear')) {
      this.stage = 'done';
      this.chest.visible = true;
      g.hud.banner('CERTIFIED', 'Collect the examiner’s chest', '');
    } else g.hud.banner('TRAINING VAULT', at.name + ' · Earlier tests passed', '');
  }
  enter() {
    const g = this.game;
    const n = vaultPass(g.state), { y, z, yaw } = STATIONS[n];
    void g.travel({ x: X, y, z, yaw, interior: 'vault', look: LOOK, onArrive: () => {
      this.group.visible = true;
      this.reset();
      g.zoneName = 'Training Vault'; g.zoneDanger = true;
      if (n) this.resume(n);
      else if (g.state.flag('vault_clear')) g.hud.banner('VAULT REPLAY', 'Go in to retry or take the lift out', '');
      else g.hud.banner('TRAINING VAULT', 'Repeat the lights on the plates', '');
    } });
  }
  leave() {
    const g = this.game, P = VAULT_PORTAL;
    void g.travel({ x: P.x - 4, y: g.terrain.h(P.x - 4, P.z), z: P.z, yaw: -Math.PI / 2, interior: null, onArrive: () => this.shutdown() });
  }
  private shutdown() {
    this.ascent.reset();
    const g = this.game;
    if (this.stage === 'intro') { if (g.cameraRig.cine) g.cameraRig.endCine(); g.player.controllable = true; }
    this.group.visible = false; this.stage = 'idle'; this.exam.stop();
    g.combat.checkpoint = null; g.mobs.bounds = null; g.musicOverride = null;
    for (let i = 0; i < 4; i++) this.setDoor(i, true, true);
  }
  /** Fresh run. */
  private reset() {
    const g = this.game;
    this.ascent.reset();
    this.remindExpress = this.reachedGallery;
    this.on = -1; this.errT = 0; this.plateT.fill(0);
    for(const tread of this.treads) tread.position.y=Y+.135;
    this.stage = 'logic'; this.round = 0; this.step = 0; this.wave = -1; this.waveMobs.length = 0; this.warden = null;
    this.looted = false; this.chest.visible = false; this.chestOpen = 0; this.chestLid.rotation.x = 0;
    this.exitLift.setOpen(0);
    this.setDoor(0, false, true); this.setDoor(1, true, true); this.setDoor(2, false, true); this.setDoor(3, true, true);
    for (const p of this.pips) (p.material as THREE.MeshBasicMaterial).color.setHex(0x20262c);
    this.newSeq();
    g.musicOverride = 'dungeon';
    g.combat.checkpoint = { x: X, y: Y, z: 69, yaw: Math.PI, onRespawn: () => this.onRespawn() };
    g.mobs.bounds = (pos, r) => this.clamp(pos, r);
  }
  private onRespawn() {
    const g = this.game;
    g.mobs.clear(); g.combat.clearShots();
    this.waveMobs.length = 0; this.warden = null; this.exam.stop();
    if (this.stage === 'combat' || this.stage === 'combatWait') { this.stage = 'combatWait'; this.wave = -1; this.setDoor(1, true); this.setDoor(2, false); }
    if (this.stage === 'boss' || this.stage === 'intro' || this.stage === 'bossWait') { this.stage = 'bossWait'; this.setDoor(3, true); g.musicOverride = 'dungeon'; }
  }
  private clamp(pos: THREE.Vector3, r: number) {
    if (pos.z < -42) { pos.x = clamp(pos.x, X - 17 + r, X + 17 - r); pos.z = clamp(pos.z, -87 + r, -43.5 - r); }
    else {
      const edge = ARCADE_X - 1.3;
      pos.x = clamp(pos.x, X - edge + r, X + edge - r);
      pos.z = clamp(pos.z, -7 + r, 25 - r);
    }
  }
  private checkpoint(z: number, y = Y) { const c = this.game.combat.checkpoint; if (c) { c.z = z; c.y = y; } }

  // ---------------------------------------------------------------- logic
  private newSeq() {
    const n = 3 + this.round;
    this.seq.length = 0;
    let last = -1;
    for (let i = 0; i < n; i++) { let k = Math.floor(Math.random() * 4); if (k === last) k = (k + 1) % 4; this.seq.push(k); last = k; }
    this.step = 0; this.showT = -1.2;
  }
  private updateLogic(dt: number) {
    const g = this.game, p = g.player.pos;
    // sequence playback on the pylon lamps (and the plates themselves) until the player starts answering
    let lit = -1;
    if (this.step === 0 && this.errT <= 0) {
      this.showT += dt;
      const per = 0.62, total = this.seq.length * per + 1.6;
      if (this.showT > total) this.showT = 0;
      const k = Math.floor(this.showT / per);
      if (this.showT >= 0 && k < this.seq.length && this.showT - k * per < per * 0.72) {
        lit = this.seq[k];
        if (this.lastShown !== k) { this.lastShown = k; if (Math.abs(p.z - 45) < 16) g.sfx('plate_click', { pitch: 0.8 + lit * 0.14, vol: 0.5 }); }
      } else this.lastShown = -1;
    }
    this.errT = Math.max(0, this.errT - dt);
    // stepping on plates
    let on = -1;
    if (g.player.grounded) PLATE_POS.forEach(([px, pz], i) => { if (Math.abs(p.x - (X + px)) < 1.75 && Math.abs(p.z - pz) < 1.75 && Math.abs(p.y - Y) < 1) on = i; });
    if (on !== this.on) {
      this.on = on;
      if (on >= 0 && this.errT <= 0) {
        this.plateT[on] = 1;
        if (this.seq[this.step] === on) {
          this.step++;
          g.sfx('plate_click', { pitch: 0.8 + on * 0.14 }); g.haptic(12);

          if (this.step >= this.seq.length) {
            (this.pips[this.round].material as THREE.MeshBasicMaterial).color.setRGB(0.6, 4, 5);
            this.round++;
            g.sfx('quest_progress');
            if (this.round >= 3) {
              this.stage = 'combatWait'; this.setDoor(0, true);
              g.hud.banner('CHAMBER CLEARED', 'Logic certified', ''); g.sfx('secret');
              g.state.commitReward(() => { this.certify(1); g.state.addXp(400); });
            } else { g.hud.toast(`Sequence ${this.round} / 3`, 'good', 'Watch the pylon'); this.newSeq(); }
          }
        } else {
          this.step = 0; this.errT = 0.9; this.showT = -0.9;
          g.sfx('ui_error'); g.cameraRig.shake(0.15); g.haptic(30);
          g.hud.toast('Wrong plate', 'warn', 'The pylon repeats the order');
        }
      }
    }
    for (let i = 0; i < 4; i++) {
      this.plateT[i] = Math.max(0, this.plateT[i] - dt * 2.2);
      this.treads[i].position.y = Y+.135-.053*Math.max(this.on===i ? 1 : 0,this.plateT[i]);
      const k = this.errT > 0 ? 0 : Math.max(lit === i ? 1 : 0, this.plateT[i], this.on === i ? 0.7 : 0);
      const c = (this.plateGlow[i].material as THREE.MeshBasicMaterial).color.setHex(this.errT > 0 ? 0xff2a1a : PLATE_COL[i]);
      c.multiplyScalar(this.errT > 0 ? 1.35 + .22*Math.sin(this.t * 9) : 0.33 + k * 1.85);
      (this.lamps[i].material as THREE.MeshBasicMaterial).color.setHex(PLATE_COL[i]).multiplyScalar(.22 + (lit === i ? 2.35 : 0) + this.plateT[i] * .9);
    }
  }
  private lastShown = -1;

  // ---------------------------------------------------------------- combat
  private spawnWave(i: number) {
    const g = this.game, lvl = clamp(g.state.d.level, 10, 12);
    g.hud.banner(`WAVE ${i + 1} / ${FIGHT.length}`, i === FIGHT.length - 1 ? 'The Proctor' : '', 'danger'); g.sfx('wave_start');
    let k = 0;
    for (const [kind, n, variant, name] of FIGHT[i]) for (let j = 0; j < n; j++) {
      const c = k++ % 4, x = X + (c & 1 ? 11 : -11) + rand(-1, 1), z = 9 + (c & 2 ? 13.5 : -13.5) + rand(-1, 1);
      g.mobs.after(0.22 * k, null, () => {
        if (this.stage !== 'combat') return;
        const m = g.mobs.spawn(kind, { level: lvl, variant: variant ?? 'normal', name, x, z, floor: Y, aggro: true, leash: 400, xpMul: 0.9 });
        this.waveMobs.push(m); g.fx.ring(m.pos, 3, 0xff8a2e, 0.5, 2);
      });
    }
    this.waveDelay = 0.22 * k + 0.6;
  }
  private updateCombat(dt: number) {
    const g = this.game, p = g.player.pos;
    if (this.stage === 'combatWait') {
      if (p.z < 21.5 && p.z > -8 && !g.player.dead) { this.stage = 'combat'; this.wave = 0; this.setDoor(1, false); this.checkpoint(40); this.spawnWave(0); }
      return;
    }
    this.waveDelay -= dt;
    const alive = this.waveMobs.filter((m) => m.alive).length;
    g.hud.setTimer('Chamber 2 · Combat', `WAVE ${this.wave + 1} / ${FIGHT.length}`, `${alive} left`);
    if (this.waveDelay <= 0 && alive === 0) {
      this.waveMobs.length = 0;
      if (this.wave >= FIGHT.length - 1) {
        this.stage = 'ascent'; this.setDoor(1, true); this.setDoor(2, true);
        g.hud.banner('CHAMBER CLEARED', 'Combat certified', ''); g.sfx('wave_clear');
        g.state.d.hp = g.state.maxHp; g.fx.heal(p);
        this.checkpoint(-10);
        this.certify(2);
      } else { this.wave++; this.waveDelay = 99; g.state.d.hp = Math.min(g.state.maxHp, g.state.d.hp + g.state.maxHp * 0.2); g.mobs.after(1.6, null, () => { if (this.stage === 'combat') this.spawnWave(this.wave); }); }
    }
  }

  // ---------------------------------------------------------------- boss
  private startBoss() {
    const g = this.game, lvl = 12;
    this.stage = 'intro'; this.setDoor(3, false); this.checkpoint(EXAM_Z, Y + UP);
    const c = g.combat.checkpoint; if (c) { c.x = X; c.yaw = Math.PI; }
    this.certify(4);
    const m = g.mobs.spawn('warden', { level: lvl, x: X, z: -74, floor: Y + UP, aggro: false, leash: 400, name: 'Vault Warden' });
    m.yaw = 0; this.warden = m;
    // boss-side weapon balance by the class in hand (data/bosses.ts)
    const hit = m.takeHit.bind(m);
    m.takeHit = (h) => hit({ ...h, dmg: h.dmg * BOSS_TAKEN.warden[g.combat.kind] });
    g.musicOverride = 'boss'; g.sfx('elite_roar', { pos: m.pos });
    const beginExam = () => {
      if (this.warden !== m || !m.alive || this.stage !== 'intro') return;
      m.aggro = true;
      this.stage = 'boss';
    };
    if (!g.hooks.wardenScene?.(m, beginExam)) beginExam();
    m.onPhase = (ph) => {
      g.hud.banner(ph === 2 ? 'EXAM: PRACTICAL' : 'EXAM: FINAL', ph === 2 ? 'The Warden calls its drones' : 'Answer the lamps to break it', 'danger');
      g.sfx('elite_roar', { pos: m.pos }); g.cameraRig.shake(0.5); g.fx.play('boss.phase', m.pos, undefined, 0x7ff0ff, m.radius, ph);
      if (ph === 3) {
        // the final: the shield plates blow off and the core runs hot. It hits harder and faster
        // (sweeping beam that the pillars stop, triple rings, a slam that chases, lines across the
        // hall) and only a right answer on the lamps puts it down for a real beating.
        const shield = m.rig.sockets.shield.getWorldPosition(new THREE.Vector3());
        g.fx.chunks(shield, 7, [0x696960, 0x555855, 0x9a825a], 6.8, .23, T.METAL, 'plate', .2);
        g.fx.chunks(shield, 4, [0x59564c, 0x4c514e], 5.2, .13, T.METAL, 'strut');
        const outward = shield.clone().sub(m.center(new THREE.Vector3())).normalize();
        g.fx.hitSparks(shield, outward, 0xffbd77, 1.2);
        m.dmgTakenMul = 0.85;
        this.exam.start(m);
      }
    };
    m.onDeath = () => {
      this.exam.stop();
      this.stage = 'done'; this.setDoor(3, true);
      g.mobs.clear((x) => x !== m);
      g.musicOverride = 'victory';
      g.mobs.after(4.2, null, () => { if (g.interior === 'vault') g.musicOverride = 'dungeon'; });
      g.slowMo(0.25, 1.6); g.cameraRig.shake(0.8);
      g.hud.banner('CERTIFIED', 'The Vault Warden is defeated', 'level');
      const first = !g.state.flag('vault_clear');
      g.state.setFlag('vault_clear');
      if (first) g.state.addXp(3000);
      this.chest.visible = true;
      g.fx.levelUp(this.chest.position);
    };
  }
  private loot() {
    const g = this.game, st = g.state, pos = this.chest.position.clone().add(new THREE.Vector3(0, 0.8, 0.4));
    this.looted = true; g.sfx('chest_open'); g.haptic(30);
    const first = !st.flag('vault_chest');
    st.setFlag('vault_chest');
    g.loot.scrip(pos, first ? 800 : 250, 1.6); g.loot.item(pos, 'core', first ? 2 : 1, 1.4); g.loot.item(pos, 'cell', 3, 1.4); g.loot.item(pos, 'lens', 3, 1.4); g.loot.item(pos, 'kit', 2, 1.4);
    if (first) g.loot.item(pos, 'cog', 1, 1.4);
    g.fx.emit(pos, { count: 26, speed: [2, 6], up: 5, life: [0.5, 1.1], size: [0.15, 0.4], color: 0xffd23a, color2: 0x3fe3ff, glow: 3, gravity: 6, sprite: SP.STAR });
  }

  update(dt: number, rdt: number) {
    const g = this.game;
    if (this.stage === 'idle') return;
    if (g.interior !== 'vault') { if (!g.travelling) this.shutdown(); return; }   // left by some other road (Return to Brasswick, dev teleport)
    this.t += rdt;
    for (const drive of this.liftDrives) drive(Y);
    const p = g.player.pos;
    g.mirror.show(g.player.root);
    for (const m of g.mobs.list) g.mirror.show(m.rig.root);
    for (const d of this.doors) {
      const target = d.want ? 1 : 0;
      if (d.open !== target) {
        d.open = target > d.open ? Math.min(1, d.open + rdt / 0.9) : Math.max(0, d.open - rdt / 0.4);
        this.poseDoor(d);
      }
    }
    if (this.stage === 'logic') this.updateLogic(dt);
    else {
      for (let i = 0; i < 4; i++) { this.treads[i].position.y=Y+.135; (this.plateGlow[i].material as THREE.MeshBasicMaterial).color.setHex(PLATE_COL[i]).multiplyScalar(0.9); (this.lamps[i].material as THREE.MeshBasicMaterial).color.setHex(PLATE_COL[i]).multiplyScalar(1.2); }
    }
    // every band lights what is under the machine, the nearest most
    this.bounce.color.setRGB(0, 0, 0);
    this.lamps.forEach((l, i) => { const c = (l.material as THREE.MeshBasicMaterial).color, w = [0.6, 0.3, 0.17, 0.1][i] ?? 0; this.bounce.color.r += c.r * w; this.bounce.color.g += c.g * w; this.bounce.color.b += c.b * w; });
    // (a band at rest still lights the stone under it; a lit one does not burn it out)
    { const c = this.bounce.color; c.setRGB(c.r / (1 + c.r), c.g / (1 + c.g), c.b / (1 + c.b)); }
    this.spill.forEach((m, i) => { const c = (this.lamps[i].material as THREE.MeshBasicMaterial).color; m.color.setRGB(c.r / (1 + c.r), c.g / (1 + c.g), c.b / (1 + c.b)); });
    if (this.stage === 'combatWait' || this.stage === 'combat') this.updateCombat(dt);
    if (this.stage === 'ascent' || this.stage === 'bossWait') {
      if (this.stage === 'ascent') this.ascent.update();
      if (this.remindExpress && p.z < -12.35 && !g.player.dead) {
        this.remindExpress = false;
        g.hud.toast('Express lift still online', 'good', 'West wall to the north gallery');
      }
      if (!this.reachedGallery && onGallery(g.player)) {
        this.enableExpress();
        this.certify(3);
        g.hud.toast('Express lift online', 'good', 'A way back up if you fall'); g.sfx('lift_start');
      }
      if (p.z < -45.5 && p.y > Y + UP - 1 && !g.player.dead) this.startBoss();
    }
    if (this.stage === 'boss') {
      this.exam.update(dt);
      // broken under a quarter of its health, however it got there: the finisher ends the exam
      const w = this.warden;
      if (w?.alive && w.state === 'broken' && w.hpFrac <= 0.25) w.freeFinish = Math.max(w.freeFinish, 0.3);
    }
    if (this.stage === 'done') {
      this.exitLift.setOpen(Math.min(1, this.exitLift.open + rdt * 0.8));
      if (this.looted && this.chestOpen < 1) { this.chestOpen = Math.min(1, this.chestOpen + rdt * 3); this.chestLid.rotation.x = -1.9 * (1 - Math.pow(1 - this.chestOpen, 3)); }
    }
  }
}

export function start(game: Game) { (game as any).vault = new Vault(game); }
