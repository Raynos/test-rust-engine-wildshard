import * as THREE from 'three';
import { TAU } from '../core/util.ts';
import { Geo } from '../gfx/geo.ts';
import { worldMat } from '../gfx/material.ts';
import { T } from '../gfx/textures.ts';
import { GALLERY_LIFT, LIFT_STEP, SHUTTLES } from './vault-ascent.ts';

const IRON = 0x514e48, GUNMETAL = 0x676960, BRASS = 0xad8b56;

/** The moving tread and its annular glass sit inside a stationary reveal.
 * One to four brass strokes provide a second way to recognise the plates. */
export function pressureTread(index: number, color: number) {
  const g = new Geo();
  g.box(3.37,.09,3.37,{at:[0,-.045,0],bevel:.035,color:GUNMETAL,layer:T.METAL,uvScale:.48});
  const angle=Math.PI/2;
  for(const side of [-1,1]){
    for(const t of [-.94,0,.94]){
      g.box(.19,.012,.64,{at:[side*1.28,.008,t],bevel:.005,color:IRON,layer:T.PLATE});
      g.box(.64,.012,.19,{at:[t,.008,side*1.28],bevel:.005,color:IRON,layer:T.PLATE});
    }
  }
  g.cyl(.91,.96,.042,32,{at:[0,.020,0],color:BRASS,layer:T.METAL});
  g.cyl(.65,.65,.046,32,{at:[0,.025,0],color:IRON,layer:T.METAL});
  for(let i=0;i<=index;i++)g.box(.085,.025,.44,{at:[(i-index/2)*.20,.055,0],bevel:.008,color:0xe5c89a,layer:T.METAL});
  const tread=g.mesh(worldMat());
  const glass=new THREE.Mesh(new THREE.RingGeometry(.67,.834,40).rotateX(-angle),new THREE.MeshBasicMaterial({color}));
  glass.position.y=.048; tread.add(glass);
  return {tread,glass};
}

/** Four stacked signal drums repeat to every side of the hall. */
export function regulator(g: Geo, z: number) {
  const body = 0x777463;
  g.cylUp(1.52,1.85,.55,12,{at:[0,0,z],color:body,layer:T.FREESTONE,col:true});
  g.cylUp(.92,1.28,.61,16,{at:[0,.55,z],color:IRON,layer:T.METAL});
  g.cylUp(.94,.94,3.93,20,{at:[0,1.14,z],color:IRON,layer:T.METAL,col:true});
  for(let j=0;j<4;j++){
    const y=1.73+j*.78;
    for(const dy of [-.22,.22])g.cyl(1.12,1.12,.095,24,{at:[0,y+dy,z],color:BRASS,layer:T.METAL});
  }
  for(let k=0;k<8;k++){
    const a=TAU*k/8;
    g.at(0,0,z,a,()=>{
      g.cyl(.062,.087,3.94,8,{at:[0,2.97,1.045],color:BRASS,layer:T.METAL});
      for(const y of [1.11,4.83])g.cyl(.133,.133,.13,8,{at:[0,y,1.045],color:IRON,layer:T.METAL});
    });
  }
  g.cyl(1.23,.96,.38,16,{at:[0,5.02,z],color:BRASS,layer:T.METAL});
}

/** A hooded landing light. Its backplate bears against the shaft wall.
 * Light cast onto the masonry comes from the same emissive pane. */
export function landingLight(g: Geo, x: number, y: number, z: number, yaw: number) {
  g.at(x,y,z,yaw,()=>{
    g.box(.93,1.52,.16,{at:[0,0,.03],color:IRON,layer:T.METAL,bevel:.06});
    g.box(.64,.84,.23,{at:[0,.13,.17],color:0xe7b875,emit:1.35,bevel:.055});
    for(const side of [-1,1]) g.box(.075,.96,.075,{at:[side*.30,.12,.296],color:BRASS,layer:T.METAL});
    for(const h of [-.15,.13,.41])g.box(.63,.043,.08,{at:[0,h,.304],color:IRON,layer:T.METAL});
    g.box(.91,.14,.57,{at:[0,.61,.19],rot:[.11,0,0],color:IRON,layer:T.METAL,bevel:.035});
  });
}

/** Each vertical lift takes its thrust against a toothed rack on the wall.
 * The deck carries the pinion and its bearings. The rack stays on its brackets. */
const TOOTH_PITCH = .24;
const PINION_RADIUS = 12 * TOOTH_PITCH / TAU;
const RACK_FACE = 9.29;

