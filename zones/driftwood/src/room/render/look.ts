// The V2 look, in one place (bible §1.8b). Every new look term is a named GLSL string spliced
// into the shared chunks (toon.ts) and the other hand-written materials. Under `?look=old`
// each splice is the empty string (or the old text), so the old path compiles as it was.

import { PLACES } from '../world/layout.ts';

/** false under `?look=old`: the picture as it was before the remaster */
export const LOOK_NEW: boolean = !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('look') === 'old');
if (typeof document !== 'undefined') document.documentElement.dataset.look = LOOK_NEW ? 'new' : 'old';

/** a splice: the GLSL under the new look, `old` (default nothing) under `?look=old` */
export const lk = (glsl: string, old = ''): string => (LOOK_NEW ? glsl : old);

// ---- §10.5 the bloom mark. The scene target's alpha is 1 - mark: a cleared pixel and every
// opaque or blended material leave it unmarked by default, so only what writes a low alpha
// (an emitter) reaches the bloom's prefilter. Law 9: emitters are lamps, not neon.

/** after gl_FragColor in an opaque lit material: `glow` is the light it gives off itself */
export const MARK_GLOW = (glow: string): string => lk(/* glsl */ `
  gl_FragColor.a = 1.0 - smoothstep(0.05, 0.6, max(${glow}.r, max(${glow}.g, ${glow}.b)));`);

// ---- §2.8 lamp pools: the baked lamp map (lampMap.ts) read as irradiance. Left half of the
// texture is the surface, right half the Dry Deep; alpha is the floor the pool was baked on.

export const LAMP_PARS = (ceilY: number, span: number, n: number, y0Upper: number, y0Lower: number, ySpan: number): string => lk(/* glsl */ `
uniform sampler2D uLampMap;
uniform float uLampK;
/** how lit by lamps this point of the Deep is, 0..1 (0 on the surface): the ground between pools falls back by it */
float lampLit = 1.0;
/** the baked pool's own strength at this point of the Deep (0 on the surface): where lamps flood, the sea's net of light gives way */
float lampFlood = 0.0;
/** baked lamp irradiance at a world point with a world normal's y */
vec3 lampPool(vec3 wp, float ny) {
  float deep = step(wp.y, ${(ceilY - 0.5).toFixed(1)});
  vec2 uv = clamp((wp.xz + ${(span / 2).toFixed(1)}) / ${span.toFixed(1)}, ${(0.5 / n).toFixed(6)}, ${(1 - 0.5 / n).toFixed(6)});
  vec4 lm = texture2D(uLampMap, vec2((uv.x + deep) * 0.5, uv.y));
  vec3 e = lm.rgb * 2.0;
  e /= max(1.0 - 0.25 * e, vec3(0.05));
  float dy = wp.y - (mix(${y0Upper.toFixed(1)}, ${y0Lower.toFixed(1)}, deep) + lm.a * ${ySpan.toFixed(1)});
  float near = 1.0 / (dy * dy * 0.012 + 1.0);
  // the map has no roofs: a face that looks up from above the lamp (a roof, a cap) is not lit by it
  float above = max(dy - 2.5, 0.0);
  near /= 1.0 + above * above * 0.2 * smoothstep(0.0, 0.7, ny);
  float facing = mix(0.4, 1.0, smoothstep(-0.7, 0.7, ny));
  // by day the sun washes a lamp out; the Dry Deep never sees the sun
  // (and there a lantern is the answer to the sea's blue, so its pool is pushed and drawn: a lit disc with an
  // edge, brighter inside than the glow round it)
  float pk = max(e.r, max(e.g, e.b));
  e *= mix(1.0, 0.75 + 0.85 * smoothstep(0.3, 0.36, pk), deep);
  lampLit = mix(1.0, smoothstep(0.06, 0.34, pk * near), deep);
  lampFlood = deep * pk * near;
  return e * (near * facing * mix(uLampK, 1.7, deep));
}`);
/** in the lit sum, after the carried lamp */
export const LAMP_READ = lk(/* glsl */ `
  vec3 tLamp = lampPool(vWPos, tNw.y);
  #ifndef TOON_LIFT
  // a value drop between pools (critic r4 F2): what no lamp reaches in the Deep keeps the sea's blue a step down
  tCol *= mix(0.62, 1.0, lampLit);
  #else
  // a figure in the Deep's coloured pools is lit by a quarter of their colour only: under the full of it skin and hair of one hue ran together
  tLamp = mix(tLamp, vec3(dot(tLamp, vec3(0.35, 0.45, 0.2))), 0.78 * step(vWPos.y, CEIL_Y - 0.5));
  #endif
  // on the Deep's blue stone a warm lamp would turn grey: there (and only on what is blue) a pool keeps more of its own hue
  float tBlue = clamp((diffuseColor.b - max(diffuseColor.r, diffuseColor.g)) * 5.0, 0.0, 1.0) * step(vWPos.y, CEIL_Y - 0.5);
  tCol += mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.35, 0.45, 0.2)) * 1.15), 0.6 * tBlue) * tLamp;`);

