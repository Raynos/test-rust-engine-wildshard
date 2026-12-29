import * as THREE from 'three';
import type { Environment } from '../world/environment.ts';
import { GU } from './material.ts';
import { TRACE_GLSL, WATERU } from './ssr.ts';

const VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying float vDist; varying float vViewZ;
#ifdef ENCLOSED_WATER
uniform mat4 textureMatrix;
varying vec4 vMirror;
#endif
void main() {
  #ifdef ENCLOSED_WATER
  vMirror = textureMatrix * vec4(position, 1.0);
  #endif
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
  vec4 mv = viewMatrix * w;
  vDist = length(mv.xyz); vViewZ = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

/**
 * Force-field wall: scrolling hazard chevrons with a bright rim. `uOpen` 0 = solid, 1 = dissolved.
 * UVs should span 0..1 across the panel; set uSize to the panel size in metres.
 */
export function barrierMat(color: number, size: [number, number]): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: GU.uTime, uOpen: { value: 0 }, uSize: { value: new THREE.Vector2(size[0], size[1]) }, uNoise: GU.uNoise, uHit: { value: 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime, uOpen, uHit; uniform vec2 uSize; uniform sampler2D uNoise;
      varying vec2 vUv; varying float vDist;
      void main() {
        vec2 p = vUv * uSize;
        // A lattice of thin bright lines and nothing between them: chevrons marching upward, a fainter set
        // standing against them. This is additive over twenty metres of gate, and any fill at all, however
        // faint, is a red fog on whatever stands behind it; so are bands and whole-row scan lines.
        float side = abs(p.x - uSize.x * 0.5) * 0.7;
        float ch = abs(fract((p.y - side) * 0.45 - uTime * 0.5) - 0.5) * 2.0;
        float ch2 = abs(fract((p.y + side) * 0.45) - 0.5) * 2.0;
        // (lines keep a pixel or so of width however far off they are, or they crawl)
        float w = clamp(vDist * 0.0016, 0.03, 0.2);
        float line = smoothstep(1.0 - w * 1.6, 1.0 - w * 0.5, ch), line2 = smoothstep(1.0 - w * 1.1, 1.0 - w * 0.35, ch2);
        float n = texture2D(uNoise, p * 0.06 + vec2(0.0, uTime * 0.03)).g;
        // a pulse that runs up the lines
        float scan = smoothstep(0.8, 1.0, sin(p.y * 1.4 - uTime * 2.2) * 0.5 + 0.5);
        vec2 e = min(vUv, 1.0 - vUv) * uSize;
        float edge = 1.0 - smoothstep(0.0, 0.22, min(e.x, e.y));
        float a = line * (0.5 + 0.3 * n + 0.5 * scan) + line2 * (0.14 + 0.1 * n) + edge * 0.9 + uHit * 0.6;
        // dissolve from the bottom up
        float d = texture2D(uNoise, p * 0.11).r * 0.35 + vUv.y * 0.65;
        float cut = smoothstep(uOpen * 1.25 - 0.15, uOpen * 1.25, d);
        float burn = (1.0 - smoothstep(0.0, 0.12, abs(d - uOpen * 1.25))) * step(0.001, uOpen) * 3.0;
        a = a * cut + burn * (1.0 - step(0.999, uOpen));
        a *= 1.0 - smoothstep(120.0, 220.0, vDist);
        gl_FragColor = vec4(uColor * a * 1.5, 1.0);
      }`,
  });
}

/** Vertical light shaft (beacons, loot beams, quest markers). Use on an open cylinder with UVs. */
export function shaftMat(color: number, strength = 1): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: GU.uTime, uK: { value: strength }, uNoise: GU.uNoise },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime, uK; uniform sampler2D uNoise;
      varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying float vDist;
      void main() {
        vec3 V = normalize(cameraPosition - vW);
        float f = pow(abs(dot(normalize(vN), V)), 1.6);
        float n = texture2D(uNoise, vec2(vUv.x * 2.0, vUv.y * 0.5 - uTime * 0.25)).r;
        float a = f * (0.35 + 0.65 * n) * pow(max(1.0 - vUv.y, 0.0), 1.3) * uK;
        a *= 1.0 - smoothstep(260.0, 420.0, vDist);
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
  });
}

/**
 * Where a body of water meets its bed: `depth` holds metres of water over the ground (negative
 * above the waterline) across the square that starts at (x0, z0) and is `size` metres a side.
 */
export interface Shore { depth: THREE.Texture; x0: number; z0: number; size: number }

/**
 * Flat animated water / molten surface. mode 0 water, 1 slag. Expects a horizontal plane.
 * Water given a `shore` fades out over its bed, shows the bed through the shallows and laps foam
 * at the waterline; without one it is open water edge to edge.
 *
 * Water belongs in the renderer's water scene (`renderer.frame.water`, gfx/ssr.ts), which is drawn over
 * the finished frame. There it reads the frame's half-size copy: what lies under and behind it, bent by
 * its ripples and dyed by the metres of water in the way (`absorb`: what each metre takes of red, green
 * and blue), and what stands over it, by the same march wet ground uses. On the low tier, or in the
 * world's own scene, it is the older water: the sky on top and a tint for the bed.
 */
export function liquidMat(mode: 0 | 1, a: number, b: number, shore?: Shore, bedDepth = 6, absorb: [number, number, number] = [0.5, 0.2, 0.24]): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tScene: WATERU.tScene, uInvRes: WATERU.uInvRes, uVP: WATERU.uVP, uScene: WATERU.uScene, uSteps: WATERU.uSteps,
      uAbsorb: { value: new THREE.Vector3(absorb[0], absorb[1], absorb[2]) },
      uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uTime: GU.uTime, uNoise: GU.uNoise, uMode: { value: mode },
      uSun: { value: new THREE.Vector3(0.3, 0.8, 0.2) }, uSunCol: { value: new THREE.Color(1, 1, 1) }, uSky: { value: new THREE.Color(0.6, 0.75, 0.9) },
      uFogC: { value: new THREE.Color(0.7, 0.75, 0.8) }, uFogD: { value: 0.002 },
      uBedDepth: { value: bedDepth }, uDepth: { value: shore?.depth ?? null }, uShore: { value: new THREE.Vector4(shore?.x0 ?? 0, shore?.z0 ?? 0, shore ? 1 / shore.size : 0, shore ? 1 : 0) },
    },
    // (water writes depth: it is drawn last, and the contact shade is then worked out on its surface, not on the bed under it)
    transparent: mode === 0, depthWrite: true,
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform vec3 uA, uB, uSun, uSunCol, uSky, uFogC; uniform float uTime, uMode, uFogD, uBedDepth; uniform sampler2D uNoise, uDepth; uniform vec4 uShore;
      uniform sampler2D tScene; uniform vec2 uInvRes; uniform vec3 uSteps; uniform mat4 uVP; uniform float uScene; uniform vec3 uAbsorb;
      varying vec3 vW; varying float vDist; varying float vViewZ;
      ${TRACE_GLSL}
      // The copy at uv, from its four texels there, counting only those that lie under the water: rgb, and the
      // metres of water over what is seen (along the eye's own axis). a < 0 when too few of the four do: their
      // share of the weight must pass need (.002: any one will do; .98: every one must). Each texel is held
      // against the surface's depth at its own place on screen, not at this pixel's: iz is 1 / the surface's
      // depth here and g its change per pixel, and on a plane that is exact. So a lily pad, a reed or a
      // wader's chest never counts as bed, however near the surface it stands; and the blend of a figure's
      // depth with the bed's, which is a depth nothing in the scene has, is never made.
      vec4 waterUnder(vec2 uv, float iz, vec2 g, float need) {
        vec2 sz = vec2(textureSize(tScene, 0)), q = uv * sz - .5, f = fract(q);
        ivec2 i = ivec2(floor(q)), top = ivec2(sz) - 1;
        vec2 o = (floor(q) + .5) / (sz * uInvRes) - gl_FragCoord.xy, st = 1. / (sz * uInvRes);
        vec4 acc = vec4(0.); float ws = 0.;
        for (int k = 0; k < 4; k ++) {
          ivec2 e = ivec2(k & 1, k >> 1);
          vec4 t = texelFetch(tScene, clamp(i + e, ivec2(0), top), 0);
          float izt = iz + dot(g, o + vec2(e) * st);
          // (izt <= 0: past the water's horizon, where there is no surface to be under)
          float deep = t.a * izt - 1.;
          float w = (e.x == 1 ? f.x : 1. - f.x) * (e.y == 1 ? f.y : 1. - f.y) * step(0., deep) * step(1e-6, izt);
          acc += vec4(t.rgb, deep / max(izt, 1e-6)) * w; ws += w;
        }
        return ws > need ? acc / ws : vec4(0., 0., 0., -1.);
      }
      #ifdef ENCLOSED_WATER
      uniform sampler2D tDiffuse;
      uniform float uMirrorFade;
      varying vec4 vMirror;
      #endif
      void main() {
        vec2 p = vW.xz;
        vec3 V = normalize(cameraPosition - vW);
        if (uMode < 0.5) {
          vec4 n1 = texture2D(uNoise, p * 0.035 + uTime * vec2(0.012, 0.008));
          vec4 n2 = texture2D(uNoise, p * 0.09 - uTime * vec2(0.02, 0.014));
          // metres of water over the bed; open water where there is no shore map
          float depth = uShore.w > 0.5 ? texture2D(uDepth, (p - uShore.xy) * uShore.z).r : uBedDepth;
          // the waterline breathes in and out a hand's width
          float d = depth + 0.05 * sin(uTime * 0.8 + n1.g * 9.0) - 0.03;
          if (d <= 0.0) discard;
          // broad swell plus two drifting ripple fields, calmer in the shallows
          vec2 sw = vec2(cos(p.x * 0.21 + p.y * 0.13 + uTime * 0.6), cos(p.y * 0.17 - p.x * 0.09 + uTime * 0.45)) * 0.05;
          float ripple = sin(dot(p, vec2(11.2,4.9)) + uTime*1.7 + n1.g*4.0);
          vec2 rp = (n1.rg + n2.gb - 1.0)*0.20 + sw + vec2(.025,.012)*ripple;
          vec3 N = normalize(vec3(rp.x, 1.0, rp.y));
          float fres = pow(1.0 - max(dot(N, V), 0.0), 5.0);
          vec3 R = reflect(-V, N);
          vec3 S = normalize(uSun);
          // Suspended sediment and the bed supply the local colour. Skylight controls its
          // intensity, so a sheltered lake goes dark with its banks at night.
          float deep = 1.0 - exp(-d * .79);
          float skyLight = clamp(dot(uSky,vec3(.21,.72,.07)),.025,1.2);
          vec3 c = mix(uA,uB,deep) * (.15+.85*skyLight) * (.94+.10*n1.g);
          float alpha = mix(.16,.87,deep);
          if (uScene > .5) {
            // What lies under and behind the water, from the frame's copy: looked up a little to the side of
            // where the eye points (further the more water the ray crosses), then dyed by the length of water
            // in the way. Red goes first. Only texels that lie under the surface are read (waterUnder): where
            // the bent look lands on something standing in the water it falls back to the straight one, and
            // where that finds nothing either (the waterline, a sliver between two reeds) the plain picture
            // is dyed by the depth the bed map gives.
            vec2 suv = gl_FragCoord.xy * uInvRes;
            float iz = 1. / vViewZ; vec2 gz = vec2(dFdx(iz), dFdy(iz));
            // (how far to bend comes from the copy's fifth level: a mean depth over some thirty pixels, which a
            // figure standing in the water pulls toward the eye, so the bend dies away on the way to its edge
            // and there is no line where the bent look gives way to the straight one)
            float under = max(textureLod(tScene, suv, 4.).a - vViewZ, 0.);
            vec2 bend = rp * (.55 * min(under, 1.5) / max(vViewZ, 1.)) * vec2(uInvRes.x / uInvRes.y, 1.);
            // (the bent look must be clear of anything standing in the water: a texel beside a figure carries a
            // little of its colour, which next to the figure is its own soft edge and anywhere else is a ghost of it)
            vec4 s1 = waterUnder(suv + bend, iz, gz, .98);
            if (s1.a < 0.) s1 = waterUnder(suv, iz, gz, .002);
            if (s1.a < 0.) s1 = vec4(textureLod(tScene, suv, 0.).rgb, d * vViewZ / (vDist * max(V.y, .2)));
            float through = s1.a * vDist / max(vViewZ, .05);
            vec3 pass = exp(-through * uAbsorb);
            vec3 body = mix(uA,uB,1.-exp(-through*.5)) * (.15+.85*skyLight) * (.94+.10*n1.g);
            c = s1.rgb * pass + body * (1. - pass);
            alpha = 1.;
          }
          float reflectance = .025 + .975*fres;
          vec3 reflected = mix(uFogC,uSky,clamp(R.y*1.7,0.,1.));
          float skyPatch = texture2D(uNoise,R.xz/(max(.16,R.y)+.15)*.19).b;
          reflected *= .82 + .22*skyPatch;
          #ifdef ENCLOSED_WATER
          vec2 uv = vMirror.xy / max(vMirror.w, .001);
          vec2 offset = rp * vec2(.027,.046);
          vec4 yard = texture2D(tDiffuse,clamp(uv+offset,0.,1.));
          reflected = mix(reflected, yard.rgb / max(yard.a,.01), yard.a*uMirrorFade);
          #endif
          if (uScene > .5) {
            // what stands over the water: the banks, a pier, a lamp, whoever wades in it (gfx/ssr.ts)
            // (far off a ripple is smaller than a pixel: its tilt averages out, and a ray per pixel would only sparkle)
            float tilt = .45 / (1. + vDist * .05);
            vec3 Rm = reflect(-V, normalize(vec3(rp.x * tilt, 1., rp.y * tilt)));
            if (Rm.y > .01) {
              // (every pixel starts its march at the same distance. Started at a distance of its own, as wet
              // ground does, each pixel settles the edge of a thin deck or a rail for itself, a little short
              // or a little long, and on water's clear mirror that edge is a saw. Started together they agree,
              // and the edge is a line.)
              vec4 seen = yardTrace(tScene, uVP, vW + vec3(0., .02, 0.), Rm, .3, uSteps.z, int(uSteps.x), int(uSteps.y), .5, 0.);
              reflected = mix(reflected, seen.rgb, seen.a);
            }
          }
          c = mix(c,reflected,reflectance);
          alpha = mix(alpha,1.0,reflectance);
          // sun: a tight core, and a broad path of glitter where ripples catch the light
          float rs = max(dot(R, S), 0.0);
          float spec = pow(rs, 220.0);
          // the path runs from the eye toward the sun: narrow across, long toward and away
          vec3 Rf = reflect(-V, normalize(vec3(rp.x * 0.15, 1.0, rp.y * 0.15)));
          float path = pow(max(dot(normalize(vec3(Rf.x, Rf.y * 0.4, Rf.z)), normalize(vec3(S.x, S.y * 0.4, S.z))), 0.0), 90.0);
          // The sparkle field is cut from noise whose cells are 7 cm of water. That is a few pixels from a
          // walking camera and a white blot the size of a hand from one drawn in close and looking down, so
          // the field is read an octave or more finer as the water's pixels shrink (cells stay near 3 pixels
          // on their long side), two octaves cross-faded.
          vec2 pw = fwidth(p);
          float oct = clamp(log2(.02 / max(max(pw.x, pw.y), 1e-5)), 0., 4.), ok = exp2(floor(oct));
          vec2 q1 = p * 0.23 + uTime * vec2(0.031, -0.019), q2 = p * 0.37 - uTime * vec2(0.023, 0.027);
          // (the gradients are given: the octave steps, and across a step the lookup's own would be a jump)
          vec2 dx = dFdx(p) * ok, dy = dFdy(p) * ok;
          float g1 = textureGrad(uNoise, q1 * ok, dx * 0.23, dy * 0.23).a, g2 = textureGrad(uNoise, q2 * ok, dx * 0.37, dy * 0.37).a;
          float g1b = textureGrad(uNoise, q1 * ok * 2., dx * 0.46, dy * 0.46).a, g2b = textureGrad(uNoise, q2 * ok * 2., dx * 0.74, dy * 0.74).a;
          // near, single sparkles; far, where they are smaller than a pixel, their average
          // far off, crossing swells stand in for the sparkles: seen at a low angle they flatten into
          // the dashes of a glitter path, and they twinkle instead of blurring away with distance
          float sw3 = sin(dot(p, vec2(1.7, 0.6)) + uTime * 1.3 + n1.r * 9.0) + sin(dot(p, vec2(-0.9, 2.3)) - uTime * 1.1 + n2.g * 7.0) + sin(dot(p, vec2(2.9, -1.4)) + uTime * 0.7 + n1.b * 8.0);
          float near = mix(smoothstep(0.4, 0.56, g1 * g2 + path * 0.1), smoothstep(0.4, 0.56, g1b * g2b + path * 0.1), fract(oct));
          float glint = path * mix(near, smoothstep(0.7, 1.5, sw3) * 1.3, smoothstep(7.0, 30.0, vDist));
          // (the core's even part is the sparkles too small to see: where they are seen one by one, they carry it)
          spec *= mix(0.25, 0.04, clamp(oct * .5, 0., 1.)) + 2.0 * near;
          vec3 sun = uSunCol * (spec * 3.0 + glint * 3.2);
          // foam: a lapping line at the waterline and broken rafts drifting over the first half metre
          float lap = fract(d * 1.7 + uTime * 0.11 + n1.g * 0.9);
          float line = smoothstep(0.0, 0.12, lap) * (1.0 - smoothstep(0.12, 0.42, lap)) * (1.0 - smoothstep(0.15, 0.85, d));
          float raft = smoothstep(0.52, 0.72, n2.g + n1.b * 0.35 - d * 0.55) * (1.0 - smoothstep(0.1, 0.7, d));
          float edge = (1.0 - smoothstep(0.05, 0.24, d)) * (0.5 + 0.5 * smoothstep(0.3, 0.6, n2.g));
          float foam = clamp(line * (0.35 + 0.65 * smoothstep(0.35, 0.6, n2.r)) * 0.8 + raft * 0.65 + edge * 0.9, 0.0, 1.0);
          vec3 foamC = (uSky * 0.45 + uSunCol * 0.5 + 0.12);
          c = mix(c, foamC, foam * 0.85);
          alpha = max(alpha, foam * 0.85);
          c += sun * (0.72 - foam * 0.42);
          alpha = max(alpha, clamp(glint + spec, 0.0, 1.0));
          // nothing but a soft fade where the water runs out
          alpha *= smoothstep(0.0, 0.07, d);
          float fog = (1.0 - exp(-vDist * uFogD)) * 0.55;
          gl_FragColor = vec4(mix(c, uFogC, fog), alpha);
        } else {
          float n1 = texture2D(uNoise, p * 0.05 + uTime * vec2(0.01, 0.006)).r;
          float n2 = texture2D(uNoise, p * 0.13 - uTime * vec2(0.012, 0.01)).b;
          float crust = smoothstep(0.38, 0.62, n1 * 0.6 + n2 * 0.4);
          vec3 c = mix(uA * (2.2 + sin(uTime * 1.3 + n1 * 9.0) * 0.5), uB, crust);
          float fog = 1.0 - exp(-vDist * uFogD);
          gl_FragColor = vec4(mix(c, uFogC, fog * (crust * 0.8 + 0.1)), 1.0);
        }
      }`,
  });
}

/** Shared water lighting for open and enclosed water under the same sky. */
export function lightWater(mat: THREE.ShaderMaterial, env: Environment) {
  const u = mat.uniforms;
  u.uFogC.value.copy(env.fog.color); u.uFogD.value = env.fog.density;
  u.uSun.value.copy(env.lightDir); u.uSunCol.value.copy(env.lightColor);
  u.uSky.value.copy(env.sky.u.uHorizon.value).lerp(env.sky.u.uZenith.value, .45);
}
