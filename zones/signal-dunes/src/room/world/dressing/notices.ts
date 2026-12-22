// The woodcut on each broadside is the same one shown when the
// player takes it in hand. All eighteen sheets share a single print run.
import * as THREE from 'three';
import { G } from '../../core/g.ts';
import { mulberry32 } from '../../core/math.ts';
import { ELITE_BOUNTIES } from '../../quests/content/bounties.ts';
import type { BountyState } from '../../../cuts/types.ts';
import { atmo } from '../../render/atmosphere.ts';
import { witnessDrawing } from '../../ui/witness.ts';
import { S } from './kit.ts';
import type { Area, Batch } from './kit.ts';
import { oilLantern } from './lastwaterFixtures.ts';
import { loomPanel } from './shelter.ts';
import { avoid, openSight } from './sightline.ts';
import { printSigns, signFaces } from './streetSigns.ts';

const wood = { surf:S.WOOD, color:0x50311f, color2:0x8b5932, ground:null };
const blue = { ...wood, color:0x173942, color2:0x335664 };
const brass = { surf:S.METAL, color:0x915627, color2:0xdbac68, ground:null, cutaway:true };
const fibre = { ...wood, color:0xb48d54, color2:0xe3bc80, close:true, cutaway:true };
const width=192, height=256, pageRows=3*height, fullHeight=pageRows+128;

export function noticeLabel(state:BountyState,minLevel:number) {
  switch(state){
    case 'done': return 'PAID';
    case 'ready': return 'CLAIM';
    case 'active': return 'TAKEN';
    case 'offered': return 'OPEN';
    case 'locked': return 'LV ' + minLevel;
  }
}

function print(c:CanvasRenderingContext2D, i:number, state:BountyState) {
  const notice=ELITE_BOUNTIES[i], r=mulberry32(0x1eed+i);
  c.save();
  c.translate((i%3)*width,Math.floor(i/3)*height);
  const wash=c.createLinearGradient(0,0,width*.3,height);
  wash.addColorStop(0,'#b59b6b');
  wash.addColorStop(.17,i===0?'#fff2cb':'#edd8a9');
  wash.addColorStop(.6,i%2?'#cdad7e':'#e4cba1');
  wash.addColorStop(1,'#b59260');
  c.fillStyle=wash;
  c.fillRect(0,0,width,height);
  c.fillStyle='#6c471f36';
  for(let i=0;i<920;i++)c.fillRect(r()*width,r()*height,.3+1.4*r(),.5+r());
  const ink=i===0?'#992f1a':'#352116';
  c.strokeStyle=ink;
  for(const border of [8,12]){
    c.lineWidth=border===8?1:2.6;
    c.strokeRect(border,border,width-2*border,height-2*border);
  }
  c.fillStyle=ink;
  c.textAlign='center';
  c.font='bold 29px Georgia,serif';
  c.fillText('WANTED',96,44,150);
  c.font='bold 18px Georgia,serif';
  c.fillText(notice.title.replace(/^Wanted: /,'').toUpperCase(),96,152,149);
  // The illustration is drawn once per changed sheet. Paper and hatch
  // are multiplied into the darker fibres, including a worn lower edge.
  const study=document.createElement('canvas');
  study.width=320;study.height=136;
  witnessDrawing(study,notice.id);
  c.globalCompositeOperation='multiply';
  c.drawImage(study,15,55,162,75);
  c.globalCompositeOperation='source-over';
  c.fillStyle=ink;
  c.fillRect(18,50,156,2);
  c.fillRect(18,158,156,1.5);
  c.textAlign='left';
  c.font='bold 12px Georgia,serif';
  c.fillText('REWARD',23,181);
  c.font='bold 27px Georgia,serif';
  c.fillText(String(notice.rewards.gold ?? 0),22,211,76);
  c.fillStyle='#765535';
  for(let j=0;j<3;j++){
    for(let x=22; x<88; x+=2+r()*6)c.fillRect(x,220+j*4,r()*5,1+r());
  }
  c.translate(138,199);
  c.rotate((r()-.6)*.6);
  c.fillStyle=state==='done' ? '#1a644e' : state==='locked' ? '#6f5140' : '#992f19';
  c.strokeStyle=c.fillStyle;
  c.lineWidth=3;
  c.beginPath();
  for(let j=0;j<48;j++){
    const a=j*Math.PI/24,rad=j%2?34:31;
    c.lineTo(rad*Math.cos(a),rad*Math.sin(a));
  }
  c.fill();
  c.strokeStyle='#e7ba75';
  c.lineWidth=1.5;
  c.beginPath();
  c.arc(0,0,28,0,Math.PI*2);
  c.stroke();
  c.fillStyle='#ffe4ae';
  c.fillRect(-16,-12,32,2);
  c.fillRect(-16,10,32,2);
  c.textAlign='center';
  c.font='bold 16px Georgia,serif';
  c.fillText(noticeLabel(state,notice.minLevel),0,5,47);
  c.restore();
}

