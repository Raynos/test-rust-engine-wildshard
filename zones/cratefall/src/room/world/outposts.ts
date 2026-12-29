import * as THREE from 'three';
import { counterSeal, freightTurnouts } from './dispatch.ts';
import { relayHouse, signalRoom } from './dressing/arc-switchyard.ts';
import { benchmarkGallery, benchmarkGate, benchmarkWalk, datumStone, fieldTransit, levellingStaff } from './dressing/benchmark.ts';
import { backBurrow, BurrowLids } from './dressing/back-burrow.ts';
import { countedNest, tallyCounter, tallyLookout } from './dressing/tallyline.ts';
import { quenchTank } from './dressing/slag-cast-house.ts';
import { Rng, TAU } from '../core/util.ts';
import { OUTPOSTS, POSTS_OFF, TOWN_POST } from '../data/outposts.ts';
import type { OutpostDef } from '../data/outposts.ts';
import { FIELD_BY_ID, FIELD_QUESTS } from '../data/quests-field.ts';
import type { HumanLook } from '../entities/humanoid/types.ts';
import type { Game } from '../../cuts/types.ts';
import type { Geo } from '../gfx/geo.ts';
import { addGlow, addPool } from '../gfx/lighting.ts';
import { T } from '../gfx/textures.ts';
import { GUIDE_GIVERS, GUIDE_TARGETS } from '../../cuts/game.ts';
import { KEY_IDS } from '../../cuts/game.ts';
import { FOLK } from '../../cuts/game.ts';
import type { FolkDef } from '../../cuts/types.ts';
import { JobBoards } from '../../cuts/game.ts';
import { FieldRunner } from '../../cuts/game.ts';
import { Travel, arrival } from '../../cuts/game.ts';
import { Ctx, capacitorBank, drum, ingots, ladleCar, palletStack, pipeRack, rangePole, rivetPile, sandbags, tarpPile, tripod } from './dressing/kit.ts';
import { FLORA_KEEPOUT } from './flora.ts';
import { PAL, inTown } from './layout.ts';
import { anvil, bench, cloth, crate, crateStack, lanternBody, marketStall, pixelText, Raw } from './props.ts';
import { ASHLAR, BRASS, CHALK, IRON, OAK, VERDIGRIS, sheave } from './west/millwork.ts';
import type { NpcSpot } from './town.ts';

/**
 * Field outposts (data/outposts.ts): a small camp per band built from the world kit, with a lattice
 * signal mast in the band's colour you can pick out from 100 m, a quest giver at a table, a supply
 * stall and its keeper, the band's job board, a bench, sandbag walls and lamps. Everything static
 * goes into the world chunks (no draw calls of its own); the two people are ordinary town-style NPCs
 * (rig near, one baked mesh far, gone past 70 m). The quest props the field jobs need (burrows,
 * survey stakes, the crucible, the manifold...) are built here too.
 *
 * start() wires the camp up: the people, the prompts, map markers, the safe ring, the signal-post
 * net (systems/travel.ts), the field quests' runner and the job boards.
 */

const DARK = 0x2a2e35;
const C = (o: { yaw: number }) => [Math.cos(o.yaw), Math.sin(o.yaw)] as const;
/** local (lx, lz) of a camp to world */
function wp(o: { x: number; z: number; yaw: number }, lx: number, lz: number): [number, number] {
  const [c, s] = C(o); return [o.x + lx * c + lz * s, o.z - lx * s + lz * c];
}

// ------------------------------------------------------------------ the kit pieces of a camp
const tone = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();
type P3 = [number, number, number];
/** A straight rod or cable between two points. */
function rod(g: Geo, a: P3, b: P3, r: number, color: number, layer: number = T.METAL) {
  g.tube([a, b], r, 4, { curve: false, div: 1, color, layer, col: 'none' });
}
/** Guild signal posts share a stone foot and an oil lantern. The head carries
 * the apparatus of the local trade. Guy lines and pennants meet the same pegs at every post. */
function signalMast(g: Geo, H: number, color: number, band = 0): number {
  const dyed = new THREE.Color(color).lerp(new THREE.Color(OAK), 0.52).getHex();
  const foot = 3.1, head = H - 2.3;
  if (band === 3) benchmarkGallery(g,foot,head);
  if (band === 6) {
    g.push().scale(.72,1,.90);
    signalRoom(g);
    g.pop();
  }
  else for (const [y, height, base, crown, color] of [
    [0,.38,1.13,1.13,0x8e887a],[.38,.76,1,.93,ASHLAR],[1.14,.76,.94,.86,0xa59b86],
    [1.90,.76,.87,.78,ASHLAR],[2.66,.15,.84,.90,0x847866],[2.81,.29,.90,.9,0xc1b495],
  ]) {
    // Wrap each ashlar course continuously. World projection would switch
    // axes halfway across a facet and smear the stone above the instrument.
    const start = g.uv.length/2;
    g.cylUp(crown,base,height,8,{at:[0,y,0],color,layer:T.FREESTONE,uv:'fit',grad:.89,col:'none'});
    for(let v=start;v<g.uv.length/2;v++) {
      if (Math.abs(g.nor[v*3+1])>.8) continue;
      g.uv[v*2] *= 4;
      g.uv[v*2+1] = (y+height*g.uv[v*2+1])*.72;
    }
  }
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2+Math.PI/4, point=(r:number,y:number):P3=>[r*Math.cos(a),y,r*Math.sin(a)];
    rod(g,point(0.86,foot),point(0.34,head),0.16,OAK,T.TIMBER);
    const next=a+Math.PI/2;
    for(let j=0;j<3;j++){
      const t=j/3, u=(j+1)/3, r0=0.86-0.52*t, r1=0.86-0.52*u, y=foot+(head-foot)*t;
      rod(g,point(r0,y),[r1*Math.cos(next),foot+(head-foot)*u,r1*Math.sin(next)],0.068,IRON);
      rod(g,point(r0,y),[r0*Math.cos(next),y,r0*Math.sin(next)],0.075,IRON);
    }
  }
  g.box(0.48,H-head+1,0.48,{at:[0,(head+H)/2,0],color:OAK,layer:T.TIMBER,col:'none'});
  if(band<3){
    // Semaphore paddles with a pale end-bar and an iron counterweight.
    for(const side of [-1,1]) {
      const angle=side*(band===2?0.81:0.45);
      g.push().translate(0,head+0.28+side*0.28,side*0.19).rotateZ(angle);
      g.box(2.9,0.36,0.12,{at:[side*0.91,0,0],color:dyed,layer:T.PLANKS,col:'none'});
      g.box(0.18,0.37,0.14,{at:[side*2.08,0,0],color:CHALK,layer:T.PLANKS,col:'none'});
      g.cyl(0.30,0.30,0.16,10,{at:[-side*0.56,0,0],rot:[Math.PI/2,0,0],color:IRON,layer:T.METAL,col:'none'});
      g.pop();
    }
  } else if(band===3){
    for(const yaw of [0,Math.PI/2]) g.torus(1.48,0.075,5,24,{at:[0,head+0.8,0],rot:[0,yaw,0],color:BRASS,layer:T.BRASS,col:'none'});
    rod(g,[-1.72,head+0.32,0],[1.72,head+1.28,0],0.09,IRON);
  } else if(band===4){
    for(let i=0;i<4;i++)g.cyl(0.76,1.26,0.28,8,{at:[0,head+0.15+i*0.43,0],color:i%2?VERDIGRIS:IRON,layer:T.METAL,col:'none'});
  } else if(band===5){
    rod(g,[-1.7,head+1.23,0],[1.7,head+1.23,0],0.15,OAK,T.TIMBER);
    for(const s of [-1,1]){
      rod(g,[0,head-0.8,0],[s*1.62,head+1.2,0],0.13,OAK,T.TIMBER);
      g.at(s*1.35,head+1.18,0.13,0,()=>sheave(g,0.48));
      rod(g,[s*1.69,head+1.18,0.13],[s*1.69,head-1.1,0.13],0.035,IRON);
    }
  } else {
    g.box(3.62,0.22,0.26,{at:[0,head,0],color:IRON,layer:T.METAL,col:'none'});
    for(const s of [-1,1])for(let j=0;j<5;j++)g.cyl(0.13,0.38,0.24,10,{at:[s*1.51,head+0.19+j*0.23,0],color:j===4?BRASS:CHALK,layer:j===4?T.BRASS:T.TILE,col:'none'});
  }
  for(const [y,ht,r0,r1] of [[H-0.5,0.54,0.43,0.90],[H+0.04,0.22,0.90,0.80],[H+0.26,1.27,0.65,0.65],[H+1.53,0.18,0.88,0.92],[H+1.71,0.90,0.92,0.12]]){
    const glass=y===H+0.26;
    g.cylUp(r1,r0,ht,8,{at:[0,y,0],color:glass?0xe2bb79:VERDIGRIS,layer:glass?T.TILE:T.METAL,emit:glass?0.64:0,col:'none'});
  }
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    rod(g,[0.65*Math.cos(a),H+0.25,0.65*Math.sin(a)],[0.65*Math.cos(a),H+1.54,0.65*Math.sin(a)],0.044,IRON);
  }
  g.cylUp(0.036,0.09,1.9,8,{at:[0,H+2.56,0],color:BRASS,layer:T.METAL,col:'none'});
  g.colCyl(1.1,3,{at:[0,1.5,0]});
  return H+0.91;
}
/** Dispatch telegraph. Use matte enamel behind the dial. Brushed metal
 * at this angle caught the sun in every rivet and obscured the needle. */
