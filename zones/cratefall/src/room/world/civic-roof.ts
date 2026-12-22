import { Rng } from '../core/util.ts';
import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { gableRoof, gear, pixelIcon, slab } from './props.ts';
import { pointedArch } from './civic-stone.ts';

type Point = [number, number, number];
const stone = { color: 0xb6ae98, layer: T.FREESTONE, uvScale: .75, col: false };
const dressed = { ...stone, color: 0xc4baa2 };
const wood = { color: 0x625446, layer: T.TIMBER, uvScale: .68, col: false };
const lead = { color: 0x727974, layer: T.METAL, uvScale: .74, col: false };
const slates = { color: 0x65716e, layer: T.ROOF, uvScale: .70 };
const field = [0xb5ae98,0xbdb39d,0xb2a68e,0xb7ac92,0xb0a795];

/** The stepped east gable is visible from the first fountain bend. Its
 * louvred opening has a stone reveal all the way through the parapet. */
function crowsteppedEnd(g: Geo, seed: number) {
  const rng=new Rng(seed), sill=17.32, spring=18.49, rise=.78, half=.53;
  const widths=[3.52,2.96,2.38,1.80,1.20,.62];
  const levels=[16.05,17.13,17.99,18.85,19.71,20.57,21.42];
  const cuts=[...new Set([...levels,sill,spring,spring+rise])].sort((a,b)=>a-b);
  for(let j=1;j<cuts.length;j++){
    const low=cuts[j-1],high=cuts[j];
    const tier=levels.findIndex((v,i)=>i>0&&v>=high)-1, radius=widths[tier];
    const open=low>=sill&&high<=spring+rise;
    const spans=open?[[-radius,-half],[half,radius]]:[[-radius,radius]];
    for(const [a,b] of spans){
      if(b-a<.018)continue;
      g.box(b-a,high-low,.39,{...stone,at:[(a+b)/2,(low+high)/2,-.05],color:0x958e7e,col:true});
    }
    const rows=Math.max(1,Math.round((high-low)/.39)),h=(high-low)/rows;
    for(let row=0;row<rows;row++)for(const [a,b] of spans){
      let x=a;
      while(x<b-.02){
        let end=Math.min(b,x+rng.range(.62,1.37));
        if(b-end<.28)end=b;
        g.box(end-x-.013,h-.012,.105,{...stone,at:[(x+end)/2,low+(row+.5)*h,.192+rng.range(-.009,.009)],
          color:rng.pick(field),bevel:.014});
        x=end;
      }
    }
  }
  // Each wallhead carries a coping with a projecting drip around its three exposed edges.
  for(let i=0;i<widths.length;i++){
    const outer=widths[i],inner=widths[i+1]??0,y=levels[i+1];
    for(const side of [-1,1]){
      g.box(outer-inner+.095,.17,.61,{...dressed,at:[side*(outer+inner)/2,y+.065,.012],bevel:.027,col:true});
    }
  }
  g.box(1.43,.15,.61,{...dressed,at:[0,sill+.016,.035],bevel:.022});
  for(const side of [-1,1]){
    for(let i=0;i<3;i++)g.box(.20,(spring-sill)/3-.009,.47,{...dressed,
      at:[side*(half+.09),sill+(i+.5)*(spring-sill)/3,.062]});
  }
  g.at(0,0,.087,0,()=>pointedArch(g,half,spring,rise,.22,.46,6));
  // Dark, inset boards can be seen edge-on through the arch.
  g.box(1.17,spring+rise-sill,.08,{at:[0,(sill+spring+rise)/2,-.235],color:0x313c39,layer:T.TILE,emit:-.13,col:false});
  for(let j=0;j<9;j++){
    const y=sill+.18+j*.20;
    const width= y<=spring ? half*2 : 1.06*Math.max(.18,Math.sqrt(1-Math.pow((y-spring)/rise,1.15)));
    g.box(width,.10,.21,{...wood,at:[0,y,-.11],rot:[-.29,0,0]});
  }
  g.box(.071,1.85,.14,{...lead,at:[0,sill+.94,-.03]});
}

