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
        gl_FragColor = vec4(mix(uB, uA, 0.18 * t), sp * (0.92 - 0.35 * t) * smoothstep(0.1, 0.6, face) * uAlpha);
      } else {
        // mist: soft torn puffs that rise off the foot and are gone a few metres up
        float mn = texture2D(uNoiseTex, vec2(vUv.x * 2.0 + uT * 0.008, t * 0.45 - uT * 0.05)).r;
        // the skirt is a cone: it is drawn only where it faces the eye, so it never shows its own outline
        float face = abs(dot(normalize(vW.xz - vC.xz), normalize(cameraPosition.xz - vW.xz)));
        float mist = smoothstep(0.34, 0.7, mn + (0.5 - t) * 0.3) * smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(0.2, 0.9, t)) * smoothstep(0.25, 0.8, face);
        gl_FragColor = vec4(mix(uA, uB, 0.9), mist * 0.7 * uAlpha);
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
    float a = (sheet * (1.0 - 0.45 * p) + light * 0.2 + white * 0.46 + rise * 0.3) * edge * body * base * uAlpha;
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

  /** The lighthouse beam: sweeps once, then holds on the Crown Stones (the quest's clue). */
  setLighthouse(lamp: THREE.Vector3): void {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.FrontSide, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0.3 } },
      // a soft shaft: bright through its middle, gone at its silhouette, fading with distance from the lamp
      vertexShader: 'varying float vU; varying vec3 vN; varying vec3 vV; void main(){ vU = position.z; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vU; varying vec3 vN; varying vec3 vV; uniform float uK; void main(){ float core = pow(abs(dot(normalize(vN), normalize(vV))), 2.5); float a = pow(1.0 - smoothstep(0.0, 260.0, vU), 1.6) * core * uK; gl_FragColor = vec4(1.0, 0.9, 0.58, a); }',
    });
    const g = new THREE.CylinderGeometry(7, 0.7, 260, 20, 1, true); g.rotateX(Math.PI / 2); g.translate(0, 0, 130);
    const grp = new THREE.Group();
    const a = new THREE.Mesh(g, m), b = new THREE.Mesh(g, m); b.rotation.y = Math.PI; b.scale.set(0.6, 0.6, 0.4);
    a.renderOrder = b.renderOrder = 14;
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(1.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.6, 1.6) }));
    grp.add(a, b, orb); grp.position.copy(lamp); grp.rotation.x = 0.05; grp.visible = false;
    this.group.parent!.add(grp);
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

  update(dt: number, cam: THREE.Vector3, night = 0): void {
    this.t += dt; this.acc += dt;
    if (this.beam && this.beamMat) {
      this.beam.visible = this.lighthouseLit && cam.y > CEIL;
      if (this.lighthouseLit) {
        // one full sweep on lighting, then a slow sway about the bearing of the Crown Stones
        const target = Math.atan2(0 - this.beam.position.x, 0 - this.beam.position.z);
        this.beamA = Math.min(this.beamA + dt, 1e6);
        const sweep = Math.max(0, 1 - this.beamA / 5);
        this.beam.rotation.y = target + sweep * sweep * 6.283 + Math.sin(this.t * 0.25) * 0.1;
        this.beamMat.uniforms.uK.value = 0.1 + night * 0.4;
      } else this.beamA = 0;
    }
    for (const m of this.mats) m.uniforms.uT.value = this.t;
    this.group.visible = cam.y < CEIL + 30 || Math.hypot(cam.x - MAELSTROM.x, cam.z - MAELSTROM.z) < 140;
    if (this.acc < 0.05) return;
    this.acc = 0;
    for (const f of this.falls) {
      if (Math.abs(cam.x - f.x) + Math.abs(cam.z - f.z) > 110 || cam.y > CEIL) continue;
      for (let i = 0; i < 3; i++) { const a = Math.random() * 6.283, d = Math.random() * f.r * 1.3; this.vfx.p(PT.puff, f.x + Math.cos(a) * d, f.y + 0.4, f.z + Math.sin(a) * d, Math.cos(a) * (2 + Math.random() * 3), 1.5 + Math.random() * 2.5, Math.sin(a) * (2 + Math.random() * 3), 0.7 + Math.random() * 0.6, 0xbfeaff, 0.22, 0.85, 0.5, 1.6, false); }
      const a = Math.random() * 6.283; this.vfx.p(PT.drop, f.x + Math.cos(a) * f.r, f.y + 0.5, f.z + Math.sin(a) * f.r, Math.cos(a) * 4, 5 + Math.random() * 4, Math.sin(a) * 4, 0.9, 0xffffff, 0.16, 0.04, 14, 0.4, false);
    }
    for (const r of this.risers) {
      if (Math.abs(cam.x - r.x) + Math.abs(cam.z - r.z) > 90) continue;
      const a = Math.random() * 6.283, d = Math.random() * r.r;
      this.vfx.bubbles(r.x + Math.cos(a) * d, r.y0 + Math.random() * Math.min(40, r.y1 - r.y0), r.z + Math.sin(a) * d, 2, 0.6);
    }
  }
}
