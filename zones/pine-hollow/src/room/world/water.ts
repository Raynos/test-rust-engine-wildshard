// River, pond and waterfall. The surface mesh is cut from the heightfield wherever water stands above
// ground, so shores always meet the terrain. Stillwater reflects a probe of the actual woods with
// separate near-field reflections of the dock and shoreline torch.
import * as THREE from 'three';
import { SHORE_TORCH } from '../game/stillwater.ts';
import { BREEZE } from './breeze.ts';
import { contacts } from './ripples.ts';
import { Terrain } from './terrain.ts';
import { patchMaterial, shared, tex } from '../../cuts/gfx.ts';
import { heightfield, RIVER_LOWER, RIVER_UPPER, WATERFALL } from './layout.ts';

const NOISE = /* glsl */ `
  float wH( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
  float wN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( wH( i ), wH( i + vec2( 1, 0 ) ), f.x ), mix( wH( i + vec2( 0, 1 ) ), wH( i + vec2( 1, 1 ) ), f.x ), f.y ); }
  float wF( vec2 p ) { return wN( p ) * 0.6 + wN( p * 2.13 + 7.1 ) * 0.3 + wN( p * 4.7 + 3.3 ) * 0.1; }`;

const WAVES = /* glsl */ `
  // Differentiate the smooth value field analytically. Each octave needs only four hashes.
  vec2 wSlope( vec2 p ) {
    vec2 i = floor( p ), f = fract( p ), u = f * f * ( 3.0 - 2.0 * f );
    float a = wH( i ), b = wH( i + vec2( 1, 0 ) ), c = wH( i + vec2( 0, 1 ) ), d = wH( i + vec2( 1, 1 ) );
    return 6.0 * f * ( 1.0 - f ) * vec2( mix( b - a, d - c, u.y ), mix( c - a, d - b, u.x ) );
  }
  // The river changes heading. Crossfade two staggered patches before either can stretch.
  vec2 wAdvect( vec2 p, vec2 flow, float t ) {
    float a = fract( t ), b = fract( t + 0.5 );
    return mix( wSlope( p - a * flow ), wSlope( p - b * flow + 12.3 ), abs( 2.0 * a - 1.0 ) );
  }
  float wFoam( vec2 p, vec2 flow, float t ) {
    float a = fract( t ), b = fract( t + 0.5 );
    return mix( wN( p - a * flow ), wN( p - b * flow + 12.3 ), abs( 2.0 * a - 1.0 ) );
  }
  vec3 wProbe( vec2 p, vec3 ray, vec3 sky ) {
    // Intersect the reflected ray with the sloping shore's approximate tree line.
    // The probe was taken at water level and stores elevation as the rise over horizontal distance.
    vec2 scale = vec2( 0.78, 1.0 );
    vec2 origin = p - vec2( -88.0, 168.0 ), o = origin * scale;
    vec2 dir = normalize( ray.xz + 1e-6 ), d = dir * scale;
    float b = dot( o, d ), a = dot( d, d );
    float dist = max( 0.0, ( sqrt( max( 0.0, b*b + a * ( 44.0*44.0 - dot(o,o) ) ) ) - b ) / a );
    vec2 hit = origin + dir * dist;
    float rise = ray.y * dist / max( 0.01, length( ray.xz ) * length( hit ) );
    vec2 uv = vec2( atan( hit.y, hit.x ) / 6.283185, clamp( rise / 0.67, 0.01, 0.98 ) );
    // Correct derivatives across the azimuth seam before mip selection.
    vec2 dx = dFdx( uv ), dy = dFdy( uv );
    dx.x -= floor( dx.x + 0.5 );
    dy.x -= floor( dy.x + 0.5 );
    vec3 woods = textureGrad( uShore, uv, dx, dy ).rgb;
    // Less sky illumination makes it back through the trees on a wet morning.
    return mix( woods * vec3( 0.75, 0.84, 0.9 ) * ( 1.0 - 0.3 * uWet ), sky, smoothstep( 0.46, 0.66, rise ) );
  }
  // A lamp on a post at a known height. Find the closest approach of the ray in plan,
  // then measure how high the reflection would be at that point.
  vec3 wLamp( vec2 toLight, vec3 ray, float height, vec3 colour, vec3 glow ) {
    float along = dot( toLight, ray.xz ) / max( dot( ray.xz, ray.xz ), 0.0001 );
    float off = length( toLight - ray.xz * along );
    float h = along * ray.y;
    float post = step( 0.0, h ) * ( 1.0 - smoothstep( height - 0.14, height, h ) ) * ( 1.0 - smoothstep( 0.04, 0.13, off ) );
    float lamp = length( vec2( off, h - height ) );
    return mix( colour, vec3( 0.012, 0.009, 0.006 ), 0.86 * post )
      + glow * ( 0.32 * exp( -lamp * 2.9 ) + 2.3 * exp( -lamp * 10.0 ) );
  }
  float wPiles( vec2 origin, vec2 dir, float side ) {
    // Intersect the near or far row of piles. Project the nearest post in that row onto the ray.
    float k = max( 0.0, ( side - origin.x ) / ( abs( dir.x ) < 0.00001 ? 0.00001 : dir.x ) );
    float z = clamp( floor( ( origin.y + dir.y * k ) / 3.4 + 0.5 ), 0.0, 4.0 ) * 3.4;
    vec2 delta = vec2( side, z ) - origin;
    float height = clamp( dot( delta, dir ) / max( dot( dir, dir ), 0.0001 ), 0.0, 1.05 + step( 12.0, z ) * 0.5 );
    return 1.0 - smoothstep( 0.09, 0.22, length( delta - dir * height ) );
  }
  vec3 wDock( vec2 p, vec3 ray, vec3 col ) {
    // Site-local axes from sites.ts dock(). Reflect the deck and canoes at their own heights.
    vec2 axis = normalize( vec2( -23.0, 26.0 ) );
    mat2 frame = mat2( axis.y, axis.x, -axis.x, axis.y );
    vec2 foot = frame * ( p - vec2( -65.0, 142.0 ) );
    vec2 rise = frame * ray.xz / max( 0.001, ray.y );
    vec2 deck = foot + rise * 0.48;
    vec2 rim = min( abs( deck - vec2( 0.0, 6.5 ) ) - vec2( 1.12, 7.5 ),
                    abs( deck - vec2( 1.9, 12.8 ) ) - vec2( 0.95, 1.7 ) );
    float planks = 1.0 - smoothstep( 0.0, 0.28, max( rim.x, rim.y ) );
    vec2 boat = foot + rise * 0.185;
    vec2 local = vec2( 0.48, 2.36 );
    float hull = min( length( ( boat - vec2( -2.0, 10.5 ) ) / local ), length( ( boat - vec2( 2.9, 6.5 ) ) / local ) );
    float dark = max( max( wPiles( foot, rise, -1.05 ), wPiles( foot, rise, 1.05 ) ), max( planks, 1.0 - smoothstep( 0.8, 1.3, hull ) ) );
    col = mix( col, vec3( 0.012, 0.009, 0.006 ), 0.90 * dark );
    return wLamp( vec2( -1.05, 13.8 ) - foot, vec3( frame * ray.xz, ray.y ).xzy, 2.97, col, vec3( 1.0, 0.45, 0.13 ) );
  }`;

