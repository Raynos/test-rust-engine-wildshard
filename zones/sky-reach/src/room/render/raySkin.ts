/** Bend the wing along its span. Integrating the tangent keeps the
 * leading edge at full length even when the tips meet above the back.
 * The trailing edge and the two tail ribbons lag behind the stroke. */
export const RAY_SKIN = /* glsl */ `
#ifdef BELLWING
uniform float uFinBeat;
vec2 rayTangent(float u, float beat) {
  float launch = smoothstep(0.,.36,u);
  float phi = launch*(.075+.69*sin(beat-u*1.65)) + u*u*(.12+.52*sin(beat-2.47));
  return vec2(cos(phi),sin(phi));
}
void swim(inout vec3 p, inout vec3 n) {
  float x=abs(p.x);
  if(x>1.085) {
    float span=x-1.085;
    float u=span/6.605;
    float beat=uFinBeat + p.z*.21;
    vec2 t=rayTangent(u,beat);
    vec2 m=vec2(1.,0.)+4.*rayTangent(u*.25,beat)+2.*rayTangent(u*.5,beat)
          +4.*rayTangent(.75*u,beat)+t;
    float s=sign(p.x);
    vec2 xy=vec2(1.085,0.)+m*(span/12.)+vec2(-t.y,t.x)*p.y;
    p.xy=vec2(xy.x*s,xy.y);
    n.xy=mat2(t.x,t.y*s,-t.y*s,t.x)*n.xy;
    // Chord-wise camber follows the motion of the tip.
    n.z-=.21*span*n.y*u*cos(beat-1.35*u)*.41;
  }
  if(p.z < -2.38 && x<1.08) {
    float root=-p.z-2.38;
    float q=min(root/6.7,1.);
    float phase=uFinBeat*1.56-root*.84;
    p.y+=q*(.83*sin(phase)-.32);
    p.x+=q*(.72*cos(phase*.81)+.32*sin(phase*1.23));
    n.z+=q*(n.y*.69*cos(phase)-n.x*.48*sin(phase*.81));
  }
}
#endif
`;
