// Raised Voices. Coordinates in the socket frame. Positive Z is down
// the stair. The rock steps follow the walkable faces of the actual mesh.
import * as THREE from 'three';
import { Builder, MAT_ID as M } from './undercroftStone.ts';
import { inlaidTrack, packedKeyway } from './ergKeyway.ts';
import { Relief } from './embossing.ts';
import type { XY } from './embossing.ts';
import { voiceMark } from './chimeRail.ts';
import { VOICE_COLOR } from '../dungeon/signals.ts';
import { engravedBrass, beaconMaterial } from './resonatorLight.ts';
import { clamp01, smoothstep } from '../core/math.ts';
import type { SpireAccess } from '../world/spireAccess.ts';

const G=M.gilt, B=M.bronze, N=M.cavity, T=M.jade, D=M.lapis, S=M.carved, W=M.stone_block, L=M.signal_glass;
const TAU=Math.PI*2;
const pigment:Record<string,number>={erg:M.ochre,marrow:M.rubble,glass:T,high:D};
export const roadVoice:Record<string,string> = {
  spire_erg:'erg',spire_wormgrave:'marrow',spire_glass:'glass',spire_redwall:'high',
};

// Each course uses the prism's true flat normal, including its bevel.
// Blend a little towards the neighbouring facet only on the arris.
function masonry(g:Builder,faces:number,rows:number[][]) {
  const half=Math.PI/faces, flat=Math.cos(half);
  for(let j=0;j<rows.length-1;j++) {
    const [y,r,ink,o=1]=rows[j],[h,w,,q=1]=rows[j+1];
    for(let k=0;k<faces;k++) {
      const a=(2*k+1)*half,s=Math.sin(a),c=Math.cos(a);
      const rise=h-y,lip=(r-w)*flat,d=Math.hypot(rise,lip);
      if(d<.0001)continue;
      const base=g.mat.length;
      for(const side of [-1,1]) {
        const u=Math.sin(a+half*side),v=Math.cos(a+half*side);
        for(const end of [0,1]){
          g.pos.push((end?w:r)*u,end?h:y,(end?w:r)*v);
          g.nor.push((s*.92+u*.08)*rise/d,lip/d,(c*.92+v*.08)*rise/d);
          g.shade[g.mat.length]=(end?q:o)*(.956+.043*Math.sin(469*k));
          g.mat.push(ink);
        }
      }
      if(r>0)g.idx.push(base,base+2,base+1);
      if(w>0)g.idx.push(base+1,base+2,base+3);
    }
  }
}

function foot(g:Builder) {
  masonry(g,10,[[-7,7.4,W,.39],[-.35,6.68,S,.72],[.28,6.62,N,.8],[.34,6.67,B],
    [.414,6.66,S],[.5,6.6,S],[.5,5.78,B],[.5,5.721,S],[.5,3.67,S,.68]]);
  masonry(g,8,[[.5,4.8,S,.55],[.94,4.55,N],[.99,4.48,W,.61],[1.143,4.46,S],
    [1.2,4.4,W],[1.2,4.15,G],[1.2,4.126,W],[1.2,2.93,W,.68],
    [1.2,3.4,S,.44],[1.44,3.31,W,.8],[1.96,3.014,N],[2,3.05,B],[2.05,3.05,S],
    [2.1,3,S],[2.1,2.65,G],[2.1,2.617,W],[2.1,1.78,W,.43]]);
}

function reed(g:Builder, ink:number) {
  masonry(g,6,[[2.1,2.3,B,.63],[2.21,2.3,G],[2.263,2.25,N,.54],[2.304,2.193,ink],
    [2.438,2.19,B],[2.51,2.294,G],[2.568,2.271,B],[2.6,2.06,S,.51],
    [4.173,1.904,S],[10.84,1.273,B],[10.94,1.437,G],[11.02,1.45,ink],[11.25,1.45,B],
    [11.34,1.43,G],[11.46,1.25,W],[20.9,.81,B],[21.024,.996,G],[21.111,.973,ink],
    [21.29,.97,B],[21.42,.78,W],[27.975,.427,B],[28.123,.642,G],[28.301,.63,B],[28.422,.41,B]]);
}

