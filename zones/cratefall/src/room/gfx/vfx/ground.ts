import * as THREE from 'three';
import { cellHeights, TERRAIN_HEIGHT_SHADER } from '../../world/terrain.ts';
import type { Terrain } from '../../world/terrain.ts';

/**
 * Warnings share a gridded surface. A dark border and a vermilion stroke keep
 * the exact safe edge legible on both paving and grass. The inner marks fill
 * towards this edge during wind-up.
 *
 * Callers still hold a `Telegraph` and move it the way they always did: `mesh` is a bare transform
 * (position, rotation.y, scale) and `u` holds the same values the old per-warning material had.
 */
export const TELE_VIEW = { wash: { value: 0 }, near: { value: 4 }, lit: { value: 1 } };
type V<T> = { value: T };
export interface Telegraph {
  mesh: THREE.Object3D;
  u: { uColor: V<THREE.Color>; uT: V<number>; uShape: V<number>; uAngle: V<number>; uInner: V<number>; uFade: V<number>; uAspect: V<THREE.Vector2> } & Record<string, V<any>>;
  life: number; dur: number; active: boolean; hold: boolean;
}
const MAXT = 64;

export class GroundMarks {
  mesh: THREE.Mesh;
  private list: Telegraph[] = [];
  private A = new Float32Array(MAXT * 4); private B = new Float32Array(MAXT * 4); private Cc = new Float32Array(MAXT * 4); private D = new Float32Array(MAXT * 4);
  private geo: THREE.InstancedBufferGeometry;

