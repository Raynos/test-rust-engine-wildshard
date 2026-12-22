// A vein of quartz trapped in a tilted bed. Bone space, outward along
// -Z. All six sockets share the cuts, with handed and joint-specific
// growth. Each transverse cut creates two *closed* pieces with mated
// faces. The same piece numbers drive the in-place cracks and the fall.
import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';

type Point=THREE.Vector3;
type Face=[number,number,number,number];
export const QUARTZ_PALETTE=24;

export interface CrystalCut {
  centre:Point;
  extent:number;
  points:Point[];
  /** Amount of damage at which this section leaves the joint. */
  threshold:number;
}

export function growQuartz(index:number,radius:number) {
  const rand=mulberry32(83218+347*index), side=index%2===0?1:-1;
  const chest=index>=4, rear=index>=2&&!chest;
  const position:number[]=[],normal:number[]=[],facets:number[]=[],piece:number[]=[];
  const cuts:CrystalCut[]=[];
  const vector=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z);
  const origin=vector(0,0,0),n=origin.clone(),q=origin.clone();
  const pi=Math.PI, lean=side*(chest?.74:rear?-.32:.13);
  const axis=vector(0,0,1);
  const orient=(p:Point)=>p.applyAxisAngle(axis,lean).multiplyScalar(radius);
  let part=0;
  function triangle(a:Point,b:Point,c:Point,inside:Point,tone:Face) {
    n.subVectors(b,a).cross(q.subVectors(c,a));
    if(n.dot(q.subVectors(a,inside))<0){n.negate();const v=b;b=c;c=v;}
    n.normalize();
    for(const p of [a,b,c]){
      position.push(p.x,p.y,p.z);
      normal.push(n.x,n.y,n.z);
      facets.push(...tone);
      piece.push(part);
    }
  }
  function quad(a:Point,b:Point,c:Point,d:Point,inside:Point,tone:Face) {
    triangle(a,b,c,inside,tone);
    triangle(c,d,a,inside,tone);
  }
  function mean(ring:Point[]){
    const p=origin.clone();
    for(const point of ring)p.add(point);
    return p.divideScalar(ring.length);
  }
  // Low broken inclusions surround the main growth. Each intrusion is
  // buried at its root and exposes a dark cross-section at the top.
  for(let i=0;i<35;i++){
    const a=i*2.39996,r=.31+.34*rand(),w=.05+.098*rand();
    const x=Math.cos(a)*r,y=Math.sin(a)*r*1.18,h=.063+.22*rand();
    const base=Array.from({length:5},(_,j)=>{
      const t=j*2*pi/5+rand()*.28;
      return orient(vector(x+Math.cos(t)*w,y+Math.sin(t)*w,.35));
    });
    const top=base.map(v=>v.clone().multiplyScalar(1+rand()*.24).setZ(-(h+rand()*.08)*radius));
    const inside=mean([...base,...top]);
    for(let k=0;k<base.length;k++){
      const b=(k+1)%base.length;
      const tone:Face=[k===2&&i%3===0?1:0,.54+.37*rand(),.17,i];
      quad(base[k],base[b],top[b],top[k],inside,tone);
      triangle(mean(top),top[k],top[b],inside,[i%4===1?2:0,.58+.19*rand(),.27,i]);
    }
  }

  // The prism has an asymmetric termination and an oblique plane across
  // every break. Shape the same little worn chamfer into all long edges.
  function prism(x:number,y:number,dx:number,dy:number,dz:number,width:number,parts:number,threshold=1) {
    const base=vector(side*x,y,.085), along=vector(side*dx,dy,-dz);
    const cross=vector(0,0,1).cross(along).normalize();
    const deep=cross.clone().cross(along).normalize();
    const turn=.08+rand()*.6, tilt=(rand()-.5)*.89;
    const edges=Array.from({length:6},(_,j)=>{
      const a=turn+j*pi/3+.08*rand();
      const w=width*(.79+.36*rand());
      return cross.clone().multiplyScalar(w*Math.cos(a)).addScaledVector(deep,.85*w*Math.sin(a));
    });
    const angles=edges.flatMap((v,i)=>[v.clone().lerp(edges[(i+5)%6],.061),v.clone().lerp(edges[(i+1)%6],.061)]);
    const ring=(t:number,w:number,slope:number)=>angles.map(v=>{
      const offset=(v.dot(cross)*slope+v.dot(deep)*tilt)/along.length();
      return orient(base.clone().addScaledVector(along,t+offset*w).addScaledVector(v,w));
    });
    let a=ring(-.15,.8,-.1);
    const b=ring(.24,1,.23);
    const shaft=Array.from({length:parts},(_,j)=>j===parts-1?ring(.78,.88,.32):
      ring(.24+.54*(j+.73)/parts,.99-.12*j/parts,(j%2===0?-.38:.32)));
    const cap=ring(.89+.18*rand(),.08+.25*rand(),.64);
    const lip=cross.clone().multiplyScalar(radius*width*(rand()-.5));
    for(const pt of cap)pt.add(lip);
    const tone=.74+.24*rand(),id=rand()*17;
    for(let j=-1;j<parts;j++) {
      const end=j===parts-1;
      const top=j<0?b:shaft[j];
      const points=end?[...a,...top,...cap]:[...a,...top];
      const centre=mean(points);
      if(j>=0){
        const extent=Math.max(...points.map(p=>p.distanceTo(centre)));
        part=cuts.push({centre,extent,points,threshold:end?threshold:1});
      }else part=0;
      for(let k=0;k<a.length;k++){
        const next=(k+1)%a.length;
        // 0 matrix, 1 sulphide, 2 quartz, 3 fresh cleavage, 4 bevel.
        const face=tone*(.41+.61*Math.sin(id+Math.ceil(k/2)*1.86)**2);
        const bevel=k%2===0;
        quad(a[k],a[next],top[next],top[k],centre,[bevel?4:2,face,j<0?.24:.83,id]);
        if(end)quad(top[k],top[next],cap[next],cap[k],centre,[bevel?4:2,face,1,id]);
      }
      for(const rim of [a,end?cap:top]){
        const hub=mean(rim);
        for(let k=0;k<a.length;k++)triangle(rim[k],rim[(k+1)%a.length],hub,centre,
          [rim===cap?4:3,tone,rim===cap?1:.68,id]);
      }
      a=top;
    }
  }
  // The longer central growth is counterbalanced by two low blades.
  // The rear shins carry a broader fork. The breast has paired inward
  // slashes visible in the short vent between beam and roar.
  prism(.03,-.44,rear?.18:-.06,chest?1.38:1.5,.76,.278,3);
  prism(-.05,.32,chest?-.54:-.27,rear?-.99:-1.16,.82,.199,2);
  prism(.23,-.28,chest?.48:.23,rear?1.28:1.02,.67,rear?.217:.164,2);
  prism(-.31,-.36,rear?-.2:-.4,chest?.69:.89,.67,.185,2);
  prism(-.11,-.28,-.67,.32,.47,.146,1,.59);
  prism(.12,.2,.6,-.57,.72,.163,2);
  prism(-.14,.12,-.46,-.72,.59,.144,1);
  prism(.09,.2,.26,-1.16,.62,.153,2);
  prism(-.33,.2,-.057,.55,.51,.11,1,.8);
  prism(.45,-.04,.34,.43,.46,.11,1);
  prism(-.33,.22,-.33,-.31,.56,.09,1,.56);
  prism(.14,-.21,.51,.08,.59,.077,1,.49);
  prism(-.27,.31,-.44,.28,.46,.069,1,.76);
  if(cuts.length>=QUARTZ_PALETTE)throw Error('Quartz palette exhausted');
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
  geometry.setAttribute('aFacet',new THREE.Float32BufferAttribute(facets,4));
  geometry.setAttribute('aPiece',new THREE.Float32BufferAttribute(piece,1));
  geometry.computeBoundingSphere();
  return {geometry,cuts};
}
