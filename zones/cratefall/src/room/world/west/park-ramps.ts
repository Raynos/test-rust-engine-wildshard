import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { Raw, face } from '../props.ts';
import type { Feat } from './kitB.ts';

type Point=[number,number,number];
const iron={color:0x535c55,layer:T.METAL,uvScale:.80,col:false};
const edges={...iron,color:0xa09776};
const oak={color:0x8f775b,layer:T.TIMBER,uvScale:.79,col:false};

/** Transverse deck planks and shoes follow the same height function as the
 * playable transition. The carriage frame is inset into its original skirt. */
export function jumpDeck(g:Geo,f:Feat) {
  const raw=new Raw(g),n=Math.ceil(2*f.hz/.38),len=2*f.hz/n;
  const tints=[0x998367,0xa48b6a,0x98826a,0xad9170,0x9e8566,0xa1896a];
  for(let i=0;i<n;i++){
    const z0=-f.hz+i*len+.010,z1=z0+len-.019,m=(z0+z1)/2;
    const y0=f.f(0,z0)+.013,y1=f.f(0,z1)+.013;
    // Occasionally butt two planks over a central bearer.
    const cuts=i%4===1?[-f.hx+.042,-.52,f.hx-.042]:[-f.hx+.042,f.hx-.042];
    for(let k=1;k<cuts.length;k++){
      const a=cuts[k-1]+.008,b=cuts[k]-.008;
      raw.mat(tints[(i*3+Math.floor(i/3)+k)%6],T.TIMBER);
      face(raw,[[a,y0,z0],[a,y1,z1],[b,y1,z1],[b,y0,z0]],.83,1,i*.24,k*.17);
    }
    for(const side of [-1,1]) {
      if(i%2===0)g.cyl(.033,.033,.012,6,{...iron,at:[side*(f.hx-.21),f.f(0,m)+.024,m]});
      g.beam([side*(f.hx-.044),y0-.033,z0-.01],[side*(f.hx-.044),y1-.033,z1+.01],.095,.096,edges);
    }
  }
  for(const side of [-1,1]){
    const x=side*(f.hx-.030),count=Math.ceil(2*f.hz/1.61);
    for(let j=0;j<count;j++){
      const z0=-f.hz+(j+.035)*2*f.hz/count,z1=-f.hz+(j+.965)*2*f.hz/count;
      const h0=f.f(0,z0),h1=f.f(0,z1),top=Math.min(h0,h1);
      if(top<.20)continue;
      g.box(.122,top-.077,.135,{...oak,at:[x,top*.5,z0],color:0x807259});
      g.beam([x,.08,z0],[x,h1-.11,z1],.103,.12,oak);
      g.beam([x,h0-.093,z0],[x,h1-.093,z1],.14,.16,iron);
      g.box(.155,.19,.22,{...iron,at:[x,.132,z0],bevel:.018});
    }
  }
  if(f.kind==='kicker'){
    const z=f.hz-.020,h=f.p.H;
    g.box(2*f.hx,.19,.12,{...iron,at:[0,h-.13,z]});
    for(const x of [-f.hx+.16,-f.hx/3,f.hx/3,f.hx-.16]){
      g.box(.16,h-.19,.125,{...oak,at:[x,h*.48,z],color:0x897459});
      g.box(.25,.16,.147,{...iron,at:[x,.13,z]});
    }
    // Laid into the two outer deck planks, these pale chevrons show the
    // launch direction from the run-up and leave the centre free to ride.
    for(const side of [-1,1])for(const z of [f.hz-.97,f.hz-.52]){
      const cx=side*(f.hx-.57),vertices=[[cx-.19,z-.12],[cx,z+.022],[cx+.19,z-.12],
        [cx+.19,z-.035],[cx,z+.12],[cx-.19,z-.035]];
      raw.mat(0xc9b98c,T.FREESTONE);
      const ids=vertices.map(([x,pz])=>raw.v(x,f.f(x,pz)+.026,pz,0,1,0,x*.8,pz*.8));
      raw.quad(ids[0],ids[5],ids[4],ids[1]);raw.quad(ids[1],ids[4],ids[3],ids[2]);
    }
    // The worn edge is wide enough to see on the jump line. Brass bolts sit
    // in the lip; light wear stops where the deck meets the retaining cheek.
    for(const side of [-1,1])g.box(.41,.055,.23,{...edges,at:[side*(f.hx-.31),h-.048,z-.065]});
  }
}

/** The pipe was poured into the old kiln yard. Individual ashlar courses
 * retain its east and west ends and follow the curve into the flat. */
export function pipeAbutments(g:Geo,f:Feat) {
  const raw=new Raw(g),colors=[0x9c9887,0xa8a18a,0xb2a78e,0x959787,0xa19b88],course=.37;
  for(const end of [-1,1])for(const side of [-1,1]){
    const base=f.p.F,limit=f.hx,front=end*(f.hz+.017);
    for(let row=0;row<Math.ceil(f.p.H/course);row++){
      const low=row*course+.014,ceiling=low+course-.027,step=1.04+(row%3)*.085;
      for(let j=0,x=base;x<limit-.035;j++){
        const nx=Math.min(limit,x+(j===0&&row%2?.48:1)*step),x0=x+.012,x1=nx-.012;
        const subdivisions=4;raw.mat(colors[(row*2+j*3+Math.floor(j/2))%colors.length],T.FREESTONE);
        for(let k=0;k<subdivisions;k++){
          const a=x0+(x1-x0)*k/subdivisions,b=x0+(x1-x0)*(k+1)/subdivisions;
          const ya=Math.min(ceiling,f.f(side*a,0)-.048),yb=Math.min(ceiling,f.f(side*b,0)-.048);
          if(ya<=low&&yb<=low)continue;
          const aa=side*a,bb=side*b,z=front+end*((j+row)%3)*.005;
          const q:Point[]=[[aa,low,z],[bb,low,z],[bb,Math.max(low+.002,yb),z],[aa,Math.max(low+.002,ya),z]];
          face(raw,end*side>0?q:q.reverse(),.88,.98,j*.31,row*.47);
        }
        x=nx;
      }
    }
    const count=18;
    for(let i=0;i<count;i++){
      const a=base+(limit-base)*i/count,b=base+(limit-base)*(i+1)/count;
      const ya=f.f(side*a,0),yb=f.f(side*b,0);if(ya<.15&&yb<.15)continue;
      g.beam([side*a,ya-.085,front],[side*b,yb-.085,front],.14,.112,edges);
    }
  }
}
