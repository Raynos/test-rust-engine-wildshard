import * as THREE from 'three';
import { G } from '../../core/g.ts';
import { ERG_HAULWAY, ERG_HAUL_YAW } from '../ergHaulway.ts';
import { Area, DUST, M, S, curve, sheetGeo, tubeGeo } from './kit.ts';
import { lanternBody } from './furniture.ts';
import type { PAL } from './furniture.ts';
import { wreckStone } from './wreckShelters.ts';
import { plank } from './wreckWood.ts';

const { foot, shelf, deck, transfer, crest, tally, slide } = ERG_HAULWAY;
const YAW = ERG_HAUL_YAW;
const WOOD = { color: 0x765843, color2: 0xae8662, surf: S.WOOD, ground: null, tint: .1 };
const IRON = { color: 0x4a473b, color2: 0x8c6f48, surf: S.METAL, ground: null };
const CORD = { color: 0xa18156, color2: 0xcbac74, surf: S.CLOTH, ground: null };
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = [0,1,0] as [number, number, number];
const FACE = [0,0,1] as [number, number, number];

/** The band and its tangs are the nails on the load line. The open centre
 * is the same point the Lash sees from every angle. */
function ironEye(b: Area['props'], x: number, y: number, z: number, radius: number) {
  const ring = new THREE.TorusGeometry(radius, .052, 5, 20);
  b.add(ring, M(x, y, z, .13, .09, -.08, [1, .93, 1]), { ...IRON, color:0x736050, color2:0xd2aa67 });
  ring.dispose();
  for (const s of [-1, 1]) {
    b.beam(x + s * .08, y + radius * .94, z, x + s * .13, y + radius + .35, z + .28, .095, IRON);
    b.cyl(x + s * .15, y + radius + .265, z + .19, .036, .041, .062, { ...IRON, seg: 7 });
  }
  b.beam(x - .046, y + radius * .85, z - .035, x - .12, y + radius + .15, z + .11, .031,
    { ...IRON, color: 0xb88c51, round: true });
}

function tail(b: Area['props'], x: number, y: number, z: number, scale: number, light = false) {
  const flag = sheetGeo(v(x,y,z), v(x+.8*scale,y-.1*scale,z-.09*scale),
    v(x+.55*scale,y-.44*scale,z-.18*scale), v(x,y-.57*scale,z+.05*scale), 6, 3,
    { sag: .095 * scale, scallop: .083 * scale, stripes: light ? [0xdbccad, 0x637575, 4] : [0xa06b45, 0xf5d395, 3] });
  b.add(flag,null,{ surf: S.CLOTH, ground: null, double: true, sway: t => (t-x)*.34 });
  flag.dispose();
  b.beam(x-.02,y-.035,z,x+.40*scale,y-.086*scale,z-.04*scale,.015,{ ...CORD, round:true });
}

/** Bedded timber fork, bright linen and ring silhouetted above each lip. */
function surveyRing(A: Area, station: typeof shelf | typeof crest, yaw: number) {
  const b = A.props;
  const h = A.h(station.x, station.z);
  const { x, z, lift } = station;
  const seed = station === shelf ? 1289 : 2511;
  b.frame(x, h, z, yaw, () => {
    for (const s of [-1, 1]) {
      const zx = x + s * Math.cos(yaw) * .63 + .34 * Math.sin(yaw);
      const zz = z - s * Math.sin(yaw) * .63 + .34 * Math.cos(yaw);
      const ground = A.h(zx, zz) - h;
      const bed = { color:0x96795f, ground:ground+h };
      wreckStone(b,s*.63,ground-.14,.34,.52,.37,.94,seed+s*58,bed);
      wreckStone(b,s*.72,ground+.09,.40,.34,.22,.90,seed+s*83,bed);
      plank(b,[s*.64,ground-.22,.36],[s*.47,lift+.53,.21],FACE,.19,.17,0x6c4a33,seed+s*61,.035);
      plank(b,[s*.66,ground+.14,.62],[s*.47,lift+.15,.25],FACE,.13,.101,0x875c3d,seed+s*92,.025);
      for(let i=0; i<5; i++) b.beam(s*.47-.12, lift+.29+i*.035, .11, s*.47+.115, lift+.32+i*.035, .095,
        .032, { ...CORD, round: true });
    }
    plank(b,[-.69,lift+.40,.24],[.64,lift+.43,.19],UP,.22,.19,0x78573d,seed+61,.077);
    b.beam(-.52,.17,.39,.49,lift*.73,.25,.105,WOOD);
    b.beam(.51,.09,.37,-.47,lift*.73,.27,.105,WOOD);
    b.beam(-.48, lift+.38, .26, -.35, lift+.94, .44, .065, WOOD);
    b.beam(-.36, lift+.91, .42, .41, lift+.91, .29, .052, WOOD);
    tail(b, -.34, lift+.91, .39, station === shelf ? 1.24 : .94);
    ironEye(b, 0, lift, 0, .255);
  });
  const grip = G.grapplePoints?.add(x, h + lift, z, 'stage', station.id);
  if (grip) grip.popUp = station.pop;
}

