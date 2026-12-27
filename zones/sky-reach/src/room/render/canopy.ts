import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { MeshBuilder } from '../util/meshBuilder.ts';
import type { World } from '../world/world.ts';
import { tierAt } from '../world/artDistance.ts';
import type { ViewTier } from '../world/artDistance.ts';
import { LAYER_SHADOW } from '../../cuts/engine.ts';
import { HERO_AT } from './materials.ts';
import { GLSL_COMMON, GLSL_VCOMMON, withShared } from './shared.ts';
import { leaves } from './leafAtlas.ts';
import { hangStamps } from '../../stamps.ts';

const VERTEX=/* glsl */`
${GLSL_VCOMMON}
attribute vec4 aStem;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vP;
varying vec4 vPigment;
varying vec2 vHeat;
void main(){
  vec4 p=modelMatrix*vec4(position,1.);
  vec2 wd=uWind.xy;
  float phase=dot(p.xz,wd)*.187;
  float wave=uTime*uWind.w*1.71-phase;
  float flutter=uTime*6.6-p.x*1.43+p.z*.84+p.y;
  float wind=sin(wave)*.42+.24*sin(1.78*wave+p.y*.44)+.134*sin(flutter);
  float g=aStem.x*uWind.z;
  p.xz+=wd*(.38+wind)*g;
  p.y+=g*(.23*sin(1.19*wave)+.157*sin(flutter));
  vUv=uv;
  vN=normalize(mat3(modelMatrix)*normal);
  vP=p.xyz;
  vHeat=aStem.yz;
  vPigment=color;
  gl_Position=projectionMatrix*viewMatrix*p;
}
`;
const DEPTH=/* glsl */`
uniform sampler2D uShoot;
varying vec2 vUv;
void main(){
  if(texture2D(uShoot,vUv).a<.37)discard;
  gl_FragColor=vec4(1.);
}
`;
const CANOPY=/* glsl */`
${GLSL_COMMON}
uniform sampler2D uShoot;
uniform vec3 uHero;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vP;
varying vec4 vPigment;
varying vec2 vHeat;
void main(){
  vec4 sample0=texture2D(uShoot,vUv);
  vec2 texels=vUv*vec2(1280.,640.);
  vec2 dx=dFdx(texels),dy=dFdy(texels);
  float lod=.5*log2(max(.000001,max(dot(dx,dx),dot(dy,dy))));
  float a=sample0.a;
  float sharp=clamp((a-.40)/max(.04,fwidth(a))+.5,0.,1.);
  float alpha=mix(sharp,clamp(1.87*a,0.,1.),smoothstep(2.4,5.2,lod));
  if(alpha<.065)discard;
  vec3 ray=cameraPosition-vP;
  float dist=length(ray);
  vec3 v=ray/max(.001,dist);
  // Clear the rider, leave the rest of the crown intact.
  if(dist<13.){
    vec3 c=uHero-cameraPosition;
    float len=length(c);
    float t=dot(-ray,c)/max(.0001,len*len);
    float d=length(-ray-clamp(t,0.,1.)*c);
    float pass=t>.0&&t<1.&&len>1.?smoothstep(.51,1.68,d):1.;
    float fade=smoothstep(.72,2.21,dist)*max(.12,pass);
    if(fade<fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837)))))discard;
  }
  vec3 n=normalize(vN);
  vec3 gn=normalize(cross(dFdx(vP),dFdy(vP)));
  // Each shoot inherits the lighting of its branch. Isolated leaf edges
  // catch the low sun on the fine faces of the fold.
  n=normalize(n+.196*gn+vec3(0.,.18,0.));
  float openness=vPigment.a;
  vec3 pigment=pow(vPigment.rgb,vec3(2.2));
  float l=sample0.r/max(.32,sample0.a);
  float hue=sample0.g/max(.43,sample0.a);
  float dye=sample0.b/max(.36,sample0.a);
  vec3 albedo=pigment*mix(vec3(.47,.67,.81),vec3(1.26,1.16,.81),hue);
  albedo*=.32+1.23*l;
  vec3 petals=mix(vec3(.67,.062,.04),vec3(1.19,.87,.65),vHeat.x);
  albedo=mix(albedo,petals,smoothstep(.52,.84,dye)*vHeat.y);
  albedo=mix(vec3(.083,.039,.022),albedo,smoothstep(.033,.21,dye));
  float light=getShadow(vP,n);
  float side=dot(n,uSunDir);
  float soft=clamp((side+.49)/1.49,0.,1.);
  float through=pow(max(0.,dot(-v,uSunDir)),3.8);
  float veil=.6+.4*smoothstep(.28,.87,l);
  float key=soft*light;
  vec3 ambient=ambientLight(n)*(.75+.56*openness);
  vec3 color=albedo*(ambient*openness+uSunColor*(.079+key*.71)*veil);
  color*=mix(vec3(.77,.87,.95),vec3(1.,1.,.98),smoothstep(.28,.76,l));
  color+=albedo*vec3(1.41,1.08,.28)*light*through*(.33+.83*l);
  color+=vec3(.24,.18,.073)*light*through*l*l*openness;
  color+=vec3(.086,.074,.052)*max(side*.62,0.)*openness*light;
  gl_FragColor=vec4(applyFog(color,vP),alpha);
}
`;

