import type { Vector3 } from 'three';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { PI, SIDES, TAU, V } from '../kitewick/craft.ts';
import { black, brass, chalk, clear, coal, edge, gilt, iron, ivory, patina, sea, sky, slate } from './palette.ts';

/** The chained ring is carried by the two iron cheeks on the axle.
 * The outgoing sockets follow the tilt of each individual storm tower. */
export interface ChainEyes {
  next: Vector3;
  prev: Vector3;
}

function shoulder(b:MeshBuilder, t:number, side:number):Vector3 {
  const sign = side > 0 ? 1 : -1;
  b.push().translate(-0.451,t,0).rotateY(side > 0 ? 0 : PI);
  b.pole(V(0,0,1.26),V(0,0,1.93),0.489,8,iron,0.276);
  b.pole(V(0,0,1.718),V(0,0,1.843),0.395,8,brass);
  b.push().translate(0,0,2.074).rotateY(PI/2);
  b.torus(0.374,0.131,5,12,iron);
  b.pop();
  const near = detail(b,'near');
  for (const s of SIDES) {
    b.pole(V(s*0.418,-0.525,1.391),V(s*0.183,0,1.804),0.099,6,edge,0.122);
    b.blob(0.133,0.12,0.12,0,gilt,s*0.21,0,1.88);
  }
  near();
  b.pop();
  return V(-0.451,t,sign*2.361).applyMatrix4(b.m);
}

/** Fluted outer facets remain when a drum faults. Offset their courses
 * so no single seam crosses the whole shaft. */
function flutes(b:MeshBuilder,height:number,short:boolean,index:number):void {
  const h = height - 2.53;
  const bottom = 1.264;
  const near = detail(b,'near');
  for (let j=0;j<8;j++) {
    if (index % 4 === j && short) continue;
    b.push().rotateY(j*PI/4 + PI/8);
    const steps = Math.max(2,Math.round(h/(1.171 + (j%3)*0.327)));
    for (let i=0;i<steps;i++) {
      if (!i && index % 2 === 0 && j===1) continue;
      const t=(i+0.5)/steps;
      b.push().translate(0,bottom+h*t,1.781-0.361*t).rotateX(-Math.atan(0.361/h));
      b.box(0.492-0.114*t,h/steps-0.034,0.31,i===0?coal:i===steps-1?chalk:slate);
      b.pop();
    }
    b.pop();
  }
  near();
}

/** Inset channel with an insulated copper conductor. The ceramic
 * collars break the long highlight beneath the main contact. */
function conductor(b:MeshBuilder,height:number,short:boolean,index:number):void {
  const h=height-2.538;
  b.push().translate(-1.751,1.218,0).rotateZ(-Math.atan(0.376/h)).rotateY(-PI/2);
  b.box(0.831,h,0.219,iron,0,h/2,0);
  b.box(0.262,h,0.123,patina,0,h/2,0.146);
  b.box(0.087,h,0.061,sky,0,h/2,0.212);
  const mid=detail(b,'throughMid');
  for (const s of SIDES) {
    b.pole(V(s*0.356,0,0.147),V(s*0.287,h,0.147),0.063,6,brass,0.058);
    b.beam(V(s*0.352,0.204,0.12),V(s*0.742,0.891,0.043),0.171,patina);
    b.beam(V(s*0.341,h,0.135),V(s*0.715,h-0.593,0.042),0.142,edge);
  }
  const anchor=short? h*0.476 : 2.426+index%3*0.473;
  b.box(0.861,0.473,0.428,black,0,anchor,0.198);
  b.cyl(0.274,0.273,0.767,8,patina,0,anchor-0.386,0.331);
  for(let j=0;j<5;j++) {
    const y=anchor-0.271+j*0.133;
    b.cyl(0.256,0.372,0.086,8,ivory,0,y,0.343);
  }
  b.ring(0.247,0.057,4,8,brass,0,anchor+0.419,0.333);
  mid();
  const close=detail(b,'near');
  for(let i=0;i<4;i++) {
    const y=(i+0.5)*h/4;
    if(Math.abs(y-anchor)>0.512) {
      b.box(0.737,0.042,0.188,gilt,0,y,0.209);
      b.box(0.161,0.125,0.047,edge,0,y,0.328);
    }
  }
  b.push().translate(0,Math.max(anchor*0.46,0.331),0.217).rotateZ(PI/4);
  b.box(0.497,0.497,0.106,gilt);
  b.box(0.376,0.376,0.147,sea);
  b.blob(0.16,0.16,0.164,0,sky,0,0,0.061);
  b.pop();
  close();
  b.pop();
}