function edgeMarker(A: Area, x: number, z: number, seed: number, high: boolean) {
  const b = A.props, h = A.h(x, z);
  const bed = { color:high?0x997e67:0xb39877, ground:h };
  wreckStone(b,x,h-.16,z,.53,.39,.93,8196+seed*361,bed);
  wreckStone(b,x+.08,h+.159,z-.036,.36,.25,.81,8206+seed*361,bed);
  wreckStone(b,x+.12,h+.354,z-.068,.24,.139,.88,8266+seed*361,bed);
  b.frame(x, h, z, -.95 + seed*.21, () => {
    b.beam(.055,.02,0,-.045,1.22,0,.065,{ ...WOOD, round:true });
    tail(b, -.035, 1.08, 0, .68, high);
  });
}

function workTally(A: Area) {
  const b = A.props, y = A.h(tally.x, tally.z);
  b.frame(tally.x, y, tally.z, -.73, () => {
    const bed = { color:0x91725c, ground:y };
    wreckStone(b,-.14,-.31,-.072,.48,.48,.90,9344,bed);
    wreckStone(b,.34,-.22,.02,.57,.54,.81,9537,bed);
    wreckStone(b,.16,.08,-.057,.42,.40,.91,9642,bed);
    plank(b,[-.32,.16,.13],[-.28,.97,.13],FACE,.107,.093,0x78583e,5992,.07);
    plank(b,[.31,.19,.168],[.33,1.03,.120],FACE,.113,.105,0x684931,5985,.05);
    plank(b,[-.46,.669,.181],[.459,.710,.207],FACE,.45,.093,0x977052,5991,.093);
    b.box(.013,.514,.261,.737,.337,.017,{ ...IRON,color:0x9b7652,color2:0xcd9a5c,rz:.047 });
    b.beam(-.349,.531,.271,.376,.559,.277,.021,IRON);
    b.beam(-.367,.830,.269,.359,.859,.285,.017,IRON);
    for (let group=0; group<3; group++) {
      const x = -.263 + group*.184, y = .614 + group*.011;
      for (let i=0; i<(group===2?2:4); i++)
        b.beam(x + i*.027,y,.279,x + i*.027 + .012,y+.144,.282,.012,{ ...IRON,color:0x634735 });
      if (group<2) b.beam(x-.009,y+.035,.286,x+.135,y+.098,.288,.013,{ ...IRON,color:0x573e2d });
    }
    for (const s of [-1,1]) b.cyl(.012+s*.353,.574+s*.018,.277,.026,.033,.039,{ ...IRON,seg:7,rx:Math.PI*.5 });
    b.beam(.31,.98,.1,.38,1.38,.144,.039,{ ...WOOD,round:true });
    tail(b,.38,1.36,.12,.44,true);
  });
}