export function liftRack(g: Geo, side: number, z: number, top: number) {
  const height = top + .65;
  const x = side * (RACK_FACE + .09);
  g.box(.18, height, .36, { at: [x, height / 2, z], color: GUNMETAL, layer: T.METAL });
  // Cut one tapered profile per rack and stamp it at the pinion pitch.
  const tooth = new Geo().extrude([
    [side*.06,-.074],[-side*.06,-.044],[-side*.06,.044],[side*.06,.074],
  ],.31).build();
  for (let y = .12; y < height; y += TOOTH_PITCH) {
    g.add(tooth,{at:[side*RACK_FACE,y,z],color:BRASS,layer:T.METAL});
  }
  tooth.dispose();
  for (const dz of [-.94,.94]) {
    g.box(.16,height,.14,{ at:[x,height / 2,z+dz],color:IRON,layer:T.METAL });
  }
  for (let y = .3; y < height; y += 1.8) {
    g.box(.13,.36,2.42,{at:[side*9.96,y,z],color:IRON,layer:T.METAL});
    g.box(.66,.19,2.12,{at:[side*9.68,y,z],color:GUNMETAL,layer:T.METAL});
  }
}

/** Deck-local assembly. Only the shaft and its integral gear turn. */
export function liftDrive(deck: THREE.Object3D, side: number, sceneX: number) {
  const x = side * (RACK_FACE - PINION_RADIUS) - sceneX;
  const bearings = new Geo();
  for (const dz of [-.94,.94]) {
    const end = side*(RACK_FACE+.09)-sceneX;
    bearings.box(Math.abs(end),.18,.25,{at:[end/2,-.25,dz],color:IRON,layer:T.METAL});
    for(const offset of [-.145,.145]) bearings.box(.13,.46,.28,{
      at:[end+offset,-.25,dz],color:GUNMETAL,layer:T.METAL});
  }
  for(const dz of [-.36,.36]) {
    bearings.box(Math.abs(x)+.23,.31,.18,{at:[x/2,-.37,dz],color:IRON,layer:T.METAL});
    bearings.cyl(.19,.19,.21,12,{at:[x,-.37,dz],rot:[Math.PI/2,0,0],color:BRASS,layer:T.METAL});
  }
  deck.add(bearings.mesh(worldMat()));
  const wheel = new Geo();
  wheel.cyl(PINION_RADIUS-.04,PINION_RADIUS-.04,.26,24,{rot:[Math.PI/2,0,0],color:IRON,layer:T.METAL});
  wheel.cyl(.115,.115,1.04,12,{rot:[Math.PI/2,0,0],color:BRASS,layer:T.METAL});
  for(let i=0;i<12;i++) {
    const a=TAU*i/12;
    wheel.box(.12,.13,.25,{at:[PINION_RADIUS*Math.cos(a),PINION_RADIUS*Math.sin(a),0],
      rot:[0,0,a],bevel:.02,color:GUNMETAL,layer:T.METAL});
  }
  const pinion=wheel.mesh(worldMat());
  pinion.position.set(x,-.37,0);
  deck.add(pinion);
  return (floorY: number) => { pinion.rotation.z = -side*(deck.position.y-floorY-.37-.12)/PINION_RADIUS+Math.PI/12; };
}

/** The two brass sight lines are exactly the same distance apart on both
 * sides of the gap. The arrows in the iron shoes light at a full stop. */
export function liftApron(g: Geo) {
  const h = LIFT_STEP[4], x = GALLERY_LIFT.x;
  g.box(1.76,.048,.16,{at:[x,h+.034,-33.18],color:0xffca59,emit:.65,layer:T.METAL});
  for (const side of [-1,1]) {
    const sx = x + side * .91;
    g.box(.28,.048,3.88,{at:[sx,h+.029,-31.28],color:IRON,layer:T.METAL});
    g.box(.135,.024,3.72,{at:[sx,h+.055,-31.28],color:0xffd273,emit:.4,layer:T.METAL});
    for (const z of [-32.96,-31.94,-30.92]) {
      g.box(.58,.055,.18,{at:[sx-side*.36,h+.03,z],rot:[0,-side*.63,0],color:IRON,layer:T.METAL});
    }
  }
}

