// A sand screen left across the mouth of the stair. Its four leaves
// follow the pressure of the old bed. The stair and the inner lining
// have their own foundation below it.
import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import { SINK_MOUTH as mouth } from '../sinkMouth.ts';
import { Batch, S } from './kit.ts';
import type { AddOpts, Area } from './kit.ts';

const tau=Math.PI*2;
const brass={surf:S.METAL,color:0xce8545,color2:0xe7b773,ground:null};
const bronze={surf:S.METAL,color:0x563323,color2:0x995a37,ground:null};
const verdigris={surf:S.METAL,color:0x193331,color2:0x355a52,ground:null};
const heart={surf:S.GLASS,color:0x51a0b1,glow:.67,ground:null};
const v=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z);

type Strip=(t:number,side:number)=>THREE.Vector3;

// A ruled band with a crisp bevel on both edges. Follow the survey at
// each corner so a rake of late light can pass between the iron teeth.
function band(b:Batch,n:number,at:Strip,depth:number,finish:AddOpts) {
  const pos:number[]=[],color:number[]=[],tri:number[]=[],uv:number[]=[];
  const face=(a:THREE.Vector3,c:THREE.Vector3,d:THREE.Vector3,e:THREE.Vector3,k:number)=>{
    const i=pos.length/3;
    for(const p of [a,c,d,e]){
      pos.push(p.x,p.y,p.z);color.push(k,k,k);
      if(finish.surf===S.METAL)uv.push(1024,k);
    }
    tri.push(i,i+1,i+2,i,i+2,i+3);
  };
  const cut=Math.min(depth*.26,.018);
  const section=(i:number)=>{
    const l=at(i/n,-1),r=at(i/n,1);
    const f=Math.min(.25,cut/l.distanceTo(r));
    const l1=l.clone().lerp(r,f),r1=r.clone().lerp(l,f);
    const a=l.clone().setY(l.y-depth),d=r.clone().setY(r.y-depth);
    return [a,l.setY(l.y-cut),l1,r1,r.setY(r.y-cut),d];
  };
  let p=section(0);
  for(let i=1;i<=n;i++){
    const q=section(i);
    for(let j=0;j<5;j++)face(p[j],q[j],q[j+1],p[j+1],j===2?1:j===1||j===3?.86:.49);
    if(i===1)face(p[0],p[1],p[4],p[5],.62);
    if(i===n)face(q[0],q[5],q[4],q[1],.62);
    p=q;
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  if(uv.length)g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(tri);
  g.computeVertexNormals();
  b.add(g,null,finish);
  g.dispose();
}

export function sinkScreen(A:Pick<Area,'h'>,material:THREE.Material) {
  const b=new Batch(20903),r=mulberry32(28941);
  const {x,z}=mouth,base=A.h(x,z);
  function polar(a:number,rho:number,rise:number){
    const px=x+Math.sin(a)*rho,pz=z+Math.cos(a)*rho;
    const h=A.h(px,pz);
    const mean=(A.h(px-.61,pz)+A.h(px+.61,pz)+A.h(px,pz-.61)+A.h(px,pz+.61))*.25;
    const smooth=h+THREE.MathUtils.clamp((mean-h)*1.47,-.094,.067);
    return v(px,smooth+rise-.024,pz);
  }
  const iron={surf:S.METAL,color:0x1e1516,color2:0x352725,ground:null,close:true};
  // Flat, crossed straps take the sole between the structural spokes.
  // Buckle them over and under the circular ties. Leave the first worn
  // stair visible from the road through gaps less than a boot long.
  const lash=(a:THREE.Vector3,c:THREE.Vector3,t:number)=>{
    b.beam(a.x,a.y,a.z,c.x,c.y,c.z,t,iron);
  };
  const ties=[.717,1.222,1.679];
  for(let i=0;i<48;i++){
    const a=tau*(i+.5)/48;
    for(const rr of ties){
      const arc=(a:number)=>polar(a,rr,-.042);
      lash(arc(a),arc(a+tau/48),.036);
    }
    const end=i%2===0?1.46:.995;
    let p=polar(a,2.306,-.033);
    for(let j=1;j<=5;j++){
      const u=j/5;
      const q=polar(a+.034*Math.sin(u*Math.PI),2.306*(1-u)+end*u,-.04+.017*Math.cos(j*Math.PI));
      lash(p,q,.032);
      p=q;
    }
  }
  const ring=(rho:number,w:number,y:number,depth:number,finish:AddOpts,start=0,length=tau,n=56)=>{
    band(b,n,(t,side)=>polar(start+t*length,rho-w*.5*side,y),depth,finish);
  };
  // The broken stone kerb is covered again in several places.
  for(let i=0;i<24;i++){
    const a=i*tau/24;
    const w=.419+.26*r();
    const bury=i===7||i===20?.18:.04*r();
    ring(2.376+w*.5,w,.065+.06*r()-bury,.96,
      {surf:S.CHERT,ground:null,color:0x6e3930,color2:0xad744b,tint:.27},a+.005,tau/24-.011,4);
  }
  ring(2.367,.177,.069,1.25,bronze);
  ring(2.286,.046,.079,.117,brass);
  ring(2.49,.053,.098,.213,verdigris);
  ring(2.593,.029,.092,.13,brass);
  // A dark wall, a depth stop and the first flight bending to the
  // north landing. Less daylight reaches each successive tread.
  b.cyl(x,base-5.21,z,2.348,2.275,6.25,
    {surf:S.STONE,color:0x050711,color2:0x38241e,ao:.65,open:true,double:true,seg:32,ground:null});
  b.cyl(x,base-5.56,z,2.31,2.31,.45,{surf:S.VOID,color:0x060814,ground:null,seg:24});
  for(let i=0;i<16;i++){
    const a=.34+i*.293;
    const h=base-.39-i*.263;
    const px=x+1.5*Math.sin(a),pz=z+1.5*Math.cos(a);
    b.frame(px,h,pz,a,()=>{
      const c=new THREE.Color(0x634a37).multiplyScalar(Math.exp(-i*.196));
      b.box(0,-.28,0,.519,.28,1.756,{surf:S.CHERT,color:c.clone().multiplyScalar(.39).getHex(),color2:c.getHex(),ground:null});
      b.box(.216,-.025,0,.06,.036,1.773,{...bronze,color:c.getHex(),color2:c.clone().multiplyScalar(1.24).getHex()});
      if(i%4===1)b.box(.22,-.13,-.607,.066,.069,.29,{...heart,glow:.39});
    });
  }
  b.cyl(x,base-5.1,z,.62,.677,4.91,{surf:S.STONE,color:0x191017,color2:0x503135,ground:null,seg:10});
  // Two centre rails run across the hinges. Six finer spokes on each
  // leaf stop at the outer latch. The teeth are blackened on the sides.
  for(let i=0;i<24;i++){
    const a=i*tau/24,bar=i%6===0,even=i%2===0;
    const start=even?.373:.99;
    const width=bar?.164:even?.076:.053;
    band(b,10,(t,side)=>{
      const radius=start+(2.32-start)*t;
      const angle=a+side*width*.5/radius+(bar?0:.115*Math.sin(t*Math.PI));
      return polar(angle,radius,bar?.059:.027);
    },bar?.217:.144,bar?bronze:verdigris);
    const p=polar(a,2.17,.04);
    b.cyl(p.x,p.y,p.z,.058,.08,.06,{...brass,seg:6});
    if(bar){
      const l=polar(a,2.133,.04);
      b.frame(l.x,l.y,l.z,a,()=>{
        b.box(0,-.21,0,.28,.237,.41,{...bronze,taper:.12});
        b.box(0,.026,.049,.154,.036,.154,{...brass,ry:Math.PI/4});
        b.box(0,.059,.049,.081,.024,.081,{...heart,ry:Math.PI/4});
      });
    }
  }
  ring(.432,.143,.062,.319,bronze,0,tau,24);
  ring(.511,.039,.075,.074,brass,0,tau,28);
  ring(.998,.108,.046,.141,verdigris,0,tau,32);
  ring(1.037,.023,.054,.066,brass,0,tau,32);
  ring(1.448,.049,.054,.099,bronze);
  ring(1.916,.085,.049,.126,verdigris);
  ring(2.152,.096,.064,.124,bronze);
  b.cyl(x,base-.286,z,.39,.42,.31,{...verdigris,seg:12});
  b.cyl(x,base+.02,z,.266,.32,.052,{...brass,seg:12});
  b.cyl(x,base+.071,z,.229,.241,.019,{...bronze,seg:12});
  b.cyl(x,base+.091,z,.211,.212,.011,{...verdigris,seg:12});
  b.cyl(x,base+.102,z,.086,.09,.017,{...brass,seg:8});
  for(let i=0;i<4;i++)b.frame(x,base+.08,z,i*tau/4,()=>{
    b.box(0,.022,.144,.069,.013,.07,{...heart,ry:Math.PI/4});
  });
  const mesh=b.build(material,'Sink • open stair');
  mesh.visible=false;
  return mesh;
}
