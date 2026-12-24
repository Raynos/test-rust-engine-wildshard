import { Rng } from '../../core/util.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { Raw } from '../props.ts';
import { PARK } from './kitB.ts';
import { travel } from '../../../travel.ts';

/** The slab under the flags, as its joints show it, and the flags' mean colour. */
export const SLAB=0x706a60,FLAGS=0xb3aa97;

type Rect=[number,number,number,number];
const road:Rect=[PARK.sx0,177.65,PARK.sx1,181.48];
const passage:Rect=[PARK.sx0,181.48,-107.78,187.02];
const issuing:Rect=[-46.65,PARK.sz0,-29.28,163.63];

/** Cut the riding pours against the stone transfer road and the issuing apron.
 * They meet at the same surveyed height as the unbroken physical slab. */
function clipped(r:Rect,b:Rect):Rect[] {
  const [x0,z0,x1,z1]=r, a=Math.max(x0,b[0]),c=Math.min(x1,b[2]),d=Math.max(z0,b[1]),e=Math.min(z1,b[3]);
  if(a>=c||d>=e)return [r];
  return [[x0,z0,x1,d],[x0,e,x1,z1],[x0,d,a,e],[c,d,x1,e]].filter(q=>q[2]-q[0]>.05&&q[3]-q[1]>.05) as Rect[];
}

export function parkFloor(g:Geo) {
  const raw=new Raw(g),rng=new Rng(1369),y=PARK.base;
  const native=[0xb4ab9b,0xbaaf9c,0xb7ad99,0xbdb29f,0xb8ad9b];
  const flag=[0xa39d89,0xb3a58b,0xb3aa93,0xa7a18d,0xb6aa94,0x9d9987];
  const dark=[0x898879,0x969181,0x8f8c7d,0x959382];
  function paving(r:Rect,color:number,layer:number,stone:boolean) {
    const joint=stone?.009:.014;
    const x0=r[0]+joint,z0=r[1]+joint,x1=r[2]-joint,z1=r[3]-joint;
    const xc=(x0+x1)/2,zc=(z0+z1)/2;
    const angle=rng.int(0,3)*Math.PI/2,scale=stone?.78:.20,cs=Math.cos(angle)*scale,sn=Math.sin(angle)*scale;
    const u=rng.next(),v=rng.next(),limit=Math.min((x1-x0)*.20,(z1-z0)*.20,stone?.068:.19);
    const cut=()=>Math.min(limit,rng.chance(.20)?rng.range(.055,.19):rng.range(.011,.045));
    const a=cut(),b=cut(),c=cut(),d=cut();
    const corners=[[x0+a,z0],[x0,z0+a],[x0,z1-b],[x0+b,z1],[x1-c,z1],[x1,z1-c],[x1,z0+d],[x1-d,z0]];
    const top:number[]=[],edge:number[]=[];raw.mat(color,layer);
    for(const [x,z] of corners){
      const dx=x-xc,dz=z-zc,tx=u+cs*dx-sn*dz,tz=v+sn*dx+cs*dz;
      top.push(raw.v(x-.009*Math.sign(dx),y,z-.009*Math.sign(dz),0,1,0,tx,tz));
      edge.push(raw.v(x,y-.017,z,.28*Math.sign(dx),.92,.28*Math.sign(dz),tx,tz,.73));
    }
    for(let i=1;i<top.length-1;i++)raw.tri(top[0],top[i],top[i+1]);
    for(let i=0;i<top.length;i++){const k=(i+1)%top.length;raw.quad(top[i],edge[i],edge[k],top[k]);}
    // The travel version closes the joints: from far away the slab below would come up through the flags, so it has their colour there.
    if(!travel.on)return;
    raw.mat(SLAB,layer);
    const rim=corners.map(([x,z],i)=>i===0||i===7?[x,r[1]]:i===1||i===2?[r[0],z]:i===3||i===4?[x,r[3]]:[r[2],z])
      .map(([x,z])=>raw.v(x,y-.018,z,0,1,0,u+cs*(x-xc)-sn*(z-zc),v+sn*(x-xc)+cs*(z-zc)));
    const ends=[[r[0],r[1]],[r[0],r[3]],[r[2],r[3]],[r[2],r[1]]]
      .map(([x,z])=>raw.v(x,y-.018,z,0,1,0,u+cs*(x-xc)-sn*(z-zc),v+sn*(x-xc)+cs*(z-zc)));
    for(let i=0;i<8;i++){const k=(i+1)%8;raw.quad(edge[i],rim[i],rim[k],edge[k]);}
    for(let i=0;i<4;i++)raw.tri(rim[i*2],ends[i],rim[i*2+1]);
  }
  const w=PARK.sx1-PARK.sx0,d=PARK.sz1-PARK.sz0,cols=Math.round(w/4.8),rows=Math.round(d/4.8);
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const cell:Rect=[PARK.sx0+i*w/cols,PARK.sz0+j*d/rows,PARK.sx0+(i+1)*w/cols,PARK.sz0+(j+1)*d/rows];
    const pieces=[road,passage,issuing].reduce<Rect[]>((a,cut)=>a.flatMap(r=>clipped(r,cut)),[cell]);
    for(const q of pieces)paving(q,rng.pick(native),T.YARD_CONCRETE,false);
  }
  function flags(rect:Rect,depth:number,run:number){
    const rows=Math.max(1,Math.round((rect[3]-rect[1])/depth)),step=(rect[3]-rect[1])/rows;
    for(let j=0;j<rows;j++){
      let x=rect[0];
      for(let i=0;x<rect[2]-.012;i++){
        const end=Math.min(rect[2],x+(i===0&&j%2?.55:1)*run*rng.range(.84,1.16));
        if(end-x>.06)paving([x,rect[1]+j*step,end,rect[1]+(j+1)*step],
          rng.pick(j===0||j===rows-1?dark:flag),T.FREESTONE,true);
        x=end;
      }
    }
  }
  flags(road,.72,1.79);flags(passage,.78,1.43);flags(issuing,.88,1.83);
  // Slotted covers intercept the transfer road before rain reaches the ramps.
  // Flat frames are inset into the flag course, below the board's hover gap.
  for(let x=road[0]+2.8;x<road[2]-1;x+=9.3){
    const z=road[3]-.37;
    g.box(.96,.027,.41,{at:[x,y+.002,z],color:0x4b504a,layer:T.METAL,col:false});
    for(const dx of [-.42,-.28,-.14,0,.14,.28,.42])
      g.box(.057,.026,.34,{at:[x+dx,y+.016,z],color:0x838577,layer:T.METAL,col:false});
    for(const dz of [-.18,.18])g.box(.96,.028,.044,{at:[x,y+.013,z+dz],color:0x8e8a77,layer:T.METAL,col:false});
  }
}
