import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { face, Raw } from './props.ts';

type Point = [number, number, number];
const ashlar = [0xb7ac94,0xbfb69e,0xb0a790,0xbaac96,0xc1b7a2,0xab9f89];

/** Two circular arcs struck from centres on the springing line, meeting at
 * the crown. Both the cut stones and the open space use this profile. */
export function lancetPoint(half: number, height: number, t: number): [number,number] {
  const centre = (half*half-height*height)/(2*half);
  const radius = half-centre;
  const angle = t*Math.atan2(height,-centre);
  return [centre+radius*Math.cos(angle),radius*Math.sin(angle)];
}

export function pointedArch(g: Geo, half: number, spring: number, height: number, band: number,
  depth: number, stonesPerSide: number, solid = false) {
  const raw = new Raw(g), nose = depth/2;
  function point(side: number, t: number, offset: number, z: number): Point {
    const [x,y] = lancetPoint(half+offset,height+offset*1.14,t);
    return [side*x,spring+y,z];
  }
  for (const side of [-1,1]) for (let i=0;i<stonesPerSide;i++) {
    const a=(i+.018)/stonesPerSide, b=(i+.982)/stonesPerSide;
    const z=nose+.009*((3*i+side+1)%4);
    const outline=[point(side,a,0,z),point(side,a,band,z),point(side,b,band,z),point(side,b,0,z)];
    const lip=Math.min(.022,.08*band);
    const arris=[point(side,a+.003,lip,z+lip),point(side,a+.003,band-lip,z+lip),
      point(side,b-.003,band-lip,z+lip),point(side,b-.003,lip,z+lip)];
    if(side<0){outline.reverse();arris.reverse();}
    const rear=outline.map(([x,y]):Point=>[x,y,-nose]);
    raw.mat(ashlar[(i*3+(side>0?2:0)+Math.floor(i/2))%ashlar.length],T.FREESTONE);
    face(raw,arris,.82,1,i*.47,side*.29);
    for(let j=0;j<4;j++){
      const k=(j+1)%4;
      face(raw,[outline[j],outline[k],arris[k],arris[j]],.82,1.04,i*.47,side*.29);
      face(raw,[rear[j],rear[k],outline[k],outline[j]],.82,.91,i*.47,side*.29);
    }
    face(raw,[...rear].reverse(),.82,.95,i*.47,side*.29);
    if(solid){
      const [ax,ay]=lancetPoint(half+band/2,height+band*.57,a);
      const [bx,by]=lancetPoint(half+band/2,height+band*.57,b);
      g.colBox(Math.hypot(ax-bx,ay-by),band,depth,{
        at:[side*(ax+bx)/2,spring+(ay+by)/2,0],rot:[0,0,Math.atan2(by-ay,side*(bx-ax))],
      });
    }
  }
}
