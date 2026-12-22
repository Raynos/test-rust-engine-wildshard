import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, SIDES, TAU, V } from '../kitewick/craft.ts';
import { band } from '../rootvault/mosaic.ts';
import { at, stair, stairSupport } from './stair.ts';
import { beat, bronze, enamel, gilt, ink, marble, rose, salt, slate, verde, white } from './palette.ts';
import type { Temple } from './palette.ts';

const mortar:Paint={color:[0x4f384c,0x735062],kind:KIND.rock};
const buff:Paint={color:[0x93696c,0xccaf94],kind:KIND.rock,jitter:.048};
const grey:Paint={color:[0x755367,0xc89f87],kind:KIND.rock,jitter:.035};
const muted=[white,rose,buff,grey,buff,white];

/** Each course has a slightly dropped backing, a bed joint, individual
 * blocks and a chamfer on each edge that meets the next riser. */
function course(b:MeshBuilder, rng:Rng, inner:number, outer:number, y:number,
  h:number, n:number, shift:number, highlight:boolean):void {
  const sector=TAU/n;
  const inset=Math.min(.012,.005+.002*outer);
  const bevel=h>.06 ? .024 : .012;
  for(let j=0;j<n;j++) {
    const a=j*sector+shift, m=a+sector;
    const face=rng.pick(muted);
    const high=y-rng.range(0,.009);
    const i=at(inner,a,y-.038), o=at(outer,a,y-.038);
    const p=at(outer,m,y-.038), q=at(inner,m,y-.038);
    b.quad(i,o,p,q,mortar);
    const topA=at(inner+inset,a+inset/inner,high);
    const topB=at(outer-bevel,a+inset/outer,high);
    const topC=at(outer-bevel,m-inset/outer,high);
    const topD=at(inner+inset,m-inset/inner,high);
    b.quad(topA,topB,topC,topD,face);
    b.quad(i,o,topB,topA,marble);
    b.quad(p,q,topD,topC,marble);
    b.quad(q,i,topA,topD,rose);
    if(h>.06) {
      const lo=at(outer,a+inset/outer,high-bevel);
      const hi=at(outer,m-inset/outer,high-bevel);
      b.quad(lo,hi,topC,topB,highlight?salt:face);
      b.quad(at(outer,a+inset/outer,y-h-.044),at(outer,m-inset/outer,y-h-.044),hi,lo,rose);
      b.quad(at(outer-.034,a,y-h-.055),at(outer-.034,m,y-h-.055),p,o,mortar);
    } else b.quad(o,p,topC,topB,rose);
  }
}

function stoneRings(b:MeshBuilder,style:Temple):void {
  const rng=new Rng(3281+style);
  const close=detail(b,'near');
  // Even counts put the joints in the same plane as the contact ramp.
  // The innermost drum is buried under the instrument.
  b.cyl(1.605,1.607,.159,36,slate,0,.887,0);
  course(b,rng,1.582,2.395,1.05,0,36,0,false);
  course(b,rng,2.395,3.248,1.05,0,36,0,false);
  course(b,rng,3.248,4.067,1.05,0,36,0,false);
  for (let j=2; j<stair.length; j++) {
    const [r,y]=stair[j], [inner,top]=stair[j-1];
    const steps=j<6 ? (top===y ? (j===3 ? 2 : 1) : 4) : j===6 ? 19 : 2;
    const run=(r-inner)/steps;
    const h=(top-y)/steps;
    for(let i=0;i<steps;i++) {
      const edge=inner+run*i;
      // Midpoint of each tread on the contact ramp. Half a riser to
      // either side keeps the soles within 8 cm of the stone.
      const high=top-(i+.5)*h;
      course(b,rng,edge,edge+run,high,h,36,0,i===0);
    }
  }
  close();
  const reduced=detail(b,'beyondNear');
  b.cyl(stair[1][0],stair[1][0],.174,36,white,0,.876,0);
  for(let i=2; i<stair.length; i++){
    const [r,y]=stair[i], [inner,top]=stair[i-1];
    if (y===top) band(b,.5*(inner+r),r-inner,y,36,buff);
    else b.cyl(inner,r,top-y,36,rose,0,y,0,true);
  }
  reduced();
}

/** Eight coals, five curved pinions or three nested circles, read
 * looking down from the descending board and repeated on the beacon. */
function medallion(b:MeshBuilder,style:Temple):void {
  const n=beat[style];
  const color=ink[style];
  band(b,1.823,.213,1.064,42,color);
  band(b,1.945,.045,1.069,42,gilt);
  band(b,3.712,.206,1.066,54,style===1?verde:color);
  band(b,3.846,.047,1.069,54,gilt);
  for(let j=0;j<n;j++){
    b.push().rotateY(j*TAU/n+PI/n);
    if(style===2) {
      for (const r of [.336,.523,.716]){
        b.push().translate(0,1.064,2.775);
        band(b,r,.087,0,24,color);
        band(b,r+.052,.026,.006,24,gilt);
        b.pop();
      }
    } else if(style===1) {
      for(let m=0;m<3;m++){
        const wing=(t:number,w:number)=>{
          const a=-.368+.662*t;
          const size=.027+.147*Math.sin(PI*t);
          return at(2.244+m*.318+(.573-.082*m)*t+size*w,a,1.066);
        };
        for(let i=0;i<11;i++){
          const u=i/11,v=(i+1)/11;
          b.quad(wing(u,-1),wing(u,1),wing(v,1),wing(v,-1),m===2?bronze:color);
        }
      }
    } else {
      const rear=V(0,1.067,1.954), tip=V(0,1.067,3.597);
      for(const s of SIDES) {
        const hip=V(s*.574,1.067,2.578), rim=V(s*.368,1.067,2.627);
        const up=V(0,1.067,3.247), low=V(0,1.067,2.231);
        b.quad(rear,hip,rim,low,color,true);
        b.quad(hip,tip,up,rim,color,true);
        b.tri(rim,up,low,s===1?gilt:bronze,true);
      }
    }
    b.pop();
  }
  const end=detail(b,'throughMid');
  band(b,5.373,.116,.664,54,marble);
  band(b,6.244,.169,.667,54,color);
  band(b,6.335,.036,.673,54,gilt);
  for(let i=0;i<54;i++){
    b.push().rotateY(i*TAU/54);
    b.box(.054,.028,i%3 ? .212 : .444,bronze,0,.662,5.874);
    if(i%3===0)b.cyl(.096,.112,.029,6,enamel[style],0,.65,5.737);
    b.pop();
  }
  end();
}

export function terrace(k:Kit,style:Temple):void{
  stairSupport(k);
  stoneRings(k.b,style);
  medallion(k.b,style);
}