function tooth(b:MeshBuilder,h:number,paint:Paint):void {
  const a=V(-0.278,0,0.278), c=V(0.278,0,0.278);
  const d=V(0.245,0,-0.362), e=V(-0.245,0,-0.362);
  const p=V(-0.092,h,0.451), q=V(0.092,h-0.132,0.442);
  b.quad(a,c,q,p,paint);
  b.tri(c,d,q,gilt);
  b.tri(a,p,e,edge);
  b.quad(e,p,q,d,brass);
}

function summit(b:MeshBuilder,h:number,index:number):void {
  const broken = h<10;
  b.push().translate(0,h,0);
  b.cyl(1.629,1.703,0.532,8,iron,0,-0.986,0);
  b.cyl(1.744,1.736,0.154,8,edge,0,-0.459,0);
  b.cyl(1.736,1.589,0.255,8,patina,0,-0.326,0);
  if (broken) {
    b.cyl(1.514,1.628,0.31,8,coal,0,-0.19,0);
    for(let i=0;i<5;i++) {
      b.push().rotateY(i*TAU/5);
      b.blob(0.726,0.691+0.392*Math.cos(i*3),0.582,0,slate,0,-0.026,0.85);
      b.pop();
    }
  } else {
    b.cyl(2.218,1.537,0.572,8,chalk,0,-0.214,0);
    b.cyl(2.327,2.311,0.169,8,brass,0,0.293,0);
    b.cyl(2.419,2.154,0.524,8,sea,0,0.457,0);
    b.cyl(2.194,2.474,0.131,8,iron,0,0.969,0);
    b.cyl(1.021,1.494,0.374,8,ivory,0,1.099,0);
  }
  const y=broken ? 0.428 : 1.501;
  b.cyl(0.884,0.768,0.437,8,iron,0,y-0.264,0);
  b.ring(0.871,0.123,4,12,brass,0,y+0.107,0);
  b.blob(0.697,broken?0.732:1.257,0.697,0,clear,0,y+0.824,0);
  const mid=detail(b,'throughMid');
  for(let j=0;j<8;j++) {
    b.push().rotateY(j*PI/4);
    if (!broken || (j+index)%3 === 1) {
      b.push().translate(0,y-0.029,0.793);
      tooth(b,j%2?0.815:1.579,patina);
      b.pop();
    }
    if (!broken && j%2===0) {
      b.push().translate(0,0.917,1.823);
      tooth(b,1.639 + 0.539*Math.sin(index*4+j),iron);
      b.pop();
    }
    b.pop();
  }
  mid();
  b.pop();
}

/** Local +X points out toward the rim. Small fractures expose the pairs
 * of bronze pins carrying the shoulders under the outer stone. */
export function tower(b:MeshBuilder,h:number,index:number):ChainEyes {
  const short = h<10;
  b.cyl(2.118,2.382,1.262,8,coal,0,-0.38,0);
  b.cyl(2.012,2.171,0.253,8,slate,0,0.874,0);
  b.cyl(1.924,2.046,0.226,8,patina,0,1.066,0);
  b.cyl(1.511,1.876,h-2.278,8,slate,0,1.229,0);
  b.cyl(1.733,1.532,0.364,8,iron,0,h-1.341,0);
  const mid=detail(b,'throughMid');
  b.cyl(2.049,2.101,0.107,8,brass,0,1.042,0);
  b.cyl(1.701,1.673,0.08,8,brass,0,h-1.146,0);
  const t=h-0.724;
  const next=shoulder(b,t,1),prev=shoulder(b,t,-1);
  mid();
  flutes(b,h,short,index);
  conductor(b,h,short,index);
  summit(b,h,index);
  return {prev,next};
}