type Sheet = { x:number; y:number; w:number; h:number; tilt:number; slot:number };

function sheets(A:Area,face:number) {
  // One central notice for the Dune King and two pairs to either side.
  // Use the town's existing sequence of five variations per poster on
  // the street side, so the pens, fires and palms keep their positions.
  const rand=face===1 ? A.rng : mulberry32(0x1447);
  return ELITE_BOUNTIES.map((_,i):Sheet=>{
    const col=(i-1)%4, side=col<2?-1:1;
    const x=i===0 ? 0 : [-.863,-.48,.48,.863][col];
    return {
      x:x+(rand()-.5)*.029,
      y:(i===0?2.016:i<5?2.115:1.483)+(rand()-.5)*.046,
      w:(i===0 ? .542 : .316)+rand()*.025,
      h:(i===0?1.015:.497)+rand()*.054,
      tilt:((rand()-.5)*.15+side*.018)*(i===0 ? .23 : 1),
      slot:i===0||face===1?i:9-i,
    };
  });
}

export function noticePages(A:Area,origin?:{x:number;y:number;z:number}) {
  const points:number[]=[],uv:number[]=[],tint:number[]=[],faces:number[]=[];
  const nx=6,ny=8;
  for(const side of [1,-1])for(const {x,y,w,h,tilt,slot} of sheets(A,side)){
    const base=points.length/3, j=slot+4*side;
    for(let row=0;row<=ny;row++)for(let col=0;col<=nx;col++){
      const u=col/nx,v=row/ny;
      const dx=(u-.5)*w+v*h*tilt+.002*Math.sin(11*v+j);
      const dy=-h*v+tilt*(u-.5)*w+.004*v*Math.sin(8*u+j);
      const curl=.011*Math.sin(u*6.2+j)*v+.042*v**5*(.72+.37*Math.cos(u*3+j))+.012*Math.sin(v*3);
      points.push(side*(x+dx),y+dy,side*(.064+curl));
      uv.push((slot%3+.012+.976*u)/3,1-(Math.floor(slot/3)+.012+.976*v)*height/(origin ? fullHeight : pageRows));
      const tone=(row===0 ? .78 : col===nx||col===0 ? .88 : 1)*(slot%2 ? .89 : 1);
      tint.push(tone,tone,tone);
      if(row<ny && col<nx){
        const a=base+row*(nx+1)+col,c=a+nx+1;
        faces.push(a,c,a+1,c,c+1,a+1);
      }
    }
    A.props.cyl(side*x,y-.026,side*.057,.014,.019,.028,{
      ...brass,seg:7,rx:side*Math.PI*.5,close:true,
    });
  }
  if(origin)signFaces(A,origin,points,uv,tint,faces,fullHeight);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

function hangPages(parent:THREE.Object3D,g:THREE.BufferGeometry,y:number) {
  if (typeof document==='undefined') { g.dispose(); return; }
  const paper=document.createElement('canvas');
  paper.width=3*width;paper.height=fullHeight;
  const c=paper.getContext('2d');
  if(!c){g.dispose();return;}
  printSigns(c,pageRows);
  const tex=new THREE.CanvasTexture(paper);
  tex.colorSpace=THREE.SRGBColorSpace;
  tex.anisotropy=4;
  const material=new THREE.MeshLambertMaterial({map:tex,vertexColors:true});
  material.onBeforeCompile=shader=>{
    shader.uniforms.uSightline=avoid;
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nuniform vec4 uSightline;')
      .replace('#include <map_fragment>',`#include <map_fragment>
        if (vMapUv.y < ${128/fullHeight}){
          vec3 wp=vAtmoWorld;
          ${openSight}
        }`);
  };
  material.customProgramCacheKey=()=> 'street-print';
  atmo(material,{rim:.03});
  material.addEventListener('dispose',()=>tex.dispose());
  const mesh=new THREE.Mesh(g,material);
  mesh.name='Lastwater • witness notices';
  mesh.position.set(2,y,12);
  mesh.receiveShadow=true;
  parent.add(mesh);
  // Changed for the zone: every sheet is printed once, as a newcomer sees the board. The room reprints them as quests go on.
  if (!G.stage) { for (let i=0;i<ELITE_BOUNTIES.length;i++) print(c,i,'locked'); return; }
  mesh.visible=false;
  const last:BountyState[]=[];
  let refresh=0;
  G.stage.late.push((dt:number)=>{
    const eye=G.camera.position;
    const distance=eye.distanceToSquared(mesh.position);
    mesh.visible=distance<(mesh.visible?42:39)**2;
    if(!mesh.visible || (last.length && distance>22**2))return;
    refresh-=dt;
    if(refresh>0)return;
    refresh=.4;
    const board=G.bounties?.list?.()??[];
    for(const [i,b] of ELITE_BOUNTIES.entries()){
      const state=board.find((v:{id:string})=>v.id===b.id)?.state??'locked';
      if(state===last[i])continue;
      print(c,i,state);
      last[i]=state;
      tex.needsUpdate=true;
    }
  });
}

function roof(b:Batch) {
  const at=(u:number,v:number):[number,number,number]=>[
    (u-.5)*3.14,2.719-.284*Math.abs(v*2-1)-.046*Math.sin(Math.PI*u)+.021*Math.cos(43*u)*Math.abs(v*2-1),
    1.08*(v-.5),
  ];
  b.add(loomPanel(18,6,at),null,{surf:S.FLY,color:0x80332e,dye:0xe3a442,double:true,ground:null});
  for(const edge of [0,1]){
    const hem=loomPanel(18,2,(u,t)=>{
      const [x,y,z]=at(u,edge);
      return [x,y-.012-t*(.103+.045*Math.sin(9*Math.PI*u)**2),z+(2*edge-1)*(.018*t+.006*Math.sin(70*u))];
    });
    const trim=hem.getAttribute('uv');
    // Fold a narrow strip of the decorated edge over the brace.
    for(let i=0;i<trim.count;i++) trim.setY(i,.73-trim.getY(i)*.13);
    b.add(hem,null,{surf:S.FLY,color:0x29465a,dye:0xc79448,double:true,ground:null,sway:(_x,y)=>Math.max(0,2.36-y)*.35});
    for(let i=0;i<19;i++){
      const [x,y,z]=at(i/18,edge);
      const tip=y-.141-i%2*.036;
      b.beam(x,y-.076,z,x+.008,tip,z+(2*edge-1)*.026,.013,fibre);
      b.cyl(x+.008,tip-.062,z+(2*edge-1)*.026,.009,.023,.074,{
        ...fibre,surf:S.CLOTH,color:i%2?0xd7ad53:0x82382a,seg:5,sway:.031,
      });
    }
  }
  for(const z of [-.5,.5,0]){
    const y=z===0?2.632:2.359;
    b.beam(-1.57,y,z,1.57,y,z,.052,{...wood,round:true,cutaway:true});
  }
  for(const x of [-1.15,1.15])for(const dz of [-1,1]){
    b.beam(x,2.092,0,x,2.37,dz*.477,.059,{...wood,round:true,cutaway:true});
  }
}

export function bountyBoard(A:Area,parent:THREE.Object3D) {
  const b=A.props,y=A.h(2,12);
  b.frame(2,y,12,0,()=>{
    for(const side of [-1,1]){
      const x=side*1.15;
      b.cyl(x,-.24,0,.088,.098,2.96,{...wood,seg:8,ground:y});
      b.cyl(x,.06,0,.102,.114,.49,{...blue,seg:8,ground:y,cutaway:true});
      b.cyl(x,-.136,0,.131,.172,.275,{surf:S.STONE,color:0x754331,color2:0xd5ad77,ground:y,seg:8});
      b.cyl(x,.121,0,.14,.141,.027,{...brass,seg:8});
      for(const h of [.502,.759,2.142,2.641]){
        b.cyl(x,h,0,.105,.105,.052,{...brass,seg:8});
        for(let i=0;i<3;i++) b.cyl(x,h-.021-i*.021,0,.103,.103,.016,{...fibre,seg:8});
      }
      b.beam(x,2.38,side*.348,x,2.3,side*.348,.016,brass);
      oilLantern(b,x,1.886,side*.348,1.19,true);
    }
    for(let i=0;i<8;i++)b.box(0,.743+i*.181,0,2.29,.176,.096,{
      ...wood,color:i%2 ? 0x583c28:0x71523c, color2:i%2?0x936449:0x97643a,
    });
    for(const y of [.71,2.174])b.box(0,y,0,2.37,.075,.119,blue);
    for(const x of [-.948,.948])for(const sign of [-1,1]) {
      b.cyl(x,.751,.05*sign,.017,.019,.023,{...brass,rx:sign*Math.PI/2,seg:6});
    }
    roof(b);
    hangPages(parent,noticePages(A,{x:2,y,z:12}),y);
  });
  A.solid(2,y+1.1,12,1.2,1.1,.1);
}
