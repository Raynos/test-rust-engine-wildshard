// Clouds, ash and the two moons share the dome. Each layer sees the layers above it.
// Texture scale is in turns, not pixels. The bearing seam wraps at a whole turn.
export const VAULT = /* glsl */ `
uniform sampler2D uCloud;
uniform sampler2D uCrater;
uniform float uStars;
uniform vec4 uRupture;
uniform vec3 uMoonDir;
uniform vec3 uMoon2Dir;
varying vec3 vDir;

float skyRand(vec2 p) {
  vec3 q = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q += dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
vec3 satellite(vec3 sky, vec3 d, vec3 axis, float size, vec3 tint, float phase) {
  float r = length(d-axis)/size;
  float aa = max(.001,fwidth(r)*.62);
  if (r > 1.+aa) return sky;
  vec3 right = normalize(cross(axis,vec3(0.,1.,0.)));
  vec3 up = cross(right,axis);
  vec2 p = vec2(dot(right,d),dot(up,d))/size;
  float z = sqrt(max(0.,1.-dot(p,p)));
  vec2 uv = .5 + p * (.32+.145*(1.-z));
  vec3 rock = texture2D(uCrater,uv).rgb;
  float albedo = rock.b * (.62 + texture2D(uCloud,uv*1.15).g*.7);
  vec3 n = normalize(right*p.x + up*p.y-axis*z);
  vec3 np = normalize(n + right*(rock.r-.5)*.93 + up*(rock.g-.5)*.93);
  // Earthlight should be almost lost in the bright sky. At night it eclipses the stars.
  float k = max(0., dot(np,uSunDir)+phase);
  float hemi = smoothstep(-.13,.1,dot(n,uSunDir)+phase);
  vec3 glow = tint * albedo * (.004 + (pow(k,.56)*1.08+.085) * hemi) * (.62+uStars*1.47);
  float edge = (1.-smoothstep(1.-aa,1.+aa,r))*smoothstep(.01,.18,d.y);
  return mix(sky,glow+sky*(1.-uStars*.94),edge);
}
float starField(vec2 uv, float chance, float scale) {
  vec2 cell = floor(uv);
  vec2 f = fract(uv) - .5;
  vec2 jitter = vec2(skyRand(cell+7.),skyRand(cell+3.))-.5;
  float g = skyRand(cell);
  float rad = max(.09,length(fwidth(uv))*.38);
  float a = (1.-smoothstep(0.,rad,length(f+jitter*.64))) * step(chance,g);
  return a * (.72+.28*sin(uTime*(1.+jitter.x*1.5)+g*800.)) * min(1.,.2/rad)*scale;
}
vec3 starlight(vec3 d) {
  // Stereographic chart. No seam or repeating cube-face constellations on a camera pan.
  vec2 q = d.xz/(1.+abs(d.y));
  vec2 p = mat2(.819,.574,-.574,.819)*q;
  vec4 grain = texture2D(uCloud,p*1.74);
  float latitude = p.x - .29 + (grain.r-.5)*.12;
  float dust = exp(-abs(latitude)*16.)*smoothstep(.32,.61,grain.g+grain.r*.17);
  float veil = .45 + .55*texture2D(uCloud,p*12.).b;
  vec3 strip = mix(vec3(.16,.21,.6),vec3(.85,.44,.29),grain.a)*dust*veil*.18;
  float points = starField(p*378.,.984,1.1) + starField(p*137.,.985,3.5) + starField(p*511.,.985-dust*.06,.5);
  return (points*mix(vec3(.62,.76,1.),vec3(1.,.68,.47),grain.b*grain.b) + strip) *
     smoothstep(.02,.23,d.y) * (uStars*uStars);
}
float vapour(vec2 uv) {
  return texture2D(uCloud,uv).r*.55 +
    texture2D(uCloud,uv*vec2(2.74,3.38)+.35).g*.3 +
    texture2D(uCloud,uv*vec2(8.75,9.56)+.27).a*.15;
}
vec3 cirrus(vec3 sky, vec3 d, float low, float sun) {
  vec2 wind = normalize(uWind.xz);
  vec2 right = vec2(-wind.y,wind.x);
  // Stretched curls on a lifted plane. The envelope fragments the tips of each wisp.
  vec2 p = vec2(dot(wind,d.xz),dot(right,d.xz))/(d.y+.35);
  p.x -= uTime*.0022;
  vec4 group = texture2D(uCloud, p*.26+.27);
  vec2 warp = texture2D(uCloud,p*.4+.66).ba-.5;
  vec2 t = (p + warp*.042 + (group.ga-.5)*.087) * vec2(1.41,8.76);
  float fibres = .65 * texture2D(uCloud,t).g + .35 * texture2D(uCloud,t*vec2(3.7,2.2)).b;
  float fine = texture2D(uCloud,t*vec2(6.8,3.2)+.18).r;
  float strength = smoothstep(.425,.702,fibres+.35*(fine-.5)) * smoothstep(.43,.69,group.g*.58+group.b*.42);
  strength *= .32+.85*smoothstep(.36,.62,group.r);
  vec3 lit = mix(uSkyHorizon,uSunColor*.7,.57)*(1.+sun*.37);
  return mix(sky,lit,strength*(.15+.09*sun)*smoothstep(.03,.22,d.y)*(1.-.63*smoothstep(.25,.69,d.y))*(1.-low*.57)*(1.-uStars*.91));
}

vec3 cloudDeck(vec3 sky, vec3 d, float sun, float low) {
  // A layer wide across the sun. Wind is world-fixed even while the sun travels.
  vec2 w = normalize(uWind.xz);
  vec2 edge = vec2(-w.y,w.x);
  vec2 uv = vec2(dot(d.xz,w),dot(d.xz,edge))/(d.y+.35) * vec2(.32,.73);
  uv.x -= uTime*.0022;
  vec2 drift = normalize(vec2(dot(uSunDir.xz,w),dot(uSunDir.xz,edge)))*vec2(.78,1.3);
  vec4 m = texture2D(uCloud,uv*.4+.34);
  uv += (m.gb-.5)*.27;
  float den = vapour(uv);
  float th = .562 + (1.-m.g)*.052 - low*.057 - uWind.w*.078;
  float body = smoothstep(th, th+.109, den);
  float shelf = smoothstep(.012,.095,d.y);
  float alpha = body*shelf*(.75-.33*uStars)*(1.-.64*smoothstep(.12,.55,d.y)*(1.-uWind.w));
  float thick = max(0.,vapour(uv+drift*.021)-th) + max(0.,vapour(uv+drift*.067)-th);
  float light = exp(-thick*16.)*(1.-body*.29);
  vec3 under = mix(uAmbSky*.45+uFogColor*.29,sky,.36);
  vec3 rim = mix(uSkyHorizon, uSunColor*.5, .54) * (1.16+sun*.41);
  vec3 cc = mix(under,rim,light) + uFogSunColor*pow(sun,10.)*pow(1.-body,2.)*.94;
  return mix(sky,cc,alpha);
}
`;