/** One shape switched by the lift's own motor clock. */
export function boardingArrows() {
  const arrows = new Geo();
  for (const side of [-1,1]) for (const z of [-32.96,-31.94,-30.92]) {
    arrows.box(.46,.02,.105,{at:[side*.55,.072,z],rot:[0,-side*.63,0]});
  }
  const light = arrows.mesh(new THREE.MeshBasicMaterial({color:0x7effe2}),false);
  light.visible = false;
  return light;
}

// One travelling green light over three permanent, inset brass takeoffs.
export function shuttleAprons(g: Geo) {
  for (const s of SHUTTLES) g.at(s.x,s.y,s.z,s.yaw,()=>{
    for (const side of [-1,1]) {
      g.box(.09,.035,1.72,{at:[side*.84,.023,.97],color:0xe8bd68,emit:.42,layer:T.METAL});
      for (const z of [.65,1.27]) g.box(.67,.035,.18,{at:[side*.29,.024,z],rot:[0,-side*.61,0],color:BRASS,layer:T.METAL});
    }
  });
}
export function shuttleSignal() {
  const arrows = new Geo();
  for (const side of [-1,1]) for (const z of [.65,1.27])
    arrows.box(.59,.02,.116,{at:[side*.29,.065,z],rot:[0,-side*.61,0]});
  const light = arrows.mesh(new THREE.MeshBasicMaterial({color:0x7effe2}),false);
  light.visible=false;
  return light;
}

export function liftDeck(g: Geo) {
  for (const side of [-1,1]) {
    g.box(.135,.036,2.98,{at:[side*.91,.022,0],color:0xffd273,emit:.42,layer:T.METAL});
  }
  g.at(0,0,0,.78,()=>{
    const enamel = { color:0x79e0c6, emit:.62 };
    for (const side of [-1,1]) g.box(.66,.034,.14,{at:[side*.24,.025,-1.36],rot:[0,-side*.72,0],...enamel});
    g.box(.14,.034,.86,{at:[0,.025,-1.05],...enamel});
  });
  g.torus(.48,.055,5,20,{at:[0,.018,.14],rot:[Math.PI/2,0,0],color:BRASS,layer:T.METAL});
  g.cyl(.14,.14,.045,10,{at:[0,.02,.14],color:0xffd273,emit:.6});
}

/** The pit stays clear for sparring. Stone springers against each side
 * wall carry timber outriggers and the two high longitudinal beams. */
export const ARCADE_X = 13.75;
export const ARCADE_ROWS = [1.6,16.4] as const;
export function combatArcade(g: Geo, x: number) {
  const timber = {color:0x80644a,layer:T.TIMBER};
  const side = Math.sign(x), inner = side * 7.5;
  for(const z of ARCADE_ROWS) {
    g.colBox(2.2,6.7,2.2,{at:[x,3.35,z]});
    g.box(2.54,.32,2.54,{at:[x,.16,z],bevel:.055,color:0x716b60,layer:T.FREESTONE});
    g.box(2.31,.39,2.31,{at:[x,.515,z],bevel:.046,color:0xa59883,layer:T.FREESTONE});
    for(let i=0;i<7;i++){
      const width=2.21-i*.026;
      g.box(width,.748,width,{at:[x,1.10+i*.75,z],bevel:.034,
        color:[0xb7ad95,0xc3b49b,0xb1a38f,0xbfb09b][i%4],layer:T.FREESTONE,uvScale:.42});
    }
    g.box(2.19,.23,2.19,{at:[x,6.07,z],bevel:.045,color:BRASS,layer:T.METAL});
    g.box(2.53,.34,2.53,{at:[x,6.34,z],bevel:.07,color:0xb5a58f,layer:T.FREESTONE});
    g.beam([x-side*.58,6.58,z],[inner,8.76,z],.47,.58,timber);
    g.beam([x-side*.7,5.64,z],[inner+side*2.34,7.86,z],.31,.37,timber);
    for(const side of [-1,1]) {
      g.box(.76,.44,.14,{at:[inner,8.86,z+side*.38],color:IRON,layer:T.METAL});
    }
  }
  g.box(.90,.58,34.18,{at:[inner,8.94,9],...timber});
}

/** A continuous timber ring on the eight stone columns encloses the examination
 * floor. Knee braces shorten each unsupported span. */
