import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, SIDES, TAU, V, beam, brass, redwood, stay } from '../kitewick/craft.ts';
import { foundation, limestone, wash } from '../kitewick/masonry.ts';
import type { Zone } from '../zone.ts';
import { threshold } from './threshold.ts';
import { cream, gilt, honey, millSeal, ochre, peacock, zinc } from './wheel.ts';
import { drive } from './drive.ts';

const mortar:Paint={color:[0xa76960,0xffeab3],ao:[.76,.996],jitter:.026};
const tile:Paint={color:[0x932e36,0xe36632],finish:26,jitter:.035};
const dark:Paint={color:[0x692738,0xc54337],finish:26,jitter:.045};
const pane:Paint={color:[0xf68b40,0xffed9a],kind:KIND.glow,emissive:1.36};
const step=TAU/16;
const at=(a:number,y:number,r:number)=>V(Math.sin(a)*r,y,Math.cos(a)*r);

function drum(k:Kit):void {
  const b=k.b;
  for(let j=0;j<16;j++){
    const a=j*step,m=a+step*.5;
    if(j>0&&j<15) {
      const face=(x:number,y:number,inside=false)=>at(x,y,3.116-.057*y-(inside ? .278 : 0));
      b.quad(face(a,-.132),face(a+step,-.132),face(a+step,4.48),face(a,4.48),mortar);
      b.quad(face(a+step,.145,true),face(a,.145,true),face(a,4.48,true),face(a+step,4.48,true),wash);
      k.solid(2.81*Math.sin(m),1.678,2.81*Math.cos(m),.586,2.426,.172,'stone',m);
    }
    if(j===1||j===15) {
      b.beam(at(a,-.171,2.986),at(a,4.41,2.82),.292,beam);
    }
  }
  b.box(2.312,1.27,.244,mortar,0,3.851,2.539);
  k.solid(0,3.849,2.639,1.214,.801,.201,'stone');
  b.cyl(2.262,2.911,4.448,16,mortar,0,4.335,0);
  b.cyl(2.911,2.963,.162,16,beam,0,4.22,0);
  b.cyl(3.121,3.229,1.631,16,foundation,0,-1.573,0);
  b.cyl(3.138,3.148,.174,16,limestone,0,.047,0);
  const mid=detail(b,'throughMid');
  for(let j=0;j<16;j++){
    const a=j*step;
    b.push().rotateY(a);
    b.beam(V(0,4.427,2.894),V(0,8.766,2.262),.167,redwood);
    if(j>0)b.beam(V(0,.187,3.129),V(0,4.424,2.873),.149,redwood);
    if(j>1&&j<15) {
      b.box(.447,.26,.172,foundation,0,.35,3.019);
      b.box(.321,.213,.184,limestone,0,.566,3.031);
      b.beam(V(0,.299,2.694),V(0,4.328,2.512),.196,beam);
      b.beam(V(0,3.523,2.542),V(0,4.272,1.896),.149,redwood);
    }
    b.pop();
  }
  b.cyl(2.522,2.591,.266,16,peacock,0,7.246,0,true);
  b.cyl(2.584,2.59,.069,16,cream,0,7.414,0,true);
  for(let i=0;i<8;i++) {
    const a=i*PI/4;
    b.beam(at(a,7.499,2.453),at(a+step,8.719,2.298),.117,ochre);
    b.beam(at(a+2*step,7.499,2.453),at(a+step,8.719,2.298),.117,ochre);
  }
  mid();
  const close=detail(b,'near');
  for(let j=0;j<5;j++){
    for(let n=0;n<24;n++){
      const r=3.231-j*.026,y=-1.245+j*.329;
      const a=(n+.237+(j%2)*.494)*PI/12;
      b.push().translate(Math.sin(a)*r,y,Math.cos(a)*r).rotateY(a);
      b.box(.814,.319,.144,n%3?foundation:wash);
      b.pop();
    }
  }
  close();
}

function gallery(k:Kit):void {
  const b=k.b;
  const r=3.907,y=4.486;
  k.walk.cyl(r,r-.08,.222,16,{color:0},0,y-.222,0);
  b.cyl(r,r-.08,.222,16,redwood,0,y-.222,0);
  b.cyl(r+.058,r+.015,.139,16,peacock,0,y-.166,0);
  for(let i=0;i<16;i++) {
    const a=i*step,c=a+step;
    if(i!==0)b.beam(at(a,3.112,2.788),at(a,4.318,3.828),.162,beam);
    b.beam(at(a,y-.211,r),at(a,y+.882,r),.116,ochre);
    b.beam(at(a,y+.814,r),at(c,y+.814,r),.108,cream);
    const mid=detail(b,'throughMid');
    b.beam(at(a,y-.022,r),at(c,y-.022,r),.069,brass);
    b.beam(at(a,y+.321,r),at(c,y+.321,r),.064,redwood);
    b.beam(at(a,y+.193,r),at(c,y+.746,r),.071,peacock);
    b.beam(at(a,y+.746,r),at(c,y+.193,r),.071,peacock);
    b.push().rotateY(a);
    b.box(.148,.061,.148,brass,0,y+.892,r);
    b.box(.238,.164,1.34,beam,0,y-.218,r-.444);
    b.pop();
    mid();
    const end=detail(b,'near');
    for(let j=0;j<5;j++){
      const a0=a+step*j/5+.003,a1=a+step*(j+1)/5-.003;
      b.quad(at(a0,y+.007,2.784),at(a0,y+.007,3.822),at(a1,y+.007,3.822),
        at(a1,y+.007,2.784),j%2?redwood:beam);
    }
    end();
  }
  // A sack hoist on the west gallery.
  b.push().rotateY(-PI/2);
  b.boxOn(.173,2.678,.199,beam,0,y,3.604);
  b.box(.134,.172,2.791,redwood,0,y+2.612,3.826);
  b.beam(V(0,y+1.404,3.604),V(0,y+2.607,4.664),.121,ochre);
  b.pole(V(-.092,y+2.478,5.033),V(.092,y+2.478,5.033),.221,11,zinc);
  b.pole(V(-.119,y+2.478,5.033),V(.119,y+2.478,5.033),.071,8,brass);
  stay(b,V(0,y+2.458,4.843),V(0,y+.043,4.839),.085,.023);
  stay(b,V(0,y+2.458,5.219),V(0,1.364,5.204),.063,.026);
  b.torus(.163,.039,6,11,brass,0,1.211,5.204);
  b.pop();
}