function terminal(g: Geo, color: number) {
  const flat={layer:T.FLAT,col:'none' as const};
  g.box(.78,1.02,.55,{at:[0,.51,0],color:OAK,layer:T.TIMBER,col:'none'});
  for(const y of [.16,.9])g.box(.82,.075,.59,{...flat,at:[0,y,0],color:IRON});
  g.push().translate(0,1.18,0).rotateX(-.5);
  g.box(.94,.62,.17,{...flat,color:0x252e2c,bevel:.026});
  g.box(.88,.56,.04,{...flat,at:[0,0,.09],color:BRASS});
  g.box(.83,.51,.03,{...flat,at:[0,0,.117],color:0x27413f});
  const dial=(x:number,y:number,z:number,r:number,tint:number,emit=0) =>
    g.cyl(r,r,.04,r>.1?16:10,{...flat,at:[x,y,z],rot:[Math.PI/2,0,0],color:tint,emit});
  dial(-.17,0,.146,.205,BRASS);
  dial(-.17,0,.16,.171,CHALK);
  for(const a of [-1,0,1])g.box(.019,.043,.012,{...flat,at:[-.17+.132*Math.sin(a),.132*Math.cos(a),.182],rot:[0,0,-a],color:DARK});
  g.box(.022,.14,.016,{...flat,at:[-.149,.04,.193],rot:[0,0,-.5],color:0x632a23});
  dial(-.17,0,.192,.029,IRON);
  dial(.196,.09,.146,.106,BRASS);
  dial(.196,.09,.164,.074,color,.58);
  g.box(.24,.058,.045,{...flat,at:[.2,-.107,.145],color:DARK});
  g.box(.13,.062,.09,{...flat,at:[.245,-.107,.203],rot:[0,-.22,.2],color:BRASS});
  g.pop();
  g.colBox(0.8,1.2,0.55,{at:[0,0.6,0]});
}
/** A notice board on two posts under a little roof, its header in the band's colour, papers pinned up. */
function board(g: Geo, color: number, r: Rng) {
  for (const s of [-1, 1]) g.box(0.12, 2.5, 0.12, { at: [s * 0.95, 1.25, 0], color: PAL.woodDark, layer: T.PLANKS, col: 'none', grad: 0.7 });
  g.box(2.0, 1.15, 0.08, { at: [0, 1.45, 0], color: 0xa9753f, layer: T.PLANKS, uvScale: 1, col: 'none' });
  g.box(2.1, 0.22, 0.1, { at: [0, 2.14, 0.01], color, emit: 0.35, layer: T.FLAT, col: 'none' });
  g.box(2.3, 0.06, 0.6, { at: [0, 2.42, 0.08], rot: [0.25, 0, 0], color: PAL.rust, layer: T.ROOF, col: 'none' });
  for (let i = 0; i < 5; i++) g.box(0.34 + r.range(0, 0.1), 0.42 + r.range(0, 0.12), 0.02, { at: [-0.7 + i * 0.35, 1.45 + (i % 2 ? 0.18 : -0.12), 0.05], rot: [0, 0, r.range(-0.12, 0.12)], color: i === 2 ? 0xfff1c8 : 0xf3e3c8, layer: T.FLAT, col: 'none' });
  g.colBox(2.1, 2.4, 0.3, { at: [0, 1.2, 0] });
}
/** The giver's table: a trestle with ledgers, a lamp, a crate seat behind. */
function giverTable(g: Geo, color: number) {
  // a plank top on two trestles
  g.box(1.9, 0.08, 0.8, { at: [0, 0.9, 0], color: 0xb98548, layer: T.PLANKS, uvScale: 1, col: 'none' });
  for (const s of [-1, 1]) for (const k of [-1, 1]) g.box(0.08, 0.95, 0.08, { at: [s * 0.75, 0.45, k * 0.22], rot: [k * 0.28, 0, 0], color: 0x9a6a3c, layer: T.PLANKS, col: 'none' });
  for (const s of [-1, 1]) g.box(0.06, 0.06, 0.5, { at: [s * 0.75, 0.3, 0], color: 0x9a6a3c, layer: T.PLANKS, col: 'none' });
  g.box(0.42, 0.06, 0.32, { at: [-0.4, 0.98, 0.05], rot: [0, 0.2, 0], color: 0xf3e3c8, layer: T.FLAT, col: 'none' });
  g.box(0.3, 0.08, 0.22, { at: [0.2, 0.99, -0.1], rot: [0, -0.3, 0], color: 0x6e4a2a, layer: T.PLANKS, col: 'none' });
  g.cyl(0.09, 0.11, 0.3, 6, { at: [0.72, 1.1, 0.1], color, emit: 1.4, col: 'none' });
  g.cyl(0.13, 0.13, 0.04, 6, { at: [0.72, 1.27, 0.1], color: DARK, col: 'none' });
  g.colBox(1.9, 1, 0.8, { at: [0, 0.5, 0] });
}
/** A camp lamp: an iron pole with an arm and a caged lantern in the band's colour. */
function campLamp(g: Geo, color: number) {
  g.cylUp(0.06, 0.09, 3.1, 6, { color: PAL.slate, layer: T.METAL, col: 'none', grad: 0.8 });
  g.box(0.62, 0.05, 0.05, { at: [0.28, 3.05, 0], color: PAL.slate, col: 'none' });
  lanternBody(g, 0.52, 2.98, 0, color);
  g.colCyl(0.15, 3, { at: [0, 1.5, 0] });
}
/** Band flavour: what this camp keeps stacked round its back wall. */
function flavour(g: Geo, band: number, r: Rng) {
  if (band === 1) palletStack(g, r, 3);
  else if (band === 2) { drum(g, PAL.teal, { x: -0.5 }); drum(g, PAL.orange, { x: 0.3, z: 0.4 }); drum(g, PAL.teal, { x: 0.9, lying: true }); g.at(-1.8, 0, 0, 0.2, () => palletStack(g, r, 2)); }
  else if (band === 3) { g.at(0, 0, 0, 0, () => rangePole(g, 2.4, PAL.orange)); g.at(0.6, 0, 0.3, 0, () => rangePole(g, 2.0, PAL.white)); g.at(-1.2, 0, 0, 0.3, () => tripod(g, PAL.orange)); }
  else if (band === 4) { ingots(g, r, 3); g.at(1.4, 0, 0.2, 0, () => drum(g, 0x7a4a30)); }
  else if (band === 5) { rivetPile(g, r, 1); g.cyl(0.7, 0.7, 0.8, 12, { at: [1.6, 0.7, 0], rot: [Math.PI / 2, 0, 0], color: PAL.woodDark, layer: T.PLANKS, col: true }); g.cyl(0.45, 0.45, 0.82, 10, { at: [1.6, 0.7, 0], rot: [Math.PI / 2, 0, 0], color: 0x2b2f36, layer: T.RUBBER, col: 'none' }); }
  else { capacitorBank(g, 3); }
}

