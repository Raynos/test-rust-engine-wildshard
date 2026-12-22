// What Hask lost on the western bank. The two jars still in the pannier
// come off the same wheel as the one half buried further down the slope.
import * as THREE from 'three';
import { G } from '../../core/g.ts';
import { S, curve, tubeGeo } from './kit.ts';
import type { Area, Batch } from './kit.ts';
import { earthenware, JARS, wheelRadius } from './lastwaterCeramics.ts';
import { loomPanel } from './shelter.ts';

export const PANNIER = { x: -207.4, z: 127.52 };
type Point = [number,number,number];
const tau = Math.PI * 2;
const reed = { surf:S.WOOD, color:0xb47742, color2:0xe3bb75, ground:null };
const hide = { surf:S.WOOD, color:0x552823, color2:0x773821, ground:null };
const ring = { surf:S.METAL, color:0x864929, color2:0xffcb72, ground:null };
const rope = { surf:S.CLOTH, color:0x9e321a, color2:0xdb7032, ground:null };
const blue = { surf:S.CLOTH, color:0x173547, color2:0x247582, ground:null };

function cord(b: Batch, path: THREE.Vector3[], radius: number, finish: typeof reed | typeof ring | typeof rope, flat=1) {
  const g=tubeGeo(path,radius,5,{flat});
  b.add(g,null,finish);
  g.dispose();
}

// A rounded rectangle with a buckle in its near rim. The binding, broken
// stave ends and loose straps share this surface, even through the dent.
function wall(u:number, v:number, dr=0): Point {
  const a=tau*u, x=Math.cos(a), z=Math.sin(a);
  const side=(q:number)=>Math.sign(q)*Math.pow(Math.abs(q),.69);
  const fold=Math.max(0,x)**4 * Math.exp(-18*(z-.36)**2);
  const s=.8+.21*v+.07*Math.sin(v*Math.PI)+.013*Math.sin(a*6.0+v*3)+dr;
  return [.36*side(x)*s-.092*v-.094*v*v*fold,
    v*(.59+.026*Math.sin(a*3.0)+.047*side(z)-.12*fold*v)-.054, .72*side(z)*s+.062*v];
}

function pack(b:Batch) {
  const body=loomPanel(48,16,(u,v)=>wall(u,v,.015*Math.cos(u*tau*12)*Math.cos(v*tau*8)));
  const colours=[];
  for(let j=0;j<=16;j++)for(let i=0;i<=48;i++) {
    const weave=.86+.14*Math.cos(i*Math.PI/2+j*Math.PI);
    const stain=(.51+.46*j/16)*weave;
    colours.push(stain,stain*(j===13||j===3?.44:.94),stain*.83);
  }
  body.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  b.add(body,null,{...reed,double:true,shadowLevel:1});
  body.dispose();
  for(const v of [.125,.72,.94,1]){
    const pts=Array.from({length:41},(_,i)=>new THREE.Vector3(...wall(i/40,v,.018)));
    cord(b,pts,v===1?.027:.016,v===.72?blue:v===.94?hide:reed);
  }
  for(let j=0;j<16;j++){
    const u=(j+.32)/16;
    const split=j===1||j===2;
    const line=Array.from({length:6},(_,i)=>{
      const p=new THREE.Vector3(...wall(u,.2*i,.029));
      if(split&&i===5)p.add(new THREE.Vector3(.092,.147*(j===1?1:.46),.06));
      return p;
    });
    cord(b,line,.017,reed);
    if(!split)b.beam(...wall(u-.009,.88,.051),...wall(u+.009,1.019,.039),.019,{...hide,round:true});
  }

  // Two broad leather keepers. One was torn out through the rim.
  for(const s of [-1,1]){
    const u=s*.114;
    const at=(w:number,v:number)=>wall(u+(w-.5)*.032+.014*v,v,.09);
    const strap=loomPanel(3,8,at);
    b.add(strap,null,{...hide,double:true});
    strap.dispose();
    for(const [w1,v1,w2,v2] of [[0,.6,1,.6],[0,.79,1,.79],[0,.6,0,.79],[1,.6,1,.79],[.5,.75,.5,.559]]){
      b.beam(...at(w1,v1),...at(w2,v2),.009,{...ring,round:true});
    }
  }
  const sling=curve([wall(-.11,.96,.07),[.074,.76,-.53],[-.32,.94,-.12],
    [-.43,.92,.17],[-.42,.76,.42],wall(.32,.94,.07)],14);
  cord(b,sling,.047,hide,.37);
  for(let i=0;i<4;i++)cord(b,[sling[5+i],sling[6+i]],.05,i===0||i===3?ring:blue,.47);

  earthenware(b,-.074,.016,-.331,{kind:0,scale:.781,base:0xb9613d,yaw:.3,tilt:-.07,finish:'painted'});
  earthenware(b,-.081,.019,.174,{kind:1,scale:.824,base:0x226877,yaw:2.83,tilt:-.08,finish:'glazed'});
  // The blanket catches on the torn stave and falls clear on the near side.
  const drape=(u:number,v:number):Point=>{
    const a=-.096+.177*u, climb=Math.min(1,(1-v)*1.63);
    const p=wall(a,climb,.1);
    const pleat=Math.sin(29*u+v*4)*.018+.016*Math.cos(17*u-v*3);
    p[0]-=.082*Math.pow(Math.max(0,1-v*2.60),1.52);
    p[0]+=pleat+.08*v*v;
    p[1]+=.059-Math.max(0,1-v*2.6)*.113+.039*v*Math.cos(17*u+v)+.047*v;
    p[2]+=.12*v*v;
    return p;
  };
  const rug=loomPanel(16,20,drape);
  b.add(rug,null,{surf:S.FLY,color:0xc53d1d,dye:0xf3ae4a,double:true,ground:null,shadowLevel:1});
  rug.dispose();
  for(let j=0;j<14;j++) {
    const p=drape((j+.5)/14,1);
    b.beam(...p,p[0]+.097,p[1]-.067,p[2]+.042,.01,{...((j%4)<2?blue:reed),round:true,t2:.016});
  }
}

