import * as THREE from 'three';

// Game-wide look selection. The original ink rendering remains available for same-camera comparisons.

export type LookName = 'ink' | 'cel';

function read(): LookName | null {
  if (typeof location === 'undefined') return null;
  const mode = new URLSearchParams(location.search).get('look');
  if (mode === 'old') return null;
  return mode === 'ink' ? 'ink' : 'cel';
}

export const LOOK: LookName | null = read();
/** The look reads the scene's depth in its post chain (the ink line). */
export const LOOK_DEPTH = LOOK !== null;
// Both painted looks use the authored wood, stone, planted roof, wake and contact detail.
export const LOOK_DEFINES = LOOK === 'cel' ? '#define LOOK_INK\n#define LOOK_CEL\n' : LOOK ? '#define LOOK_INK\n' : '';

// ---------------------------------------------------------------- surfaces
// Shared by every lit fragment shader (through glsl.ts) and by the grass, which lights per vertex.
// Needs the shared uniforms declared first.
const SURFACE = /* glsl */ `
float lkLuma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
// the sheet the book is painted on, in linear light
const vec3 LK_PAPER = vec3(0.86, 0.79, 0.64);
// how strongly the paint is laid: under 1 it sits below the paper's white, deep and saturated
const float LK_BODY = 0.7;

// What the look does to a surface colour. \`w\` comes back as how painted the land is here (the look's own wake).
vec3 lookPigment(vec3 albedo, vec3 wp, float wake, out float w) {
  float l = lkLuma(albedo);
#ifdef LOOK_CEL
  // Pigment arrives by the original world wake field. A fully woken surface carries its local colour cleanly.
  float front = wake;
  if (wake > 0.02 && wake < 0.98) front += (texture2D(uNoiseTex, wp.xz * 0.052).r - 0.5) * 0.19;
  w = smoothstep(0.14, 0.60, front);
  #ifdef ALIVE
    w = 1.0;
  #else
    // In wet foliage a cool half-tone shows between sunny tops. Keep the same material identity in full sun.
    float foliage = smoothstep(0.025, 0.16, albedo.g - max(albedo.r, albedo.b));
    albedo = mix(albedo, mix(vec3(l), albedo, 0.78) * mix(vec3(0.89, 0.79, 0.83), vec3(0.50, 0.64, 0.88), uFog.w), foliage);
  #endif
  // Keep the value of dark timber and foliage visible through the unpainted wash.
  vec3 paper = LK_PAPER * mix(0.39, 0.98, smoothstep(0.035, 0.49, l));
  return mix(paper + albedo * 0.042, albedo, w);
#else
  // gouache, not light: chroma is capped, and a loud yellow-green leans back to moss
  vec3 p = mix(vec3(l), albedo, 0.86);
  float lime = clamp((albedo.g - max(albedo.r, albedo.b)) * 4.0, 0.0, 1.0) * smoothstep(0.45, 0.85, albedo.r / max(albedo.g, 0.001));
  p = mix(p, mix(vec3(lkLuma(p)), p, 0.8) * vec3(0.93, 0.9, 0.84), lime);
  // the front of the paint is ragged, like a wash stopping on dry paper
  float nFine = texture2D(uNoiseTex, wp.xz * 0.17).g;
  float n = texture2D(uNoiseTex, wp.xz * 0.031).r * 0.65 + nFine * 0.35;
  float front = wake + (n - 0.5) * 0.34;
  float wFront = smoothstep(0.455, 0.5, front);
  // and past its front the brush runs dry: streaks of thin colour dragged on over the paper, fewer the further out,
  // so green meets the sleeping slope in a broken edge and not along one line
  float dry = smoothstep(0.03, 0.455, front);
  float hair = texture2D(uNoiseTex, mat2(0.8, -0.6, 0.6, 0.8) * wp.xz * vec2(0.014, 0.17)).b * 0.7 + nFine * 0.3;
  float th = mix(0.74, 0.28, dry);
  // (under the streaks a thin first wash, the paper tinted before the paint proper)
  w = max(wFront, max(smoothstep(th, th + 0.06, hair) * mix(0.4, 0.82, dry), dry * dry * 0.3) * step(0.001, dry));
  #ifdef ALIVE
    // the living are always painted: the hero, the folk and whatever hunts them
    w = max(w, 0.92);
  #endif
  // asleep: bare paper, a little darker where the thing itself is dark, with a breath of its colour
  vec3 wash = mix(LK_PAPER * (0.66 + 0.5 * l), p * 1.25, 0.2);
  vec3 c = mix(wash, p, w);
  // pigment gathers at the wet edge
  float rim = wFront * (1.0 - smoothstep(0.5, 0.66, front));
  return c * (1.0 - 0.3 * rim);
#endif
}

// Lamp and fire light lying on the ground, from the baked map: strongest by night and where the land is still paper.
vec3 lookPools(vec3 wp, vec3 N, float ground, float w) {
  vec3 t = texture2D(uLampTex, wp.xz / 500.0 + 0.5).rgb * 2.0;
  t = t / max(1.0 - t * 0.25, 0.3);
  float dy = wp.y - ground;
  float near = 1.0 / (1.0 + dy * dy * 0.03);
  float facing = mix(0.45, 1.0, smoothstep(-0.7, 0.7, N.y));
  // in true night a pool is laid in strokes of warm paint, with the cool ground showing between them
  float broken = smoothstep(0.34, 0.62, texture2D(uNoiseTex, mat2(0.8, -0.6, 0.6, 0.8) * wp.xz * vec2(0.07, 0.19)).r);
  return t * near * facing * max(uLamp.x, (1.0 - w) * 0.5) * (1.0 + uLamp.y * (0.25 + 1.5 * broken));
}

// Use the same moonlight palette for a blade of grass and the ground beneath it.
vec3 lookMoon(vec3 color, float night, float lamp) {
  float value = lkLuma(color);
#ifdef LOOK_CEL
  vec3 moon = (value * vec3(0.29, 0.58, 1.56) + color * 0.35) * 2.1 + vec3(0.004, 0.012, 0.044);
  return mix(color, moon, night * 0.80 * (1.0 - 0.6 * lamp));
#else
  vec3 moon = (value * vec3(0.46, 0.66, 1.42) + color * 0.35) * 2.1 + vec3(0.008, 0.014, 0.036);
  return mix(color, moon, night * 0.72 * (1.0 - 0.6 * lamp));
#endif
}

// Light over the hills on pigment \`a\`, painted \`w\` (0 paper, 1 paint): one sun, one sky term.
vec3 lookOver(vec3 a, vec3 N, float shadowed, float w, vec3 wp) {
  float ndl = dot(N, uSunDir);
  float up = N.y * 0.5 + 0.5;
#ifdef LOOK_CEL
  // A single shadow family across the cast shadow, the terminator and instanced foliage.
  // Rain keeps the same sun direction but softens the step and cools its fill.
  float wet = uFog.w;
  float turn = smoothstep(-0.045 - wet * 0.07, 0.21 + wet * 0.10, ndl);
  float band = turn * smoothstep(0.18, 0.78, shadowed);
  vec3 fill = mix(uGroundColor, uSkyColor, 0.35 + up * 0.65);
  fill = mix(vec3(lkLuma(fill)) * vec3(0.80, 0.95, 1.12), fill, 0.43);
  vec3 shade = fill * mix(0.77, 1.10, wet) + uSunColor * vec3(0.035, 0.042, 0.063);
  // Light scattered by adjacent sunlit ground reaches the open slope even
  // when the hill itself hides the low sun. Upright trunks keep their depth.
  shade += uSunColor * vec3(0.12, 0.12, 0.095) * up * up * (1.0-wet);
  vec3 sun = fill * mix(0.74, 1.04, wet) + uSunColor * vec3(0.78, 0.76, 0.69) * mix(0.69, 1.0, smoothstep(0.35, 0.79, ndl));
  // First light catches shallow planes on the road and roof. A cast edge
  // interrupts that same light on the ground and on the neighbouring wall.
  float dawn = uDawn * w;
  float dawnKey = smoothstep(-0.048, 0.082, ndl) * smoothstep(0.30, 0.85, shadowed);
  band = mix(band, dawnKey, dawn);
  vec3 skyBounce = lkLuma(shade) * vec3(0.74, 0.80, 1.24);
  shade = mix(shade, skyBounce, dawn * 0.86);
  // Pale warm skylight mixes into the direct amber sun on an exposed
  // surface; the plaster and pale grass can still keep their own hues.
  vec3 peachKey = vec3(lkLuma(sun)) * vec3(1.36, 0.95, 0.92);
  sun = mix(sun, peachKey, dawn * 0.44);
  #ifdef ALIVE
    // Preserve local face and cloth hues on the lee side of the leaf.
    shade = max(shade, vec3(lkLuma(sun) * 0.34) * vec3(1.04, 0.98, 0.91));
  #endif
  vec3 painted = a * mix(shade, sun, band);
  #ifndef ALIVE
    // Above the local horizon, the low sun lights west-facing slopes and
    // walls. Behind a roof or across the terminator the light is diffuse:
    // violet skylight on upward turf, bluer and darker beneath the eaves.
    // The shared atlas fades its contrast near the horizon. Recover its direct
    // visibility here before separating cast shade from western illumination.
    float radius = max(abs(wp.x),abs(wp.z));
    float yard = 1.0-smoothstep(39.0,107.0,radius);
    if (dawn > 0.001) {
      // Blue skylight lifts the cast plane while moss, flowers and wood
      // retain their own pigments in the shade.
      float pigment = lkLuma(a);
      vec3 skylit = mix(a, vec3(pigment), 0.30) * vec3(0.58,0.64,0.84);
      float skyView = 0.55 + 0.45 * up;
      painted = mix(painted, skylit*skyView, dawn*yard*(1.0-band)*0.70);

      // Air between the settlement and the next ridge catches blue skylight.
      // The sunlit side keeps its value while its yellow-green recedes.
      float hollowView = 1.0-smoothstep(54.0,113.0,max(abs(uCamPos.x),abs(uCamPos.z)));
      float distanceToEye = length(wp-uCamPos);
      float air = dawn*hollowView*smoothstep(58.0,195.0,distanceToEye);
      vec3 distant = lkLuma(painted)*vec3(.83,.86,1.08) + vec3(.037,.041,.070);
      painted = mix(painted,distant,air*.57);
    }
    if (uAfterglow * yard > 0.001) {
      float directVisibility = 1.0-clamp((1.0-shadowed)/max(uShadow.y,0.20),0.0,1.0);
      float west = smoothstep(-0.07,0.24,ndl) * smoothstep(0.19,0.82,directVisibility);
      vec2 height = texture2D(uEveningShelter,wp.xz/96.0+0.5).rg;
      vec2 skyGap = mix(smoothstep(height-0.55,height+0.30,vec2(wp.y)),vec2(1.0),
        smoothstep(40.0,47.0,radius));
      vec3 skyBearing = normalize(vec3(uSunDir.x,0.44,uSunDir.z));
      float skyFacing = smoothstep(-0.36,0.64,dot(N,skyBearing));
      float horizon = dot(skyGap,vec2(0.56,0.44)) * skyFacing;
      float pigment = lkLuma(a);
      vec3 violet = mix(a,vec3(pigment),0.40) * mix(vec3(0.24,0.19,0.46),vec3(0.30,0.25,0.56),up);
      vec3 ambient = a*vec3(1.32,0.56,0.43) + pigment*vec3(0.25,0.14,0.16);
      vec3 direct = a*vec3(1.85,0.91,0.40) + pigment*vec3(0.31,0.16,0.085);
      vec3 evening = mix(mix(violet,ambient,horizon),direct,west);
      // Pale daub looks out over the lit yard even beneath an eave. Sample
      // the ground in front of the face: an enclosed recess receives much
      // less warm bounce than an outward wall looking over open turf.
      float wall = (1.0-smoothstep(0.12,0.63,abs(N.y))) * smoothstep(0.14,0.55,pigment);
      if (wall > 0.01 && radius < 40.0) {
        vec2 court = wp.xz + N.xz*4.1;
        float floorY = texture2D(uHeightTex,court/500.0+0.5).r;
        vec2 skyline = texture2D(uEveningShelter,court/96.0+0.5).rg;
        float openYard = dot(smoothstep(skyline-1.3,skyline+0.45,vec2(floorY)),vec2(0.44,0.56));
        float lowWall = 1.0-smoothstep(1.3,5.2,wp.y-floorY);
        float bounce = (0.32+0.68*openYard) * (0.43+0.57*lowWall) * (1.0-0.70*west);
        evening += a*vec3(1.38,0.48,0.13) * wall*bounce;
      }
      painted = mix(painted,evening,uAfterglow*w*yard);
    }
  #endif
  float paperKey = lkLuma(uSunColor) * 0.62 + lkLuma(fill) * 0.96;
  // Sepia deepens on the sides of trunks and walls while open ground keeps the sheet's light.
  float paperLight = mix(smoothstep(-0.22, 0.75, N.y), band, 0.67);
  vec3 paper = a * paperKey * mix(vec3(0.39, 0.30, 0.24), vec3(1.06, 1.03, 0.99), paperLight);
  return mix(paper, painted, w);
#else
  // two tones and a soft half-tone between
  float t = smoothstep(-0.03, 0.17, ndl) * shadowed;
  float lit = t * 0.86 + smoothstep(0.5, 0.7, ndl) * shadowed * 0.14;
  // the shade takes the sky's colour, pulled a little toward plum so green stays green in it
  vec3 skyL = mix(uGroundColor, uSkyColor, up) * 1.55;
  float skyY = lkLuma(skyL);
  vec3 shadeL = mix(skyL, vec3(skyY) * vec3(1.04, 0.93, 1.1), 0.4);
  // a warm sun against a cool shade: the page's one big colour chord
  vec3 litL = uSunColor * vec3(0.99, 0.9, 0.74) + shadeL * 0.5;
  vec3 shadeA = mix(a, vec3(lkLuma(a)) * vec3(1.06, 0.9, 1.12), 0.2);
#ifdef ALIVE
  // the living keep their own colour in the shade, and never sink into it: they are what the eye follows
  shadeA = a * 1.06;
  shadeL = mix(shadeL, vec3(skyY) * vec3(1.05, 1.0, 0.93), 0.9) * 1.3;
  // and their shade never falls far under the page's own white, or on bare paper an amber hood goes to brown
  shadeL = max(shadeL, vec3(lkLuma(uSunColor) * 0.62 + skyY * 0.6) * vec3(0.7, 0.67, 0.64));
#endif
  // gouache is laid at full strength: the paint sits well under the paper's white, so its colour is deep and
  // the bare paper beside it stays the lightest thing on the page
#ifdef ALIVE
  // (the living are laid a touch lighter: they are the brightest painted things on any page)
  vec3 paint = mix(shadeA * shadeL, a * litL, lit) * mix(LK_BODY, 1.0, 0.55);
#else
  vec3 paint = mix(shadeA * shadeL, a * litL, lit) * LK_BODY;
#endif
  // asleep there is no colour in the light at all: white paper, and one blue-grey wash laid into the shade
  float litY = lkLuma(uSunColor) * 0.62 + skyY * 0.6;
  // (the wash is a fixed step under the paper's white, whatever the hour: when a whole valley lies in a hill's
  // shadow at dawn it is still a page of pale paper, not a grey one)
  vec3 washL = mix(vec3(skyY) * vec3(0.7, 0.74, 0.94) * 0.95, vec3(litY) * 1.12 * vec3(0.5, 0.56, 0.78), 0.6);
  // (on sleeping land a shadow is only a breath of grey on the page: the open ground stays within a tenth of paper)
  vec3 paperLit = vec3(litY) * 1.12 * vec3(1.03, 1.0, 0.94);
  vec3 paper = a * mix(mix(washL, paperLit, 0.55), paperLit, lit);
  vec3 c = mix(paper, paint, w);
  // and the wash pools a little darker along the edge of a shade
  return c * (1.0 - 0.2 * t * (1.0 - t) * 4.0);
#endif
}

#ifdef LOOK_CEL
// Read the hillside's own orientation through the grass that grows on it.
// Grazing daylight leaves a cool connected plane on the lee side. Small
// variations in the turf break only its boundary, preserving the large mass.
uniform sampler2D uCopseTex;
float copseCover(vec2 uv, float variation) {
  float shelter = texture2D(uCopseTex, uv).r;
  return smoothstep(0.08, 0.75, shelter + (variation-0.5)*0.09);
}
vec2 pastureLight(vec2 uv, float variation, float sun) {
  vec2 bed = texture2D(uCopseTex,uv).rg;
  float litter = smoothstep(.08,.75,bed.r + (variation-.5)*.09);
  // Low sunlight reaches beneath the outer branches. When the sun is
  // overhead the cooler root bed reads through the vertical cast shadow.
  float grazing = 1.0 - .80*smoothstep(.43,.82,uSunDir.y);
  float opening = (1.0-bed.g) * sun * grazing * (1.0-uFog.w) * (1.0-uLamp.x);
  return vec2(litter * (1.0-opening), litter * opening);
}
vec3 meadowUnderstory(vec3 color, float cover, float wake) {
  float light = wake * (1.0-uLamp.x) * (1.0-0.65*uFog.w);
  // Fern-green midtones and cool skylight in the shadowed leaf mould.
  // Retain luminance variation so grass folds and soil strokes stay legible.
  float value = dot(color,vec3(0.25,0.62,0.13));
  vec3 greens = color * vec3(0.23,0.51,0.78) + value*vec3(0.036,0.055,0.092);
  return mix(color, greens, cover*light);
}
float pastureSun(vec3 normal, float visibility, float variation) {
  float facing = dot(normal, uSunDir) + (variation - 0.5) * 0.11;
  return smoothstep(0.085, 0.27, facing) * smoothstep(0.25, 0.83, visibility);
}
vec3 pastureShade(vec3 color, float sun, float wake) {
  float clearDay = wake * (1.0 - uFog.w) * (1.0 - uLamp.x)
    * smoothstep(0.09, 0.37, uSunDir.y);
  vec3 lee = color * vec3(0.33, 0.43, 0.70);
  vec3 lit = color * vec3(1.025, 0.982, 0.80);
  return mix(color, mix(lee, lit, sun), clearDay);
}
#endif

// How much air lies over \`dist\` metres.
float lookHaze(float dist, float asleep, float pool) {
#ifdef LOOK_CEL
  float beyond = max(dist - 10.0, 0.0);
  float density = uFog.x * mix(0.83, 0.92, asleep) * (1.0 + uFog.w * 0.30);
  return min(mix(0.92, 0.76, asleep), 1.0 - exp(-beyond * (density + 0.0028 * pool)));
#else
  // thinner mist: the sleeping land is told by its paper and its line, not by a white sheet
  float f = 1.0 - exp(-dist * uFog.x * (1.0 + asleep * 1.7 * uFog.y));
  return 1.0 - (1.0 - f) * exp(-dist * 0.012 * pool * 0.7);
#endif
}
// Mist over sleeping land is the paper showing through.
vec3 lookHazeCol(vec3 fc, float asleep) {
#ifdef LOOK_CEL
  vec3 air = mix(fc * vec3(0.31, 0.49, 0.68), uSkyColor * 0.77, 0.24);
  return mix(air, vec3(lkLuma(fc)) * vec3(1.01, 1.0, 0.96), asleep * 0.68);
#else
  return mix(fc, vec3(lkLuma(fc)) * vec3(1.07, 1.0, 0.86), 0.25 + 0.6 * asleep);
#endif
}
`;

