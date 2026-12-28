// Atmosphere dressing: sun shafts slanting through the trunks and drifting motes that catch the light.
import * as THREE from 'three';
import { SUN_DIR, shared } from '../../cuts/gfx.ts';
import { groundHeight, heightfield, GRID_HALF } from './layout.ts';
import { mulberry32 } from '../core/noise.ts';
import { keepOut } from './plan.ts';

export class Atmos {
  readonly group = new THREE.Group();
  readonly shaftMat: THREE.ShaderMaterial;
  readonly moteMat: THREE.ShaderMaterial;
  private motes: THREE.Points;

  constructor(phone: boolean) {
    // --- shafts: quads stretched along the sun direction, turned toward the camera -------------
    const N = phone ? 150 : 240;
    const rnd = mulberry32(31337);
    const hf = heightfield();
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    const base = new Float32Array(N * 4), dims = new Float32Array(N * 4);
    let n = 0, guard = 0;
    while (n < N && guard++ < 20000) {
      const x = (rnd() * 2 - 1) * (GRID_HALF - 70), z = (rnd() * 2 - 1) * (GRID_HALF - 70);
      const k = Math.round(z + hf.half) * hf.n + Math.round(x + hf.half);
      // favour paths, banks and clearings where the canopy opens
      const open = (hf.pathDist[k] < 9 ? 0.5 : 0) + (hf.riverDist[k] < 12 ? 0.5 : 0) + hf.clear[k] * 0.6 + 0.12;
      if (rnd() > open) continue;
      if (keepOut(x, z, 4)) continue; // no shaft of sun stands inside a building (src/world/plan.ts)
      base[n * 4] = x; base[n * 4 + 1] = groundHeight(x, z) - 0.5; base[n * 4 + 2] = z; base[n * 4 + 3] = rnd() * 100;
      dims[n * 4] = 1.6 + rnd() * 4.2; dims[n * 4 + 1] = 42 + rnd() * 40; dims[n * 4 + 2] = 0.45 + rnd() * 0.55; dims[n * 4 + 3] = rnd();
      n++;
    }
    g.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 4));
    g.setAttribute('aDims', new THREE.InstancedBufferAttribute(dims, 4));
    g.instanceCount = n;
    this.shaftMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: shared.uTime, uSun: { value: SUN_DIR }, uAmt: { value: 1 }, uColor: { value: new THREE.Color(1.0, 0.74, 0.42) } },
      vertexShader: /* glsl */ `
        attribute vec4 aBase; attribute vec4 aDims;
        uniform vec3 uSun; uniform float uTime;
        varying vec2 vUv; varying float vA; varying float vSeed;
        void main() {
          vec3 b = aBase.xyz;
          vec3 axis = uSun;
          vec3 toCam = normalize( cameraPosition - ( b + axis * aDims.y * 0.4 ) );
          vec3 side = normalize( cross( axis, toCam ) );
          vec3 wp = b + axis * ( position.y * aDims.y ) + side * ( position.x * aDims.x * ( 0.75 + 0.5 * position.y ) );
          vUv = uv; vSeed = aBase.w;
          vec3 vd = normalize( wp - cameraPosition );
          float fwd = max( dot( vd, uSun ), 0.0 );
          float dist = distance( cameraPosition, b + axis * aDims.y * 0.3 );
          // forward scattering: beams blaze when you look toward the sun, stay faint from the side
          vA = aDims.z * ( 0.2 + 1.5 * fwd * fwd ) * ( 1.0 - smoothstep( 60.0, 170.0, dist ) ) * smoothstep( 3.0, 14.0, dist );
          vA *= 0.75 + 0.25 * sin( uTime * 0.23 + aBase.w );
          gl_Position = projectionMatrix * viewMatrix * vec4( wp, 1.0 );
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uAmt; uniform float uTime; varying vec2 vUv; varying float vA; varying float vSeed;
        float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
        float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
        void main() {
          float x = vUv.x * 2.0 - 1.0;
          float streak = 0.55 + 0.45 * noise( vec2( vUv.x * 7.0 + vSeed, vSeed ) ) ;
          float prof = exp( - x * x * 3.2 ) * streak;
          float along = smoothstep( 0.0, 0.1, vUv.y ) * ( 1.0 - smoothstep( 0.45, 1.0, vUv.y ) );
          float dust = 0.8 + 0.2 * noise( vec2( vUv.x * 3.0 + vSeed, vUv.y * 14.0 - uTime * 0.05 ) );
          gl_FragColor = vec4( uColor * prof * along * dust * vA * uAmt * 0.3, 1.0 );
        }`,
    });
    const shafts = new THREE.Mesh(g, this.shaftMat);
    shafts.frustumCulled = false; shafts.renderOrder = 5;
    this.group.add(shafts);

    // --- motes: a wrapping volume of specks around the camera -----------------------------------
    const M = phone ? 320 : 600;
    const mp = new Float32Array(M * 3), ms = new Float32Array(M);
    for (let i = 0; i < M; i++) { mp[i * 3] = rnd(); mp[i * 3 + 1] = rnd(); mp[i * 3 + 2] = rnd(); ms[i] = rnd(); }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    mg.setAttribute('aSeed', new THREE.BufferAttribute(ms, 1));
    this.moteMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uTime: shared.uTime, uSun: { value: SUN_DIR }, uColor: { value: new THREE.Color(1.0, 0.86, 0.6) }, uAmt: { value: 1 }, uPx: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aSeed; uniform float uTime; uniform vec3 uSun; uniform float uPx;
        varying float vA;
        void main() {
          vec3 box = vec3( 26.0, 14.0, 26.0 );
          // Integrate the oscillation. Multiplying a changing velocity by
          // elapsed time made pollen streak past after a long play session.
          vec3 drift = vec3( -0.58*cos( uTime * 0.21 + aSeed * 40.0 ),
            -0.031*uTime, 0.72*sin( uTime * 0.17 + aSeed * 31.0 ) );
          vec3 p = position * box + drift + vec3( sin( uTime * 0.6 + aSeed * 90.0 ), cos( uTime * 0.5 + aSeed * 70.0 ), 0.0 ) * 0.25;
          p = mod( p - cameraPosition, box ) - box * 0.5 + cameraPosition;
          vec4 mv = viewMatrix * vec4( p, 1.0 );
          float d = - mv.z;
          vec3 vd = normalize( p - cameraPosition );
          float fwd = max( dot( vd, uSun ), 0.0 );
          float tw = 0.5 + 0.5 * sin( uTime * ( 1.0 + aSeed * 2.0 ) + aSeed * 50.0 );
          vA = ( 0.12 + 0.9 * fwd * fwd * fwd ) * tw * ( 1.0 - smoothstep( 6.0, 13.0, d ) ) * smoothstep( 0.4, 1.6, d );
          vec3 edge = abs(p-cameraPosition)/(box*.5);
          vA *= 1.0-smoothstep(.8,1.,max(edge.x,max(edge.y,edge.z)));
          gl_PointSize = uPx * ( 0.9 + aSeed * 1.6 ) / max( d, 0.5 );
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uAmt; varying float vA;
        void main() { vec2 c = gl_PointCoord - 0.5; float a = ( 1.0 - smoothstep( 0.05, 0.5, length( c ) ) ); gl_FragColor = vec4( uColor * a * vA * uAmt * 1.6, 1.0 ); }`,
    });
    // --- soft rain: thin streaks falling through the same wrapping volume ------------------------
    const RN = phone ? 900 : 1600;
    const rp = new Float32Array(RN * 6), re = new Float32Array(RN * 2);
    for (let i = 0; i < RN; i++) { const x = rnd(), y = rnd(), z = rnd(); rp.set([x, y, z, x, y, z], i * 6); re[i * 2 + 1] = 1; }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    rg.setAttribute('aEnd', new THREE.BufferAttribute(re, 1));
    this.rainMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { uTime: shared.uTime, uAmt: { value: 0 }, uColor: { value: new THREE.Color(0.62, 0.7, 0.78) } },
      vertexShader: /* glsl */ `
        attribute float aEnd; uniform float uTime; uniform float uAmt; varying float vA;
        void main() {
          vec3 box = vec3( 24.0, 16.0, 24.0 );
          float seed = fract( position.x * 7.31 + position.z * 3.17 );
          vec3 p = position * box;
          p.y -= uTime * ( 9.5 + seed * 4.0 );
          p.xz += uTime * vec2( 1.1, 0.45 );
          p = mod( p - cameraPosition, box ) - box * 0.5;
          float near = length( p.xz );
          p += cameraPosition;
          p += aEnd * vec3( 0.043, - 0.38 - seed * 0.16, 0.018 );
          vec4 mv = viewMatrix * vec4( p, 1.0 );
          float d = - mv.z;
          vA = smoothstep(seed-.06,seed+.06,uAmt)*smoothstep(.5,2.5,d)*(1.-smoothstep(8.,12.,near))*(1.-aEnd*.7);
          vA *= 1.-smoothstep(6.8,7.95,abs(p.y-cameraPosition.y));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uAmt; varying float vA;
        void main() { gl_FragColor = vec4( uColor, vA * 0.34 * min( 1.0, uAmt * 2.0 ) ); }`,
    });
    this.rainLines = new THREE.LineSegments(rg, this.rainMat);
    this.rainLines.frustumCulled = false; this.rainLines.renderOrder = 7; this.rainLines.visible = false;
    this.group.add(this.rainLines);
    this.motes = new THREE.Points(mg, this.moteMat);
    this.motes.frustumCulled = false; this.motes.renderOrder = 6;
    this.group.add(this.motes);
  }

  /** 0 dry .. 1 a steady soft rain */
  rain = 0;
  private rainMat!: THREE.ShaderMaterial; private rainLines!: THREE.LineSegments;

  update(pxHeight: number, amount: number): void {
    this.rainLines.visible = this.rain > 0.01; this.rainMat.uniforms.uAmt.value = this.rain;
    amount *= 1 - this.rain * 0.8;
    this.moteMat.uniforms.uPx.value = pxHeight * 0.022;
    this.moteMat.uniforms.uAmt.value = amount;
    this.shaftMat.uniforms.uAmt.value = amount;
  }
}