// A level floor under the wheel foot would suspend a jar pointing
// downhill. Find the first contact on the actual shoulder or foot and
// seat the vessel a few centimetres into the sand.
export const SPILLED = { x:PANNIER.x-1.68, z:PANNIER.z+.529,
  kind:0, scale:.815, yaw:-1.36, tilt:1.245 };

export function fallenSeat(h:(x:number,z:number)=>number) {
  const {x,z,kind,scale,yaw,tilt}=SPILLED;
  const axe=new THREE.Euler(tilt,yaw,0,'YXZ');
  const sample=new THREE.Vector3();
  let seat=-Infinity;
  for (const [radius,height] of JARS[kind]) for(let i=0;i<18;i++){
    const a=tau*i/18;
    const r=radius*(height>.085 ? wheelRadius(a,height,yaw):1);
    sample.set(r*Math.sin(a),height,r*Math.cos(a)).multiplyScalar(scale).applyEuler(axe);
    seat=Math.max(seat,h(x+sample.x,z+sample.z)-sample.y);
  }
  return seat-.051;
}

export function droversPack(area: Area) {
  const {x,z}=PANNIER, b=area.props;
  const n=G.terrain.normalAt(x,z,new THREE.Vector3(),.58);
  const up=new THREE.Vector3(0,1,0);
  const q=new THREE.Quaternion().setFromUnitVectors(up,n)
    .multiply(new THREE.Quaternion().setFromAxisAngle(up,.49));
  const origin=new THREE.Vector3(x,area.h(x,z),z);
  const frame=new THREE.Matrix4().compose(origin,q,new THREE.Vector3(1,1,1));
  b.xf=frame;
  pack(b);
  b.xf=null;
  const {x:jarX,z:jarZ}=SPILLED;
  earthenware(b,jarX,area.h(jarX,jarZ),jarZ,{...SPILLED,base:0x326572,
    seat:fallenSeat((x,z)=>area.h(x,z)),finish:'glazed',footing:area});

  const loose=new THREE.Vector3(...wall(.32,.94,.06)).applyMatrix4(frame);
  const down:Point[]=[[loose.x,loose.y,loose.z]];
  for(const [u,v] of [[-.53,.812],[-.92,1.027],[-1.19,.83],[-1.14,.46],
    [-.91,.48],[-1.25,1.14],[-1.93,1.16],[-2.44,.85],[-2.97,.71],[-3.42,.86]]){
    down.push([x+u,area.h(x+u,z+v)+.022,z+v]);
  }
  const lead=curve(down,41);
  for(let i=5;i<lead.length;i++){
    const p=lead[i];
    p.y=area.h(p.x,p.z)+.021+.009*Math.sin(i*.67);
  }
  cord(b,lead,.026,rope);
  cord(b,lead.slice(35,38),.032,blue);
  cord(b,lead.slice(38,40),.034,ring);
}
