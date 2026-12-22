// Lapis, bronze and the ridged shell of a very old sea. The foreground
// silhouette of the palms repeats the marks on Heartstone's three vanes.
import * as THREE from 'three';
import { S, M, curve, tubeGeo } from './kit.ts';
import type { Batch } from './kit.ts';

const warm={color:0x98715a,color2:0xd7bd94,surf:S.STONE,ground:null};
const umber={...warm,color:0x473738,color2:0x7c564a};
const brass={color:0x8a4922,color2:0xd5a660,surf:S.METAL,ground:null};
const patina={...brass,color:0x1f393c,color2:0x529386};
const onyx={...umber,color:0x15232d,color2:0x28323a};

export function listenerMask(b:Batch,i:number,h:number){
  const brow=2.9+.55*h, k=.55*h;
  const ring=(y:number,z:number,r:number,t:number,sx=1)=>{
    const g=new THREE.TorusGeometry(r,t,6,26);
    b.add(g,M(0,y,z,0,0,0,[sx,1,1]),brass);
    g.dispose();
  };
  const bead=(x:number,y:number,z:number,r:number)=>{
    const g=new THREE.IcosahedronGeometry(r,0);
    b.add(g,M(x,y,z),brass);g.dispose();
  };
  // Cast ear cup. Its small end plugs into the temple and the rolled
  // rim faces the plaza. A strut carries the weight back to the shoulder.
  const joint=new THREE.Vector3(-.84,brow+.19,-.063);
  const axis=new THREE.Vector3(-.65,.26+.06*(i%3),.59).normalize();
  const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis);
  const seat=new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition(joint);
  const lathe=(profile:number[][],coat:typeof brass|typeof umber)=>{
    const g=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),24);
    b.add(g,seat,{...coat,double:true});
    g.dispose();
  };
  lathe([[.35,-.26],[.32,.02],[.21,.34],[.24,.69],[.36,1],[.59,1.24],[1.06,1.53],[1.17,1.59]],patina);
  lathe([[.001,.23],[.13,.34],[.17,.72],[.286,1],[.51,1.29],[1.12,1.66]],umber);
  for(const [y,r,t] of [[.11,.347,.069],[.61,.233,.041],[1.24,.603,.043],[1.54,1.08,.049],[1.62,1.155,.079]]){
    const g=new THREE.TorusGeometry(r,t,6,28);
    g.rotateX(Math.PI/2);g.translate(0,y,0);
    b.add(g,seat,brass);g.dispose();
  }
  const brace=joint.clone().addScaledVector(axis,1.03);
  b.beam(-1.13,brow-1.15,.064,brace.x,brace.y,brace.z,.089,{...brass,round:true});
  b.box(-.99,brow-.23,-.384,.64,.871,.751,{...patina,taper:.32});
  for(const side of [-1,1]){
    const arc=tubeGeo(curve([[side*1.39,3.43,.57],[side*1.27,brow-1.91,.774],
      [side*.54,brow-1.22,.942],[side*.07,brow-1.38,1.046]],13),.068,6);
    b.add(arc,null,brass);arc.dispose();
  }
  // Dark eye, worn brow and the sun disc. A slight lean survives in
  // the block behind the face. Stack the plates plumb over the lip.
  b.box(0,brow,.74,1.69,.31,.48,{...onyx,taper:.19});
  b.box(0,brow+.316,.662,2.08,.38,.734,{...warm,taper:.19});
  b.box(0,brow+.216,1.041,1.91,.091,.086,brass);
  b.box(0,brow-.39,.701,1.42,.41,.456,{...patina,taper:-.17});
  b.box(0,brow-.591,.812,.808,.215,.416,{...warm,taper:-.24});
  ring(brow,1.046,.174,.039,1.15);
  const sun=new THREE.CircleGeometry(.148,12);
  b.add(sun,M(0,brow,1.042),patina);sun.dispose();
  // The older ones have lost teeth along the crown.
  for(let j=-3;j<=3;j++){
    const worn=(i*5+j+9)%7;
    const height=.514+.18*(3-Math.abs(j))-(worn===1?.309:0);
    b.box(j*.283,brow+.52,.21,.274,height,1.068,{...umber,taper:.36,rz:-j*.045});
    b.box(j*.283,brow+.57,.754,.101,height*.77,.05,{...brass,taper:.22,rz:-j*.045});
  }
  // A taut fold touches each elbow. Cuffs, fingers and thumb cup a resonator.
  for(const side of [-1,1]){
    const x=side*1.68;
    const fold=tubeGeo(curve([[side*.45,brow-.49,.49],[side*1.22,brow-1.28,.43],
      [side*1.08,3.04+.22*k,.91],[side*.65,2.48,1.37]],13),u=>.16+.09*Math.sin(Math.PI*u),8,{flat:.66});
    b.add(fold,null,patina);fold.dispose();
    for(let j=0;j<3;j++){
      const at=side*(.67+j*.292),tip=1.59+.224*(2-j);
      b.beam(x,2.68,.88,at,2.68,tip,.184,{...warm,close:j===2});
      b.beam(at,2.68,tip,side*(.38+j*.284),2.27,2.262,.191,warm);
      b.beam(at,2.65,tip,at+side*.092,2.692,tip-.17,.204,j===1?brass:umber);
    }
    b.box(x,2.25,.49,1.129,1.28,.496,{...patina,taper:.04});
    for(const z of [.54,.86])b.box(x,2.214,z,1.19,1.345,.092,brass);
    for(let j=0;j<6;j++){
      const y=brow-.84-j*.477;
      if(y<3)continue;
      b.box(side*(.76+j*.059),y,.74,.171,.339,.282,{...brass,rz:side*.21});
    }
    bead(side*.65,brow+.36,1.073,.113);
    bead(x,2.87,.73,.107);
    // Carved ear and the stiff cheek plates.
    b.box(side*.922,brow-.148,.33,.275,1.143,.621,{...umber,taper:.18});
    for(let j=0;j<3;j++)b.box(side*.84,brow-.164-j*.209,.58,.29,.182,.659,
      {...(j===0?brass:warm),ry:side*.32});
  }
  // An open mouth at the lap. The reply is emitted in front of it.
  b.box(0,1.78,1.95,1.39,.985,.831,{...umber,taper:.31});
  ring(2.3,2.418,.616,.085);ring(2.3,2.469,.419,.05);
  const bell=new THREE.CylinderGeometry(.53,.241,.417,24,1,true);
  b.add(bell,M(0,2.3,2.177,0,Math.PI/2),{...patina,double:true});
  bell.dispose();
  for(let j=0;j<8;j++)bead(.608*Math.sin(j*.7854),2.3+.608*Math.cos(j*.7854),2.484,.077);
  // Incised scales across the seat and three descending pendants.
  for(let j=-4;j<=4;j++)b.box(j*.42,1.13,1.83,.387,.58-.041*Math.abs(j),.182,
    {...(j%2?warm:umber),taper:.32});
  for(let j=-1;j<=1;j++)b.box(.29*j,.72,1.94,.156,.41-.08*Math.abs(j),.14,{...brass,taper:-.32});
}
