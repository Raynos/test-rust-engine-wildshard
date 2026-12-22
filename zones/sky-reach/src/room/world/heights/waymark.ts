/** A shell fan of the animal on each end of the harp. Two runs of
 * weathered brass arrowheads follow the playable strings underfoot. */
import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { brass, redwood, SIDES, V } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { enamel, patina } from './organ.ts';

const tooth: Paint={color:0xffdda1,kind:KIND.metal};
const dots: Paint={color:0x96ffeb,kind:KIND.glow,emissive:1.68};
const lip: Paint={color:0x47203d};

export function wingmarks(k:Kit,z:Zone){
  const b=k.b;
  const base=k.world(0,0,0);
  const isle=z.isl('galespine');
  const at=(x:number,v:number,rise=0)=>{
    const p=k.world(x,0,v);
    return V(x,(isle.topY(p.x,p.z)??base.y)-base.y+rise,v);
  };
  // Leave a pair of inset tracks on the bed, including a lead on either
  // end beyond the pegs. They have no collision height.
  for(const s of SIDES){
    const v=s*.989;
    for(let i=-10;i<=10;i++){
      const x=i*.489;
      const u=at(x-.219,v-.059,.044),a=at(x+.219,v-.059,.044);
      const w=at(x-.219,v+.059,.044),d=at(x+.219,v+.059,.044);
      b.quad(u,w,d,a,i%2?patina:brass,true);
      if(Math.abs(i)<5){
        b.cyl(.036,.052,.011,6,tooth, x,at(x,v,.054).y,v);
      }else{
        for(const h of SIDES) {
          const a=at(x+.053*Math.sign(x),v+.207*h,.064);
          const p=at(x-.134*Math.sign(x),v,.066);
          b.beam(a,p,.047,i%2?brass:dots,.029);
        }
      }
    }
  }
  // A carved ray tells what answers. The verse is legible on either
  // approach. Keep the moulding clear of the board line, even in turns.
  for(const s of SIDES)for(const face of SIDES){
    const end=detail(b,'throughMid');
    b.push().translate(3.091*s,1.884,.375*face).rotateY(face>0?0:Math.PI);
    b.box(1.361,.561,.102,redwood);
    b.box(1.282,.486,.052,patina,0,0,.058);
    for(const side of SIDES){
      b.box(1.327,.045,.073,brass,0,.262*side,.063);
      for(const h of SIDES)b.sphere(.031,5,4,tooth,side*.624,.175*h,.086);
    }
    b.push().translate(0,-.131,.098);
    caption(b,s*face<0?'SWEEP ALL NINE':'CALL THE RAYS',.11,1.116,tooth);
    b.pop();
    for(const t of SIDES){
      const a=V(.49*t,.204,.113),d=V(.31*t,-.014,.113),p=V(0,.083,.113);
      b.tri(a,V(.127*t,.17,.113),p,enamel,true);
      b.tri(a,d,p,enamel,true);
      b.beam(p,d,.018,brass);
      b.beam(d,a,.021,brass);
      b.sphere(.046,8,5,lip,.314*t,.113,.114);
      b.sphere(.029,6,5,dots,.314*t,.119,.146);
      b.pole(V(0,.125,.138),V(.09*t,.004,.139),.016,6,dots,.008);
    }
    b.sphere(.074,8,6,brass,0,.135,.127);
    b.pop();
    end();
  }
}
