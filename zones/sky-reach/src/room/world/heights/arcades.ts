import type { Vector3 } from 'three';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { C } from '../kit.ts';
import type { Kit } from '../kit.ts';
import { PI, SIDES, TAU, V, bell, hemp, redwood } from '../kitewick/craft.ts';
import { voussoirs } from '../kitewick/masonry.ts';
import type { Zone } from '../zone.ts';
import { bronze, dye, enamel, gilt, ink, marble, night, salt, trim, white } from './palette.ts';
import type { Temple } from './palette.ts';
import { spire } from './spires.ts';

const radius=10.6;
const heights=[[7.61,8.33,10.86],[9.71,11.73,13.71],[9.56,9.56,13.43]];

/** Each shrine has three gateways. The short pair carry the arch and
 * the tall unpaired tower between them carries the principal signal. */
export function tower(style:Temple,i:number){
  const a=i*TAU/9;
  const tall=i%3===2;
  const h=heights[style][i%3]+(tall?[0,-.584,.41][Math.floor(i/3)]:0);
  return {a,x:Math.cos(a)*radius,z:Math.sin(a)*radius,h,tall};
}

function hearth(b:MeshBuilder):void {
  voussoirs(b,2.986,2.09,.738,.947,5.641,13,marble,salt);
  const end=detail(b,'throughMid');
  voussoirs(b,3.792,2.89,.113,.671,5.641,17,gilt);
  for(const s of SIDES) {
    for(let i=0;i<4;i++){
      const a=PI*(.103+.113*i);
      const p=V(3.815*Math.cos(a)*s,5.641+2.911*Math.sin(a),0);
      b.push().translate(p.x,p.y,0).rotateZ(-.602*Math.cos(a)*s);
      const tip=V(-.179*s,.671+.161*i,.031);
      b.tri(V(-.29,0,0),V(.29,0,0),tip,ink[0],true);
      b.beam(V(-.29*s,0,0),tip,.069,gilt);
      b.pop();
    }
    b.push().translate(0,8.098,s*.606).rotateZ(PI/4);
    b.box(.793,.793,.139,bronze);
    b.box(.611,.611,.152,enamel[0]);
    b.box(.298,.298,.161,gilt);
    b.pop();
  }
  end();
}

function harp(b:MeshBuilder):void {
  // The upturned ribs take the tension of a fan of metal strings.
  const point=(t:number,rise:number)=>V(-3.574+7.151*t,
    6.691+.941*t+Math.sin(t*PI)*(1.959+rise*(1.219+t*1.333)), .535*Math.sin(t*PI)*rise);
  for(let i=0;i<13;i++) {
    const t=i/13,u=(i+1)/13;
    b.beam(point(t,0),point(u,0),.456,white,.659);
    b.beam(point(t,1),point(u,1),.252,ink[1],.367);
    const end=detail(b,'throughMid');
    b.beam(point(t,.897),point(u,.897),.103,gilt,.452);
    if(i>=2&&i<=11) {
      b.pole(point(t,0),point(t,.911),.024,5,gilt);
      b.pole(point(t,0),point(t,.189),.073,5,bronze);
    }
    end();
  }
}

function choir(b:MeshBuilder):void {
  voussoirs(b,3.033,3.171,.476,.808,5.651,15,white,bronze);
  const end=detail(b,'throughMid');
  voussoirs(b,3.566,3.681,.189,.65,5.651,15,ink[2],gilt);
  for(let i=-1;i<=1;i++) {
    const x=i*1.086;
    const y=6.171+.693*Math.abs(i);
    b.cyl(.044,.044,8.91-y,5,bronze,x,y,0);
    bell(b,x,y,0,i===0?.91:.509);
  }
  end();
}