function pivot(g:Builder,start:number,matrix:THREE.Matrix4) {
  const p=new THREE.Vector3(),n=new THREE.Matrix3().getNormalMatrix(matrix);
  for(let i=start;i<g.mat.length;i++){
    p.fromArray(g.pos,i*3).applyMatrix4(matrix).toArray(g.pos,i*3);
    p.fromArray(g.nor,i*3).applyMatrix3(n).normalize().toArray(g.nor,i*3);
  }
}
function spar(g:Builder,a:number[],b:number[],r:number,t:number,material:number,n=7) {
  const end=new THREE.Vector3().fromArray(b),start=new THREE.Vector3().fromArray(a);
  const vec=end.sub(start), length=vec.length();
  const rot=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),vec.normalize());
  const first=g.mat.length;
  g.cyl(0,length*.5,0,r,length*.5,material,n,t);
  pivot(g,first,new THREE.Matrix4().makeRotationFromQuaternion(rot).setPosition(start));
}

function socket(g:Builder,voice:string,ink:number) {
  // A lilting crown over a dark hollow. The inlay is the very stamp
  // the player will later find on a hanging bell.
  const c=2.844, z=3.568;
  g.lathe(0,0,2.934,[
    [1.13,.764,N,.56],[1.24,.767,B],[1.337,.703,G],[1.38,.703,S],
    [1.508,.652,N,.44],[1.586,.586,W],[2.09,.507,B],[2.214,.49,B],[2.215,0,N],
  ],8);
  g.box(0,2.459,2.528,.42,.476,.52,0,0,B);
  g.box(0,2.247,2.499,.51,.15,.643,0,0,G);
  for(const side of [-1,1]) {
    const x=side*.528;
    spar(g,[x,1.46,3],[x*1.27,2.752,3],.106,.07,G);
    spar(g,[x,1.47,3],[x*1.237,2.738,3],.06,.082,ink);
  }
  const first=g.mat.length;
  g.lathe(0,0,0,[[-.89,0,N],[-.86,.523,B],[-.81,.593,N],[-.645,.617,G],[-.581,.658,B],[-.515,.674,ink],
    [-.21,.674,G],[-.18,.692,B],[-.16,.699,G],[-.09,.65,N],[-.037,.625,B],
    [.012,.687,G],[.036,.678,B],[.04,.59,T],[.058,.571,G],[.072,.541,B],[.042,.506,N],
    [-.026,.464,N,.49],[.006,.434,ink],[.038,.414,G],[.045,.398,D],[.027,.38,D],[.024,0,D,.51]],40);
  pivot(g,first,new THREE.Matrix4().makeRotationX(Math.PI/2).setPosition(0,c,z));
  const plate=new Relief(g,0,c,z,Math.PI);
  plate.eye(0,0,.347,.347,.009,.048,B,36);
  voiceMark(plate,voice,0,0,.343,.069,L);
  for(let j=0;j<24;j++){
    const a=j*TAU/24,x=Math.sin(a),y=Math.cos(a);
    const star=j%6===0;
    const tooth:XY[]=[[x*.593,y*.593],[x*(star?.684:.636),y*(star?.684:.636)]];
    plate.rib(tooth,star?.022:.012,.062,star?L:G);
    if(j%3!==0)continue;
    plate.gem(x*.657,y*.657,star?.036:.017,star?.036:.017,star?ink:N,.069,8,.005);
  }
  for(const s of [-1,1]){
    const crescent:XY[]=[[.106,-.701],[.378,-.75],[.658,-.517],[.815,-.078],[.721,.45],
      [.406,.753],[.286,.956],[.335,.613],[.598,.357],[.693,-.101],[.595,-.316],[.392,-.604]];
    plate.panel(crescent.map(([x,y])=>[s*x,y]),B,-.11,.92,.031,G);
    plate.rib([[s*.648,-.188],[s*.725,.134],[s*.538,.486],[s*.328,.733]],.017,-.068,ink);
    spar(g,[s*.422,2.004,3.087],[s*.736,2.84,3.329],.108,.055,B);
    spar(g,[s*.733,2.807,3.328],[s*.579,3.37,3.291],.072,.014,G);
  }
  g.lathe(0,0,3.128,[[3.442,.162,N],[3.542,.181,B],[3.601,.122,G],[3.642,.151,N],
    [3.677,.095,L],[3.918,.159,L],[4.139,0,G]],8);
  g.lathe(0,0,3.128,[[3.799,.139,B],[3.795,.211,G],[3.834,.206,B],[3.836,.12,B]],16);
}

