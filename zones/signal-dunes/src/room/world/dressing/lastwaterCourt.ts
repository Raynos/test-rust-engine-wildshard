// In the old square the four radial water courses still lead to the rim.
// The inner end of each is glazed. The outer stones wear down into dust.
import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import { S } from './kit.ts';
import type { Area, Batch } from './kit.ts';
import { POOL } from '../zone.ts';

type Point = [number,number];
const center:Point = [-4.67,14.32];
const tau = Math.PI*2;
const pale = 0xe6bb84, green = 0x478383, blue = 0x355065, gold = 0xe99b49;
const clay = [0xc98a5c,0xbb8759,0xc79567,0xb0724f,0xad6844,0xcb8d60];
const pick = (n:number) => clay[Math.floor(n*clay.length)];

export function waterCourt(A:Pick<Area,'h'>, b:Batch) {
  const roll = mulberry32(0xf04a);
  const [cx,cz] = center;
  const radial = (angle:number,r:number):Point => [cx+r*Math.sin(angle),cz+r*Math.cos(angle)];
  // Four corners ordered around the upward face. One sunken ring keeps
  // every outside edge in the sand. Pack a group into each prop tile.
  const p:number[]=[], tone:number[]=[], uv:number[]=[], faces:number[]=[];
  const flush=()=>{
    if(!faces.length)return;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(tone,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setIndex(faces);
    g.computeVertexNormals();
    b.add(g,null,{surf:S.STONE,ground:null});
    g.dispose();
    p.length=tone.length=uv.length=faces.length=0;
  };
  function piece(c:Point[], pigment:number, erosion:number) {
    const mx=c.reduce((n,v)=>n+v[0],0)*.25, mz=c.reduce((n,v)=>n+v[1],0)*.25;
    if(c.some(([x,z])=>Math.hypot(x-POOL.x,z-POOL.z)<11.85))return;
    const height = .028+.008*roll()-.047*erosion;
    if(height<-.011)return;
    const dye=new THREE.Color(pigment);
    // Ambient shelter from the two great sails. Let the sun shadow map
    // cast the actual moving edge, keeping the edge of the clay light.
    const shelter = Math.min(1,Math.max(0,Math.min(mx+10.2,3.8-mx,mz-5.8,21.28-mz)/3.1));
    const salt = .93+roll()*.27;
    const vitrified = pigment===green || pigment===blue;
    const worn = Math.max(0,Math.min(1,erosion*1.2));
    const tilt = (roll()-.5)*.048*worn;
    const add=(x:number,z:number,h:number,u:number,v:number,t:number)=>{
      p.push(x,A.h(x,z)+h,z);
      const value=t*salt;
      tone.push(dye.r*value*(1-.17*shelter),dye.g*value*(1-.153*shelter),dye.b*value*(1-.139*shelter));
      uv.push((vitrified?1032.5:1030.5)+u,.5+v);
    };
    const start=p.length/3;
    add(mx,mz,height,0,0,1);
    for(const rim of [false,true]){
      for(let i=0;i<4;i++){
        const [px,pz]=c[i];
        const t=rim ? .986 : .88+.081*roll()-.055*worn;
        const u=i<2?-.5:.5, v=i===0||i===3?-.5:.5;
        add(mx+(px-mx)*t,mz+(pz-mz)*t,rim ? -.024 : height-.001-.005*roll()+tilt*(u-v),u*t,v*t,rim ? .47 : .86+roll()*.17);
      }
    }
    for(let i=0;i<4;i++){
      const a=start+i+1, d=start+(i+1)%4+1;
      faces.push(start,a,d,a,a+4,d,d,a+4,d+4);
    }
  }
  // The design has four equal arms. Stagger the joints in the broad
  // outer rings and break up the last course where carts cross.
  const rings = [
    [.11,.43,8],[.43,.61,8],[.61,1.06,16],[1.06,1.42,16],
    [1.42,1.83,24],[1.83,2.12,24],[2.12,2.63,32],[2.63,2.85,32],
    [2.85,3.4,32],[3.4,3.89,40],[3.89,4.12,48],[4.12,4.68,48],
  ];
  for(const [row,[a,z,n]] of rings.entries()){
    const stride=tau/n;
    for(let i=0;i<n;i++){
      const ang=(i-(row>=8 && row%2?0:.5))*stride-.19;
      const spoke = i%(n/4)===0;
      let pigment=pick(roll());
      if(row===0||row===7) pigment=spoke?pale:blue;
      if(row===1) pigment=gold;
      if(row>=2&&row<=6) {
        const j=i%(n/4);
        const side=Math.min(j,n/4-j);
        pigment=spoke?gold:side===1?green:side===2?blue:pigment;
        if(row===5&&!spoke)pigment=side===1?pale:blue;
      }
      if(row===10) pigment=i%3===0?green:pale;
      if(row===11 && roll()<.11)continue;
      const inEdge=a+.006, outEdge=z-.011;
      piece([radial(ang,inEdge),radial(ang,outEdge),radial(ang+stride,outEdge),radial(ang+stride,inEdge)],
        pigment,row===11?roll()*.69:roll()*.091);
    }
  }
  flush();
  // Toward Fenn, the hall and the steps of the well. Each path ends
  // separately so that a wind-blown verge can cross the last few rows.
  for(const [angle,length,width] of [[-.347,13.18,7],[Math.PI-.22,11.87,5],[-1.64,5.19,5],[1.71,15.13,5]]){
    const along = (u:number,d:number):Point=>[
      cx+d*Math.sin(angle)+u*Math.cos(angle),cz+d*Math.cos(angle)-u*Math.sin(angle)];
    for(let near=4.72;near<length;){
      const far=Math.min(length,near+.31+.278*roll());
      if(far-near<.09)break;
      const row = .48+.08*roll(), shift = (roll()-.5)*.33;
      for(let i=0;i<width;i++){
        const side=Math.min(i,width-i-1);
        const wear = (side===0 ? .72 : side===1 ? .22 : 0) + Math.max(0,1-(length-far)/2.4)*.69;
        if(roll()<wear*.51)continue;
        const a=(i-width/2)*row+shift, d=a+row;
        const pigment = side===1 && roll()>.41 ? (roll()>.61 ? green : pale) : pick(roll());
        piece([along(a,near),along(a,far),along(d,far),along(d,near)],pigment,.12*roll()+wear*roll());
      }
      near=far+.004;
    }
    flush();
  }
}