/** A yard light: a timber pole with a cross-arm and two lamp heads turned on the yard. */
function yardLight(g: Geo, h: number) {
  g.cylUp(0.09, 0.13, h, 6, { color: PAL.wood, layer: T.BARK, uvScale: 0.8, col: 'none', grad: 0.75 });
  g.box(1.5, 0.1, 0.1, { at: [0, h - 0.15, 0], color: PAL.woodDark, layer: T.PLANKS, col: 'none' });
  for (const sx of [-0.55, 0.55]) {
    g.box(0.46, 0.32, 0.24, { at: [sx, h - 0.3, 0.12], rot: [0.5, 0, 0], color: PAL.slate, layer: T.METAL, col: 'none' });
    g.box(0.38, 0.24, 0.04, { at: [sx, h - 0.36, 0.24], rot: [0.5, 0, 0], color: 0xfff0c8, emit: 2.4, col: 'none' });
  }
  g.colCyl(0.2, h, { at: [0, h / 2, 0] });
}
/** The camp fire: an iron bowl on three legs, coals and a few tongues of flame (it lights the ground through the lamp bake). */
function brazier(g: Geo) {
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.3; g.box(0.06, 0.66, 0.06, { at: [Math.cos(a) * 0.3, 0.32, Math.sin(a) * 0.3], rot: [Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22], color: 0x4a4038, layer: T.METAL, col: 'none' }); }
  g.cyl(0.5, 0.3, 0.36, 8, { at: [0, 0.78, 0], color: 0x5a4438, layer: T.METAL, uvScale: 0.6, col: 'none', grad: 0.7 });
  g.cyl(0.42, 0.42, 0.05, 8, { at: [0, 0.95, 0], color: 0xff7a1a, emit: 2.6, col: 'none' });
  for (const [x, z, h, c] of [[0.1, 0.05, 0.42, 0xffb347], [-0.14, 0.1, 0.3, 0xff8a2a], [0.02, -0.16, 0.34, 0xffa53a]] as const) g.cone(0.11, h, 4, { at: [x, 0.97 + h / 2, z], color: c, emit: 3.2, col: 'none' });
  g.colCyl(0.5, 1, { at: [0, 0.5, 0] });
}
/** Where the camp sleeps: a tarp pitched off two poles against the back wall, two bedrolls laid out under it and one still rolled. */
function leanTo(g: Geo, color: number) {
  const W = 3.2, tarp = new THREE.Color(color).lerp(new THREE.Color(0x978666), 0.78).getHex();
  for (const sx of [-1, 1]) {
    g.box(0.08, 1.85, 0.08, { at: [sx * W / 2, 0.92, 1.0], color: PAL.wood, layer: T.PLANKS, col: 'none' });
    g.box(0.08, 0.7, 0.08, { at: [sx * W / 2, 0.35, -1.0], color: PAL.wood, layer: T.PLANKS, col: 'none' });
    rod(g, [sx * W / 2, 1.85, 1.0], [sx * (W / 2 + 0.9), 0, 1.9], 0.015, 0xd9c8a2, T.CANVAS);
  }
  // Stitched canvas sags between the two end poles; the ridgeline carries the load.
  const raw = new Raw(g).mat(tarp, T.CANVAS);
  const clothPoint = (i:number, j:number):P3 => {
    const t = i/8, v = j/3, sag = Math.sin(Math.PI*t);
    return [(t-0.5)*(W+0.28),0.72+1.17*v-sag*(0.13+0.18*Math.sin(Math.PI*v)), -1.03+2.13*v];
  };
  for(let i=0;i<8;i++)for(let j=0;j<3;j++){
    raw.mat(i===3?0xb3a280:tarp,T.CANVAS);
    const a=clothPoint(i,j), b=clothPoint(i,j+1), c=clothPoint(i+1,j+1), d=clothPoint(i+1,j);
    raw.flatQuad(a,b,c,d,0.70); raw.flatQuad(d,c,b,a,0.70,0.69);
  }
  rod(g,[-W/2,1.85,1],[W/2,1.85,1],0.042,OAK,T.TIMBER);
  for (const [x, c] of [[-0.85, 0x6f7f52], [0.3, 0x4f6f8a]] as const) {
    g.box(0.72, 0.07, 1.8, { at: [x, 0.04, 0], color: 0xcbb98f, layer: T.CANVAS, uvScale: 1.6, col: 'none' });
    g.box(0.74, 0.07, 1.0, { at: [x, 0.09, 0.35], color: c, layer: T.CANVAS, uvScale: 1.2, col: 'none' });
    g.cyl(0.11, 0.11, 0.6, 6, { at: [x, 0.16, -0.72], rot: [0, 0, Math.PI / 2], color: PAL.cream, layer: T.CANVAS, col: 'none' });
  }
  g.cyl(0.2, 0.2, 0.72, 8, { at: [1.25, 0.2, -0.4], rot: [0, 0.3, Math.PI / 2], color: PAL.rust, layer: T.CANVAS, uvScale: 1.2, col: 'none' });
  g.colBox(W, 0.5, 1.6, { at: [0, 0.25, -0.2] });
}
/** A water butt with its lid off, a bucket and a ladle hooked on the rim. */
function waterButt(g: Geo) {
  g.cyl(0.46, 0.4, 1.05, 8, { at: [0, 0.52, 0], color: 0x4f7f9a, layer: T.METAL, uvScale: 0.6, col: 'none', grad: 0.8 });
  for (const y of [0.3, 0.8]) g.cyl(0.475, 0.455, 0.06, 8, { at: [0, y, 0], color: PAL.slate, col: 'none' });
  g.cyl(0.4, 0.4, 0.02, 8, { at: [0, 1.0, 0], color: 0x8fd6ea, emit: 0.15, col: 'none' });
  g.cyl(0.2, 0.15, 0.3, 6, { at: [0.7, 0.15, 0.2], color: PAL.slateLight, layer: T.METAL, col: 'none' });
  g.box(0.03, 0.4, 0.03, { at: [-0.42, 1.12, 0.1], rot: [0, 0, 0.25], color: PAL.wood, col: 'none' });
  g.colCyl(0.48, 1.05, { at: [0, 0.52, 0] });
}
/** A crate used as a table: a lantern, a mug, a hand of cards. */
function crateTable(g: Geo, color: number) {
  crate(g, 0.8);
  lanternBody(g, -0.18, 0.8, -0.12, color, 0.7);
  g.cyl(0.06, 0.05, 0.11, 6, { at: [0.2, 0.855, 0.12], color: PAL.cream, col: 'none' });
  g.box(0.2, 0.012, 0.14, { at: [0.12, 0.807, -0.2], rot: [0, 0.5, 0], color: 0xf3e3c8, col: 'none' });
  g.box(0.36, 0.3, 0.36, { at: [0.75, 0.15, 0.1], rot: [0, 0.3, 0], color: PAL.wood, layer: T.CRATE2, uv: 'fit', col: 'none' });
}
/**
 * What makes the camp its band's: the trade's own gear at the front of the yard.
 * The Fields have freight and tally boards, the Docks a crane's cast-offs, the Heights survey gear, the
 * Slagworks heat shields, Rivet Row plate and rivets, the Arc Field insulators.
 */
