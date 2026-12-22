import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, PI, TAU, SIDES, V, beam, brass, redwood, panel, bell } from '../kitewick/craft.ts';
import type { Lookout } from './lookout.ts';

const colors: Record<Lookout,number[]> = {
  coast:[0xa93932,0xcd5833,0xc84328,0xd65539],
  windfall:[0x227275,0x48636b,0x237271,0x398987],
  meadow:[0x784051,0xbd5840,0x893c4d,0xa24f46],
};
const shade:Paint = {color:[0x4b2731,0x603440],grain:true};
const soot:Paint = {color:[0x29223b,0x593541],kind:KIND.metal};
const light:Paint = {color:[0x934832,0xf5ab60],grain:true};

function tiles(b: MeshBuilder, r: number, kind: Lookout): void {
  const rng = new Rng(95241);
  const rows = 8;
  const paint = colors[kind].map(color=>({color, kind:KIND.rock, jitter:0.041, ao:0.942}));
  const radius = (t:number) => r + (0.291-r)*t;
  const height = (t:number) => 0.952*t+1.488*t*t;
  const corner = (a:number, t:number, h:number) => V(radius(t)*Math.sin(a),height(t)+h,radius(t)*Math.cos(a));
  for (let j=0;j<rows;j++) {
    const n = (8-j)*6 + 12;
    const a0 = (j%2)*PI/n;
    const t = j/rows, u = (j+1)/rows;
    b.cyl(radius(u),radius(t),height(u)-height(t)+0.011,24,paint[j%4],0,height(t)-0.009,0,true);
    const near = detail(b,'near');
    for(let i=0;i<n;i++) {
      const a=a0+(i+0.019)*TAU/n, d=a0+(i+0.981)*TAU/n;
      const low=t-rng.range(0.008,0.018),lift=rng.range(0.083,0.112);
      const p=corner(a,low,lift),q=corner(d,low,lift);
      const left=corner(a,low,0.02),right=corner(d,low,0.02);
      const top=corner(a,u,0.032),end=corner(d,u,0.032);
      const face=rng.pick(paint);
      b.quad(p,q,end,top,face);
      b.quad(left,right,q,p,face);
      b.tri(left,p,top,shade);
      b.tri(right,end,q,shade);
    }
    near();
  }
  b.cyl(0.332,0.457,0.126,12,brass,0,2.372,0);
}

function streamer(c:MeshBuilder, color:number):void {
  const edge=(u:number,h:number)=>V(u*2.217,0.16-0.331*u+Math.sin(u*4)*0.183+h*0.572*(1-u*0.956),0.182*Math.sin(u*9));
  for(let i=0;i<14;i++) {
    const u=i/14, d=(i+1)/14;
    for(const s of SIDES) {
      panel(c,edge(u,s),edge(d,s),edge(d,0),edge(u,0),
        i===2||i===4 ? P.chalk : s===1 ? color : P.gold,u*0.349,d*0.349);
    }
  }
}

/** Layered, bell-shaped tile roofs with an open timber frame.
 * Leave the central space free for the lookout and the sky token. */
export function watchRoof(k:Kit, h:number, r:number, kind:Lookout):void {
  const b=k.b, c=k.cloth;
  const base=h+0.14,eave=base+3.294;
  const wide=r+1.769, level=kind==='meadow'?P.amber:kind==='coast'?P.red:0x338582;
  for(let j=0;j<6;j++) {
    const a=TAU*j/6+0.194;
    b.push().rotateY(a).translate(0,base,r*0.804);
    b.boxOn(0.181,3.173,0.203,redwood);
    b.boxOn(0.267,0.304,0.261,soot);
    b.boxOn(0.217,0.075,0.227,brass,0,0.299,0);
    b.beam(V(0,2.207,0),V(0,3.117,1.734),0.138,beam);
    b.beam(V(0,2.392,0),V(0,3.062,-0.792),0.164,beam);
    b.box(0.204,0.136,0.241,brass,0,2.127,0);
    b.pop();
  }
  b.push().translate(0,eave,0);
  b.cyl(wide,wide-0.127,0.191,24,shade,0,-0.191,0);
  b.cyl(wide+0.041,wide+0.019,0.048,24,light,0,-0.044,0);
  tiles(b,wide,kind);
  b.cyl(0.067,0.091,1.981,7,beam,0,2.374,0);
  b.blob(0.137,0.218,0.137,0,brass,0,4.369,0);
  b.blob(0.302,0.399,0.302,0,soot,0,2.608,0);
  b.ring(0.311,0.034,4,10,brass,0,2.676,0);
  const mid=detail(b,'throughMid');
  for(let j=0;j<12;j++){
    b.push().rotateY(TAU*j/12);
    b.beam(V(0,-0.214,0.143), V(0,-0.226,wide-0.064),0.132,redwood);
    b.box(0.212,0.281,0.143,brass,0,-0.142,wide-0.102);
    if(j%2===0)bell(b,0,-0.655,wide-0.133,0.461);
    b.pop();
  }
  mid();
  b.pop();
  c.push().translate(0,eave+3.473,0);
  streamer(c,level);
  c.pop();
  b.pole(V(0,eave-0.207,0),V(0,eave-0.653,0),0.032,6,soot);
  k.lantern(0,eave-0.907,0,1.627);
}