/** §4.10: an emitter is a lamp, not neon: its own light is bounded at a peak of 3 (a lantern reads about 3 : 2 : 1) */
export const GLOW_BOUND = lk(/* glsl */ `
  tGlow *= min(1.0, 3.0 / max(max(tGlow.r, max(tGlow.g, tGlow.b)), 1e-3));`);

/** What gives light, drawn: everything but a figure (its eyes and lamps are small and its own), (a hearth's mouth, a door of light, the glass of a lantern): the lit part of every
 *  channel of such a colour is 1, so from a stride away it was a blank white box. Within a stone's throw it is painted in its
 *  own hue instead, three tones with clean edges, rising slowly: rich where it turns from the eye, hot at the heart. */
export const GLOW_PAINT = lk(/* glsl */ `
  #ifndef TOON_LIFT
  float gK = max(tEm.r, max(tEm.g, tEm.b));
  if (gK > 0.3) { // (a pale stone painted a shade over white is not a lamp)
    float gNear = smoothstep(0.3, 0.45, gK) * (1.0 - smoothstep(26.0, 60.0, length(cameraPosition - vWPos)));
    // (a deep blue gives off no light a lens can show: it is lifted to sky and lilac)
    vec3 gHue = pow(tEm / gK, vec3(0.8)); gHue = max(gHue, gHue.b * vec3(0.4, 0.47, 1.0));
    // (by the three planes of the world, softly between them: by the face's own line a curved cap came out in stripes)
    vec3 gB = pow(abs(tNw), vec3(4.0)); gB /= gB.x + gB.y + gB.z;
    vec2 gUp = vec2(0.0, -uTime * 0.03), gX = vWPos.zy * vec2(0.17, 0.105) + gUp, gZ = vWPos.xy * vec2(0.17, 0.105) + gUp + 0.31, gY = vWPos.xz * 0.15 + uTime * 0.006;
    vec2 gN = texture2D(uNoiseTex, gX).rg * gB.x + texture2D(uNoiseTex, gY).rg * gB.y + texture2D(uNoiseTex, gZ).rg * gB.z;
    float gV = gN.r + 0.35 * (gN.g - 0.5) - 0.34 * smoothstep(0.35, 0.95, 1.0 - abs(dot(tNw, tV)));
    float gA = fwidth(gV) + 0.012;
    vec3 gC = mix(gHue * mix(vec3(0.62), vec3(1.0), gHue) * 0.95, gHue * 1.25 + 0.05, smoothstep(0.4 - gA, 0.4 + gA, gV));
    gC = mix(gC, mix(gHue, vec3(1.0), 0.5) * 1.5, smoothstep(0.56 - gA, 0.56 + gA, gV));
    gC *= min(1.15, 0.72 + 0.35 * gK);
    tCol *= 1.0 - gNear;
    tGlow = mix(tGlow, gC, gNear);
  }
  #endif`);

