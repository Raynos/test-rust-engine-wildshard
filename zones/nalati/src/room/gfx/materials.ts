// The one material every solid thing wears: props, trees, rocks, characters.
// Albedo comes from vertex colours (procedural meshes paint themselves), the
// light model is the shared gouache one.

import * as THREE from 'three';
import { GLSL_COMMON, GLSL_LIGHT, GLSL_SHADOW, globalUniforms } from './globals.ts';
import { HAND, HAND_HAZE_AT, HAND_PAINT_FRAG, HAND_PAINT_FRAG_PARS, HAND_PAINT_VERT, HAND_PAINT_VERT_PARS } from './hand.ts';
import type { HandKind } from './hand.ts';

export interface PaintOpts {
  /** Metres of sway at full weight (uses aData.x as weight). */
  sway?: number;
  /** Snow settles on up-facing surfaces above the snow line. */
  snow?: boolean;
  wrap?: number;
  sheen?: number;
  gloss?: number;
  doubleSide?: boolean;
  /** Strength of painted tone-blocking noise (0..1). */
  brush?: number;
  /** World-space scale of that noise. */
  brushScale?: number;
  /** Per-instance tint variation 0..1 (instanced meshes). */
  vary?: number;
  /** Skinned mesh (adds three's skinning chunks). */
  skinned?: boolean;
  /** Loose cloth: vertices with aData.x above 1 hang free by the excess (uCloth drags them, the wind worries them). */
  cloth?: boolean;
  /** aData.y is an emissive weight; colour is the vertex colour. */
  emissive?: number;
  transparent?: boolean;
  /** Fade out near the camera (first person body parts, close foliage). */
  nearFade?: boolean;
  /** With seeThrough: low boughs near the camera dissolve (trees whose crowns reach the ground). */
  prune?: boolean;
  /** Wood under a crown stands in the crown's shade: brown vertices take less sky (a great tree's limbs). */
  shadedBark?: boolean;
  /** Cut a dithered window through this when it stands between the camera and the rider (tree crowns). */
  seeThrough?: boolean;
  receiveShadow?: boolean;
  /** A body made of weather (the Storm Walker): thunderhead flesh, lightning in its veins, legs of rain. */
  storm?: boolean;
  /** Part of the land (a crown, a rock, a far stand): it is painted by the hand (src/gfx/hand.ts). */
  hand?: HandKind;
  extraUniforms?: Record<string, THREE.IUniform>;
}

