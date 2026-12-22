/** The apprentices learn to shoot by sounding six little suspended
 * gongs. Every sail has a split swallow's tail. The outline of the
 * second flight has the long outer feathers of a hawk. */
import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import type { Kit } from '../kit.ts';
import { PI, TAU, SIDES, V, brass, panel } from './craft.ts';

const ink=0x361b3d,gilt=0xffb834,cream=0xffefc6;
const dye=(color:number):Paint=>({color,finish:17,sss:.61});
const gold:Paint={color:0xffcc55,kind:KIND.metal};
const cane:Paint={color:0xffce8e,grain:true};

export function practiceBird(k:Kit,cloth:number,trim:number,index:number){
  const {b,cloth:silk}=k;
  const high=index>=3;
  const centre=V(0,0,.036);
  // The fan of spars gives the wings a shallow dihedral. Cut the
  // stripes into the skin so the coloured borders can't z-fight.
  for(const s of SIDES){
    const fan=[
      V(0,1.065,-.083),V(.19*s,.775,-.043),V(.331*s,.555,-.057),
      V(.743*s,high?.758:.672,-.129),V(1.27*s,high?.855:.552,-.254),
      V(1.522*s,high?.59:.264,-.315),V(1.259*s,.122,-.231),
      V(1.302*s,-.092,-.279),V(1.004*s,-.175,-.134),
      V(1.074*s,-.414,-.158),V(.727*s,-.43,-.046),
      V(.494*s,-.655,-.079),V(.659*s,-1.267,-.231),
      V(.228*s,-.888,-.071),V(0,-.618,-.018)
    ];
    const scale=high?[.55,.7,.775,.942,1]:[.532,.645,.718,.939,1];
    for(let i=0;i<fan.length-1;i++){
      const a=fan[i],c=fan[i+1];
      const rim=i===0||i===13;
      const feather=i===5||i===7||i===9||i===11;
      const col=rim?[ink,trim,trim,cloth,ink]:
        [i%2?cloth:trim,cloth,cream,feather?ink:i===4?gilt:trim,ink];
      for(let j=0;j<scale.length;j++){
        const end=scale[j];
        const l=centre.clone().lerp(a,end),r=centre.clone().lerp(c,end);
        if(!j)silk.tri(centre,l,r,dye(col[j]));
        else{
          const t=scale[j-1];
          silk.quad(centre.clone().lerp(a,t),l,r,centre.clone().lerp(c,t),dye(col[j]));
        }
      }
      if(i===4||i===8||i===12){
        const root=V(0,0,-.012),tip=V(a.x,a.y,a.z-.02);
        b.pole(root,tip,.02,5,cane);
        b.blob(.047,.046,.045,0,gold,a.x,a.y,a.z);
      }
    }
    const tail=fan[12];
    // Two lengths of bias cut ribbon pay out in the same wind as
    // the pennants over the market. Zero movement at the ties.
    const point=(i:number,edge:number)=>{
      const t=i/8,ph=t*6.6+index*.46;
      const w=(.056+.021*t)*edge;
      return V(tail.x+s*(.319*t+Math.sin(ph)*t*.277+w*Math.cos(ph*.79)),
        tail.y-t*(high?1.426:1.061),tail.z-t*(.28+.13*Math.sin(ph+.8))+w*Math.sin(ph*.79));
    };
    for(let i=0;i<8;i++){
      panel(silk,point(i,-1),point(i,1),point(i+1,1),point(i+1,-1),
        i===1||i===6?cream:i===2?gilt:i===7?ink:cloth,i*.119,(i+1)*.119);
    }
  }
  b.pole(V(0,-.65,-.093),V(0,1.106,-.123),.025,6,cane);
  b.blob(.075,.092,.073,0,gold,0,1.065,-.091);
  // A black lip round a white enamel well, a vermilion bell hung
  // from four gilded claws. The note and contact share this centre.
  b.push().rotateX(PI/2);
  b.cyl(.496,.472,.087,24,{color:ink},0,.018);
  b.cyl(.427,.449,.032,24,{color:cream,emissive:.32},0,.105);
  b.cyl(.291,.31,.051,20,{color:0xef2418,emissive:.39},0,.137);
  b.cyl(.168,.171,.019,16,{color:0x7f1932},0,.188);
  b.pop();
  b.torus(.467,.029,5,24,brass,0,0,.109);
  b.blob(.14,.14,.084,1,{color:0xffcf4d,kind:KIND.glow,emissive:1.53},0,0,.211);
  for(let i=0;i<4;i++){
    b.push().rotateZ(TAU*(i+.5)/4);
    b.box(.082,.172,.092,gold,0,.49,.092);
    b.blob(.041,.043,.041,0,{color:ink},0,.482,.135);
    b.pop();
  }
}

/** Paint rubbed into the two planks where the apprentices stand. */
export function rangeMark(k:Kit){
  const b=k.b;
  const dark={color:ink},light={color:cream};
  b.push().translate(0,.009,0);
  for(let i=0;i<32;i++){
    const a=i*TAU/32;
    const p=(r:number,q:number)=>V(Math.sin(q)*r,0,Math.cos(q)*r);
    if(i%8!==0)b.quad(p(.764,a),p(.821,a),p(.821,a+.191),p(.764,a+.191),light);
    b.quad(p(.607,a),p(.675,a),p(.675,a+.197),p(.607,a+.197),dark);
  }
  b.cyl(.507,.509,.008,24,{color:0xce4639});
  b.cyl(.373,.382,.008,20,light,0,.009);
  b.cyl(.212,.218,.008,16,dark,0,.018);
  for(const s of SIDES){
    b.tri(V(0,.007,1.297),V(.274*s,.008,.758),V(0,.008,.884),s>0?light:{color:gilt},true);
    b.tri(V(s*.3,.01,.42),V(s*.988,.01,.371),V(s*1.293,.01,.618),light,true);
  }
  b.pop();
}
