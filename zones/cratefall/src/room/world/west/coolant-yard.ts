import * as THREE from 'three';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { gableRoof, lanternBody, wallLantern } from '../props.ts';
import { ASHLAR, BRASS, IRON, OAK, SLATE, VERDIGRIS } from './millwork.ts';

export const boardSite = { x: -70.5, z: 86.4, yaw: Math.PI - .19 };
const panelWidth = 4.64, panelBase = 1.02, panelHeight = 1.79;
const rim: Array<[number, number]> = [[-2.42,1],[2.42,1],[2.42,2.93],[1.36,2.98],[.82,3.08],[.35,3.27],[0,3.32],[-.35,3.27],[-.82,3.08],[-1.36,2.98],[-2.42,2.93]];

/** Cast cheek plates are tenoned to the posts. The raised crest and lamps
 * remain legible from the road on both sides of the vat. */
export function courseSign(g: Geo) {
  for(const s of [-1,1]){
    const x=s*2.52;
    g.box(.58,.38,.57,{at:[x,.19,0],color:ASHLAR,layer:T.FREESTONE,bevel:.045});
    g.box(.41,2.85,.38,{at:[x,1.77,0],color:OAK,layer:T.TIMBER,bevel:.035});
    for(const y of [.41,1.03,2.81,3.16]){
      g.box(.49,.14,.46,{at:[x,y,0],color:BRASS,layer:T.METAL,bevel:.025});
      for(const face of [-1,1])g.cyl(.049,.052,.043,6,{at:[x,y,face*.24],rot:[Math.PI/2,0,0],color:IRON,layer:T.METAL});
    }
    g.cyl(.26,.20,.14,8,{at:[x,3.28,0],color:IRON,layer:T.METAL});
    lanternBody(g,x,3.9,0,0xffc680,1.4);
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3;
      g.cyl(.019,.023,.44,6,{at:[x+.17*Math.cos(a),3.56,.17*Math.sin(a)],color:IRON,layer:T.METAL});
    }
  }
  g.extrude(rim,.25,{color:BRASS,layer:T.METAL});
  for(let i=0;i<6;i++)g.box(panelWidth,panelHeight/6-.008,.029,{
    at:[0,panelBase+(i+.5)*panelHeight/6,.132],color:i%2?0x504036:0x544338,layer:T.TIMBER});
  for (const side of [-1,1]) g.beam([side*.88,3.02,.146],[side*.37,3.20,.146],.035,.035,{color:IRON,layer:T.METAL});
  g.torus(.119,.022,5,16,{at:[0,3.10,.152],color:IRON,layer:T.METAL});
  g.colBox(5.3,3.22,.38,{at:[0,1.61,0]});
}

export function paintedLettering() {
  const c=document.createElement('canvas');
  c.width=1024;c.height=384;
  const p=c.getContext('2d')!;
  p.textAlign='center';p.fillStyle='#f1d9a5';
  p.font='bold 125px Georgia, serif';p.fillText('MOVERS RUN',512,140,930);
  p.fillRect(88,175,848,4);
  p.font='bold 54px Georgia, serif';
  p.fillText('TIMED RUN OVER THE VAT',512,257,924);
  p.fillText('FALL IN  –  TRY AGAIN',512,330,870);
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  const mat=new THREE.MeshStandardMaterial({map,alphaTest:.36,roughness:.8,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.11});
  const face=new THREE.Mesh(new THREE.PlaneGeometry(panelWidth,panelHeight),mat);
  face.position.set(Math.sin(boardSite.yaw)*.154,panelBase+panelHeight/2,Math.cos(boardSite.yaw)*.154);
  face.rotation.y=boardSite.yaw;
  return face;
}

export function pumpHouse(g: Geo) {
  const wall={color:0xb6a88a,layer:T.FREESTONE,uvScale:.52};
  g.colBox(4.2,2.8,3.2,{at:[0,1.4,0]});
  g.box(4.23,.65,3.25,{at:[0,.325,0],...wall,bevel:.05});
  g.box(4.10,2.18,3.12,{at:[0,1.7,0],color:0x8a785d,layer:T.PLANKS,uvScale:.51});
  g.prism(4.1,1.22,3.12,{at:[0,2.77,0],color:0x948165,layer:T.PLANKS});
  for(const side of [-1,1]){
    for(const z of [-1.54,1.54])g.box(.19,2.37,.20,{at:[side*1.98,1.71,z],color:OAK,layer:T.TIMBER});
    const x=side*2.07;
    g.beam([x,.66,-1.42],[x,2.68,.04],.13,.15,{color:OAK,layer:T.TIMBER});
  }
  g.at(0,2.83,0,0,()=>gableRoof(g,4.2,3.22,1.25,{tiles:true,color:SLATE,trim:OAK,ov:.36,ovG:.4}));
  g.box(1.01,2.14,.10,{at:[1.21,1.07,1.60],color:OAK,layer:T.TIMBER});
  for(const y of [.48,1.66])g.box(.68,.095,.046,{at:[1.10,y,1.67],color:IRON,layer:T.METAL});
  g.box(.12,.17,.07,{at:[1.55,1.04,1.68],color:BRASS,layer:T.METAL});
  g.box(1.77,1.04,.10,{at:[-.71,1.83,1.615],color:OAK,layer:T.TIMBER});
  g.box(1.62,.89,.04,{at:[-.71,1.83,1.682],color:0x536c65,layer:T.METAL});
  for(const x of [-1.0,-.42])g.box(.046,.91,.08,{at:[x,1.83,1.72],color:IRON,layer:T.METAL});
  g.box(1.66,.047,.08,{at:[-.71,1.83,1.72],color:IRON,layer:T.METAL});
  g.box(1.97,.13,.35,{at:[-.71,1.29,1.67],color:ASHLAR,layer:T.FREESTONE});
  g.at(.46,2.30,1.61,0,()=>wallLantern(g,0xffc887,.70));
  g.box(.63,2.43,.63,{at:[-1.29,3.36,-.63],color:0x976f54,layer:T.REDBRICK,uvScale:.7});
  g.box(.75,.17,.75,{at:[-1.29,4.57,-.63],color:VERDIGRIS,layer:T.METAL});
}

