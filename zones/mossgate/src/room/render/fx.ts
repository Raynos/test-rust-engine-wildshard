// Particles and flames. CPU-simulated, drawn as two instanced batches
// (additive glow and alpha-blended soft stuff) plus one batch of flame cards.
import * as THREE from 'three';
import { G } from './globals.ts';
import { CAVE_VOLUME, COMMON, UNIFORMS } from './glsl.ts';
import { veilBlend } from './look.ts';

export const Shape = { Soft: 0, Spark: 1, Leaf: 2, Ring: 3, Star: 4, Puff: 5, Drop: 6, Stroke: 7, Blot: 8, Burst: 9, Mark: 10, Rain: 11 } as const; export type Shape = number;

export interface EmitOpts {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  life: number;
  size: number; sizeEnd?: number;
  /** sRGB hex */
  color: number; colorEnd?: number;
  /** HDR multiplier for additive particles */
  glow?: number;
  alpha?: number;
  gravity?: number;
  drag?: number;
  spin?: number; rot?: number;
  shape?: Shape;
  additive?: boolean;
  /** stretch along velocity (sparks, rain) */
  stretch?: number;
  /** stays lit by the scene instead of self-lit (smoke, dust, leaves) */
  lit?: boolean;
  /** lie flat on the ground or the water instead of facing the camera (ripples, shock rings) */
  flat?: boolean;
  /** collide with y = floor */
  floor?: number;
}

const MAX = 2600;
const STRIDE = 16; // x y z  vx vy vz  life maxLife  size sizeEnd  r g b  r2 g2 b2  (alpha etc. in second array)

