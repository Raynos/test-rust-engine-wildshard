// Sky dome: morning gradient, sun disc + halo, high cirrus, melting into the same fog the world uses.
import * as THREE from 'three';
import { SUN_DIR, shared } from '../../cuts/gfx.ts';

export class Sky {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  constructor(fog: THREE.Fog) {
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      uniforms: { uFogColor: { value: fog.color }, uScatter: { value: 1 }, uTime: shared.uTime, uSun: { value: SUN_DIR }, uCloud: shared.uCloud },
      vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 ); gl_Position = p.xyww; }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uFogColor; uniform float uScatter; uniform float uTime; uniform vec3 uSun; varying vec3 vDir;
        uniform float uCloud;
        float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
        float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
        float fbm( vec2 p ) { float a = 0.5, s = 0.0; for ( int i = 0; i < 4; i ++ ) { s += a * noise( p ); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
        void main() {
          vec3 d = normalize( vDir );
          float h = max( d.y, 0.0 );
          float s = max( dot( d, uSun ), 0.0 );
          vec3 zen = vec3( 0.16, 0.36, 0.8 ) * 1.3;
          vec3 hor = vec3( 0.66, 0.76, 0.9 ) * 1.6;
          vec3 sky = mix( hor, zen, pow( h, 0.5 ) );
          float s2 = s * s, s8 = s2 * s2 * s2 * s2;
          sky += vec3( 1.0, 0.62, 0.3 ) * ( s8 * 0.8 + s8 * s8 * s8 * s8 * 2.2 ) * uScatter;
          // clouds: soft morning cumulus drifting, bright on the side that faces the sun, grey-blue under
          vec2 cuv = d.xz / ( d.y + 0.22 ), drift = vec2( uTime * 0.004, 0.0 );
          float c = fbm( cuv * vec2( 0.9, 1.5 ) + drift ), cs = fbm( cuv * vec2( 0.9, 1.5 ) + drift + uSun.xz * 0.16 );
          float cl = smoothstep( 0.5, 0.7, c ) * smoothstep( 0.02, 0.25, d.y );
          float lit = clamp( ( c - cs ) * 5.0 + 0.55, 0.0, 1.0 );
          vec3 cc = mix( vec3( 0.74, 0.8, 0.95 ) * 1.05, vec3( 2.2, 1.98, 1.72 ), lit ) * ( 0.8 + 0.6 * s8 );
          sky = mix( sky, cc, cl * 0.82 );
          // high thin cirrus above them
          float ci = fbm( cuv * vec2( 0.5, 3.4 ) + 11.0 + drift * 0.5 );
          sky = mix( sky, vec3( 1.9, 1.8, 1.7 ), smoothstep( 0.55, 0.85, ci ) * smoothstep( 0.2, 0.6, d.y ) * 0.3 * ( 1.0 - cl ) );
          // The underside of the passing cloud reaches the sun before the first rain.
          float front = smoothstep(0.19, 0.94, uCloud + (c - 0.5)*0.56);
          vec3 underside = mix(vec3(.27,.34,.43),vec3(.72,.81,.88), 0.42*lit + 0.58*ci);
          sky = mix(sky, underside + s8*vec3(.41,.39,.33), front);
          sky += vec3( 40.0, 28.0, 15.0 ) * smoothstep( 0.99955, 0.9998, s ) * uScatter * (1. - front);
          // haze toward the horizon
          vec3 fogC = uFogColor + vec3( 1.0, 0.62, 0.3 ) * ( s8 * 0.5 + s8 * s8 * s8 * s8 * 0.8 ) * uScatter;
          sky = mix( sky, fogC * 1.25, exp( - h * 5.5 ) * 0.92 );
          if ( d.y < 0.0 ) sky = mix( sky, fogC, ( 1.0 - smoothstep( -0.12, 0.0, d.y ) ) );
          gl_FragColor = vec4( sky, 1.0 );
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
  }
  update(fog: THREE.Fog): void { this.mat.uniforms.uScatter.value = fog.near; }
}