function outpost(k:Kit,style:Temple,color:number):void {
  const b=k.b;
  b.cyl(.118,.171,4.758,7,redwood,0,-.219,0);
  b.cyl(.318,.419,.772,7,marble,0,-.348,0);
  b.box(.133,.121,1.659,redwood,0,4.431,.478);
  b.cyl(.028,.028,.411,5,night,0,4.021,.961);
  b.beam(V(0,3.655,0),V(0,4.424,.846),.124,bronze);
  k.lantern(0,3.677,.961,1.538,color);
  const mid=detail(b,'throughMid');
  b.cyl(.211,.338,.307,7,bronze,0,.411,0);
  b.cyl(.181,.221,.162,7,ink[style],0,.706,0);
  b.cyl(.189,.191,.092,7,gilt,0,.857,0);
  b.cyl(.17,.226,.167,7,enamel[style],0,4.467,0);
  b.cone(.182,.446,7,gilt,0,4.626,0);
  b.cyl(.14,.046,.134,6,bronze,0,3.241,.961);
  b.cyl(.024,.024,.211,5,hemp,0,3.058,.961);
  b.cone(.092,.311,6,ink[style],0,2.916,.961);
  mid();
  const close=detail(b,'near');
  for (let i=0;i<4;i++){
    b.ring(.125,.021,4,8,hemp,0,3.937+i*.049,0);
    b.ring(.162,.026,4,8,hemp,0,1.083+i*.048,0);
  }
  close();
}

export function arcades(z:Zone,id:string,k:Kit,style:Temple,color:number):void {
  const b=k.b,c=k.cloth;
  const center=k.world(0,0,0);
  const tops:Vector3[]=[];
  for(let i=0;i<9;i++) {
    const {a,x,z:d,h,tall}=tower(style,i);
    const yaw=-PI/2-a;
    b.push().translate(x,0,d).rotateY(yaw);
    c.push().translate(x,0,d).rotateY(yaw);
    spire(b,c,style,h,tall);
    const rod=h-1.459;
    b.box(.094,.117,.597,bronze,0,rod,.791);
    b.beam(V(0,rod-.389,.607),V(0,rod,.962),.071,gilt);
    b.pop();
    c.pop();
    k.solid(x,2.365,d,.75,4.835,.75,'stone');
    const r=radius-.984;
    k.banner(Math.cos(a)*r,rod,Math.sin(a)*r,tall?1.394:.977,
      Math.min(rod-3.241,h*.399),tall?0xfff1be:dye[style],tall?dye[style]:trim[style],yaw);
    tops.push(k.world(x,h-.116,d));
    if(i%3===0) {
      const m=a+PI/9;
      const r=radius*Math.cos(PI/9);
      b.push().translate(r*Math.cos(m),0,r*Math.sin(m)).rotateY(PI/2-m);
      if(style===0) hearth(b);
      else if(style===1) harp(b);
      else choir(b);
      b.pop();
    }
  }
  const island=z.isl(id);
  for(let i=0;i<9;i++){
    const a=i*TAU/9+style*.7+.35;
    // Keep the broad signal current south of Gale's towers free
    // of rigid lantern posts all the way through the finish.
    const r=style===1&&i<3 ? 20.844 : 17.5;
    const p=z.pt(id,Math.cos(a)*r,Math.sin(a)*r);
    if (island.topY(p.x,p.z)===null) continue;
    z.h.world.addClearing(id,p.x,p.z,1.2);
    k.at(p.x,p.y,p.z);
    k.solid(0,2,0,.14,2,.14);
    outpost(k.at(p.x,p.y,p.z,-PI/2-a),style,i%2?C.glowWarm:color);
    // The drum turns in local space but the outer procession stays
    // aligned with the coast. Tie to the nearest capital in world space.
    const nearest=Math.round((a+style*.7)*9/TAU)%9;
    k.at(0,0,0).bunting(V(p.x,p.y+4,p.z),tops[nearest],8,.689,
      [dye[style],0xffedc3,trim[style],0xffdf86,C.rose]);
  }
  k.at(center.x,center.y,center.z,style*.7);
}
