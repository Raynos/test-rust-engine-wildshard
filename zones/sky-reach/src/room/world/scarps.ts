import { Vector3 } from 'three';
import type { Island } from './island.ts';
import { ROCK_BED, strike } from './geology.ts';
import { Rng } from '../util/rng.ts';
import { clamp } from '../util/noise.ts';

/** Rock and masonry use the same physical triangle stream as the main
 * landmass. The extra faces are part of the surface you can fly into. */
type Wall = {
  pos:number[]|Float32Array;
  rings:number[];
  segments:number;
  foot:number;
};
export type CliffWork = Wall & {
  pos:number[];
  idx:number[];
  distant:number[];
  vertex:(x:number,y:number,z:number,tint:number,ao:number,rock:number,path:number,under:number,fringe:number)=>number;
};
type P=Vector3;

/** The exact exposed facet underneath an attachment, including the deep
 * corner of the triangle. Match Island.build's diagonal from a to c. */
export function cliffPoint(w:Wall,s:number,row:number,target=new Vector3()):P{
  const n=w.segments;
  const i=Math.floor(s);
  const a=((i%n)+n)%n,b=(a+1)%n;
  row=clamp(row,0,w.rings.length-1.00001);
  const j=Math.floor(row),f=row-j,t=s-i;
  const k=w.rings[j],l=w.rings[j+1];
  const ia=(k+a)*3,ib=(f>t?l+a:k+b)*3,ic=(l+b)*3;
  const p=w.pos;
  const q=1-Math.max(t,f),r=Math.abs(t-f),u=Math.min(t,f);
  return target.set(q*p[ia]+r*p[ib]+u*p[ic],q*p[ia+1]+r*p[ib+1]+u*p[ic+1],q*p[ia+2]+r*p[ib+2]+u*p[ic+2]);
}

function mantle(w:CliffWork,start:number,edges:number,rows:number) {
  const indices=w.idx;
  const end=start+rows*edges;
  for(let i=0;i<edges;i++){
    const next=(i+1)%edges;
    for(let k=1;k<rows;k++){
      const a=start+(k-1)*edges;
      indices.push(a+i,a+edges+next,a+edges+i,a+i,a+next,a+edges+next);
    }
    if(i>0&&next>0)indices.push(start,start+next,start+i,end-edges,end-edges+i,end-edges+next);
    // Preserve each fault line in the middle distance using the two
    // widest rings. No new vertices, joints or material changes.
    const t=start+edges,b=end-2*edges;
    w.distant.push(t+i,b+next,b+i,t+i,t+next,b+next);
    if(i>0&&next>0)w.distant.push(t,t+next,t+i,b,b+i,b+next);
  }
}

/** A single inclined layer cuts across several mesh rows. Find its
 * intersection with a wall column. On an overhang the first contact
 * belongs to the outside shoulder. Leave a clean break past a fault. */
function layerPoint(w: Wall, s: number, level: number, limit: number): P | null {
  let lo = 0, hi = limit;
  const p = cliffPoint(w, s, 0);
  if (p.y - strike(p.x,p.z) < level + .83) return null;
  cliffPoint(w,s,hi,p);
  if (p.y - strike(p.x,p.z) > level) return null;
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) * .5;
    cliffPoint(w,s,mid,p);
    if (p.y - strike(p.x,p.z) > level) lo = mid;
    else hi = mid;
  }
  return cliffPoint(w,s,(hi + lo) * .5,p);
}

// Walk round each cap in the same direction as the wall ring. The
// inner corners are buried. The four outside planes break differently.
const joints = [[-.83,-.87],[-1,.31],[-.62,.89],[.32,1],[.91,.723],[1,-.91]];

