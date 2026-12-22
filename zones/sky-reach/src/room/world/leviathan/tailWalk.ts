import { SPRIG } from '../../render/leafAtlas.ts';
import { Rng } from '../../util/rng.ts';
import { tuft } from '../crownGrowth.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { beam, boards, brass, hemp, laundry, P, redwood, SIDES, V } from '../kitewick/craft.ts';
import { MOSSBACK_TAIL_WALK as grade, MOSSBACK_TAIL_WALK_WIDTH as width } from './back.ts';

const jade:Paint={color:[0x105663,0x369682],sss:.34,finish:16};
const saffron:Paint={color:[0xe58636,0xffdc65],sss:.4,emissive:.113,finish:16};
const feather:Paint={color:[0xf9c276,0xffffdc],sss:.4,emissive:.25};
const cuff:Paint={color:[0x651b3e,0xd75138],sss:.36,finish:16};

// This is a saddle. The fastenings turn under the timber, where the
// blanket takes the weight. Nothing is nailed into the animal's skin.
function bindings(b:MeshBuilder,z:number,side:number) {
  b.push().translate(1.633*side,.073,z);
  b.box(.258,.208,.368,cuff,0,-.078,0);
  for(const s of SIDES) {
    b.box(.279,.226,.047,brass,0,-.077,s*.147);
    const turn=V(.172*side,-.313,s*.099);
    const low=V(-.141*side,-.481,s*.075);
    b.pole(V(.122*side,-.119,s*.091),turn,.038,5,hemp);
    b.pole(turn,low,.034,5,hemp);
    b.pole(low,V(-.452*side,-.411,s*.046),.036,5,hemp);
  }
  b.blob(.068,.043,.077,0,brass,0,.028,0);
  b.pop();
}

// A curled paper hawk, beak toward camp. The double outer stripe
// remains legible over the shoulder even on the last short run.
function hawk(b:MeshBuilder,z:number) {
  const p=(x:number,v:number)=>V(x,.032,z+v);
  for(const s of SIDES){
    b.tri(p(0,.33),p(.609*s,-.137),p(0,.059),feather,true);
    b.tri(p(0,.016),p(.396*s,-.176),p(0,-.411),saffron,true);
    b.tri(p(.455*s,-.122),p(.638*s,-.194),p(.277*s,-.269),feather,true);
    b.tri(p(.101*s,.344),p(.64*s,-.058),p(.464*s,.139),saffron,true);
    for(const u of [-1,0,1]) {
      const z=u*.117;
      b.quad(p(.821*s,z),p(.848*s,z+.052),p(.877*s,z),p(.852*s,z-.047),feather,true);
    }
  }
}

function course(b:MeshBuilder,length:number,i:number) {
  const near=detail(b,'near');
  boards(b,width,length,813+i,false,.339);
  near();
  // A continuous liner beneath the cracks, with a red selvedge
  // and two bare boards between the canvas and the rope.
  b.box(width-.035,.152,length,beam,0,-.096,0);
  b.box(1.643,.031,length,jade,0,.007,0);
  for(const s of SIDES){
    b.box(.152,.036,length,cuff, .845*s,.008,0);
    b.box(.042,.038,length,saffron,.724*s,.01,0);
    b.box(.021,.037,length,feather,.787*s,.01,0);
    b.box(.24,.28,length,redwood,1.418*s,-.221,0);
    b.pole(V(s*1.63,.021,-length/2),V(s*1.63,.021,length/2),.078,7,hemp);
    b.box(.149,.051,length,jade,1.19*s,-.384,0);
    const work=detail(b,'throughMid');
    const n=i<2?4:2;
    for(let j=0;j<n;j++)bindings(b,length*((j+.5)/n-.5),s);
    work();
  }
  const n=i===0?3:i===1?4:2;
  for(let j=0;j<n;j++)hawk(b,length*((j+.5)/n-.5));
}

function pennon(k:Kit,s:number,z:number,y:number,arrival:boolean){
  const b=k.at(0,y,z).b;
  const x=1.957*s,h=arrival?2.94:2.287;
  b.pole(V(x,-.805,0),V(x,h,0),.087,8,redwood,.063);
  b.pole(V(x,-.044,0),V(x,.447,0),.112,7,cuff);
  for(const dy of [.408,1.039,h-.411,h])b.cyl(.108,.108,.081,7,brass,x,dy,0);
  b.blob(.117,.219,.117,1,saffron,x,h+.177,0);
  b.pole(V(x-.24*s,h-.149,0),V(x+1.257*s,h-.149,0),.043,7,hemp);
  b.pole(V(x,h-.63,0),V(x+.429*s,h-.142,0),.046,7,redwood);
  k.lantern(x,h-.517,-.149,1.315,0xffb836);
  const end=detail(b,'throughMid');
  const hem=(u:number,v:number)=>V(x+s*(.476+.69*u+.226*v*v),h-.163-(u<.28||u>.72?1.7:1.465)*v,
      -.036-.283*v*v+Math.sin(6*v+2*u)*.116*v);
  for(let j=0;j<5;j++){
    const lo=j*.2,hi=lo+.2;
    for(let i=0;i<7;i++){
      const t=i/7,next=(i+1)/7;
      const dye=j===0||j===4?0xf4a942:i===2&&j===2?P.ivory:i===5?P.gleam:arrival?0x248083:P.red;
      laundry(b,hem(lo,t),hem(lo,next),hem(hi,next),hem(hi,t),dye,.011*t,.011*next);
    }
  }
  end();
}

/** +Z points to the head. Rotation about +X by a negative angle
 * lifts the far end. These are the very same joints the feet climb. */
export function tailWalk(k:Kit):void {
  for(let i=0;i+1<grade.length;i++){
    const [z,y]=grade[i],[nextZ,nextY]=grade[i+1];
    const pitch=-Math.atan2(nextY-y,nextZ-z);
    const length=Math.hypot(nextY-y,nextZ-z);
    const b=k.at(0,(y+nextY)/2,(z+nextZ)/2).b;
    b.push().rotateX(pitch);
    course(b,length,i);
    b.pop();
    if(i===0||i===2)for(const s of SIDES)pennon(k,s,z+.276,y+.112,i===2);
    k.at(0,y,z);
    b.pole(V(-1.84,-.084,0),V(1.84,-.084,0),.124,8,redwood);
    for(const s of SIDES)b.pole(V(1.624*s,-.084,0),V(2.021*s,-.084,0),.139,8,brass);
  }
  const b=k.at(0,0,0).b;
  const leaves=detail(b,'throughMid');
  const r=new Rng(7321);
  for(const s of SIDES){
    for(let j=0;j<6;j++){
      const x=2.81+j*.988;
      const z=-33.36-.63*Math.cos(.41*j)+.034*j;
      const p=V(x*s,-4.43+.377*Math.sin(j),z);
      const tail=V(x*s+.123,-5.854-r.next()*.813,z-.72);
      b.pole(V(x*s,-3.276,z+1.31),p,.16,7,beam,.075);
      b.pole(p,tail,.075,6,beam,.013);
      tuft(b,r,p,1.117,{lo:0x376044,hi:0x98ad41},8,.75,.143,SPRIG.ivy);
      tuft(b,r,tail,.784,{lo:0x388479,hi:0xa8cc4e},7,.67,.135,SPRIG.willow);
      if(j===1||j===4)tuft(b,r,p.clone().lerp(tail,.58),.641,{lo:0xd9768e,hi:0xffe8ad},7,.82,.23,SPRIG.blossom);
    }
  }
  leaves();
}
