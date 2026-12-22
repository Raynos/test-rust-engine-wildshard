/** The embroidery, seams and reeds all bend on a common spine. A moving
 * wave of tangent angles lets the tail sweep a wide arc without stretching
 * the painted paper. +Z is the nose. */
export const CARP_SKIN=/*glsl*/`
#ifdef CARP
vec2 carpTangent(float z, float beat) {
  float a=smoothstep(1.1,8.6,z);
  float wave=beat-.87*z;
  float turn=.16*sin(beat-1.05)+(.08+.99*a)*sin(wave)+a*.175*cos(wave*1.45+2.);
  return vec2(sin(turn),cos(turn));
}
void paperSwim(inout vec3 p,inout vec3 n) {
  float beat=uTime*2.15;
  #ifdef USE_INSTANCING
    beat+=length(instanceMatrix[0].xyz)*8.24;
  #endif
  float gill=1.8;
  float d=gill-p.z;
  float side=abs(p.x), signX=sign(p.x);
  // The trailing tip lags the leading ray of each pectoral.
  float lobe=max(0.,side-1.22);
  if(lobe>0.) {
    float phase=beat*.72-.51*lobe+p.z*.323;
    float a=(.25*sin(phase)+.082*sin(phase*2.))*(.58+smoothstep(0.,3.,lobe));
    vec2 cs=vec2(cos(a),sin(a)*signX);
    mat2 fluke=mat2(cs.x,cs.y,-cs.y,cs.x);
    vec2 root=vec2(signX*1.22,-.51);
    p.xy=root+fluke*(p.xy-root);
    n.xy=fluke*n.xy;
  }
  float s=max(0.,d);
  vec2 t=carpTangent(s,beat);
  vec2 path=carpTangent(0.,beat)+t+
    4.*(carpTangent(s*.1666667,beat)+carpTangent(s*.5,beat)+carpTangent(s*.8333333,beat))+
    2.*(carpTangent(s*.3333333,beat)+carpTangent(s*.6666667,beat));
  mat2 twist=mat2(t.y,-t.x,t.x,t.y);
  float flutter=smoothstep(2.9,10.,s);
  p.y+=.36*flutter*sin(beat*.83-d*.735);
  n.z-=.26*flutter*n.y*cos(beat*.83-d*.735);
  p.xz=vec2(0.,gill)+vec2(t.y,-t.x)*p.x-path*(d/18.);
  n.xz=twist*n.xz;
}
#endif
`;
