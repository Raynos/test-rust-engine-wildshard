// Tea for the caravan on the east road. The fire, pebbles, light and
// smoke still come from the same working hearth in the middle.
import * as THREE from 'three';
import { M, S, latheGeo, tubeGeo } from './kit.ts';
import type { Area } from './kit.ts';
import { sack } from './cargo.ts';

const copper = {surf:S.METAL,ground:null, color:0x6c3923, color2:0xbd7847, cutaway:true};
const char = {...copper, color:0x281f1b, color2:0x503126};
const cord = {surf:S.WOOD,ground:null, color:0xa9814c, color2:0xd5ac6f,cutaway:true};
const pole = {...cord,color:0x432919,color2:0x7b5535,round:true};
export const KITCHEN = {x:14.2,z:10.6};
export const bundles = [
  {x:12.64,z:10.17,scale:1.03,turn:1.42},
  {x:12.39,z:11.01,scale:.87,turn:-.18},
  {x:13,z:11.62,scale:1.06,turn:-.40},
];

export function gateKitchen(A:Area) {
  const {x,z}=KITCHEN, b=A.props, y=A.h(x,z);
  // Preserve the three sack tints. Sit them on the grade at their own
  // feet, clear of the coals and the other two loads.
  for(const {x:px,z:pz,scale:s,turn} of bundles) {
    const ground=A.h(px,pz);
    sack(b,px,ground-.011,pz,s,turn);
    b.frame(px,ground-.011,pz,turn,()=>{
      b.cyl(.018*s,.442*s,0,.127*s,.157*s,.033*s,{...cord,color:0x754726,seg:8});
      for(const side of [-1,1])
        b.beam(.076*s,.468*s,.085*s,side*.16*s,.272*s,.248*s,.013,cord);
    });
  }
  b.frame(x,y,z,.14,()=>{
    // The three stays cross above a bent iron hook.
    for(let i=0;i<3;i++){
      const a=Math.PI*2/3*i+.58;
      const u=Math.sin(a),v=Math.cos(a);
      b.beam(u*.852,-.102,v*.852,-u*.102,1.903+.073*i,-v*.102,.052,{...pole,t2:.033});
    }
    const lashing = Array.from({length:36},(_,i)=>{
      const a=i*Math.PI*2/7;
      return new THREE.Vector3(.102*Math.sin(a),1.595+.0051*i,.102*Math.cos(a));
    });
    const twist=tubeGeo(lashing,.012,5,{caps:false});
    b.add(twist,null,{...cord,close:true});
    twist.dispose();
    b.beam(0,1.683,0,0,1.266,0,.016,{...char,round:true});
    const hook=new THREE.TorusGeometry(.052,.012,5,12,Math.PI*1.54);
    b.add(hook,M(0,1.244,0,.17,0,Math.PI*.5),char);
    hook.dispose();
    // The brass rim peeks out above a lower belly blackened by smoke.
    const body=latheGeo([[0,.476],[.171,.486],[.256,.541],[.313,.66],
      [.314,.776],[.282,.827],[.286,.849],[.319,.856],[.319,.88],[.277,.88],
      [.269,.827],[.292,.762],[.29,.639],[.22,.561],[.044,.537],[0,.537]],18);
    b.add(body,null,{...copper,color:0x1e1616,color2:0x905433,ao:.36});
    body.dispose();
    for(const s of [-1,1]){
      b.cyl(.305*s,.744,0,.044,.039,.051,{...copper,rz:-s*Math.PI*.5,seg:7});
      b.beam(.336*s,.754,0,.28*s,1.045,0,.018,{...char,round:true});
      b.beam(.28*s,1.045,0,.008*s,1.215,0,.018,{...char,round:true});
    }
    b.cyl(0,.79,0,.277,.28,.008,{surf:S.GLASS,ground:null,color:0x432519,seg:18,cutaway:true});
    b.cyl(0,.82,0,.299,.302,.02,{...copper,color:0xb97432,seg:18,open:true});
  });
}