// ---- §3.2 one haze, read by every solid, the sea, the clouds and the far isles. The first strides
// stay clear (the cel look keeps its colour to the middle distance), the air thins with height
// (scale 140 m, integrated along the ray, so a peak stands clearer than its foot), and it is capped
// under 1 so far land keeps a little of itself. Its colour is the sky's own horizon (sky.ts).
/** §6.6: the net of light on a bed under the sea is drawn, not blurred: bright lines with a soft glow round them. */
export const CAUSTIC_NET = /* glsl */ `
    tC = smoothstep(0.5, 0.68, tC) * 0.7 + tC * 0.3;`;

/** §6.5: foliage breaks the light step into dabs: clumps of leaf catch the sun past the edge and fall into
 *  shade before it, so a crown's terminator is leafy, not a ruled line. Defined by leaf materials only. */
export const LEAF_PARS = /* glsl */ `
#define TOON_DAB ((texture2D(uNoiseTex, vWPos.xz * 0.37 + vWPos.y * vec2(0.29, 0.33)).r - 0.5) * 0.9)`;
/** Plants built with chosen normals (veg.ts) keep them on both faces of a leaf. */
export const LEAF_NORMAL = /* glsl */ `
  normal *= faceDirection;`;

/** §6.4: wind by height squared, in world metres, the same way for every plant whichever way it was turned:
 *  a slow gust front and a quick flutter. `wind` is metres of sway per metre of height squared. `tread` lays
 *  blades down before the lens and round the hero and the foes near him (uTread), so a fight reads; `duck`
 *  drops a whole clump out of the line from the lens to the hero. */
export const WIND_PARS = /* glsl */ `
uniform vec4 uTread[6];`;
export const windGlsl = (wind: number, tread: boolean, duck: boolean): string => /* glsl */ `{
          vec3 ip = vec3(0.0); vec3 iy = vec3(0.0, 1.0, 0.0); mat3 im = mat3(1.0);
          #ifdef USE_INSTANCING
            ip = instanceMatrix[3].xyz; iy = instanceMatrix[1].xyz; im = mat3(instanceMatrix);
          #endif
          float sc = length(iy);
          ${tread ? /* glsl */ `vec3 cd = cameraPosition - ip;
          float lie = smoothstep(0.9, 3.4, length(cd.xz) + max(0.0, cd.y - 2.0) * 0.6);
          for (int i = 0; i < 6; i++) lie = min(lie, 0.22 + 0.78 * smoothstep(uTread[i].z * 0.55, uTread[i].z, length(ip.xz - uTread[i].xy) + abs(ip.y - uTread[i].w) * 0.5));
          transformed.y *= lie;` : ''}
          ${duck ? /* glsl */ `// §9.4: a clump that stands between the lens and the hero drops whole into its root; foliage is never dithered
          vec3 dh = vec3(uTread[0].x, uTread[0].w + 1.0, uTread[0].y) - cameraPosition;
          float dl = length(dh);
          vec3 dp = ip + vec3(0.0, 0.5 * sc, 0.0) - cameraPosition;
          float da = dot(dp, dh / dl);
          transformed *= (da > 0.0 && da < dl - 0.5) ? smoothstep(0.35 + 0.45 * sc, 0.8 + 0.7 * sc, length(dp - dh / dl * da)) : 1.0;
          // and one the lens has come up against folds away, whichever side of the hero it stands: a leaf never fills the frame
          transformed *= smoothstep(1.0 + 0.7 * sc, 1.8 + 1.4 * sc, length(ip + iy * clamp(dot(cameraPosition - ip, iy) / (sc * sc), 0.0, 1.5) - cameraPosition));
          // nor does grass that hangs from a brow hang across the hero standing under it
          float ov = ip.y - uTread[0].w;
          transformed *= 1.0 - smoothstep(0.5, 0.9, ov) * (1.0 - smoothstep(3.2, 4.0, ov)) * (1.0 - smoothstep(0.7 + 0.5 * sc, 1.2 + 0.9 * sc, length(ip.xz - uTread[0].xy)));` : ''}
          float h = max(transformed.y, 0.0) * sc;
          float ph = ip.x * 0.13 + ip.z * 0.17;
          float gust = sin(uTime * 1.3 + ph) * 0.6 + sin(uTime * 2.9 + ph * 1.7) * 0.4;
          float flutter = sin(uTime * 7.0 + (ip.x + position.x) * 2.1 + (ip.z + position.z) * 1.7) * 0.12;
          float amt = ${wind.toFixed(4)} * h * h;
          vec3 push = vec3((gust + flutter) * amt * 0.8, 0.0, -(gust * 0.6 + flutter) * amt * 0.5);
          transformed += (push * im) / (sc * sc);
        }`;

