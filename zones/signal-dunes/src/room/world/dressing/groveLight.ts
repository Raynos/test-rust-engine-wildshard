import * as THREE from 'three';
import { atmo, U } from '../../render/atmosphere.ts';
import { replaceChunk } from '../../render/air.ts';
import { avoid, openSight } from './sightline.ts';
import { dateAtlas } from './pinnae.ts';

const stem=/* glsl */`
attribute vec4 aPalm;
varying vec2 vLeaf;
varying float vKind;
uniform float uTime;
uniform vec4 uWind;`;

const bend=/* glsl */`
  vKind=aPalm.x;
  vLeaf=uv;
  // A gust crosses the whole basin. Stalk, fruit, fresh spears and
  // hanging tips follow the same impulse with different lag and flex.
  float w=aPalm.y;
  float front=dot(position.xz,uWind.xz)*.215-uTime*1.59;
  float phase=front+w*1.84;
  float beat=sin(phase)*.65+sin(phase*1.71+1.62)*.35;
  float bend=(.33+.49*uWind.y+uWind.w)*w;
  float loose=sin(3.63*front+aPalm.z+position.y*2.14);
  transformed.xz+=uWind.xz*(.33+.29*beat+.057*loose*aPalm.w)*bend;
  transformed.y+=bend*(.16*beat+.061*loose)*aPalm.w;
`;

const chart=/* glsl */`
varying vec2 vLeaf;
varying float vKind;
uniform sampler2D uPinnae;`;

const cut=/* glsl */`
  float ink=1.;
  vec3 fibre=vec3(.68,0.,.5);
  if(abs(vKind-2.)<.4) {
    vec4 sampleP=texture2D(uPinnae,vLeaf);
    fibre=sampleP.rgb/max(sampleP.a,.083);
    vec2 px=vLeaf*1024.;
    vec2 sx=dFdx(px),sy=dFdy(px);
    float lod=.5*log2(max(.00001,max(dot(sx,sx),dot(sy,sy))));
    float threshold=mix(.36,.224,smoothstep(2.,5.3,lod));
    float cover=clamp((sampleP.a-threshold)/max(.0001,fwidth(sampleP.a))+.5,0.,1.);
    ink=mix(cover,min(1.,sampleP.a*1.47),smoothstep(2.8,4.96,lod));
  }`;

