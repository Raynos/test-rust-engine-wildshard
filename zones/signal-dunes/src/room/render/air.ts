// Directional radiance at the end of a ray is shared between ground, materials and skydome.
// Dust hugs the basin. Rayleigh blue remains at altitude over the ochre front.
export const look = new URLSearchParams(globalThis.location?.search).get('look') ?? 'opal';
export const oldLight = look === 'old';

export function replaceChunk(source: string, anchor: string, next: string): string {
  const i = source.indexOf(anchor);
  if (i < 0 || source.indexOf(anchor, i + anchor.length) !== -1) {
    throw new Error('Missing or repeated shader anchor ' + anchor);
  }
  return source.slice(0, i) + next + source.slice(i + anchor.length);
}

export const AIR = /* glsl */ `
float forwardLobe(vec3 dir) {
  float c = max(0., dot(normalize(dir.xz+vec2(0.00001)), normalize(uSunDir.xz+vec2(0.00001))));
  float s = max(0., dot(dir, uSunDir));
  return c*c*c * 0.76 + 0.24 * pow(s,16.);
}
vec3 horizon(vec3 dir) {
  float s = forwardLobe(dir);
  vec3 h = mix(uSkyHorizon, uFogSunColor, s);
  return h * (1. + 0.19*s) * (1. - uWind.w * (0.1 + 0.19 * (1. - s)));
}
vec3 airColour(vec3 dir) {
  float h = max(dir.y,0.);
  vec3 rim = horizon(dir);
  float sun = max(0., dot(dir,uSunDir));
  vec3 zenith = mix(uSkyZenith, vec3(.026,.077,.168), uWind.w * 0.84);
  vec3 mid = mix(zenith, uFogColor, .68) * 1.16;
  vec3 sky = mix(zenith, mid, exp(-h*3.6));
  sky = mix(sky, rim, exp(-h * (10.5 - uWind.w*6.)));
  // Wide aureole, continuous with the sunward horizon even on a low horizon.
  return sky + smoothstep(0.,.21,h) * uFogSunColor * (pow(sun,5.)*.22 + pow(sun,38.)*.41);
}
vec3 atmoFog(vec3 col, vec3 wp) {
  vec3 v = wp - cameraPosition;
  float d = max(.0001, length(v));
  vec3 dir = v / d;
  float storm = uWind.w;
  // The division limit is 1 at the horizon. Clamping height keeps the integral well behaved
  // when looking from the air all the way down to the floor of the Sink.
  float y0 = clamp(cameraPosition.y - uFogParams.z,-30.,160.);
  float y1 = clamp(wp.y - uFogParams.z,-30.,160.);
  float dy = (y1-y0) * uFogParams.y;
  float path = exp(-y0 * uFogParams.y) * (abs(dy) < .001 ? 1.-.5*dy : (1.-exp(-dy))/dy);
  float clear = mix(12., 2.,storm);
  float depth = max(0., d-clear) * uFogParams.x * (.3 + .7 * path);
  // A thin blue veil over hot late-afternoon slopes, brighter warm silt near the floor.
  float basin = exp(-max(0., (y0+y1)*.5)*.056);
  vec3 h = horizon(dir);
  vec3 fc = mix(uFogColor, h, (.22 + .5*basin) * (.67 + .33*forwardLobe(dir)));
  fc *= 1. - storm * .58 * exp(-d * .009);
  float amount = min(uFogParams.w, 1. - exp(-depth));
  float farFade = smoothstep(360.,1390.,d);
  fc = mix(fc, h, farFade);
  amount = mix(amount, 1., farFade);
  col = mix(col, fc, amount * (1.-uUnderground));
  float cave = uUnderground * (1.-exp(-d*.022));
  return mix(col,vec3(.012,.009,.007),cave);
}
`;