/** §3.2 aerial perspective for the far isles (sky.ts, `toonMaterial({ far: true })`). At one to two kilometres
 *  the one haze took them to nine tenths of the horizon's own colour: pale ghosts with no body, lost against
 *  a white cloud. Far land keeps a body: its own colours go most of the way to blue (their light and shade
 *  kept), the air takes a third of it at the peak and seven tenths at the waterline, where sea mist lies, and
 *  that air is the horizon a step bluer. So an isle stands as a blue silhouette on the sky band, darker at
 *  its top than at its foot, with its lit and shaded sides still showing. */
export const FAR_BODY = lk(/* glsl */ `
  #ifdef TOON_FAR
  // (under a low gold sun the body is dusk violet and darker: a silhouette against the bright band)
  float farDusk = smoothstep(0.25, 0.45, uSunColor.r - uSunColor.b);
  col = mix(col, vec3(dot(col, vec3(0.3, 0.5, 0.2))) * mix(vec3(0.52, 0.8, 1.2), vec3(0.4, 0.3, 0.62), farDusk), 0.72 + 0.2 * farDusk);
  hf = min(hf, mix(0.3, 0.72, exp(-max(wpos.y, 0.0) / 45.0)));
  fogC *= vec3(0.72, 0.86, 1.0);
  #endif`);

// ---- §2.6 the Dry Deep (toon.ts splices; each is the old line under `?look=old`)
/** which haze a fragment reads: the Dry Deep keeps its own close air; the surface reads the one haze (§3.2) */
export const HAZE_PICK = lk(/* glsl */ `float hf = (cameraPosition.y < CEIL_Y || wpos.y < CEIL_Y) ? 1.0 - exp(-airDist * uFogDensity) : hazeAmount(airDist, cameraPosition.y, wpos.y, 0.9);`,
  /* glsl */ `float hf = 1.0 - exp(-airDist * uFogDensity);`);
/** the Deep's air: teal where the eye looks across and up at the sea standing round it, violet below the eye */
export const DEEP_AIR = lk(/* glsl */ `
  if (cameraPosition.y < CEIL_Y) fogC = mix(uFogColor * vec3(0.88, 0.58, 1.08), uFogColor, smoothstep(-45.0, 12.0, wpos.y - cameraPosition.y));`);
/** the net of light on the Deep's floor is drawn, like the sea bed's (CAUSTIC_NET) */
export const DEEP_NET = lk(/* glsl */ `
    // the banded net is gone from the floor: DEEP_CAUSTIC lays the baked one in its place
    cDeep = 0.0;`);
/** §6.6 the net of light water throws on what lies under it, read from the baked caustic (causticTex.ts):
 *  x a fine net (about six cells a tile of `p`), y a second net, larger and turned, that crosses it. Both
 *  drift and breathe. Far off the texture's mips melt the net into an even glow, so it recedes by itself. */