// The look's shade(): same signature, same inputs. Needs LIGHTING's Place and pointLights before it.
const LIGHT = /* glsl */ `
vec3 lookShade(vec3 albedo, vec3 N, vec3 wp, Place pl, float shadowed, float rim, float emissive) {
  vec3 V = normalize(uCamPos - wp);
  float w;
  vec3 a = lookPigment(albedo, wp, mix(pl.wake, 1.0, pl.under), w);
  vec3 over = lookOver(a, N, shadowed, w, wp);
  // night is one blue wash over the whole page, a picture-book night: lighter than the dark really is, and
  // every colour leaning to indigo, so the lamps are the only warm thing on it
  // (uLamp.y: 0 until the sun is down, 1 in full night; dawn and dusk keep their own colours)
  float night = uLamp.y;
#ifdef ALIVE
  night *= 0.45;
#endif
  // a lamp or a carried flame paints what it lights, awake or not
  vec3 lamps = pointLights(wp, N) + lookPools(wp, N, pl.ground, w) * (1.0 - pl.under);
  // (and where a fire's light falls the night's blue is held back, so the pool is ochre on the path and the
  // turf, not pink on one and lime on the other)
  float lit2 = clamp(lkLuma(lamps) * 2.2, 0.0, 1.0);
  over = lookMoon(over, night, lit2);
  lamps = mix(lamps, vec3(lkLuma(lamps)) * vec3(1.5, 1.02, 0.42), 0.35 * night);
  float side = dot(N.xz, vec2(0.6, 0.8));
  float k = smoothstep(-0.05, 0.3, N.y * 0.7 + side * 0.4);
  vec3 shadeA = mix(a, vec3(lkLuma(a)) * vec3(0.94, 0.9, 1.16), 0.3);
#ifdef LOOK_CEL
  vec3 under = vec3(0.0);
  if (pl.under > 0.0) {
    // The room map supplies the source colour. Key the upward faces from one side
    // and leave the reverse plane in reflected light from the surrounding rock.
    float caveFace = dot(N, normalize(vec3(-0.61, 0.66, 0.43)));
    float key = smoothstep(-0.18, 0.18, caveFace) * mix(0.52, 1.0, smoothstep(0.22, 0.84, caveFace));
    vec3 room = max(vec3(0.0), pl.caveLight * 1.36 - vec3(lkLuma(pl.caveLight) * 0.36));
    // The world map includes the broad, overlapping reach of the great hearths.
    // Roll it off so nearby dynamic lamps keep their higher value and local hue.
    room = mix(room, vec3(lkLuma(room)), 0.22) / (1.0 + 1.45 * lkLuma(room));
    vec3 caveFill = uCaveAmb * vec3(0.72, 0.88, 1.35);
    under = a * (caveFill + room * (0.13 + key * 1.32));
    #ifndef ALIVE
      // Across level rock, broken pools of reflected light mark the floor under the lamps.
      vec2 ledge = wp.xz + wp.y * vec2(0.47, 0.21);
      float bounce = texture2D(uNoiseTex, ledge * vec2(0.078, 0.096)).g;
      float poolLight = smoothstep(0.38, 0.58, bounce);
      under *= mix(vec3(0.55, 0.70, 0.85), vec3(1.06), poolLight);
    #endif
    #ifdef ALIVE
      under = a * (max(caveFill, vec3(0.16, 0.145, 0.15)) + mix(room, vec3(lkLuma(room)), 0.52) * (0.35 + key));
    #endif
  }
#else
  vec3 under = mix(shadeA * (uCaveAmb * 1.5 + pl.caveLight * 0.27), a * (uCaveAmb * 0.9 + pl.caveLight * 1.12), k);
  under *= 1.0 - 0.18 * k * (1.0 - k) * 4.0;
  {
    // Under the hills the dark is a wash as well, not black: slate indigo laid in terraces, one over another, with
    // the pigment pooled along each terrace's edge. Stone the roof's glow or a lamp reaches keeps its own colour.
    // (the terraces are long slabs lying two ways across each other, so their edges are straight-ish and cross:
    // planes of slate, not clouds)
    vec2 tq = wp.xz + wp.y * vec2(0.7, 0.4);
    float tn = texture2D(uNoiseTex, mat2(0.8, -0.6, 0.6, 0.8) * tq * vec2(0.012, 0.038)).r * 0.58
      + texture2D(uNoiseTex, mat2(0.47, 0.88, -0.88, 0.47) * tq * vec2(0.046, 0.016) + 0.4).g * 0.42;
    float tb = tn * 7.0, step_ = floor(tb) / 7.0, pooled = smoothstep(0.8, 1.0, fract(tb));
    float glow = clamp(lkLuma(pl.caveLight) * 2.2, 0.0, 1.0);
    vec3 slate = vec3(min(lkLuma(under) * 3.0, 0.17)) * vec3(0.74, 0.86, 1.42) + vec3(0.018, 0.024, 0.056);
    float wash = 0.7 * (1.0 - glow * 0.5);
#ifndef ALIVE
    // stone a hearth has woken is warm, and never so bright that it goes back to bare paper
    // (a woken cavern is a mid value, warm grey laid in slabs: the bright pool belongs to the flame itself)
    under = mix(under, under * vec3(1.24, 0.98, 0.68), glow);
    under *= 1.0 / (1.0 + max(lkLuma(under) - 0.14, 0.0) * 2.8);
    under *= 1.0 - 0.36 * glow;
#endif
#ifdef ALIVE
    // the living hold their colour underground: lit by the same light with most of its blue taken out, never
    // below a floor, and only their shadow side leaning to the cave's indigo
    wash = 0.0;
    vec3 al = uCaveAmb * 1.1 + pl.caveLight * 1.12;
    al = max(mix(al, vec3(lkLuma(al)) * vec3(1.1, 1.0, 0.86), 0.7), vec3(0.105, 0.098, 0.088));
    // (and never so lit that a cheek goes the colour of the hood round it)
    al *= 1.0 / (1.0 + max(lkLuma(al) - 0.34, 0.0) * 1.9);
    under = mix(shadeA * al * 1.1, a * al * 1.45, k);
#endif
    under = mix(under, slate, wash);
    // (where a fire has painted the stone the slabs still show, fainter)
    float slabs = min(1.0, wash * 1.6);
#ifndef ALIVE
    slabs = max(slabs, 0.5 + 0.32 * glow);
#endif
    under *= mix(1.0, (0.56 + step_ * 1.16) * (1.0 - 0.26 * pooled), slabs);
#ifndef ALIVE
    // every second slab is broken across by a fracture that stops at the slab's own edges, so the floor is not a
    // set of long parallel bands; and where a flame is near, a slab's raised edge catches a line of light
    float cf = texture2D(uNoiseTex, mat2(0.47, 0.88, -0.88, 0.47) * tq * vec2(0.085, 0.021) + step_ * 3.7).b;
    float crack = (1.0 - smoothstep(0.0, 0.05, abs(fract(cf * 5.0) - 0.5))) * step(0.5, mod(floor(tb), 2.0));
    under *= 1.0 - 0.34 * crack * slabs * smoothstep(0.55, 0.9, N.y);
    float lipL = smoothstep(0.0, 0.05, fract(tb)) * (1.0 - smoothstep(0.05, 0.16, fract(tb)));
    // (the lit lip is a broken line a third fainter than it was: laid whole, the pale seams ran from wall to wall
    // across a lit floor and drew the eye more than the ring coming at your boots)
    float lipGap = smoothstep(0.36, 0.5, texture2D(uNoiseTex, tq * 0.093 + step_ * 2.1).a);
    under *= 1.0 + 0.37 * lipL * lipGap * glow * glow * smoothstep(0.55, 0.9, N.y);
#endif
  }
#endif
  float lampK = clamp(lkLuma(lamps) * 1.4, 0.0, 1.0) * (1.0 - w);
  float lw;
  vec3 lampA = mix(a, lookPigment(albedo, wp, 1.0, lw), lampK);
#ifdef ALIVE
  lamps *= 1.0 - 0.42 * pl.under;
#endif
#ifndef ALIVE
  // by firelight at night turf is straw, not lime (the grass blades do the same)
  lampA = mix(lampA, vec3(lkLuma(lampA)) * vec3(1.55, 1.16, 0.52), 0.55 * uLamp.y * (1.0 - pl.under));
  // Under the hills a flame's light is a pool with an end: ochre on the stone close by, gone a few strides out,
  // and the slate left to itself past that. A lilac floor lit evenly to the walls is a fogged photograph.
  {
#ifdef LOOK_CEL
    lamps *= 1.0 + pl.under * 0.38;
#else
    float ll = lkLuma(lamps);
    lamps = mix(lamps, vec3(ll) * vec3(1.5, 1.02, 0.42), 0.5 * pl.under);
    lamps *= mix(1.0, smoothstep(0.06, 0.62, ll) * 0.8, pl.under);
    lampA = mix(lampA, vec3(lkLuma(lampA)) * vec3(1.3, 1.0, 0.7), 0.6 * pl.under);
#endif
  }
#endif
  vec3 col = mix(over, under, pl.under) + lampA * lamps;
#if defined(LOOK_CEL) && defined(SURFACE)
  // Wet, level ground collects pools. Reflected sky breaks into expanding rings only inside the water.
  if (uFog.w > 0.02 && N.y > 0.87) {
    vec2 wetUV = wp.xz * vec2(0.16, 0.21);
    float hollow = texture2D(uNoiseTex, wetUV * 0.29).b * 0.76 + texture2D(uNoiseTex, wetUV).g * 0.24;
    float water = smoothstep(0.62, 0.67, hollow) * smoothstep(0.87, 0.985, N.y) * uFog.w;
    vec2 cell = wp.xz * 1.3;
    float seed = fract(sin(dot(floor(cell), vec2(12.9898, 78.233))) * 4375.85);
    float phase = fract(uTime * (0.66 + seed * 0.42) + seed * 31.0);
    vec2 center = 0.31 + vec2(seed, fract(seed * 37.8)) * 0.38;
    float ring = 1.0 - smoothstep(0.007, 0.038, abs(length(fract(cell) - center) - phase * 0.31));
    ring *= (1.0 - phase) * (1.0 - smoothstep(9.0, 30.0, distance(wp, uCamPos)));
    vec3 reflected = mix(uSkyColor * vec3(0.26, 0.43, 0.48), uFogColor * 0.36, pow(1.0 - max(V.y, 0.0), 2.0));
    col = mix(col * (1.0 - 0.13 * uFog.w), reflected + (uSkyColor + uSunColor * 0.14) * ring, water * (0.34 + 0.35 * (1.0 - max(V.y, 0.0))));
  }
#endif
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  float rimLit = smoothstep(-0.2, 0.5, dot(N, uSunDir)) * shadowed * (1.0 - pl.under);
  col += (uSunColor * rimLit * mix(0.5, 1.0, w) + pl.caveLight * pl.under * 0.5 + uSkyColor * 0.35 * (1.0 - pl.under)) * fres * rim * 0.5;
  col += albedo * emissive;
  return col;
}
`;

