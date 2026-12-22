import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { watchRoof } from './watchroof.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, TAU, V, beam, brass, hemp, redwood, stay } from '../kitewick/craft.ts';

export type Lookout = 'coast'|'windfall'|'meadow';
export const startAngle = (kind:Lookout) => kind==='windfall' ? 1.066 : 0;
const toe = { coast:-0.384, windfall:-0.136, meadow:0.203 };
const timber: Paint[] = [
  {color:[0x9b5641,0xe6a968],grain:true},
  {color:[0x8a4337,0xc38258],grain:true},
  {color:[0x9a5637,0xd59a69],grain:true},
];
const iron:Paint = {color:[0x362739,0x705065],kind:KIND.metal};
const face:Paint = {color:[0x92675d,0xefce9b],kind:KIND.rock,jitter:0.033};
const bed:Paint = {color:[0x533f53,0xb88b78],kind:KIND.rock,jitter:0.037};

const turn = 1.25*TAU;
const count = 80;
const step = turn/count;
const polar = (radius:number,a:number,y:number) => V(radius*Math.cos(a),y,radius*Math.sin(a));

/** The drawn floor and contact surface share each board's four corners.
 * A two-storey tower used to end in a solid ceiling above the last seven
 * steps. Leave a cut through the outer deck for the last 3.2 metres. */
function stair(k:Kit,h:number,r:number,kind:Lookout):void {
  const b=k.b;
  const start=startAngle(kind),bottom=toe[kind],top=h+0.14;
  const inner=r-0.122, outer=r+1.549;
  const height=(i:number)=>i>=count ? top : bottom+(top-bottom)*i/count;
  const open=Math.ceil(3.179/(top-bottom)*count);
  const upper=count+64-open;
  const at=(r:number,i:number,y:number)=>polar(r,start-i*step,y);
  b.cyl(inner+0.028,inner+0.039,0.266,64,redwood,0,top-0.266,0);
  k.walk.cyl(inner+0.028,inner+0.039,0.266,64,{color:0},0,top-0.266,0);
  for(let i=0;i<upper;i++) {
    const y=height(i),next=height(i+1);
    const a=at(inner,i,y),c=at(outer,i,y),d=at(outer,i+1,next),e=at(inner,i+1,next);
    k.walk.quad(a,c,d,e,{color:0});
    b.quad(a,c,d,e,timber[(i*17+i%4)%3]);
    const A=at(inner,i,y-0.157),C=at(outer,i,y-0.157);
    const D=at(outer,i+1,next-0.157),E=at(inner,i+1,next-0.157);
    b.quad(A,E,D,C,beam);
    b.quad(c,C,D,d,redwood);
    b.quad(a,e,E,A,beam);
    if(i===0) b.quad(a,A,C,c,beam);
    if(i===upper-1) b.quad(e,d,D,E,beam);
    const mid=detail(b,'throughMid');
    b.beam(at(outer-0.092,i,y-0.182),at(outer-0.092,i+1,next-0.182),0.163,beam);
    b.beam(at(inner+0.097,i,y-0.171),at(inner+0.097,i+1,next-0.171),0.142,beam);
    if(i%4===0) {
      b.beam(at(r*0.713,i,y-1.246),at(outer-0.161,i,y-0.191),0.143,redwood);
      b.beam(at(r*0.703,i,y-0.212),at(outer-0.171,i,y-0.212),0.166,beam);
    }
    const radius = outer-0.118;
    if (i>0 && i%4===0 && i+4<=upper) {
      const p=at(radius,i,y),q=at(radius,i+4,height(i+4)+0.897);
      b.boxOn(0.117,1.263,0.117,redwood,p.x,p.y-0.276,p.z);
      b.box(0.145,0.162,0.145,brass,p.x,p.y+0.916,p.z);
      const m=p.clone(); m.y+=0.897;
      stay(b,m,q,0.094,0.044,hemp,4);
      if(i+8>upper) {
        b.boxOn(0.117,1.263,0.117,redwood,q.x,q.y-1.173,q.z);
        b.box(0.145,0.162,0.145,brass,q.x,q.y+0.019,q.z);
      }
    }
    mid();
    const close=detail(b,'near');
    b.beam(at(inner,i,y-0.004),at(outer,i,y-0.004),0.023,beam);
    if(i%2===0) for(const width of [inner+0.174,outer-0.169]) {
      const p=at(width,i+0.49,(y+next)/2);
      b.cyl(0.027,0.034,0.024,5,iron,p.x,p.y-0.013,p.z);
    }
    close();
  }
  const near=detail(b,'near');
  for(let i=-9;i<=9;i++) {
    const x=inner*i/10, z=Math.sqrt(Math.max(0,(inner-0.02)**2-x*x));
    b.box(0.182,0.023,z*2,timber[(i+10)%3],x,top,0);
  }
  near();
}

function drum(b:MeshBuilder,h:number,r:number,kind:Lookout):void {
  const broad=r*0.929, narrow=r*0.812;
  const depth=kind==='windfall'?4.6:1.491;
  b.cyl(narrow,broad,h+depth-0.115,16,face,0,-depth,0);
  b.cyl(broad,broad+0.022,depth+0.433,16,bed,0,-depth,0);
  b.cyl(broad-0.042,broad+0.044,0.119,16,beam,0,0.427,0);
  b.cyl(narrow+0.147,narrow,0.531,16,beam,0,h-0.646,0);
  const mid=detail(b,'throughMid');
  for(let i=0;i<16;i++) {
    b.push().rotateY(i*PI/8);
    b.beam(V(0,0.529,broad-0.046),V(0,h-0.579,narrow),0.119,redwood);
    b.pop();
  }
  const courses=Math.ceil((depth+0.459)/0.52);
  const step=(depth+0.459)/courses;
  for(let i=1;i<=courses;i++){
    const y=0.458-i*step;
    if(y>0.438)continue;
    b.cyl(broad+0.029,broad+0.041,step-0.026,16,i%3?bed:face,0,y,0,true);
  }
  mid();
  const near=detail(b,'near');
  for(let i=0;i<8;i++) {
    const angle=startAngle(kind)-i*PI/4-0.323;
    const y=toe[kind]+(h-toe[kind])*(i+0.4)/10+1.431;
    if(y>h-1.041)continue;
    const rad=broad-(broad-narrow)*(y+depth)/(h+depth);
    b.push().rotateY(PI/2-angle).translate(0,y,rad-0.047);
    b.box(0.497,0.769,0.097,beam);
    b.box(0.349,0.628,0.112,{color:[0x713b38,0xf4ac63],kind:KIND.glow,emissive:0.606});
    b.box(0.051,0.653,0.122,redwood);
    b.box(0.386,0.057,0.126,redwood,0,0.093,0);
    b.box(0.572,0.073,0.181,redwood,0,-0.408,0);
    b.pop();
  }
  near();
}

export function lookout(k:Kit,h:number,r:number,kind:Lookout):void {
  drum(k.b,h,r,kind);
  k.solid(0,h/2,0,r*0.66,h/2,r*0.66,'stone');
  stair(k,h,r,kind);
  watchRoof(k,h,r,kind);
}