export function buildErgHaulway(parent: THREE.Object3D): void {
  const A = new Area('Erg haulway', 819, DUST.sand);
  const b = A.props;
  const h = A.h(deck.x, deck.z) + deck.lift;
  const { halfSpan, halfDepth } = deck;
  const fx = Math.sin(YAW), fz = Math.cos(YAW);
  const dx = Math.cos(YAW), dz = -Math.sin(YAW);
  surveyRing(A, shelf, Math.atan2(foot.x-shelf.x,foot.z-shelf.z));
  surveyRing(A, crest, Math.atan2(deck.x-crest.x,deck.z-crest.z) + .15);
  b.frame(deck.x, h, deck.z, YAW, () => {
    for (let i=-4; i<=4; i++) {
      const x = i*.335, end = halfDepth - (i*i%4)*.035;
      const split = -.23 + .41*Math.sin(i*1.8);
      const color = i===1 || i===2 ? 0x9a744f : [0x684b39,0x7d5b43,0x89674d][(i+6)%3];
      plank(b,[x,-.092,-end-.026],[x-.009,-.092,split-.013],UP,.323,.189,color,8401+i*19,.014);
      plank(b,[x-.009,-.092,split+.008],[x+.01,-.092,end],UP,.322,.184,color,8701+i*23,i===-4?.085:.021);
      for (const end of [-1.48,1.68]) b.cyl(i*.335, .004, end, .022, .025, .021, { ...IRON, seg: 6 });
    }
    for(const [i,z] of [-1.92,-.06,1.82].entries())
      plank(b,[-1.74,-.35,z],[1.73,-.31,z],UP,.277,.315,0x694a36,6711+i*615,.053);
    for(const s of [-1,1]) {
      const side = s*1.26;
      const back = -.99, front = 1.83;
      const footing = (t: number) => A.h(deck.x+dx*side+fx*t,deck.z+dz*side+fz*t)-h;
      const base = footing(back), forwardBase = footing(front);
      wreckStone(b,side,base-.14,back,.49,.36,.95,12271+s*107,{ color:0x987b66, ground:base+h });
      wreckStone(b,side,forwardBase-.22,front,.42,.43,.89,13056+s*107,{ color:0x92735b, ground:forwardBase+h });
      plank(b,[side,base-.22,back],[side,-.27,back],FACE,.273,.23,0x5f4639,12111+s*107);
      plank(b,[side,forwardBase-.05,front],[side,-.28,front],FACE,.262,.232,0x624a3b,12021+s*107);
      plank(b,[side,base-.12,back],[side,-.34,1.72],[s,0,0],.198,.166,0x664934,12201+s*107);
      b.beam(side,-.30,-2.18,side+.04,.87,-2.18,.13,WOOD);
      b.beam(side,-.32,1.95,side-.02,1.31,1.96,.13,WOOD);
      const line = curve([[side,.83,-2.18],[side,.61,-.71],[side,.88,.73],[side-.02,1.19,1.96]],10);
      const cable = tubeGeo(line,()=>.034,6);
      b.add(cable,null,CORD);
      cable.dispose();
      for(let i=0; i<4; i++) b.box(side,-.49+i*.071,-1.91+Math.sin(i)*.03,.37,.062,.068,IRON);
    }
    plank(b,[-1.58,1.72,-transfer.back+.33],[1.51,1.69,-transfer.back+.31],UP,.207,.22,0x7f5c3f,9967,.06);
    b.beam(-1.31,.14,-1.67,-1.25,1.72,-.85,.16,WOOD);
    b.beam(1.33,.14,-1.56,1.26,1.71,-.85,.16,WOOD);
    ironEye(b,0,transfer.lift,-transfer.back,.32);
    b.beam(-.21,transfer.lift+.61,-transfer.back+.25,-.23,1.72,-transfer.back+.28,.093,IRON);
    b.beam(.20,transfer.lift+.58,-transfer.back+.27,.20,1.68,-transfer.back+.27,.093,IRON);
    tail(b, -1.24, 1.66, -.88, .91);
    lanternBody(b, 1.18, .71, 1.83, .77);
    const tornCable = tubeGeo(curve([[-1.54,.37,-1.77],[-1.54,-.15,-2.09],[-1.72,-.97,-2.22],[-1.7,-1.83,-2.29]],10),
      t => .037 - .022*t, 7);
    b.add(tornCable,null,CORD);
    tornCable.dispose();
    for (let i=0;i<4;i++) b.beam(-1.70,-1.78,-2.29,-1.83+i*.072,-1.96+i*.037,-2.32,.007,{ ...CORD, round:true });
    // Folded hauling sling on the inner beam, worn where the load sat.
    const sling = sheetGeo(v(-1.43,.61,.42),v(-.75,.15,.65),v(-.78,.11,1.62),v(-1.42,.54,1.91),
      6,5,{ sag:.17,scallop:.046,stripes:[0x9a7858,0xb38d65,4] });
    b.add(sling, null, { surf:S.CLOTH,ground:null,double:true,sway:.08 });
    sling.dispose();
    for (const x of [-1.21,-.93]) b.beam(x,.16,1.25,x+.08,.095,1.82,.07,{ ...WOOD,color:0xb79572 });
  });
  A.solid(deck.x, h - .12, deck.z, halfSpan, .12, halfDepth, YAW);
  const grip = G.grapplePoints?.add(deck.x - fx*transfer.back, h+transfer.lift, deck.z - fz*transfer.back, 'stage', transfer.id);
  if (grip) grip.popUp = transfer.pop;
  edgeMarker(A,foot.x-1.65,foot.z+.58,1,false);
  edgeMarker(A,foot.x+1.92,foot.z+.18,3,false);
  for (let i=0; i<slide.length; i++) edgeMarker(A,slide[i].x+1.9,slide[i].z-.43,i,true);
  workTally(A);
  A.finish(parent);
}
