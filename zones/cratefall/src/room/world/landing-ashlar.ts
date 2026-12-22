import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { face, Raw } from './props.ts';

type Point = [number, number, number];
type Bounds = [number, number, number, number];
const limestone = [0xb4ab98,0xa79f8e,0xbab29b,0xac9f88,0xb5a994,0xbcb19d];

function corners(bounds: Bounds, y: number): Point[] {
  const [x0,x1,z0,z1] = bounds;
  return [[x0,y,z1],[x1,y,z1],[x1,y,z0],[x0,y,z0]];
}

/** Real splay in both directions. The ends of alternate beds turn the corner
 * so the joint on the square side does not pass through the pier. */
function pierStone(g: Geo, lower: Bounds, upper: Bounds, y0: number, y1: number, seed: number) {
  const raw = new Raw(g).mat(limestone[seed % limestone.length], T.FREESTONE);
  const bottom = corners(lower, y0), top = corners(upper,y1);
  const bevel = .019;
  const lip = corners([upper[0]+bevel,upper[1]-bevel,upper[2]+bevel,upper[3]-bevel],y1+bevel);
  for(let j=0;j<4;j++){
    const k=(j+1)%4, u=seed*.361+j*.74, v=seed*.193;
    face(raw,[bottom[j],bottom[k],top[k],top[j]],.87,.97,u,v);
    face(raw,[top[j],top[k],lip[k],lip[j]],.87,1.04,u,v);
  }
  face(raw,lip,.87,1,seed*.163,seed*.32);
  face(raw,[...bottom].reverse(),.87,.82,seed*.163,seed*.32);
}

/** The wire-side plinth flares toward the square. The inner foot tapers
 * much less so the clear width of the pedestrian passage is maintained. */
export function landingPier(g: Geo, side: number, z: number, front: boolean) {
  const beds=[-.055,.20,.59,1.035,1.34,1.73,1.91];
  function extent(y:number,course:number):Bounds {
    const batter=Math.max(0,1-y/1.74), footing=course===0?.095:0,cap=course===5?.12:0;
    const inner=1.47-.06*batter-footing*.32-cap*.40,outer=2.055+.21*batter+footing+cap;
    const innerZ=.30+.05*batter+footing*.42+cap*.49;
    const outerZ=(front?.38:.31)+batter*(front?.25:.15)+footing+cap;
    return [side>0?inner:-outer,side>0?outer:-inner,z-(front?innerZ:outerZ),z+(front?outerZ:innerZ)];
  }
  for(let row=0; row<beds.length-1; row++){
    const y0=beds[row],y1=beds[row+1],lo=extent(y0,row),hi=extent(y1,row);
    // Regular foot and impost, then alternating headers and stretchers in the jamb.
    const split=row===1||row===3||row===4;
    const axis=row===3?0:2,portion=.47+(side*(front?1:-1))*.09;
    const seed=row*7+(side>0?2:4)+(front?2:0);
    if(split) {
      const a0:Bounds=[...lo],a1:Bounds=[...hi],b0:Bounds=[...lo],b1:Bounds=[...hi];
      for(const [box,a,b] of [[lo,a0,b0],[hi,a1,b1]]) {
        const joint=box[axis]+(box[axis+1]-box[axis])*portion;
        a[axis+1]=joint-.006;b[axis]=joint+.006;
      }
      pierStone(g,a0,a1,y0,y1-.026,seed);pierStone(g,b0,b1,y0,y1-.026,seed+2);
    } else pierStone(g,lo,hi,y0,y1-.025,seed);
    for(let section=0;section<2;section++){
      const h=(y1-y0)/2,cy=y0+(section+.5)*h,[a,b,c,d]=extent(cy,row);
      g.colBox(b-a,h,d-c,{at:[(a+b)/2,cy,(c+d)/2]});
    }
  }
}

export function marketArch(g:Geo,radius:number,rise:number,spring:number,ring:number) {
  const raw = new Raw(g), count=11;
  for(let i=0;i<count;i++){
    const a=(i+.022)*Math.PI/count,b=(i+.978)*Math.PI/count,key=i===5;
    const w=key?ring+.05:ring, depth=.313+(key?.040:((i*3)%7)*.004);
    const point=(t:number,r:number,z:number):Point=>[(radius+r)*Math.cos(t),spring+(rise+r)*Math.sin(t),z];
    const front=[point(a,0,depth),point(a,w,depth),point(b,w,depth),point(b,0,depth)];
    const inset=[point(a+.008,.014,depth+.012),point(a+.008,w-.014,depth+.012),
      point(b-.008,w-.014,depth+.012),point(b-.008,.014,depth+.012)];
    const back=front.map(([x,y]):Point=>[x,y,-.31]);
    raw.mat(limestone[(i*3+Math.floor(i/3))%limestone.length],T.FREESTONE);
    face(raw,inset,.82,1,i*.38,i*.21);
    for(let j=0;j<4;j++){
      const k=(j+1)%4;
      face(raw,[front[j],front[k],inset[k],inset[j]],.82,1.04,i*.38,i*.21);
      face(raw,[back[j],back[k],front[k],front[j]],.82,j===3?.80:.93,i*.32,i*.27);
    }
    face(raw,back.reverse(),.82,.95,i*.38,i*.21);
  }
}