export function paintMaterial(o: PaintOpts = {}): THREE.ShaderMaterial {
  const defines: Record<string, string | number> = {};
  if (o.sway) defines.SWAY = 1;
  if (o.snow) defines.SNOW = 1;
  if (o.skinned) defines.SKINNED = 1;
  if (o.cloth) defines.CLOTH = 1;
  if (o.vary) defines.VARY = 1;
  if (o.receiveShadow !== false) defines.RECEIVE = 1;
  if (o.nearFade) defines.NEARFADE = 1;
  if (o.seeThrough) defines.SEETHRU = 1;
  if (o.prune) defines.PRUNE = 1;
  if (o.shadedBark) defines.BARK = 1;
  if (o.storm) defines.STORM = 1;
  if (HAND && o.hand) {
    defines.HAND_LAND = 1;
    if (o.hand === 'belt') defines.HAND_BELT = 1;
  }
  const mat = new THREE.ShaderMaterial({
    defines,
    uniforms: {
      ...globalUniforms(),
      uSway: { value: o.sway ?? 0 },
      uWrap: { value: o.wrap ?? 0.15 },
      uSheen: { value: o.sheen ?? 0.1 },
      uGloss: { value: o.gloss ?? 0 },
      // under a hand the land carries no tone noise: its values are the hand's own
      uBrush: { value: new THREE.Vector2(HAND && o.hand ? 0 : (o.brush ?? 0.14), o.brushScale ?? 0.9) },
      uVary: { value: o.vary ?? 0 },
      uEmissive: { value: o.emissive ?? 0 },
      /** rgb multiply, a = flash-to-white amount (hit flash). */
      uTint: { value: new THREE.Vector4(1, 1, 1, 0) },
      uOpacity: { value: 1 },
      /** > 0: do not draw vertices flagged in aData.x (first person: everything but the arms). */
      uNearClip: { value: 0 },
      /** < 1 squeezes depth toward the lens (first-person view model always draws in front). */
      uDepthK: { value: 1 },
      /** World-space offset of freely hanging cloth at full weight (metres). */
      uCloth: { value: new THREE.Vector3() },
      ...(o.extraUniforms ?? {}),
    },
    vertexShader: /* glsl */ `
      ${GLSL_COMMON}
      attribute vec3 aColor;
      attribute vec2 aData;
      uniform float uSway;
      uniform float uVary;
      uniform float uDepthK;
      uniform vec3 uCloth;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec3 vColor;
      varying vec2 vData;${HAND_PAINT_VERT_PARS}
      #ifdef STORM
        varying float vRestY;
      #endif
      #ifdef SKINNED
        #include <skinning_pars_vertex>
      #endif
      void main() {
        vec3 transformed = position;
        vec3 objectNormal = normal;
        #ifdef SKINNED
          #include <skinbase_vertex>
          #include <skinnormal_vertex>
          #include <skinning_vertex>
        #endif
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = modelMatrix * instanceMatrix;
        #endif
        vec4 wp = m * vec4(transformed, 1.0);
        vec3 origin = m[3].xyz;
        vColor = aColor;
        #ifdef VARY
          float hv = hash12(origin.xz * 0.37);
          float hv2 = hash12(origin.zx * 0.91 + 3.0);
          vColor *= 1.0 + (hv - 0.5) * uVary;
          vColor = mix(vColor, vColor.gbr, (hv2 - 0.5) * uVary * 0.18);
        #endif
        #ifdef SWAY
          float g = windGust(origin.xz);
          float lv = windLevel(uWind.z);
          float ph = origin.x * 0.31 + origin.z * 0.17;
          float s = (0.25 + g * 0.75) * lv;
          vec2 sw = uWind.xy * s + vec2(sin(uTime * 1.7 + ph), cos(uTime * 1.3 + ph * 1.3)) * 0.22 * (0.4 + lv);
          // leaves flutter at a finer scale
          sw += vec2(sin(uTime * 5.1 + wp.y * 2.0 + ph * 3.0), cos(uTime * 4.3 + wp.x * 2.0)) * 0.035;
          wp.xz += sw * aData.x * uSway * length(m[1].xyz);
        #endif
        vNormal = normalize(mat3(m) * objectNormal);
        #ifdef CLOTH
        {
          float cw = max(0.0, aData.x - 1.0);
          if (cw > 0.0) {
            // the body's motion drags it behind and lets it swing back; the wind worries the rest
            float cph = wp.x * 3.1 + wp.z * 2.3 + wp.y * 4.0;
            vec3 co = uCloth;
            float clv = windLevel(windSpeed(wp.xz));
            co.xz += uWind.xy * (0.012 + 0.05 * clv) * (0.55 + 0.45 * sin(uTime * 2.6 + cph));
            co += vNormal * 0.01 * sin(uTime * 4.3 + cph * 1.7) * (0.35 + clv);
            // pushed against the body it presses flat, it does not pass through
            co -= vNormal * min(0.0, dot(co, vNormal)) * 0.75;
            wp.xyz += co * cw;
          }
        }
        #endif
        #ifdef STORM
          // the thunderhead boils: everything above the hips swells and sinks along its own surface
          vRestY = position.y;
          float bn = texture2D(uNoiseTex, wp.xz * 0.017 + vec2(wp.y * 0.011, uTime * 0.012)).g;
          wp.xyz += vNormal * (bn - 0.38) * 3.0 * smoothstep(0.6, 1.15, position.y);
        #endif
        vWorld = wp.xyz;
        vData = aData;${HAND_PAINT_VERT}
        gl_Position = projectionMatrix * viewMatrix * wp;
        gl_Position.z = (gl_Position.z + gl_Position.w) * uDepthK - gl_Position.w;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      ${GLSL_SHADOW}
      ${GLSL_LIGHT}
      uniform float uWrap, uSheen, uGloss, uEmissive, uOpacity, uNearClip;
      uniform vec2 uBrush;
      uniform vec4 uTint;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec3 vColor;
      varying vec2 vData;${HAND_PAINT_FRAG_PARS}
      #ifdef STORM
        varying float vRestY;
      #endif
      void main() {
        if (uNearClip > 0.75 || (uNearClip > 0.0 && vData.x > 0.5)) discard;
        #ifdef SEETHRU
        {
          vec3 cf = uFocus.xyz - uCamPos;
          float fl = length(cf);
          vec3 cd = cf / max(fl, 0.001);
          vec3 rel = vWorld - uCamPos;
          float along = dot(rel, cd);
          float off = length(rel - cd * along);
          float hole = uFocus.w * (1.0 - smoothstep(0.9, 2.1 + along * 0.14, off)) * step(0.0, along) * (1.0 - smoothstep(fl - 0.9, fl + 0.4, along));
          // a crown the lens itself is pushed into dissolves around it, so no branch ever hangs over the whole screen
          #ifdef PRUNE
            // boughs that sweep the ground: in a thicket the low ones part around the rider, the crowns stay overhead.
            // They go cleanly (a wide soft edge was a screen door over half the view) and the trunks stay standing:
            // bark is browner than it is green
            float cut = 1.0 - smoothstep(1.6, 2.8, length(rel));
            cut = max(cut, uPrune * (1.0 - smoothstep(7.0, 9.0, length(rel.xz))) * (1.0 - smoothstep(2.2, 3.2, rel.y)));
            hole = max(hole, cut * step(vColor.r, vColor.g));
          #else
            hole = max(hole, 1.0 - smoothstep(1.8, 4.6, length(rel)));
          #endif
          if (hole > fract(dot(gl_FragCoord.xy, vec2(0.7548777, 0.5698403)))) discard;
        }
        #endif
        vec3 N = normalize(vNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 alb = vColor * uTint.rgb;
        #ifdef PRUNE
          // the underside of a bough is in its own shade
          if (!gl_FrontFacing) alb *= 0.6;
        #endif
        // tone blocking: values laid in as strokes, not gradients
        vec3 bp = vWorld * uBrush.y;
        float b = texture2D(uNoiseTex, bp.xz * 0.11 + bp.y * 0.07).g * 0.6 + texture2D(uNoiseTex, bp.zy * 0.13 + bp.x * 0.05).b * 0.4;
        alb *= 1.0 + (smoothstep(0.3, 0.7, b) - 0.5) * uBrush.x * 2.0;
        #ifdef SNOW
          float snowLine = smoothstep(96.0, 124.0, vWorld.y + (b - 0.5) * 30.0);
          float sn = snowLine * smoothstep(0.25, 0.6, N.y + (b - 0.5) * 0.4);
          alb = mix(alb, hex(244., 247., 255.), sn);
        #endif
        Paint s;
        s.albedo = alb;
        s.N = N;
        float sh = cloudShadow(vWorld);
        #ifdef RECEIVE
          sh *= sunShadow(vWorld + N * 0.06, dot(N, uSunDir));
        #endif
        s.shadow = sh;
        s.ao = 1.0;
        #ifdef BARK
          if (vColor.r > vColor.g) s.ao = 0.3;
        #endif
        s.wrap = uWrap;
        s.sheen = uSheen;
        s.gloss = uGloss + uWeather.x * 0.25;${HAND_PAINT_FRAG}
        vec3 col = paintLight(s, vWorld);
        #ifdef NEARFADE
          col += moonRim(alb, N, vWorld);
        #endif
        #ifdef STORM
        {
          vec3 Vs = normalize(uCamPos - vWorld);
          float dith = fract(dot(gl_FragCoord.xy, vec2(0.7548777, 0.5698403)));
          vec3 q = vWorld * 0.03;
          // noise laid on by the surface's facing, so billows are round on every side of him and never run in bands
          vec3 tw = abs(N);
          tw /= tw.x + tw.y + tw.z;
          #define STORM_TRI(sc, off) (texture2D(uNoiseTex, q.zy * sc + off) * tw.x + texture2D(uNoiseTex, q.xz * sc + off) * tw.y + texture2D(uNoiseTex, q.xy * sc + off) * tw.z)
          float n1 = STORM_TRI(0.8, vec2(uTime * 0.01, 0.0)).g;
          float n2 = STORM_TRI(2.3, vec2(0.0, uTime * 0.017)).b;
          float cloud = n1 * 0.62 + n2 * 0.38;
          float up = N.y * 0.5 + 0.5;
          float sunl = saturate(dot(N, uSunDir) * 0.5 + 0.5);
          // slate in the hollows, cold light on the heads of the billows
          vec3 body = mix(vec3(0.016, 0.022, 0.042), vec3(0.09, 0.115, 0.185), smoothstep(0.34, 0.6, cloud));
          body = mix(body, vec3(0.4, 0.47, 0.62), smoothstep(0.56, 0.8, cloud) * (0.2 + 0.8 * up) * (0.5 + 0.5 * sunl));
          // lightning in the veins: thin forks that fire band by band, and the glow they throw into the cloud
          float v = abs(STORM_TRI(1.1, vec2(0.31, 0.72)).r - 0.5);
          float flick = pow(texture2D(uNoiseTex, vec2(uTime * 0.31, 0.37 + floor(q.y * 2.0) * 0.13)).g, 4.0) * 5.0;
          vec3 bolt = vec3(0.65, 0.85, 1.6) * smoothstep(0.03, 0.0, v) * (0.15 + flick + uWeather.y * 4.0);
          bolt += vec3(0.2, 0.3, 0.6) * smoothstep(0.16, 0.0, v) * flick * 0.5;
          float rim = pow(1.0 - saturate(dot(N, Vs)), 2.0);
          col = body + bolt + vec3(0.16, 0.24, 0.48) * rim * (0.4 + 0.6 * cloud);
          // below the hips he is rain: columns of falling water, thinner toward the grass
          float leg = 1.0 - smoothstep(0.55, 1.0, vRestY);
          float streak = texture2D(uNoiseTex, vec2((vWorld.x + vWorld.z) * 0.21, vWorld.y * 0.012 + uTime * 0.55)).g;
          col = mix(col, vec3(0.42, 0.5, 0.66) * (0.6 + 0.8 * streak), leg * 0.75);
          float hole = leg * smoothstep(0.62, 0.3, streak + vRestY * 0.35) * 0.9;
          // and his outline tatters wherever the cloud runs thin
          hole = max(hole, smoothstep(0.35, 0.9, rim) * smoothstep(0.62, 0.34, cloud));
          if (hole > dith) discard;
        }
        #endif
        // aData.y > 0 glows always; < 0 glows only after dark (lamplight behind a door, a smoke hole)
        col += vColor * (vData.y < 0.0 ? -vData.y * uWeather.z : vData.y) * uEmissive;
        col = mix(col, vec3(2.4, 2.2, 1.9), uTint.a);
        float alpha = uOpacity;
        #ifdef NEARFADE
          // a body the third-person camera is pressed against dissolves instead of filling the screen
          if (mix(1.0, smoothstep(1.15, 2.0, length(vWorld - uCamPos)), uNearFade) < fract(dot(gl_FragCoord.xy, vec2(0.7548777, 0.5698403)))) discard;
        #endif
        #ifdef STORM
          // he is the weather, not something standing in it: the storm's own murk only half hides him, so he looms from far off
          gl_FragColor = vec4(mix(col, applyHaze(col, vWorld), 0.45), alpha);
        #else
          gl_FragColor = vec4(applyHaze(col, ${HAND_HAZE_AT}), alpha);
        #endif
      }`,
    side: o.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    transparent: !!o.transparent,
  });
  return mat;
}

