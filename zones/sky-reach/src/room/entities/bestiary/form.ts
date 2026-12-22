/** Curved profiles, tapered crests, fur locks, scales and eyes for the Reach.
 * Points are in the creature's bind pose. Rigid strokes inherit the current
 * joint. Long skin panels can change joints at each successive section. */
import { Vector3 } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Kind, Paint } from '../../util/meshBuilder.ts';
import { clamp } from '../../util/noise.ts';

export type Point=Vector3;
export type Bone=(n:string)=>number;
export type Builder=(b:MeshBuilder,bone:Bone,near:boolean)=>void;
export const V=(x=0,y=0,z=0)=>new Vector3(x,y,z);
export const sides=[-1,1] as const;
export const TAU=Math.PI*2;
export const fur=24, feather=25, nacre=26;
export const ink=0x29192b;
export const ivory=0xffedc3;
export const brass:Paint={color:[0x934323,0xffc865],kind:KIND.metal};
export const glint:Paint={color:0xfff5d9,kind:KIND.glow,emissive:1.25};
export const lining:Paint={color:0x43202f,finish:20};
export const wool=(a:number,b?:number):Paint=>({color:b?[a,b]:a,finish:fur,sss:.27,ao:[.66,1]});
export const coat=(a:number,b?:number):Paint=>({color:b?[a,b]:a,finish:20,ao:[.72,.99]});
export const glow=(color:number,emissive=.94):Paint=>({color,kind:KIND.glow,emissive});
export const tint=(a:number,b:number,t:number)=>{
  const l=(s:number)=>Math.round(clamp((a>>s&255)*(1-t)+(b>>s&255)*t,0,255));
  return (l(16)<<16)|(l(8)<<8)|l(0);
};

type Contour={
  color:number; tip?:number; underside?:number; sides?:number;
  kind?:Kind; finish?:number; emissive?:number; sss?:number; ao?:number;
  aspect?:number; axis?:Vector3; twist?:number;
  ribs?:number; flutes?:number;
};
export type Joint=[x:number,y:number,z:number,radius:number,aspect?:number];
const dir=V(),east=V(),north=V(),n=V(),p=V();
const pos=(q:Joint)=>V(q[0],q[1],q[2]);

export function loft(b:MeshBuilder,path:Joint[],o:Contour){
  const base=b.vertexCount,seg=o.sides??8,count=path.length-1;
  east.copy(o.axis??V(1,0,0));
  const begin=pos(path[0]),end=pos(path[count]);
  if(begin.distanceToSquared(end)<1e-12 && path.length===2)return;
  for(let i=0;i<=count;i++){
    const q=path[i];
    const lo=path[Math.max(0,i-1)],hi=path[Math.min(count,i+1)];
    dir.set(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2]);
    const travel=Math.max(.00001,dir.length());
    dir.divideScalar(travel);
    if(Math.abs(dir.dot(east))>.986)east.set(Math.abs(dir.z)>.94?1:0,0,1);
    east.addScaledVector(dir,-east.dot(dir)).normalize();
    north.crossVectors(dir,east).normalize();
    const aspect=q[4]??o.aspect??1;
    const slope=(lo[3]-hi[3])/travel;
    const t=i/count;
    const col=o.tip===undefined?o.color:tint(o.color,o.tip,t);
    for(let j=0;j<seg;j++){
      const a=j/seg*TAU+(o.twist??0)*t;
      const cs=Math.cos(a),sn=Math.sin(a);
      const fluting=(o.flutes??0)*Math.cos(a*(o.ribs??4)+t*2.43);
      const radius=q[3]*(1+fluting);
      p.set(q[0],q[1],q[2]).addScaledVector(east,cs*radius).addScaledVector(north,sn*radius*aspect);
      n.copy(east).multiplyScalar(cs).addScaledVector(north,sn/aspect).addScaledVector(dir,slope).normalize();
      const skin=o.underside!==undefined?tint(col,o.underside,clamp(.32-n.y*.86,0,1)):col;
      const shade=.977+.023*Math.sin(a*3.18+t*2.41)+fluting*.64;
      const occ=(o.ao??1)*(.74+.23*Math.sin(t*1.36))*(.88+.12*n.y);
      b.rawVertex(p.x,p.y,p.z,n.x,n.y,n.z,
        (skin>>16&255)/255*shade,(skin>>8&255)/255*shade,(skin&255)/255*shade,
        occ,o.kind??0,0,o.emissive??0,o.sss??.14,undefined,o.finish??0);
      if(!i)continue;
      const prev=base+(i-1)*seg;
      const a0=prev+j,a1=prev+(j+1)%seg;
      b.rawTri(a0,a1,a0+seg);b.rawTri(a0+seg,a1,a1+seg);
    }
  }
  const cap=base+count*seg;
  for(let i=1;i<seg-1;i++){
    b.rawTri(base,base+i+1,base+i);
    b.rawTri(cap,cap+i,cap+i+1);
  }
}

export function curl(b:MeshBuilder,a:Point,c:Point,z:Point,r:number,end:number,o:Contour,steps=5){
  const path:Joint[]=[];
  for(let j=0;j<=steps;j++){
    const t=j/steps, m=1-t;
    p.copy(a).multiplyScalar(m*m).addScaledVector(c,2*t*m).addScaledVector(z,t*t);
    path.push([p.x,p.y,p.z,end+(r-end)*Math.pow(m,.81)]);
  }
  loft(b,path,o);
}

export function lock(b:MeshBuilder,a:Point,c:Point,z:Point,r:number,col:number,top:number,axis?:Point,aspect=.47,full=true){
  curl(b,a,c,z,r,r*.013,{color:col,tip:top,aspect,axis,sides:full?7:5,twist:.37,flutes:.076,finish:fur,sss:.33},full?4:3);
}

export function pebble(b:MeshBuilder,x:number,y:number,z:number,rx:number,ry:number,rz:number,paint:Paint,seg=12){
  b.push().translate(x,y,z).scale(rx,ry,rz);
  b.sphere(1,seg,Math.max(5,Math.round(seg*.72)),paint);
  b.pop();
}

/** Glossy coloured iris recessed in a dark limbal ring. In local eye space
 * the gaze points down +Z. A second small, cold glint catches the sky. */
export function eye(b:MeshBuilder,side:number,x:number,y:number,z:number,yaw:number,r:number,iris:number,
    aspect=1,near=true,pupil=.55){
  const seg=near?16:8;
  b.push().translate(x,y,z).rotateY(yaw).scale(r,r*aspect,r);
  pebble(b,0,0,0,1.11,1.05,.51,{color:0x1e1428,finish:19},seg);
  pebble(b,-side*.051,-.052,.154,.906,.895,.47,{color:[iris,tint(iris,0x271a31,.53)],finish:22},seg);
  pebble(b,-side*.071,.025,.444,pupil,.704,.23,{color:0x100c22,finish:22},seg);
  b.sphere(.174,7,5,glint,.293,.362,.647);
  if(near){
    b.sphere(.072,6,4,{color:0xc6edff,emissive:.39},-.37,-.38,.586);
    b.push().translate(0,-.045,.39).rotateZ(3.94).scale(.832,.82,.65);
    b.torus(1,.039,5,11,{color:tint(iris,ivory,.61),finish:22},0,0,0,1.24);
    b.pop();
  }
  b.pop();
}
