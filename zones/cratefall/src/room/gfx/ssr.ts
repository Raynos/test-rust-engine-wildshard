import * as THREE from 'three';
import { CAUS } from './caustics.ts';

/**
 * Screen-space reflection and refraction, without a G-buffer and without a second scene pass.
 *
 * Once a frame, after the world is drawn, the frame is copied at half size into `SceneCopy`: colour
 * in rgb, the eye's distance in metres in a. Two things read it:
 *
 * - Wet ground (gfx/lighting.ts) marches its mirror ray through LAST frame's copy, in the floor's
 *   own shader, where the true normal, gloss and puddle mask already are. The ray is walked in the
 *   world and each point is put on screen with last frame's view-projection, so a still world
 *   reflects exactly and a moving one is a sixtieth of a second late.
 * - Water (gfx/energy.ts) is drawn AFTER the copy, from its own scene, over the finished frame: it
 *   reads THIS frame's copy for what lies under and behind it (bent by its ripples, tinted by the
 *   metres of water in the way) and marches the same ray for what stands over it.
 *
 * Cost: one half-size full-screen draw and its mip chain, only while something is wet or water is
 * in view; the march itself is paid per glossy floor pixel (see `TRACE_GLSL`).
 */

/**
 * `uniform vec4 uYardS[5]`: [0..3] the view-projection the copy was taken with (columns),
 * [4] strength of the ground's mirror (0: no copy to read), steps, refinements, unused.
 */
export const SSRU = new Float32Array(5 * 4);

/** What lighting.ts binds for the floors: the copy, or null before there is one. `changed` is set by lighting.ts. */
export const sceneCopyRef = { tex: null as THREE.Texture | null, changed: () => {} };

/**
 * The march. `P` and `R` are in the world; `vp` is the view-projection the copy was taken with.
 * Steps grow by `grow` from `step0` metres, so the first land at a boot's height and the last tens of
 * metres out; a crossing is then closed in on `refine` times. A ray that meets nothing looks at where it
 * would leave the world (its direction at infinity): the sky, the ridge, a far wall. Returns the
 * colour seen and how sure it is (0: off screen, or something near stood where the far view should be).
 */
export const TRACE_GLSL = /* glsl */ `
// Level ground far off runs metres deep from one row of the copy to the next (depth squared over the eye's
// height and the lens), so a ray skimming over it reads as just behind it. That much is not a hit.
#define YARD_SKIM 0.0005
float yardIgn( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
vec4 yardTrace( sampler2D scene, mat4 vp, vec3 P, vec3 R, float step0, float grow, int steps, int refine, float jitter, float lod ) {
  vec2 size = vec2( textureSize( scene, 0 ) );
  float len = step0, t = step0 * ( 0.5 + 0.6 * jitter ), lo = 0.0, hi = -1.0, dl = - step0, dh = 0.0;
  vec4 c; vec2 uv = vec2( 0.0 );
  for ( int i = 0; i < 18; i ++ ) {
    if ( i >= steps ) break;
    c = vp * vec4( P + R * t, 1.0 );
    if ( c.w < 0.05 ) break;
    uv = c.xy / c.w * 0.5 + 0.5;
    // off the top or the bottom there is nothing to read; off a side, the picture's last column stands in for
    // what carries on past it (a wall, a cliff, the sky), or the mirror would end in a hard band down each side
    if ( uv.y < 0.0 || uv.y > 1.0 || abs( uv.x - 0.5 ) > 1.5 ) break;
    uv.x = clamp( uv.x, 0.002, 0.998 );
    float d = c.w - texelFetch( scene, ivec2( uv * size ), 0 ).a - YARD_SKIM * c.w * c.w;
    // behind what is drawn there, and not so far behind that the ray only passed at its back
    if ( d > 0.0 && d < 0.2 + len * 0.9 ) { hi = t; dh = d; break; }
    if ( d <= 0.0 ) { lo = t; dl = d; }
    len *= grow; t += len;
  }
  float sure = 0.0;
  if ( hi > 0.0 ) {
    float d = 0.0;
    for ( int i = 0; i < 5; i ++ ) {
      if ( i >= refine ) break;
      // (where the two ends say the surface lies between them, not the middle: a wall is found in two looks)
      float m = mix( lo, hi, clamp( dl / ( dl - dh ), 0.1, 0.9 ) );
      c = vp * vec4( P + R * m, 1.0 );
      uv = c.xy / c.w * 0.5 + 0.5; uv.x = clamp( uv.x, 0.002, 0.998 );
      d = c.w - texelFetch( scene, ivec2( uv * size ), 0 ).a - YARD_SKIM * c.w * c.w;
      if ( d > 0.0 ) { hi = m; dh = d; } else { lo = m; dl = d; }
    }
    c = vp * vec4( P + R * hi, 1.0 );
    uv = c.xy / c.w * 0.5 + 0.5; uv.x = clamp( uv.x, 0.002, 0.998 );
    d = c.w - texelFetch( scene, ivec2( uv * size ), 0 ).a - YARD_SKIM * c.w * c.w;
    // (a crossing that settles on a silhouette is the edge of something the ray went behind)
    sure = 1.0 - smoothstep( 0.25 + 0.02 * c.w, 0.6 + 0.05 * c.w, d );
  }
  if ( sure < 0.99 ) {
    vec4 f = vp * vec4( R, 0.0 );
    if ( f.w > 0.0 ) {
      vec2 fuv = f.xy / f.w * 0.5 + 0.5;
      if ( fuv.y > 0.0 && fuv.y < 1.0 && abs( fuv.x - 0.5 ) < 1.5 ) {
        fuv.x = clamp( fuv.x, 0.002, 0.998 );
        float z = texelFetch( scene, ivec2( fuv * size ), 0 ).a;
        float far = smoothstep( 0.5, 1.0, z / max( t, 6.0 ) );
        if ( far > sure ) { sure = far; uv = fuv; }
      }
    }
  }
  if ( sure <= 0.0 ) return vec4( 0.0 );
  sure *= smoothstep( 0.0, 0.07, min( uv.y, 1.0 - uv.y ) );
  return vec4( textureLod( scene, uv, lod ).rgb, sure );
}`;