function ledgestone(isl:Island,w:CliffWork,r:Rng,s:number,reach:number,level:number,
  h:number,deep:number,limit:number) {
  const d=isl.def;
  const m=layerPoint(w,s,level,limit);
  if(!m)return;
  if(d.id==='orchard1'&&m.x> -190&&m.z<10)return;
  if(d.id==='kitewick'&&m.x< -154&&m.z> -6&&m.z<26&&m.y>218)return;
  const e=layerPoint(w,s+reach,level,limit),a=layerPoint(w,s-reach,level,limit);
  if(!a||!e)return;
  const width=e.distanceTo(a);
  if(width<1.18||width>10.72)return;
  const chord=a.clone().lerp(e,.5);
  if(m.distanceTo(chord)>Math.min(2.54,width*.59))return;
  const tangent=e.clone().sub(a).setY(0).normalize();
  const out=new Vector3(tangent.z,0,-tangent.x);
  const radial=new Vector3(m.x-d.x,0,m.z-d.z).normalize();
  if(out.dot(radial)<.34)return;
  const base=w.pos.length/3;
  const axis=out.lerp(radial,.38).normalize();
  const drift=r.range(-.21,.21)*width;
  const lip=r.range(.803,.951),toe=r.range(.51,.944),taper=r.range(.08,.398);
  const top=r.range(.29,.54);
  const under=clamp(.11+(d.y-m.y)/(isl.cliffH+isl.depth),.21,.91);
  const face=joints.map(([x,z])=>[x+r.range(-.09,.09),z+r.range(-.139,.139),r.range(-.11,.12)]);
  for(let j=0;j<4;j++){
    const frac=[0,.135,.761,1][j],length=[lip,1,.96,toe][j];
    const outside=[.66,1,1-taper,-.161][j];
    for(const [x,z,f] of face){
      const wall=m.clone().lerp(x<0?a:e,Math.abs(x)*length);
      const q=wall.addScaledVector(axis,deep*(z<0?z:z*outside)).addScaledVector(tangent,drift*frac);
      const y=strike(q.x,q.z)+level-h*(frac+f*(j===0?.158:j===1?.28:1));
      const shade=top+(.49-frac)*.198+f*.247;
      const ao=[.987,.951,.698,.456][j]*(.94+f*.29);
      w.vertex(q.x-d.x,y,q.z-d.z,shade,ao,1,0,under,0);
    }
  }
  mantle(w,base,face.length,4);
}

/** Runs of bedded stone, interrupted by joints and weathered alcoves. */
export function cutCliffs(isl:Island,w:CliffWork){
  const d=isl.def;
  if(d.r<6)return;
  const r=new Rng(d.seed*3181+18191);
  const high=d.tier==='high'||d.tier==='crown';
  const scale=clamp(d.r/21,.54,1.21);
  const n=w.segments;
  const runs=Math.round(n*(high?.213:.19));
  const limit=d.hole?w.foot+1:w.rings.length*.791;
  for(let i=0;i<runs;i++){
    const s=n*(i+r.next())/runs;
    const at=i%3===1?r.range(w.foot*.721,limit*.86):r.range(1.13,w.foot*.94);
    const p=cliffPoint(w,s,at);
    const bed=Math.floor((p.y-strike(p.x,p.z))/ROCK_BED+.092)-.092;
    const top=bed*ROCK_BED;
    const halfWidth=r.range(.79,1.69);
    const h=r.range(1.18,3.831)*scale,deep=r.range(1.14,2.86)*scale;
    const count=r.int(3,6);
    for(let j=0;j<count;j++) {
      const column=s+(j-(count-1)*.5)*halfWidth*1.771;
      if(r.chance(.109))continue;
      ledgestone(isl,w,r,column,halfWidth*r.range(.81,1.16),top+r.range(-.079,.082),
        h*r.range(.65,1.268),deep*r.range(.73,1.232),limit);
      if(r.chance(.369)){
        ledgestone(isl,w,r,column+r.range(-.53,.61),halfWidth*.777,top-h*.756,
          h*r.range(.43,.72),deep*r.range(.68,1.09),limit);
      }
    }
  }
}