function escapement(ink:number) {
  const g=new Builder();
  const face=new Relief(g,0,0,0,Math.PI);
  face.eye(0,0,.471,.471,.021,.025,G,48);
  face.eye(0,0,.426,.426,.013,.028,B,48);
  for(let i=0;i<8;i++){
    const a=TAU*i/8,x=Math.sin(a),y=Math.cos(a);
    const axial=i%2===0;
    const pt=(u:number,v:number):XY=>[x*v+y*u,y*v-x*u];
    face.panel([pt(-.044,.433),pt(-.019,.54),pt(0,axial?.579:.541),pt(.046,.479),pt(.022,.432)],
      axial?ink:N,.027,.97,.009,G);
    face.rib([pt(-.036,.467),pt(-.069,.458),pt(-.152,.419),pt(-.208,.32)],.014,.029,G);
    face.gem(x*.446,y*.446,axial?.023:.014,axial?.023:.014,axial?L:G,.044,7,.004);
    if(axial){
      face.panel([pt(-.048,.428),pt(.046,.428),pt(0,.329)],D,.039,1,.01,G);
      face.gem(x*.39,y*.39,.012,.012,G,.045,6,.003);
    }
  }
  return g.build();
}

function engraving(g:Builder,voice:string,ink:number){
  // Outlines follow the taper of each plane of the shaft. The flute in
  // the middle conducts light up the six seams to the first bearing.
  for(let i=0;i<6;i++) {
    const a=i*TAU/6,u=Math.sin(a),v=Math.cos(a);
    const guide=(y:number,h:number,w:number,mat:number,extra=0)=>{
      const r=(x:number)=>2.1-.85*(x-2.1)/9+extra;
      spar(g,[u*r(y),y,v*r(y)],[u*r(h),h,v*r(h)],w,w*.76,mat,6);
    };
    guide(2.48,11.12,.106,B);guide(2.48,11.12,.042,G,.081);
    guide(3.749,10.953,.023,L,.111);
    const b=a+TAU/12, x=Math.sin(b),z=Math.cos(b);
    const first=g.mat.length;
    const face=new Relief(g,0,0,0,Math.PI);
    const shape:XY[]=[[-.46,2.643],[-.798,3.016],[-.53,9.221],[0,10.78],[.53,9.221],[.798,3.016],[.46,2.643]];
    face.panel(shape,ink,.013,.8,.045,B);
    face.rib(shape.map(([x,y])=>[x*.905,y*.975+.137]),.019,.026,G,true);
    for(const s of [-1,1]){
      face.rib([[s*.056,3.066],[s*.468,3.463],[s*.378,4.426],[s*.058,4.75]],.025,.032,G);
      face.rib([[s*.07,5.819],[s*.32,6.293],[s*.286,8.998],[s*.051,9.645]],.019,.033,G);
      face.rib([[s*.071,6.364],[s*.211,6.791],[s*.018,9.513]],.017,.043,N);
    }
    face.gem(0,5.278,.569,.661,B,.048,12,.035);
    face.gem(0,5.278,.449,.525,N,.063,12,.021);
    voiceMark(face,voice,0,5.29,.424,.087,G);
    face.gem(0,7.72,.048,.83,L,.049,4,.016);
    face.gem(0,3.942,.143,.456,B,.046,4,.023);
    const at=2.1*Math.cos(TAU/12);
    const slope=(2.1-1.25)/9*Math.cos(TAU/12);
    const xf=new THREE.Matrix4().makeRotationY(b).multiply(new THREE.Matrix4().makeRotationX(-Math.atan(slope)));
    const origin=at+2.1*slope+.009;
    pivot(g,first,xf.setPosition(x*origin,0,z*origin));
  }
}

