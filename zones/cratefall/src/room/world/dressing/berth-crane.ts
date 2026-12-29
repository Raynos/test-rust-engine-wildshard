import * as THREE from 'three';
import type { Game } from '../../../cuts/types.ts';
import { worldMat } from '../../gfx/material.ts';
import { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { freightBox } from './dock-freight.ts';

type Point = [number, number, number];
const oak = 0x937451, iron = 0x544f48, forged = 0x3b403e, rim = 0x969184, bronze = 0xb58d51;

function hardware(g: Geo) {
  const box = (w: number, height: number, d: number, at: Point, color: number, layer: number = T.METAL) =>
    g.box(w, height, d, {at, color, layer, uvScale: .52, grad: .87, col:'none'});
  const beam = (a: Point, b: Point, w: number, d: number, color: number, layer: number = T.METAL) =>
    g.beam(a, b, w, d, {color, layer, uvScale:.52, col:'none'});
  const axle = (at: Point, radius: number, length: number, alongX: boolean, tone: number) =>
    g.cyl(radius,radius,length,12,{at,rot:alongX?[0,0,Math.PI/2]:[Math.PI/2,0,0],color:tone,layer:T.METAL,col:'none'});
  return {box,beam,axle};
}

export function yardCrane(g: Geo, span: number, h: number) {
  const half=span/2, end=3.68, track=1.5, {box,beam,axle}=hardware(g);
  for (const side of [-1, 1]) {
    const x = side * half;
    box(.34,.06,9.35,[x,.03,0],iron);
    box(.115,.14,9.35,[x,.12,0],forged);
    box(.18,.055,9.35,[x,.215,0],rim);
    for (const sign of [-1,1]) {
      const z = end * sign;
      for (const dz of [-.52,.52]) {
        axle([x,.523,z+dz],.28,.22,true,iron);
        axle([x-side*.121,.523,z+dz],.32,.033,true,forged);
        axle([x,.523,z+dz],.094,.60,true,rim);
      }
      for (const dx of [-.205,.205]) box(.105,.34,1.54,[x+dx,.65,z],forged);
      box(.73,.18,1.54,[x,.89,z],iron);
      const crownX = x - side * .15, crownZ = z - sign * .32;
      beam([x,.92,z],[crownX,h+.33,crownZ],.54,.62,oak,T.TIMBER);
      for (const t of [.035,.13,.83,.965]) {
        const bx = x+(crownX-x)*t, bz=z+(crownZ-z)*t, y=.92+(h+.33-.92)*t;
        box(.61,.19,.70,[bx,y,bz],iron);
        axle([bx,y,bz+sign*.35],.06,.04,false,bronze);
      }
      beam([x,h*.54,z],[x,h+.18,sign*1.54],.23,.31,oak,T.TIMBER);
      beam([crownX,h*.65,crownZ],[x-side*2.18,h+.25,sign*track],.26,.31,oak,T.TIMBER);
      if(sign===1){
        // A lamp on the forward post throws light across the receiving lane.
        const lampX=x-side*.45;
        beam([x,h*.55,z],[lampX,h*.57,z+.22],.105,.12,forged);
        box(.41,.13,.43,[lampX,h*.57-.06,z+.22],iron);
        g.cyl(.11,.14,.25,8,{at:[lampX,h*.57-.24,z+.22],color:0xf1c997,emit:1.42,col:'none'});
        box(.32,.055,.32,[lampX,h*.57-.39,z+.22],forged);
        for(const dx of [-.12,.12])box(.027,.28,.032,[lampX+dx,h*.57-.24,z+.32],forged);
      }
      g.colBox(.68,h,.7,{at:[x,h/2,z]});
      g.colBox(.80,.92,1.54,{at:[x,.46,z]});
    }
    box(.62,.52,2*end+.3,[x,h+.25,0],oak,T.TIMBER);
    box(.69,.12,2*end+.33,[x,h+.55,0],iron);
    beam([x,1.34,-end],[x,h-.1,end-.28],.115,.12,iron);
    beam([x,1.34,end],[x,h-.1,-end+.28],.115,.12,iron);
  }

  for (const sign of [-1,1]) {
    const z = sign*track;
    box(span+.84,.42,.48,[0,h+.72,z],oak,T.TIMBER);
    box(span+.88,.14,.56,[0,h+.99,z],iron);
    box(span+.84,.16,.37,[0,h-.31,z],iron);
    const bays = Math.ceil(span/2.25), pitch = span/bays;
    for (let i=0;i<bays;i++) {
      const x=-half+pitch*i;
      beam([x,h+.53,z],[x+pitch*.5,h-.31,z],.10,.125,forged);
      beam([x+pitch*.5,h-.31,z],[x+pitch,h+.53,z],.10,.125,forged);
      box(.19,.44,.52,[x,h+.72,z],iron);
      axle([x,h+.72,z+sign*.269],.06,.035,false,rim);
    }
    // Bridge lamps hang from the lower chord and light the lane below.
    for (const x of [-span*.29,span*.29]) {
      box(.105,.22,.105,[x,h-.49,z],forged);
      g.cyl(.105,.30,.20,10,{at:[x,h-.68,z],color:iron,layer:T.METAL,col:'none'});
      g.sphere(.16,8,5,{at:[x,h-.77,z],color:0xf0d0a0,emit:.95,col:'none'});
      for (const dx of [-.145,.145]) box(.025,.20,.034,[x+dx,h-.80,z],forged);
      box(.31,.035,.055,[x,h-.905,z],forged);
    }
  }
}

function carriage(g: Geo, h: number) {
  const {box,beam,axle}=hardware(g);
  for(const sign of [-1,1]){
    const z=sign*1.5;
    for (const x of [-.76,.76]) {
      axle([x,h+1.31,z],.25,.23,false,iron);
      axle([x,h+1.31,z-sign*.128],.285,.034,false,forged);
      axle([x,h+1.31,z],.089,.50,false,rim);
    }
    box(2.23,.32,.18,[0,h+1.44,z+sign*.17],forged);
  }
  for (const x of [-.76,.76]) box(.25,.23,3.80,[x,h+1.64,0],iron);
  for(const x of [-.76,.76])for(const z of [-1.26,1.26]){
    box(.34,.24,.16,[x,h+1.84,z],iron);
    axle([x,h+1.92,z],.16,.20,false,bronze);
  }
  // Cantilever the glazed operator's cabin from both trolley crossmembers.
  const cabX=1.72, cabZ=2.31;
  for (const x of [1.12,2.32]) {
    box(.18,.17,1.55,[x,h+1.64,1.93],iron);
    beam([.76,h+1.64,1.53],[x,h+1.64,2.62],.14,.17,iron);
    beam([x,h+1.64,2.62],[x,h-.14,2.62],.095,.10,iron);
  }
  box(2,.18,.22,[1.54,h+1.64,1.48],iron);
  box(1.38,.49,1.07,[cabX,h-.29,cabZ],oak,T.TIMBER);
  box(1.26,.75,.95,[cabX,h+.30,cabZ],0x485958);
  for (const dx of [-.64,0,.64]) box(.061,.82,.07,[cabX+dx,h+.31,cabZ+.49],bronze);
  box(1.48,.13,1.16,[cabX,h+.77,cabZ],iron);
}

function windingShaft(g: Geo) {
  const {axle}=hardware(g);
  axle([0,0,0],.105,2.84,false,rim);
  for(const z of [-.84,.84]){
    axle([0,0,z],.27,.69,false,bronze);
    for(const dz of [-.36,.36]) axle([0,0,z+dz],.33,.075,false,iron);
    const turns:Point[]=[];
    for(let i=0;i<=32;i++){
      const a=i*Math.PI/4;
      turns.push([Math.sin(a)*.273,Math.cos(a)*.273,z-.31+i*.62/32]);
    }
    g.tube(turns,.018,4,{color:0x635744,col:'none'});
  }
}

const loadBottom = (h: number) => h * .68 - .265 - 2.60;

function liftingGear(ropes:Geo, load:Geo, h:number, color:number, hoisted=0){
  const {box,axle}=hardware(load), hookY=h*.68+hoisted, drumY=h+1.92;
  for(const x of [-.76,.76]){
    for(const z of [-.84,.84]){
      // Keep the falls and their sheaves inside the lower chords on
      // the shorter road hoist, including its highest failed catch.
      const landing=Math.sign(z)*(hoisted ? 1.04 : 1.49);
      for (const side of [-1,1]) {
        ropes.tube([[x+side*.255,drumY,z],[x+side*.17,hookY+.24,landing]],.027,5,{color:0x554d40,layer:T.METAL,col:'none'});
      }
      axle([x,hookY+.24,landing],.18,.14,false,rim);
      for(const dz of [-.12,.12])box(.31,.38,.065,[x,hookY+.17,landing+dz],iron);
    }
    box(.24,.21,5.82,[x,hookY,0],iron);
  }
  for(const sign of [-1,1]){
    box(2.37,.24,.21,[0,hookY,sign*2.90],bronze);
    for(const side of [-1,1])box(.14,.17,.14,[side*1.10,hookY-.18,sign*2.90],forged);
  }
  load.push().translate(0,loadBottom(h)+hoisted,0); freightBox(load,6,color); load.pop();
}

export function parkedTrolley(g:Geo,h:number,color:number,hoisted:number){
  carriage(g,h); liftingGear(g,g,h,color,hoisted);
  for(const side of [-1,1]){
    g.push().translate(side*.76,h+1.92,0); windingShaft(g); g.pop();
  }
  return loadBottom(h)+hoisted;
}

/** Both cranes move the same eight falls. The slack end follows the
 * spreader in X and Y, while the drum end stays on the trolley axle. */
export function movingTrolley(h:number,color:number, paint?: (g:Geo)=>void, hoisted=0){
  const frame=new Geo(), cable=new Geo(), freight=new Geo(), drum=new Geo();
  carriage(frame,h); liftingGear(cable,freight,h,color,hoisted); windingShaft(drum);
  if (paint) { freight.push().translate(0,hoisted,0); paint(freight); freight.pop(); }
  // The enamelled freight scatters light at night, while the bare drums and ropes retain their steel response.
  const enamel=worldMat().instance(); enamel.metalness=.44;
  const mat=worldMat(), root=new THREE.Group(), cart=frame.mesh(mat), ropes=cable.mesh(mat), load=freight.mesh(enamel);
  const drumY=h+1.92, hookY=h*.68+hoisted, bottom=loadBottom(h)+hoisted;
  const drumA=drum.mesh(mat), drumB=drumA.clone();
  drumA.position.set(-.76,drumY,0); drumB.position.set(.76,drumY,0);
  cart.add(drumA,drumB,ropes,load);
  root.name='Pallet Docks travelling hoist'; cart.name='Crane trolley'; load.name='Suspended freight'; ropes.name='Hoist falls';
  root.add(cart);
  const span=drumY-hookY-.24;
  ropes.matrixAutoUpdate=false;
  function move(x:number, lift:number, swing=0){
    cart.position.x=x;
    load.position.set(swing,lift,0);
    const shear=swing/span, payout=lift/span;
    ropes.matrix.set(1,-shear,0,drumY*shear, 0,1-payout,0,drumY*payout, 0,0,1,0, 0,0,0,1);
    ropes.matrixWorldNeedsUpdate=true;
    drumA.rotation.z=lift/.27; drumB.rotation.z=-drumA.rotation.z;
  }
  return {root,cart,bottom,move};
}

/** The hoist clears the inner stacks before it traverses, then lowers the castings onto the next box. */
export function runDockHoist(game:Game,x:number,y:number,z:number,h:number,color:number){
  const {root,cart,bottom,move}=movingTrolley(h,color);
  root.position.set(x,y,z); game.scene.add(root);
  const body=game.physics.addKinematicBox(x,y+bottom+1.3,z,1.20,1.3,3).body;
  const raised=5.63, stacked=5.20;
  // Time, trolley rail coordinate, and height of the load's feet above the berth.
  const poses=[[0,0,bottom],[4,0,bottom],[9,0,raised],[14,-3.69,raised],[16,-3.69,stacked],
    [20,-3.69,stacked],[22,-3.69,raised],[31,3.59,raised],[33,3.59,stacked],
    [37,3.59,stacked],[39,3.59,raised],[44,0,raised],[49,0,bottom]];
  let time=0;
  game.addSystem({update(dt){
    root.visible=!game.interior;
    if(!root.visible || (game.player.pos.x-x)**2+(game.player.pos.z-z)**2>130**2)return;
    time=(time+dt)%49;
    const next=poses.findIndex(p=>p[0]>time), a=poses[next-1], b=poses[next];
    const t=(time-a[0])/(b[0]-a[0]), ease=t*t*(3-2*t);
    const height=a[2]+(b[2]-a[2])*ease;
    move(a[1]+(b[1]-a[1])*ease,height-bottom);
    body.setNextKinematicTranslation({x:x+cart.position.x,y:y+height+1.30,z});
  }});
}