export function examGallery(g: Geo, columns: ReadonlyArray<{x:number;z:number}>, floor: number, centerZ: number) {
  const oak={color:0x775b40,layer:T.TIMBER};
  for(let i=0;i<columns.length;i++){
    const a=columns[i], b=columns[(i+1)%columns.length], dx=b.x-a.x, dz=b.z-a.z;
    const span=Math.hypot(dx,dz);
    g.at(a.x,floor,centerZ+a.z,Math.atan2(dx,dz),()=>{
      g.cyl(1.31,1.01,.46,12,{at:[0,9.03,0],color:0xaaa08c,layer:T.FREESTONE});
      g.box(.56,.58,span,{at:[0,9.53,span/2],...oak});
      for(const end of [0,1]) {
        const z=end*span, sign=end?-1:1;
        g.beam([0,7.64,z+sign*.89],[0,9.34,z+sign*2.67],.34,.40,oak);
        g.box(.44,.30,.18,{at:[0,7.70,z+sign*.96],color:IRON,layer:T.METAL});
      }
    });
  }
}

/** Horizontal and inclined shuttles run on parallel rails. End stations lie
 * under a landing, or inside the masonry at either end of the shaft. */
export interface ShuttleWay {
  a: [number, number, number];
  b: [number, number, number];
  lead: number;
  tail: number;
}

export const shuttleWays: ShuttleWay[] = [
  {a:[-3.6,2.9,-24.2],b:[3,2.9,-24.2],lead:4.0,tail:4.2},
  {a:[-.5,9,-35.4],b:[-.5,12.6,-17.9],lead:6.8,tail:6.1},
  {a:[5.5,12.6,-18],b:[3.5,16,-36.4],lead:6.2,tail:5.85}
];

function wayFrame(way: ShuttleWay) {
  const [x,y,z]=way.a, [x1,y1,z1]=way.b;
  const length=Math.hypot(x1-x,z1-z);
  return {x,y,z,length,yaw:Math.atan2(x1-x,z1-z),grade:(y1-y)/length};
}

export function shuttleTrack(g: Geo, way: ShuttleWay) {
  const {x,y,z,length,yaw,grade}=wayFrame(way);
  // The flat shuttle crosses the walkable pit. Keep its running surface
  // against the rollers but use shallow, visual-only rails and sleepers
  // underneath. A full-depth web leaves just 1.73 m above the pit floor.
  const low = grade === 0;
  g.at(x,y,z,yaw,()=>{
    const start=-way.lead, end=length+way.tail;
    for(const side of [-1,1]){
      const rail=side*.91;
      const stock=(off:number,w:number,h:number,col:number,solid=false)=>{
        g.beam([rail,start*grade+off,start],[rail,end*grade+off,end],w,h,{color:col,layer:T.METAL,col:solid});
      };
      stock(low ? -.77 : -.93,.13,low ? .16 : .48,IRON,!low);
      stock(low ? -.84 : -1.16,.35,.095,GUNMETAL);
      stock(-.69,.23,.09,0xb3a38a);
    }
    const ties=Math.ceil((end-start)/2);
    for(let i=0;i<=ties;i++){
      const t=start+(end-start)*i/ties;
      g.box(2.27,low ? .11 : .17,.19,{at:[0,t*grade-(low ? .94 : 1.28),t],color:IRON,layer:T.METAL});
    }
    if(low){
      for(const t of [start+.2,end-.2]){
        g.box(2.42,.2,.79,{at:[0,.10-y,t],color:0x8e877b,layer:T.FREESTONE});
        for(const sx of [-.91,.91])g.boxUp(.29,y-1.12,.40,{at:[sx,.18-y,t],color:GUNMETAL,layer:T.METAL});
      }
    }
  });
}

/** Plain steel rollers share a pitch with the rail. All coordinates here
 * are deck-local so the wheel set follows the collision platform exactly. */
export function shuttleBogie(g: Geo, way: ShuttleWay) {
  const {yaw,grade}=wayFrame(way);
  g.at(0,0,0,yaw,()=>{
    for(const s of [-1,1]){
      const z=s*.83, y=-.416+z*grade;
      g.cyl(.105,.105,2.20,10,{at:[0,y,z],rot:[0,0,Math.PI/2],color:0x8d8170,layer:T.METAL});
      for(const side of [-1,1]){
        g.box(.16,.44,.42,{at:[side*.67,y+.17,z],color:IRON,layer:T.METAL,bevel:.035});
        g.cyl(.232,.232,.22,16,{at:[side*.91,y,z],rot:[0,0,Math.PI/2],color:GUNMETAL,layer:T.METAL});
        g.cyl(.268,.268,.055,16,{at:[side*1.036,y,z],rot:[0,0,Math.PI/2],color:IRON,layer:T.METAL});
      }
    }
  });
}
