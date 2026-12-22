/** An open fire travels with its brazier. One batch per kit holds the
 * curved surfaces of the flame fronts and the sparks that lift off them.
 * The direction of the wind is shared with grass, banners and clouds. */
import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial } from 'three';
import type { Object3D, Vector3 } from 'three';
import { GLSL_FOG, GLSL_NOISE, GLSL_UNIFORMS, withShared } from '../render/shared.ts';
import type { Kit } from './kit.ts';

interface Fire {at:Vector3; radius:number; height:number}
const flames=new WeakMap<Kit,Fire[]>();

export function hearth(kit:Kit,x:number,y:number,z:number,radius:number,height:number){
  const list=flames.get(kit)??[];
  list.push({at:kit.world(x,y,z),radius,height});
  flames.set(kit,list);
}

const vertexShader=/* glsl */`
${GLSL_UNIFORMS}
attribute vec4 contour;
attribute vec2 fuel;
centroid varying vec3 vWorld;
centroid varying vec4 vHeat;
centroid varying vec2 vFlare;
void main(){
  float a=contour.x;
  float h=contour.y;
  float id=contour.z;
  float seed=contour.w;
  float radius=fuel.x;
  float height=fuel.y;
  float t=uTime*clamp(1.12-.108*height,.63,1.12);
  vec3 anchor=(modelMatrix*vec4(position,1.)).xyz;
  vec2 wind=uWind.xy;
  float spark=step(12.,id);
  vec2 dir=vec2(cos(a),sin(a));
  vec3 p=anchor;
  float heat;
  float alpha;
  float glow;
  if(spark<.5){
    // The hot centre is broad and slow. The cooler curls around it
    // lean in as they rise, each carrying a travelling pinch.
    float edge=step(.5,id);
    float angle=id*2.39996+seed*.16;
    vec2 outward=vec2(cos(angle),sin(angle));
    float f=t*(6.7+1.18*cos(id*3.7))+seed;
    float pulse=.138*sin(f)+.119*cos(1.432*f+1.5);
    float lift=1.+pulse*.544+.062*sin(t*8.3+h*9.+seed);
    float speed=t*7.8-10.02*h+seed;
    float shape=pow(max(.0005,1.-h),.72)*(.783+.318*sin(h*4.34+.176));
    float squeeze=1.+.195*sin(speed)+.116*cos(1.688*speed+2.*a);
    float fringe=1.+.11*sin(3.*a+2.27*h)+.09*sin(2.*a+speed);
    float reach=mix(.72,.433,edge)*shape*squeeze*fringe;
    float neck=mix(.0,.544,edge)*(1.-.447*h+.112*sin(speed));
    float y=h*lift*mix(1.,.698+.172*sin(seed+1.),edge);
    vec2 curl=vec2(sin(speed*.86),cos(speed*.805+2.366));
    vec2 xy=outward*neck+dir*reach+curl*(.049+.226*h*h);
    p.xz+=radius*xy;
    p.y+=height*y;
    p.xz+=wind*height*y*y*(.151+.031*sin(t*3.69));
    heat=1.-h+.086*sin(speed*1.1+a*2.)+.315*(1.-edge)-.243*edge;
    alpha=(1.-smoothstep(.77,1.,h))*mix(1.,.882,edge);
    glow=.863+.183*sin(seed+t*7.051+h*4.);
  }else{
    float life=fract(seed*4.163+t*(.428+.11*sin(seed)));
    float size=.012+.018*abs(sin(seed*15.));
    float wake=smoothstep(.0,.194,life)*(1.-smoothstep(.41,1.,life));
    float y=.32+1.52*life;
    float r=seed+life*(2.56+.327*sin(3.73*t+seed));
    vec2 stepper=vec2(cos(r),sin(r));
    p.xz+=radius*((.54+.276*life)*stepper+dir*size*(1.-abs(h-.5)*2.));
    p.xz+=wind*height*life*life*.592;
    p.y+=height*(y+(h-.5)*size*(1.+.48*sin(6.*t+seed))*1.67);
    heat=.654-.39*life;
    alpha=wake;
    glow=1.54;
  }
  vWorld=p;
  vHeat=vec4(heat,alpha,glow,spark);
  vFlare=vec2(a*1.411+seed,h*6.12-4.973*t);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;

const fragmentShader=/* glsl */`
${GLSL_UNIFORMS}
${GLSL_NOISE}
${GLSL_FOG}
centroid varying vec3 vWorld;
centroid varying vec4 vHeat;
centroid varying vec2 vFlare;
void main(){
  float rag=vnoise(vFlare+vec2(.677*sin(vFlare.y),0.));
  rag+=.383*(vnoise(2.86*vFlare+.372*rag)-.5);
  float h=clamp(vHeat.x+.287*(rag-.45),0.,1.);
  vec3 red=vec3(1.262,.065,.013);
  vec3 gold=vec3(2.965,.968,.073);
  vec3 flax=vec3(5.126,3.654,1.183);
  vec3 col=mix(red,gold,smoothstep(.047,.571,h));
  col=mix(col,flax,smoothstep(.523,.926,h));
  float fade=mix(.511+.489*smoothstep(.012,.32,h),1.,vHeat.w);
  gl_FragColor=vec4(applyFog(col*clamp(vHeat.z,.52,1.64),vWorld),clamp(vHeat.y*fade,0.,1.));
}`;

let fireLight:ShaderMaterial|undefined;

export function kindle(kit:Kit,root:Object3D){
  const entries=flames.get(kit);
  if(!entries?.length)return;
  const xyz:number[]=[],contour:number[]=[],fuel:number[]=[],indices:number[]=[];
  const g=new BufferGeometry();
  let radius=0;
  for(const f of entries){
    radius=Math.max(radius,f.radius*1.5+f.height*2.2);
    // One small wick needs just its hot centre. Keep it in the same
    // animated batch without the tongues and rising sparks of a fire.
    const wick=f.radius<=.052;
    const count=wick?1:36;
    for(let id=0;id<count;id++){
      const spark=id>=12;
      const rings=wick?5:spark?2:15,sectors=wick?7:spark?4:10;
      const start=xyz.length/3,seed=(23.528*id+.351*f.at.x+.285*f.at.y+.415*f.at.z)%83.27;
      for(let j=0;j<=rings;j++)for(let i=0;i<=sectors;i++){
        xyz.push(f.at.x,f.at.y,f.at.z);
        contour.push(i*Math.PI*2/sectors,j/rings,id,seed);
        fuel.push(f.radius,f.height);
        if(j<rings&&i<sectors){
          const a=start+j*(sectors+1)+i,c=a+sectors+1;
          indices.push(a,c,c+1,a,c+1,a+1);
        }
      }
    }
  }
  g.setAttribute('position',new BufferAttribute(new Float32Array(xyz),3));
  g.setAttribute('contour',new BufferAttribute(new Float32Array(contour),4));
  g.setAttribute('fuel',new BufferAttribute(new Float32Array(fuel),2));
  g.setIndex(indices);
  g.computeBoundingSphere();
  g.boundingSphere!.radius+=radius;
  fireLight??=new ShaderMaterial({
    uniforms:withShared({}),vertexShader,fragmentShader,transparent:true,depthWrite:false,
  });
  const m=new Mesh(g,fireLight);
  m.name='Hearth • living flame';
  m.renderOrder=3;
  root.add(m);
}