export const DEEP_CAUSTIC_PARS = lk(/* glsl */ `
uniform sampler2D uCausticTex;
vec2 lightNet(vec2 p, float t) {
  vec2 w = 0.028 * vec2(sin(p.y * 6.2832 + t * 0.8), cos(p.x * 6.2832 - t * 0.63));
  float a = texture2D(uCausticTex, p + w + t * vec2(0.012, 0.007)).r;
  vec2 q = vec2(p.x * 0.8 + p.y * 0.6, p.y * 0.8 - p.x * 0.6) * 0.57;
  float b = texture2D(uCausticTex, q - w * 0.7 - t * vec2(0.008, -0.011)).r;
  return vec2(a, b);
}`);
/** In the Deep the net is the floor's material: a fine sparkling net with a larger one through it, lines
 *  thin, brightest where the two cross and at the caustic's own knots, strong in places and nearly gone in
 *  others. Only on what faces up (gone past about 35 degrees of slope), not in cast shade (so a pillar's
 *  shadow is a shape on the floor, a step darker), and it gives way where lamps flood the ground. No draw. */
const netAt = (id: string, k0 = 0.75, k1 = 1.25): string => { const q = PLACES.find((v) => v.id === id)!; return `smoothstep(${(q.r * k0).toFixed(1)}, ${(q.r * k1).toFixed(1)}, length(vWPos.xz - vec2(${q.x.toFixed(1)}, ${q.z.toFixed(1)})))`; };
/** how much of the net a place takes: half of it on the Throne's arena, where the boss is fought under the open vault;
 *  none on the Shell Dunes, whose pale sand is read by its wind ridges (lane T2's tiles), on Lanternroot's hill, which
 *  is lit by its lanterns, nor at the Forge, lit from below; a sparkle elsewhere. (V3: in each place's own warm light
 *  the whole net read as webs laid on the ground) */
const NET_PLACE = `float cPl = 0.26;
    cPl = mix(0.3, cPl, ${netAt('falls')});
    cPl = mix(0.0, cPl, ${netAt('forge')});
    cPl = mix(0.0, cPl, ${netAt('dunes')});
    cPl = mix(0.0, cPl, ${netAt('lanternroot', 1.0, 1.5)});
    cPl = mix(0.5, cPl, ${netAt('throne')});`;
