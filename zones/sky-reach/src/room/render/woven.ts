/** Every sailor in the market laid a palm on a length of cloth.
 * The little gaps are the folds of the skin and the places where
 * the lampblack caught the brushed linen. */
export const PALM = /* glsl */ `
float palmMark(vec2 p){
  float palm=length((p-vec2(.019,-.132))*vec2(1.06,.83))-.214;
  float thumb=length(vec2(p.x+.239+.62*p.y,max(0.,abs(p.y+.016)-.14)))-.068;
  float x=p.x/(1.+.36*clamp(p.y,0.,.52));
  float k=clamp(floor(x/.112+2.),0.,3.);
  float reach=.438-.041*abs(k-1.)-.066*max(k-2.,0.);
  float digit=length(vec2(x-.112*(k-1.5),max(0.,max(-.072-p.y,p.y-reach))))-.039;
  float crescent=.28*abs(p.x);
  palm=max(palm,-.331-p.y+crescent);
  return min(min(thumb,palm),digit);
}
float keeperPrint(vec2 st,float panel,float slub,float blur,inout vec3 ink){
  if(st.x>.09 && st.x<.585 && st.y>.27 && st.y<.824){
    float cell=st.x*12.;
    float id=floor(cell);
    float a=sin(id*13.17+panel*2.87);
    float drift=id==3.?.093:id==4.?-.074:.0;
    vec2 hand=vec2((fract(cell)-.5)*1.41,(st.y-.563-.018*a-drift)*10.05);
    hand.x*=sign(a);
    hand*=1.+.147*cos(id*2.37+panel*.82);
    hand+=vec2(.204,-.174)*a*hand.yx;
    float edge=palmMark(hand)+slub*.019;
    ink=mix(vec3(.402,.049,.081),vec3(.047,.265,.266),step(.34,a));
    if(mod(panel+id,4.)==2.)ink=vec3(.82,.201,.014);

    return 1.-smoothstep(-.021-blur,.013+blur,edge);
  }
  return 0.;
}
`;

/** A bolt coordinates each piece in its cutting pattern. The weave,
 * waxed seams, stamp and patch follow the same pins as the sunburst. */
export const SAIL_PRINT = /* glsl */ `
#ifdef KITEWICK_SAIL
centroid varying vec3 vBolt;
void sailPrint(inout vec3 tint,inout float trans,inout float cavity,vec2 at,vec4 thread){
  vec2 st=abs(at);
  vec2 q=vec2(st.x,st.y*(1.-st.x));
  vec2 cols=st*vec2(12.,16.);
  vec2 screen=fwidth(cols);
  float slub=thread.g-.5;
  float dye=texture2D(uDetailPlate,at*vec2(2.5,1.6)).r;
  tint*=.86+.26*dye+.22*slub;
  // The raised lip toward the warp catches light above the darker seam.
  float x=fract(cols.x+.5)-.5;
  float seam=1.-smoothstep(.004,.012+.38*screen.x,abs(x));
  float gloss=1.-smoothstep(.002,.016+.37*screen.x,abs(x-.026));
  float stitches=smoothstep(.3,.62,fract(cols.y*2.35));
  float local=1.-smoothstep(.08,.44,screen.x);
  float border=abs(1.-st.y);
  float band=smoothstep(.844,.865,st.y)*(1.-smoothstep(.965,.986,st.y));
  float lozenge=abs(st.y-.911)+abs(x)*.111;
  float filigree=band*(1.-smoothstep(.22,.55,screen.x));
  float tile=filigree*(1.-smoothstep(.023,.036,lozenge));
  tint=mix(tint,vec3(.148,.025,.048),tile);
  tint+=vec3(.71,.34,.066)*(1.-smoothstep(.007,.014,lozenge))*filigree;
  float top=abs(border-.037);
  float hem=1.-smoothstep(.004,.01+.027*screen.y,top);
  float wax=hem*(.45+.55*step(.39,fract(cols.x*6.)));
  tint+=vec3(.71,.44,.171)*wax*local;
  tint*=1.-seam*.44*local;
  tint+=vec3(.19,.102,.052)*gloss*local*(.26+.74*stitches);
  cavity*=1.-local*(.136*seam+.072*(1.-abs(x)*2.));
  trans*=1.-local*(.36*seam+.29*hem);
  // Soft shadows along the pieced sun's curved cut.
  float radius=length(q*vec2(1.,.78));
  float line=abs(radius-.208);
  tint+=vec3(.37,.206,.054)*(1.-smoothstep(.002,.005,line));
  if(st.y>.27 && st.y<.824){
    vec3 ink=vec3(0.);
    float mask=keeperPrint(st,vBolt.z,slub,.0,ink)*smoothstep(.19,.419,thread.g);
    tint=mix(tint,ink,mask*(.748+.18*dye));
    trans*=1.-.39*mask;
  }
}
#endif
`;
