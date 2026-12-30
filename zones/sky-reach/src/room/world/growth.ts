/** Stems, braided roots and the ridges of a leaf. Written straight into an
 * island batch so even a whole grove can share one material and shadow. */
import { Vector3 } from 'three';
import { KIND } from '../util/meshBuilder.ts';
import type { Kind, MeshBuilder } from '../util/meshBuilder.ts';
import { ROUGH, SLIM, bends, long, sides } from '../../slim.ts';

type P=Vector3;
export const V=(x=0,y=0,z=0)=>new Vector3(x,y,z);
export function vertex(b:MeshBuilder,p:P,n:P,colour:number,ao:number,kind:Kind,scale=1,sway=0,glow=0,sss=0,finish=0){
  const v=scale/255;
  return b.rawVertex(p.x,p.y,p.z,n.x,n.y,n.z,((colour>>16)&255)*v,((colour>>8)&255)*v,(colour&255)*v,
    ao,kind,sway,glow,sss,undefined,finish);
}
const tangent=V(),cross=V(),side=V(),normal=V(),pos=V();
type Stem={
  r:number; end:number; sides:number; colour:number;
  tip?:number; flex?:number; twist?:number; grain?:number; kind?:Kind;
  spiral?:number; ao?:number; rib?:number;
};

/** Parallel transport keeps the limbs from turning inside out as they bend.
 * Sway is continuous along a whip, independent of how many bends it has. */
export function stem(b:MeshBuilder,points:P[],s:Stem) {
  const grown=Math.cbrt(Math.abs(b.m.determinant())),far=long(points,grown);
  const end=points.length-1,n=sides(s.sides,Math.max(s.r,s.end)*grown,far?ROUGH*2:ROUGH),base=b.vertexCount;
  const radiusAt=(j:number)=>s.end+(s.r-s.end)*(1-j/end)*(1-.24*Math.sin(j/end*Math.PI));
  const rings=s.spiral?points.map((_,j)=>j):bends(points,radiusAt,far?4:1);
  let row=-1;
  const type=s.kind??KIND.plain;
  for(const j of rings){
    row++;
    const t=j/end;
    tangent.subVectors(points[Math.min(j+1,end)],points[Math.max(0,j-1)]).normalize();
    if(!j||Math.abs(side.dot(tangent))>.999)side.set(.9,.4,.16);
    side.addScaledVector(tangent,-side.dot(tangent)).normalize();
    cross.crossVectors(tangent,side).normalize();
    const radius=radiusAt(j);
    for(let i=0;i<n;i++){
      const phase=i*Math.PI*2/n;
      const a=phase+(s.twist??0)*t;
      const ridge=1+(s.rib??.064)*Math.sin(phase*3.145+t*3.9);
      const tone=.91+.072*Math.cos(phase*3.145+t*2.27)+.037*Math.sin(j*1.34+i);
      normal.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(cross,Math.sin(a));
      pos.copy(points[j]).addScaledVector(normal,radius*ridge);
      if(s.spiral)pos.addScaledVector(side,Math.cos(t*13.4)*s.spiral*radius).addScaledVector(cross,Math.sin(t*13.4)*s.spiral*radius);
      vertex(b,pos,normal,t>.87?s.tip??s.colour:s.colour,(s.ao??1)*(.78+.22*Math.sin(t*2.74)),
        type,tone,(s.flex??0)*t*t,0,type===KIND.foliage?.35:0,s.grain??0);
      if(!row)continue;
      const a0=base+(row-1)*n+i,b0=base+(row-1)*n+(i+1)%n;
      b.rawTri(a0,b0,a0+n);
      b.rawTri(b0,b0+n,a0+n);
    }
  }
  const tip=base+n*row;
  for(let i=1;i<n-1;i++){
    if(!SLIM)b.rawTri(base,base+i+1,base+i); // the heel is always buried in something
    b.rawTri(tip,tip+i,tip+i+1);
  }
}

const back=V(),right=V(),left=V(),front=V(),up=V(),facing=V(),twist=V();
/** Six real surfaces with a lifted midrib. A turn exposes a cooler, silkier
 * underside. The long axis goes from heel to tip rather than upright. */
export function blade(b:MeshBuilder,heel:P,tip:P,width:number,bank:number,colour:number,flex:number,
  tone=1,kind:Kind=KIND.foliage,sss=.51){
  front.subVectors(tip,heel).normalize();
  side.set(front.z,0,-front.x);
  if(side.lengthSq()<.0001)side.set(1,0,0);
  side.normalize();
  up.crossVectors(front,side);
  twist.copy(side).multiplyScalar(Math.cos(bank)).addScaledVector(up,Math.sin(bank));
  facing.crossVectors(front,twist).normalize();
  back.copy(heel).lerp(tip,.49);
  right.copy(back).addScaledVector(twist,width*.47).addScaledVector(facing,-width*.16);
  left.copy(back).addScaledVector(twist,-width*.46).addScaledVector(facing,-width*.09);
  back.addScaledVector(facing,width*.16);
  for(let j=0;j<2;j++){
    if(j)facing.negate();
    normal.copy(facing);
    normal.y+=.4;
    normal.normalize();
    const m=tone*(j?.77:1);
    const i=vertex(b,heel,normal,colour,.67,kind,m*.78,flex*.58,0,sss);
    vertex(b,left,normal,colour,.93,kind,m*.87,flex*.84,0,sss);
    vertex(b,back,normal,colour,1,kind,m*1.07,flex*.89,0,sss);
    vertex(b,right,normal,colour,1,kind,m*.95,flex*.83,0,sss);
    vertex(b,tip,normal,colour,1,kind,m*1.18,flex,0,sss);
    if(SLIM){
      // the lifted midrib shares its neighbours' normal, so it never showed
      if(j){b.rawTri(i,i+3,i+1);b.rawTri(i+1,i+3,i+4)}else{b.rawTri(i,i+1,i+3);b.rawTri(i+1,i+4,i+3)}
    }else if(j){
      b.rawTri(i,i+2,i+1);b.rawTri(i,i+3,i+2);
      b.rawTri(i+1,i+2,i+4);b.rawTri(i+2,i+3,i+4);
    }else{
      b.rawTri(i,i+1,i+2);b.rawTri(i,i+2,i+3);
      b.rawTri(i+1,i+4,i+2);b.rawTri(i+2,i+4,i+3);
    }
  }
}