export const DEEP_CAUSTIC = lk(/* glsl */ `
  #ifndef TOON_NO_WATER
  if (deepAir > 0.5 && tNw.y > 0.72) {
    // a bank is a bank first: the net is gone by about 30 degrees of slope, and sooner on the side turned from the light
    float cUp = smoothstep(0.84, 0.95, tNw.y) * smoothstep(0.62, 0.84, tNdl);
    vec2 cn = lightNet((vWPos.xz + vWPos.y * vec2(0.31, 0.17)) / 4.4, uTime * 0.55);
    float cA = smoothstep(0.14, 0.4, cn.x), cB = smoothstep(0.16, 0.44, cn.y);
    float cKnot = smoothstep(0.5, 0.9, cn.x) + smoothstep(0.55, 0.95, cn.y) * 0.6 + cA * cB;
    float cVar = texture2D(uNoiseTex, vWPos.xz * 0.0075 + vec2(uTime * 0.0015, 0.0)).g;
    float cSh = clamp((tShadow - (1.0 - uShadowK)) / max(uShadowK, 0.01), 0.0, 1.0);
    // strong in broad patches (twenty metres and more) and nearly gone between them; quieter under the lens
    // (gap list r2: "broad cells, not a fine uniform net".) The light is carried by a broad net, cells three
    // to five metres across with soft thick lines, the shape of the folds overhead; the fine net is a faint
    // sparkle that shows inside the broad one's lines and hardly between them
    vec2 cb = lightNet((vWPos.xz + vWPos.y * vec2(0.31, 0.17)) / 12.5 + 0.37, uTime * 0.3);
    float cBa = smoothstep(0.08, 0.5, cb.x), cBb = smoothstep(0.1, 0.56, cb.y);
    // and round each line lies a wide soft pool of it, so the floor is light in broad diamonds, not lined
    float cBroad = cBa * 0.46 + cBb * 0.38 + cBa * cBb * 0.5 + smoothstep(0.5, 0.92, cb.x) * 0.36 + smoothstep(0.0, 0.5, cb.x) * 0.36 + smoothstep(0.0, 0.55, cb.y) * 0.3;
    float cFine = cA * 0.3 + cB * 0.26 + cKnot * 0.42 + (cn.x + cn.y) * 0.16;
    float cK = (cBroad * 1.05 + cFine * (0.14 + 0.3 * min(cBroad, 1.0))) * (0.1 + 1.35 * smoothstep(0.34, 0.66, cVar)) * mix(0.5, 1.0, smoothstep(10.0, 45.0, length(vWPos - cameraPosition)));
    // a square flooded by its lamps (Lanternroot) has no net; a lamp or two (the Throne's dais) only thin it
    ${NET_PLACE}
    cK *= cPl * cUp * cSh * (1.0 - 0.9 * smoothstep(0.55, 1.05, lampFlood)) * uCaustics * (1.0 - uNight * 0.6);
    #ifdef TOON_GROUND
    // the net is light from above: the crease at a thing's foot (lane G, groundShade.ts) takes less of it
    cK *= gsOpen * gsOpen;
    #endif
    #ifdef TOON_NET_TILE
    // the net is the ground's: stone, paving, sand, rock. Not roofs, caps, boards, cloth or bark
    float cT = mod(vTile, 128.0);
    cK *= (cT > 7.5 && cT < 10.5) || (cT > 11.5 && cT < 15.5) ? 0.0 : 1.0;
    #endif
    tCol += (diffuseColor.rgb * 0.6 + 0.4) * mix(vec3(0.52, 0.95, 1.0), uSunColor * 1.25, 0.65) * cK;
    tCol *= 1.0 - 0.22 * (1.0 - cSh) * cUp;
  }
  #endif`);
/** Critic r6 F1: what hangs over the Deep (the islands' roots) was a flat navy cutout against the ceiling. A
 *  root has form: it is wound of thick strands, two sets that coil and cross as they wind down and round the
 *  mass, each a round strand with a lit flank, a shaded flank and the dark crevice where strands meet; moss
 *  in broad patches on the lit flanks; and the bright ceiling behind lines the
 *  silhouette. Roots only: terrainMesh.ts marks them in `aRock` (magenta, no stone share). No draw. */