function windows(k:Kit):void {
  const b=k.b;
  const opening=(a:number,r:number,y:number,lean:number,lit:boolean)=>{
    b.push().translate(Math.sin(a)*r,y,Math.cos(a)*r).rotateY(a).rotateX(-lean);
    b.box(.816,1.119,.184,peacock);
    b.box(.663,.949,.068,lit?pane:zinc,0,0,.083);
    const mid=detail(b,'throughMid');
    b.box(.061,.991,.064,redwood,0,0,.135);
    b.box(.697,.043,.071,redwood,0,.16,.133);
    b.box(1.111,.116,.317,cream,0,-.572,.082);
    b.box(.981,.081,.334,ochre,0,.591,.061);
    for(const s of SIDES){
      b.push().translate(s*.524,0,-.054).rotateY(-s*.391);
      b.box(.272,.903,.081,peacock);
      for(let j=0;j<6;j++)b.box(.243,.052,.046,redwood,0,-.31+j*.121,.061);
      b.pop();
    }
    mid();
    b.pop();
    if(lit)k.light(Math.sin(a)*(r+.21),y,Math.cos(a)*(r+.21),1.23);
  };
  for(let j=0;j<8;j++){
    const a=j*PI/4+step*.5;
    opening(a,2.619,6.112,.138,j===0||j%3===2);
    if(j>0&&j<7) opening(a,2.953,2.256,.07,j%2===0);
  }
}

function cap(k:Kit):void {
  const b=k.b;
  b.cyl(2.677,2.342,.414,16,redwood,0,8.537,0);
  b.cyl(2.863,2.891,.136,16,peacock,0,8.821,0);
  b.cyl(2.323,2.982,.462,16,dark,0,8.946,0);
  b.cyl(1.531,2.319,1.617,16,tile,0,9.397,0);
  b.cyl(.281,1.583,.942,16,dark,0,10.984,0);
  b.cyl(.196,.369,.791,9,brass,0,11.867,0);
  b.blob(.219,.294,.219,1,gilt,0,12.724,0);
  b.cone(.131,.847,9,peacock,0,12.852,0);
  k.walk.cyl(2.283,2.894,4.342,16,{color:0},0,4.475,0);
  k.walk.cyl(.319,2.981,3.214,16,{color:0},0,8.767,0);
  const mid=detail(b,'throughMid');
  for(let i=0;i<16;i++) {
    const a=i*step;
    b.beam(at(a,8.821,2.451),at(a,8.894,3.138),.172,beam);
    b.beam(at(a,8.963,2.987),at(a,9.424,2.396),.122,ochre);
    b.beam(at(a,9.423,2.393),at(a,11.053,1.589),.121,redwood);
    b.beam(at(a,11.052,1.589),at(a,11.918,.284),.112,brass);
  }
  b.cyl(1.611,1.653,.122,16,brass,0,10.978,0,true);
  mid();
  const end=detail(b,'near');
  for(let i=0;i<32;i++){
    const a=i*step/2;
    for(let j=0;j<7;j++){
      const y=9.439+j*.224;
      const r=2.401-j*.108;
      const p=at(a+.008,y,r);
      const d=at(a+.192,y,r);
      b.quad(p,d,at(a+.192,y+.253,r-.166),at(a+.008,y+.253,r-.166),i%3?tile:dark,true);
      b.quad(at(a+.008,y-.061,r-.089),at(a+.192,y-.061,r-.089),d,p,dark,true);
    }
  }
  end();
  // Horn of the cap which shelters the windshaft.
  b.box(1.859,1.299,.927,peacock,0,9.318,2.307);
  b.box(2.182,.136,1.344,cream,0,9.968,2.333);
  for(const s of SIDES){
    b.push().translate(s*.531,10.31,2.32).rotateZ(-s*.51);
    b.box(1.301,.112,1.497,dark);
    b.pop();
  }
  b.pole(V(0,9.278,2.313),V(0,9.278,4.748),.273,12,beam);
  b.pole(V(0,9.278,2.662),V(0,9.278,3.06),.497,12,brass);
  b.pole(V(0,9.278,3.987),V(0,9.278,4.597),.336,12,zinc);
  b.torus(.502,.06,6,15,gilt,0,9.278,2.989);
  b.push().translate(0,8.269,-2.467).rotateY(PI);
  millSeal(b,.638,honey,true);
  b.pop();
}

export function millhouse(z:Zone,k:Kit):void {
  drum(k);
  gallery(k);
  windows(k);
  cap(k);
  threshold(k);
  drive(z,k);
}