const shoulders=[[14.6,3.36],[19.271,2.657],[24.4,1.913]];
function bearing(g:Builder,r:number,j:number,voice:string,ink:number) {
  const lower=j===0,upper=j===2;
  const n=voice==='marrow'?8:voice==='high'?6:voice==='glass'?4:5;
  const axle=lower?1.25:upper?.76:.93;
  g.lathe(0,0,0,[[-.53,axle,B],[-.336,axle+.266,G],[-.225,axle+.197,N],
    [-.121,axle+.194,B],[.119,axle+.197,T],[.196,axle+.266,G],[.355,axle+.221,B],[.5,axle,B]],n*3);
  g.lathe(0,0,0,[[-.206,r-.213,B],[-.206,r-.009,G],[-.14,r+.052,ink],
    [.052,r+.046,L],[.116,r+.046,G],[.176,r+.01,B],[.16,r-.201,N],[-.206,r-.213,B]],n*5);
  g.lathe(0,0,0,[[-.316,r-.15,G],[-.305,r-.26,B],[-.237,r-.26,G],[-.241,r-.165,B],[-.316,r-.15,G]],n*5);
  for(let i=0;i<n;i++){
    const a=i*TAU/n,c=Math.cos(a),s=Math.sin(a);
    g.box(s*r*.601,.01,c*r*.601,.076,.061,r*.382,a,0,B);
    g.box(s*r*.768,.072,c*r*.768,.031,.019,r*.239,a,0,G);
    g.box(s*r*.855,-.042,c*r*.855,.084,.062,.167,a,0,L);
    g.box(s*r,0,c*r,.142,.24,.114,a,0,B);
    g.box(s*(r+.084),0,c*(r+.084),.099,.181,.057,a,0,G);
    const drop=lower?.65:upper?.45:.37;
    g.lathe(s*r,0,c*r,[[-drop-.15,0,G],[-drop,.095,T],[-.36,.081,B],[-.334,.154,G],[-.244,.136,B],[-.187,.06,B]],6);
    if(i%2===1 || !lower)continue;
    const b=a+TAU*.5/n;
    const sx=Math.sin(b),sz=Math.cos(b);
    spar(g,[s*r*.62,.006,c*r*.62],[sx*r,-.1,sz*r],.058,.072,G,4);
    g.box(sx*(r+.01),0,sz*(r+.01),.037,.173,.051,b,0,L);
  }
}

function prongs(g:Builder,voice:string,ink:number) {
  // Turn the same casting at each fork, change the scale and
  // arc of the inner pair. Keep a clear centre for the singing crystal.
  const forks=voice==='erg'?2:voice==='marrow'?3:4;
  const fan=voice==='high'?1.54:voice==='glass'?.968:1.28;
  for(let j=0;j<forks;j++){
    const a=Math.PI*.5+j*TAU/forks;
    const u=Math.sin(a),v=Math.cos(a);
    const h=j%2===0?34.12:voice==='high'?32.359:33.36;
    const r=fan*(j%2===0?1:.91);
    const path=[[.23,28.334,.25],[.71,28.884,.295],[r,29.6,.231],[1.06*r,31.08,.147],
      [.827*r,32.158,.122],[.76*r,h,.012]];
    for(let i=1;i<path.length;i++){
      const [x,y,w]=path[i-1],[q,t,e]=path[i];
      spar(g,[u*x,y,v*x],[u*q,t,v*q],w,e,i===1||i===5?G:i===3?ink:B);
      spar(g,[u*x*.909,y+.04,v*x*.909],[u*q*.909,t+.04,v*q*.909],.056,.051,L,5);
    }
    g.lathe(u*r,29.56,v*r,[[-.25,.219,G],[-.08,.352,B],[.03,.339,ink],[.08,.33,G],[.259,.224,B]],8);
    if(forks===2) {
      spar(g,[u*.6,28.939,v*.6],[u*1.86,30.249,v*1.86],.137,.042,G);
      spar(g,[u*1.86,30.249,v*1.86],[u*2.42,30.562,v*2.42],.08,.014,G);
    }
  }
  g.lathe(0,0,0,[[28.1,.546,ink],[28.45,.25,G],[28.642,.329,L],[28.815,.18,G],[29.228,0,G]],10);
  g.lathe(0,0,0,[[29.77,0,L],[31.626,.616,L,.91,.093],[31.854,.632,T],[32.199,.545,L],[32.827,0,L]],12,6);
  g.lathe(0,0,0,[[31.603,.603,G],[31.719,.795,L],[31.813,.784,G],[31.88,.61,B]],18);
}

function postSetting(g:Builder,ink:number) {
  for(let i=0;i<6;i++){
    const a=(i+.5)*TAU/6,x=Math.sin(a)*5.4,z=Math.cos(a)*5.4;
    g.lathe(x,0,z,[[.474,.397,S,.45],[.639,.422,S],[.72,.32,G],[.774,.306,B],
      [.84,.278,W],[1.259,.208,B],[1.301,.254,ink],[1.39,.242,G],
      [1.471,.165,B],[1.491,0,B]],8);
    g.lathe(x,0,z,[[1.467,.078,B],[1.616,.118,G],[1.721,.073,B],[1.736,0,B]],8);
  }
}

