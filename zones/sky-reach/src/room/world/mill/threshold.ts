import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, V, beam, brass, hemp, redwood } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import { limestone, voussoirs } from '../kitewick/masonry.ts';
import { cream, honey, millSeal, ochre, peacock, zinc } from './wheel.ts';

export const floor=.263;
const start=3.174;
const run=6.097;
const drop=2.943;
const width=2.212;
const angle=Math.atan(drop/run);
const length=Math.hypot(run,drop);
const bed:Paint={color:0};

function boarding(k:Kit):void {
  const b=k.b;
  k.walk.cyl(2.987,2.991,.737,16,bed,0,floor-.737,0);
  k.walk.box(width,.321,.646,bed,0,floor-.1605,start-.323);
  k.walk.push().translate(0,floor,start).rotateX(angle);
  k.walk.box(width,.191,length,bed,0,-.0955,length*.5);
  k.walk.pop();

  b.box(width,.173,.712,redwood,0,floor-.09,start-.344);
  b.push().translate(0,floor,start).rotateX(angle);
  b.box(width,.136,length,beam,0,-.109,length*.5);
  const mid=detail(b,'throughMid');
  for(let i=0;i<22;i++){
    const z=(i+.5)*length/22;
    b.box(width+.176,.148,length/22-.009,i%3?redwood:beam,0,-.079,z);
  }
  for(const s of SIDES) {
    b.box(.188,.084,length,beam,s*1.128,-.024,length*.5);
    b.box(.128,.104,length,peacock,s*1.214,.842,length*.5);
    b.box(.137,.046,length,cream,s*1.214,.895,length*.5);
    b.box(.089,.071,length,redwood,s*1.214,.402,length*.5);
  }
  mid();
  const close=detail(b,'near');
  for(let i=0;i<22;i++){
    const z=(i+.5)*length/22;
    for(const s of SIDES) b.cyl(.024,.022,.017,6,zinc,s*.973,-.013,z);
    if(i%4===1) {
      b.box(1.673,.028,.067,cream,0,.004,z);
      for(const s of SIDES)b.box(.196,.038,.079,brass,s*.829,.007,z);
    }
  }
  close();
  b.pop();
  for(let i=0;i<4;i++){
    const t=.037+.246*i,z=start+t*run;
    for(const s of SIDES){
      const x=1.219*s,y=floor-t*drop;
      b.boxOn(.166,2.696,.167,beam,x,y-1.667,z);
      b.box(.213,.149,.216,ochre,x,y+.983,z);
      b.box(.222,.038,.226,cream,x,y+1.047,z);
      if(i===0||i===3){
        b.cyl(.027,.081,.159,7,brass,x,y+1.043,z);
        k.lantern(x,y+1.379,z,1.249);
      }
      const end=detail(b,'near');
      for(let j=0;j<3;j++)b.push().translate(x,y+.671+.031*j,z).rotateY(PI/4)
        .ring(.141,.019,4,4,hemp,0,0,0).pop();
      end();
    }
  }
  // A continuous clear run, down either side of the cart track.
  for(const s of SIDES) {
    for(let j=0;j<7;j++) {
      const t=(j+.5)/7;
      k.solid(1.227*s,floor-t*drop+.289,start+t*run,.083,.678,run/14);
    }
  }
}

function doors(b:MeshBuilder):void {
  for(const s of SIDES){
    b.push().translate(s*1.22,floor,2.943).rotateY(s*.706);
    for(let j=0;j<5;j++){
      b.boxOn(.231,2.413,.113,j%2?peacock:ochre,s*(j+.5)*.234,.013,0);
    }
    for(const y of [.403,1.923]){
      b.box(1.211,.184,.168,redwood,s*.58,y,0);
      b.box(.731,.097,.187,zinc,s*.343,y,.016);
      b.cyl(.063,.063,.274,7,brass,0,y-.137,.094);
    }
    b.beam(V(s*.118,.483,.087),V(s*1.067,1.874,.087),.126,cream);
    b.torus(.098,.017,5,9,brass,s*1.024,1.126,.089);
    b.pop();
    b.boxOn(.197,2.66,.362,redwood,s*1.163,.19,2.823);
    b.boxOn(.299,.48,.431,limestone,s*1.181,.095,2.829);
    b.box(.288,.119,.382,brass,s*1.172,2.619,2.831);
    b.box(.137,2.182,.054,cream,s*1.165,1.636,2.988);
  }
  b.push().translate(0,0,2.847);
  voussoirs(b,1.053,.472,.309,.442,2.617,11,limestone,cream);
  b.box(2.681,.461,.128,peacock,0,3.516,.044);
  b.box(2.795,.063,.203,cream,0,3.741,.044);
  b.box(2.795,.054,.203,brass,0,3.282,.044);
  const end=detail(b,'near');
  b.push().translate(0,3.513,.117);
  caption(b,'MILLSTONE',.264,2.157,{color:P.ivory});
  for(const s of SIDES){
    b.push().translate(s*1.213,0,.014);
    millSeal(b,.116,honey);
    b.pop();
  }
  b.pop();
  end();
  b.pop();
}

export function threshold(k:Kit):void {
  boarding(k);
  doors(k.b);
  const b=k.b;
  b.cyl(2.963,3.154,1.938,16,beam,0,-1.786,0);
  const close=detail(b,'near');
  for(let i=0;i<24;i++){
    const x=(i-11.5)*.238;
    const z=Math.sqrt(2.946**2-x*x);
    b.box(.229,.13,2*z,i%5?redwood:beam,x,floor-.066,0);
    for(const s of SIDES)b.cyl(.021,.018,.013,6,zinc,x,floor-.009,(z-.296)*s);
  }
  close();
  const distant=detail(b,'beyondNear');
  b.cyl(2.901,2.948,.165,16,redwood,0,.096,0);
  distant();
}
