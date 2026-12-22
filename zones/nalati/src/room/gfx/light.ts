// The light: one model for every surface in the zone (docs/look/LIGHT.md has the interface, for every lane).
//
// A material says what its surface is: its colour, which way it faces (after any normal map), how rough it is, how
// soft, how thin, how shut in, and whether the sun reaches it. `lightSurface` does the rest: a warm key that falls
// off with the angle to the sun, sun coming through thin things from behind, a cool fill from the sky and a warm one
// from the sunlit land, both cut by occlusion, an edge of sky on the shade side, and a highlight whose size is the
// roughness. Because the key follows the normal, a normal map reads.
//
// LIGHT_GLSL is spliced into GLSL_LIGHT (globals.ts), so every fragment shader that includes GLSL_LIGHT has all of
// this and needs no import. It is fragment-only: the normal helpers use screen derivatives.

/**
 * The surface, the light, and the ways to get a normal. Needs GLSL_COMMON before it (the sun, the fills, fires,
 * weather, `saturate`, `luma`).
 */
export const LIGHT_GLSL = /* glsl */ `
// Look dials (G.uLightK): x the fill's gain, y the bounce's, z the rim's, w the highlight's. All 1.
uniform vec4 uLightK;
// 0 on the phone tier, 1 on the desktop's (G.uDetail; the engine writes it). A material cuts its dearest detail by
// it: a second map read, a third plane. It never cuts the thing itself.
uniform float uDetail;

struct Surface {
  vec3 albedo;    // base colour, linear, with no light or shade in it
  vec3 N;         // the normal the light sees: world space, unit length, after any normal map, facing the eye
  float rough;    // 1 chalk .. 0.05 still water: the size of the highlight
  float wrap;     // 0 a hard solid .. 1 a soft mass: how far the key goes round past the edge of the light
  float thin;     // 0 opaque .. 1 a leaf: how much sun comes through from behind
  float sheen;    // 0 .. 1: fuzz that catches the sun at a grazing angle (fur, felt, seed heads)
  float ao;       // 1 open .. 0 shut in: the surface's own occlusion (baked, mapped, or by height in a mass)
  float shadow;   // 1 in the sun .. 0 in cast shadow (sunShadow * cloudShadow)
  float edge;     // 0 .. 1: the shade side's edge is the sky's colour (0) or the surface's own (1: skin, dark hair)
};

/** A surface with every term at its plain value: matte, hard, opaque, open, in the sun. Set what differs. */
Surface surface(vec3 albedo, vec3 N) {
  return Surface(albedo, N, 0.85, 0.0, 0.0, 0.0, 1.0, 1.0, 0.0);
}

/** The key's share on a surface, 0..1: Lambert, wrapped round by s.wrap, cut by cast shadow. Before the sun's colour. */
float lightKey(Surface s) {
  float w = s.wrap * 0.7;
  return saturate((dot(s.N, uSunDir) + w) / (1.0 + w)) * s.shadow;
}

/** What comes from everywhere but the sun: sky from above, the sunlit land from below and beside, cut by occlusion. */
vec3 lightFill(Surface s) {
  float up = s.N.y * 0.5 + 0.5;
  vec3 fill = mix(uAmbGround, uAmbSky, up);
  // a soft mass is lit from inside itself, leaf to leaf and blade to blade: its fill is half grey, or blue sky on a
  // green leaf goes black (the graphics bible, 2.10)
  fill = mix(fill, vec3(luma(fill)), 0.5 * saturate(max(s.wrap, s.thin) * 2.0));
  // the sunlit meadow throws its own colour back up: what faces down or sideways is warm and green, not violet
  vec3 bounce = uSunColor * vec3(0.085, 0.105, 0.04) * (1.0 - up * 0.75);
  // (by night the sky's light is all there is and it comes from everywhere: what is shut in keeps half of what
  // occlusion would cut, or a wood by night is one black mass: Gate 4, B9)
  return (fill * uLightK.x + bounce * uLightK.y) * mix(s.ao, 1.0, 0.5 * uWeather.z);
}

/** The lit colour of a surface at wp: linear, before haze. */
vec3 lightSurface(Surface s, vec3 wp) {
  vec3 V = normalize(uCamPos - wp);
  float ndl = dot(s.N, uSunDir);
  float ndv = saturate(dot(s.N, V));
  // rain: every open surface is darker and glossier
  float wet = uWeather.x * saturate(s.N.y + 0.6);
  vec3 alb = s.albedo * (1.0 - 0.22 * wet);
  float rough = mix(s.rough, min(s.rough, 0.32), wet * 0.8);

  float key = lightKey(s);
  // small hollows are in the key's shade too, half as much as in the fill's
  vec3 col = alb * (lightFill(s) + uSunColor * key * mix(1.0, s.ao, 0.5));

  // sun through a thin thing, seen from its far side: a leaf against the light is brighter and yellower than one
  // lit from the front
  if (s.thin > 0.0) {
    float back = saturate((0.25 - ndl) / 1.25);
    float toward = saturate(dot(V, -uSunDir));
    // (a channel of exactly 0 is floored: pow of 0 is not sound on every GPU, and gave lone white-hot pixels)
    vec3 through = pow(max(alb, vec3(0.002)), vec3(0.75)) * vec3(1.0, 1.0, 0.5);
    col += through * uSunColor * (s.thin * back * (0.45 + 0.55 * toward * toward) * s.shadow * mix(0.6, 1.0, s.ao));
  }

  float fres = pow(1.0 - ndv, 4.0);
  // sheen: fuzz on the edge catches the sun, most when the eye looks toward it
  float against = saturate(dot(-V, uSunDir) * 0.5 + 0.5);
  col += alb * uSunColor * (fres * s.sheen * (0.25 + against) * s.shadow);
  // an edge of sky on the shade side, so a dark form keeps its outline. On a face that edge is a blue line under
  // the nose and along the jaw, and it turns black hair violet: there the edge is in the surface's own colour, as
  // bright as the sky's (s.edge)
  col += mix(uAmbSky, alb * (luma(uAmbSky) * 1.5), s.edge) * (fres * 0.2 * (1.0 - key) * s.ao * uLightK.z);

  // the sun's highlight (GGX, a dielectric), and the sky in what is smooth
  float a = max(rough * rough, 0.03);
  vec3 H = normalize(V + uSunDir);
  float ndh = saturate(dot(s.N, H));
  float ldh = saturate(dot(uSunDir, H));
  float d = ndh * ndh * (a * a - 1.0) + 1.0;
  float spec = a * a / (12.566 * d * d * max(0.1, ldh * ldh) * (rough + 0.5));
  col += uSunColor * (min(spec, 24.0) * 0.04 * saturate(ndl) * s.shadow * mix(1.0, s.ao, 0.5) * uLightK.w);
  float smoothK = (1.0 - rough) * (1.0 - rough);
  vec3 R = reflect(-V, s.N);
  col += mix(uAmbGround, uAmbSky, saturate(R.y * 0.5 + 0.5)) * ((0.04 + 0.96 * fres * (1.0 - ndv)) * smoothK * s.ao * uLightK.w);

  col += alb * fireLight(wp, s.N, s.wrap);
  // lightning: a flat, cold, shadowless flash
  col += alb * vec3(0.75, 0.82, 1.0) * (uWeather.y * 2.2 * (0.4 + 0.6 * (s.N.y * 0.5 + 0.5)));
  return col;
}

// ---- normals. All three read screen derivatives: call them outside any branch that is not the same for the whole
// triangle (an if on a varying, a loop that breaks), or the frame is undefined at the branch's edge.

/**
 * A normal map's normal laid on the surface. N: the surface's own normal (world, unit, facing the eye). wp: the
 * fragment's place. uv: the map's coordinate. t: the map's value as a vector, texture2D(map, uv).xyz * 2.0 - 1.0,
 * +z out of the surface and +y up the image (glTF's way). No tangent attribute: the frame is worked out from how wp
 * and uv change across the screen, so a mirrored uv is right too.
 */
vec3 nrmMap(vec3 N, vec3 wp, vec2 uv, vec3 t) {
  vec3 q0 = dFdx(wp), q1 = dFdy(wp);
  vec2 s0 = dFdx(uv), s1 = dFdy(uv);
  vec3 c1 = cross(q1, N), c0 = cross(N, q0);
  vec3 T = c1 * s0.x + c0 * s1.x;
  vec3 B = c1 * s0.y + c0 * s1.y;
  float sc = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
  return normalize(T * (t.x * sc) + B * (t.y * sc) + N * t.z);
}

/**
 * A normal map with no uv, laid on the world: for ground, rock and bark. The map tiles every 1 / perMetre metres;
 * its r and g are the slope (0.5 flat), k its strength. On the desktop tier it is read on three planes and blended
 * by the way N faces; on the phone tier on the one plane N faces most.
 */
vec3 nrmWorld(sampler2D map, vec3 N, vec3 wp, float perMetre, float k) {
  vec3 p = wp * perMetre;
  vec3 w = abs(N);
  if (uDetail < 0.5) {
    // one plane, with the gradients taken before the choice so the mip is right at the seam
    vec2 uv = w.y >= max(w.x, w.z) ? p.xz : (w.x >= w.z ? p.zy : p.xy);
    vec2 gx = w.y >= max(w.x, w.z) ? dFdx(p.xz) : (w.x >= w.z ? dFdx(p.zy) : dFdx(p.xy));
    vec2 gy = w.y >= max(w.x, w.z) ? dFdy(p.xz) : (w.x >= w.z ? dFdy(p.zy) : dFdy(p.xy));
    vec2 t = (textureGrad(map, uv, gx, gy).xy * 2.0 - 1.0) * k;
    vec3 n = w.y >= max(w.x, w.z) ? vec3(t.x, 0.0, t.y) : (w.x >= w.z ? vec3(0.0, t.y, t.x) : vec3(t.x, t.y, 0.0));
    return normalize(N + n - N * dot(N, n));
  }
  w = w * w * w;
  w /= w.x + w.y + w.z;
  vec2 tx = (texture2D(map, p.zy).xy * 2.0 - 1.0) * k;
  vec2 ty = (texture2D(map, p.xz).xy * 2.0 - 1.0) * k;
  vec2 tz = (texture2D(map, p.xy).xy * 2.0 - 1.0) * k;
  vec3 n = vec3(0.0, tx.y, tx.x) * w.x + vec3(ty.x, 0.0, ty.y) * w.y + vec3(tz.x, tz.y, 0.0) * w.z;
  return normalize(N + n - N * dot(N, n));
}

/**
 * Relief from a height the shader works out itself, with no map: ruts, cracks, pebbles, ripples. h: the height at
 * this fragment in metres (any smooth function of place); k: its strength (1 is true to scale).
 */
vec3 nrmHeight(vec3 N, vec3 wp, float h, float k) {
  vec3 q0 = dFdx(wp), q1 = dFdy(wp);
  float h0 = dFdx(h), h1 = dFdy(h);
  vec3 r0 = cross(q1, N), r1 = cross(N, q0);
  float det = dot(q0, r0);
  vec3 g = sign(det) * (h0 * r0 + h1 * r1);
  return normalize(abs(det) * N - k * g);
}
`;
