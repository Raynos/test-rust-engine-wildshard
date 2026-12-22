import type { Island } from './island.ts';

/** Fit inlaid walkways to the tessellated rock under a player's feet.
 * Sampling topY gives the hill before meshing. At a steep lip that can
 * be several boards away from the surface which was actually built.
 * Keep a small projected patch only for the duration of the build. */
export function groundPatch(island:Island,x:number,z:number,halfWidth:number,halfDepth:number){
  const v=island.colliderVerts,ii=island.colliderIndices;
  const faces:{x:number,z:number,y:number,u:number,w:number,m:number,n:number,a:number,b:number}[]=[];
  for(let i=0;i<ii.length;i+=3){
    const a=ii[i]*3,b=ii[i+1]*3,c=ii[i+2]*3;
    if(Math.max(v[a],v[b],v[c])<x-halfWidth||Math.min(v[a],v[b],v[c])>x+halfWidth||
       Math.max(v[a+2],v[b+2],v[c+2])<z-halfDepth||Math.min(v[a+2],v[b+2],v[c+2])>z+halfDepth)continue;
    const dx=v[b]-v[a],dz=v[b+2]-v[a+2],ex=v[c]-v[a],ez=v[c+2]-v[a+2];
    const det=dx*ez-ex*dz;
    if(Math.abs(det)<1e-6)continue;
    faces.push({x:v[a],z:v[a+2],y:v[a+1],u:ez/det,w:-ex/det,m:-dz/det,n:dx/det,a:v[b+1]-v[a+1],b:v[c+1]-v[a+1]});
  }
  return (wx:number,wz:number):number=>{
    let top=-Infinity;
    for(const t of faces){
      const dx=wx-t.x,dz=wz-t.z,s=t.u*dx+t.w*dz;
      if(s<-.0001||s>1.0001)continue;
      const r=t.m*dx+t.n*dz;
      if(r<-.0001||s+r>1.0001)continue;
      top=Math.max(top,t.y+t.a*s+t.b*r);
    }
    return Number.isFinite(top)?top:island.topY(wx,wz)??island.def.y;
  };
}
