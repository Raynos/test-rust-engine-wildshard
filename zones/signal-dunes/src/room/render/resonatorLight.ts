import * as THREE from 'three';
import { atmo } from './atmosphere.ts';

type Wave={value:THREE.Vector4};

// The clipped ring on the seal, the long cut in each column and
// the three moving bearings pick up the same travelling wave.
export function engravedBrass(hue:THREE.Color,wave:Wave){
  const mat=new THREE.MeshStandardMaterial({roughness:.7,metalness:0});
  mat.customProgramCacheKey=()=>'dunes-resonator-casting';
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uNoteHue={value:hue};
    shader.uniforms.uWave=wave;
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>',`#include <common>
      attribute float aMat,aShade;
      varying vec2 vCast;
      varying vec3 vStock, vFace;`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
      vCast=vec2(aMat,aShade);
      vStock=position; vFace=normal;`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
      varying vec2 vCast;
      varying vec3 vStock, vFace;
      uniform sampler2D uNoiseTex;
      uniform vec3 uNoteHue;
      uniform vec4 uWave;`)
      .replace('#include <emissivemap_fragment>', finish);
  };
  return atmo(mat,{rim:.054,groundContact:true});
}

const finish=/* glsl */ `#include <emissivemap_fragment>
{
  vec3 p=vAtmoWorld;
  int id=int(vCast.x+.5);
  float y=p.y-uWave.z;
  vec3 n=normalize((vec4(normal,0.)*viewMatrix).xyz);
  vec3 eye=normalize(cameraPosition-p);
  vec3 an=abs(n);
  bool lid=an.y>.68;
  vec3 U=lid?vec3(1.,0.,0.):normalize(vec3(n.z,.0001,-n.x));
  vec3 V=lid?vec3(0.,0.,1.):vec3(0.,1.,0.);
  // Keep the sampling frame on the casting. Projecting absolute
  // world coordinates onto a curved normal stretches the patina
  // into radial lines, particularly a hundred metres from the origin.
  vec3 axis=abs(vFace);
  vec2 uv=axis.y>max(axis.x,axis.z)?vStock.xz:
    axis.x>axis.z?vStock.zy:vStock.xy;
  uv+=vec2(.174*vStock.z+.092*vStock.y,.121*vStock.x);
  float pixel=max(max(fwidth(p.x),fwidth(p.y)),fwidth(p.z));
  float closeUp=1.-smoothstep(.019,.17,pixel);
  vec2 bed=mat2(.891,-.454,.454,.891)*uv;
  vec4 stone=texture2D(uNoiseTex,uv*.087+vec2(4.5,3.312));
  vec4 age=texture2D(uNoiseTex,bed*.682+stone.ba*.275);
  vec4 chip=texture2D(uNoiseTex,uv*3.108+age.ga*.083);
  vec4 dust=texture2D(uNoiseTex,bed*12.749+age.rb*.179);
  float wash=stone.b*.43+age.r*.41+chip.r*.16;
  float mined=smoothstep(.328,.707,wash+.106*(dust.g-.5));
  float polish=smoothstep(.319,.67,age.b*.49+stone.g*.38+chip.r*.13);
  float pit=smoothstep(.652,.834,chip.g+age.a*.135);
  vec2 cut=(stone.ga-.5)*.066+(age.ba-.5)*.158+(chip.rg-.5)*.229+(dust.ar-.5)*.354;
  vec3 pigment;
  float hollow=vCast.y;
  bool metal=id==3||id==9;
  bool inlay=id==4;
  float metalK=metal?.69:inlay?.41:0.;
  float luster=metal?.28:inlay?.19:.62;
  float lit=uWave.x*smoothstep(y-.85,y+1.426,uWave.y);
  float front=uWave.y-y;
  float beat=uWave.x*uWave.w*exp(-.18*front*front);
  if(id==0||id==1){
    // Stone cut to length on each facet, with a bevel returning
    // the direct light along the chipped edge of the mortar.
    vec2 pitch=lid?vec2(1.45,.964):vec2(1.78,.741);
    vec2 course=(uv+(age.bg-.5)*.036+(chip.rg-.5)*.023)/pitch;
    course.x+=.5*mod(floor(course.y),2.);
    vec2 mid=fract(course)-.5;
    vec2 d=(.5-abs(mid))*pitch;
    float edge=min(min(d.x,d.y),.707*(d.x+d.y-.083*mined))-.018*pit;
    float grain=fract(52.982*fract(dot(floor(course),vec2(.06711056,.00583715))));
    float dark=1.-smoothstep(-.002-pixel*.47,.03+pixel*.39,edge);
    float bevel=smoothstep(-.01,.014,edge)*(1.-smoothstep(.02,.06,edge));
    cut+=sign(mid)*(d.x<d.y?vec2(1.,0.):vec2(0.,1.))*.69*bevel;
    hollow*=1.-dark*.64*closeUp;
    pigment=id==0?mix(vec3(.197,.113,.071),vec3(.54,.378,.23),mined):
      mix(vec3(.051,.047,.056),vec3(.213,.17,.136),mined);
    pigment*=.821+.34*grain;
    pigment+=vec3(.132,.083,.051)*bevel*closeUp;
    luster=.77;
  }else if(id==2){
    pigment=mix(vec3(.44,.256,.142),vec3(.865,.611,.324),mined);
    cut*=.77;
    luster=.85;
  }else if(metal){
    vec3 fresh=id==9?vec3(.957,.569,.175):vec3(.492,.206,.054);
    vec3 spent=id==9?vec3(.427,.178,.042):vec3(.123,.054,.032);
    vec3 rust=mix(vec3(.033,.067,.071),vec3(.12,.269,.218),mined);
    float green=smoothstep(.575,.779,wash+pit*.17)*float(id==3);
    pigment=mix(mix(spent,fresh,polish),rust,green);
    luster+=.118*(1.-polish)+.21*green;
    metalK-=green*.352;
    cut*=.55;
  }else if(id==4){
    pigment=.068*uNoteHue;
    cut*=.29;
  }else if(id==10){
    pigment=mix(vec3(.01,.02,.049),vec3(.041,.066,.082),mined);
    metalK=.15;
  }else if(id==11){
    pigment=mix(vec3(.076,.024,.018),vec3(.33,.104,.044),mined);
  }else if(id==12){
    pigment=vec3(.014,.009,.008);
  }else if(id==6){
    pigment=mix(vec3(.117,.081,.058),vec3(.434,.308,.179),mined);
  }else{
    pigment=mix(vec3(.008,.046,.055),vec3(.049,.214,.18),mined);
  }
  vec3 norm=normalize(n+closeUp*(cut.x*U+cut.y*V));
  normal=normalize(mat3(viewMatrix)*norm);
  vec3 bounced=reflect(-eye,norm);
  vec3 sky=mix(uSkyHorizon,uSkyZenith,smoothstep(.04,.94,bounced.y));
  vec3 land=vec3(.364,.212,.103)*(uAmbSky+.166*uSunColor);
  float dirt=clamp(.5*max(n.y,0.)*(1.-polish)+.75*(1.-smoothstep(.24,.8,y-.07*stone.g)),0.,.73);
  pigment=mix(pigment,vec3(.596,.329,.13),dirt*(metal?.47:inlay?0.:.8));
  vec3 env=mix(land,sky,smoothstep(-.17,.129,bounced.y));
  float rim=pow(1.-clamp(dot(eye,norm),0.,1.),4.);
  float mottled=clamp(.972+.724*(chip.a-.5)+.357*(age.g-.5)+.636*(dust.r-.5)-.42*pit,.36,1.45);
  diffuseColor.rgb=pigment*mottled*hollow;
  roughnessFactor=clamp(luster+.09*pit+.094*dirt,.18,.93);
  metalnessFactor=metalK;
  totalEmissiveRadiance+=env*(pigment*.73+rim*.31)*metalK*polish*hollow;
  float crystal=inlay?1.:0.;
  float lamp=.133+lit*(1.02+.307*sin(uTime*2.6-y*.714)*uWave.w);
  vec3 amber=mix(uNoteHue,vec3(.391,.928,.847),smoothstep(23.,32.,y));
  totalEmissiveRadiance+=amber*(crystal*(lamp+rim*.41+beat*1.121)+
    beat*(metalK*.48+.143)*hollow+lit*metalK*.051);
}
`;

// The crystal has a bright heart and threads caught in the updraft.
// Angular distances in local space preserve the apparent diameter
// against the sky from any side. Only the near shell contributes.
export function beaconMaterial(hue:THREE.Color,wave:Wave) {
  return new THREE.ShaderMaterial({
    uniforms:{uNoteHue:{value:hue},uWave:wave},
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      varying vec3 vP, vN, vEye;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        vP=position;
        vEye=-p.xyz;
        vN=normalMatrix*normal;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 vP, vN, vEye;
      uniform vec4 uWave;
      uniform vec3 uNoteHue;
      void main(){
        float face=clamp(dot(normalize(vN),normalize(vEye)),0.,1.);
        float y=vP.y;
        float h=clamp((uWave.y-29.)*.354,0.,1.);
        float tail=1.-smoothstep(.44,1.,y/180.);
        float twist=atan(vP.x,vP.z)*3.-y*.932+uWave.y*.39;
        float silk=pow(.5+.5*cos(twist),14.)*.193;
        float base=.421*exp(-.33*y)+.078;
        float l=base+silk+.84*pow(face,41.);
        vec3 col=mix(uNoteHue,vec3(.144,.792,.756),smoothstep(.1,9.,y));
        gl_FragColor=vec4(col*l,h*face*tail);
      }`
  });
}
