// The water line runs through this herbarium. Fresh blades, runners and
// broken summer growth share the wind and depth of the grove above them.
import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Rng } from '../../core/math.ts';
import { POOL } from '../zone.ts';
import type { Grove } from './dateGrove.ts';
import type { Area } from './kit.ts';

type Shoot={a:number; radius:number; height:number; head:boolean; dry:boolean; seed:number; light:number};
const plots=new WeakMap<Area,Shoot[]>();
const tau=2*Math.PI;

/** Keep the town's layout and tint streams exactly where the old reeds
 * left them. The order of the palm, wall, wheel and shade rolls matters. */
export function sowBank(A:Area) {
  const r=A.rng, shoots:Shoot[]=[];
  for(let i=0;i<14;i++){
    const centre=i*tau/14+r()*.3;
    if(centre>5.3||centre<.5)continue;
    const strong=(i===2||i===3||i===8||i===10);
    for(let j=0;j<9;j++){
      const direction=r()*tau, span=Math.sqrt(r());
      const a=centre+Math.sin(direction)*span*(strong?.178:.141);
      const radius=POOL.r-.14+Math.cos(direction)*span*1.04;
      const height=(1.06+r()*.79)*(strong?1.26:1.03);
      const seed=Math.floor(r()*72847+r()*56021+r()*13574);
      const dry=r()<.21,head=r()<.34;
      shoots.push({a,radius,height,dry,head,seed,light:.77+.52*A.props.rng()});
    }
  }
  // Wide backs of old stools grow right up to the stall. The inner
  // bend is cut back at the steps and where the porters dip their cups.
  const runners=mulberry32(701479);
  for(const [start,n,spread] of [[.39,12,.27],[.79,11,.19],[1.29,8,.22],[2.64,12,.28],[4.75,9,.21],[5.77,6,.11]]) {
    for(let j=0;j<n;j++){
      const a=start+spread*(j+runners())/n;
      const radius=9.58+.87*runners()+.23*Math.sin(j*.49);
      const height=(1.23+.79*runners())*(start<1?1.37:1.08);
      shoots.push({a,radius,height,dry:runners()<.18,head:runners()<.38,seed:Math.floor(runners()*91738),light:1.+runners()*.61});
    }
  }
  plots.set(A,shoots);
}

type Levels=[number[],number[],number[]];
const quad=(o:number[],a:number,b:number,c:number,d:number)=>o.push(a,c,b,b,c,d);
const v=()=>new THREE.Vector3();
const axis=(a:number)=>new THREE.Vector3(Math.cos(a),0,Math.sin(a));
const up=new THREE.Vector3(0,1,0);
const palette=[0x6a792e,0x637339,0x314f34,0x607339,0x798337,0x466332];
const litter=[0xac722b,0xb98e49,0x856139,0x92642c];

/** A rolled blade opens out along a vein. The old outer ones turn back
 * first. An open tip follows the same wind in the shadow and the water. */
function blade(g:Grove,r:Rng,levels:Levels,close:number[],root:THREE.Vector3,angle:number,
  h:number,dry:boolean,broad:boolean,fallen:boolean,light:number,index:number) {
  const fan=axis(angle),edge=axis(angle+Math.PI*.5);
  const lean=fallen?.44+r()*.53:broad?.24+r()*.56:.054+r()*.29;
  const sag=fallen?.95+.28*r():broad?.38+.79*r():r()*.48;
  const width=(.016+r()*.015)*(broad?1.74:1);
  const wave=.042+r()*.117,twist=(r()-.5)*2.35;
  const phase=tau*r(),flex=(.111+r()*.109)*Math.min(1.51,h);
  const colors=dry?litter:palette;
  const body=colors[Math.floor(r()*colors.length)];
  const tip=dry?0xe4b36a:r()<.63?0xa19d44:0x859c3e;
  const bleach=.53+.36*r();
  // The sides of the fold are distinct in the first two metres. The
  // farther cuts use existing vertices so a moving tip never jumps.
  let base=0;
  for(let i=0;i<=6;i++){
    const t=i/6;
    const line=root.clone().addScaledVector(up,h*(t-sag*t**3*.74))
      .addScaledVector(fan,h*lean*t*(.21+.79*t))
      .addScaledVector(edge,h*wave*Math.sin(3.79*t)*t);
    const wide=edge.clone().multiplyScalar(Math.cos(t*twist)).addScaledVector(fan,Math.sin(t*twist));
    const tangent=fan.clone().multiplyScalar(lean*(.21+1.58*t)).addScaledVector(up,1-2.22*sag*t*t)
      .addScaledVector(edge,wave*(Math.sin(3.79*t)+3.79*t*Math.cos(3.79*t))).normalize();
    const normal=v().crossVectors(tangent,wide).normalize();
    const w=width*(.84+.16*Math.sin(1.1+t*3.47))*(1-t**3.7)+.0009;
    for(let side=-1;side<=1;side++){
      const p=line.clone().addScaledVector(wide,w*side).addScaledVector(normal,side===0?w*.31:0);
      const n=normal.clone().addScaledVector(wide,side*.39).normalize();
      const tint=t>bleach?tip:body;
      const value=light*(.42+.82*Math.sqrt(t))*(side===0?1.13:side>0?.91:1.04);
      const id=g.vertex(p,n,tint,value,side,t,7,flex*t**1.7,phase,t*.84);
      if(!i&&side===-1)base=id;
    }
  }
  for(let j=0;j<6;j++){
    const a=base+j*3;
    quad(close,a,a+1,a+3,a+4);
    quad(close,a+1,a+2,a+4,a+5);
    if(j%2===0)quad(levels[0],a,a+2,a+6,a+8);
  }
  if(index%3!==2){
    for(const j of [0,3]){
      const a=base+j*3;
      quad(levels[1],a,a+2,a+9,a+11);
    }
  }
  if(index%3===0&&!fallen) {
    quad(levels[2],base,base+2,base+12,base+14);
    levels[2].push(base+12,base+19,base+14);
  }
}