export const DEEP_UNDER = lk(/* glsl */ `
  #if defined(TOON_GROUND) && !defined(TOON_NO_WATER)
  if (deepAir > 0.5 && vRock.r > 0.9 && vRock.b > 0.9 && vRock.g < 0.1) {
    // (gap list r2: "wrap the overhangs in thick interwoven root ridges".) Two layers of strands. The upper
    // ones are thick, half the surface, and one broad slow noise turns them through whole coils, so they wind
    // instead of lying as ruled bands; each is round: a body, a lit crown along its middle, a pale line on the
    // shoulder the light catches, fibres along its length. In the gaps between them the lower strands cross
    // the other way, darker, and where neither lies the crevice is near black.
    vec2 uW = texture2D(uNoiseTex, vWPos.xz * 0.0036 + 0.21).rg - 0.5;
    vec2 uNs = texture2D(uNoiseTex, vWPos.xz * 0.021 + vWPos.y * 0.008 + 0.6).gb - 0.5;
    float uA = dot(vWPos.xz, vec2(0.5, 0.24)) + vWPos.y * 0.5 + uW.x * 17.0 + uNs.x * 0.7;
    float uB = dot(vWPos.xz, vec2(-0.26, 0.56)) + vWPos.y * 0.6 + uW.y * 11.0 + uNs.y * 0.9 + 1.3;
    float uS1 = sin(uA), uS2 = sin(uB);
    float uE = clamp(fwidth(uS1) * 1.2, 0.02, 0.25), uE2 = clamp(fwidth(uS2) * 1.2, 0.02, 0.25);
    float uUp = smoothstep(-0.05 - uE, -0.05 + uE, uS1);
    float uCrown = smoothstep(0.62 - uE, 0.62 + uE, uS1);
    float uLow = smoothstep(0.0 - uE2, 0.0 + uE2, uS2) * (1.0 - uUp);
    float uEdge = uUp * (1.0 - smoothstep(0.1, 0.3, uS1)) * step(0.0, cos(uA));
    float uFib = smoothstep(0.7, 0.95, sin(mix(uB, uA, uUp) * 6.0 + uNs.x * 5.0)) * max(uUp, uLow);
    float uMoss = smoothstep(0.55, 0.62, texture2D(uNoiseTex, vWPos.xz * 0.017 + 0.4).b) * uCrown;
    vec3 uAlb = mix(diffuseColor.rgb, vec3(0.2, 0.5, 0.46), uMoss * 0.45);
    // a root is blue-violet wood, whatever the ground above it is
    tCol *= vec3(0.62, 0.66, 1.2) * mix(0.2 + 0.3 * uLow, 0.92, uUp) * (1.0 - 0.2 * uFib);
    tCol += ((uAlb * 0.7 + 0.06) * vec3(0.56, 0.7, 1.0) * (uUp * 0.3 + uCrown * 0.8) + vec3(0.36, 0.5, 0.9) * uEdge * 0.2) * (1.0 - uNight * 0.5);
    float uFr = 1.0 - max(dot(tNw, tV), 0.0);
    tCol += vec3(0.24, 0.8, 0.9) * (smoothstep(0.62, 0.8, uFr) * 0.34 + pow(uFr, 3.0) * 0.2) * (1.0 - uNight * 0.6);
  }
  #endif`);
/** §6.6 on the sea bed: the same baked net in place of the banded one: fine branching cells, a larger net
 *  through them, pinched bright where they cross */
export const SEA_NET = lk(/* glsl */ `
    {
      vec2 sn = lightNet((vWPos.xz + vWPos.y * vec2(0.13, 0.09)) / 8.5, uTime * 0.7);
      float sA = smoothstep(0.14, 0.42, sn.x), sB = smoothstep(0.16, 0.46, sn.y);
      tC = sA * 0.65 + sB * 0.5 + sA * sB * 0.7 + smoothstep(0.5, 0.9, sn.x) * 0.5 + (sn.x + sn.y) * 0.3;
    }`);
/** the cave fill on walls: the place's air from the side the sea's light comes, the light off its ground from the other */
export const DEEP_SIDE = lk(/* glsl */ `float tSd = 0.5 + 0.5 * dot(tNw.xz / max(length(tNw.xz), 1e-3), vec2(0.8, 0.6));
    tAmb += tSide * mix(uAmbGround * 0.9, mix(uFogColor, uAmbSky, 0.5) * 0.8, smoothstep(0.25, 0.75, tSd)) * (0.75 + 0.5 * caustic(vWPos.xz * 0.11 + vWPos.y * 0.21, uTime * 0.5)) * (1.0 - uNight * 0.45);`,
  /* glsl */ `tAmb += tSide * vec3(0.17, 0.32, 0.46) * (0.75 + 0.5 * caustic(vWPos.xz * 0.11 + vWPos.y * 0.21, uTime * 0.5)) * (1.0 - uNight * 0.45);`);

/** §2.6c: figures in the dark take a warm fill that grows as the sky dims (uCharLift, set by sky.ts), a little
 *  more from above. Only materials marked by toon.ts markFigure() carry the define. */
export const CHAR_LIFT = lk(/* glsl */ `
  #ifdef TOON_LIFT
    tCol += diffuseColor.rgb * uCharLift * (0.6 + 0.4 * tNw.y);
  #endif`);