/** The raised return main links the two original south tanks. The five masonry
 * spans carry individual pipe saddles. The open bays remain walkable. */
export function returnMain(g: Geo, west: number, east: number, z: number, tankZ: number, ground: (x:number,z:number)=>number) {
  const spans=5, bay=(east-west)/spans, half=(bay-1.24)/2;
  const spring=2.32,rise=2.07,crown=spring+rise,deck=crown+.68,axis=deck+.82;
  const shade=[0xb9ac95,0x9f9788,0xb2a289,0xc0b69f];
  for(let i=0;i<=spans;i++){
    const x=west+i*bay, base=ground(x,z)-.20;
    g.box(1.64,.48,2.22,{at:[x,base+.24,z],color:ASHLAR,layer:T.FREESTONE,bevel:.045,col:true});
    g.box(1.24,spring-base,1.72,{at:[x,(spring+base)/2,z],color:shade[i%4],layer:T.BRICK,uvScale:.42,col:true});
    g.box(1.51,.24,1.98,{at:[x,spring-.095,z],color:ASHLAR,layer:T.FREESTONE,bevel:.04});
    g.box(1.24,deck-spring,1.72,{at:[x,(spring+deck)/2,z],color:shade[i%4],layer:T.BRICK,uvScale:.42,col:true});
    g.box(1.05,.40,1.32,{at:[x,deck+.25,z],color:IRON,layer:T.METAL,bevel:.055});
    if(i<spans){
      const cx=x+bay/2;
      g.at(cx,0,z,0,()=>{
        const outline:Array<[number,number]>=[];
        for(let j=0;j<=14;j++){
          const a=Math.PI*j/14;
          outline.push([half*Math.cos(a),spring+rise*Math.sin(a)]);
        }
        outline.push([-half,deck],[half,deck]);
        g.extrude(outline,1.72,{color:shade[(i+1)%4],layer:T.BRICK,uvScale:.40});
        for(let j=0;j<14;j++){
          const a=Math.PI*(j+.013)/14,b=Math.PI*(j+.987)/14;
          const stone=(t:number,layer:number):[number,number]=>[(half+layer)*Math.cos(t),spring+(rise+layer)*Math.sin(t)];
          g.extrude([stone(a,0),stone(a,.38),stone(b,.38),stone(b,0)],1.85,
            {color:shade[(i+j)%4],layer:T.FREESTONE,uvScale:.48});
          const [x0,y0]=outline[j], [x1,y1]=outline[j+1], low=Math.max(y0,y1);
          g.colBox(x0-x1,deck-low,1.72,{at:[(x0+x1)/2,(low+deck)/2,0]});
        }
      });
    }
  }
  g.box(east-west+1.42,.20,1.95,{at:[(west+east)/2,deck,z],color:ASHLAR,layer:T.FREESTONE,bevel:.035,col:true});
  const pipe={color:0x68766b,layer:T.METAL};
  g.cyl(.42,.42,east-west,24,{at:[(west+east)/2,axis,z],rot:[0,0,Math.PI/2],...pipe});
  for(let i=0;i<spans;i++){
    const x=west+(i+.5)*bay;
    for(const dx of [-.07,.07])g.cyl(.54,.54,.12,16,{at:[x+dx,axis,z],rot:[0,0,Math.PI/2],color:IRON,layer:T.METAL});
    for(let j=0;j<8;j++){
      const a=j*Math.PI/4;
      g.cyl(.05,.05,.09,6,{at:[x+.155,axis+.48*Math.cos(a),z+.48*Math.sin(a)],rot:[0,0,Math.PI/2],color:BRASS,layer:T.METAL});
    }
  }
  for(const x of [west,east]){
    const out=x===west?-1:1;
    g.tube([[x-out*.14,axis,z],[x+out*.38,axis,z],[x+out*.78,axis,z-.55],
      [x+out*.78,axis,tankZ+.66],[x,axis-.14,tankZ],[x,4.57,tankZ]],.42,16,{...pipe,div:24});
    g.cyl(.54,.54,.15,16,{at:[x,4.61,tankZ],color:IRON,layer:T.METAL});
  }
}

export function coolantPlate() {
  const c=document.createElement('canvas');
  c.width=512;c.height=96;
  const p=c.getContext('2d')!;
  p.font='bold 59px Georgia, serif';
  p.textAlign='center';p.fillStyle='#d3c4a4';p.fillText('COOLANT',256,69,370);
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  const m=new THREE.Mesh(new THREE.PlaneGeometry(3.27,.60),
    new THREE.MeshStandardMaterial({map,alphaTest:.38,roughness:.82}));
  m.receiveShadow=true;
  return m;
}