let light:ShaderMaterial|undefined,depth:ShaderMaterial|undefined;
function materials(){
  if(!light||!depth){
    const uShoot={value:leaves()};
    light=new ShaderMaterial({
      side:DoubleSide,vertexColors:true,vertexShader:VERTEX,fragmentShader:CANOPY,
      uniforms:withShared({uHero:HERO_AT,uShoot}),alphaToCoverage:true,
    });
    depth=new ShaderMaterial({
      side:DoubleSide,vertexColors:true,vertexShader:VERTEX,fragmentShader:DEPTH,
      uniforms:withShared({uShoot}),colorWrite:false,
    });
    // The normal scene depth pass would cast the rectangle of each shoot.
    depth.allowOverride=false;
  }
  return {light,depth};
}

type P=Vector3;
const axis=new Vector3(),side=new Vector3(),up=new Vector3(),p=new Vector3(),n=new Vector3();
const byte=(t:number)=>Math.max(0,Math.min(255,Math.round(t*255)));
export class Canopy {
  private readonly positions:number[]=[];
  private readonly normals:number[]=[];
  private readonly uv:number[]=[];
  private readonly colour:number[]=[];
  private readonly stem:number[]=[];
  private readonly indices:number[][]=[[],[],[]];
  /** The central vein and the shell normal are unrelated. Bending the
   * shoot into a shallow tent catches the wind without folding its light. */
  spray(from:P,to:P,width:number,bank:number,north:P,paint:number,shade:number,
    tile:number,flex:number,tier:ViewTier=0,gloss=.5,light=1){
    axis.subVectors(to,from);
    if(axis.lengthSq()<.00001)return;
    axis.normalize();
    side.set(axis.z,0,-axis.x);
    if(side.lengthSq()<.001)side.set(1,0,0);
    side.normalize().applyAxisAngle(axis,bank);
    up.crossVectors(axis,side);
    const start=this.positions.length/3;
    const rgb=[(paint>>16)&255,(paint>>8)&255,paint&255];
    const rows=tier===0?2:3;
    for(let j=0;j<rows;j++)for(let i=0;i<3;i++) {
      const v=j/(rows-1);
      const f=i-1;
      const bend=v*(1-v)*4;
      p.copy(from).lerp(to,v).addScaledVector(side,width*f*(.38+v*.13));
      p.addScaledVector(up,((i===1?1:-.36)*(.078+v*.04)+bend*.106)*width);
      p.y+=width*(.072*bend-.062*v*v);
      n.copy(north).addScaledVector(axis,(v-.46)*.69).addScaledVector(side,f*.43);
      n.y=Math.max(n.y,-.64);
      n.normalize();
      this.positions.push(p.x,p.y,p.z);
      this.normals.push(Math.round(n.x*127),Math.round(n.y*127),Math.round(n.z*127),0);
      this.uv.push((tile%4+.5*i*.985+.0075)*.25,((tile>>2)+v*.986+.007)*.5);
      const k=light*(.87+v*.188);
      this.colour.push(byte(rgb[0]*k/255),byte(rgb[1]*k/255),byte(rgb[2]*k/255),byte(shade*(.76+.24*v)));
      this.stem.push(byte(flex*(.51+.49*v)),byte(gloss),tile===2||tile===3?255:0,0);
    }
    for(let i=0;i<rows-1;i++){
      const k=start+3*i;
      this.indices[tier].push(k,k+3,k+1,k+1,k+3,k+4,k+1,k+4,k+2,k+2,k+4,k+5);
    }
  }
  attach(parent:Object3D,world:World,moving:boolean) {
    if(!this.positions.length)return;
    const g=new BufferGeometry();
    g.setAttribute('position',new BufferAttribute(new Float32Array(this.positions),3));
    g.setAttribute('normal',new BufferAttribute(new Int8Array(this.normals),4,true));
    g.setAttribute('uv',new BufferAttribute(new Float32Array(this.uv),2));
    g.setAttribute('color',new BufferAttribute(new Uint8Array(this.colour),4,true));
    g.setAttribute('aStem',new BufferAttribute(new Uint8Array(this.stem),4,true));
    const far=this.indices[0],through=this.indices[1],near=this.indices[2];
    g.setIndex(far.concat(through,near));
    g.computeBoundingSphere();
    const sphere=g.boundingSphere!;
    sphere.radius+=1.4;
    const {light,depth}=materials();
    const mesh=new Mesh(g,light),shadow=new Mesh(g,depth);
    mesh.name='Wind in the canopy';shadow.name='Broken light';
    shadow.layers.set(LAYER_SHADOW);
    mesh.matrixAutoUpdate=shadow.matrixAutoUpdate=false;
    parent.add(mesh,shadow);
    const limits=[g.index!.count,far.length+through.length,far.length];
    const centre=new Vector3();
    let tier:ViewTier=0;
    world.onView.push(eye=>{
      centre.copy(sphere.center);
      if(moving)centre.applyMatrix4(parent.matrixWorld);
      const range=eye.distanceTo(centre)-sphere.radius;
      const next=tierAt(tier,range,31,114);
      if(tier!==next){g.setDrawRange(0,limits[next]);tier=next}
      shadow.visible=range<134;
    });
  }
}

const groves=new WeakMap<MeshBuilder,Canopy>();
export function canopy(b:MeshBuilder){
  let g=groves.get(b);
  if(!g)groves.set(b,g=new Canopy());
  return g;
}
export function growLeaves(b:MeshBuilder,parent:Object3D,world:World,moving=false){
  groves.get(b)?.attach(parent,world,moving);
  hangStamps(b,parent);
  groves.delete(b);
}
