// River, pond and waterfall. The surface mesh is cut from the heightfield wherever water stands above
// ground, so shores always meet the terrain; shading is depth-tinted with fake sky/treeline reflections.
import * as THREE from 'three';
import { patchMaterial, shared } from '../../cuts/gfx.ts';
import { heightfield, RIVER_LOWER, RIVER_UPPER, WATERFALL } from './layout.ts';

const NOISE = /* glsl */ `
  float wH( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
  float wN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( wH( i ), wH( i + vec2( 1, 0 ) ), f.x ), mix( wH( i + vec2( 0, 1 ) ), wH( i + vec2( 1, 1 ) ), f.x ), f.y ); }
  float wF( vec2 p ) { return wN( p ) * 0.6 + wN( p * 2.13 + 7.1 ) * 0.3 + wN( p * 4.7 + 3.3 ) * 0.1; }`;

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
      v = pos.length / 3; pos.push(x, wy, z); aux.push(depth, fx * speed, fz * speed, 0); ids.set(k, v); return v;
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
    // 1 where the water runs another way at the next corner: there the shader's ripples may not drift for good, or they are squeezed into stripes.
    for (let t = 0; t < idx.length; t += 3) if ([1, 2].some((k) => [1, 2].some((c) => Math.abs(aux[idx[t + k] * 4 + c] - aux[idx[t] * 4 + c]) > 1e-4))) for (let k = 0; k < 3; k++) aux[idx[t + k] * 4 + 3] = 1;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aWater', new THREE.Float32BufferAttribute(aux, 4));
    g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
    const mat = new THREE.MeshStandardMaterial({ color: 0x0b1a16, roughness: 0.07, metalness: 0, transparent: true, depthWrite: false });
    patchMaterial(mat, {
      key: 'water', canopy: true,
      uniforms: { uFall: { value: new THREE.Vector3(WATERFALL.bottom[0], WATERFALL.bottom[2], WATERFALL.width) } },
      vertexPars: 'attribute vec4 aWater; varying vec3 vWater;', vertexMain: 'vWater = aWater.xyz;',
      fragmentPars: `varying vec3 vWater; vec3 phWN; uniform vec3 uFall; ${NOISE}`,
      fragmentColor: /* glsl */ `
        float wDepth = max( vWater.x, 0.0 );
        diffuseColor.rgb = mix( vec3( 0.16, 0.15, 0.09 ), vec3( 0.007, 0.019, 0.018 ), smoothstep( 0.0, 1.6, wDepth ) );
        diffuseColor.a = mix( 0.3, 0.93, smoothstep( 0.0, 1.1, wDepth ) );`,
      fragmentNormal: /* glsl */ `
        {
          vec2 fl = vWater.yz; vec2 p = vPhWorld.xz;
          float t = uTime;
          vec2 q1 = p * 0.55 - fl * t * 2.2 + vec2( t * 0.05, t * 0.03 ), q2 = p * 1.3 - fl * t * 3.4 - vec2( t * 0.07, -t * 0.05 );
          float e = 0.12;
          vec2 q3 = p * 3.1 - fl * t * 4.0 + vec2( -t * 0.11, t * 0.09 );
          float h0 = wF( q1 ) + wF( q2 ) * 0.5 + wF( q3 ) * 0.22, hx = wF( q1 + vec2( e, 0 ) ) + wF( q2 + vec2( e, 0 ) ) * 0.5 + wF( q3 + vec2( e, 0 ) ) * 0.22, hz = wF( q1 + vec2( 0, e ) ) + wF( q2 + vec2( 0, e ) ) * 0.5 + wF( q3 + vec2( 0, e ) ) * 0.22;
          float amp = 0.05 + length( fl ) * 0.2 + 0.12 * smoothstep( uFall.z * 2.2, uFall.z * 0.3, length( p - uFall.xy ) );
          phWN = normalize( vec3( ( h0 - hx ) / e * amp, 1.0, ( h0 - hz ) / e * amp ) );
          normal = normalize( ( viewMatrix * vec4( phWN, 0.0 ) ).xyz );
        }`,
      fragmentEnd: /* glsl */ `
        {
          vec3 V = normalize( cameraPosition - vPhWorld );
          // (the mirror is rougher than the lit surface: small ripples throw the reflection about)
          vec3 R = reflect( -V, normalize( vec3( phWN.x * 3.5, phWN.y, phWN.z * 3.5 ) ) ); R.y = abs( R.y );
          float F = 0.03 + 0.97 * pow( 1.0 - max( dot( phWN, V ), 0.0 ), 5.0 );
          vec3 sky = mix( vec3( 1.05, 0.9, 0.68 ), vec3( 0.3, 0.42, 0.6 ), pow( R.y, 0.55 ) );
          float az = atan( R.z, R.x );
          float tl = 0.36 + 0.34 * wN( vec2( az * 5.0, 1.7 ) ) + 0.1 * wN( vec2( az * 23.0, 4.1 ) );
          vec3 trees = mix( vec3( 0.009, 0.017, 0.014 ), vec3( 0.045, 0.07, 0.035 ), smoothstep( 0.0, tl, R.y ) );   // lit crowns over dark trunks
          // (a hard line between crowns and a full bright sky lay on the river as white blobs: the sky comes through
          // gaps in the boughs, dimmer, and the line is soft)
          float gap = smoothstep( 0.3, 0.75, wN( vec2( az * 9.0, R.y * 13.0 ) ) );
          vec3 refl = mix( trees, sky * 0.62, smoothstep( tl - 0.1, tl + 0.26, R.y ) * mix( 0.3, 1.0, gap ) );
          // the fall, mirrored: a bright column on the water toward it
          vec2 toF = uFall.xy - vPhWorld.xz; float dF = length( toF );
          float fcol = smoothstep( 0.965, 0.998, dot( normalize( R.xz + 1e-4 ), toF / max( dF, 0.01 ) ) ) * smoothstep( 0.02, 0.16, R.y ) * ( 1.0 - smoothstep( 0.35, 0.95, R.y ) ) * ( 1.0 - smoothstep( 12.0, 70.0, dF ) );
          refl = mix( refl, vec3( 0.78, 0.85, 0.87 ), fcol * 0.85 );
          // sunlit canopy shade also dims the reflection a little so the pond sits in its hollow
          outgoingLight = mix( outgoingLight, refl, F );
          diffuseColor.a = max( diffuseColor.a, F );
          // foam: shoreline lace on flowing water, streaks in rapids
          float sp = length( vWater.yz );
          float lace = ( 1.0 - smoothstep( 0.06, 0.2, wDepth ) ) * smoothstep( 0.0, 0.05, wDepth ) * smoothstep( 0.35, 0.75, wF( vPhWorld.xz * 2.4 - vWater.yz * uTime * 3.0 ) );
          float streak = smoothstep( 0.72, 0.95, wF( vPhWorld.xz * vec2( 1.6, 1.6 ) - vWater.yz * uTime * 5.0 ) ) * smoothstep( 0.35, 0.9, sp );
          // the plunge: churned white under the fall, breaking into drifting rafts further out
          vec2 fd = vPhWorld.xz - uFall.xy; float fr = length( fd );
          float churn = smoothstep( uFall.z * 1.5, uFall.z * 0.25, fr ) * smoothstep( 0.3, 0.62, wF( vPhWorld.xz * 1.5 - fd / max( fr, 0.1 ) * uTime * 0.8 ) + 0.55 * smoothstep( uFall.z * 0.7, 0.0, fr ) );
          float foam = clamp( lace * ( 0.25 + sp ) + streak * 0.5 + churn, 0.0, 1.0 );
          outgoingLight = mix( outgoingLight, vec3( 0.85, 0.9, 0.9 ) * ( 0.35 + 0.65 * dot( reflectedLight.directDiffuse, vec3( 0.33 ) ) * 6.0 ), foam );
          diffuseColor.a = max( diffuseColor.a, foam ) * smoothstep( 0.0, 0.14, wDepth );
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
          float edge = smoothstep( 0.0, rag, ux ) * smoothstep( 1.0, 1.0 - rag, ux );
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
