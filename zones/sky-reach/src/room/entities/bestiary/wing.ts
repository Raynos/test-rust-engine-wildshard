/** Continuous membranes across paired shoulder and carpus joints.
 * A wing runs from root to tip. The first point on each section is the
 * leading edge and the section travels over the back before the underside. */
import type { BufferGeometry } from 'three';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { smoothstep } from '../../util/noise.ts';
import { TAU, V } from './form.ts';

export function wingSkin(first:number, shoulder:number, wrist:number, spring:number, bend:number){
  return (geo:BufferGeometry)=>{
    const position=geo.getAttribute('position');
    const index=geo.getAttribute('skinIndex'),weight=geo.getAttribute('skinWeight');
    for(let i=0;i<position.count;i++){
      const joint=index.getX(i);
      if(joint<first || joint>=first+4)continue;
      const inner=joint<first+2?first:first+2;
      const x=Math.abs(position.getX(i));
      const lift=smoothstep(shoulder-spring,shoulder+spring,x);
      const fold=smoothstep(wrist-bend,wrist+bend,x);
      index.setXYZ(i,1,inner,inner+1);
      weight.setXYZ(i,1-lift,lift*(1-fold),lift*fold);
    }
  };
}

type Point={x:number;y:number;z:number;color:number;light?:number;ao?:number;sss?:number};
export function wing(b:MeshBuilder,s:number,rows:number,rings:number,finish:number,profile:(t:number,a:number)=>Point){
  const start=b.vertexCount;
  const field:Point[]=[];
  for(let i=0;i<=rows;i++){
    for(let j=0;j<rings;j++)field.push(profile(i/rows,TAU*j/rings));
  }
  const along=V(),around=V(),norm=V();
  for(let i=0;i<=rows;i++)for(let j=0;j<rings;j++){
    const q=i*rings+j,p=field[q];
    const u=field[i*rings+(j+1)%rings],v=field[i*rings+(j+rings-1)%rings];
    const earlier=field[q-(i?rings:0)],later=field[q+(i<rows?rings:0)];
    along.set(later.x-earlier.x,later.y-earlier.y,later.z-earlier.z);
    around.set(u.x-v.x,u.y-v.y,u.z-v.z);
    norm.crossVectors(along,around).normalize();
    b.rawVertex(s*p.x,p.y,p.z,s*norm.x,norm.y,norm.z,(p.color>>16&255)/255,
      (p.color>>8&255)/255,(p.color&255)/255,p.ao??.96,0,0,p.light??0,p.sss??.23,undefined,finish);
    if(!i)continue;
    const a=start+q-rings,c=start+(i-1)*rings+(j+1)%rings;
    if(s>0){b.rawTri(a,a+rings,c);b.rawTri(a+rings,c+rings,c);}
    else{b.rawTri(a,c,a+rings);b.rawTri(a+rings,c,c+rings);}
  }
  for(let j=1;j<rings-1;j++){
    const r=start+rows*rings;
    if(s>0){b.rawTri(start,start+j,start+j+1);b.rawTri(r,r+j+1,r+j);}
    else{b.rawTri(start,start+j+1,start+j);b.rawTri(r,r+j,r+j+1);}
  }
}