const COPY_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tMap, tDepth; uniform vec2 uClip;
void main() {
  // (a half-size target samples the middle of each 2 x 2 block: one bilinear tap is the box filter)
  vec3 c = clamp( texture2D( tMap, vUv ).rgb, 0.0, 24.0 );
  // The block's depth is the NEAREST of its pixels and of one pixel beyond each side. On a silhouette the
  // colour above is part figure and part what lies behind it; one pixel's depth, taken as it comes, files
  // half of those texels under "behind", and water then shows the figure's rim through itself as a thin line
  // beside the figure (gfx/energy.ts). Filed under the figure, a mixed texel is refused there, and the
  // march meets every post a pixel wide. (The pixels beyond: an edge the multisampling has smoothed is part
  // figure in colour and may be all background in depth; the pixel next to it, on the figure's side, is not.)
  ivec2 q = ivec2( vUv * vec2( textureSize( tDepth, 0 ) ) - 0.5 ), top = textureSize( tDepth, 0 ) - 1;
  float zb = min( min( texelFetch( tDepth, q, 0 ).r, texelFetch( tDepth, q + ivec2( 1, 0 ), 0 ).r ),
    min( texelFetch( tDepth, q + ivec2( 0, 1 ), 0 ).r, texelFetch( tDepth, q + ivec2( 1, 1 ), 0 ).r ) );
  zb = min( zb, min( min( texelFetch( tDepth, max( q + ivec2( - 1, 0 ), ivec2( 0 ) ), 0 ).r, texelFetch( tDepth, min( q + ivec2( 2, 1 ), top ), 0 ).r ),
    min( texelFetch( tDepth, max( q + ivec2( 1, - 1 ), ivec2( 0 ) ), 0 ).r, texelFetch( tDepth, min( q + ivec2( 0, 2 ), top ), 0 ).r ) ) );
  float z = uClip.x * uClip.y / mix( uClip.y, uClip.x, zb );
  gl_FragColor = vec4( c, min( z, 60000.0 ) );
}`;

const _vp = new THREE.Matrix4(), _frustum = new THREE.Frustum();

/** Both water surfaces are stationary. Use the same bounds for the copy
 * decision and for Three's draw, including when only one surface is visible. */
export function boundWater(mesh: THREE.Mesh, bed?: { depth: Uint16Array; resolution: number; radius: number }) {
  const bounds = new THREE.Box3().setFromObject(mesh).expandByScalar(.05);
  const tiles: THREE.Box3[] = [];
  if (bed) {
    const { depth, resolution, radius } = bed;
    const step = 2 * radius / resolution, tile = 8;
    const { x, y, z } = mesh.position;
    for (let j = 0; j < resolution; j += tile) for (let i = 0; i < resolution; i += tile) {
      // energy.ts adds at most .02 m to bed depth. Include an extra
      // texel on each side for bilinear filtering and the waterline.
      let wet = false;
      for (let v = j; v < Math.min(j + tile, resolution) && !wet; v++) {
        for (let u = i; u < Math.min(i + tile, resolution); u++) {
          if (THREE.DataUtils.fromHalfFloat(depth[v * resolution + u]) >= -.025) { wet = true; break; }
        }
      }
      if (!wet) continue;
      const x0 = x - radius + i * step, z0 = z - radius + j * step;
      tiles.push(new THREE.Box3(
        new THREE.Vector3(x0 - step, y - .05, z0 - step),
        new THREE.Vector3(x0 + (tile + 1) * step, y + .05, z0 + (tile + 1) * step)));
    }
  }
  const tiled = !!bed;
  mesh.intersectsFrustum = f => {
    if (!f.intersectsObject(mesh) || !f.intersectsBox(bounds)) return false;
    if (!tiled) return true;
    for (const box of tiles) if (f.intersectsBox(box)) return true;
    return false;
  };
}

/** Uniforms every water material shares (gfx/energy.ts): the copy, 1 / the frame's size in pixels, this frame's view-projection, 1 while the copy is this frame's. */
export const WATERU = {
  tScene: { value: null as THREE.Texture | null },
  uInvRes: { value: new THREE.Vector2(1, 1) },
  uVP: { value: new THREE.Matrix4() },
  uScene: { value: 0 },
  /** the water's march: steps, refinements, and how fast the steps grow (fewer, longer steps on the phone tier) */
  uSteps: { value: new THREE.Vector3(12, 3, 1.5) },
};

export class SceneCopy {
  /** Water lives here, not in the world's scene: it is drawn over the frame once the copy is taken. */
  readonly water = new THREE.Scene();
  /** how strongly wet ground mirrors what the march finds; 0 switches the ground's march off (dev) */
  strength = 1;
  /** dev: 1 while the last frame took a copy, and whether it drew water */
  took = 0; drew = 0;
  private rt: THREE.WebGLRenderTarget | null = null;
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mat = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: COPY_FRAG, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { tMap: { value: null }, tDepth: { value: null }, uClip: { value: new THREE.Vector2() } },
  });

  constructor() {
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const mesh = new THREE.Mesh(tri, this.mat);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  prepare(gl: THREE.WebGLRenderer) { gl.compile(this.scene, this.cam); }

  private waterInView(): boolean {
    for (const o of this.water.children) {
      const m = o as THREE.Mesh;
      if (!m.visible || !m.geometry) continue;
      if (!m.frustumCulled || m.intersectsFrustum(_frustum)) return true;
    }
    return false;
  }

  /**
   * Call once the world is drawn into `target` (and resolved). `gloss` is how wet the ground is
   * (lighting.ts YARD[16]), `mirror` whether a polished floor is showing its own mirror
   * (gfx/mirror.ts), `tier` the quality tier's name, `time` seconds, for the caustics.
   */
  after(gl: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, camera: THREE.PerspectiveCamera, tier: string, gloss: number, mirror: boolean, time: number) {
    CAUS[16] = time % 4096;
    this.took = this.drew = 0;
    _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_vp);
    this.water.updateMatrixWorld();
    const water = this.waterInView();
    if (tier === 'low') {
      // the low tier keeps the water it had: sky on top, a tint for the bed, nothing read from the frame
      SSRU[16] = 0; WATERU.uScene.value = 0;
      if (water) this.drawWater(gl, target, camera);
      return;
    }
    // the ground reads the copy a frame late; where a polished floor has its own mirror it reads that instead
    const ground = gloss > 0.01 && !mirror && this.strength > 0;
    if (!water && !ground) { SSRU[16] = 0; return; }
    const w = Math.max(2, target.width >> 1), h = Math.max(2, target.height >> 1);
    if (!this.rt || this.rt.width !== w || this.rt.height !== h) {
      this.rt?.dispose();
      this.rt = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false,
        minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true,
      });
    }
    const u = this.mat.uniforms;
    u.tMap.value = target.texture; u.tDepth.value = target.depthTexture; u.uClip.value.set(camera.near, camera.far);
    gl.setRenderTarget(this.rt);
    gl.render(this.scene, this.cam);
    this.took = 1;
    // (every frame: a polished floor's mirror borrows the same slot while its room is on screen)
    if (!mirror) { sceneCopyRef.tex = this.rt.texture; sceneCopyRef.changed(); }
    const medium = tier === 'medium';
    if (water) {
      WATERU.tScene.value = this.rt.texture; WATERU.uScene.value = 1;
      WATERU.uInvRes.value.set(1 / target.width, 1 / target.height);
      WATERU.uVP.value.copy(_vp);
      WATERU.uSteps.value.set(medium ? 12 : 16, medium ? 3 : 4, medium ? 1.75 : 1.5);
      this.drawWater(gl, target, camera);
    }
    // what next frame's floors put their ray on screen with: the copy they will read is this one
    SSRU.set(_vp.elements, 0);
    SSRU[16] = ground ? this.strength : 0; SSRU[17] = medium ? 9 : 14; SSRU[18] = medium ? 2 : 3;
  }

  private drawWater(gl: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, camera: THREE.PerspectiveCamera) {
    const auto = gl.autoClear;
    gl.autoClear = false;
    gl.setRenderTarget(target);
    gl.render(this.water, camera);
    gl.autoClear = auto;
    this.drew = 1;
  }
}
