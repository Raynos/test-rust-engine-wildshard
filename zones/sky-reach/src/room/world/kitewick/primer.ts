import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import type { Zone } from '../zone.ts';
import { P, SIDES, V, PI, brass, beam, redwood, hemp, panel } from './craft.ts';
import { caption } from './lettering.ts';
import { detail } from '../artDistance.ts';

const deep: Paint = { color: [0x113347, 0x116270], grain: 'x' };
const ink: Paint = { color: 0xfff1c5, emissive: .47, kind: 4 };
const rim: Paint = { color: [0xb64c1e, 0xffbe48], grain: 'x' };
const scarf: Paint = { color: P.red, grain: true };

/** A cut-down racing board. Build the thwart and metal shoe around
 * the existing lantern post between the walking and boarding lanes. */
function deck(b: MeshBuilder) {
  const stations = [
    [-1.49,.225,.103],[-1.37,.269,.044],[-1.17,.344,.016],[-.76,.392,.002],
    [.51,.394,0],[.91,.372,.012],[1.185,.314,.065],[1.401,.215,.153],[1.613,.038,.269],
  ];
  for (let i=1;i<stations.length;i++) {
    const [x0,r0,z0] = stations[i-1];
    const [x1,r1,z1] = stations[i];
    const plank=(a:number,c:number,z:number,paint:Paint,side=1) => {
      const lo = side > 0 ? a : -c, hi = side > 0 ? c : -a;
      b.quad(V(x0,lo*r0,z+z0),V(x1,lo*r1,z+z1),V(x1,hi*r1,z+z1),V(x0,hi*r0,z+z0),paint);
    };
    plank(-.794,.794,0,deep);
    plank(1,-1,-.125,redwood);
    for(const s of SIDES){
      plank(.794,.86,0,ink,s);
      plank(.86,1,0,rim,s);
      const front=s>0?0:-.125, back=-.125-front;
      b.quad(V(x0,r0*s,z0+front),V(x1,r1*s,z1+front),V(x1,r1*s,z1+back),V(x0,r0*s,z0+back),rim);
      b.pole(V(x0,r0*s,z0),V(x1,r1*s,z1),.018,5,brass);
    }
    if(i===1||i===stations.length-1){
      const [x,r,z] = i===1 ? stations[0] : stations[i];
      const s = i===1 ? -1 : 1;
      b.quad(V(x,r*s,z),V(x,-r*s,z),V(x,-r*s,z-.125),V(x,r*s,z-.125),brass);
    }
    if(i===1 || i===stations.length-2) {
      b.quad(V(x0,-r0*.79,z0+.005),V(x1,-r1*.79,z1+.005),V(x1,r1*.79,z1+.005),V(x0,r0*.79,z0+.005),scarf);
    }
  }
  const near = detail(b,'throughMid');
  b.push().translate(-.122,0,.034);
  caption(b,'CALL BOARD',.322,1.983,ink,true);
  b.pop();
  for(const s of SIDES){
    b.blob(.042,.042,.031,0,brass,-1.411,.149*s,.085);
    b.blob(.024,.024,.017,0,brass,.647,.304*s,.011);
    b.blob(.024,.024,.017,0,brass,-.791,.304*s,.013);
    b.beam(V(.94,.218*s,.04),V(1.177,0,.102),.064,ink);
    b.beam(V(1.213,.165*s,.111),V(1.41,0,.18),.049,ink);
    b.box(.102,.716,.055,beam,.506*s,0,-.142);
    b.pole(V(.509*s,.045,-.142),V(.45*s,.415,-.233),.056,6,redwood);
  }
  near();
}

/** Forked swallowtail at the first jump. Upper gold, lower blue. */
function pennant(b: MeshBuilder) {
  for (const s of SIDES) {
    const dye = s>0 ? P.red : 0x147789;
    const end = (t:number,h:number) => V(
      t*1.77 - h*t**5*.35, 3.758+s*(.287*h + .339*t) - .18*t + .09*Math.sin(t*6),
      -.182 - t*1.18 + .163*Math.sin(t*8));
    for(let i=0;i<11;i++){
      const a=i/11,c=(i+1)/11;
      for(let j=0;j<3;j++){
        const u=[0,.14,.84,1];
        const col=j===1 && i!==2 && i!==7 ? dye : i===7 ? P.gold : P.ivory;
        panel(b,end(a,u[j]),end(c,u[j]),end(c,u[j+1]),end(a,u[j+1]),col,.42*a,.42*c,.7);
      }
    }
  }
}

export function orchardLaunchPost(z: Zone): void {
  const bridge = z.ways.ways.find(w=>w.id==='rope:orchard1-kitewick');
  if(!bridge)return;
  const a=bridge.from.pos,b=bridge.to.pos;
  const along=V(b.x-a.x,0,b.z-a.z).normalize();
  const base=a.clone().addScaledVector(along,-.2).addScaledVector(V(-along.z,0,along.x),1.02);
  const k=z.kit('orchard1').at(base.x,base.y,base.z,-PI/2+.08);
  const wood=k.b;
  wood.cyl(.067,.099,2.726,8,redwood,0,1.515,-.25);
  wood.box(.169,.225,.192,beam,0,1.578,-.217);
  wood.cyl(.083,.115,.232,8,brass,0,3.99,-.25);
  wood.cyl(.131,.131,.094,8,rim,0,2.904,-.25);
  wood.blob(.125,.153,.125,0,brass,0,4.312,-.25);
  wood.cyl(.117,.136,.11,8,rim,0,3.941,-.25);
  wood.cyl(.124,.117,.091,8,brass,0,3.428,-.25);
  for(let i=0;i<5;i++)wood.ring(.271,.034,4,12,hemp,0,1.47+i*.066,-.07);
  for(let i=0;i<3;i++)wood.ring(.111,.021,4,9,hemp,0,3.509+i*.043,-.25);
  // Hang it above the bridge. A board kicked into the air on the
  // near side of the lamp can pass without its rider disappearing.
  wood.box(2.916,.117,.131,beam,-1.214,3.468,-.243);
  wood.pole(V(-.055,2.154,-.25),V(-1.758,3.462,-.25),.078,6,redwood);
  for(const x of [-2.48,-1.36,-.287])wood.box(.099,.161,.164,brass,x,3.468,-.243);
  wood.push().translate(-1.269,3.156,.041).rotateZ(-.017);
  deck(wood);
  wood.pop();
  pennant(k.cloth);
}