const pVert = /* glsl */ `
uniform float uTime;
attribute vec4 aPos;   // xyz, size
attribute vec4 aCol;   // rgb, alpha
attribute vec4 aMisc;  // rotation, shape, stretch, lit
attribute vec3 aVel;
varying vec2 vUv;
varying vec4 vCol;
varying float vShape;
varying float vLit;
varying vec3 vWp;
varying float vSeed;
// Rain uses a physical, camera-facing depth even off axis. A drop can cross
// the near plane while its Euclidean distance from the camera looks safe.
float rainSpan(vec3 viewCentre, vec3 viewAxis, float halfSpan) {
  vec4 a = projectionMatrix * vec4(viewCentre - viewAxis * halfSpan, 1.0);
  vec4 b = projectionMatrix * vec4(viewCentre + viewAxis * halfSpan, 1.0);
  float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
  return length((a.xy / a.w - b.xy / b.w) * vec2(aspect, 1.0)) * 0.5;
}
void main() {
  vUv = position.xy;
  vCol = aCol;
  vShape = aMisc.y;
  vSeed = aMisc.x;
  vLit = aMisc.w;
  vWp = aPos.xyz;
  vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float c = cos(aMisc.x), s = sin(aMisc.x);
  vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y);
  vec3 off = (camR * q.x + camU * q.y) * aPos.w;
  if (aMisc.z < 0.0) off = vec3(q.x, 0.0, -q.y) * aPos.w; // flat on the ground, face up
  if (aMisc.z > 0.0) {
    // stretch along the screen-space velocity
    vec3 vdir = normalize(aVel + vec3(0.0, 0.0001, 0.0));
    vec3 side = normalize(cross(vdir, cameraPosition - aPos.xyz));
    float stretch = 1.0 + aMisc.z * length(aVel) * 0.12;
    off = side * position.x * aPos.w * 0.35 + vdir * position.y * aPos.w * stretch;
    if (vShape > 10.5) {
      float halfWidth = aPos.w * 0.175;
      float halfLength = aPos.w * stretch * 0.5;
      vec3 viewCentre = (viewMatrix * vec4(aPos.xyz, 1.0)).xyz;
      vec3 viewSide = mat3(viewMatrix) * side;
      vec3 viewDir = mat3(viewMatrix) * vdir;
      float nearest = -viewCentre.z - abs(viewSide.z) * halfWidth - abs(viewDir.z) * halfLength;
      vCol.a *= smoothstep(0.65, 2.0, nearest);
      if (nearest <= 0.65) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
      // Both spans are fractions of frame height. Shorten along the physical
      // fall direction and thin across it, preserving the wind angle.
      halfWidth *= min(1.0, 0.008 / max(rainSpan(viewCentre, viewSide, halfWidth), 0.0001));
      halfLength *= min(1.0, 0.14 / max(rainSpan(viewCentre, viewDir, halfLength), 0.0001));
      off = side * position.x * 2.0 * halfWidth + vdir * position.y * 2.0 * halfLength;
    }
  }
  vec3 wp = aPos.xyz + off;
  vWp = wp;
  // a sprite that would fill the lens fades out instead (first person, point-blank hits)
  if (aMisc.z >= 0.0) vCol.a *= smoothstep(0.5, 1.9, distance(aPos.xyz, cameraPosition) / max(aPos.w, 0.04));
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;
const pFrag = /* glsl */ `
${UNIFORMS}
varying vec2 vUv;
varying vec4 vCol;
varying float vShape;
varying float vLit;
varying vec3 vWp;
varying float vSeed;
${COMMON}
${CAVE_VOLUME}
void main() {
  float d = length(vUv) * 2.0;
  float a = 0.0;
  // the drawn shapes (stroke, blot, burst) carry an ink edge: core is where the paint is
  float core = 1.0;
  if (vShape < 0.5) a = smoothstep(1.0, 0.0, d); // soft
  else if (vShape < 1.5) a = smoothstep(1.0, 0.2, abs(vUv.x) * 2.0) * smoothstep(1.0, 0.0, abs(vUv.y) * 2.0); // spark
  else if (vShape < 2.5) a = step(abs(vUv.x) * 2.0 + abs(vUv.y) * 1.1, 0.9); // leaf: a little diamond
  else if (vShape < 3.5) a = smoothstep(0.12, 0.0, abs(d - 0.82)); // ring
  else if (vShape < 4.5) a = smoothstep(0.5, 0.0, abs(vUv.x) * abs(vUv.y) * 60.0 + d * 0.5) ; // star
  else if (vShape < 5.5) { float n = texture2D(uNoiseTex, vUv * 0.35 + vCol.rg).r; a = smoothstep(1.0, 0.15, d + (n - 0.5) * 0.6); a *= a; } // puff
  else if (vShape < 6.5 || vShape > 10.5) a = smoothstep(1.0, 0.6, abs(vUv.x) * 6.0) * smoothstep(1.0, 0.0, abs(vUv.y) * 2.0); // drop
  else if (vShape < 7.5) {
    // stroke: a loaded brush dragged fast, full in its belly and breaking into dry streaks toward its head
    float y = clamp(vUv.y + 0.5, 0.0, 1.0);
    float w = pow(sin(y * 3.14159), 0.6);
    float edge = abs(vUv.x) * 2.0;
    float streak = texture2D(uNoiseTex, vec2(vUv.x * 0.9 + vSeed, y * 0.05 + vSeed * 0.37)).r;
    float dry = smoothstep(0.4, 0.95, y) * 0.72;
    float hairs = smoothstep(dry, dry + 0.1, streak + 0.18);
    a = smoothstep(w, w - 0.1, edge) * hairs;
    core = smoothstep(w - 0.2, w - 0.34, edge) * hairs;
  } else if (vShape < 8.5) {
    // blot: a ragged drop with lobes
    float n = texture2D(uNoiseTex, vUv * 0.22 + vSeed).r;
    float ang = atan(vUv.y, vUv.x);
    float r = d + (n - 0.5) * 0.5 + 0.12 * sin(ang * 5.0 + vSeed * 9.0) + 0.07 * sin(ang * 9.0 + vSeed * 4.0);
    a = smoothstep(0.8, 0.74, r);
    core = smoothstep(0.64, 0.56, r);
  } else if (vShape > 9.5) {
    // mark: a chubby five-point star, drawn and filled
    float ang = atan(vUv.x, vUv.y) + vSeed;
    float aa = abs(mod(ang, 1.2566) - 0.6283);
    float rr = d * (cos(0.6283 - aa) + sin(0.6283 - aa) * 2.0);
    a = smoothstep(0.9, 0.84, rr);
    core = smoothstep(0.7, 0.62, rr);
  } else {
    // burst: nine short strokes of uneven length, flying outward
    float k = (atan(vUv.y, vUv.x) / 6.2832 + vSeed) * 9.0;
    float f = abs(fract(k) - 0.5) * (0.6 + d);
    float len = 0.55 + 0.45 * fract(sin(floor(k) * 37.7 + vSeed * 11.0) * 43758.5);
    float along = smoothstep(0.28, 0.4, d) * smoothstep(len, len - 0.15, d);
    a = smoothstep(0.2, 0.13, f) * along;
    core = smoothstep(0.1, 0.05, f) * along;
  }
  a *= vCol.a;
  if (a < 0.004) discard;
  vec3 col = mix(min(vCol.rgb, vec3(0.085, 0.045, 0.062)), vCol.rgb, core);
  if (vLit > 0.5) {
    vec4 w = texture2D(uWorldTex, worldUv(vWp));
    vec4 column = caveColumn(vWp.xz);
    float under = caveLightMask(vWp, column, false);
    vec3 light = uSkyColor * 0.9 + uSunColor * 0.45 * mix(0.34, 1.0, w.a);
    if (under > 0.0) light = uCaveAmb + caveBounce(vWp, column.x);
    col *= light;
    float f = 1.0 - exp(-distance(vWp, uCamPos) * uFog.x * (1.0 + (1.0 - w.a) * 2.0));
    col = mix(col, uFogColor, f * (1.0 - under));
  }
  gl_FragColor = vec4(col, a);
}
`;

class Batch {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array; private col: Float32Array; private misc: Float32Array; private vel: Float32Array;
  private aPos: THREE.InstancedBufferAttribute; private aCol: THREE.InstancedBufferAttribute; private aMisc: THREE.InstancedBufferAttribute; private aVel: THREE.InstancedBufferAttribute;
  private geo: THREE.InstancedBufferGeometry;
  count = 0;
  constructor(additive: boolean, cap: number) {
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    this.pos = new Float32Array(cap * 4); this.col = new Float32Array(cap * 4); this.misc = new Float32Array(cap * 4); this.vel = new Float32Array(cap * 3);
    g.setAttribute('aPos', (this.aPos = new THREE.InstancedBufferAttribute(this.pos, 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute));
    g.setAttribute('aCol', (this.aCol = new THREE.InstancedBufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute));
    g.setAttribute('aMisc', (this.aMisc = new THREE.InstancedBufferAttribute(this.misc, 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute));
    g.setAttribute('aVel', (this.aVel = new THREE.InstancedBufferAttribute(this.vel, 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute));
    const m = new THREE.ShaderMaterial({
      uniforms: { ...G }, vertexShader: pVert, fragmentShader: pFrag, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    veilBlend(m, additive);
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 21 : 20;
  }
  begin(): void { this.count = 0; }
  push(x: number, y: number, z: number, size: number, r: number, g: number, b: number, a: number, rot: number, shape: number, stretch: number, lit: number, vx: number, vy: number, vz: number): void {
    const i = this.count++;
    const p = this.pos, c = this.col, m = this.misc, v = this.vel;
    p[i * 4] = x; p[i * 4 + 1] = y; p[i * 4 + 2] = z; p[i * 4 + 3] = size;
    c[i * 4] = r; c[i * 4 + 1] = g; c[i * 4 + 2] = b; c[i * 4 + 3] = a;
    m[i * 4] = rot; m[i * 4 + 1] = shape; m[i * 4 + 2] = stretch; m[i * 4 + 3] = lit;
    v[i * 3] = vx; v[i * 3 + 1] = vy; v[i * 3 + 2] = vz;
  }
  end(): void {
    this.geo.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aMisc.needsUpdate = this.aVel.needsUpdate = true;
    this.aPos.addUpdateRange(0, this.count * 4); this.aCol.addUpdateRange(0, this.count * 4); this.aMisc.addUpdateRange(0, this.count * 4); this.aVel.addUpdateRange(0, this.count * 3);
  }
}

interface P {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number;
  s0: number; s1: number; r0: number; g0: number; b0: number; r1: number; g1: number; b1: number;
  alpha: number; grav: number; drag: number; rot: number; spin: number; shape: number; add: boolean; stretch: number; lit: number; floor: number; alive: boolean;
}

const _c = new THREE.Color();

export class Particles {
  readonly group = new THREE.Group();
  private add = new Batch(true, MAX);
  private alpha = new Batch(false, MAX);
  private pool: P[] = [];
  private live = 0;
  private cursor = 0;

  constructor() {
    for (let i = 0; i < MAX; i++) this.pool.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, s0: 1, s1: 1, r0: 1, g0: 1, b0: 1, r1: 1, g1: 1, b1: 1, alpha: 1, grav: 0, drag: 0, rot: 0, spin: 0, shape: 0, add: false, stretch: 0, lit: 0, floor: -1e9, alive: false });
    this.group.add(this.alpha.mesh, this.add.mesh);
    this.group.name = 'particles';
  }

  emit(o: EmitOpts): void {
    // ring buffer: the oldest particle gives way when the pool is full
    let p = this.pool[this.cursor];
    for (let tries = 0; tries < 24 && p.alive; tries++) { this.cursor = (this.cursor + 1) % MAX; p = this.pool[this.cursor]; }
    this.cursor = (this.cursor + 1) % MAX;
    p.alive = true;
    p.x = o.x; p.y = o.y; p.z = o.z; p.vx = o.vx ?? 0; p.vy = o.vy ?? 0; p.vz = o.vz ?? 0;
    p.life = 0; p.max = o.life; p.s0 = o.size; p.s1 = o.sizeEnd ?? o.size;
    const glow = o.glow ?? 1;
    _c.setHex(o.color, THREE.SRGBColorSpace); p.r0 = _c.r * glow; p.g0 = _c.g * glow; p.b0 = _c.b * glow;
    _c.setHex(o.colorEnd ?? o.color, THREE.SRGBColorSpace); p.r1 = _c.r * glow; p.g1 = _c.g * glow; p.b1 = _c.b * glow;
    p.alpha = o.alpha ?? 1; p.grav = o.gravity ?? 0; p.drag = o.drag ?? 0; p.rot = o.rot ?? Math.random() * 6.28; p.spin = o.spin ?? 0;
    p.shape = o.shape ?? Shape.Soft; p.add = o.additive ?? false; p.stretch = o.flat ? -1 : o.stretch ?? 0; p.lit = o.lit ? 1 : 0; p.floor = o.floor ?? -1e9;
  }

  update(dt: number): void {
    this.add.begin(); this.alpha.begin();
    let live = 0;
    for (let i = 0; i < MAX; i++) {
      const p = this.pool[i];
      if (!p.alive) continue;
      p.life += dt;
      if (p.life >= p.max) { p.alive = false; continue; }
      live++;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy = p.vy * k - p.grav * dt; p.vz *= k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < p.floor) { p.y = p.floor; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; }
      p.rot += p.spin * dt;
      const t = p.life / p.max;
      const size = p.s0 + (p.s1 - p.s0) * t;
      // quick in, slow out
      const fade = Math.min(1, t * 8) * (1 - t * t);
      const b = p.add ? this.add : this.alpha;
      b.push(p.x, p.y, p.z, size, p.r0 + (p.r1 - p.r0) * t, p.g0 + (p.g1 - p.g0) * t, p.b0 + (p.b1 - p.b0) * t, p.alpha * fade, p.rot, p.shape, p.stretch, p.lit, p.vx, p.vy, p.vz);
    }
    this.live = live;
    this.add.end(); this.alpha.end();
  }

  get count(): number { return this.live; }

  // ---------------------------------------------------------------- presets
  /** Sparks flying from a point (hits, embers bursting). */
  sparks(x: number, y: number, z: number, n: number, color = 0xffc46b, speed = 5, size = 0.16): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, e = Math.random() * 1.4 - 0.2, s = speed * (0.4 + Math.random() * 0.8);
      this.emit({ x, y, z, vx: Math.cos(a) * Math.cos(e) * s, vy: Math.sin(e) * s + 1.5, vz: Math.sin(a) * Math.cos(e) * s, life: 0.35 + Math.random() * 0.45, size, sizeEnd: 0.02, color, colorEnd: 0xff5a1f, glow: 3, gravity: 9, drag: 1.2, shape: Shape.Spark, additive: true, stretch: 1.4 });
    }
  }
  /** A soft pop of dust or moss. */
  puff(x: number, y: number, z: number, n: number, color = 0xcfc7b0, spread = 1, size = 0.7, up = 0.6): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, s = spread * (0.3 + Math.random() * 0.9);
      this.emit({ x: x + Math.cos(a) * 0.15, y: y + Math.random() * 0.2, z: z + Math.sin(a) * 0.15, vx: Math.cos(a) * s, vy: up * (0.3 + Math.random()), vz: Math.sin(a) * s, life: 0.5 + Math.random() * 0.5, size: size * 0.4, sizeEnd: size * (0.9 + Math.random() * 0.6), color, alpha: 0.55, drag: 2.5, gravity: -0.4, shape: Shape.Puff, lit: true, spin: (Math.random() - 0.5) * 2 });
    }
  }
  leaves(x: number, y: number, z: number, n: number, color = 0x7fb548, spread = 2.5): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, s = spread * (0.3 + Math.random());
      this.emit({ x, y, z, vx: Math.cos(a) * s, vy: 1.5 + Math.random() * 2.5, vz: Math.sin(a) * s, life: 0.9 + Math.random() * 0.9, size: 0.14 + Math.random() * 0.1, color, colorEnd: 0xb7d95a, gravity: 3.5, drag: 1.6, shape: Shape.Leaf, lit: true, spin: (Math.random() - 0.5) * 12 });
    }
  }
  /** A ring of light running out from a point; `flat` lays it on the ground instead of facing it to the lens. */
  ring(x: number, y: number, z: number, color = 0xffe2a0, size = 3, life = 0.4, glow = 2, flat = false): void {
    this.emit({ x, y, z, life, size: size * 0.2, sizeEnd: size, color, glow, shape: Shape.Ring, additive: true, flat });
    // light alone is lost on pale ground (lit slate, a paper yard): an ink line runs round the outside of the ring
    this.emit({ x, y, z, life, size: size * 0.2 * 1.17, sizeEnd: size * 1.17, color: 0x1c1426, glow: 1, shape: Shape.Ring, additive: false, flat });
  }
  flash(x: number, y: number, z: number, color = 0xfff0c8, size = 2.4, life = 0.14, glow = 4): void {
    this.emit({ x, y, z, life, size, sizeEnd: size * 0.3, color, glow, shape: Shape.Star, additive: true });
    // (the soft light behind the star is small and thin: at the star's own size it was a pale disc over whoever stood by)
    this.emit({ x, y, z, life: life * 1.4, size: size * 0.5, sizeEnd: size * 0.9, color, glow: glow * 0.28, shape: Shape.Soft, additive: true });
  }
  /** One brush stroke through a point, lying along (dx, dy, dz): the mark a blow leaves. */
  slash(x: number, y: number, z: number, dx: number, dy: number, dz: number, size = 1.4, color = 0xfff4d6, life = 0.22): void {
    const l = Math.hypot(dx, dy, dz) || 1, s = 0.8;
    this.emit({ x: x - (dx / l) * 0.05, y: y - (dy / l) * 0.05, z: z - (dz / l) * 0.05, vx: (dx / l) * s, vy: (dy / l) * s, vz: (dz / l) * s, life, size: size * 0.6, sizeEnd: size * 0.85, color, shape: Shape.Stroke, stretch: 8 });
  }
  /** Short strokes flying out from a blow, as a hand would draw an impact. */
  burst(x: number, y: number, z: number, size = 1.6, color = 0xfff4d6, life = 0.2): void {
    this.emit({ x, y, z, life, size: size * 0.45, sizeEnd: size * 1.15, color, shape: Shape.Burst });
  }
  /** Stars turning over a dazed head, the mark that says it is open to a blow. Call on a short timer with the clock. */
  daze(x: number, y: number, z: number, r: number, t: number): void {
    for (let k = 0; k < 3; k++) {
      const a = t * 4.2 + k * 2.094;
      // (a quarter of a metre clear of the head, and small enough that a hat's tip still reads under them)
      this.emit({ x: x + Math.cos(a) * r, y: y + 0.24 + Math.sin(a * 2 + k) * 0.05, z: z + Math.sin(a) * r, life: 0.1, size: 0.26, sizeEnd: 0.26, color: 0xffd24a, shape: Shape.Mark, rot: k * 0.5 });
    }
  }
  /** Blots thrown along (dx, dz): ink when something is unmade, paint when something is struck. */
  blots(x: number, y: number, z: number, dx: number, dz: number, n: number, color = 0x2b2118, size = 0.3, speed = 4.5): void {
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(dz, dx) + (Math.random() - 0.5) * 1.5, s = speed * (0.35 + Math.random() * 0.8);
      this.emit({ x, y: y + (Math.random() - 0.3) * 0.3, z, vx: Math.cos(a) * s, vy: 1.2 + Math.random() * 3.2, vz: Math.sin(a) * s, life: 0.45 + Math.random() * 0.45, size: size * (0.5 + Math.random() * 0.9), sizeEnd: size * 0.35, color, gravity: 11, drag: 1.4, shape: Shape.Blot });
    }
  }
  /** Flecks off the brush. */
  flecks(x: number, y: number, z: number, dx: number, dz: number, n: number, color = 0xfff4d6, speed = 5): void {
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(dz, dx) + (Math.random() - 0.5) * 2.2, s = speed * (0.4 + Math.random() * 0.8);
      this.emit({ x, y, z, vx: Math.cos(a) * s, vy: 1 + Math.random() * 3, vz: Math.sin(a) * s, life: 0.25 + Math.random() * 0.25, size: 0.2, sizeEnd: 0.06, color, gravity: 12, drag: 1.5, shape: Shape.Drop, stretch: 1.6 });
    }
  }
  smoke(x: number, y: number, z: number, wx: number, wz: number, size = 0.9, color = 0xb9b4ac): void {
    this.emit({ x: x + (Math.random() - 0.5) * 0.2, y, z: z + (Math.random() - 0.5) * 0.2, vx: wx * 0.5 + (Math.random() - 0.5) * 0.2, vy: 0.9 + Math.random() * 0.5, vz: wz * 0.5 + (Math.random() - 0.5) * 0.2, life: 3.2 + Math.random() * 2, size: size * 0.45, sizeEnd: size * 2.4, color, alpha: 0.4, drag: 0.25, shape: Shape.Puff, lit: true, spin: (Math.random() - 0.5) * 0.6 });
  }
  ember(x: number, y: number, z: number, spread = 0.3, rise = 1.4): void {
    this.emit({ x: x + (Math.random() - 0.5) * spread, y, z: z + (Math.random() - 0.5) * spread, vx: (Math.random() - 0.5) * 0.7, vy: rise * (0.6 + Math.random()), vz: (Math.random() - 0.5) * 0.7, life: 0.9 + Math.random() * 1.3, size: 0.07 + Math.random() * 0.06, sizeEnd: 0.01, color: 0xffd27a, colorEnd: 0xff4a12, glow: 3.5, drag: 0.5, gravity: -0.6, shape: Shape.Soft, additive: true });
  }
}

// ---------------------------------------------------------------- flames
const fVert = /* glsl */ `
attribute vec4 aFlame; // xyz, size
attribute vec4 aParam; // phase, heat (0..1.5), tint (0 warm .. 1 cold blue-green), lean
uniform float uTime;
uniform vec4 uWind;
varying vec2 vUv;
varying vec3 vParam;
varying vec3 vFw;
varying float vLens;
void main() {
  vUv = position.xy;
  vParam = aParam.xyz;
  // a lens that stands in a fire sees nothing else: the fire thins to a ghost as the lens comes inside its width
  vLens = mix(0.1, 1.0, smoothstep(aFlame.w * 0.45, aFlame.w * 1.1 + 0.4, distance(cameraPosition.xz, aFlame.xz)));
  vec3 camR = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
  float size = aFlame.w;
  vec3 wp = aFlame.xyz + camR * position.x * size * 0.9 + vec3(0.0, position.y * size * 1.6, 0.0);
  // the tip leans with the wind and with movement
  wp.xz += (uWind.xy * 0.18 * uWind.z + vec2(aParam.w)) * position.y * position.y * size;
  vFw = wp;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;
const fFrag = /* glsl */ `
uniform float uTime;
uniform sampler2D uNoiseTex;
uniform vec4 uPlayer;
varying vec2 vUv;
varying vec3 vParam;
varying vec3 vFw;
varying float vLens;
void main() {
  float y = vUv.y;
  float ph = vParam.x;
  float n1 = texture2D(uNoiseTex, vec2(vUv.x * 0.55 + ph, y * 0.5 - uTime * 0.85 + ph * 3.0)).r;
  float n2 = texture2D(uNoiseTex, vec2(vUv.x * 1.3 - ph, y * 1.1 - uTime * 1.6)).g;
  // the whole flame bends like a leaf in a draught, one way and then the other
  float bend = sin(uTime * 1.7 + ph * 5.0) * 0.5 + sin(uTime * 2.9 + ph) * 0.3;
  float x = vUv.x + (n1 - 0.5) * 0.36 * y + (n2 - 0.5) * 0.14 * y - bend * 0.2 * y * y;
  // the outer tongue: round at the base, drawn out to a bent point
  float w = 0.44 * pow(min(y * 5.0, 1.0), 0.6) * pow(1.0 - y, 0.85);
  float f = 1.0 - abs(x) / max(w, 0.001);
  f -= (n2 - 0.35) * 0.55 * y + y * 0.12;
  // a second, shorter tongue licks up one side of it and tears away
  float side = mix(-1.0, 1.0, step(0.5, fract(ph * 0.37)));
  float lick = fract(uTime * 0.5 + ph);
  float sy = y / mix(0.42, 0.68, lick);
  float sx = vUv.x - side * (0.15 + 0.08 * lick) + (n2 - 0.5) * 0.2 * sy + bend * 0.1 * sy;
  float sw = 0.2 * pow(min(sy * 4.0, 1.0), 0.6) * pow(max(1.0 - sy, 0.0), 0.8);
  float f2 = (1.0 - abs(sx) / max(sw, 0.001) - (n1 - 0.3) * 0.5 * sy) * step(sy, 1.0);
  f = max(f, f2 * 0.85 * (1.0 - lick * lick * 0.6));
  float heat = vParam.y;
  float outer = smoothstep(0.0, 0.07, f);
  // a yellow tongue inside the orange one, two thirds its height; white only in the bottom third; a deep red edge
  float mid = smoothstep(0.3, 0.38, f - y * 0.42);
  float core = smoothstep(0.5, 0.6, f - y * 1.25);
  float rim = 1.0 - smoothstep(0.06, 0.24, f);
  vec3 cOut = mix(vec3(1.0, 0.3, 0.04), vec3(0.1, 0.75, 0.6), vParam.z);
  vec3 cMid = mix(vec3(1.0, 0.62, 0.1), vec3(0.35, 1.0, 0.8), vParam.z);
  vec3 cCore = mix(vec3(1.0, 0.93, 0.6), vec3(0.85, 1.0, 0.95), vParam.z);
  vec3 cRim = mix(vec3(0.86, 0.12, 0.02), vec3(0.04, 0.42, 0.46), vParam.z);
  vec3 col = mix(cOut, cMid, mid);
  col = mix(col, cCore, core);
  col = mix(col, cRim, rim * 0.7);
  float a = outer * heat * vLens;
  // a fire that stands between the lens and the hero thins to a ghost of itself over them (the bowl under it is
  // cut away the same way, render/toon.ts)
  {
    vec3 toH = uPlayer.xyz + vec3(0.0, 0.95, 0.0) - cameraPosition;
    float hl = length(toH);
    vec3 hd = toH / max(hl, 0.001);
    vec3 toF = vFw - cameraPosition;
    float along = dot(toF, hd);
    if (hl < 15.0 && hl > 2.0 && along > 0.0 && along < hl - 0.45) {
      // (hood to boots, as the cut is; and nearly gone right over the figure, so it never bleaches the staff)
      vec3 atH = cameraPosition + toF * (hl / max(along, 0.001));
      float hy = clamp(atH.y - uPlayer.y, 0.3, 1.5);
      float off = length(atH - vec3(uPlayer.x, uPlayer.y + hy, uPlayer.z));
      a *= mix(0.05, 1.0, smoothstep(0.62, 1.55, off / mix(0.4, 0.74, smoothstep(0.3, 0.8, hy))));
    }
  }
  if (a < 0.01) discard;
  gl_FragColor = vec4(col * (1.6 + core * 1.6 + mid * 0.5) * min(heat, 1.3), a);
}
`;

export interface Flame { x: number; y: number; z: number; size: number; heat: number; tint: number; lean: number; phase: number; on: boolean; /** burns on unbowed when the rest gutter (the beacons, the fires under the hills) */ steady?: boolean; }

export class Flames {
  readonly mesh: THREE.Mesh;
  readonly list: Flame[] = [];
  private cap = 160;
  private a = new Float32Array(this.cap * 4);
  private b = new Float32Array(this.cap * 4);
  private aAttr: THREE.InstancedBufferAttribute; private bAttr: THREE.InstancedBufferAttribute;
  private geo = new THREE.InstancedBufferGeometry();

  constructor() {
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3));
    this.geo.setIndex([0, 1, 2, 1, 3, 2]);
    this.geo.setAttribute('aFlame', (this.aAttr = new THREE.InstancedBufferAttribute(this.a, 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute));
    this.geo.setAttribute('aParam', (this.bAttr = new THREE.InstancedBufferAttribute(this.b, 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute));
    const m = new THREE.ShaderMaterial({ uniforms: { uTime: G.uTime, uWind: G.uWind, uNoiseTex: G.uNoiseTex, uPlayer: G.uPlayer }, vertexShader: fVert, fragmentShader: fFrag, transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide });
    veilBlend(m, false);
    this.mesh = new THREE.Mesh(this.geo, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 19;
    this.mesh.name = 'flames';
  }

  add(x: number, y: number, z: number, size = 1, on = true, tint = 0): Flame {
    const f: Flame = { x, y, z, size, heat: on ? 1 : 0, tint, lean: 0, phase: Math.random() * 10, on };
    this.list.push(f);
    return f;
  }
  remove(f: Flame): void { const i = this.list.indexOf(f); if (i >= 0) this.list.splice(i, 1); }

  /** 0..1: the Mistfall lies on the land and every open flame cowers, shudders and now and then all but goes out */
  gutter = 0;
  private t = 0;

  update(dt: number, cam: THREE.Vector3): void {
    let n = 0;
    this.t += dt;
    const t = this.t;
    for (const f of this.list) {
      // flames swell up when lit and gutter out when snuffed
      const target = f.on ? 1 : 0;
      f.heat += (target - f.heat) * Math.min(1, dt * (f.on ? 5 : 3));
      if (f.heat < 0.02 || n >= this.cap) continue;
      const dx = f.x - cam.x, dy = f.y - cam.y, dz = f.z - cam.z;
      if (dx * dx + dy * dy + dz * dz > 420 * 420) continue;
      const k = n * 4;
      const gu = f.steady ? 0 : this.gutter;
      const low = gu > 0 ? gu * (0.55 + 0.25 * Math.sin(t * 9.1 + f.phase * 3.7) * Math.sin(t * 2.3 + f.phase) + 0.4 * Math.max(0, Math.sin(t * 0.9 + f.phase * 5.1)) ** 8) : 0;
      this.a[k] = f.x; this.a[k + 1] = f.y; this.a[k + 2] = f.z; this.a[k + 3] = f.size * (0.35 + 0.65 * f.heat) * (1 - 0.5 * low);
      this.b[k] = f.phase; this.b[k + 1] = f.heat * (1 - 0.4 * low); this.b[k + 2] = f.tint; this.b[k + 3] = f.lean + gu * 0.5 * Math.sin(t * 3.1 + f.phase * 2);
      n++;
    }
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    this.aAttr.needsUpdate = this.bAttr.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- weapon trails
/** A ribbon swept out by a weapon's edge: bright at the leading edge, gone in a blink. */
export class Trail {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private alpha: Float32Array;
  private age: Float32Array;
  private n = 0;
  private mat: THREE.ShaderMaterial;
  private geo: THREE.BufferGeometry;
  private live = false;

  private segs = 18;
  private life = 0.16;
  constructor(segs = 18, life = 0.16) { this.segs = segs; this.life = life;
    this.pos = new Float32Array(segs * 2 * 3);
    this.alpha = new Float32Array(segs * 2);
    this.age = new Float32Array(segs);
    const idx: number[] = [];
    for (let i = 0; i < segs - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(1, 1, 1) }, uGlow: { value: 2 } },
      vertexShader: 'attribute float aAlpha; varying float vA; void main(){ vA = aAlpha; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uColor; uniform float uGlow; varying float vA; void main(){ gl_FragColor = vec4(uColor * uGlow * vA * vA, 1.0); }',
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, transparent: true,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  setColor(hex: number, glowAmt = 2): void { this.mat.uniforms.uColor.value.set(hex).convertSRGBToLinear(); this.mat.uniforms.uGlow.value = glowAmt; }

  /** Feed the edge's two ends every frame while the weapon is swinging. */
  feed(base: THREE.Vector3, tip: THREE.Vector3): void {
    const s = this.segs;
    // shift everything back one slot
    this.pos.copyWithin(6, 0, (s - 1) * 6);
    this.age.copyWithin(1, 0, s - 1);
    this.pos[0] = base.x; this.pos[1] = base.y; this.pos[2] = base.z;
    this.pos[3] = tip.x; this.pos[4] = tip.y; this.pos[5] = tip.z;
    this.age[0] = 0;
    this.n = Math.min(s, this.n + 1);
    this.live = true;
  }

  update(dt: number): void {
    if (!this.live) { this.mesh.visible = false; return; }
    let any = false;
    for (let i = 0; i < this.segs; i++) {
      this.age[i] += dt;
      const a = i < this.n ? Math.max(0, 1 - this.age[i] / this.life) : 0;
      if (a > 0) any = true;
      this.alpha[i * 2] = a * 0.25; this.alpha[i * 2 + 1] = a;
    }
    if (!any) { this.live = false; this.n = 0; this.mesh.visible = false; return; }
    // collapse unused segments onto the last used one so no stray triangles show
    for (let i = this.n; i < this.segs; i++) { const src = (this.n - 1) * 6, dst = i * 6; for (let k = 0; k < 6; k++) this.pos[dst + k] = this.pos[src + k]; }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
    this.mesh.visible = true;
  }
  /** Break the ribbon so the next swing does not join to the last. */
  cut(): void { this.n = 0; }
}
