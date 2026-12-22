// The far country: the ranges round the valley as the backdrop ring draws them (src/world/terrain.ts), and their
// paint (docs/REMASTER-ZONE.md, thing 6; the graphics bible 5.1).
// The shape is the zone's own height function (layout.ts baseHeight) out to the horizon, with crags on the crests
// here (farCrag): the ring is a real mesh that takes the sun on its faces. Its paint is quiet: meadow and fir on the
// foothills, tawny pasture above, grey-brown rock where the face is steep or high, snow in tongues down the gullies,
// each place shut in by its neighbours darker (aSky, the openness the ring measures). The air does the layering
// (applyHaze): each ridge bluer than the one before.

import { ridged, smoothstep } from '../core/math.ts';

/**
 * Crags on the high crests of the far ranges, metres added to the height (0 below 220 m, so the foothills and the
 * fir belts on them stand where the far trees are planted). A ridged noise whose crests gather on the crests, and no
 * finer than about two of the ring's cells out there (the bible 5.3: relief under two cells is aliasing).
 */
export function farCrag(x: number, z: number, y: number): number {
  const k = smoothstep(220, 480, y);
  if (k <= 0) return 0;
  const a = ridged(x * 0.0042 + 3.1, z * 0.0042 - 1.7, 3, 91);
  return k * (a - 0.5) * 64;
}

/** The far country's paint on the one light (src/gfx/light.ts). */
export function rangesFrag(common: string, light: string): string {
  return /* glsl */ `
${common}
${light}
varying vec3 vWorld;
varying vec3 vNormal;
varying float vForest;
varying float vGully;
varying float vSky;
// the noise at the level whose texel is about a pixel's ground here, so a far face does not shimmer
vec4 nAt(vec2 p, float k, float d) { return textureLod(uNoiseTex, p * k, max(log2(d / 300.0 * k * 256.0), 0.0)); }
void main() {
  vec3 N = normalize(vNormal);
  float d = length(vWorld - uCamPos);
  vec2 xz = vWorld.xz;
  float y = vWorld.y;
  float nBig = nAt(xz, 0.0009, d).r;
  float nMid = nAt(xz, 0.0047, d).g;
  float nFine = nAt(xz, 0.019, d).b;
  float fold = vGully - 0.42;
  // meadow and pasture: quiet greens, a spur lighter than the gully beside it, tawny high up
  vec3 grass = mix(hex(62., 92., 44.), hex(100., 124., 58.), smoothstep(0.2, 0.8, nBig * 0.45 + nMid * 0.35 + 0.1 - fold * 0.5));
  grass = mix(grass, hex(128., 124., 78.), smoothstep(230., 330., y + (nMid - 0.5) * 80.));
  float ripe = nAt(xz + 0.37 / 0.0013, 0.0013, d).b;
  grass = mix(grass, hex(146., 138., 82.), smoothstep(0.55, 0.75, ripe + (nBig - 0.5) * 0.3) * 0.35 * (1.0 - smoothstep(190., 230., y)));
  // a fir stand: a dark band with a ragged top
  float rag = nAt(xz + 0.2 / 0.0127, 0.0127, d).r;
  float forest = smoothstep(0.3, 0.42, vForest + (rag - 0.5) * 0.4);
  vec3 col = mix(grass, hex(26., 46., 36.), forest);
  // rock where the face is steep or high: grey-brown in beds that dip, scree paler under it
  float steep = 1.0 - N.y;
  float rockW = max(smoothstep(0.36, 0.48, steep + (nMid - 0.5) * 0.16), smoothstep(320., 380., y + (nBig - 0.5) * 120.));
  float bed = fract((y + dot(xz, vec2(0.08, 0.05))) / 23.0 + (nFine - 0.5) * 0.3);
  vec3 rock = mix(hex(84., 78., 72.), hex(128., 120., 110.), smoothstep(0.2, 0.75, nMid * 0.6 + nFine * 0.4 - fold * 0.4));
  rock *= 1.0 - 0.14 * smoothstep(0.75, 0.95, bed);
  rock = mix(rock, hex(122., 102., 78.), smoothstep(0.6, 0.85, nBig + nFine * 0.3) * 0.3);
  float scree = smoothstep(0.24, 0.34, steep) * (1.0 - rockW) * smoothstep(260., 320., y) * (1.0 - forest);
  col = mix(col, hex(132., 126., 116.), scree * 0.7);
  col = mix(col, rock, rockW * (1.0 - forest * 0.6));
  // the snow lies lower in a gully than on the spur beside it, tongues of it down the flanks; on the steepest faces
  // the rock shows through
  float snowLine = 372. + (nBig - 0.5) * 110. - vGully * 170.;
  // (and high up it still slides off the steepest faces, so a summit is snow on its shoulders and rock in its walls)
  float snowW = smoothstep(-10., 20., y - snowLine + (nFine - 0.5) * 40.) * smoothstep(0.4 - vGully * 0.16, 0.58 - vGully * 0.16, N.y + (nFine - 0.5) * 0.2);
  snowW = max(snowW, smoothstep(90., 140., y - snowLine) * smoothstep(0.34, 0.5, N.y + (nFine - 0.5) * 0.25));
  col = mix(col, mix(hex(214., 222., 236.), hex(240., 243., 248.), smoothstep(0.3, 0.8, 1.02 - vGully + (nMid - 0.5) * 0.2)), snowW);
  Surface s = surface(col, N);
  s.shadow = cloudShadow(vWorld);
  // shut in by its neighbours: a gully's bed, the foot of a face
  s.ao = clamp(vSky, 0.45, 1.0) * (1.0 - forest * 0.3);
  s.rough = mix(0.9, 0.6, snowW);
  gl_FragColor = vec4(applyHaze(lightSurface(s, vWorld), vWorld), 1.0);
}`;
}