export class Water {
  readonly group = new THREE.Group();
  constructor() {
    const hf = heightfield(); const n = hf.n, half = hf.half; const STEP = 2;
    const pos: number[] = [], aux: number[] = [], idx: number[] = []; const ids = new Map<number, number>();
    const segs: [number, number, number, number, number][] = []; // ax, az, dx, dz (unit), halfWidth
    for (const R of [RIVER_UPPER, RIVER_LOWER]) for (let i = 0; i + 1 < R.length; i++) { const a = R[i], b = R[i + 1]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); segs.push([a[0], a[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l, (a[3] + b[3]) / 2]); segs.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (b[0] - a[0]) / l, (b[1] - a[1]) / l, (a[3] + b[3]) / 2]); }
    const vert = (i: number, j: number): number => {
      const k = j * n + i; let v = ids.get(k); if (v !== undefined) return v;
      const x = i - half, z = j - half; const wy = hf.waterY[k]; const depth = wy - hf.h[k];
      let best = 1e9, fx = 0, fz = 0, hw = 6; for (const s of segs) { const d = (s[0] - x) ** 2 + (s[1] - z) ** 2; if (d < best) { best = d; fx = s[2]; fz = s[3]; hw = s[4]; } }
      const speed = Math.max(0.04, Math.min(1, 5 / hw) ** 1.6);
      v = pos.length / 3; pos.push(x, wy, z); aux.push(depth, fx * speed, fz * speed); ids.set(k, v); return v;
    };
    for (let j = STEP; j < n - STEP; j += STEP) for (let i = STEP; i < n - STEP; i += STEP) {
      const k = j * n + i; const rd = Math.min(hf.riverDist[k], hf.riverDist[k + STEP], hf.riverDist[k + STEP * n], hf.riverDist[k + STEP * n + STEP]);
      if (rd > 1.6) continue;
      // skip cells whose corners belong to different water levels (the waterfall lip)
      const w0 = hf.waterY[k], w1 = hf.waterY[k + STEP], w2 = hf.waterY[k + STEP * n], w3 = hf.waterY[k + STEP * n + STEP];
      if (Math.max(w0, w1, w2, w3) - Math.min(w0, w1, w2, w3) > 3 || Math.min(w0, w1, w2, w3) < -100) continue;
      const a = vert(i, j), b = vert(i + STEP, j), c = vert(i, j + STEP), d = vert(i + STEP, j + STEP);
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aWater', new THREE.Float32BufferAttribute(aux, 3));
    g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
    const mat = new THREE.MeshStandardMaterial({ color: 0x0b1a16, roughness: 0.07, metalness: 0, transparent: true, depthWrite: false });
    // The upper hemisphere strip is baked by scripts/bake-stillwater.mjs.
    const shore = tex('tex/stillwater.webp', true, false);
    shore.wrapS = THREE.RepeatWrapping;
    patchMaterial(mat, {
      key: 'water', canopy: true,
      uniforms: {
        uShore: { value: shore }, uContact: { value: contacts },
        uTorch: { value: new THREE.Vector3(SHORE_TORCH.x, Terrain.heightAt(SHORE_TORCH.x, SHORE_TORCH.z) + 0.674, SHORE_TORCH.z) },
        uFall: { value: new THREE.Vector3(WATERFALL.bottom[0], WATERFALL.bottom[2], WATERFALL.width) },
      },
      vertexPars: 'attribute vec3 aWater; varying vec3 vWater;', vertexMain: 'vWater = aWater;',
      fragmentPars: `varying vec3 vWater; vec3 phWN; float phRing; uniform vec3 uFall; uniform vec3 uTorch; uniform sampler2D uShore; uniform vec4 uWind; uniform vec4 uContact[${contacts.length}]; ${BREEZE} ${NOISE} ${WAVES}`,
      fragmentColor: /* glsl */ `
        float wDepth = max( vWater.x, 0.0 );
        diffuseColor.rgb = mix( vec3( 0.082, 0.069, 0.042 ), vec3( 0.004, 0.022, 0.024 ), smoothstep( 0.0, 1.6, wDepth ) );
        diffuseColor.a = mix( 0.3, 0.93, smoothstep( 0.0, 1.1, wDepth ) );`,
      fragmentNormal: /* glsl */ `
        {
          vec2 fl = vWater.yz; vec2 p = vPhWorld.xz;
          float t = uTime;
          float speed = length( fl );
          float flood = 1.0 - smoothstep( uFall.z * 0.3, uFall.z * 2.2, length( p - uFall.xy ) );
          float chop = smoothstep( 0.11, 0.86, speed ) + 0.55 * flood;
          float fetch = wN( p * 0.16 - t * uWind.xy * 0.18 );
          float gust = ( 0.35 + 1.3 * fetch ) * ( 0.65 + uWind.z + uWet * 0.7 );
          // Capillary ripples travel across a slow swell. Fade them before they alias at grazing angles.
          vec2 dx = dFdx( p ), dy = dFdy( p );
          float footprint = max( length( dx ), length( dy ) );
          vec2 swell = wAdvect( p * 0.67 - uWind.xy * t * 0.31, fl * 2.8, t * 0.23 );
          vec2 crosswind = wAdvect( p * 1.9 + vec2( -0.4, 0.16 ) * t, fl * 5.0, t * 0.32 );
          vec2 fine = wSlope( p * vec2( 3.3, 5.6 ) - t * vec2( 0.55, 0.74 ) );
          vec2 slope = swell * 0.60 + crosswind * 0.52 * ( 1.0 - smoothstep( 0.13, 0.55, footprint ) )
             + fine * 0.32 * ( 1.0 - smoothstep( 0.05, 0.2, footprint ) );
          float amp = ( (0.019 + 0.015 * phBreeze(p)) * gust + 0.10 * chop ) * mix( 0.5, 1.0, smoothstep( 0.0, 0.5, wDepth ) );
          slope *= amp;
          phRing = 0.0;
          if ( uWet > 0.001 && footprint < 0.24 ) {
            // The narrow highlight and the wider wake travel together. Filter across the
            // radius of the drop, so even shallow views retain the two ends of each oval.
            vec2 wet = p + swell * 0.12;
            vec2 cell = floor( wet );
            float beat = t * 0.94 + wH( cell ), age = fract( beat );
            cell += floor( beat ) * 1.71;
            float size = wH( cell + 1.25 );
            float extent = 0.2 + 0.14 * size;
            vec2 centre = extent + ( 1.0 - 2.0 * extent ) * vec2( wH( cell + 4.8 ), wH( cell - 2.7 ) );
            vec2 delta = fract( wet ) - centre;
            float r = length( delta );
            vec2 radial = delta / max( r, 0.01 );
            float px = abs( dot( radial, dx ) ) + abs( dot( radial, dy ) );
            float width = 0.009 + min( 0.021, px * 0.48 );
            float wave = ( r - age * extent * 1.12 ) / width;
            float life = smoothstep( 0.0, 0.065, age ) * ( 1.0 - smoothstep( 0.27, 0.74, age ) );
            float envelope = life * uWet * ( 1.0 - smoothstep( 0.015, 0.115, px ) )
                * ( 1.0 - smoothstep( 0.08, 0.24, footprint ) ) * ( 1.0 - smoothstep( extent - 0.04, extent, r ) );
            slope += radial * ( 0.085 * sin( wave * 1.3 ) * exp( -0.22 * wave * wave ) * envelope );
            float glint = 0.58 + 0.42 * clamp( dot( radial, uWind.xy ) + crosswind.y, -1.0, 1.0 );
            phRing = envelope * ( glint + 0.25 * size ) * ( exp( -wave * wave ) + 0.33 * exp( -( wave + 2.9 ) * ( wave + 2.9 ) ) );
          }
          // Wake pairs leave an actual point of impact. Perturb the
          // normal before the reflection lookup, including the glint.
          for (int i = 0; i < ${contacts.length}; i++) {
            vec4 impulse = uContact[i];
            float age = t - impulse.z;
            if (age >= 0.0 && age < 2.25) {
              vec2 d = p - impulse.xy;
              float r = length(d);
              float gap = r - 1.46*age;
              if (abs(gap + 0.12) < 0.48) {
                vec2 axis = d / max(0.025, r);
                float px = abs(dot(axis,dx)) + abs(dot(axis,dy));
                float a = impulse.w * (1.0-smoothstep(0.08,2.25,age))
                        * (1.0-smoothstep(0.04,0.22,px)) * smoothstep(0.01,0.11,wDepth);
                float wave = gap / (0.067 + 0.026*age + 0.22*px);
                float decay = a * exp(-0.22 * (wave+0.72)*(wave+0.72));
                slope -= 0.22 * axis * sin(wave*2.55) * decay;
                phRing += 0.58 * decay * exp(-wave*wave);
              }
            }
          }
          phWN = normalize( vec3( -slope.x, 1.0, -slope.y ) );
          normal = normalize( ( viewMatrix * vec4( phWN, 0.0 ) ).xyz );
        }`,
      fragmentEnd: /* glsl */ `
        {
          vec3 V = normalize( cameraPosition - vPhWorld );
          vec3 R = reflect( -V, phWN ); R.y = abs( R.y );
          float F = 0.03 + 0.97 * pow( clamp( 1.0 - dot( phWN, V ), 0.0, 1.0 ), 5.0 );
          vec3 sky = mix( vec3( 1.05, 0.9, 0.68 ), vec3( 0.3, 0.42, 0.6 ), pow( R.y, 0.55 ) );
          float az = atan( R.z, R.x );
          float tl = 0.36 + 0.34 * wN( vec2( az * 5.0, 1.7 ) ) + 0.1 * wN( vec2( az * 23.0, 4.1 ) );
          vec3 trees = mix( vec3( 0.009, 0.017, 0.014 ), vec3( 0.045, 0.07, 0.035 ), smoothstep( 0.0, tl, R.y ) );   // lit crowns over dark trunks
          // (a hard line between crowns and a full bright sky lay on the river as white blobs: the sky comes through
          // gaps in the boughs, dimmer, and the line is soft)
          float gap = smoothstep( 0.3, 0.75, wN( vec2( az * 9.0, R.y * 13.0 ) ) );
          vec3 refl = mix( trees, sky * 0.62, smoothstep( tl - 0.1, tl + 0.26, R.y ) * mix( 0.3, 1.0, gap ) );
          float lake = 1.0 - smoothstep( 32.0, 43.0, length( ( vPhWorld.xz - vec2( -88.0, 168.0 ) ) * vec2( 0.78, 1.0 ) ) );
          vec3 pond = wProbe( vPhWorld.xz, R, sky );
          if ( lake > 0.0 && textureSize( uShore, 0 ).x > 1 ) {
            pond = wDock( vPhWorld.xz, R, pond );
            vec2 toFlame = uTorch.xz - vPhWorld.xz;
            float torch = ( 1.0 - smoothstep( 22.0, 38.0, length( toFlame ) ) ) *
                ( 1.15 + 0.13 * sin( 5.3 * uTime ) + 0.08 * sin( 8.53 * uTime ) );
            // Avoid a second unbroken specular image from the real lamp.
            // Ripples split the reflection into low orange highlights.
            float nearTorch = 1. - smoothstep(2.,7.,length(toFlame));
            float wave = dot(vPhWorld.xz,vec2(.51,.86))*61. - 4.6*uTime;
            float ridges = .5 + .5*sin(wave + 1.3*sin(wave*.48+uTime) + 35.*phWN.x);
            float bands = mix(.16,.97,smoothstep(.26,.85,ridges));
            float gain = nearTorch * (1. - smoothstep(.35,2.6,fwidth(wave)));
            // The point source can otherwise leave a white disc beneath
            // the reflected flame. Bound its energy before the HDR curve.
            vec3 direct = max(reflectedLight.directSpecular,vec3(0.));
            float glint = dot(direct,vec3(.45,.4,.15));
            vec3 brokenGlint = vec3(1.,.31,.056) * (glint / (.47+glint))
                  * (.04 + .39*pow(bands,3.)) * gain;
            outgoingLight += nearTorch * (brokenGlint - direct);
            vec3 broken = normalize(R + vec3(.049*gain*(ridges-.5),.028*gain*(bands-.5),0.));
            pond = wLamp( toFlame, broken, uTorch.y, pond, vec3(.91,.21,.024) * torch * mix(.84,bands,gain) );
            refl = mix( refl, pond, lake );
          }
          // the fall, mirrored: a bright column on the water toward it
          vec2 toF = uFall.xy - vPhWorld.xz; float dF = length( toF );
          float fcol = smoothstep( 0.965, 0.998, dot( normalize( R.xz + 1e-4 ), toF / max( dF, 0.01 ) ) ) * smoothstep( 0.02, 0.16, R.y ) * ( 1.0 - smoothstep( 0.35, 0.95, R.y ) ) * ( 1.0 - smoothstep( 12.0, 70.0, dF ) );
          refl = mix( refl, vec3( 0.78, 0.85, 0.87 ), fcol * 0.85 );
          // sunlit canopy shade also dims the reflection a little so the pond sits in its hollow
          outgoingLight = mix( outgoingLight, refl, F ) + vec3( 0.095, 0.13, 0.155 ) * phRing;
          diffuseColor.a = max( diffuseColor.a, F );
          // foam: shoreline lace on flowing water, streaks in rapids
          float sp = length( vWater.yz );
          float lace = ( 1.0 - smoothstep( 0.06, 0.2, wDepth ) ) * smoothstep( 0.0, 0.05, wDepth ) * smoothstep( 0.35, 0.75, wFoam( vPhWorld.xz * 3.2, vWater.yz * 4.0, uTime * 0.32 ) );
          float streak = smoothstep( 0.77, 0.96, wFoam( vPhWorld.xz * 2.6, vWater.yz * 7.0, uTime * 0.5 ) ) * smoothstep( 0.35, 0.9, sp );
          // the plunge: churned white under the fall, breaking into drifting rafts further out
          vec2 fd = vPhWorld.xz - uFall.xy; float fr = length( fd );
          float churn = ( 1.0 - smoothstep( uFall.z * 0.25, uFall.z * 1.5, fr ) ) * smoothstep( 0.3, 0.62, wF( vPhWorld.xz * 1.5 - fd / max( fr, 0.1 ) * uTime * 0.8 ) + 0.55 * ( 1.0 - smoothstep( 0.0, uFall.z * 0.7, fr ) ) );
          // Slow banks catch a broken scatter of seeds, not a continuous ring of white.
          float pollen = smoothstep( 0.86, 0.98, wN( vPhWorld.xz * 48.0 + 0.23 * sin( uTime * 1.1 ) ) );
          pollen *= ( 1.0 - smoothstep( 0.02, 0.06, length( dFdy( vPhWorld.xz ) ) ) ) * ( 1.0 - smoothstep( 0.15, 0.85, wDepth ) );
          float foam = clamp( lace * ( 0.10 + sp ) + streak * 0.5 + churn + pollen * 0.48, 0.0, 1.0 );
          outgoingLight = mix( outgoingLight, vec3( 0.85, 0.9, 0.9 ) * ( 0.35 + 0.65 * dot( reflectedLight.directDiffuse, vec3( 0.33 ) ) * 6.0 ), foam );
          diffuseColor.a = max( diffuseColor.a, foam ) * smoothstep( 0.0, 0.044, wDepth );
        }`,
    });
    const mesh = new THREE.Mesh(g, mat); mesh.renderOrder = 2; mesh.receiveShadow = true; mesh.name = 'water';
    this.group.add(mesh);
    this.group.add(this.fall());
    this.group.name = 'water';
  }

  /** Spray at the fall's foot: soft sprites that rise, drift and thin out. One draw. */
  private mist(bx: number, by: number, bz: number, px: number, pz: number, w: number): THREE.Points {
    const n = 40, pos = new Float32Array(n * 3), aux = new Float32Array(n * 3); let seed = 7;
    const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < n; i++) {
      const s = (rnd() - 0.5) * w * 1.3, f = (rnd() - 0.3) * 2.4;
      pos[i * 3] = bx + px * s - pz * f; pos[i * 3 + 1] = by + 0.2; pos[i * 3 + 2] = bz + pz * s + px * f;
      aux[i * 3] = rnd(); aux[i * 3 + 1] = 2.6 + rnd() * 3.2; aux[i * 3 + 2] = 0.5 + rnd() * 0.5;   // phase, size (m), strength
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aMist', new THREE.BufferAttribute(aux, 3));
    const u = { uTime: shared.uTime, uH: { value: 900 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec3 aMist; uniform float uTime; uniform float uH; varying float vA;
        void main() {
          float life = fract( aMist.x + uTime * ( 0.07 + 0.05 * aMist.z ) );
          vec3 p = position + vec3( sin( aMist.x * 40.0 + uTime * 0.3 ) * 0.5 * life, life * ( 2.2 + 2.6 * aMist.z ), cos( aMist.x * 31.0 + uTime * 0.25 ) * 0.5 * life );
          vec4 mv = modelViewMatrix * vec4( p, 1.0 ); gl_Position = projectionMatrix * mv;
          float d = max( - mv.z, 0.01 );
          gl_PointSize = min( aMist.y * ( 0.6 + 0.9 * life ) * projectionMatrix[ 1 ][ 1 ] * uH * 0.5 / d, 420.0 );
          vA = aMist.z * smoothstep( 0.0, 0.15, life ) * ( 1.0 - life ) * smoothstep( 1.5, 5.0, d );
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main() { float r = length( gl_PointCoord - 0.5 ) * 2.0, a = pow( max( 0.0, 1.0 - r ), 1.7 ); gl_FragColor = vec4( vec3( 0.86, 0.9, 0.9 ), a * vA * 0.5 ); }`,
    });
    const p = new THREE.Points(g, mat); p.name = 'waterfall:mist'; p.frustumCulled = false; p.renderOrder = 4;
    const sz = new THREE.Vector2(); p.onBeforeRender = (r) => { u.uH.value = r.getDrawingBufferSize(sz).y; };
    return p;
  }

  /** Mossfall: a curved sheet from the upper river to the plunge pool, scrolling streaks, additive mist cards. */
  private fall(): THREE.Mesh {
    const [tx, tz, ty] = WATERFALL.top, [bx, bz, by] = WATERFALL.bottom; const w = WATERFALL.width;
    const dx = bx - tx, dz = bz - tz; const l = Math.hypot(dx, dz); const ux = dx / l, uz = dz / l; const px = -uz, pz = ux;
    const pos: number[] = [], uv: number[] = [], idx: number[] = []; const N = 30, M = 16;
    // three sheets one behind another (a thin veil in front, the body, a broken curtain behind), so the
    // fall has depth as the eye moves; u counts 0..1 across each sheet, +2 per sheet to shift its noise
    for (const [k, fwd, wide] of [[0, 0, 1], [1, 0.35, 0.82], [2, -0.3, 1.12]] as const) {
      const base = pos.length / 3;
      for (let i = 0; i <= N; i++) {
        const t = i / N; // parabolic arc: run out, then fall
        const out = Math.min(1, t * 1.7) * l * 0.55 + t * l * 0.25 + fwd * (0.4 + t), y = ty - (ty - by) * t * t;
        for (let j = 0; j <= M; j++) { const s = (j / M - 0.5) * w * wide * 1.3 * (1 + t * 0.25); pos.push(tx + ux * out + px * s, y + 0.05, tz + uz * out + pz * s); uv.push(j / M + k * 2, t); }
      }
      for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = base + i * (M + 1) + j, b = a + 1, c = a + M + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0xdfeeee, roughness: 0.35, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    patchMaterial(mat, {
      key: 'fall', canopy: true, fragmentPars: NOISE,
      fragmentColor: /* glsl */ `
        {
          vec2 u = vMapUv; float t = uTime, lay = floor( u.x * 0.5 ), ux = fract( u.x * 0.5 ) * 2.0;
          // strands: narrow across, long down the fall, each layer falling at its own pace; the water
          // holds together at the lip and tears into strands and gaps as it drops
          float sp = 2.4 + lay * 0.5;
          float s = wF( vec2( u.x * 34.0, u.y * 2.6 - t * sp ) ) * 0.5 + wF( vec2( u.x * 95.0, u.y * 5.5 - t * sp * 1.5 ) ) * 0.3 + wF( vec2( u.x * 9.0 + 3.0, u.y * 1.1 - t * sp * 0.6 ) ) * 0.34;
          // a ragged edge: the sheet is not a ribbon
          float rag = 0.1 + 0.1 * wF( vec2( u.y * 3.0 - t * 0.7, lay * 7.0 ) );
          float edge = smoothstep( 0.0, rag, ux ) * ( 1.0 - smoothstep( 1.0 - rag, 1.0, ux ) );
          float tear = mix( 0.16, 0.44, smoothstep( 0.05, 0.9, u.y ) ) + lay * 0.05;
          float body = smoothstep( tear, tear + 0.22, s );
          float white = smoothstep( tear + 0.06, tear + 0.3, s );
          diffuseColor.rgb = mix( vec3( 0.36, 0.48, 0.5 ), vec3( 1.15, 1.18, 1.2 ), white );
          diffuseColor.a = edge * body * mix( 0.5, 0.96, white ) * smoothstep( 0.0, 0.04, u.y ) * mix( 1.0, 0.8, lay * 0.5 );
        }`,
    });
    mat.defines = { ...(mat.defines ?? {}), USE_UV: '' };
    mat.map = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); mat.map.needsUpdate = true;
    const m = new THREE.Mesh(g, mat); m.renderOrder = 3; m.name = 'waterfall';
    m.add(this.mist(bx, by, bz, px, pz, w));
    return m;
  }
}