function feature(g: Geo, band: number, color: number) {
  if (band === 1) {
    // an A-frame tally board chalked in fives, a sack truck loaded for the road
    for (const k of [-1, 1]) g.box(1.1, 1.5, 0.05, { at: [0, 0.72, k * 0.28], rot: [k * -0.36, 0, 0], color: 0x4f6a5c, layer: T.FLAT, col: 'none', grad: 0.85 });
    g.box(1.16, 0.08, 0.12, { at: [0, 1.44, 0], color: PAL.wood, layer: T.PLANKS, col: 'none' });
    // Chalk and tray share the easel rake. The last line stops at four.
    g.push().translate(0,.72,.28).rotateX(-.36);
    for (const x of [-.505,.505]) g.box(.09,1.51,.09,{at:[x,0,0],color:OAK,layer:T.TIMBER});
    g.box(1.08,.06,.15,{at:[0,-.5,.06],color:OAK,layer:T.TIMBER});
    g.box(.14,.025,.025,{at:[.23,-.458,.092],color:CHALK});
    for (let row=0; row<3; row++) {
      const x = -.19+(row%2)*.3, y = .44-row*.32;
      for (let i=0; i<4; i++) g.box(.03,.2,.012,{at:[x+(i-1.5)*.1,y,.03],color:CHALK,emit:.2});
      if (row<2) g.box(.4,.025,.012,{at:[x,y,.035],rot:[0,0,.5],color:CHALK,emit:.2});
    }
    g.pop();
    g.colBox(1.1, 1.4, 0.7, { at: [0, 0.7, 0] });
    g.at(1.7, 0, 0.3, -0.4, () => {
      // Toe plate, axle and both stiles meet just behind the sacks.
      for (const s of [-1,1]) {
        g.box(.048,1.3,.052,{at:[s*.2,.66,-.12],rot:[-.20,0,0],color:PAL.red,layer:T.METAL});
        g.box(.065,.18,.069,{at:[s*.2,1.22,-.233],rot:[-.20,0,0],color:IRON,layer:T.RUBBER});
        g.cyl(.133,.133,.083,10,{at:[s*.286,.13,-.012],rot:[0,0,Math.PI/2],color:PAL.slateDeep,layer:T.RUBBER});
        g.cyl(.072,.072,.026,8,{at:[s*.33,.13,-.012],rot:[0,0,Math.PI/2],color:BRASS,layer:T.BRASS});
      }
      g.box(.44,.057,.04,{at:[0,.98,-.185],color:PAL.red,layer:T.METAL});
      g.box(.5,.055,.061,{at:[0,.13,-.012],color:IRON,layer:T.METAL});
      g.box(.5,.044,.40,{at:[0,.068,.18],color:PAL.slate,layer:T.METAL});
      g.ico(0.34, 0, { at: [0, 0.3, 0.18], scale: [1, 0.6, 0.8], color: 0xd9c8a2, layer: T.CANVAS, uvScale: 1.5, col: 'none' });
      g.ico(0.32, 0, { at: [0.02, 0.62, 0.14], scale: [1, 0.6, 0.8], color: 0xcbb98f, layer: T.CANVAS, uvScale: 1.5, col: 'none' });
    });
  } else if (band === 2) {
    // a crane's cast-offs: its hook block, a coil of hoist cable, a length of jib laid on blocks to sit on
    g.box(0.7, 0.95, 0.36, { at: [0, 0.5, 0], rot: [0, 0, 0.12], color: PAL.yellow, layer: T.STRIPE, uvScale: 0.7, col: 'none', grad: 0.8 });
    g.cyl(0.26, 0.26, 0.4, 8, { at: [0.02, 0.78, 0], rot: [Math.PI / 2, 0, 0], color: PAL.slate, layer: T.METAL, col: 'none' });
    g.torus(0.26, 0.07, 5, 8, { at: [-0.1, 0.08, 0.5], rot: [Math.PI / 2, 0, 0], arc: Math.PI * 1.4, color: PAL.slateLight, layer: T.METAL, col: 'none' });
    for (const [y, R] of [[0.1, 0.62], [0.27, 0.56]] as const) g.torus(R, 0.09, 5, 10, { at: [1.5, y, 0.5], rot: [Math.PI / 2, 0, 0], color: 0x6a727c, layer: T.METAL, col: 'none' });
    g.at(-0.4, 0, 2.0, 0.25, () => {
      for (const y of [0.3, 0.8]) for (const z of [-0.25, 0.25]) g.box(4.2, 0.1, 0.1, { at: [0, y, z], color: PAL.yellow, layer: T.METAL, col: 'none', grad: 0.9 });
      for (let i = 0; i < 6; i++) { const x0 = -2.1 + i * 0.7, hi = i % 2; rod(g, [x0, hi ? 0.8 : 0.3, 0.25], [x0 + 0.7, hi ? 0.3 : 0.8, 0.25], 0.03, PAL.yellow); }
      for (const x of [-1.6, 1.6]) g.box(0.4, 0.25, 0.8, { at: [x, 0.125, 0], color: PAL.woodDark, layer: T.PLANKS, col: 'none' });
      g.colBox(4.2, 0.9, 0.6, { at: [0, 0.45, 0] });
    });
    g.colBox(0.8, 1, 0.5, { at: [0, 0.5, 0] });
  } else if (band === 3) {
    // the benchmark the camp is named for, a plane table with the sheet pinned out, a levelling staff
    g.box(0.5, 1.15, 0.5, { at: [0, 0.57, 0], color: PAL.concrete, layer: T.CONCRETE, uvScale: 0.5, col: 'none', grad: 0.75 });
    g.cone(0.36, 0.3, 4, { at: [0, 1.3, 0], rot: [0, Math.PI / 4, 0], color: PAL.concrete, layer: T.CONCRETE, col: 'none' });
    g.box(0.52, 0.14, 0.52, { at: [0, 0.82, 0], color, emit: 0.3, col: 'none' });
    g.cyl(0.1, 0.1, 0.03, 8, { at: [0, 0.5, 0.26], rot: [Math.PI / 2, 0, 0], color: 0xc9973a, layer: T.BRASS, col: 'none' });
    g.colBox(0.5, 1.4, 0.5, { at: [0, 0.7, 0] });
    g.at(1.7, 0, 0.4, 0.5, () => {
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; g.box(0.05, 1.1, 0.05, { at: [Math.cos(a) * 0.26, 0.52, Math.sin(a) * 0.26], rot: [Math.sin(a) * -0.42, 0, Math.cos(a) * 0.42], color: 0xc49052, layer: T.PLANKS, col: 'none' }); }
      g.box(0.9, 0.04, 0.7, { at: [0, 1.06, 0], color: PAL.woodLight, layer: T.PLANKS, col: 'none' });
      g.box(0.76, 0.01, 0.56, { at: [0, 1.085, 0], color: 0xf3e3c8, col: 'none' });
      g.box(0.5, 0.012, 0.012, { at: [0.05, 1.095, 0.05], rot: [0, 0.4, 0], color: PAL.red, col: 'none' });
      g.box(0.4, 0.05, 0.05, { at: [-0.1, 1.12, -0.1], rot: [0, -0.5, 0], color: 0xc9973a, layer: T.BRASS, col: 'none' });
      g.colCyl(0.4, 1.1, { at: [0, 0.55, 0] });
    });
    for (let i = 0; i < 5; i++) g.box(0.09, 0.56, 0.03, { at: [-0.9, 0.28 + i * 0.56, 0.1 - i * 0.06], rot: [-0.1, 0, 0], color: i % 2 ? PAL.red : PAL.white, col: 'none' });
  } else if (band === 5) {
    // plate and rivets: two hull plates racked for the line, an anvil, a keg of rivets with a hot one on top
    for (const k of [0, 1]) g.at(k * 0.5 - 0.3, 0, k * -0.45, 0, () => {
      g.box(2.2, 2.0, 0.09, { at: [0, 1.05, 0], rot: [-0.2, 0, 0], color: k ? 0x6e8296 : 0x7a8794, layer: T.PLATE, uvScale: 0.5, col: 'none', grad: 0.7 });
      for (let i = 0; i < 6; i++) for (const y of [0.3, 1.8]) g.box(0.07, 0.07, 0.04, { at: [-0.95 + i * 0.38, y, 0.06 - (y - 1.05) * 0.2], color: 0xc9d2da, layer: T.METAL, col: 'none' });
    });
    for (const sx of [-1.2, 1.3]) g.box(0.1, 1.5, 1.1, { at: [sx, 0.75, -0.5], color: PAL.woodDark, layer: T.PLANKS, col: 'none' });
    g.colBox(2.6, 2, 1.1, { at: [0, 1, -0.4] });
    g.at(1.2, 0, 1.4, 0.4, () => anvil(g));
    g.at(-0.9, 0, 1.3, 0, () => { g.cyl(0.32, 0.28, 0.6, 8, { at: [0, 0.3, 0], color: PAL.wood, layer: T.PLANKS, uvScale: 0.9, col: 'none' }); g.cyl(0.27, 0.27, 0.04, 8, { at: [0, 0.6, 0], color: 0x8a939e, layer: T.METAL, col: 'none' }); g.box(0.07, 0.07, 0.16, { at: [0.05, 0.65, 0], rot: [0.2, 0.5, 0], color: 0xff8a3a, emit: 1.8, col: 'none' }); g.colCyl(0.32, 0.6, { at: [0, 0.3, 0] }); });
  } else {
    // insulators: three porcelain stacks on a rack, each with a live cap, and a spare string laid by
    for (const sx of [-1, 1]) g.box(0.1, 0.5, 0.9, { at: [sx * 1.15, 0.25, 0], color: PAL.woodDark, layer: T.PLANKS, col: 'none' });
    g.box(2.5, 0.08, 0.9, { at: [0, 0.54, 0], color: PAL.wood, layer: T.PLANKS, col: 'none' });
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 0.8;
      g.cyl(0.07, 0.07, 1.0, 6, { at: [x, 1.08, 0], color: PAL.slate, layer: T.METAL, col: 'none' });
      for (let d = 0; d < 4; d++) g.cyl(0.12, 0.26, 0.11, 8, { at: [x, 0.72 + d * 0.22, 0], color: d % 2 ? 0xe9eef2 : 0xcfe6ee, layer: T.TILE, uvScale: 0.5, col: 'none' });
      g.cyl(0.11, 0.11, 0.08, 6, { at: [x, 1.62, 0], color, emit: 2.2, col: 'none' });
    }
    g.colBox(2.5, 1.6, 0.9, { at: [0, 0.8, 0] });
    for (let d = 0; d < 5; d++) g.cyl(0.2, 0.1, 0.1, 6, { at: [-0.6 + d * 0.3, 0.2, 1.1], rot: [0, 0.2, Math.PI / 2], color: 0xe9eef2, layer: T.TILE, uvScale: 0.5, col: 'none' });
  }
}

