// The cut at the top of a step shows soft lime, pock marks and fine
// bands from the old bed. Salts wick a few centimetres above the water.
export const pavingSurface=/* glsl */`
  float mark=floor((vPUv.x-1023.5)*.5);
  vec2 stp=vPUv-vec2(1024.5+2.*mark,.5);
  vec2 slab=vec2(wp.x*.81+wp.z*.61,wp.x*-.43+wp.z*.93+wp.y*1.21);
  vec4 lime=texture2D(uNoiseTex,slab*.48+nB.bg*.13);
  vec4 chisel=texture2D(uNoiseTex,slab*vec2(2.72,6.38)+lime.gr*.57);
  vec4 pits=texture2D(uNoiseTex,slab*18.2+chisel.rb*.073);
  float edge=max(abs(stp.x),abs(stp.y));
  float smoothEdge=smoothstep(.31,.51,edge+(chisel.g-.5)*.081);
  float polish=clamp((.55-smoothEdge)+.9*(lime.r-.56),0.,1.);
  float scale=1.-smoothstep(.047,.29,max(fwidth(stp.x),fwidth(stp.y)));
  float grit=smoothstep(.58,.78,chisel.b*.48+pits.b*.59)*scale;
  float fissure=(1.-smoothstep(.006,.037,abs(lime.r-.58+(chisel.r-.54)*.26)))*smoothstep(.4,.69,nB.b);
  float high=wp.y+14.1+(nB.r-.57)*.21+(chisel.a-.5)*.078;
  float wet=1.-smoothstep(.04,.21,high);
  float algae=(1.-smoothstep(.08,.42,high)) * smoothstep(.38,.71,nA.g*.39+lime.g*.61);
  float salt=(1.-smoothstep(.019,.09,abs(high-.19)))*smoothstep(.32,.76,lime.b*.66+chisel.g*.34);
  c*=.73+.53*lime.g+.71*(chisel.r-.51)+.66*(pits.r-.5)*scale;
  c*=1.-.38*fissure-.25*grit;
  c*=mix(vec3(1.),vec3(.42,.56,.67),wet);
  c=mix(c,c*vec3(.24,.69,.39),algae);
  c+=vec3(.13,.101,.072)*salt+vec3(.069,.047,.028)*smoothEdge*scale*chisel.g;
  float height=.021*lime.g+.008*chisel.b+.005*scale*pits.a-.004*grit-.013*fissure-.015*smoothEdge;
  if(mark>.5){
    // The original indigo stamp is mostly lost. Wind scours the middle
    // of the brick. Sand caught between the raised edges stays warm.
    float spots=lime.r*.29+nA.b*.36+nB.b*.21+chisel.g*.25;
    float dust=smoothstep(.49,.75,spots+.14*smoothEdge);
    float glaze=0.;
    if(mark>2.5){
      // The radial courses use the colour of the fired block itself.
      glaze=(1.-dust)*smoothstep(.32,.64,lime.b)*step(3.5,mark)*.76;
      c*=.86+.34*chisel.g;
      c=mix(c,c*vec3(.72,1.05,1.13),.31*glaze);
    }else if(mark>1.5){
      vec2 uv=abs(stp+.044*(lime.gr-.5)+.013*(pits.rb-.5));
      float clover=abs(length(uv-.166)-.141);
      float circle=abs(length(uv)-.327);
      float frame=abs(max(uv.x,uv.y)-.393);
      float rosette=1.-smoothstep(.104,.15,length(uv-.166));
      float border=1.-smoothstep(.003,.026,min(min(clover,circle),frame));
      float intact=scale*smoothstep(.43,.71,.39*lime.b+.28*chisel.b+.45*pits.r)*(1.-.6*dust);
      c=mix(c,vec3(.041,.088,.117)*(.51+lime.g),intact*(.81*rosette+.36*border));
      c=mix(c,vec3(.48,.308,.166),border*intact*.79);
      glaze=intact*(border+.52*rosette);
    }
    float saltChip=smoothstep(.612,.79,.4*pits.b+.29*chisel.g+.42*lime.a)*scale;
    c*=.69+.28*lime.r+.48*chisel.g+.33*(nA.b-.5);
    c=mix(c,vec3(.448,.268,.143)*(.4+.97*chisel.a),.63*dust*(mark>2.5 ? .71 : 1.));
    c+=saltChip*vec3(.22,.163,.113);
    c*=1.-.29*smoothEdge;
    height+=.009*saltChip-.004*glaze;
    polish=clamp(.49+.85*glaze-.52*smoothEdge+.65*(lime.r-.47),0.,1.);
    wet=.32*polish;
  }
  normal=wornNormal(normal,-vViewPosition,height,.62,.73);
  vec3 N=normalize((vec4(normal,0.)*viewMatrix).xyz);
  float gloss=pow(max(dot(N,normalize(Vw+uSunDir)),0.),mix(19.,58.,wet));
  float rim=pow(1.-abs(dot(N,Vw)),3.);
  if(mark>2.5){
    rim*=.33;
    wet*=mark>3.5 ? .71 : .23;
  }
  totalEmissiveRadiance+=uSunColor*(.05+.21*wet+.061*polish)*gloss*objectShadow(wp,wN)
    +uAmbSky*(.078+.28*wet)*rim;
  dustK=0.;
`;
