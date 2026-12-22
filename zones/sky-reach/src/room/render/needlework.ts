/** Selvedge, satin stitch and inlaid silk. The parameters run from
 * seam to seam on the garment regardless of pose or level of detail.
 * Distances are in units of cloth length. Fade finer thread at a distance. */
export const NEEDLEWORK = /* glsl */ `
float stitch(float sdf,float band,float aa){
  return 1.-smoothstep(band-aa,band+aa,abs(sdf));
}
float needlework(inout vec3 dye,float cut,vec2 uv,vec4 yarn){
  bool ribbon=cut==29.;
  float t=uv.y;
  float x=abs(uv.x-.5);
  float ratio=ribbon?.167:1.;
  vec2 scale=fwidth(uv)*vec2(ratio,1.);
  float aa=max(.00048,.57*max(scale.x,scale.y));
  float fine=1.-smoothstep(.002,.011,aa);
  float body=1.-smoothstep(.018,.055,aa);
  float seam=min((.50-x)*ratio,1.-t);
  float gilded=0.;
  float border=ribbon?.005:.013;
  float threads=1.-smoothstep(border-aa,border+aa,seam);
  float piping=stitch(seam,ribbon?.002:.004,aa);
  float inner=stitch(seam-border*2.25,.00185,aa);
  vec3 metal=vec3(.96,.54,.172);
  vec3 lit=vec3(1.,.792,.423);
  vec3 dark=vec3(.048,.017,.043);
  vec3 teal=vec3(.04,.356,.387);
  vec3 ink=dye;
  if(ribbon) {
    // A kite, its long trailing line and two banks of upward strokes.
    float zig=t-.86+x*.121;
    float hem=stitch(zig,.018,aa)+stitch(zig+.046,.003,aa)*fine;
    float gem=abs(t-.719)*.68+x*ratio;
    float wire=stitch(gem-.035,.0045,aa);
    float diamond=1.-smoothstep(.018-aa,.018+aa,gem);
    float tail=stitch(x*ratio,.0017,aa)*(1.-smoothstep(.664,.679,t))*smoothstep(.38,.615,t);
    float star=stitch(abs(t-.578)*.56+x*.167,.010,aa);
    gilded=clamp(hem+wire+star+diamond+tail*fine,0.,1.);
    ink=mix(ink,ink*.55+.45*dark,1.-smoothstep(.021,.027,abs(zig-.009)));
    ink=mix(ink,teal,1.-smoothstep(.031-aa,.031+aa,gem));
    ink=mix(ink,mix(metal,lit,clamp(wire+diamond,0.,1.)),gilded);
    ink=mix(ink,metal,.76*stitch(t-.943,.009,aa));
  } else if(cut==30.) {
    // The old wardens' insignia. A rising sun between swept brass
    // feathers with the four colours of the road caught in the centre.
    vec2 sun=vec2(x,t-.415);
    float radial=length(sun);
    float coin=1.-smoothstep(.089-aa,.089+aa,radial);
    float seal=stitch(radial-.100,.006,aa)+stitch(radial-.118,.0028,aa)*fine;
    float crown=abs(t-.409)*.54+x;
    float jewel=1.-smoothstep(.056-aa,.056+aa,crown);
    float pin=stitch(crown-.044,.0075,aa);
    float u=clamp((x-.074)/.338,0.,1.);
    float fan=(t-.385+.196*u*u)/(.21-.074*u);
    float blades=fract(fan*4.);
    float span=smoothstep(.062,.121,x)*(1.-smoothstep(.82,.89,u+.31*fan));
    float feather=span*(1.-smoothstep(.429-aa*12.,.429+aa*12.,abs(blades-.5)));
    float wings=feather*smoothstep(-.016,.016,fan)*(1.-smoothstep(.974,1.02,fan));
    float keel=stitch(abs(t-.595)*.68+1.51*x-.069,.007,aa);
    float rule=stitch(x,.0028,aa)*smoothstep(.686,.72,t)*(1.-smoothstep(.75,.79,t));
    float tip=t-.885+x*.22;
    float braid=stitch(tip,.013,aa)+stitch(tip+.043,.003,aa)*fine;
    float stars=abs(fract(x*10.+.5)-.5)*.1+abs(tip-.062);
    float clasp=1.-smoothstep(.026-aa,.026+aa,stars);
    ink=mix(ink,teal,.53*coin+.57*clasp);
    ink=mix(ink,mix(metal,lit,.2+.68*blades),wings);
    ink=mix(ink,mix(metal,lit,jewel),clamp(braid+seal+keel+rule*fine+jewel,0.,1.));
    ink=mix(ink,teal,1.-smoothstep(.026-aa,.026+aa,crown));
    ink=mix(ink,lit,clamp(stitch(stars-.028,.004,aa)+pin,0.,1.));
    gilded=clamp(keel+wings+seal+braid+pin,0.,1.);
  } else {
    // Maren's hand-pieced robe. Diamond blocks are cut in half,
    // reversed and sewn around the ochre star on a blue ground.
    vec2 p=vec2((uv.x-.5)*8.,(t-.47)*6.);
    vec2 cell=floor(p),q=fract(p);
    float roll=mod(dot(cell,vec2(3.,5.)),7.);
    vec3 a=roll<2.?teal:roll<4.?vec3(.32,.079,.105):vec3(.64,.19,.094);
    if(mod(cell.x+cell.y,2.)<.5)q.x=1.-q.x;
    float edge=min(min(q.x,1.-q.x),min(q.y,1.-q.y));
    float bias=abs(q.x-q.y);
    float star=abs(q.x-.5)+abs(q.y-.5);
    vec3 tile=mix(a,roll<3.?vec3(.092,.19,.256):dye,smoothstep(-aa*6.,aa*6.,q.x-q.y));
    tile=mix(tile,lit,.77*stitch(star-.34,.028,aa*7.));
    tile=mix(tile,metal,.76*(1.-smoothstep(.121-aa*6.,.121+aa*6.,star)));
    ink=mix(dye*.77,tile,1.-smoothstep(.011,.037,aa));
    ink*=1.-fine*(.29*stitch(edge,.023,aa*6.)+.14*stitch(bias,.028,aa*6.));
    gilded=stitch(min(1.-t,.5-x)-.069,.016,aa);
    ink=mix(ink,metal,gilded);
  }
  vec3 band=mix(dark,metal,piping);
  ink=mix(ink,band,threads);
  ink=mix(ink,lit,.74*inner*fine);
  float sheen=clamp(gilded+piping+inner*fine,0.,1.);
  dye=mix(dye,ink*(.94+.15*yarn.r),body);
  return sheen*body;
}
`;
