// A wash of shadow under every living body, so feet sit on the ground (bible 2.4, the disc under every
// figure). In this look it is not a dark disc but a puddle of the page's blue-grey shadow wash with a
// ragged edge, multiplied over the ground: one draw for every body in view.
import * as THREE from 'three';
import { G } from './globals.ts';

/** What a body gives to get a wash: where it stands and how wide it is. */
export interface Body { readonly root: THREE.Object3D; readonly girth: number }

/** Every living body. A rig joins when it is made and leaves when it is disposed. */
export const BODIES = new Set<Body>();

const MAX = 64;
const FAR = 70;

export class Contact {
  readonly mesh: THREE.InstancedMesh;
  private k: THREE.InstancedBufferAttribute;
  private m = new THREE.Matrix4();
  private p = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private n = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);

  private ground: (x: number, y: number, z: number) => number;
  constructor(scene: THREE.Scene, ground: (x: number, y: number, z: number) => number) { this.ground = ground;
    const geo = new THREE.CircleGeometry(1, 20);
    geo.rotateX(-Math.PI / 2);
    this.k = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    this.k.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('k', this.k);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uNoiseTex: G.uNoiseTex },
      vertexShader: /* glsl */ `
        attribute float k;
        varying vec2 vP; varying float vK; varying vec2 vW;
        void main() {
          vP = position.xz; vK = k;
          vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vW = w.xz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uNoiseTex;
        varying vec2 vP; varying float vK; varying vec2 vW;
        void main() {
          // a wash that stops on dry paper: the edge wanders, and pools a little darker just inside itself
          float n = texture2D(uNoiseTex, vW * 0.11).r - 0.5;
          float r = length(vP) + n * 0.22;
          float a = 1.0 - smoothstep(0.42, 0.92, r);
          a += 0.16 * smoothstep(0.5, 0.74, r) * (1.0 - smoothstep(0.78, 0.92, r));
          a *= vK;
          // and darkest right under the soles, gone within half the wash: on dark stone the wide wash alone is lost
          float core = (1.0 - smoothstep(0.04, 0.5, r)) * vK;
          gl_FragColor = vec4(mix(vec3(1.0), vec3(0.50, 0.52, 0.72), a) * mix(vec3(1.0), vec3(0.6, 0.6, 0.74), core), 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      // multiplied over the ground, and the picture's veil (its alpha) left as it was
      blending: THREE.CustomBlending,
      blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  private near: number[][] = [];
  private pool: number[][] = [];
  update(cam: THREE.Vector3, under: boolean): void {
    let n = 0;
    const near = this.near;
    near.length = 0;
    for (const b of BODIES) {
      if (n >= MAX) break;
      if (!shown(b.root)) continue;
      b.root.getWorldPosition(this.p);
      const { x, y, z } = this.p;
      const d = Math.hypot(x - cam.x, y - cam.y, z - cam.z);
      if (d > FAR) continue;
      const gy = this.ground(x, y + 0.5, z);
      const lift = y - gy;
      // gone by 2.5 m off the ground, or when the ground here is not the thing it stands on (a bridge, a roof)
      if (lift > 2.5 || lift < -0.6) continue;
      b.root.getWorldScale(this.s);
      const r = Math.min(1.9, Math.max(0.4, b.girth * this.s.x * 1.25 + 0.16)) * (1 + Math.max(0, lift) * 0.22);
      // lie on the slope
      const e = 0.5;
      this.n.set(this.ground(x - e, y + 0.5, z) - this.ground(x + e, y + 0.5, z), 2 * e, this.ground(x, y + 0.5, z - e) - this.ground(x, y + 0.5, z + e)).normalize();
      if (this.n.y < 0.7) this.n.set(0, 1, 0);
      this.q.setFromUnitVectors(this.up, this.n);
      this.s.set(r, 1, r);
      this.p.set(x, gy + 0.045, z);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(n, this.m);
      // stronger under the hills than under open sky, fading with height and into the distance
      const k = (under ? 0.8 : 0.62) * (1 - Math.max(0, lift) / 2.5) * (1 - Math.max(0, (d - FAR * 0.7) / (FAR * 0.3)));
      this.k.setX(n, k);
      // records are kept from frame to frame: nothing is thrown away to draw a shadow
      const rec = (this.pool[n] ??= [0, 0, 0, 0, 0]);
      rec[0] = d; rec[1] = x; rec[2] = z; rec[3] = r; rec[4] = k;
      near.push(rec);
      n++;
    }
    // the nearest eight also darken the grass that stands round their feet: blades hide the wash on the turf
    near.sort((a, b) => a[0] - b[0]);
    const ub = G.uBodies.value;
    for (let i = 0; i < 8; i++) { const b = near[i]; if (b) ub[i].set(b[1], b[2], b[3], b[4]); else ub[i].set(0, 0, 1, 0); }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.k.needsUpdate = true;
  }
}

function shown(o: THREE.Object3D): boolean {
  let top: THREE.Object3D = o;
  for (let c: THREE.Object3D | null = o; c; c = c.parent) {
    if (!c.visible) return false;
    top = c;
  }
  return (top as THREE.Scene).isScene === true;
}
