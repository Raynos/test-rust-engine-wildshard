// Many lanterns, few real lights: a fixed pool of point lights follows the lamps nearest the camera,
// fading as they hand over so nothing pops. Every lamp also wears a halo: one soft additive point each,
// all in one draw, thinned by the air between it and the eye.
import * as THREE from 'three';
import type { Lamp, Fire } from './kit.ts';
import type { Fx } from '../../cuts/types.ts';

const _v = new THREE.Vector3();
export class Lamps {
  readonly group = new THREE.Group();
  readonly lamps: Lamp[] = [];
  readonly fires: Fire[] = [];
  readonly smokes: Fire[] = [];
  private readonly lights: { light: THREE.PointLight; lamp: number; k: number }[] = [];
  private t = 0; private scan = 0; private want: number[] = [];
  /** the hunter is under a roof: the room's own lamps take the lights, the yard's lanterns wait */
  indoors = false;

  private halo: THREE.Points | null = null; private haloN = -1;
  private readonly haloU = { uH: { value: 900 }, uHaze: { value: 0.0044 } };

  /** The halos, rebuilt when lamps were added. */
  private halos(): void {
    this.haloN = this.lamps.length;
    if (this.halo) { this.group.remove(this.halo); this.halo.geometry.dispose(); }
    const n = this.lamps.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), c = new THREE.Color();
    this.lamps.forEach((l, i) => {
      pos[i * 3] = l.x; pos[i * 3 + 1] = l.y; pos[i * 3 + 2] = l.z;
      c.setHex(l.color); const m = Math.max(c.r, c.g, c.b), k = 0.3;
      // (the same gold the live lights are pulled toward)
      col[i * 3] = (c.r + (m - c.r) * 0.15) * k; col[i * 3 + 1] = (c.g + (m * 0.86 - c.g) * 0.2) * k; col[i * 3 + 2] = (c.b + (m * 0.62 - c.b) * 0.2) * k;
      size[i] = l.bare ? 0 : Math.max(0.9, Math.min(2.6, 0.9 + l.intensity * 0.035));
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: this.haloU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 color; attribute float aSize; uniform float uH; uniform float uHaze; varying vec3 vC;
        void main() {
          vec4 mv = modelViewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * mv;
          float d = max( - mv.z, 0.01 );
          gl_PointSize = min( aSize * projectionMatrix[ 1 ][ 1 ] * uH * 0.5 / d, 260.0 );
          vC = color * exp( - d * uHaze * 2.0 ) * smoothstep( 0.5, 2.5, d );
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC;
        void main() { float r = length( gl_PointCoord - 0.5 ) * 2.0, a = pow( max( 0.0, 1.0 - r ), 2.4 ); gl_FragColor = vec4( vC * a, 1.0 ); }`,
    });
    const p = this.halo = new THREE.Points(g, mat); p.name = 'lamps:halos'; p.frustumCulled = false; p.renderOrder = 3;
    const sz = new THREE.Vector2();
    p.onBeforeRender = (r) => { this.haloU.uH.value = r.getDrawingBufferSize(sz).y; };
    this.group.add(p);
  }

  constructor(count: number) {
    for (let i = 0; i < count; i++) { const light = new THREE.PointLight(0xffa040, 0, 12, 1.6); light.castShadow = false; this.group.add(light); this.lights.push({ light, lamp: -1, k: 0 }); }
  }
  add(l: Lamp[], f: Fire[] = [], s: Fire[] = []): void { this.lamps.push(...l); this.fires.push(...f); this.smokes.push(...s); }

  update(dt: number, cam: THREE.Vector3, fx: Fx): void {
    this.t += dt; this.scan -= dt;
    if (this.haloN !== this.lamps.length) this.halos();
    this.haloU.uHaze.value = fx.haze;
    if (this.scan <= 0) {
      this.scan = 0.3;
      // nearest N lamps (insertion into a tiny sorted list)
      const n = this.lights.length; const best: number[] = [], bd: number[] = [];
      for (let i = 0; i < this.lamps.length; i++) {
        const l = this.lamps[i]; if (l.only) continue; let d = (l.x - cam.x) ** 2 + (l.y - cam.y) ** 2 + (l.z - cam.z) ** 2 - l.dist * l.dist * 2;
        if (!!l.room !== this.indoors) d += this.indoors ? 900 : 400;
        if (d > 110 * 110) continue;
        let j = bd.length; while (j > 0 && bd[j - 1] > d) j--;
        if (j < n) { bd.splice(j, 0, d); best.splice(j, 0, i); if (bd.length > n) { bd.pop(); best.pop(); } }
      }
      this.want = best;
    }
    for (const s of this.lights) {
      const keep = s.lamp >= 0 && this.want.includes(s.lamp);
      if (keep) s.k = Math.min(1, s.k + dt * 2.5);
      else {
        s.k = Math.max(0, s.k - dt * 3);
        if (s.k === 0) { const free = this.want.find((w) => !this.lights.some((o) => o.lamp === w)); s.lamp = free ?? -1; }
      }
      if (s.lamp < 0) { s.light.intensity = 0; continue; }
      const l = this.lamps[s.lamp];
      const fl = l.flicker > 0 ? 1 + l.flicker * (Math.sin(this.t * 11.3 + s.lamp * 1.7) * 0.5 + Math.sin(this.t * 23.1 + s.lamp) * 0.3 + Math.sin(this.t * 4.3 + s.lamp * 0.3) * 0.4) : 1;
      s.light.position.set(l.x, l.y, l.z); s.light.color.setHex(l.color); { const c = s.light.color, m = Math.max(c.r, c.g, c.b); c.r += (m - c.r) * 0.3; c.g += (m * 0.86 - c.g) * 0.42; c.b += (m * 0.62 - c.b) * 0.42; }   // firelight read as gold, never as red paint
      s.light.distance = l.dist; s.light.intensity = l.intensity * s.k * fl;
    }
    // flames and chimney smoke near the camera
    for (const f of this.fires) { if (f.size <= 0) continue; const d2 = (f.x - cam.x) ** 2 + (f.z - cam.z) ** 2; if (d2 < 70 * 70) fx.flame(_v.set(f.x, f.y, f.z), f.size, dt); }
    for (const f of this.smokes) { if (f.size <= 0) continue; const d2 = (f.x - cam.x) ** 2 + (f.z - cam.z) ** 2; if (d2 < 160 * 160 && Math.random() < dt * 7) fx.smoke(_v.set(f.x, f.y, f.z), 2.1 * f.size, 8, [0.37, 0.36, 0.34], 0.135, 1.7); }
  }
}