function aisleRoofs(g: Geo) {
  const front= .71, back=-11.30, lower=8.38, upper=10.61;
  const a:Point=[-7.43,lower,front],b:Point=[6.85,lower,front],c:Point=[6.85,lower,back],d:Point=[-7.43,lower,back];
  const e:Point=[-7.04,upper,-2.80],f:Point=[5.34,upper,-2.80],h:Point=[-7.04,upper,-9.20],j:Point=[5.34,upper,-9.20];
  for(const roof of [[a,b,f,e],[b,c,j,f],[c,d,h,j],[d,a,e,h]])slab(g,roof,[0,-.15,0],slates,wood);
  for(const [foot,head] of [[a,e],[b,f],[c,j],[d,h]])g.beam(foot,head,.12,.12,lead);
  for(const [p,q] of [[e,f],[h,j]]) g.beam(p,q,.18,.18,lead);
  for(const [p,q] of [[a,b],[b,c],[c,d],[d,a]]) g.beam(p,q,.15,.19,wood);
  // Cross-gable above the town entrance. The civic device sits in stone
  // between two raking copes, with the aisle roof draining to either side.
  const z=.86,y=8.41,span=5.62,rise=2.67;
  slab(g,[[-span/2,y,z],[span/2,y,z],[0,y+rise,z]],[0,0,-.37],stone,stone);
  g.at(0,y,-1.04,0,()=>gableRoof(g,span,3.87,rise,{color:slates.color,trim:wood.color,ov:.19,ovG:.10,tiles:true}));
  for(const side of [-1,1])g.beam([side*(span/2+.11),y-.095,z+.06],[0,y+rise+.10,z+.06],.25,.34,dressed);
  g.at(0,y+.96,z+.04,0,()=>{
    gear(g,.80,13,.15,0x9a8562);
    g.cyl(.54,.54,.11,20,{at:[0,0,.105],rot:[Math.PI/2,0,0],color:0x455850,layer:T.METAL,col:false});
    g.at(0,0,.177,0,()=>pixelIcon(g,'bang',.085,{color:0xe0c68f,emit:.20,depth:.022}));
  });
}

export function civicRoof(g: Geo) {
  // The old hall's raised windows have a continuous bearing beneath them.
  // At the tight western alley only the upper masonry corbels beyond the base.
  const x1=5.33,z=-6.0;
  for(let i=0;i<5;i++){
    const x0=-6.28-(i+1)*.15;
    g.box(x1-x0,.61,6.36,{...stone,at:[(x1+x0)/2,7.76+i*.57,z],col:true});
  }
  g.box(12.36,6.08,6.36,{...stone,at:[-.85,13.08,z],col:true});
  for(const side of [-1,1]){
    const wz=z+side*3.18;
    g.box(12.60,.22,.32,{...dressed,at:[-.85,10.60,wz+.06*side],bevel:.028});
    g.box(12.70,.25,.35,{...dressed,at:[-.85,16.05,wz+.06*side],bevel:.03});
    for(const x of [-7.0,-3.94,-.85,2.24,5.30]){
      g.box(.34,5.35,.38,{...stone,at:[x,13.35,wz],col:true});
      for(const [y,w] of [[10.84,.45],[14.38,.39],[15.76,.48]])g.box(w,.14,.48,{...dressed,at:[x,y,wz]});
    }
  }
  aisleRoofs(g);
  g.at(-.85,16.10,z,Math.PI/2,()=>gableRoof(g,6.85,12.51,4.80,{
    color:0x5b6662,trim:wood.color,tiles:true,ov:.27,ovG:.18,
  }));
  for(const side of [-1,1]){
    const x=-.85+side*6.45;
    g.at(x,0,z,side*Math.PI/2,()=>crowsteppedEnd(g,side>0?8107:8121));
    g.box(.49,.32,6.93,{...dressed,at:[x-side*.085,16.00,z],bevel:.037});
    for(const dz of [-3,0,3]){
      g.box(.78,.26,.52,{...stone,at:[x-side*.20,15.72,z+dz],bevel:.032});
    }
  }
}