function spike(g:Grove,r:Rng,levels:Levels,close:number[],root:THREE.Vector3,angle:number,h:number,fuzz:boolean){
  const lead=axis(angle);
  const lean=.07+h*.113*r();
  const phase=r()*tau;
  const radius=fuzz?.025:.031;
  const length=.148+r()*.21;
  const stalk=(s:number)=>root.clone().addScaledVector(up,s*h).addScaledVector(lead,lean*s*s);
  // The tip of a broken rush and the stem that carries it bend together.
  const ring=(s:number,w:number,col:number,k:number)=>{
    let base=0;
    for(let j=0;j<5;j++){
      const n=axis(j*tau/5+angle);
      const p=stalk(s).addScaledVector(n,w);
      const id=g.vertex(p,n,col,k,j/5,s,8,s*s*.132,phase,s*.29);
      if(!j)base=id;
    }
    return base;
  };
  const top=1+length/h;
  const rings=[ring(0,.014,0x455521,.61),ring(.69,.0085,0x8c8a3e,.87),
    ring(1,.009,0xa69048,1),ring(1+.029/h,radius,0x653c22,.66),
    ring(top-.025/h,radius,0x995533,1),ring(top,.007,0xae7943,1.11),
    ring(top+.064/h,.001,0xd4984d,1)];
  for(let j=1;j<rings.length;j++)for(let k=0;k<5;k++){
    const a=rings[j-1],b=rings[j],next=(k+1)%5;
    quad(close,a+k,a+next,b+k,b+next);
    if(j!==1&&j!==3&&j!==6){
      const from=j===2?rings[0]:j===4?rings[2]:a;
      quad(levels[0],from+k,from+next,b+k,b+next);
    }
  }
  for(const k of [0,1]){
    const b=rings[0],m=rings[3],t=rings[4];
    for(const o of [levels[1],levels[2]]){
      quad(o,b+k,b+k+2,m+k,m+k+2);
      quad(o,m+k,m+k+2,t+k,t+k+2);
    }
  }
  if(!fuzz)return;
  for(let j=0;j<24;j++){
    const across=axis(angle+j*2.4),normal=v().crossVectors(across,up);
    const s=1+r()*length/h;
    const bract=stalk(s),end=bract.clone().addScaledVector(across,.021+.085*r()).addScaledVector(up,.05+.136*r());
    const vane=(p:THREE.Vector3,t:number,side:number)=>{
      const pos=p.clone().addScaledVector(normal,side*.013);
      return g.vertex(pos,across,0xe3b764,.75+.49*t,side,t,9,s*s*.132,phase,s*.29);
    };
    const ids=[vane(bract,0,-1),vane(bract,0,1),vane(end,1,0)];
    close.push(...ids);
    if(j%2===0)levels[0].push(...ids);
    if(j%5===0)levels[1].push(...ids);
  }
}

export function growBank(g:Grove,A:Area) {
  const shoots=plots.get(A);
  if(!shoots)return;
  plots.delete(A);
  for(const {a,radius,height,head,dry,seed,light} of shoots){
    const r=mulberry32(seed);
    const levels:Levels=[[],[],[]],close:number[]=[];
    const root=(angle:number,d:number)=>{
      const x=POOL.x+d*Math.cos(angle),z=POOL.z+d*Math.sin(angle);
      return new THREE.Vector3(x,A.h(x,z)-.093,z);
    };
    const broad=radius<9.94&&r()<.59;
    const h=height*(broad?.79:1);
    const clump=root(a,radius);
    const count=9+Math.floor(r()*9);
    for(let i=0;i<count;i++) {
      const direction=a+2.39996*i+r()*.61;
      const old=i>=count-3 && r()<.81;
      const offset=axis(direction).multiplyScalar((.04+.179*r())*i/count);
      const p=clump.clone().add(offset);
      p.y=A.h(p.x,p.z)-.096;
      blade(g,r,levels,close,p,direction,h*(.66+r()*.45)*(old?.74:1),old||dry,broad,old,light,i);
    }
    if(head)spike(g,r,levels,close,clump,a,h*(1.03+r()*.19),r()<.41);
    // Short secondary runners follow the cracks up the damp shoulder.
    // Leave gaps between the original stools for drinking and hoofprints.
    if(r()<.78){
      const bank=root(a+(r()-.5)*.12,10.08+r()*.97);
      for(let j=0;j<8;j++)
        blade(g,r,levels,close,bank,a+2.4*j,.23+.48*r(),r()<.56,true,j>4,light,j);
    }
    // At the sun's texel width several low blades cast into the same
    // footprint. The taller, separate stalks still cast their full fan.
    g.part(levels,h>1.55?1:2,close);
  }
}