// ---------------------------------------------------------------- Mesh builder

/** A typed array of `size`, its first `keep` values those of `a` (zeros after). */
function resized<T extends Float64Array | Float32Array | Uint32Array>(a: T, keep: number, size: number): T {
  const b = new (a.constructor as new (n: number) => T)(size);
  b.set(a.subarray(0, keep));
  return b;
}

/**
 * Accumulates painted triangles (position, normal, colour, data) into a geometry. The channels are held in typed
 * arrays that double as they fill, where they were plain number arrays pushed onto (21 doubles a vertex, grown by
 * copying in the script heap: the props alone left 100 MB for the collector on the first load). Position, normal and
 * the bones are held as doubles, as before, for what reads them back before the build (the barrow's light bake);
 * colour, data and rig go to Float32 attributes and are held so; the bone and rig channels are made only once a
 * vertex has one. The built geometry is the same, value for value.
 */
export class MeshBuilder {
  private P = new Float64Array(0);
  private N = new Float64Array(0);
  private C = new Float32Array(0);
  private D = new Float32Array(0);
  private I = new Uint32Array(0);
  /** bone 0, bone 1, weight of bone 1, a vertex (null until a vertex has a bone) */
  private B: Float64Array | null = null;
  private R: Float32Array | null = null;
  private n = 0;
  /** vertices there is room for */
  private cap = 0;
  private ni = 0;
  /** Optional 4-float rig channel (GPU-animated creatures). */
  rig: [number, number, number, number] = [0, 0, 0, 0];
  private m = new THREE.Matrix4();
  private nm = new THREE.Matrix3();
  private v = new THREE.Vector3();
  private stack: THREE.Matrix4[] = [];
  /** Current bone pair + weight used for new vertices (skinned meshes). */
  bone: [number, number, number] = [0, 0, 0];