// ------------------------------------------------------------------ build (static)
const OFF = POSTS_OFF;

export function build(game: Game) {
  if (OFF) return;
  const ctx: Ctx = ((game as unknown as { dressing?: { ctx?: Ctx } }).dressing?.ctx) ?? new Ctx(game);
  const lamps = ((game as unknown as { dressing?: { info?: { lamps: Array<{ x: number; y: number; z: number; color: number }> } } }).dressing?.info?.lamps) ?? null;
  const t0 = ctx.info.tris;
  const tris: Record<string, number> = {};
  for (const o of OUTPOSTS) {
    const r = new Rng(9100 + o.band * 77), before = ctx.info.tris;
    const put = (lx: number, lz: number, ly: number, f: (g: Geo) => void, dy = 0) => { const [x, z] = wp(o, lx, lz); ctx.put(x, z, o.yaw + ly, f, dy); };
    FLORA_KEEPOUT.push([o.x, o.z, 11]);
    // the yard: gravel worn into the grass
    ctx.paint(o.x, o.z, 11, { grass: 0.1, color: 0x8f8778, k: 0.45, gravel: 0.8, dirt: 0.4 });
    // the mast on its own levelled footing, so it stands plumb on any slope
    const [mx, mz] = wp(o, -4.2, -2.8);
    let lampY = 0;
    const H = 13;
    const deck = ctx.plinth(mx, mz, o.yaw, 2.4, 2.4, (g) => { lampY = signalMast(g, H, o.color, o.band); }, { lift: 0.05, color: 0x978b78, layer: T.FREESTONE });
    const top = deck + lampY;
    // three guy lines off the back and the side, clear of the yard, each to a concrete deadman
    for (const a of [2.36, 3.93, 5.5]) {
      const R = 6.2, [ax, az] = wp(o, -4.2 + Math.cos(a) * R, -2.8 + Math.sin(a) * R), ay = ctx.h(ax, az);
      const ex = -Math.cos(a) * R * 0.96, ey = deck + H * 0.74 - ay, ez = -Math.sin(a) * R * 0.96;
      ctx.putY(ax, ay, az, o.yaw, (g) => {
        g.box(0.5, 0.4, 0.5, { at: [0, 0.12, 0], rot: [0, a, 0], color: PAL.concrete, layer: T.CONCRETE, col: 'none' });
        rod(g, [0, 0.3, 0], [ex, ey, ez], 0.022, PAL.slateLight);
        // the Arc Field's guys carry strain insulators
        if (o.band === 6) for (const f of [0.3, 0.36, 0.42]) g.ico(0.13, 0, { at: [ex * f, 0.3 + (ey - 0.3) * f, ez * f], scale: [1, 0.7, 1], color: 0xe9eef2, layer: T.TILE, col: 'none' });
      });
    }
    // the band's pennant from the aerial, in cloth that moves with the wind
    ctx.putY(mx, deck + H + 4.3, mz, o.yaw + 0.5, (g) => cloth(g, 2.5, 1.0, o.color, 'flag', 0.55, PAL.cream), true);
    addGlow(mx, top, mz, 0xefc082, { power: 1.1, size: 0.92, rays: 0, reach: 19 });
    lamps?.push({ x: mx, y: top, z: mz, color: 0xefc082 });
    put(-4.2, -1.3, 0, (g) => terminal(g, o.color));
    if (o.band === 1) {
      const [tx,tz]=wp(o,0,1.4);
      const sill = ctx.plinth(tx,tz,o.yaw,2.20,.92,g=>{
        tallyCounter(g);
        counterSeal(g);
      },{color:0x95856e,layer:T.FREESTONE,lift:.035});
      const [lx,lz] = wp(o,-.69,1.87);
      addPool(lx,sill+2.05,lz,1,.64,.36,.82,3.1);
    } else put(0, 1.4, 0, (g) => giverTable(g, o.color));
    put(4.6, -2.8, 0, (g) => marketStall(g, r, new THREE.Color(o.color).lerp(new THREE.Color(0x88765d), 0.52).getHex(), o.band % 2 ? 'parts' : 'cloth'));
    put(5.6, 1.6, -0.6, (g) => board(g, o.color, r));
    put(-4.0, 2.7, 0.15, (g) => bench(g, 2));
    for (const [lx, lz] of [[-2.2, 4.6], [2.6, 4.6]] as const) put(lx, lz, 0, (g) => campLamp(g, 0xeac489));
    // sandbag walls round the back and sides, a floodlight over the yard, the band's own clutter
    if (o.band === 3) {
      const [gx,gz] = wp(o,0,-5.2);
      benchmarkGate(ctx,gx,gz,o.yaw);
      benchmarkWalk(ctx);
    } else put(0, -6.2, 0, (g) => sandbags(g, r, 5, 2));
    if (o.band === 3) {
      const [sx,sz]=wp(o,-7.7,-2.9);
      datumStone(ctx,sx,sz,o.yaw,false);
    } else put(-7.4, -1.2, Math.PI / 2 - 0.25, (g) => sandbags(g, r, 4, 2));
    put(8.4, -0.6, -Math.PI / 2 + 0.2, (g) => sandbags(g, r, 3.5, 2));
    put(-7.0, -5.0, 0.7, (g) => yardLight(g, 5.4));
    put(-1.9, -4.5, 0.2, (g) => flavour(g, o.band, r));
    // people live here: a fire with seats pulled up, bedrolls under a tarp, water, a crate for a table by the bench
    put(0.8, -2.3, 0, (g) => { brazier(g); g.at(-1.15, 0, -0.5, 0.4, () => crate(g, 0.5)); g.at(1.0, 0, -0.75, -0.3, () => g.cyl(0.24, 0.26, 0.44, 8, { at: [0, 0.22, 0], color: PAL.wood, layer: T.BARK, uvScale: 1, col: true })); });
    if (o.band === 3) {
      const [bx,bz]=wp(o,5.8,-6.2);
      ctx.plinth(bx,bz,o.yaw,3.56,2.32,g=>leanTo(g,o.color),{color:0x978575,layer:T.FREESTONE,lift:.035});
    } else put(2.1, -5.0, 0, (g) => leanTo(g, o.color));
    put(7.1, -3.9, 0.3, (g) => waterButt(g));
    put(-2.4, 2.9, 0.25, (g) => crateTable(g, o.color));
    if (o.band === 4) {
      const [qx, qz] = wp(o, 8, 3.9);
      ctx.plinth(qx, qz, o.yaw - 0.5, 4.35, 4.33, quenchTank, { color: ASHLAR, layer: T.FREESTONE, lift: 0.04 });
    } else if (o.band === 6) {
      const [rx, rz] = wp(o, 8, 3.9);
      ctx.plinth(rx, rz, o.yaw - Math.PI / 2, 3.55, 2.78, relayHouse, { color: ASHLAR, layer: T.FREESTONE, lift: 0.04 });
    } else put(8.0, 3.9, -0.5, (g) => feature(g, o.band, o.color));
    // the camp's name on a sign at the way in
    put(-6.4, 5.6, 0.4, (g) => {
      g.cylUp(0.08, 0.1, 2.6, 6, { at: [-1.5, 0, 0], color: PAL.woodDark, layer: T.PLANKS, col: 'none' });
      g.cylUp(0.08, 0.1, 2.6, 6, { at: [1.5, 0, 0], color: PAL.woodDark, layer: T.PLANKS, col: 'none' });
      g.box(3.4, 0.62, 0.08, { at: [0, 2.25, 0], color: DARK, layer: T.PLANKS, col: 'none' });
      g.box(3.4, 0.08, 0.1, { at: [0, 1.92, 0.01], color: o.color, emit: 0.6, col: 'none' });
      for (const side of [-1,1]) {
        g.beam([side*1.5,1.53,-.04],[side*1.08,1.96,-.04],.086,.08,{color:OAK,layer:T.TIMBER});
        g.box(.188,.56,.063,{at:[side*1.5,2.25,.081],color:IRON,layer:T.METAL});
        for (const y of [2.08,2.42]) g.box(.076,.076,.024,{at:[side*1.5,y,.123],color:BRASS,layer:T.BRASS});
      }
      g.push().translate(0, 2.25, 0.05);
      pixelText(g, o.short.toUpperCase().replace(/'/g, ''), Math.min(0.065, 3.0 / (o.short.length * 4.2)), { color: 0xf3e3c8, emit: 0.4, depth: 0.02 });
      g.pop();
      g.colBox(0.2, 2.6, 0.2, { at: [-1.5, 1.3, 0] }); g.colBox(0.2, 2.6, 0.2, { at: [1.5, 1.3, 0] });
    });
    tris[o.id] = Math.round(ctx.info.tris - before);
  }
  // the town end of the net: a mast and terminal inside the east gate
  {
    const o = TOWN_POST, [mx, mz] = wp(o, 0, -1.2);
    let lampY = 0;
    const deck = ctx.plinth(mx, mz, o.yaw, 2.4, 2.4, (g) => { lampY = signalMast(g, 11, o.color); }, { lift: 0.05, color: 0x978b78, layer: T.FREESTONE });
    addGlow(mx, deck + lampY, mz, 0xefc082, { power: 1.1, size: 0.92, rays: 0, reach: 19 });
    ctx.putY(mx, deck + 11 + 4.3, mz, o.yaw + 0.5, (g) => cloth(g, 2.2, 0.9, o.color, 'flag', 0.55, PAL.cream), true);
    const [tx, tz] = wp(o, 0, 0.3);
    ctx.put(tx, tz, o.yaw, (g) => terminal(g, o.color));
  }
  buildQuestProps(ctx);
  freightTurnouts(ctx);
  (game as unknown as { outpostTris?: unknown }).outpostTris = { ...tris, all: Math.round(ctx.info.tris - t0) };
}

/** The props the field jobs are played on. */
function buildQuestProps(ctx: Ctx) {
  const r = new Rng(4477);
  for (const q of FIELD_QUESTS) for (const s of q.steps) {
    if (q.id === 'b1_holes' && s.t === 'scan') {
      s.pts.forEach(([x,z],i)=>{
        const station=s.lookouts?.[i];
        if (!station) return;
        const [sx,sz]=station, yaw=Math.atan2(sx-x,sz-z);
        countedNest(ctx,x,z,yaw,i);
        tallyLookout(ctx,sx,sz,yaw+Math.PI,i);
      });
    } else if (s.t === 'sabotage') for (const [x, z] of s.pts) backBurrow(ctx, x, z, r);
    else if (s.t === 'defend') {
      const [x, z] = s.at;
      const yaw = 0.3;
      FLORA_KEEPOUT.push([x,z,6]);
      ctx.paint(x,z,4.9,{grass:0.035,gravel:0.64,dirt:0.32,k:0.32});
      ctx.put(x,z,yaw,g=>crateStack(g,r,6));
      const [px,pz]=wp({x,z,yaw},2.2,0.6);
      // Leave the crane side clear and keep the covered load inside the
      // freight prompt's reach even when approached from behind the stack.
      const freight = q.id === 'b2_union';
      const [tx,tz] = freight ? wp({x,z,yaw},0,2.36) : wp({x,z,yaw},-1.9,-0.5);
      ctx.put(px,pz,yaw+0.5,g=>palletStack(g,r,3));
      ctx.put(tx,tz,yaw,g=>tarpPile(g,r,freight ? .72 : 1.2,0xab9254));
    } else if (s.t === 'run') {
      const [x, z] = s.start;
      if (s.mode === 'foot') ctx.put(x, z, 0.6, (g) => ladleCar(g, r));
      else ctx.put(x, z, 0, (g) => capacitorBank(g, 2));
      // each gate is a pair of striped poles across the way through
      s.gates.forEach(([gx, gz], i) => {
        const [px, pz] = i ? s.gates[i - 1] : s.start, yaw = Math.atan2(gx - px, gz - pz) + Math.PI / 2, w = s.mode === 'horse' ? 4.6 : 3.4;
        for (const side of [-1, 1]) ctx.put(gx + Math.sin(yaw) * w * side, gz + Math.cos(yaw) * w * side, 0, (g) => rangePole(g, 2.8, s.mode === 'horse' ? PAL.cyan : PAL.orange));
      });
    } else if (s.t === 'sequence') {
      const [lx, lz] = s.lamp;
      const base=ctx.h(lx,lz);
      ctx.put(lx,lz,0,g=>fieldTransit(g,(x,z)=>ctx.h(lx+x,lz+z)-base));
      s.stakes.forEach(([x,z],i)=>ctx.put(x,z,r.range(0,TAU),g=>levellingStaff(g,s.colors[i])));
    } else if (s.t === 'signs') {
      const [a, b, c] = s.pts;
      ctx.put(a[0], a[1], 0, (g) => { for (let i = 0; i < 9; i++) g.prism(0.12 + r.range(0, 0.1), 0.05, 0.2, { at: [r.range(-0.8, 0.8), 0.03, r.range(-0.8, 0.8)], rot: [0, r.range(0, TAU), 0], color: 0x9ff0ff, emit: 0.9, col: 'none' }); });
      ctx.put(b[0], b[1], 0.8, (g) => { g.cyl(0.45, 0.45, 0.5, 10, { at: [0, 0.45, 0], rot: [Math.PI / 2, 0, 0], color: PAL.woodDark, layer: T.PLANKS, col: 'none' }); g.tube([[0, 0.45, 0.3], [0.4, 0.1, 1.0], [0.2, 0.05, 1.8], [0.5, 0.05, 2.4]], 0.04, 5, { color: PAL.orange, col: 'none' }); g.box(0.1, 0.1, 0.1, { at: [0.5, 0.05, 2.45], color: 0x9ff0ff, emit: 1.2, col: 'none' }); });
      ctx.put(c[0], c[1], 0, (g) => { g.cyl(0.9, 1.1, 0.02, 12, { at: [0, 0.02, 0], color: 0x2a2620, col: 'none' }); g.cyl(0.16, 0.16, 0.06, 10, { at: [0.3, 0.06, 0.2], rot: [0.3, 0, 0.2], color: 0x9ff0ff, emit: 1.4, col: 'none' }); });
    } else if (s.t === 'route') {
      const [x, z] = s.at;
      ctx.put(x, z, s.yaw, (g) => {
        g.at(0, 0, -0.9, 0, () => pipeRack(g, 7.5, 2.6, 0x7dffb0));
        for (let i = 0; i < 3; i++) {
          g.box(0.7, 1.2, 0.4, { at: [(i - 1) * 2.2, 0.6, 0], color: PAL.slateDark, layer: T.PANEL, uv: 'fit', col: true });
          g.box(0.08, 0.5, 0.08, { at: [(i - 1) * 2.2 + 0.18, 1.35, 0.1], rot: [0.5, 0, 0], color: PAL.red, col: 'none' });
          g.box(0.3, 0.08, 0.02, { at: [(i - 1) * 2.2, 0.95, 0.21], color: PAL.yellow, col: 'none' });
          g.cylUp(0.05, 0.05, 2.3, 5, { at: [(i - 1) * 2.2, 0, -0.3], color: DARK, col: 'none' });
        }
      });
    } else if (s.t === 'use') {
      const [x, z] = s.at;
      ctx.put(x, z, 0, (g) => { g.cylUp(0.09, 0.11, 1.5, 6, { color: PAL.woodDark, layer: T.PLANKS, col: 'none' }); g.box(0.55, 0.7, 0.32, { at: [0, 1.6, 0], color: 0x7a5a3a, layer: T.PANEL, col: 'none' }); g.cyl(0.2, 0.2, 0.04, 14, { at: [0, 1.72, 0.17], rot: [Math.PI / 2, 0, 0], color: 0xf3e3c8, emit: 0.4, col: 'none' }); g.box(0.24, 0.06, 0.02, { at: [0, 1.42, 0.17], color: 0xb98aff, emit: 1, col: 'none' }); g.colCyl(0.25, 2, { at: [0, 1, 0] }); });
    } else if (s.t === 'photo') {
      const [x, z] = s.vantage;
      ctx.put(x, z, 0, (g) => tripod(g, 0xff9ad9));
    } else if (s.t === 'escort') {
      const [x, z] = s.path[s.path.length - 1];
      ctx.put(x + 1.6, z, 0, (g) => { crateStack(g, r, 2); g.at(0.8, 0, 1, 0, () => rangePole(g, 2.6, PAL.yellow)); });
    }
  }
}

// ------------------------------------------------------------------ the people
const LOOK = (o: Partial<HumanLook>): HumanLook => ({ kind: 'townsfolk', ...o });
const FIELD_FOLK: Record<string, FolkDef> = {
  quest_b1: { name: 'Tally Brock', title: 'Stock Clerk', look: LOOK({ skin: 0xe6ae86, hair: 0xd9b25e, hairStyle: 'swept', top: 0xb0a38b, top2: 0x94724b, bottom: 0x4a525e, boots: 0x3a2a1e, accent: 0x94724b, hat: 'none', extra: ['glasses', 'toolbelt'], height: 0.93, build: 0.86 }), lines: [
    'Four hundred and twelve crates. Four hundred and eleven. Something is eating my inventory.',
    'If a number is not written down, it did not happen. Write things down.',
    'The signal mast lets you jump between camps. I log every jump. Nobody asked me to.',
  ] },
  vend_b1: { name: 'Dobbs', title: 'Quartermaster', look: LOOK({ skin: 0xa56e48, hair: 0x25201e, hairStyle: 'short', top: 0x6e7884, bottom: 0x383e47, accent: 0x9c7845, hat: 'cap', extra: ['apron', 'moustache'], build: 1.15 }), lines: [
    'Kits and bolts. Same price as town and a lot less walking.',
    'Brock counts my stock twice a day. I let him. Keeps him off the mites.',
  ] },
  quest_b2: { name: 'Marlo Venn', title: 'Dock Boss', look: LOOK({ skin: 0x7a4a30, hair: 0xa9a7a2, hairStyle: 'bald', top: 0x506870, bottom: 0x3a3330, accent: 0x9b8052, boots: 0x2a2624, hat: 'hardhat', extra: ['beard', 'toolbelt'], height: 1.04, build: 1.2, age: 'elder' }), lines: [
    'Berth Nine works. The rest of the docks belong to the forklifts now.',
    'Short shifts, hard hats, no heroes. Except you. You are allowed.',
    'Hob is good people. Slow to anger, fast on his feet.',
  ] },
  vend_b2: { name: 'Jessa Pike', title: 'Chandler', look: LOOK({ skin: 0xcf9466, hair: 0x7a3b1e, hairStyle: 'ponytail', top: 0x9a7852, bottom: 0x2f3640, accent: 0x5a777d, hat: 'bandana', extra: ['scarf'], height: 0.95 }), lines: [
    'Everything a dock hand needs. Mostly kits. Dock hands need a lot of kits.',
    'Blast bolts make short work of pallets. I hear. From the people who come back.',
  ] },
  quest_b3: { name: 'Ilse Marrow', title: 'Surveyor', look: LOOK({ skin: 0xf0c4a2, hair: 0x4a3122, hairStyle: 'bun', top: 0x5b6470, top2: 0x945d40, bottom: 0x6e4a2a, boots: 0x4a3626, accent: 0x925538, hat: 'strawhat', extra: ['glasses', 'backpack'], height: 1.0, build: 0.88 }), lines: [
    'Everything up here is slightly out of level. It keeps me employed.',
    'The drones measure too. Badly. They round.',
    'I have surveyed this hill eleven times. It is still a hill.',
  ] },
  vend_b3: { name: 'Fennick', title: 'Supplies', look: LOOK({ skin: 0xe6ae86, hair: 0x506870, hairStyle: 'mohawk', top: 0x62596b, bottom: 0x23272e, accent: 0x5a777d, hat: 'goggles', extra: ['backpack', 'bracers'], height: 0.9, build: 0.85 }), lines: [
    'I carry everything up the hill myself. Prices reflect the hill.',
    'Drones drop lenses. I do not buy lenses. Ilse does.',
  ] },
  quest_b4: { name: 'Okoro Hale', title: 'Foundry Steward', look: LOOK({ skin: 0x5a3523, hair: 0x25201e, hairStyle: 'short', top: 0xa8451f, bottom: 0x383e47, accent: 0x786e80, boots: 0x2a2624, hat: 'weldmask', extra: ['apron', 'goatee'], height: 1.06, build: 1.15 }), lines: [
    'A foundry is a promise kept at fourteen hundred degrees.',
    'Slag was a shift boss before he was a robot. Some things carry over.',
    'Rest on the bench if you need the dark. The night shift here is worth seeing once.',
  ] },
  vend_b4: { name: 'Cass Ember', title: 'Supplies', look: LOOK({ skin: 0xcf9466, hair: 0xb5482a, hairStyle: 'curly', top: 0x3a414b, bottom: 0x6e4a2a, accent: 0x94724b, hat: 'goggles', extra: ['toolbelt', 'kneepads'], height: 0.96 }), lines: [
    'Kits, bolts, and a bucket of sand for anything on fire.',
    'Pierce bolts go straight through a welder\'s plate. Tell nobody I said so.',
  ] },
  quest_b5: { name: 'Pell Quarry', title: 'Signal Warden', look: LOOK({ skin: 0xa56e48, hair: 0xe6e2da, hairStyle: 'short', top: 0x3f5f8c, bottom: 0x2f3640, accent: 0x617990, boots: 0x2a2624, hat: 'hardhat', extra: ['toolbelt', 'stubble'], height: 1.0, build: 1.0, age: 'elder' }), lines: [
    'Copy. Line\'s quiet. Too quiet. Over.',
    'Riveters walk their fire. Keep moving and they walk it into the dirt.',
    'Mast\'s lit. You can jump home from here. Out.',
  ] },
  vend_b5: { name: 'Old Tamsy', title: 'Spares', look: LOOK({ skin: 0xf0c4a2, hair: 0xe6e2da, hairStyle: 'long', top: 0x8a6a3a, bottom: 0x4a525e, accent: 0x727a56, hat: 'cap', extra: ['scarf', 'glasses'], height: 0.9, build: 0.9, age: 'elder' }), lines: [
    'I have sold kits to three generations of linemen. Two of them came back.',
    'You look like you need bolts. Everybody out here looks like they need bolts.',
  ] },
  quest_b6: { name: 'Sorrel Vey', title: 'Arc Tech', look: LOOK({ skin: 0xe6ae86, hair: 0xe6e2da, hairStyle: 'bob', top: 0x23272e, top2: 0x557a80, bottom: 0x2f3640, accent: 0x557a80, boots: 0x15171a, hat: 'goggles', extra: ['bracers', 'bandolier'], height: 0.98, build: 0.9 }), lines: [
    'Everything out here is charged, angry, or both. Mostly both.',
    'The Titan is down that road. Do not go yet. Go when you are bored of living.',
    'My hair stood up in the spring and never came down. Occupational.',
  ] },
  vend_b6: { name: 'Wick', title: 'Supplies', look: LOOK({ skin: 0x7a4a30, hair: 0x25201e, hairStyle: 'braid', top: 0x506870, bottom: 0x23272e, accent: 0x557a80, hat: 'hood', extra: ['backpack', 'pauldron'], height: 1.02, build: 1.05 }), lines: [
    'Last stop before the Titan. Prices are final. So are some customers.',
    'Kits. Buy kits. I am not saying it twice. I am saying it once, loudly.',
  ] },
};

/** Old Bram's bench in the plaza (systems/quests.ts) and each camp's bench: where a day player waits for the night shift. */
const TOWN_BENCH = { x: -29.6, z: 12.1 };

// ------------------------------------------------------------------ start (dynamic)
export function start(game: Game) {
  if (OFF) return;
  const g = game, town = g.town as { npcs: NpcSpot[] } | null;
  const travel = new Travel(g), runner = new FieldRunner(g), boards = new JobBoards(g);
  travel.busy = () => runner.busy();
  (g as unknown as { field: unknown }).field = { travel, runner, boards, outposts: OUTPOSTS };
  Object.assign(FOLK, FIELD_FOLK);
  const benches: Array<{ x: number; z: number }> = [TOWN_BENCH];
  for (const o of OUTPOSTS) {
    // the people: added to the town cast list before the cast is built (systems/npcs.ts reads it once)
    if (town) {
      const [gx, gz] = wp(o, 0, 0.55), [vx, vz] = wp(o, 4.6, -3.25);
      town.npcs.push({ id: o.giver, role: 'Quests', x: gx, z: gz, yaw: o.yaw, idle: 'stand' });
      town.npcs.push({ id: o.vendor, role: 'Supplies', x: vx, z: vz, yaw: o.yaw, idle: 'stand' });
    }
    if (!KEY_IDS.includes(o.giver)) KEY_IDS.push(o.giver);
    if (!GUIDE_GIVERS.includes(o.giver)) GUIDE_GIVERS.push(o.giver);
    const v = (lx: number, lz: number, dy = 0.7) => { const [x, z] = wp(o, lx, lz); return new THREE.Vector3(x, g.terrain.h(x, z) + dy, z); };
    const ok = () => !g.interior && !!g.panels && !g.panels.isOpen && !g.player.dead;
    g.interact.add({ id: `post_${o.id}`, pos: v(-4.2, -0.6), radius: 2.6, icon: 'bolt', priority: 2, label: () => (travel.unlocked(o.id) ? 'Signal Post · travel' : 'Signal Post'), enabled: ok, onUse: () => { travel.unlock(o.id); void travel.open(o.id); } });
    g.interact.add({ id: `stall_${o.id}`, pos: v(4.6, -1.5), radius: 2.4, icon: 'kit', priority: 2, label: 'Supplies', enabled: ok, onUse: () => g.panels?.open('shop', { tab: 'supplies', from: o.vendor }) });
    g.interact.add({ id: `board_${o.id}`, pos: v(5.2, 2.4), radius: 2.6, icon: 'board', priority: 2, label: () => (boards.ready(o.band) ? 'Job Board · reward ready' : 'Job Board'), enabled: ok, onUse: () => void boards.open(o.band) });
    const [bx, bz] = wp(o, -4.0, 2.7);
    benches.push({ x: bx, z: bz });
    g.quests.duskBench(`bench_${o.id}`, v(-4.0, 3.0, 0.6));
    g.pois.push({ id: `post_${o.id}`, x: o.x, z: o.z, icon: 'bolt', label: o.name, color: o.css, show: () => !g.interior });
  }
  g.pois.push({ id: 'post_town', x: TOWN_POST.x, z: TOWN_POST.z, icon: 'bolt', label: 'Signal Post', color: TOWN_POST.css });
  {
    const o = TOWN_POST, [x, z] = wp(o, 0, 1.0);
    g.interact.add({ id: 'post_town', pos: new THREE.Vector3(x, g.terrain.h(x, z) + 0.7, z), radius: 2.4, icon: 'bolt', priority: 2, label: 'Signal Post · travel',
      enabled: () => !g.interior && !!g.panels && !g.panels.isOpen && OUTPOSTS.some((p) => travel.unlocked(p.id)), onUse: () => void travel.open('town') });
  }
  // the night-shift job: by day, its waypoint is the nearest bench to wait for dusk on
  GUIDE_TARGETS.push((key) => {
    if (key !== 'kill:any:night' || g.env.isNight()) return null;
    const p = g.player.pos; let best = benches[0], bd = 1e9;
    for (const b of benches) { const d = Math.hypot(b.x - p.x, b.z - p.z); if (d < bd) { bd = d; best = b; } }
    return { x: best.x, z: best.z, label: 'Wait for dusk' };
  });
  // respawn at the nearest lit post when it is nearer than the gate or town the world would pick. A post's
  // ring and the town are safe ground; any other spot must be 30 m clear of every robot camp and standing
  // robot, or it is not offered (dying should never put the player back in the same fight)
  const prev = g.hooks.respawnPoint;
  const clearOf = (x: number, z: number) => !g.mobs.camps.some((c) => Math.hypot(c.def.x - x, c.def.z - z) < 30 + c.def.r)
    && !g.mobs.list.some((m) => m.alive && !m.isBoss && Math.hypot(m.pos.x - x, m.pos.z - z) < 30);
  g.hooks.respawnPoint = () => {
    const town = { x: -30, y: g.terrain.h(-30, 6), z: 6, yaw: -Math.PI / 2 };
    let b = prev?.() ?? town;
    if (!inTown(b.x, b.z) && !clearOf(b.x, b.z)) b = town;
    const p = g.player.pos; let best = b, bd = Math.hypot(p.x - b.x, p.z - b.z);
    for (const o of OUTPOSTS) {
      if (!travel.unlocked(o.id)) continue;
      const a = arrival(o.id), d = Math.hypot(p.x - a.x, p.z - a.z);
      if (d < bd) { bd = d; best = { x: a.x, y: g.terrain.h(a.x, a.z), z: a.z, yaw: a.yaw }; }
    }
    return best;
  };
  g.addSystem(new Camps(g, travel, boards));
  const seal = FIELD_BY_ID.b1_lid.steps[0];
  if (seal.t === 'sabotage') g.addSystem(new BurrowLids(g, seal.pts));
}

/**
 * Per frame: masts switch on as the player reaches them; inside a camp's ring the robots stand down
 * and keep out (the camp is neutral ground: no fighting from inside it either); the plates.
 */
class Camps {
  private inside: OutpostDef | null = null;
  private g: Game;
  private travel: Travel;
  private boards: JobBoards;
  constructor(g: Game, travel: Travel, boards: JobBoards) { this.g = g; this.travel = travel; this.boards = boards; g.plateFns.push(() => this.plates()); }
  update() {
    const g = this.g, p = g.player.pos;
    let inside: OutpostDef | null = null;
    if (!g.interior) for (const o of OUTPOSTS) {
      const d = Math.hypot(p.x - o.x, p.z - o.z);
      if (d < 10 && !g.player.dead) this.travel.unlock(o.id);
      if (d < o.safe) inside = o;
      if (d > 110) continue;
      // keep robots out of the ring
      for (const m of g.mobs.list) {
        if (!m.alive || m.isBoss) continue;
        const dx = m.pos.x - o.x, dz = m.pos.z - o.z, md = Math.hypot(dx, dz), R = o.safe + m.radius;
        if (md < R && md > 1e-3) { m.pos.x = o.x + (dx / md) * R; m.pos.z = o.z + (dz / md) * R; }
      }
    }
    // Combat checks the ring before attacks and swaps, including on the entry frame.
    if (inside && inside !== this.inside) g.hud.caption(`${inside.name}: safe ground`);
    this.inside = inside;
  }
  private plates() {
    const g = this.g, p = g.player.pos;
    if (g.interior) return;
    for (const o of OUTPOSTS) {
      const d = Math.hypot(p.x - o.x, p.z - o.z);
      if (d > 30) continue;
      const [tx, tz] = wp(o, -4.2, -1.3), [bx, bz] = wp(o, 5.6, 1.6);
      if (d < 16) g.hud.plate('post_' + o.id, { x: tx, y: g.terrain.h(tx, tz) + 2.2, z: tz }, { name: 'Signal Post', title: this.travel.unlocked(o.id) ? 'Fast travel' : undefined, cls: 'npc', scale: 0.9 });
      const ready = this.boards.ready(o.band);
      if (d < 14 || ready) g.hud.plate('board_' + o.id, { x: bx, y: g.terrain.h(bx, bz) + 2.9, z: bz }, { name: 'Job Board', title: ready ? 'Reward ready' : this.boards.finished(o.band) ? 'All jobs done' : undefined, cls: 'npc', mark: ready ? 'y' : '', markText: '!', scale: 0.9 });
    }
  }
}