// The look's applyFog().
const FOGGING = /* glsl */ `
vec3 lookFog(vec3 col, vec3 wp, Place pl) {
  vec3 toP = wp - uCamPos;
  float dist = length(toP);
  vec3 dir = toP / max(dist, 0.001);
  float sunAmt = pow(max(dot(dir, uSunDir), 0.0), 6.0);
  float asleep = 1.0 - pl.wake;
  float above = max(wp.y - pl.ground, 0.0);
  float pool = (0.25 + pl.hollow * 1.6) * exp(-above * 0.16) * asleep * uFog.y;
  float f = lookHaze(dist, asleep, pool);
#ifdef ALIVE
  // the sleeping land's mist lies on the land, not on who walks it: across a pond a lamplighter is still a rust
  // coat and a dark hat, and only far off does she go into the page
  f *= 1.0 - 0.62 * asleep * (1.0 - smoothstep(38.0, 110.0, dist));
#endif
  float sunWide = max(dot(dir, uSunDir), 0.0);
  sunWide *= sunWide;
  vec3 fc = lookHazeCol(mix(uFogColor, uFogSun, min(1.0, sunAmt * (0.35 + 0.65 * pl.wake) + sunWide * asleep * 0.75)), asleep);
#ifdef LOOK_CEL
  // A shower catches sky light between the observer and the next ridge.
  // The nearby path and cast retain their contrast, including at night.
  float shower = uFog.w * (1.0 - pl.under) * (1.0 - uLamp.y);
  float rainDepth = max(0.0, dist - 15.0);
  f = 1.0 - (1.0 - f) * exp(-rainDepth * 0.0037 * shower);
  fc = mix(fc, mix(uFogColor, uSkyColor, 0.29) * vec3(0.66,0.85,1.04), shower * 0.65);
#endif
  float uf = 1.0 - exp(-dist * 0.0085);
  vec3 ufc = uCaveFog + vec3(0.016, 0.02, 0.05) + pl.caveLight * 0.16;
#ifdef LOOK_CEL
  uf = 1.0 - exp(-dist * 0.010);
  ufc = uCaveFog * vec3(0.64, 0.72, 1.0) + pl.caveLight * 0.055;
#endif
  float wd = distance(wp.xz, uWave.xy);
  float wf = smoothstep(uWave.z - 46.0, uWave.z, wd) * (1.0 - smoothstep(uWave.z, uWave.z + 7.0, wd)) * uWave.w * (1.0 - pl.under);
  col += (uFogSun * 0.5 + col * 0.6) * wf;
  float camUnder = uCameraCave;
  float under = max(pl.under, camUnder);
  return mix(mix(col, fc, f), mix(col, ufc, uf), under);
}
`;