const pigment=/* glsl */`
  vec3 p=vAtmoWorld;
  vec3 wN=normalize((vec4(normal,0.)*viewMatrix).xyz);
  vec3 V=normalize(cameraPosition-p);
  vec3 c=diffuseColor.rgb;
  if(vKind<1.5) {
    // Old cuts follow two crossing helices, offset by a half turn of a
    // single base. Broad plates catch the sky along a worn broken lip.
    vec2 uv=vLeaf;
    vec4 soil=texture2D(uNoiseTex,uv*vec2(.153,.069));
    vec4 grain=texture2D(uNoiseTex,uv*vec2(.779,.353)+soil.rb*.29);
    vec4 pit=texture2D(uNoiseTex,uv*vec2(4.32,1.38)+grain.rg*.41);
    vec4 hairs=texture2D(uNoiseTex,vec2(10.51,.94)*uv+pit.ar*.28+grain.gr*.38);
    vec2 torn=vec2(uv.x,uv.y*.51)+.44*(soil.gr-.5)+.21*(grain.ag-.5)+.066*(pit.br-.5);
    vec2 cell=fract(vec2(torn.x+torn.y,torn.x-torn.y));
    float lateral=cell.x+cell.y-1.;
    float vertical=cell.x-cell.y;
    float joint=min(min(cell.x,cell.y),min(1.-cell.x,1.-cell.y));
    float cavity=1.-smoothstep(.006,.095,joint);
    float lift=min(1.-cell.x,cell.y);
    float lip=1.-smoothstep(.017,.166,abs(lift-.134));
    float seam=abs(hairs.g*.64+pit.b*.36-.529);
    float narrow=(1.-smoothstep(.013,.088,seam))*smoothstep(.316,.72,pit.g);
    float k=1.-smoothstep(.135,.64,max(fwidth(uv.x),fwidth(uv.y)));
    float closeBark=1.-smoothstep(.012,.39,max(fwidth(uv.x),fwidth(uv.y)));
    float chalk=smoothstep(.56,.76,soil.b*.45+pit.a*.35+grain.a*.31);
    float comb=clamp(.11+grain.r*.43+pit.r*.84+.7*hairs.a+.58*(soil.b-.5),.23,1.89);
    float bark=(1.-.24*abs(lateral))*(1.-.17*vertical);
    if(vKind>.5) {cavity*=.23;lip*=.27;} else {cavity*=.74;lip*=.58;}
    c*=comb*mix(1.,bark*(1.-.79*cavity)*(.86+.8*lip),k)*(1.-.45*narrow*closeBark);
    c=mix(c,vec3(.57,.363,.213)*(.43+.88*hairs.g),chalk*.33);
    c+=vec3(.038,.021,.01)*k*lip*pit.a;
    // Frayed fans need long fibres at centimetre scale. The short
    // growth cracks interrupt the hard inner face of the cut base.
    vec4 cords=texture2D(uNoiseTex,vec2(uv.x*32.,uv.y*4.3)+hairs.rr*.53+pit.ba*.77);
    float cellFine=smoothstep(.56,.68,cords.g)*smoothstep(.23,.57,grain.r);
    float split=1.-smoothstep(.013,.072,abs(cords.r-.37));
    float fuzz=(.5-cords.g)*.85+.3*(cords.b-.5);
    c*=1.+(.83*fuzz-.44*split*step(.473,cords.a))*closeBark;
    c+=vec3(.091,.061,.022)*cellFine*closeBark;
    float bump=.0036*closeBark*(fuzz+cellFine-.5*split)+(.013*lip-.017*cavity+.007*vertical)*k+.018*grain.r+.013*pit.g+.004*hairs.r-.002*narrow;
    vec3 a=dFdx(-vViewPosition),b=dFdy(-vViewPosition);
    vec3 s=cross(b,normal),t=cross(normal,a);
    float detP=dot(a,s);
    vec3 grad=sign(detP)*(dFdx(bump)*s+dFdy(bump)*t)/max(abs(detP),.00000001);
    normal=normalize(normal-grad*min(.75,.68/max(.0001,length(grad))));
  } else if(abs(vKind-3.)<.4) {
    vec2 u=vLeaf;
    u.x+=.5*floor(u.y);
    vec2 cell=fract(u)-.5;
    float d=length(cell);
    float drop=1.-smoothstep(.33,.59,d);
    c*=.42+.84*drop;
    float peak=1.-smoothstep(.045,.23,length(cell-vec2(.14)));
    c+=vec3(.27,.096,.023)*peak;
  } else if(vKind>6.5) {
    {
      vec3 wp=p;
      ${openSight}
    }
    // Fine parallel nerves sit on a broad central fold. Near the water
    // each stem has a darker tide mark and a silver band on the wet side.
    float u=vLeaf.x, t=vLeaf.y;
    vec4 grain=texture2D(uNoiseTex,vec2(u*.33,t*.081)+p.xz*.065);
    float rim=smoothstep(.69,.98,abs(u));
    float rib=1.-smoothstep(.016,.129,abs(u));
    float local=1.-smoothstep(.18,.97,fwidth(u));
    float wet=1.-smoothstep(-14.09,-13.963,p.y+(grain.g-.5)*.085);
    float wax=pow(max(0.,dot(reflect(-uSunDir,wN),V)),26.);
    float through=max(0.,dot(-wN,uSunDir));
    float sunward=pow(max(0.,dot(V,-uSunDir)),2.1);
    if(vKind<7.5){
      c*=1.+.37*(grain.a-.5)+(.5*rib+.46*rim)*local-.18*(1.-t);
      c=mix(c,c*vec3(1.51,.96,.71),rim*local*smoothstep(.41,.63,grain.r));
    }else c*=.48+grain.g*.97;
    c*=1.-.52*wet;
    float shade=terrainShadow(p,p.y-.12);
    totalEmissiveRadiance+=uSunColor*shade*(c*vec3(1.,.97,.53)*through*(.23+.29*sunward)
      +vec3(.13,.114,.072)*wax*(.87+wet));
  } else if(vKind>5.5){
    float tip=smoothstep(.61,1.,vLeaf.y);
    vec4 fleck=texture2D(uNoiseTex,vLeaf*.57+p.yx*.29);
    c*=.76+.58*fleck.a-.17*tip;
    float shine=pow(max(0.,dot(reflect(-uSunDir,wN),V)),16.);
    float warm=pow(max(0.,dot(-uSunDir,V)),3.)*max(0.,dot(-wN,uSunDir));
    totalEmissiveRadiance+=uSunColor*(.16*shine*vec3(1.,.82,.61)+warm*.41*c)*terrainShadow(p,p.y-.42);
  } else if(vKind<4.5) {
    // Each exposed side of the leaflet sees the same warm sun through
    // the back. A folded edge reflects a thin cool line from the sky.
    if(vKind>3.5) {
      // Long fibres run down the exposed fold, with a hard waxy rim
      // and an intermittent bronze line along one drying edge.
      vec2 axis=vec2(vLeaf.x*.52,vLeaf.y);
      vec4 grain=texture2D(uNoiseTex,axis*vec2(.35,.057));
      vec4 hairs=texture2D(uNoiseTex,axis*vec2(1.09,.22)+grain.ra*.36);
      float screen=1.-smoothstep(.06,.35,fwidth(axis.x));
      float rim=smoothstep(.74,.99,abs(vLeaf.x));
      float vein=1.-smoothstep(.012,.11,abs(vLeaf.x));
      c*=1.+(hairs.a-.5)*.48+(.66*vein+.25*rim)*screen+.52*(grain.g-.5);
      c=mix(c,c*vec3(1.6,1.05,.65),rim*smoothstep(.39,.63,grain.r));
      fibre=vec3(.574,0.,.5);
    }
    float fold=fibre.b-.5;
    normal=normalize(normal+vec3(.37,.16,.2)*fold);
    c=mix(c,c*vec3(1.46,1.05,.61),clamp(fibre.g,0.,1.));
    c*=.38+fibre.r*1.08;
    float through=max(0.,dot(-wN,uSunDir));
    float shine=pow(max(0.,dot(reflect(-uSunDir,wN),V)),18.);
    float farSide=pow(max(0.,dot(-V,uSunDir)),3.2);
    float shade=terrainShadow(p,p.y-.46);
    totalEmissiveRadiance+=(c*vec3(1.,1.01,.48)*(.21+.184*farSide)*through
      +vec3(.094,.091,.056)*shine)*uSunColor*shade;
  }
  diffuseColor.rgb=c;`;

