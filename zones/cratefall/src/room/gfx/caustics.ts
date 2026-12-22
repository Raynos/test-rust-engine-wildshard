/**
 * Caustics: the net of light that moving water lays on its bed, and throws back up the walls and
 * the undersides of piers that stand beside it. No pass and no draw: a term on the sun's light in
 * the lit ground and world shaders (gfx/lighting.ts), paid only inside a body's bounds.
 *
 * The net is the lines where two drifting fields of the shared noise are equal, each read through a
 * third field that bends the domain, so it has no grid and never repeats in step. It is projected
 * along the sun: a bed point reads the surface where its sun ray came through, so the net slides
 * with depth and with the hour. Under water it goes in before the sun is shaded, so a pier's shadow cuts it; it
 * sharpens over the first hand of depth and softens and dims with every metre after.
 *
 * `uniform vec4 uYardC[5]`, two bodies:
 *  [2i]     centre x, z; half-size x, z (a round body: radius in both)
 *  [2i + 1] water level; 1 round, 0 square; strength (0: no body); how many metres it carries down
 *  [4]      time in seconds (gfx/ssr.ts writes it)
 */
export const CAUS = new Float32Array(5 * 4);

let bodies = 0;
/** Register still water that lays caustics. `hx`, `hz`: half-size in metres (`round`: `hx` is the radius). */
export function addCaustics(x: number, z: number, hx: number, hz: number, level: number, round: boolean, strength = 1, reach = 5) {
  if (bodies >= 2) { console.warn('caustics: only two bodies of water are wired'); return; }
  const o = bodies++ * 8;
  CAUS.set([x, z, hx, round ? hx : hz, level, round ? 1 : 0, strength, reach], o);
}

/** Needs `uYardMap[1]` (the shared noise), `uYard[3]` (the sun) and `uYardW[0].x` (rain) from lighting.ts. */
export const CAUSTIC_GLSL = /* glsl */ `
uniform vec4 uYardC[5];
float yardCausticNet( vec2 p, float soft ) {
  // Light gathers along folds: here, the lines where two drifting fields of the shared noise are equal, taken
  // twice over (two channels, so two nets that cross). Each line is a bright core with a wide skirt, as a
  // fold of focused light is, and a slow third field bends both domains, so nothing lines up with a grid.
  // The noise's cell channel leaves quiet water between brighter patches.
  float t = uYardC[4].x, blur = 1.2 + soft * 2.6;
  vec2 bend = texture2D( uYardMap[1], p * 0.031 + t * vec2( 0.009, -0.007 ) ).rg - 0.5;
  vec4 a = texture2D( uYardMap[1], p * 0.19 + bend * 0.10 + t * vec2( 0.016, 0.009 ), blur );
  vec4 b = texture2D( uYardMap[1], p * 0.27 - bend * 0.08 + vec2( 0.37, 0.61 ) - t * vec2( 0.011, 0.014 ), blur );
  float w = mix( 0.03, 0.11, soft );
  vec2 l = w / ( w + abs( a.gr - b.gr ) );
  l *= l;
  return ( l.x + l.y * 0.8 ) * ( 0.55 + 0.75 * smoothstep( 0.25, 0.8, a.b ) );
}
// x: how much brighter (or, between the lines, dimmer) the sun is here under water; y: sun thrown up from the water onto this face
vec2 yardCaustic( vec3 w, vec3 n ) {
  vec2 o = vec2( 0.0 );
  for ( int i = 0; i < 2; i ++ ) {
    vec4 b = uYardC[ i * 2 ], k = uYardC[ i * 2 + 1 ];
    if ( k.z <= 0.0 ) continue;
    vec2 d = w.xz - b.xy;
    float out_ = k.y > 0.5 ? length( d ) - b.z : max( abs( d.x ) - b.z, abs( d.y ) - b.w );
    float below = k.x - w.y;
    if ( out_ > 2.0 || below < -2.6 || below > k.w + 3.0 ) continue;
    vec2 sun = uYard[3].xz / max( uYard[3].y, 0.3 );
    // rain breaks the surface that focuses the light
    float amt = k.z * ( 1.0 - 0.65 * uYardW[0].x );
    vec2 p = w.xz + sun * abs( below ) + vec2( 0.31, 0.47 ) * below;
    if ( below > 0.0 ) {
      float soft = saturate( below / k.w );
      float net = yardCausticNet( p, soft );
      float m = smoothstep( 0.0, 0.22, below ) * ( 1.0 - soft * soft ) * ( 1.0 - smoothstep( 0.0, 2.0, out_ ) );
      o.x += amt * m * ( net * 1.25 - 0.22 );
    } else {
      // above the waterline: faces that look across or down at the water catch its shimmer
      float h = - below;
      float m = ( 1.0 - smoothstep( 0.3, 2.6, h ) ) * saturate( 1.15 - n.y * 1.6 ) * ( 1.0 - smoothstep( 0.2, 2.0, out_ ) );
      if ( m > 0.0 ) o.y += amt * m * 0.55 * yardCausticNet( p, 0.35 );
    }
  }
  return o;
}`;