/** Spliced into glsl.ts's LIGHTING ahead of shade(), and into the grass. */
export const LOOK_SURFACE = LOOK ? SURFACE : '';
export const LOOK_LIGHT = LOOK ? LIGHT : '';
export const LOOK_FOG = LOOK ? FOGGING : '';
/** First line of shade() and of applyFog(): the look takes over. */
export const LOOK_SHADE_CALL = LOOK ? 'return lookShade(albedo, N, wp, pl, shadowed, rim, emissive);' : '';
export const LOOK_FOG_CALL = LOOK ? 'return lookFog(col, wp, pl);' : '';

// ---------------------------------------------------------------- grass
/** After the stock blade colour is worked out: the look's own blade, in the ground's pigment and light. */
export const LOOK_GRASS_BLADE = LOOK ? /* glsl */ `
  {
    // Painted in three values, as a brush lays grass: a cool dark at the root (deepest inside a tussock), the
    // turf's own green through the body, and a warm light on the tips. Whole patches lean sunny or cool.
    float hueP = texture2D(uNoiseTex, base * 0.023).g;
    vec3 body = ground * vec3(0.8, 0.8, 0.5);
    body = mix(body, body * vec3(1.16, 1.06, 0.66), smoothstep(0.55, 0.78, hueP) * 0.6);
    body = mix(body, body * vec3(0.8, 0.96, 1.02), smoothstep(0.45, 0.22, hueP) * 0.55);
    // combed swaths: drifts of straw and of olive lying aslant across the hill, a hound long and a stride wide
    {
      vec2 sq = mat2(0.8, -0.6, 0.6, 0.8) * base;
      float sw = texture2D(uNoiseTex, sq * vec2(0.055, 0.19)).r;
      body = mix(body, body * vec3(1.32, 1.12, 0.58), smoothstep(0.58, 0.7, sw) * 0.55);
      body = mix(body, body * vec3(0.72, 0.8, 0.62), smoothstep(0.42, 0.3, sw) * 0.5);
    }
    #ifdef LOOK_CEL
      // Tall blades take a single light-catching fold while their roots stay grouped in cool tufts.
      body = ground * mix(vec3(0.54, 0.82, 0.72), vec3(0.95, 1.01, 0.72), smoothstep(0.37, 0.66, hueP));
    #endif
    vec3 deep = body * mix(vec3(0.6, 0.74, 0.68), vec3(0.36, 0.54, 0.5), clump);
    vec3 lit = body * vec3(1.55, 1.38, 0.8) + vec3(0.03, 0.03, 0.0);
    vec3 al = mix(mix(deep, body, smoothstep(0.0, 0.5, t)), lit, smoothstep(0.45, 1.0, t) * (0.35 + 0.65 * aBlade.y));
    #ifdef LOOK_CEL
      // A folded blade presents two facets to the same light. Under cloud its lit
      // face reflects sky; the crowded side keeps a cool green occlusion colour.
      float bearing = ang + aFold.y;
      vec2 sideDir = vec2(-sin(bearing), cos(bearing));
      float turn = dot(sideDir, uSunDir.xz) * aFold.x;
      float facet = smoothstep(-0.20, 0.30, turn);
      al *= mix(vec3(0.65,0.77,0.78), vec3(1.18,1.14,0.96), facet * smoothstep(0.0,0.42,t));
      float wetTip = uFog.w * t * smoothstep(0.83,0.985, dot(sideDir * aFold.x, V.xz)) * sh;
      al += wetTip * vec3(0.085,0.16,0.17);
    #endif
    // a seed head: pale straw on the top of a tall stalk
    al = mix(al, vec3(0.86, 0.74, 0.44), plume * smoothstep(0.72, 0.86, t));
    float lw;
    vec3 pg = lookPigment(al, vec3(base.x, gt.r, base.y), wake, lw);
    vec3 c = lookOver(pg, gn, sh, lw, wp);
    #ifdef LOOK_CEL
      float sun = pastureSun(gn, sh, hueP);
      vec2 bed = pastureLight(uv,hueP,sun);
      c = meadowUnderstory(pastureShade(c, sun, lw), bed.x*mix(0.15,1.0,sun), lw);
      float seedLight = uDawn * plume * smoothstep(.72,.90,t) * sh * lw;
      c = mix(c,vec3(.96,.68,.43),seedLight*.62);
      // A sun-facing fold takes a warm tip beyond the crown shadow.
      c *= 1.0 + vec3(.18,.115,-.065) * bed.y * lw * facet * smoothstep(.12,.82,t);
    #endif
    vec3 lampL = lookPools(wp, gn, gt.r, lw);
    for (int i = 0; i < 4; i++) {
      float la = clamp(1.0 - length(uLightPos[i].xyz - wp) / uLightPos[i].w, 0.0, 1.0);
      lampL += uLightCol[i] * la * la;
    }
    // a lamp paints what it lights
    float lw2;
    vec3 lampA = mix(pg, lookPigment(al, vec3(base.x, gt.r, base.y), 1.0, lw2), clamp(lkLuma(lampL) * 1.4, 0.0, 1.0) * (1.0 - lw));
    // At night the turf takes the page's blue wash like the ground under it, and firelight on grass is straw on
    // the tips with slate left at the roots: green times orange is lime, which no fire ever made. The pool also
    // ends, with cool ground past its edge, where on the path it only fades.
    float ngt = uLamp.y;
    float ly = lkLuma(lampL);
    c = lookMoon(c, ngt, clamp(ly * 2.2, 0.0, 1.0));
    lampA = mix(lampA, vec3(lkLuma(lampA)) * vec3(1.62, 1.2, 0.5), 0.72 * ngt);
    lampL = mix(lampL, vec3(ly) * vec3(1.5, 1.02, 0.42), 0.35 * ngt);
    lampL *= mix(1.0, smoothstep(0.05, 0.3, ly) * mix(0.3, 1.15, smoothstep(0.1, 0.8, t)), ngt);
    vCol = c + lampA * lampL;
    // whoever stands in the grass lays a cool wash on the blades round their feet
    float bsh = 0.0;
    for (int i = 0; i < 8; i++) bsh = max(bsh, uBodies[i].w * (1.0 - smoothstep(uBodies[i].z * 0.5, uBodies[i].z * 2.4, distance(base, uBodies[i].xy))));
    vCol *= mix(vec3(1.0), vec3(0.36, 0.44, 0.6), min(bsh * 1.25, 1.0) * (1.0 - 0.35 * t));
  }
` : '';
export const LOOK_FLOWER = LOOK ? /* glsl */ `
  {
    float lw;
    vec3 pg = lookPigment(albedo, wp, wake, lw);
    vCol = lookOver(pg, normalize(gn + vec3(0.0, 1.0, 0.0)), sh, lw, wp) * (1.0 + aPart.y * 0.15);
  }
` : '';
/** First lines of the grass's fogAt(). */
export const LOOK_GRASS_FOG = LOOK ? /* glsl */ `
  {
    vec3 lToP = wp - uCamPos;
    float lDist = length(lToP);
    float lSun = pow(max(dot(lToP / max(lDist, 0.001), uSunDir), 0.0), 6.0);
    float lPool = (0.25 + hollow * 1.6) * exp(-max(wp.y - ground, 0.0) * 0.16) * (1.0 - wake) * uFog.y;
    return vec4(lookHazeCol(mix(uFogColor, uFogSun, lSun * (0.35 + 0.65 * wake)), 1.0 - wake), lookHaze(lDist, 1.0 - wake, lPool));
  }
` : '';
/** Scene alpha is the veil: 1 where the post chain may draw a line, 0 where it may not (grass, glow, fire). */
export const LOOK_VEIL_ALPHA = LOOK ? '0.0' : '1.0';

