import { Vector3, Vector4 } from 'three';

// At the floor, height of the grille, horizontal travel per metre up,
// radius on the floor, RGB irradiance. A shaft hits a given patch of
// floor irrespective of the viewer. Mount the physical oculus at its
// far end. The long well descends past the open edge of the Loft.
// Warm light from the rim falls across the tread in the supply room.
export const supplyWell={base:[29.86,-86,171.524,6.8],slope:[-.2,.07,1.79,1.41],light:[1.51,1.17,.69]} as const;
export const apertures=[
  {base:[64.71,-38,108.3,11],slope:[-.44,.184,4.74,2.99],light:[.62,.86,1.12]},
  {base:[75.42,-38,120.56,11],slope:[.265,.23,2.86,1.85],light:[1.03,.502,.164]},
  {base:[57.34,-54,136.76,21],slope:[-.305,-.229,6.08,3.06],light:[.527,.787,1.134]},
  {base:[71.52,-68,155.66,16],slope:[-.461,.107,6.33,3.164],light:[.596,.698,1.19]},
  {base:[65.35,-86,171.491,34],slope:[-.264,-.146,5.197,2.54],light:[.615,1.014,1.124]},
  {base:[57.06,-86,163.24,17],slope:[.43,-.26,3.15,1.692],light:[1.187,.624,.279]},
  {base:[74.75,-86,164.219,17],slope:[.377,-.309,2.447,1.78],light:[.77,.494,.213]},
  supplyWell,
] as const;

const n=apertures.length;
export const apertureLight={
  uFoot:{value:apertures.map(a=>new Vector4(...a.base))},
  uSlant:{value:apertures.map(a=>new Vector4(...a.slope))},
  uLeak:{value:apertures.map(a=>new Vector3(...a.light))},
};

export const ports=/* glsl */`
#define PORTS ${n}
uniform vec4 uFoot[PORTS],uSlant[PORTS];
uniform vec3 uLeak[PORTS];

// At the grille the three bronze cuts are hard. At a distance the
// slits penumbra into one patch, leaving an illuminated middle tine.
float grille(vec2 f,float h){
  float u=(f.x*.76+f.y*.44)*3.57;
  float stroke=abs(fract(u)-.5);
  float blend=1.-h;
  float lit=smoothstep(.085-.036*blend,.15+.069*blend,stroke);
  float p=dot(f,f);
  float edge=1.-smoothstep(.11,.93,p);
  float core=1.-smoothstep(.0,.18,p);
  return edge*(.085+.915*lit)+.316*core;
}
`;

// Integrate the intersection with each elliptical cylinder in world
// space, clipped by both horizontal caps and the nearest opaque surface.
// The 1/4-size buffer previously used for daylight is reused underground.
// Constant quadrature order and advected noise keep a still camera still.
export const underRays=/* glsl */`
precision highp float;
varying vec2 vUv;
uniform mat4 uViewToWorld;
uniform vec3 uOrigin;
uniform sampler2D tDepth,uNoiseTex;
uniform float uTime,uStrength;
${ports}
void main(){
  float depth=texture2D(tDepth,vUv).r;
  vec4 endPoint=uViewToWorld*vec4(vec3(vUv,depth)*2.-1.,1.);
  vec3 path=endPoint.xyz/max(endPoint.w,.000001)-uOrigin;
  float lengthToSurface=length(path);
  vec3 dir=path/max(.0001,lengthToSurface);
  float invY=abs(dir.y)<.00001?100000.:1./dir.y;
  vec3 sum=vec3(0.);
  for(int i=0;i<PORTS;i++){
    vec4 base=uFoot[i], slope=uSlant[i];
    vec3 from=uOrigin-base.xyz;
    vec2 entry=vec2(-from.y,base.w-from.y)*invY;
    float lo=max(.0,min(entry.x,entry.y));
    float hi=min(min(52.,lengthToSurface),max(entry.x,entry.y));
    if(hi<=lo)continue;
    vec2 a=(from.xz-slope.xy*from.y)/slope.zw;
    vec2 b=(dir.xz-slope.xy*dir.y)/slope.zw;
    float invB=1./max(.0000001,dot(b,b));
    float closest=-dot(a,b)*invB;
    vec2 off=a+b*closest;
    float d2=dot(off,off);
    if(d2>=1.)continue;
    float reach=sqrt((1.-d2)*invB);
    lo=max(lo,closest-reach);
    hi=min(hi,closest+reach);
    if(hi<=lo)continue;
    float stepSize=(hi-lo)/8.;
    float ink=0.;
    for(int j=0;j<8;j++) {
      float s=lo+stepSize*(float(j)+.5);
      vec3 p=from+s*dir;
      float h=p.y/base.w;
      float k=grille(a+b*s,h);
      vec3 q=vec3(p.x,p.y,p.z)+vec3(.037,.016,.027)*uTime;
      vec2 uv=vec2(.528*q.x+.28*q.y,.33*q.z-.152*q.y);
      float dust=texture2D(uNoiseTex,uv*.164).b;
      float fade=smoothstep(.39,3.7,s)*(.63+.64*h)/(1.+.029*s);
      ink+=k*fade*(.355+1.42*dust);
    }
    float facing=max(.0,dot(dir,normalize(vec3(slope.x,1.,slope.y))));
    sum+=uLeak[i]*ink*stepSize*(.026+.042*pow(facing,4.));
  }
  gl_FragColor=vec4(min(vec3(.247),sum)*uStrength,1.);
}`;