export const HAZE_PARS = /* glsl */ `
float hazeAmount(float dist, float camY, float y, float cap) {
  float d = dist * dist / (dist + 160.0);
  float t = (y - camY) / 140.0;
  float k = abs(t) < 0.01 ? 1.0 : min((1.0 - exp(-t)) / t, 3.0);
  return min(1.0 - exp(-d * uFogDensity * exp(-max(camY, 0.0) / 140.0) * k), cap);
}`;

// ---- the cel core (docs/LOOK.md "Shading"; bible §10.13, §2.10, §4.1). Smooth normals come from the
// mesh (geo.ts creasedNormals, the terrain's own); these splices turn them into anime cel.

/** one hard light step, its edge about two pixels soft at any distance; TOON_WRAP moves the step round the form (leaves, cloth) */
export const CEL_RAMP = lk(/* glsl */ `
  #ifdef TOON_DAB
    tNdl += TOON_DAB;
  #endif
  float tE = clamp(fwidth(tNdl) * 1.5, 0.018, 0.1);
  float tBand = smoothstep(TOON_WRAP - tE, TOON_WRAP + tE, tNdl);
  float tLit = tBand * tShadow * (0.8 + 0.2 * smoothstep(0.05, 0.85, tNdl));`, /* glsl */ `
  float tBand = smoothstep(-0.04, 0.06, tNdl) * 0.78 + smoothstep(0.5, 0.62, tNdl) * 0.22;
  float tLit = tBand * tShadow * (0.66 + 0.34 * smoothstep(0.05, 0.95, tNdl));`);

/** shade is the sky's colour and nearly flat; what faces down takes the ground's warm bounce */
export const CEL_FILL = lk(/* glsl */ `
  vec3 tAmb = uAmbSky * (0.84 + 0.16 * tNw.y) + uAmbGround * (0.5 - 0.5 * tNw.y);`, /* glsl */ `
  vec3 tAmb = mix(uAmbGround, uAmbSky, tNw.y * 0.5 + 0.5);`);

/** the lit sum: a gradient inside each colour (warm where it faces up, cooler toward its base), and shade that keeps its chroma */
export const CEL_SUM = lk(/* glsl */ `
  vec3 tGrad = mix(vec3(0.94, 0.97, 1.05), vec3(1.04, 1.015, 0.95), tNw.y * 0.5 + 0.5);
  float tInShade = 1.0 - clamp(tLit, 0.0, 1.0);
  vec3 tAlb = mix(diffuseColor.rgb, pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.32)) * 1.16, tInShade);
  vec3 tCol = tAlb * tGrad * (tAmb + tSun * tLit);`, /* glsl */ `
  vec3 tCol = diffuseColor.rgb * (tAmb + tSun * tLit);`);

/** a coloured rim: a crisp band on the sun side of every curved edge (flat ground at a grazing angle turns no normal, so it is no edge), over a faint soft one */
export const CEL_RIM = lk(/* glsl */ `
  float tFr = 1.0 - max(dot(tNw, tV), 0.0);
  float tCurv = length(fwidth(tNw)) / max(length(fwidth(vWPos)), 1e-5);
  float tEdge = smoothstep(0.6, 0.67, tFr) * smoothstep(0.04, 0.22, tCurv) * smoothstep(-0.15, 0.2, tNdl);
  float tRim = (tEdge * 0.6 + pow(tFr, 3.0) * 0.2 * (0.25 + 0.75 * smoothstep(-0.3, 0.3, tNdl))) * TOON_RIM;
  tCol += uRimColor * tRim * (0.3 + 0.7 * tShadow) * (0.35 + 0.65 * diffuseColor.rgb);`, /* glsl */ `
  float tRim = pow(1.0 - max(dot(tNw, tV), 0.0), 3.0) * (0.25 + 0.75 * smoothstep(-0.3, 0.3, tNdl)) * TOON_RIM;
  tCol += uRimColor * tRim * (0.3 + 0.7 * tShadow) * (0.35 + 0.65 * diffuseColor.rgb);`);