/**
 * Under a look, a blended material (flame, spark, smoke) keeps its colour blend but takes the veil
 * down by its own alpha, so no line is drawn over fire, glow or mist. A no-op with no look.
 */
export function veilBlend(m: THREE.Material, additive: boolean): void {
  if (!LOOK) return;
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.SrcAlphaFactor;
  m.blendDst = additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
}

// ---------------------------------------------------------------- the post chain
const POST_HEAD = /* glsl */ `
${LOOK_DEFINES}
uniform sampler2D tScene; uniform highp sampler2D tDepth; uniform sampler2D uNoiseTex;
uniform vec4 uView;    // xy: one render pixel in uv, z: one render pixel's angle (rad), w: render pixels per css pixel
uniform vec2 uNearFar;
varying vec2 vUv;
// near / z: linear across the screen on any plane, so its second difference is zero except at a crease or a jump
float invDepth(vec2 uv) { return 1.0 - texture2D(tDepth, uv).r * (1.0 - uNearFar.x / uNearFar.y); }
`;

/** The last pass for a look: engine.ts's bloom, eye, curve and grade, then the look's own marks in tones. */
export const lookFinalFrag = /* glsl */ `
${POST_HEAD}
uniform sampler2D tBloom; uniform sampler2D tGlare; uniform float uAdapt;
uniform float uBloom; uniform float uExposure; uniform float uSaturation; uniform float uContrast;
uniform vec3 uTintShadow; uniform vec3 uTintHigh; uniform float uVignette; uniform float uTime;
uniform vec4 uFlash;
uniform float uFade;
uniform vec2 uAspect;
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
#define LK_SAT 1.04
#define LK_CON 0.8
#define LK_VIG 0.55
void main() {
  float ps = uView.w;
  vec2 q = gl_FragCoord.xy / ps; // css pixels
  vec3 col = texture2D(tScene, vUv).rgb;
  vec3 bloom = texture2D(tBloom, vUv).rgb;
  float glare = dot(texture2D(tGlare, vec2(0.5), 16.0).rgb, vec3(0.3, 0.5, 0.2)) * uAdapt;
  col += bloom * uBloom / (1.0 + glare * 10.0);
  col *= uExposure / (1.0 + min(glare * 6.0, 0.6));
  vec3 x = max(col, 0.0);
  vec3 perCh = (x * (2.2 * x + 0.06)) / (x * (2.0 * x + 0.62) + 0.16);
  float mx = max(x.r, max(x.g, x.b));
  float fm = (mx * (2.2 * mx + 0.06)) / (mx * (2.0 * mx + 0.62) + 0.16);
  vec3 hue = x * (fm / max(mx, 0.0001));
  col = mix(perCh, hue, 0.7 * (1.0 - smoothstep(2.5, 7.0, mx)));
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, uSaturation * LK_SAT);
  col = mix(col, col * col * (3.0 - 2.0 * col), uContrast * LK_CON);
  col *= mix(uTintShadow, uTintHigh, smoothstep(0.0, 0.7, l));
  // ---- the ink line, drawn in tones over the graded picture
  // the hand wobbles: the line is found a pixel or so off true, on a slow field
#ifdef LOOK_CEL
  vec2 uvw = vUv;
#else
  vec2 uvw = vUv + (texture2D(uNoiseTex, q / 420.0).rg - 0.5) * 2.6 * ps * uView.xy;
#endif
  vec4 sc = texture2D(tScene, uvw);
  float wc = invDepth(uvw);
  float z = uNearFar.x / wc;
  // about 1.5 css px far off, thicker on what is near
#ifdef LOOK_CEL
  float r = ps * mix(0.82, 1.75, clamp(7.0 / z, 0.0, 1.0));
#else
  float r = ps * mix(1.25, 3.0, clamp(5.0 / z, 0.0, 1.0));
#endif
  vec2 dx = vec2(r * uView.x, 0.0), dy = vec2(0.0, r * uView.y);
  float wl = invDepth(uvw - dx), wr = invDepth(uvw + dx), wd = invDepth(uvw - dy), wu = invDepth(uvw + dy);
  float lx = (wl + wr - 2.0 * wc) / wc, ly = (wd + wu - 2.0 * wc) / wc;
  // a silhouette belongs to the nearer surface: the far side falls away faster than this surface's own slope
  float sil = smoothstep(0.022, 0.05, max(-lx, -ly));
  // a hard crease: the surface turns by more than about 35 degrees across the line's width, with no jump
  float pr = uView.z * r * wc;
  float turn = max(abs(atan((wc - wl) / pr) - atan((wr - wc) / pr)), abs(atan((wc - wd) / pr) - atan((wu - wc) / pr)));
  float cont = 1.0 - smoothstep(0.03, 0.06, max(abs(lx), abs(ly)));
  // A crease is a fold in one surface, so all of its taps must lie on surfaces that take a line. Without this the
  // turf beside every grass blade reads as a fold (a blade stands a hand off the ground, no jump at all at a
  // distance) and a meadow becomes a field of grey stipple.
  float vn = min(min(texture2D(tScene, uvw - dx).a, texture2D(tScene, uvw + dx).a), min(texture2D(tScene, uvw - dy).a, texture2D(tScene, uvw + dy).a));
  float crease = smoothstep(0.6, 0.95, turn) * cont * (1.0 - smoothstep(110.0, 340.0, z)) * smoothstep(0.5, 0.9, vn);
#ifdef LOOK_CEL
  float line = max(sil, crease * 0.44) * mix(0.94, 0.12, smoothstep(31.0, 180.0, z));
#else
  float line = max(sil, crease * 0.75);
  // the pen's pressure varies; far lines are paler; nothing is drawn on the veil or over a flame
  line *= clamp(0.72 + 0.5 * texture2D(uNoiseTex, q / 150.0).b, 0.0, 1.0) * mix(1.0, 0.55, smoothstep(50.0, 500.0, z));
#endif
  float va = clamp(sc.a, 0.0, 1.0);
  line *= va * (1.0 - smoothstep(3.0, 6.0, max(sc.r, max(sc.g, sc.b))));
  // a warm dark ink, and never lighter than what it is drawn on (a night scene is darker than the ink)
  vec3 ink = min(vec3(0.085, 0.045, 0.062) + col * 0.12, col * 0.42);
  col = mix(col, ink, line * 0.92);
  vec2 vq = (vUv - 0.5) * uAspect;
  float v = smoothstep(0.35, 1.05, length(vq));
  col *= 1.0 - v * uVignette * LK_VIG;
  // ---- paper: a warm sheet and its tooth, the pigment settling darker in the grain
#ifndef LOOK_CEL
  float tooth = texture2D(uNoiseTex, q / 150.0).a * 0.55 + texture2D(uNoiseTex, q / 97.0).b * 0.45;
  col *= vec3(1.0, 0.985, 0.95) * (1.0 + (tooth - 0.5) * 0.11);
#endif
  col = mix(col, uFlash.rgb, uFlash.a);
  col *= 1.0 - uFade;
  col = toSrgb(clamp(col, 0.0, 1.0));
  float n = fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453);
  col += (n - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;
