// One wave front travels in world space at 3 m/s. Local motion is layered
// over it according to a plant's stiffness and the length of each tip.
export const BREEZE = /* glsl */ `
  float phBreeze(vec2 p) {
    float s = uTime * 0.87 - dot(p, uWind.xy) * 0.29;
    float across = dot(p, vec2(-uWind.y, uWind.x));
    return 0.36 + 0.54*sin(s + 0.43*sin(across*0.28)) + 0.24*sin(s*1.85 + across*0.24);
  }`;
