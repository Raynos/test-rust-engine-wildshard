import { PALM } from './woven.ts';

/** A broad contact shadow for the hull as its supports clear the cradle.
 * The horizontal plane at local y=0 contains the same steps as hull.ts.
 * Preserve the fine shadow taps while the ground is still in range. */
export const KEEL_SHADOW = /* glsl */ `
uniform mat4 uTownLocal;
uniform vec4 uTownSun; // xy sun in deck space divided by height, z unfurl, w view weight
float streetPlan(vec2 p){
  vec2 q = abs(p);
  return min(min(max(q.x-25.,q.y-3.),max(q.x-19.,q.y-12.)),
             min(max(q.x-11.,q.y-15.),max(q.x-4.,q.y-18.)));
}
float keelShade(vec3 p,inout float shadow){
  if(p.y>-.6 || p.y< -73. || abs(p.z)>99. || p.x>35. || p.x< -251.)return 1.;
  float h=-p.y;
  float weight=uTownSun.w*smoothstep(.6,1.65,h);
  float sky=0.;
  if(h<36.){
    // A larger patch of bright sky is hidden while the deck hangs low.
    float fall=1.-smoothstep(3.,36.,h);
    sky=.49*weight*fall*(1.-smoothstep(-h*.6,h*.89,streetPlan(p.xz)));
  }
  vec2 q=p.xz+h*uTownSun.xy;
  float soft=.61+h*.096;
  float d=streetPlan(q);
  float sun=weight*(1.-smoothstep(-soft,soft,d))*(1.-smoothstep(29.,73.,h));
  shadow=min(shadow,1.-.91*sun);
  return 1.-sky-.115*sun;
}
`;

/** Scattered light comes back from the free cloth above the stalls.
 * Match the sunburst's radial cuts and long seams in sail.ts. */
export const CLOTH_LIGHT = /* glsl */ `
uniform vec4 uTownDye;
${PALM}
vec3 clothLight(vec3 p,vec3 N){
  float f=uTownSun.z;
  if(f<.36 || p.y<-.35 || p.y>10. || abs(p.x)>26. || abs(p.z)>19.)return vec3(0.);
  float turn=smoothstep(.36,.91,f);
  float reach=mix(9.8,33.,turn);
  float wind=.36*sin(.86*p.x+2.65*uTime)+.21*sin(p.z+4.*uTime);
  vec2 q=p.xz + vec2(.7,-.35)*(1.-.07*p.y)+vec2(.13,wind)*turn;
  // The sloping outside panels reflect back into the street.
  float x=(abs(q.x)+turn*9.85*smoothstep(5.,15.3,abs(q.x)))/reach;
  float dz=q.y+7.-4.7*x;
  float v=abs(dz)/(dz>0.?23.1:4.6);
  float y=.78*v;
  float weight=uTownSun.w*turn*(1.-smoothstep(.84,1.05,x+v));
  weight*=.15+.85*max(0.,dot(N,vec3(.28,.94,-.12)));
  if(weight<.001)return vec3(0.);
  float r2=x*x+y*y;
  float r=sqrt(r2);
  // cos(4a)^2 = (1 + cos(8a))/2. No angle at the centre.
  float uv=x*y/max(.0001,r2);
  float spoke=1.-8.*uv*uv;
  spoke*=spoke;
  float star=.277+.164*spoke*spoke*(.74+.26*spoke);
  float corona=smoothstep(.152,.213,r)*(1.-smoothstep(star-.055,star+.059,r));
  float tape=1.-smoothstep(.032,.079,abs(x-.743));
  vec3 light=mix(vec3(.98,.46,.109),vec3(.87,.069,.02),corona);
  if(q.x<0.) light=mix(light,uTownDye.xyz,tape);
  else if(uTownDye.w!=0.){
    float seam=1.-smoothstep(.018,.034,abs(x-.62));
    vec3 darn=uTownDye.w<0.?vec3(1.52,1.28,.75):uTownDye.w>1.?vec3(.12,.68,.7):vec3(1.,.61,.1);
    light=mix(light,darn,seam);
  }
  // The dye casts a soft, coloured echo on the boards, following the
  // same quarter and its movement across the spar.
  vec3 ink=vec3(0.);
  float panel=(dz>0.?2.:0.)+(q.x<0.?1.:2.);
  float print=keeperPrint(vec2(x,v/max(1.-x,.01)),panel,0.,.12,ink);
  light=mix(light,ink*.47,print*.69);
  float spar=.56+.44*smoothstep(.001,.052,abs(r-star));
  float catchWind=1.-smoothstep(.74,1.,f);
  return light*weight*spar*(.39+.33*catchWind);
}
`;