export const BANKS = /* glsl */ `
// A rank of subsidiary lobes. Shade the whole cloud, so adjoining lobes have no joint.
float profile(float bearing, float y, float n, float base, float seed) {
  float w = 6.2831853/n;
  float u = bearing*n;
  float best = -2.;
  for (int i=-2;i<=2;i++) {
    float k = floor(u)+float(i);
    vec2 key = vec2(mod(k,n),seed);
    float r = (.43+.78*skyRand(key)) * w;
    float x = (u-k-.2-skyRand(key+6.37)*.56)*w;
    float a = 1.-length(vec2(x,y-base-r*.17))/r;
    float b = 1.-length(vec2(x+(skyRand(key+1.2)-.5)*r,y-base-.81*r))/(r*.6);
    best = max(best,max(a,b));
  }
  return best;
}
vec3 banks(vec3 sky, vec3 d, float sun, float low) {
  if (d.y<.004 || d.y>.44) return sky;
  float u = atan(d.z,d.x)/6.2831853 + uTime*.000104;
  vec2 q = vec2(u,d.y*.15915494);
  vec4 mass = textureLod(uCloud,q*4.,0.);
  float on = smoothstep(.49,.668,mass.b*.74+mass.g*.26+uWind.w*.15);
  vec4 rolls = textureLod(uCloud,q*29.,0.);
  vec4 grain = textureLod(uCloud,q*79.,0.);
  float billow = (rolls.g-.5)*1.13 + (grain.r-.5)*.69;
  float base = .056+mass.a*.04;
  float v = profile(u,d.y,74.,base,.7);
  float v2 = profile(u+.126,d.y,51.,base+.014,11.);
  float shape = max(v,v2-.19) + billow*.81 + (on-1.)*.98;
  float rise = (d.y-base)*8.75;
  float edges = smoothstep(-.14,.086,shape)*smoothstep(-.32,.035,rise+billow*.3);
  float k = clamp(.27+rise*.6+billow*.72 + rolls.b*.14,0.,1.);
  vec3 under = mix(sky*.71,uFogColor,.33);
  vec3 trim = (uSkyHorizon*.54+uSunColor*.47) * (.94+sun*.32);
  vec3 body = mix(under,trim,k*k);
  float alpha = edges*on*(.49+low*.18)*(1.-smoothstep(.077,.24,d.y)*.72)*(1.-uStars*.72);
  return mix(sky,body,alpha);
}
// The cold layer high over the old summit is torn first by the stone
// and then by the roar. Intersect the layer in the world so running,
// turning or climbing changes the apparent arc. Preserve the sun and
// the moons behind the ragged opening between the banks.
vec3 liftedDust(vec3 sky, vec3 dir, float age) {
  float height=uRupture.y-cameraPosition.y;
  if(height<=0. || dir.y<.055) return sky;
  vec2 at=cameraPosition.xz-uRupture.xz+dir.xz*(height/dir.y);
  float r=length(at);
  vec2 outward=at/(r+.08);
  vec2 drift=normalize(uWind.xz)*age*2.8;
  vec2 q=at-drift;
  float t=max(0.,age-1.1);
  float roar=max(0.,age-6.72);
  vec4 fold=textureLod(uCloud,q*.0015+vec2(.39,.143),0.);
  float bank=r+(fold.g-.5)*117.+(fold.b-.5)*63.;
  vec2 current=q-outward*(t*8.+roar*14.)+vec2(fold.r,fold.g)*41.;
  vec4 mist=textureLod(uCloud,current*.0047,0.);
  vec4 fine=textureLod(uCloud,current*.017,0.);
  float chop=(mist.b-.5)*51.+(mist.a-.5)*32.+(fine.g-.5)*13.;
  float dist=bank+chop;
  float spread=35.+t*28.;
  float first=dist-spread;
  float front=dist-roar*113.;
  float over=smoothstep(.15,3.18,age)*(1.-smoothstep(10.,18.,age));
  over*=smoothstep(.06,.28,dir.y)*(1.-smoothstep(456.,775.,r))*smoothstep(0.,63.,height);
  float back=smoothstep(-10.,51.,first)*(1.-smoothstep(145.,350.,first));
  float lit=exp(-abs(first+chop*.42)*.031);
  float wake=exp(-abs(front)*.056)*smoothstep(0.,1.07,roar);
  float billow=clamp(.43+1.16*(mist.b-.5)+.56*(fine.r-.5),0.,1.);
  float facing=dot(outward,normalize(uSunDir.xz));
  vec3 dusk=mix(vec3(.035,.024,.078),uSkyZenith,.5);
  vec3 gold=mix(uFogSunColor,uSunColor,.32);
  vec3 col=mix(sky,dusk,over*back*(.49+.27*billow));
  col+=gold*over*(.24+.46*billow)*(.78+.22*facing)*(lit*.81+wake*.93);
  return col;
}
void main() {
  vec3 d = normalize(vDir);
  float sd = max(dot(d,uSunDir),0.);
  float s = forwardLobe(d);
  float low = 1.-smoothstep(.075,.3,uSunDir.y);
  vec3 col = airColour(d);
  if (uStars>.01) col += starlight(d);
  col = satellite(col,d,uMoonDir,.046,vec3(1.,.95,.89),-.038);
  col = satellite(col,d,uMoon2Dir,.021,vec3(.69,.78,1.),.31);
  float solar = 1.-smoothstep(.42,.97,uStars);
  float a = length(d-uSunDir);
  float disc = 1.-smoothstep(.016,.018,a);
  vec3 light = mix(uSunColor,uFogSunColor*2.,.32);
  col += light * (pow(sd,70.)*.22+pow(sd,790.)*.64 + disc*8.4) * solar;
  if (d.y>.0) {
    col = cirrus(col,d,low,s);
    col = cloudDeck(col,d,s,low);
    col = banks(col,d,s,low);
    if (uWind.w>.01) {
      vec4 wall = texture2D(uCloud,d.xz*.58-vec2(uTime*.009,0.));
      float top = .46+wall.r*.47;
      float sand = (1.-smoothstep(top-.38,top+.03,d.y))*pow(uWind.w,1.27);
      vec3 front = mix(horizon(d),uFogColor,smoothstep(.0,.27,d.y)*(.69+wall.g*.29));
      col = mix(col,front,sand);
    }
  }
  if(uRupture.w>=0.)col=liftedDust(col,d,uRupture.w);
  gl_FragColor=vec4(col,1.);
}
`;