  private terrain: Terrain;
  constructor(terrain: Terrain) { this.terrain = terrain;
    const g = this.geo = new THREE.InstancedBufferGeometry();
    const patch = new THREE.PlaneGeometry(2, 2, 18, 18).rotateX(-Math.PI / 2);
    g.setAttribute('position', patch.getAttribute('position'));
    g.setIndex(patch.getIndex());
    const mk = (arr: Float32Array, name: string) => { const at = new THREE.InstancedBufferAttribute(arr, 4); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, at); };
    mk(this.A, 'iA'); mk(this.B, 'iB'); mk(this.Cc, 'iC'); mk(this.D, 'iD');
    g.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uCellH: { value: cellHeights(terrain) }, uWash: TELE_VIEW.wash, uNear: TELE_VIEW.near, uLit: TELE_VIEW.lit },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        uniform sampler2D uCellH;
        ${TERRAIN_HEIGHT_SHADER}
        attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; attribute vec4 iD;
        varying vec2 vUv; varying float vL; varying vec4 vB; varying vec4 vC; varying vec3 vCol; varying vec4 vZ;
        void main() {
          // extend a little past the perimeter for the contrasting outer edge
          float pad = 1.0 + 0.9 / max(min(iB.x, iB.y), 0.9);
          vec2 q = position.xz * pad;
          vUv = q;
          vec3 lp = vec3(q.x * iB.x, 0.0, q.y * iB.y);
          float c = cos(iA.w), s = sin(iA.w);
          vec3 wp = vec3(lp.x * c + lp.z * s, 0.0, -lp.x * s + lp.z * c) + iA.xyz;
          if (iC.w > .5) wp.y = terrH(wp.xz) + .055;
          vec4 mv = viewMatrix * vec4(wp, 1.0);
          // read through grass: the lines' depth comes 0.66 m toward the camera along the view ray (the fill's only a
          // hand's width, so it lies on the ground and off the hero's legs); the screen position is the same for both
          float L = length(mv.xyz); vL = L;
          vec4 near = projectionMatrix * vec4(mv.xyz * max(L - .66, 0.3) / L, 1.0), far = projectionMatrix * vec4(mv.xyz * max(L - 0.08, 0.3) / L, 1.0);
          vZ = vec4(near.zw, far.zw);
          gl_Position = far;
          vB = iB; vC = iC; vCol = iD.rgb;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uWash, uNear, uLit;
        varying vec2 vUv; varying float vL; varying vec4 vB; varying vec4 vC; varying vec3 vCol; varying vec4 vZ;
        void main() {
          float shape = vB.z, T = vB.w, ang0 = vC.x, inner = vC.y, fade = vC.z;
          // the shooter's low lens looks across the floor: the fill thins near it, the rim keeps its strength
          float fk = mix(1.0, 0.15 + 0.45 * smoothstep(uNear * 0.6, uNear * 1.4, vL), uWash);
          vec2 world = vUv * vB.xy;
          float edge, along, repeatAt;
          float arrows = 0.;
          if (shape < 1.5) {
            float R = vB.x, distance = length(world);
            edge = R-distance;
            if (inner>.001) edge = min(edge,distance-inner*R);
            float bearing = atan(vUv.x,vUv.y);
            if (shape>.5) edge = min(edge,(ang0-abs(bearing))*distance);
            along = (distance/R-inner)/max(1.-inner,.001);
            float divisions = max(8.,floor(R*3.2+.5));
            repeatAt = bearing*divisions/6.283185;
          } else {
            vec2 sides = vB.xy-abs(world);
            edge = min(sides.x,sides.y);
            along = .5+.5*vUv.y;
            // A line attack reads from attacker to victim. Sparse chevrons
            // travel down the lane, tied to its own wind-up. At an intersection
            // the round countdown remains visible through their hollow centres.
            float pitch = clamp(vB.x*1.84,1.55,2.6);
            float mark = (world.y+vB.y+abs(world.x)*.62)/pitch - T*1.35;
            float soft = max(.009,fwidth(mark));
            float chevron = abs(fract(mark+.5)-.5);
            arrows = (1.-smoothstep(.023-soft*.32,.038+soft*.48,chevron))
              * (1.-smoothstep(.46,.59,abs(vUv.x)))
              * (1.-smoothstep(.90,.99,abs(vUv.y)))
              * (1.-smoothstep(.09,.26,soft));
            repeatAt = 0.;
          }
          float aa = max(.008, fwidth(edge));
          float width = max(.028,aa*.73);
          // Keep the border centred on the damage footprint as the view pulls away.
          float stroke = 1.-smoothstep(width-aa*.42,width+aa*.42,abs(edge));
          float keyline = 1.-smoothstep(width+aa*.28,width+.030+aa*.76,abs(edge));
          float inside = smoothstep(-aa,aa,edge);
          // Taper inward like graduations on a pressure dial. Fade the marks
          // once they become too small to resolve on a phone at this angle.
          float tick = abs(fract(repeatAt+.5)-.5) + .54*max(0.,edge-width);
          float ticks = (1.-step(1.5,shape)) * (1.-smoothstep(.103,.16,tick)) * smoothstep(width,width+.022,edge)
            * (1.-smoothstep(.14,.26,edge)) * (1.-smoothstep(.18,.4,fwidth(repeatAt)));
          float progress = along-T;
          float leadAA = max(.009,fwidth(along));
          float fill = inside*(1.-smoothstep(-leadAA,leadAA,progress));
          float lead = (1.-smoothstep(leadAA*.18,leadAA*1.17,abs(progress)))
            * inside * step(.02,T) * (1.-step(.997,T));
          float imminent = smoothstep(.72,.99,T);
          float light = clamp(uLit,.32,1.);
          float lane = step(1.5,shape);
          vec3 pigment = mix(vCol*.82,vec3(.76,.084,.034),.49);
          pigment = mix(pigment,vec3(.98,.16,.045),lane*.77);
          // An absorbing edge separates the cue from snow, bright grass and flame.
          vec3 ink = vec3(.075,.025,.015);
          vec3 edgeColor = mix(pigment,vec3(1.,.57,.27),.13+.49*imminent);
          float rail = max(stroke,ticks*.9);
          float alpha = max(keyline*.84, rail*.95);
          // Leave the centre translucent, especially in crossing footprints.
          // Use the clear dark keyline and the moving front for urgency.
          float tint = (.028*inside+(.098-.042*lane)*fill+(.51-.16*lane)*lead)*fk;
          vec3 colour = mix(ink,edgeColor*mix(.86,1.05,light),rail);
          vec3 front = mix(pigment,vec3(1.,.53,.19),lead*.83);
          front = mix(front,vec3(1.,.62,.24),arrows);
          tint = max(tint,arrows*(.69+.22*imminent)*fk);
          vec3 premul = colour*alpha + front*tint*(1.-alpha);
          alpha += tint*(1.-alpha);
          if (alpha*fade<.004) discard;
          gl_FragDepth = (max(rail,arrows)>.28 ? vZ.x/vZ.y : vZ.z/vZ.w)*.5+.5;
          gl_FragColor = vec4(premul*fade,alpha*fade);
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }

  /** Ground warning. shape: 0 circle, 1 cone (angle = half-angle), 2 rect (w across, l along from the origin). */
  add(o: { shape: 0 | 1 | 2; x: number; y: number; z: number; radius?: number; inner?: number; angle?: number; yaw?: number; w?: number; l?: number; dur: number; color?: number; hold?: boolean }): Telegraph {
    let t: Telegraph | undefined;
    for (const x of this.list) if (!x.active) { t = x; break; }
    if (!t) {
      if (this.list.length >= MAXT) t = this.list[0];
      else {
        t = { mesh: new THREE.Object3D(), u: { uColor: { value: new THREE.Color() }, uT: { value: 0 }, uShape: { value: 0 }, uAngle: { value: 1 }, uInner: { value: 0 }, uFade: { value: 1 }, uAspect: { value: new THREE.Vector2(1, 1) } }, life: 0, dur: 1, active: false, hold: false };
        this.list.push(t);
      }
    }
    t.active = true; t.dur = o.dur; t.life = 0; t.hold = !!o.hold;
    t.u.uColor.value.setHex(o.color ?? 0xff5a2a);
    t.u.uShape.value = o.shape; t.u.uT.value = 0; t.u.uFade.value = 1;
    t.u.uAngle.value = o.angle ?? Math.PI; t.u.uInner.value = o.inner && o.radius ? o.inner / o.radius : 0;
    const m = t.mesh;
    m.visible = true;
    m.rotation.set(0, o.yaw ?? 0, 0);
    if (o.shape === 2) {
      const w = (o.w ?? 2) / 2, l = (o.l ?? 6) / 2;
      m.scale.set(w, 1, l);
      t.u.uAspect.value.set(w, l);
      // origin at the near edge
      m.position.set(o.x + Math.sin(o.yaw ?? 0) * l, o.y + 0.07, o.z + Math.cos(o.yaw ?? 0) * l);
    } else {
      const r = o.radius ?? 3;
      m.scale.set(r, 1, r);
      m.position.set(o.x, o.y + 0.07, o.z);
    }
    return t;
  }
  end(t: Telegraph | null) { if (t && t.active) { t.hold = false; t.life = Math.max(t.life, t.dur); } }

  update(dt: number) {
    let n = 0;
    const A = this.A, B = this.B, C = this.Cc, D = this.D;
    for (const t of this.list) {
      if (!t.active) continue;
      t.life += dt;
      t.u.uT.value = Math.min(1, Math.max(0, t.life / t.dur));
      if (t.life >= t.dur && !t.hold) {
        const f = 1 - (t.life - t.dur) / 0.18;
        t.u.uFade.value = Math.max(0, f);
        if (f <= 0) { t.active = false; t.mesh.visible = false; continue; }
      }
      const m = t.mesh;
      if (!m.visible) continue;
      // Two warnings for one spot are one warning. Robots that leap together at the hero each mark where they
      // will land, and two marks drawn on the same ground were one ring at twice the red. The later one is
      // folded into the first, which shows whichever of them is nearer to landing.
      if (t.u.uShape.value === 0) {
        let twin = -1;
        for (let k = 0; k < n && twin < 0; k++) {
          const p = k * 4;
          if (B[p + 2] === 0 && C[p + 1] === t.u.uInner.value && Math.abs(A[p] - m.position.x) < 0.5 && Math.abs(A[p + 2] - m.position.z) < 0.5 && Math.abs(B[p] - m.scale.x) < 0.15 * m.scale.x) twin = p;
        }
        if (twin >= 0) { B[twin + 3] = Math.max(B[twin + 3], t.u.uT.value); C[twin + 2] = Math.max(C[twin + 2], t.u.uFade.value); continue; }
      }
      const o = n++ * 4, c = t.u.uColor.value;
      A[o] = m.position.x; A[o + 1] = m.position.y; A[o + 2] = m.position.z; A[o + 3] = m.rotation.y;
      B[o] = m.scale.x; B[o + 1] = m.scale.z; B[o + 2] = t.u.uShape.value; B[o + 3] = t.u.uT.value;
      C[o] = t.u.uAngle.value; C[o + 1] = t.u.uInner.value; C[o + 2] = t.u.uFade.value; // Rectangles pivot about their near end. On an elevated platform
      // retain its floor; terrain fights follow the actual triangles.
      const reach = B[o + 2] === 2 ? m.scale.z : 0;
      const ground = this.terrain.h(m.position.x - Math.sin(m.rotation.y)*reach, m.position.z - Math.cos(m.rotation.y)*reach);
      const lift = m.position.y - ground;
      C[o + 3] = lift > -.12 && lift < .60 ? 1 : 0;
      D[o] = c.r; D[o + 1] = c.g; D[o + 2] = c.b; D[o + 3] = 0;
    }
    const g = this.geo;
    g.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n > 0) for (const k of ['iA', 'iB', 'iC', 'iD']) { const at = g.attributes[k] as THREE.InstancedBufferAttribute; at.clearUpdateRanges(); at.addUpdateRange(0, n * 4); at.needsUpdate = true; }
  }
}
