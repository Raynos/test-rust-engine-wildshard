// End checks, rubbed corners and the faded mark of a water carrier.
// The seam and the returned light share the same plank coordinates.
export const woodSurface=/* glsl */`
  if(vPUv.x>2047.){
    float lid=step(2049.,vPUv.x);
    vec2 board=vec2(vPUv.y,vPUv.x-2048.-2.*lid);
    float row=board.y*(5.28-lid*.14)+.5*lid;
    float slat=floor(row);
    float edge=abs(fract(row)-.5);
    vec2 fibre=vec2(board.x+.41*slat,board.y);
    vec2 knot=vec2(board.x-.197*sin(4.3*slat+lid),(.5-fract(row))*.291);
    float curve=length(knot);
    fibre.y-=.63*knot.y*exp(-11.*curve);
    vec4 grain=texture2D(uNoiseTex,fibre*vec2(1.02,9.14));
    vec4 sweep=texture2D(uNoiseTex,fibre*vec2(2.07,27.3)+.14*grain.bg);
    float rate=1.-smoothstep(.018,.17,fwidth(row));
    float seam=smoothstep(.432,.498,edge+.028*(grain.b-.5));
    float gash=1.-smoothstep(.001,.012,abs(knot.y+.0011*sin(150.*knot.x)));
    float split=(1.-smoothstep(.006,.023,curve))+.63*gash*smoothstep(.21,.41,abs(board.x));
    float worn=smoothstep(.48,.77,sweep.g*.51+grain.a*.58);
    float shade=.61*grain.r+.53*sweep.g+.094*sin(16.*slat);
    c*=.54+shade-.6*split;
    c+=vec3(.14,.088,.05)*worn*.57;
    // The empty centre and four short arms match the crossing on the road.
    vec2 p=abs(board*vec2(1.,1.05));
    float tips=max(abs(max(p.x,p.y)-.218)-.04,min(p.x,p.y)-.009);
    float stroke=min(min(abs(length(p)-.16),abs(length(p)-.193)),tips);
    float ink=(1.-smoothstep(.009,.023,stroke))*smoothstep(.31,.62,grain.a*.54+sweep.g*.6);
    c=mix(c,mix(vec3(.033,.13,.145),vec3(.78,.531,.234),step(.175,length(p))),ink*.91);
    c*=1.-seam*.79;
    normal=wornNormal(normal,-vViewPosition,.0018*shade-.0038*seam-.0008*split,.72*rate,.37);
    dustK=.08;
  }else{
    vec4 fibre=texture2D(uNoiseTex, vPUv * vec2(1.9,.09));
    vec4 grain=texture2D(uNoiseTex, vPUv * vec2(7.,.3)+.084*fibre.gb);
    float streak=1.-smoothstep(.012,.041,abs(grain.g+.24*fibre.r-.63));
    float cut=(.59*fibre.r+.43*grain.g)-.135*streak;
    c*=.45+cut+.19*nA.b;
    c=mix(c,vec3(dot(c,vec3(.4))),.19*max(wN.y,0.));
    dustK=.4;
  }
`;