// A stopped close camera isolates the cut-out and the direction of
// the broken face. Neither overlay is included in an ordinary program.
const inspect=new URLSearchParams(globalThis.location?.search).get('palmStudy');
const overlay=inspect==='normal'
  ? 'diffuseColor.rgb=vec3(0.);totalEmissiveRadiance=.5+.5*normalize((vec4(normal,0.)*viewMatrix).xyz);'
  : inspect==='fibre'
    ? 'diffuseColor.rgb=vec3(0.);totalEmissiveRadiance=vKind<1.5?vec3(fract(vLeaf.x*5.),fract(vLeaf.y*3.),vKind*.7):vec3(.1);'
    : '';

type Shader=Parameters<THREE.Material['onBeforeCompile']>[0];
function hook(shader:Shader,depth:boolean) {
  Object.assign(shader.uniforms,{uSightline:avoid,uPinnae:{value:dateAtlas()},uWind:U.uWind,uTime:U.uTime,uNoiseTex:U.uNoiseTex});
  shader.vertexShader=replaceChunk(shader.vertexShader,'#include <common>','#include <common>\n'+stem);
  shader.vertexShader=replaceChunk(shader.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\n'+bend);
  shader.fragmentShader=replaceChunk(shader.fragmentShader,'#include <common>','#include <common>\n'+chart+
    (depth?'':'\nuniform sampler2D uNoiseTex;\nuniform vec4 uSightline;'));
  shader.fragmentShader=replaceChunk(shader.fragmentShader,'#include <alphatest_fragment>',cut+(depth?
    '\nif(ink<.48)discard;':
    '\nif(ink<.045)discard; diffuseColor.a=ink;'));
  if(!depth){
    shader.fragmentShader=replaceChunk(shader.fragmentShader,'#include <emissivemap_fragment>','#include <emissivemap_fragment>\n{'+pigment+overlay+'\n}');
  }
}

let leaf:THREE.MeshLambertMaterial|undefined, shade:THREE.MeshDepthMaterial|undefined;
export function canopyLight(){
  if(!leaf){
    leaf=new THREE.MeshLambertMaterial({side:THREE.DoubleSide,vertexColors:true,alphaToCoverage:true});
    leaf.onBeforeCompile=shader=>hook(shader,false);
    leaf.customProgramCacheKey=()=> 'date and palm';
    atmo(leaf,{rim:.019,groundContact:true});
  }
  return leaf;
}
export function canopyShade(){
  if(!shade) {
    shade=new THREE.MeshDepthMaterial({side:THREE.DoubleSide,depthPacking:THREE.RGBADepthPacking});
    shade.onBeforeCompile=shader=>hook(shader,true);
    shade.customProgramCacheKey=()=> 'date and palm depth';
  }
  return shade;
}