  /** the vertices' positions so far, three a vertex (a view: read, or written in place) */
  get pos(): Float64Array {
    return this.P.subarray(0, this.n * 3);
  }
  get nor(): Float64Array {
    return this.N.subarray(0, this.n * 3);
  }
  get col(): Float32Array {
    return this.C.subarray(0, this.n * 3);
  }
  get dat(): Float32Array {
    return this.D.subarray(0, this.n * 2);
  }
  get idx(): Uint32Array {
    return this.I.subarray(0, this.ni);
  }
  get count(): number {
    return this.n;
  }
  /** Let go of everything built so far. */
  clear(): this {
    this.P = new Float64Array(0);
    this.N = new Float64Array(0);
    this.C = new Float32Array(0);
    this.D = new Float32Array(0);
    this.I = new Uint32Array(0);
    this.B = null;
    this.R = null;
    this.n = 0;
    this.cap = 0;
    this.ni = 0;
    this.stack = [];
    return this.reset();
  }
  push(): this {
    this.stack.push(this.m.clone());
    return this;
  }
  pop(): this {
    this.m.copy(this.stack.pop()!);
    this.nm.getNormalMatrix(this.m);
    return this;
  }
  reset(): this {
    this.m.identity();
    this.nm.identity();
    return this;
  }
  translate(x: number, y: number, z: number): this {
    this.m.multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    return this;
  }
  rotate(x: number, y: number, z: number): this {
    this.m.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z, 'YXZ')));
    this.nm.getNormalMatrix(this.m);
    return this;
  }
  scale(x: number, y: number, z: number): this {
    this.m.multiply(new THREE.Matrix4().makeScale(x, y, z));
    this.nm.getNormalMatrix(this.m);
    return this;
  }

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color | number[], d0 = 0, d1 = 0): number {
    const i = this.n;
    if (i >= this.cap) this.grow();
    const v = this.v.set(x, y, z).applyMatrix4(this.m);
    const P = this.P;
    P[i * 3] = v.x;
    P[i * 3 + 1] = v.y;
    P[i * 3 + 2] = v.z;
    v.set(nx, ny, nz).applyMatrix3(this.nm).normalize();
    const N = this.N;
    N[i * 3] = v.x;
    N[i * 3 + 1] = v.y;
    N[i * 3 + 2] = v.z;
    const C = this.C;
    if (Array.isArray(c)) {
      C[i * 3] = c[0];
      C[i * 3 + 1] = c[1];
      C[i * 3 + 2] = c[2];
    } else {
      C[i * 3] = c.r;
      C[i * 3 + 1] = c.g;
      C[i * 3 + 2] = c.b;
    }
    this.D[i * 2] = d0;
    this.D[i * 2 + 1] = d1;
    const bo = this.bone;
    if (this.B || bo[0] !== 0 || bo[1] !== 0 || bo[2] !== 0) {
      const B = (this.B ??= new Float64Array(this.cap * 3));
      B[i * 3] = bo[0];
      B[i * 3 + 1] = bo[1];
      B[i * 3 + 2] = bo[2];
    }
    const r = this.rig;
    if (this.R || r[0] !== 0 || r[1] !== 0 || r[2] !== 0 || r[3] !== 0) {
      const R = (this.R ??= new Float32Array(this.cap * 4));
      R[i * 4] = r[0];
      R[i * 4 + 1] = r[1];
      R[i * 4 + 2] = r[2];
      R[i * 4 + 3] = r[3];
    }
    this.n = i + 1;
    return i;
  }
  /** room for twice the vertices */
  private grow(): void {
    const n = this.n;
    const cap = Math.max(256, this.cap * 2);
    this.P = resized(this.P, n * 3, cap * 3);
    this.N = resized(this.N, n * 3, cap * 3);
    this.C = resized(this.C, n * 3, cap * 3);
    this.D = resized(this.D, n * 2, cap * 2);
    if (this.B) this.B = resized(this.B, n * 3, cap * 3);
    if (this.R) this.R = resized(this.R, n * 4, cap * 4);
    this.cap = cap;
  }
  private index(a: number): void {
    if (this.ni >= this.I.length) this.I = resized(this.I, this.ni, Math.max(384, this.I.length * 2));
    this.I[this.ni++] = a;
  }
  tri(a: number, b: number, c: number): void {
    this.index(a);
    this.index(b);
    this.index(c);
  }
  quad(a: number, b: number, c: number, d: number): void {
    this.index(a);
    this.index(b);
    this.index(c);
    this.index(a);
    this.index(c);
    this.index(d);
  }

  /**
   * Append a three.js geometry, transformed by the current matrix. `paint`
   * picks a colour (and optional data) per vertex from its local position
   * and normal.
   */
  add(
    geo: THREE.BufferGeometry,
    paint: THREE.Color | ((p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color, data: [number, number]) => void),
    data: [number, number] = [0, 0],
  ): this {
    const g = geo.index ? geo : geo;
    const p = g.getAttribute('position');
    let n = g.getAttribute('normal');
    if (!n) {
      g.computeVertexNormals();
      n = g.getAttribute('normal');
    }
    const base = this.count;
    const lp = new THREE.Vector3();
    const ln = new THREE.Vector3();
    const c = new THREE.Color();
    const d: [number, number] = [0, 0];
    for (let i = 0; i < p.count; i++) {
      lp.fromBufferAttribute(p, i);
      ln.fromBufferAttribute(n, i);
      d[0] = data[0];
      d[1] = data[1];
      if (typeof paint === 'function') paint(lp, ln, c, d);
      else c.copy(paint);
      this.vert(lp.x, lp.y, lp.z, ln.x, ln.y, ln.z, c, d[0], d[1]);
    }
    if (g.index) {
      const ix = g.index;
      for (let i = 0; i < ix.count; i++) this.index(base + ix.getX(i));
    } else {
      for (let i = 0; i < p.count; i++) this.index(base + i);
    }
    return this;
  }

  build(skinned = false, withRig = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aData', new THREE.Float32BufferAttribute(this.dat, 2));
    if (skinned) {
      const n = this.n;
      const si = new Uint16Array(n * 4);
      const sw = new Float32Array(n * 4);
      const B = this.B;
      for (let i = 0; i < n; i++) {
        const w = B ? B[i * 3 + 2] : 0;
        if (B) {
          si[i * 4] = B[i * 3];
          si[i * 4 + 1] = B[i * 3 + 1];
        }
        sw[i * 4] = 1 - w;
        sw[i * 4 + 1] = w;
      }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    }
    if (withRig) g.setAttribute('aRig', new THREE.Float32BufferAttribute(this.R ? this.R.subarray(0, this.n * 4) : new Float32Array(this.n * 4), 4));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** sRGB hex -> linear THREE.Color (vertex colours are linear). */
export const col = (hex: number, mul = 1): THREE.Color => new THREE.Color(hex).multiplyScalar(mul);
