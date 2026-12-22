import { GLASS_CONDUCTOR_TIP } from '../spireAccess.ts';
import { POI } from '../zone.ts';
import { conductorGlass } from './fulgurite.ts';
import { S, latheGeo } from './kit.ts';
import type { AddOpts, Area } from './kit.ts';

const bronze={surf:S.METAL,color:0x815236,color2:0xc0844f,ground:null};
const oxide={surf:S.METAL,color:0x213639,color2:0x497369,ground:null};
const gold={surf:S.METAL,color:0xe9ae60,ground:null};
const inlay={surf:S.GLASS,color:0x7fe2cf,glow:.57,ground:null};

/** Six rain channels drain into the plinth. The long axis of the fork
 * sits across the sightline of the player facing the central spire. */
export function groundingRod(A:Area,x:number,z:number){
  const b=A.props, y=A.h(x,z), face=Math.atan2(x-POI.spire_glass.x,z-POI.spire_glass.z);
  b.frame(x,y,z,face,()=>{
    const base=latheGeo([[1.02,-.51],[1.055,.12],[.982,.21],[.903,.25],
      [.858,.69],[.839,.72],[.8,.77],[.51,.78],[.02,.77]],12);
    b.add(base,null,{color:0x47383b,color2:0x8b715e,surf:S.CHERT,ground:y,ao:.38});
    base.dispose();
    const course=(bottom:number,top:number,r:number,t:number,material:AddOpts,seg=12)=>
      b.cyl(0,bottom,0,t,r,top-bottom,{...material,seg});
    course(.215,.306,.992,.938,oxide);
    course(.292,.321,.944,.922,gold);
    course(.674,.804,.862,.914,bronze);
    course(.805,.842,.917,.888,gold);
    course(.841,.915,.882,.783,oxide);
    course(.912,.948,.756,.751,bronze);
    const bell=latheGeo([[.67,.94],[.63,1.018],[.49,1.074],[.425,1.2],
      [.48,1.24],[.481,1.34],[.34,1.37],[.31,1.14]],12);
    b.add(bell,null,bronze);
    bell.dispose();
    course(1.02,1.08,.605,.568,oxide);
    course(1.125,1.15,.499,.496,inlay);
    course(1.266,1.324,.493,.493,gold);
    const seed=Math.round(x*413+z*211);
    const crystal=conductorGlass(seed,GLASS_CONDUCTOR_TIP);
    b.add(crystal,null,{surf:S.FULGURITE,glow:.21,ground:null});
    crystal.dispose();
    for(let j=0;j<6;j++)b.frame(0,0,0,(j+.5)*Math.PI/3,()=>{
      // Straps and rivets bridge the joints between stone courses.
      b.beam(0,.302,.896,0,.68,.848,.147,{...oxide,t2:.062});
      b.beam(0,.32,.937,0,.684,.885,.031,{...gold,t2:.012,close:true});
      b.beam(0,.507,.887,0,.523,.967,.061,{...bronze,t2:.046,round:true,close:true});
      b.beam(0,.886,.783,0,1.41,.491,.082,{...bronze,t2:.067});
      b.beam(0,1.375,.502,0,1.624,.345,.084,{...gold,t2:.056});
      b.beam(0,1.61,.35,0,2.47,.304,.05,{...oxide,t2:.036});
      if(j%2===0)b.beam(0,1.624,.375,0,2.47,.329,.021,{...inlay,close:true});
    });
    course(2.41,2.54,.388,.368,bronze);
    course(2.46,2.497,.391,.389,gold);
    course(4.405,4.48,.246,.219,bronze);
    course(4.477,4.534,.22,.211,gold);
    for(const s of [-1,1])b.frame(0,0,0,s*Math.PI/2,()=>{
      // The long tapered return leaves a slit of sky beside the glass.
      b.beam(0,1.29,.44,0,1.97,.625,.071,bronze);
      b.beam(0,1.955,.625,0,2.58,.624,.076,oxide);
      b.beam(0,2.56,.624,0,3.235,.418,.071,bronze);
      b.beam(0,1.963,.626,0,2.07,.626,.062,{...gold,round:true});
      b.beam(0,2.43,.626,0,2.54,.626,.063,{...gold,round:true});
      b.beam(0,2.447,.62,0,2.472,.35,.05,bronze);
      b.beam(0,2.601,.635,0,3.23,.446,.02,{...gold,close:true});
    });
    course(GLASS_CONDUCTOR_TIP-.309,GLASS_CONDUCTOR_TIP-.18,.105,.072,bronze,8);
    course(GLASS_CONDUCTOR_TIP-.18,GLASS_CONDUCTOR_TIP,.079,0,gold,8);
  });
  A.post(x,y-.5,z,2.5,.9);
}