// Bake large profiles first. Beyond the base of the next ridge only
// the fluting and ribbons of metal round the skyline must survive.
export function castTower(voice:string) {
  const body=new Builder();
  const ink=pigment[voice];
  foot(body);reed(body,ink);prongs(body,voice,ink);
  const far=body.idx.length;
  postSetting(body,ink);socket(body,voice,ink);engraving(body,voice,ink);
  if(voice==='erg')inlaidTrack(body);
  const rings=shoulders.map(([,r],i)=>{
    const g=new Builder();
    bearing(g,r,i,voice,ink);
    return g.build();
  });
  return {body:body.build(),far,rings,rotor:escapement(ink)};
}

export function resonator(parent:THREE.Object3D,access:SpireAccess,base:number) {
  const voice=roadVoice[access.centre.id];
  const { body, far, rings, rotor }=castTower(voice);
  const tone=new THREE.Color(VOICE_COLOR[voice]);
  const light={value:new THREE.Vector4(0,-12,base,0)};
  const material=engravedBrass(tone,light);
  const fixed=new THREE.Mesh(body,material);
  fixed.name=voice+' · spire, rail and seal';
  fixed.position.set(access.centre.x,base,access.centre.z);
  fixed.rotation.y=access.face;
  fixed.userData.sunCaster=true;
  parent.add(fixed);
  const grit=voice==='erg'?new THREE.Mesh(packedKeyway(),material):null;
  if(grit){
    grit.name='erg · sand-packed keyway';
    fixed.add(grit);
  }
  const key=new THREE.Mesh(rotor,material);
  key.name=voice+' · four teeth';
  key.position.set(0,2.844,3.632);
  fixed.add(key);
  const wheels=rings.map((geo,i)=>{
    const wheel=new THREE.Mesh(geo,material);
    wheel.position.y=shoulders[i][0];
    wheel.name=voice+' · resonator '+i;
    wheel.rotation.order='YXZ';
    wheel.userData.sunCaster=true;
    fixed.add(wheel);
    return wheel;
  });
  const height=Math.min(180,248-base-31.57);
  const beamGeo=new THREE.CylinderGeometry(.391,1.142,height,16,1,true);
  beamGeo.translate(0,height*.5,0);
  const beam=new THREE.Mesh(beamGeo,beaconMaterial(tone,light));
  beam.name=voice+' · column of sound';
  beam.position.y=31.57;
  beam.visible=false;
  fixed.add(beam);
  let lit=false,age=-1,turn=0,first=true;
  const near=body.index!.count;
  return (on:boolean,dt:number,t:number,eye:THREE.Vector3|undefined,quiet:boolean,flash=1,exposed=false) => {
    const distance=eye?Math.hypot(fixed.position.x-eye.x,fixed.position.z-eye.z):0;
    body.setDrawRange(0,distance<112?near:far);
    if(on!==lit){
      lit=on;
      age=first?4:0;
    }
    first=false;
    if(age>=0)age=Math.min(age+dt,4);
    if(grit)grit.visible=!exposed&&!on&&distance<50;
    key.visible=distance<50;
    const click=smoothstep(.045,.616,age);
    const latch=quiet?0:Math.sin((age-.616)*22)*Math.exp(-Math.max(0,age-.616)*8.6)*.041;
    key.rotation.z=.347-(on?((.5*Math.PI+.347)*click+(age>.616?latch:0)):0);
    key.position.z=3.632+(on?.034*Math.sin(click*Math.PI):0);
    const power=on?smoothstep(0,.39,age):0;
    const front=on?2.562+age*16:-14;
    light.value.set(power,front,base,quiet?0:clamp01(flash));
    beam.visible=on && front>27;
    turn+=dt*power*(quiet?.14:1);
    for(let i=0;i<3;i++){
      const w=wheels[i], y=w.position.y;
      const drive=clamp01((front-y+1)/4);
      const sweep=quiet?0:Math.exp(-Math.max(0,front-y)*.158)*drive;
      const angle=(i%2?-1:1)*(.181-i*.023);
      w.rotation.set(angle*(1-drive*.76)+sweep*.33,
        i*1.78+turn*(i%2?-.235:.16)+sweep*.248,angle*.642+.023*drive*Math.sin(t*.634+i),'YXZ');
    }
  };
}
