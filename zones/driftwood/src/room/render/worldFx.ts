// Moving world dressing that is not a Site: falling water in the Dry Deep, bubble risers, lift vines.

import * as THREE from 'three';
import { CEIL, MAELSTROM } from '../world/layout.ts';
import type { Terrain } from '../world/terrain.ts';
import { DEEP_FALLS } from './sitesDeep.ts';
import { PT } from '../../cuts/vfx.ts';
import type { Vfx } from '../../cuts/types.ts';
import { LOOK_NEW } from './look.ts';
import { noiseTex } from './noiseTex.ts';

const COLUMN_VERT = /* glsl */ `varying vec2 vUv; varying vec3 vW; varying vec3 vC;
  void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vC = modelMatrix[3].xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

/** Falling (or rising) streaks on a tube. uDir: -1 falls, +1 rises. */
const COLUMN_FRAG = /* glsl */ `varying vec2 vUv; varying vec3 vW;
  uniform float uT; uniform float uDir; uniform float uLen; uniform vec3 uA; uniform vec3 uB; uniform float uAlpha; uniform float uCols;
  float h(float n){ return fract(sin(n * 127.1) * 43758.5453); }
  void main(){
    float col = floor(vUv.x * uCols);
    float sp = 0.55 + h(col) * 0.9;
    float y = vUv.y * uLen * (0.6 + h(col + 9.0) * 0.8) - uDir * uT * sp + h(col + 3.0) * 7.0;
    float f = fract(y);
    float streak = step(0.42 + h(col + floor(y)) * 0.3, f);
    float edge = smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
    float a = (0.34 + streak * 0.5) * edge * uAlpha;
    gl_FragColor = vec4(mix(uA, uB, streak), a);
    #include <colorspace_fragment>
  }`;

/**
 * The cel look's moving water on a tube (docs/LOOK.md, falls and risers): no lattice. Tongues of light
 * water and white, long and tapered, cut from the shared noise drawn out along the fall, in three flat
 * values. They have a cause and a decay: the sheet is whole where it starts (a fall's lip, a riser's
 * foot), tears into tongues as it travels, and a fall ends in a ragged white foot of spray. Many columns
 * (uCols over 200) is rain: a soft slanted veil of streaks of two widths, never cut hard.
 */
const COLUMN_CEL = /* glsl */ `varying vec2 vUv; varying vec3 vW; varying vec3 vC;
  uniform float uT; uniform float uDir; uniform float uLen; uniform vec3 uA; uniform vec3 uB; uniform float uAlpha; uniform float uCols;
  uniform sampler2D uNoiseTex;
  void main(){
    float p = uDir < 0.0 ? 1.0 - vUv.y : vUv.y;
    float k = max(1.0, floor(uCols / 7.0 + 0.5));
    float run = uDir * uT;
    float edge = smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
    if (uCols > 200.0) {
      float slant = vUv.y * 0.5;
      float r1 = texture2D(uNoiseTex, vec2((vUv.x * k + slant) * 0.5, vUv.y * uLen * 0.11 - run * 0.03)).r;
      float r2 = texture2D(uNoiseTex, vec2(vUv.x * k * 0.19 + slant * 0.4 + 0.3, vUv.y * uLen * 0.05 - run * 0.017)).g;
      float veil = smoothstep(0.5, 0.72, r1) * 0.7 + smoothstep(0.46, 0.7, r2) * 0.55;
      gl_FragColor = vec4(mix(uA, uB, veil), (0.12 + veil) * edge * uAlpha * (0.45 + 0.55 * vUv.y));
      #include <colorspace_fragment>
      return;
    }
    // a lens in the fall sees through what is next to it: the spray round it was one white frame
    float nearK = uDir < 0.0 ? smoothstep(4.0, 17.0, length(cameraPosition - vW)) : 1.0;
    if (vUv.y > 1.5) {
      float t = fract(vUv.y);
      if (vUv.y < 3.5) {
        // the splash ring on the pool: churned white at the fall's foot, rings of foam running out and thinning
        float rn = texture2D(uNoiseTex, vec2(vUv.x * 3.0, t * 0.5 - uT * 0.04)).r;
        float w = fract(t * 2.6 - uT * 0.42 + rn * 0.4);
        float ring = smoothstep(0.0, 0.1, w) * (1.0 - smoothstep(0.2, 0.36, w)) * (1.0 - t) * smoothstep(0.3, 0.55, rn + 0.25 * (1.0 - t));
        float churn = (1.0 - smoothstep(0.0, 0.26 + rn * 0.2, t)) * smoothstep(0.3, 0.6, rn + 0.2);
        gl_FragColor = vec4(uB, max(ring * 0.6, churn * 0.7) * smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.7, 1.0, t)) * uAlpha);
      } else if (vUv.y > 5.5) {
        // the impact (gap list r2: "impact spray"): where the fall strikes, white water is thrown up in a crown
        // of tongues, thick at the foot and torn to points, each leaping and dropping on its own beat
        float tn = texture2D(uNoiseTex, vec2(vUv.x * 5.0, uT * 0.035)).r;
        float tn2 = texture2D(uNoiseTex, vec2(vUv.x * 13.0 + 0.4, t * 0.3 - uT * 0.11)).g;
        float top = 0.3 + 0.7 * smoothstep(0.3, 0.72, tn + 0.12 * sin(uT * 1.9 + vUv.x * 40.0));
        float sp = (1.0 - smoothstep(top * 0.72, top, t + (tn2 - 0.5) * 0.24)) * smoothstep(0.0, 0.06, t);
        float face = abs(dot(normalize(vW.xz - vC.xz), normalize(cameraPosition.xz - vW.xz)));
        gl_FragColor = vec4(mix(uB, uA, 0.18 * t), sp * (0.92 - 0.35 * t) * smoothstep(0.1, 0.6, face) * uAlpha * nearK);
      } else {
        // mist: soft torn puffs that rise off the foot and are gone a few metres up
        float mn = texture2D(uNoiseTex, vec2(vUv.x * 2.0 + uT * 0.008, t * 0.45 - uT * 0.05)).r;
        // the skirt is a cone: it is drawn only where it faces the eye, so it never shows its own outline
        float face = abs(dot(normalize(vW.xz - vC.xz), normalize(cameraPosition.xz - vW.xz)));
        float mist = smoothstep(0.34, 0.7, mn + (0.5 - t) * 0.3) * smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(0.2, 0.9, t)) * smoothstep(0.25, 0.8, face);
        gl_FragColor = vec4(mix(uA, uB, 0.9), mist * 0.7 * uAlpha * nearK);
      }
      #include <colorspace_fragment>
      return;
    }
    float n1 = texture2D(uNoiseTex, vec2(vUv.x * k, vUv.y * uLen / 22.0 - run * 0.045)).r;
    float n2 = texture2D(uNoiseTex, vec2(vUv.x * k * 2.0 + 0.37, vUv.y * uLen / 13.0 - run * 0.077)).g;
    float e = clamp(fwidth(n1) * 1.3, 0.004, 0.05);
    float th = mix(0.4, 0.57, p);
    float light = smoothstep(th - e, th + e, n1);
    float white = max(smoothstep(th + 0.075 - e, th + 0.075 + e, n1), smoothstep(0.6 - e, 0.6 + e, n2) * (1.0 - 0.6 * p));
    // a fall's foot: spray, its top edge torn; it thins into the mist and never ends in a white band
    float foot = uDir < 0.0 ? smoothstep(0.9, 0.96, p + (n2 - 0.5) * 0.22) * 0.7 : 0.0;
    white = max(white, foot);
    float sheet = 0.3;
    if (uCols > 11.0) { // water: the falls and the Deep's risers (a vent of fire keeps its streaks)
      // a fall is braided (critic r6 F4: it read as a pillar): streams cross each other on their way down and
      // close long lenses of clear water between them, each lens its own value of the fall's colour, the
      // crossing streams white and uneven; the whole net is bent by the noise that tears the sheet and runs
      // down with it
      // (four lenses round the column, so two face the eye; a riser's are the same, running up)
      float bq = uCols > 12.0 ? 4.0 : 3.0;
      float bu = vUv.x * bq + (n1 - 0.5) * 1.1, bv = vUv.y * uLen * (uDir < 0.0 ? 0.95 : 1.15) - run * 0.7 + (n2 - 0.5) * (uDir < 0.0 ? 0.7 : 1.5);
      float ba = bu + bv, bb = bu - bv;
      float la = abs(fract(ba) - 0.5), lb = abs(fract(bb) - 0.5);
      float bw = clamp(fwidth(ba) * 1.2, 0.02, 0.2);
      float strand = max((1.0 - smoothstep(0.03, 0.03 + bw, la)) * step(uDir < 0.0 ? 0.14 : 0.62, fract(floor(ba + 0.5) * 0.37 + floor(bv * 0.5) * 0.61)),
                         (1.0 - smoothstep(0.03, 0.03 + bw, lb)) * step(uDir < 0.0 ? 0.14 : 0.62, fract(floor(bb + 0.5) * 0.43 + floor(bv * 0.5) * 0.29)));
      float cell = fract(sin(dot(vec2(floor(ba + 0.5), floor(bb + 0.5)), vec2(12.99, 78.23))) * 43758.5);
      // whole and glassy at the lip, braided once it has fallen a little
      float torn = uDir < 0.0 ? smoothstep(0.02, 0.12, p) : 1.0;
      light = mix(light * 0.3, floor(cell * 3.0) * 0.5, torn);
      // (gap list r3: "braid each pillar into interlacing sheets") each lens of a fall is a tall sheet of its own: it
      // brightens toward the strands that bound it and again in its middle, so the sheets read as lapping over
      // one another; and it keeps the fall's own blue rather than going pale
      if (uDir < 0.0) light = mix(light * 0.35 + 0.3 * smoothstep(0.18, 0.4, min(la, lb)), 0.95, (1.0 - smoothstep(0.03, 0.1, min(la, lb))) * torn);
      white = max(foot, strand * torn * (uDir < 0.0 ? 0.75 + 0.25 * smoothstep(0.35, 0.6, n2) : 0.55 + 0.45 * smoothstep(0.35, 0.6, n2)));
      sheet = uDir < 0.0 ? 0.56 : 0.2;
      // a riser's lenses are faint and its white strands few and short (critic r7: bright vertical stripes)
      if (uDir > 0.0) { light *= 0.55; white *= 0.75; }
    }
    vec3 c = mix(mix(uA, mix(uA, uB, 0.55), light), uB, white);
    // critic r5 F1: a column of water is thick through its middle and thin at its sides: its density falls off
    // toward the silhouette, the far wall adds little, and a fall is gone into its mist before the ground
    float face = abs(dot(normalize(vW.xz - vC.xz), normalize(cameraPosition.xz - vW.xz)));
    // and its side is not a ruled line: files of water stand out of it and fall short of it
    float rag = texture2D(uNoiseTex, vec2(vUv.x * k * 3.0, vUv.y * uLen * 0.07 - run * 0.02)).b;
    float body = smoothstep(0.0, 0.62, face + (rag - 0.5) * 0.5) * (gl_FrontFacing ? 1.0 : 0.45);
    // critic r7: a riser stood in front of the ribs like a sheet of glass. Its sides fade over a third of its
    // width and are ragged, it thins as it climbs and is nearly gone under the ceiling, and it clears when the
    // eye is close to it
    if (uDir > 0.0 && uCols > 11.0) body = smoothstep(0.08, 0.95, face + (rag - 0.5) * 0.9) * (gl_FrontFacing ? 1.0 : 0.3) * (1.0 - 0.8 * smoothstep(0.1, 0.9, p)) * smoothstep(2.0, 16.0, length(cameraPosition - vW));
    float base = uDir < 0.0 ? 1.0 - smoothstep(0.965, 1.0, p) : 1.0;
    // a riser is brightest and thickest where it leaves the floor
    float rise = uDir > 0.0 ? 1.0 - smoothstep(0.0, 0.07, p) : 0.0;
    c = mix(c, uB, rise * 0.5);
    float a = (sheet * (1.0 - 0.45 * p) + light * 0.2 + white * 0.46 + rise * 0.3) * edge * body * base * uAlpha * (0.12 + 0.88 * nearK);
    gl_FragColor = vec4(c, a);
    #include <colorspace_fragment>
  }`;

export function columnMat(a: number, b: number, len: number, dir: number, cols: number, alpha: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: COLUMN_VERT, fragmentShader: LOOK_NEW ? COLUMN_CEL : COLUMN_FRAG,
    uniforms: { uT: { value: 0 }, uDir: { value: dir }, uLen: { value: len }, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uAlpha: { value: alpha }, uCols: { value: cols }, uNoiseTex: { value: LOOK_NEW ? noiseTex() : null } },
  });
}

/** A fall's sheet with its foot built on: a ring on the pool (uv.y 2..3 from the foot out), a skirt of mist
 *  (uv.y 4..5 from the foot up) and the crown of spray where it strikes (uv.y 6..7), in the same geometry, so
 *  the foot costs no draw. */
function fallGeometry(r: number, hh: number, ring: boolean): THREE.BufferGeometry {
  const col = new THREE.CylinderGeometry(r * 0.8, r, hh, 14, 1, true).toNonIndexed();
  const pos: number[] = Array.from(col.getAttribute('position').array as Float32Array), uv: number[] = Array.from(col.getAttribute('uv').array as Float32Array);
  const seg = 18, y0 = -hh / 2;
  const strip = (r0: number, ya: number, r1: number, yb: number, v0: number, v1: number): void => {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * 6.2832, a1 = ((i + 1) / seg) * 6.2832, u0 = i / seg, u1 = (i + 1) / seg;
      const p = (rr: number, a: number, y: number): number[] => [Math.cos(a) * rr, y, Math.sin(a) * rr];
      pos.push(...p(r0, a0, ya), ...p(r1, a0, yb), ...p(r1, a1, yb), ...p(r0, a0, ya), ...p(r1, a1, yb), ...p(r0, a1, ya));
      uv.push(u0, v0, u0, v1, u1, v1, u0, v0, u1, v1, u1, v0);
    }
  };
  if (ring) strip(r * 0.7, y0 + 0.22, r * 2.45, y0 + 0.22, 2.0, 2.999);
  strip(r * 0.95, y0 + 0.1, r * 2.9, y0 + r * 4.2, 4.0, 4.999);
  strip(r * 1.02, y0 + 0.05, r * 1.75, y0 + r * 2.6, 6.0, 6.999);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

export interface RiserSpec { x: number; z: number; r: number; y0: number; y1: number }

export class WorldFx {
  private mats: THREE.ShaderMaterial[] = [];
  private falls: { x: number; y: number; z: number; r: number }[] = [];
  private risers: RiserSpec[] = [];
  private t = 0; private acc = 0;
  readonly group = new THREE.Group();

  private vfx: Vfx;
  constructor(scene: THREE.Scene, terrain: Terrain, vfx: Vfx) { this.vfx = vfx;
    scene.add(this.group);
    // Glasswater Falls: the sea leaks through its own floor
    for (const [x, z, r] of DEEP_FALLS) {
      const y0 = terrain.lowerAt(x, z) + 0.2, hh = CEIL - y0;
      const m = columnMat(0x4fc8f0, 0xf4ffff, hh / (r * 5), -1, 18, 0.95);
      // a ring of foam needs level water to lie on: a fall that lands on a slope has only its mist
      let lo = y0, hi = y0;
      for (let i = 0; i < 8; i++) { const y = terrain.lowerAt(x + Math.cos(i * 0.7854) * r * 2, z + Math.sin(i * 0.7854) * r * 2) + 0.2; lo = Math.min(lo, y); hi = Math.max(hi, y); }
      const g = LOOK_NEW ? fallGeometry(r, hh, hi - lo < 0.45) : new THREE.CylinderGeometry(r * 0.8, r, hh, 14, 1, true);
      const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y0 + hh / 2, z); mesh.renderOrder = 12;
      this.group.add(mesh); this.mats.push(m);
      this.falls.push({ x, y: y0, z, r });
      // the cel look's fall is one braided sheet: no bright core inside it (a draw less each)
      if (LOOK_NEW) continue;
      // inner brighter core
      const m2 = columnMat(0xbff4ff, 0xffffff, hh / (r * 3), -1, 9, 0.8);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.4, r * 0.55, hh, 9, 1, true), m2); core.position.copy(mesh.position); core.renderOrder = 12;
      this.group.add(core); this.mats.push(m2);
    }
  }

  private beam: THREE.Group | null = null;
  private beamMat: THREE.ShaderMaterial | null = null;
  private beamA = 0;
  /** set true once the lens is back in the lighthouse */
  lighthouseLit = false;

  private poolK = 0;
  private pool: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial> | null = null;
  /** a scene can turn it up (1: as it is) */
  beamK = 1;
  /** the lens is in, and the lamp has not caught yet (a scene) */
  beamHeld = false;
  /** it stands level where it caught, short of where it will point (a scene); let go, it swings the rest of the way and dips */
  beamStuck = false;
  private glow: THREE.Sprite | null = null;
  /** What the beam points at once it has swung round: a place under the sea (the story's clue). Null: it turns, like any lighthouse. */
  beamAt: THREE.Vector3 | null = new THREE.Vector3(0, -30, 0);

  /** The lighthouse beam: comes round once as it is lit, then tips down into the sea and holds there. */
  setLighthouse(lamp: THREE.Vector3): void {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.FrontSide, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0.3 }, uFar: { value: 0 } },
      // a soft shaft: bright through its middle, gone at its silhouette, fading with distance from the lamp
      vertexShader: 'varying float vU; varying vec3 vN; varying vec3 vV; void main(){ vU = position.z; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vU; varying vec3 vN; varying vec3 vV; uniform float uK; uniform float uFar; void main(){ float core = pow(abs(dot(normalize(vN), normalize(vV))), 2.5); float a = mix(pow(1.0 - smoothstep(0.0, 260.0, vU), 1.6), 0.55, uFar) * core * uK; gl_FragColor = vec4(1.0, 0.9, 0.58, a); }',
    });
    const g = new THREE.CylinderGeometry(7, 0.7, 260, 20, 1, true); g.rotateX(Math.PI / 2); g.translate(0, 0, 130);
    const grp = new THREE.Group();
    const a = new THREE.Mesh(g, m), b = new THREE.Mesh(g, m); b.rotation.y = Math.PI; b.scale.set(0.6, 0.6, 0.4);
    a.renderOrder = b.renderOrder = 14;
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(1.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.6, 1.6) }));
    grp.add(a, b, orb); grp.position.copy(lamp); grp.rotation.x = 0.05; grp.visible = false;
    this.group.parent!.add(grp);
    // where it goes into the sea: a pool of light, seen from anywhere on the water
    const pool = new THREE.Mesh(new THREE.CircleGeometry(15, 40), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 }, uT: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy / 15.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vP; uniform float uK; uniform float uT; void main(){ float r = length(vP), a = atan(vP.y, vP.x); float edge = 0.86 + 0.05 * sin(a * 5.0 + uT) + 0.04 * sin(a * 9.0 - uT * 1.7); float k = smoothstep(edge, edge - 0.12, r) * 0.45 + smoothstep(0.6, 0.0, r) * 0.55 + smoothstep(0.05, 0.0, abs(r - edge + 0.05)) * 0.5; gl_FragColor = vec4(vec3(1.0, 0.9, 0.62), k * uK); }',
    }));
    pool.rotation.x = -Math.PI / 2; pool.renderOrder = 13; pool.visible = false;
    this.group.parent!.add(pool); this.pool = pool;
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const c2 = cv.getContext('2d')!, gr = c2.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,246,214,1)'); gr.addColorStop(0.22, 'rgba(255,224,140,.85)'); gr.addColorStop(0.55, 'rgba(255,190,90,.22)'); gr.addColorStop(1, 'rgba(255,170,70,0)');
    c2.fillStyle = gr; c2.fillRect(0, 0, 64, 64);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.glow.renderOrder = 15; this.glow.visible = false; this.group.parent!.add(this.glow);

    this.beam = grp; this.beamMat = m;
  }

  /** Bubble columns that carry you up out of the Dry Deep. */
  addRisers(list: readonly RiserSpec[]): void {
    for (const r of list) {
      const hh = r.y1 - r.y0;
      const m = columnMat(0x7ffff0, 0xffffff, hh / (r.r * 4), 1, 12, 0.5);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r.r * (LOOK_NEW ? 0.55 : 1), r.r * 1.25, hh, 12, 1, true), m); mesh.position.set(r.x, r.y0 + hh / 2, r.z); mesh.renderOrder = 12;
      this.group.add(mesh); this.mats.push(m);
      // a ring of glow stones marks the foot (old look; in the cel look the column's own bright foot does, and
      // nothing ends in a white crescent where the ground slopes: critic r5 F1)
      if (LOOK_NEW) { this.risers.push(r); continue; }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r.r * 1.3, 0.18, 5, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 2.2, 2.1) }));
      ring.rotation.x = Math.PI / 2; ring.position.set(r.x, r.y0 + 0.2, r.z); this.group.add(ring);
      this.risers.push(r);
    }
  }

  private spring: { spec: RiserSpec; mesh: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>; k: number } | null = null;
  private springOn = false;
  /** The riser that breaks through the floor of a pit (game/wayOut.ts): it shoots up in a second, and sinks back when it goes. */
  setSpring(r: RiserSpec | null, dt: number): void {
    let s = this.spring;
    if (r && s?.spec.x !== r.x) {
      if (s) this.dropSpring();
      const hh = r.y1 - r.y0, g = new THREE.CylinderGeometry(r.r * 0.62, r.r * 1.25, hh, 12, 1, true); g.translate(0, hh / 2, 0);
      const mesh = new THREE.Mesh(g, columnMat(0x7ffff0, 0xffffff, hh / (r.r * 4), 1, 12, 0.6)); mesh.position.set(r.x, r.y0, r.z); mesh.renderOrder = 12;
      this.group.add(mesh); this.mats.push(mesh.material); this.risers.push(r);
      s = this.spring = { spec: r, mesh, k: 0 };
      for (let i = 0; i < 26; i++) { const a = Math.random() * 6.283, d = Math.random() * r.r * 1.6; this.vfx.p(PT.puff, r.x + Math.cos(a) * d, r.y0 + 1.2, r.z + Math.sin(a) * d, Math.cos(a) * 3, 2 + Math.random() * 5, Math.sin(a) * 3, 0.9, 0xdffcff, 0.5, 0.9); }
    }
    this.springOn = !!r;
    if (!s) return;
    s.k = Math.min(1, Math.max(0, s.k + (this.springOn ? dt / 0.9 : -dt / 1.4)));
    s.mesh.scale.set(0.4 + 0.6 * s.k, Math.max(0.01, 1 - (1 - s.k) ** 3), 0.4 + 0.6 * s.k);
    if (!this.springOn && s.k <= 0) this.dropSpring();
  }
  private dropSpring(): void {
    const s = this.spring!;
    this.group.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose();
    this.mats.splice(this.mats.indexOf(s.mesh.material), 1); this.risers.splice(this.risers.indexOf(s.spec), 1);
    this.spring = null;
  }

  /** `deepSeen`: the Deep's own land is drawn (gfx.ts), so what falls and glows in it may be */
  update(dt: number, cam: THREE.Vector3, night = 0, deepSeen = true): void {
    this.t += dt; this.acc += dt;
    if (this.beam && this.beamMat) {
      this.beam.visible = this.lighthouseLit && !this.beamHeld && cam.y > CEIL;
      if (!this.beam.visible && this.pool) { this.pool.visible = false; this.glow!.visible = false; }
      if (this.lighthouseLit && !this.beamHeld) {
        const p = this.beam.position, to = this.beamAt;
        this.beam.children[1].visible = !to; // pointing at something it is one beam; turning, two
        this.beamA = this.beamStuck ? 3.6 : Math.min(this.beamA + dt, 1e6);
        // level for one full turn, slowing; then it dips, and lies still with only a breath of sway
        const sweep = Math.max(0, 1 - this.beamA / 5), dip = Math.min(1, Math.max(0, (this.beamA - 3.6) / 2.4)), k = dip * dip * (3 - 2 * dip);
        let yaw: number, down = 0.05;
        if (to) {
          const far = Math.hypot(to.x - p.x, to.z - p.z);
          yaw = Math.atan2(to.x - p.x, to.z - p.z) + sweep * sweep * 6.283 + Math.sin(this.t * 0.25) * 0.012;
          down += (Math.atan2(p.y - to.y, far) - 0.05) * k;
          this.beam.scale.z = 1 + (Math.hypot(far, p.y - to.y) / 260 - 1) * k;
        } else { yaw = this.beam.rotation.y + dt * 0.5; this.beam.scale.z = 1; }
        // (a new place to point at: it swings there, it does not jump)
        const was = this.beam.rotation, turn = Math.atan2(Math.sin(yaw - was.y), Math.cos(yaw - was.y));
        const most = sweep > 0 || !to ? 1 : 1 - Math.exp(-dt * 1.2);
        was.order = 'YXZ'; was.y += turn * most; was.x += (down - was.x) * (sweep > 0 ? 1 : 1 - Math.exp(-dt * 1.6));
        this.beamMat.uniforms.uK.value = ((to ? 0.2 : 0.1) + night * 0.4) * this.beamK;
        // the lamp itself, over the panes on whichever side it is seen from
        const G = this.glow!; G.visible = this.beam.visible;
        
        // (beside it, it is a bright room and not a fog over whoever stands there)
        const near = Math.min(1, Math.max(0, (cam.distanceTo(p) - 6) / 22));
        G.position.copy(cam).sub(p).setLength(3.4 - 1.4 * (1 - near)).add(p); G.scale.setScalar((8 + night * 4) * (0.35 + 0.65 * near) * (1 + Math.sin(this.t * 9) * 0.02)); G.material.opacity = (0.35 + night * 0.6) * (0.75 + 0.25 * near);
        this.beamMat.uniforms.uFar.value = to ? k : 0;
        const pool = this.pool!, d = this.poolK += ((to && k >= 1 ? 1 : 0) - this.poolK) * Math.min(1, dt * 1.5);
        pool.visible = d > 0.01;
        if (to && pool.visible) {
          // the point where the shaft meets the surface, on its way down to what it seeks
          const u = (p.y - 0.4) / (p.y - to.y);
          pool.position.set(p.x + (to.x - p.x) * u, 0.55, p.z + (to.z - p.z) * u);
          pool.material.uniforms.uK.value = d * (0.35 + night * 0.4); pool.material.uniforms.uT.value = this.t;
        }
      } else this.beamA = 0;
    }
    for (const m of this.mats) m.uniforms.uT.value = this.t;
    // (by the Maelstrom only where its throat shows the Deep: else the falls stood in the sea as pale stripes)
    this.group.visible = cam.y < CEIL + 30 || (cam.y > -8 && deepSeen && Math.hypot(cam.x - MAELSTROM.x, cam.z - MAELSTROM.z) < 140);
    if (this.acc < 0.05) return;
    this.acc = 0;
    for (const f of this.falls) {
      if (Math.abs(cam.x - f.x) + Math.abs(cam.z - f.z) > 110 || cam.y > CEIL) continue;
      // the spray keeps off whoever the frame is about: beside the water it thins to a few small wisps, and none is thrown that
      // would drift within two metres of him (it stood round him in a ring of clouds as tall as he is)
      const K = this.vfx.keep, by = Math.hypot(K.x - f.x, K.z - f.z) < f.r * 1.3 + 9 && Math.abs(K.y - f.y) < 6;
      for (let i = 0; i < (by ? 1 : 3); i++) {
        const a = Math.random() * 6.283, d = Math.random() * f.r * 1.3, x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d, v = (2 + Math.random() * 3) * (by ? 0.6 : 1), T = 0.7 + Math.random() * 0.6;
        if (by) { const e = v * T * 0.7, t = Math.max(0, Math.min(e, (K.x - x) * Math.cos(a) + (K.z - z) * Math.sin(a))); if (Math.hypot(x + Math.cos(a) * t - K.x, z + Math.sin(a) * t - K.z) < 2.2) continue; }
        this.vfx.p(PT.puff, x, f.y + 0.4, z, Math.cos(a) * v, (1.5 + Math.random() * 2.5) * (by ? 0.5 : 1), Math.sin(a) * v, T, 0xbfeaff, by ? 0.14 : 0.22, by ? 0.42 : 0.85, 0.5, 1.6, false);
      }
      const a = Math.random() * 6.283; this.vfx.p(PT.drop, f.x + Math.cos(a) * f.r, f.y + 0.5, f.z + Math.sin(a) * f.r, Math.cos(a) * 4, 5 + Math.random() * 4, Math.sin(a) * 4, 0.9, 0xffffff, 0.16, 0.04, 14, 0.4, false);
    }
    for (const r of this.risers) {
      if (Math.abs(cam.x - r.x) + Math.abs(cam.z - r.z) > 90) continue;
      const a = Math.random() * 6.283, d = Math.random() * r.r;
      this.vfx.bubbles(r.x + Math.cos(a) * d, r.y0 + Math.random() * Math.min(40, r.y1 - r.y0), r.z + Math.sin(a) * d, 2, 0.6);
    }
  }
}
