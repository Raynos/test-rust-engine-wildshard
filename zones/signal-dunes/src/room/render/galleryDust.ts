import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';
import { G } from '../core/g.ts';
import type { UndercroftLayout } from '../dungeon/layout.ts';
import { VOICE_COLOR } from '../dungeon/signals.ts';
import { apertures } from './galleryLight.ts';

const vertex=/* glsl */`
  attribute vec4 aPath;  // rate, section, voice index (-1 for a floating flake), phase
  attribute vec4 aInk;   // light and cut size
  uniform vec3 uHollow;
  uniform vec4 uAnswer;
  uniform float uClock,uStill;
  varying vec2 vChip;
  varying vec3 vDust;
  void main(){
    float ph=aPath.w;
    float rate=aPath.x;
    float phase=fract(uClock*rate+ph);
    float glint=.62+.38*sin(12.*ph+phase*18.);
    float fade=smoothstep(.0,.185,phase)*(1.-smoothstep(.78,1.,phase));
    float quiet=1.-.76*uStill;
    vec3 p=position;
    if(aPath.z<-.5){
      p.y+=(.5-phase)*2.756;
      p.x+=sin(6.283*phase+31.*ph)*aPath.y;
      p.z+=cos(9.425*phase-6.*ph)*.193;
      vDust=aInk.rgb*(.201+.74*glint*glint)*fade*quiet;
    }else{
      // Every mouth has its own broken stream. Start with the bronze
      // clapper, fan out across the flags and curl back into the socket.
      float reached=uAnswer[int(aPath.z+.5)];
      float flutter=sin(ph*53.+phase*14.);
      float arc=sin(3.14159*phase);
      p=mix(position,uHollow,phase);
      float width=.39+.09*aPath.z;
      p.y+=arc*max(-.048,.078+flutter*.078+ph*.225);
      p.z+=arc*(aPath.y+width+flutter*.128);
      vDust=aInk.rgb*fade*(.32+glint)*reached;
    }
    vec4 center=viewMatrix*vec4(p,1.);
    float d=-center.z;
    float grain=aInk.w*(.791+.36*glint);
    float size=max(.00153*d,min(.00373*d,grain));
    vDust*=smoothstep(.6,2.36,d)*(1.-smoothstep(12.,28.,d));
    vec2 r=uv*2.-1.;
    vChip=r;
    center.xy+=r*size*vec2(aPath.z<-.5?.73:1.23,.73);
    gl_Position=projectionMatrix*center;
  }
`;
const fragment=/* glsl */`
  precision highp float;
  varying vec2 vChip;
  varying vec3 vDust;
  void main(){
    float m=max(0.,1.-(.66*dot(vChip,vChip)+.34*(abs(vChip.x)+abs(vChip.y))));
    gl_FragColor=vec4(vDust*m*m,1.);
  }
`;

// Make the connection visible before the player tries the silent socket.
// The value survives between tones, but an error clears the path and
// leaves only the grain from the newly struck note for a moment.
export function answerDust(progress:number,solved:boolean,note:{id:string;age:number}|null,id:string,index:number) {
  if(solved)return .19;
  const heard=note?.id===id?Math.max(0,1-note.age*.82):0;
  return index<progress ? .86+.14*heard : heard;
}

export class GalleryDust {
  readonly mesh:THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>;
  private time={value:0};
  private quiet={value:0};
  private answer={value:new THREE.Vector4(0,0,0,0)};
  private mouths;
  constructor(layout:UndercroftLayout) {
    const g=new THREE.BufferGeometry(),r=mulberry32(0x56525);
    const pos:number[]=[],path:number[]=[],uv:number[]=[],col:number[]=[],idx:number[]=[];
    const put=(x:number,y:number,z:number,rate:number,side:number,voice:number,a:number,b:number,c:number,size:number)=>{
      const ph=r(),j=pos.length/3;
      for(let i=0;i<4;i++) {
        pos.push(x,y,z);
        path.push(rate,side,voice,ph);
        uv.push(i&1,i>>1);
        col.push(a,b,c,size);
      }
      idx.push(j,j+1,j+3,j,j+3,j+2);
    };
    for(const beam of apertures) {
      const [x,y,z,h]=beam.base,[sx,sz,rx,rz]=beam.slope;
      const [a,b,c]=beam.light;
      for(let j=0;j<(h>24?417:159);j++){
        const theta=r()*Math.PI*2;
        const d=Math.sqrt(r())*.946;
        const height=1.46+(h-2.91)*r()**1.87;
        const u=Math.sin(theta)*d,v=Math.cos(theta)*d;
        const light=(.229+1.17*r()**3)*(1.-.78*d);
        put(x+rx*u+sx*height,y+height,z+rz*v,.036+r()*.083,.069+r()*.115,-1,
          light*a,light*b,light*c,.007+r()**3*.019);
      }
    }
    const hollow=layout.chimes.find(c=>c.voice==='fifth')!;
    this.mouths=layout.chimes.filter(c=>c.chord===3&&c.voice!=='fifth');
    this.mouths.forEach((c,i)=>{
      const ink=new THREE.Color(VOICE_COLOR[c.voice]);
      const run=hollow.x-c.x;
      for(let j=0;j<88;j++){
        put(c.x+(r()-.5)*.19,c.y+.473+(r()-.5)*.074,c.z+.01, (2.14+r()*.92)/run, (r()-.46)*.44,i,
          ink.r*1.85,ink.g*1.85,ink.b*1.85,.011+r()*.013);
      }
    });
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setAttribute('aPath',new THREE.Float32BufferAttribute(path,4));
    g.setAttribute('aInk',new THREE.Float32BufferAttribute(col,4));
    g.setIndex(idx);
    const mat=new THREE.ShaderMaterial({
      vertexShader:vertex,fragmentShader:fragment,uniforms:{
        uClock:this.time,uStill:this.quiet,uAnswer:this.answer,
        uHollow:{value:new THREE.Vector3(hollow.x,hollow.y+.132,hollow.z)},
      },transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,
    });
    this.mesh=new THREE.Mesh(g,mat);
    this.mesh.name='The falling dust';
    this.mesh.renderOrder=6;
    this.mesh.frustumCulled=false;
  }
  update(dt:number) {
    const d=G.dungeon;
    const motion=G.ui?.settings?.reduceMotion;
    this.mesh.visible=G.camera.position.y< -24;
    if(!this.mesh.visible)return;
    this.time.value+=motion ? 0 : dt;
    const silent=Number(!!d.cantor?.silent||d.signals.silence);
    this.quiet.value+=(silent-this.quiet.value)*Math.min(1,dt*7);
    for(let i=0;i<4;i++){
      const k=this.answer.value.getComponent(i);
      const target=answerDust(d.chordProgress[2],d.state.chords[2],d.signals.note,this.mouths[i].id,i);
      this.answer.value.setComponent(i,k+(target-k)*Math.min(1,dt*8));
    }
  }
}
