/**
 * The ways across: rope bridges you walk, glow bridges only a hoverboard
 * can touch, and the look of the wind itself (rivers, updrafts), plus the
 * soft halos that make every lantern bloom.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, CatmullRomCurve3, DoubleSide, Mesh, ShaderMaterial, Vector3 } from 'three';
import type { Scene } from 'three';
import { GLSL_FOG, GLSL_NOISE, GLSL_UNIFORMS, withShared } from '../render/shared.ts';
import { approach } from './trails/landings.ts';
import type { BridgeFit } from './trails/landings.ts';
import { trestle } from './trails/trestle.ts';
import { crossing, handrail } from './trails/crossing.ts';
import type { Kit } from './kit.ts';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

// ───────────────────────── rope bridge ─────────────────────────

export interface BridgeSpan {
  a: Vector3;
  b: Vector3;
  /** Ribbon collider (world space). */
  vertices: Float32Array;
  indices: Uint32Array;
  /** Rail boxes: centre, half extents, yaw. */
  rails: { x: number; y: number; z: number; hx: number; hy: number; hz: number; yaw: number }[];
  length: number;
}

/**
 * A plank-and-rope bridge from a to b (world points on each rim). The deck
 * sags like a real one; lanterns hang at both ends.
 */
export function ropeBridge(kit: Kit, a: Vector3, b: Vector3, o: { width?: number; sag?: number; lanterns?: boolean; banks?: BridgeFit['banks']; aprons?: BridgeFit['aprons'] } = {}): BridgeSpan {
  kit.at(0, 0, 0, 0);
  const opening = o.banks?.[0].def.id === 'westgate' && o.banks[1].def.id === 'orchard1';
  // Keep the over-shoulder camera clear of the handrope from the new-game heading.
  const w = o.width ?? (opening ? 2.68 : 2);
  const len = a.distanceTo(b);
  const sag = o.sag ?? Math.min(1.6, len * 0.055);
  const dir = b.clone().sub(a);
  const flat = V(dir.x, 0, dir.z).normalize();
  const side = V(-flat.z, 0, flat.x);
  const yaw = Math.atan2(flat.x, flat.z);
  const at = (t: number, out = new Vector3()) => out.copy(a).lerp(b, t).setY(a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t));
  crossing(kit, at, w, len, yaw, o.lanterns ?? true);
  const verts: number[] = [];
  const idx: number[] = [];
  const p = new Vector3();
  // collider ribbon (a little wider than the planks, double sided)
  const m = Math.max(4, Math.round(len / 1.2));
  for (let i = 0; i <= m; i++) {
    at(i / m, p);
    for (const s of [-1, 1]) verts.push(p.x + side.x * s * (w / 2 + 0.05), p.y, p.z + side.z * s * (w / 2 + 0.05));
    if (i < m) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  if (o.banks) {
    if (sag < 0 && o.banks[0].def.id === "anchorhold") trestle(kit, at, o.banks[0]);
    approach(kit, o.banks[0], a, b, w, verts, idx, o.aprons?.[0]);
    approach(kit, o.banks[1], b, a, w, verts, idx, o.aprons?.[1]);
  }
  const rails: BridgeSpan['rails'] = [];
  for (const s of [-1, 1]) {
    const off = side.clone().multiplyScalar(s * (w / 2 + 0.02));
    // On a banked span one long rail box stands well above the low
    // landing and disappears below the uphill planks. Follow each rise.
    const climb = Math.abs(b.y - a.y);
    const count = climb > 3 ? Math.ceil(climb / .58) : 1;
    const run = Math.hypot(dir.x, dir.z);
    for (let i = 0; i < count; i++) {
      const mid = at((i + .5) / count).add(off);
      const rise = Math.abs(at((i + 1) / count).y - at(i / count).y);
      const hy = count === 1 ? .9 + sag * .5 : .68 + rise * .5;
      const hz = count === 1 ? len / 2 : run / (2 * count);
      rails.push({ x: mid.x, y: mid.y + .6 + sag * .3 / count, z: mid.z, hx: .06, hy, hz, yaw });
    }
  }
  if (opening && o.banks) {
    // Join the first rail boxes just inside the span. A skew approach
    // meets a length of rope instead of the end face of a post.
    for (const s of [-1, 1]) {
      const p = a.clone().addScaledVector(side, (w / 2 + .045) * s).addScaledVector(flat, .16);
      const q = a.clone().addScaledVector(side, 2.793 * s).addScaledVector(flat, -5.526);
      const mid = p.clone().lerp(q, .5);
      const angle = Math.atan2(q.x - p.x, q.z - p.z);
      rails.push({ x: mid.x, y: a.y + .547, z: mid.z, hx: .089, hy: .746, hz: p.distanceTo(q) / 2, yaw: angle });
      q.y = o.banks[0].topY(q.x, q.z) ?? a.y;
      handrail(kit, p.lerp(q, .064), q, angle, s);
    }
  }
  return { a, b, vertices: new Float32Array(verts), indices: new Uint32Array(idx), rails, length: len };
}

// ───────────────────────── glow bridge ─────────────────────────

const GLOW_VERT = /* glsl */ `
attribute vec3 aUv;
varying vec3 vUv;
varying vec3 vWpos;
void main(){
  vUv = aUv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWpos = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const GLOW_FRAG = /* glsl */ `
${GLSL_UNIFORMS}
${GLSL_NOISE}
${GLSL_FOG}
uniform float uOn;
uniform float uAlong;
uniform float uRider;
varying vec3 vUv;
varying vec3 vWpos;
void main(){
  float x = abs(vUv.y);                    // 0 centre, 1 edge
  float u = vUv.x;                         // metres along
  float edge = smoothstep(0.787, 0.926, x) * (1.0-smoothstep(.963, 1.0, x));
  // Carry the copper and blue inlay out into the sky. The point and
  // the movement of each chevron agree, whichever bank we leave.
  float run = (uAlong>0.0?u:vUv.z-u);
  float ch = fract((run + .989*x)*.298 - uTime*.684);
  float chev = smoothstep(0.0, .047, ch) * (1.0-smoothstep(.101, .238, ch));
  float twin = 1.-smoothstep(.009,.04,abs(ch-.259));
  float stitch = 1.-smoothstep(.006,.029,abs(x-.752));
  float gold = stitch*smoothstep(.015,.125,fract(u*.69));
  float body = .152 + (.531 * chev + .182*twin) * (1.0 - x * .64);
  float wake = (1.-smoothstep(.55,4.74,length(vWpos-uPlayerPos)))*uRider;
  body += .37*gold + wake*(.137+.25*chev+.193*x);
  float shimmer = 0.75 + 0.25 * vnoise(vec2(u * 0.6 - uTime * 1.6, vUv.y * 3.0));
  float a = (edge * 1.19 + body) * shimmer * uOn;
  // fade in from the ends so it grows out of the stone
  a *= smoothstep(0.0, .581, u) * smoothstep(0.0, .581, vUv.z - u);
  vec3 col = mix(vec3(.081,1.237,1.695),vec3(1.01,2.324,2.415),edge*.751+chev*.245);
  col = mix(col,vec3(2.75,1.14,.18),gold);
  float d = length(vWpos - cameraPosition);
  // Looking down a steep arch can put a rail between the boom and the
  // rider. Keep the feet and all of the span ahead in full colour.
  a *= mix(1.,smoothstep(2.5,5.3,d),uRider);
  a *= 1.0 - smoothstep(300.0, 520.0, d) * 0.6;
  gl_FragColor = vec4(col * a, a);
}
`;

function glowMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: GLOW_VERT,
    fragmentShader: GLOW_FRAG,
    uniforms: withShared({ uOn: { value: 1 }, uAlong:{ value:1 }, uRider:{ value:0 } }),
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
}

export interface GlowBridge {
  heading(pos:Vector3,vel:Vector3,riding:boolean):void;
  mesh: Mesh;
  vertices: Float32Array;
  indices: Uint32Array;
  curve: CatmullRomCurve3;
}

/** A ribbon of cyan light through the given points; only a hoverboard rides it. */
export function glowBridge(scene: Scene, points: Vector3[], width = 3.4): GlowBridge {
  const curve = new CatmullRomCurve3(points, false, 'catmullrom', 0.5);
  const len = curve.getLength();
  const n = Math.max(8, Math.round(len / 1.5));
  const pos = new Float32Array((n + 1) * 2 * 3);
  const uv = new Float32Array((n + 1) * 2 * 3);
  const idx: number[] = [];
  const p = new Vector3();
  const t = new Vector3();
  const s = new Vector3();
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    curve.getPointAt(u, p);
    curve.getTangentAt(u, t);
    s.set(-t.z, 0, t.x).normalize();
    for (let k = 0; k < 2; k++) {
      const sg = k ? 1 : -1;
      const o = (i * 2 + k) * 3;
      pos[o] = p.x + s.x * sg * width * 0.5;
      pos[o + 1] = p.y;
      pos[o + 2] = p.z + s.z * sg * width * 0.5;
      uv[(i * 2 + k) * 3] = u * len;
      uv[(i * 2 + k) * 3 + 1] = sg;
      uv[(i * 2 + k) * 3 + 2] = len;
    }
    if (i < n) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aUv', new BufferAttribute(uv, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const mesh = new Mesh(g, glowMaterial());
  mesh.renderOrder = 1900;
  scene.add(mesh);
  const a=points[0], end=points[points.length-1];
  const span=end.clone().sub(a).setY(0);
  const reach=span.length();
  span.normalize();
  const uniforms=mesh.material.uniforms;
  function heading(pos:Vector3,vel:Vector3,riding:boolean){
    const dx=pos.x-a.x,dz=pos.z-a.z;
    const along=dx*span.x+dz*span.z;
    const across=dx*span.z-dz*span.x;
    const near=Math.abs(across)<4 && along>-.25&&along<reach+.25;
    const speed=span.dot(vel);
    uniforms.uRider.value=riding?1:0;
    if(near&&riding){
      if(Math.abs(speed)>2.4)uniforms.uAlong.value=Math.sign(speed);
    }else uniforms.uAlong.value=along<reach*.5?1:-1;
  }
  return { mesh, vertices: pos.slice(), indices: new Uint32Array(idx), curve, heading };
}

// ───────────────────────── wind ─────────────────────────

const WIND_VERT = /* glsl */ `
${GLSL_UNIFORMS}
attribute vec3 aSide;
attribute vec4 aInfo; // along (m), across (-1..1), phase, width
varying vec4 vInfo;
varying vec3 vWpos;
uniform float uSpeed;
void main(){
  vInfo = aInfo;
  // the ribbons breathe sideways as they flow
  float wob = sin(aInfo.x * 0.11 + uTime * 1.3 + aInfo.z * 6.283) * 0.6;
  vec3 p = position + aSide * (aInfo.y * aInfo.w + wob);
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWpos = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const WIND_FRAG = /* glsl */ `
${GLSL_UNIFORMS}
${GLSL_NOISE}
uniform float uSpeed;
uniform float uOn;
uniform float uLen;
uniform vec3 uColor;
uniform float uSpire;
varying vec4 vInfo;
varying vec3 vWpos;
void main(){
  float u = vInfo.x;
  float x = abs(vInfo.y);
  // long streaks sliding down the river, each ribbon out of phase
  float f = fract(u / 46.0 - uTime * uSpeed / 46.0 + vInfo.z);
  float streak = smoothstep(0.0, 0.5, f) * (1.0 - smoothstep(0.62, 1.0, f));
  streak *= streak;
  float soft = (1.0 - x * x);
  float ends = smoothstep(0.0, 14.0, u) * smoothstep(0.0, 14.0, uLen - u);
  float d = length(vWpos - cameraPosition);
  float near = smoothstep(1.5, 9.0, d);
  float a = streak * soft * ends * near * uOn * 0.55;
  vec3 hue = uColor;
  if (uSpire > 0.0) {
    // Keep the broad column as a route marker from the road. Inside
    // it, let each strip resolve into a silk thread and a tiny crest
    // of spray. At the top a rider can see across to the landing.
    float across = length(vWpos.xz - cameraPosition.xz);
    float breath = smoothstep(0.0, uSpire*.65, across);
    float lifted = smoothstep(3.0, 30.0, u);
    float wide = smoothstep(uSpire*1.89,uSpire*4.57,across);
    float fine = 1.0 - smoothstep(.012, .063+fwidth(x),abs(vInfo.y-.57));
    float fringe = 1.0 - smoothstep(0.,.22,abs(vInfo.y+.38));
    float froth = pow(max(0.0, 1.0 - abs(f-.579)*7.8), 3.0);
    float response = (.084 + .37*fine + .041*fringe + froth*.217) * breath;
    a *= mix(1.0, response, (1.0-wide)*(.38+.62*lifted));
    hue=mix(uColor,vec3(2.34,1.73,.67),smoothstep(.816,.942,vInfo.z)*.94);
  }
  gl_FragColor = vec4(hue * a, a);
}
`;

export interface WindVisual {
  mesh: Mesh;
  mat: ShaderMaterial;
  /** 0..1 visibility; fades toward `target`. */
  on: number;
  target: number;
}

function windMaterial(speed: number, len: number, color: Vector3, spire=0): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: WIND_VERT,
    fragmentShader: WIND_FRAG,
    uniforms: withShared({ uSpeed: { value: speed }, uOn: { value: 1 }, uLen: { value: len }, uColor: { value: color }, uSpire:{value:spire} }),
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
}

function ribbonGeometry(lines: { pts: Vector3[]; sides: Vector3[]; width: number; phase: number; u0: number; du: number }[]): BufferGeometry {
  let nv = 0;
  for (const l of lines) nv += l.pts.length * 2;
  const pos = new Float32Array(nv * 3);
  const side = new Float32Array(nv * 3);
  const info = new Float32Array(nv * 4);
  const idx: number[] = [];
  let v = 0;
  for (const l of lines) {
    for (let i = 0; i < l.pts.length; i++) {
      for (let k = 0; k < 2; k++) {
        const p = l.pts[i];
        const s = l.sides[i];
        pos.set([p.x, p.y, p.z], v * 3);
        side.set([s.x, s.y, s.z], v * 3);
        info.set([l.u0 + i * l.du, k ? 1 : -1, l.phase, l.width], v * 4);
        if (i < l.pts.length - 1 && k === 0) idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        v++;
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aSide', new BufferAttribute(side, 3));
  g.setAttribute('aInfo', new BufferAttribute(info, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  if (g.boundingSphere) g.boundingSphere.radius += 12;
  return g;
}

/** Streaks of cyan wind flowing along a curve. */
export function windRiverVisual(scene: Scene, curve: CatmullRomCurve3, radius: number, speed: number, seed = 1): WindVisual {
  const len = curve.getLength();
  const n = Math.max(12, Math.round(len / 4));
  const lines: Parameters<typeof ribbonGeometry>[0] = [];
  const count = 16;
  const p = new Vector3();
  const t = new Vector3();
  const up = new Vector3(0, 1, 0);
  let h = seed * 9301 + 49297;
  const rnd = () => ((h = (h * 9301 + 49297) % 233280), h / 233280);
  for (let r = 0; r < count; r++) {
    const ang = rnd() * Math.PI * 2;
    const rad = radius * (0.15 + 0.8 * Math.sqrt(rnd()));
    const twist = (rnd() - 0.5) * 2.4;
    const pts: Vector3[] = [];
    const sides: Vector3[] = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      curve.getPointAt(u, p);
      curve.getTangentAt(u, t);
      const sx = new Vector3().crossVectors(t, up).normalize();
      const sy = new Vector3().crossVectors(sx, t).normalize();
      const a = ang + u * twist * Math.PI * 2;
      pts.push(p.clone().addScaledVector(sx, Math.cos(a) * rad).addScaledVector(sy, Math.sin(a) * rad * 0.7));
      // ribbons face mostly up/down so they read from above and beside
      sides.push(sx.clone().multiplyScalar(Math.cos(a * 0.5)).addScaledVector(sy, Math.sin(a * 0.5)).normalize());
    }
    lines.push({ pts, sides, width: 0.35 + rnd() * 0.75, phase: rnd(), u0: 0, du: len / n });
  }
  const mat = windMaterial(speed, len, new Vector3(0.5, 1.9, 2.3));
  const mesh = new Mesh(ribbonGeometry(lines), mat);
  mesh.renderOrder = 1890;
  scene.add(mesh);
  return { mesh, mat, on: 1, target: 1 };
}

/** A rising column of wind: ribbons spiralling upward. */
export function updraftVisual(scene: Scene, x: number, z: number, y0: number, y1: number, radius: number, speed: number, seed = 1): WindVisual {
  const hgt = y1 - y0;
  const n = Math.max(10, Math.round(hgt / 3));
  const lines: Parameters<typeof ribbonGeometry>[0] = [];
  // a great column (the set-piece updrafts) is a storm of ribbons, not a few wisps
  const great = radius >= 10;
  const count = Math.round((10 + radius * 1.4) * (great ? 2.4 : 1));
  let h = seed * 7919 + 13;
  const rnd = () => ((h = (h * 9301 + 49297) % 233280), h / 233280);
  for (let r = 0; r < count; r++) {
    const a0 = rnd() * Math.PI * 2;
    const rad = radius * (0.25 + 0.75 * Math.sqrt(rnd()));
    const turns = 0.4 + rnd() * 0.9;
    const pts: Vector3[] = [];
    const sides: Vector3[] = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const a = a0 + u * turns * Math.PI * 2;
      const rr = rad * (0.8 + 0.35 * u);
      pts.push(V(x + Math.cos(a) * rr, y0 + u * hgt, z + Math.sin(a) * rr));
      sides.push(V(-Math.sin(a), 0, Math.cos(a)));
    }
    lines.push({ pts, sides, width: (0.3 + rnd() * 0.6) * (great ? 1.9 : 1), phase: rnd(), u0: 0, du: hgt / n });
  }
  const mat = windMaterial(speed, hgt, new Vector3(0.6, 2.0, 2.3),great?radius:0);
  const mesh = new Mesh(ribbonGeometry(lines), mat);
  mesh.renderOrder = 1890;
  scene.add(mesh);
  return { mesh, mat, on: 1, target: 1 };
}

export function updateWind(v: WindVisual, dt: number): void {
  if (v.on === v.target) return;
  v.on += Math.sign(v.target - v.on) * Math.min(Math.abs(v.target - v.on), dt * 0.7);
  v.mat.uniforms.uOn.value = v.on;
  v.mesh.visible = v.on > 0.01;
}

// ───────────────────────── halos ─────────────────────────

const HALO_VERT = /* glsl */ `
${GLSL_UNIFORMS}
attribute vec3 aCenter;
attribute vec4 aColor; // rgb, size
attribute vec2 aCorner;
varying vec2 vUv;
varying vec4 vColor;
void main(){
  vUv = aCorner;
  vec4 mv = viewMatrix * vec4(aCenter, 1.0);
  float d = -mv.z;
  // hold a minimum size on screen so far lanterns still twinkle
  float size = aColor.a * (1.0 + smoothstep(30.0, 220.0, d) * 2.2);
  float flick = 0.9 + 0.1 * sin(uTime * 7.0 + aCenter.x * 3.1 + aCenter.z * 1.7);
  mv.xy += aCorner * size * flick;
  mv.z += 0.6;
  vColor = vec4(aColor.rgb, 1.0 - smoothstep(260.0, 520.0, d));
  gl_Position = projectionMatrix * mv;
}
`;
const HALO_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vColor;
void main(){
  float r = length(vUv);
  float a = exp(-r * r * 5.0) * 0.5 + exp(-r * r * 40.0) * 0.5;
  a *= smoothstep(1.0, 0.7, r) * vColor.a;
  gl_FragColor = vec4(vColor.rgb * a, a);
}
`;

/** One draw call of soft additive discs, one per light. */
export function haloMesh(scene: Scene, lights: { pos: Vector3; size: number; color: number }[]): Mesh | null {
  if (!lights.length) return null;
  const n = lights.length;
  const center = new Float32Array(n * 4 * 3);
  const color = new Float32Array(n * 4 * 4);
  const corner = new Float32Array(n * 4 * 2);
  const idx = new Uint32Array(n * 6);
  const cs = [-1, -1, 1, -1, 1, 1, -1, 1];
  lights.forEach((l, i) => {
    const r = ((l.color >> 16) & 255) / 255;
    const g = ((l.color >> 8) & 255) / 255;
    const b = (l.color & 255) / 255;
    for (let k = 0; k < 4; k++) {
      center.set([l.pos.x, l.pos.y, l.pos.z], (i * 4 + k) * 3);
      color.set([r * r * 1.5, g * g * 1.5, b * b * 1.5, l.size], (i * 4 + k) * 4);
      corner.set([cs[k * 2], cs[k * 2 + 1]], (i * 4 + k) * 2);
    }
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(center.slice(), 3));
  g.setAttribute('aCenter', new BufferAttribute(center, 3));
  g.setAttribute('aColor', new BufferAttribute(color, 4));
  g.setAttribute('aCorner', new BufferAttribute(corner, 2));
  g.setIndex(new BufferAttribute(idx, 1));
  const mat = new ShaderMaterial({
    vertexShader: HALO_VERT,
    fragmentShader: HALO_FRAG,
    uniforms: withShared({}),
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const mesh = new Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1880;
  scene.add(mesh);
  return mesh;
}

// ───────────────────────── soft light: shafts and pools ─────────────────────────

const SOFT_VERT = /* glsl */ `
  ${GLSL_UNIFORMS}
  attribute vec4 aColor;
  attribute vec2 aUv;
  varying vec4 vColor;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vN;
  void main() {
    vColor = aColor;
    vUv = aUv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const SOFT_FRAG = /* glsl */ `
  ${GLSL_UNIFORMS}
  ${GLSL_NOISE}
  varying vec4 vColor;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vN;
  void main() {
    float a;
    if (vColor.a > 0.5) {
      // pool: radial falloff on a flat disc
      float d = length(vUv);
      a = pow(max(1.0 - d, 0.0), 1.8);
    } else {
      // shaft: soft at the silhouette, fading down its length, slow dust drifting through
      vec3 v = normalize(cameraPosition - vWorld);
      float f = abs(dot(normalize(vN), v));
      float dust = 0.75 + 0.25 * sin(vUv.x * 40.0 + uTime * 0.3 + vWorld.y * 0.6);
      a = f * f * (1.0 - vUv.y) * dust * smoothstep(0.0, 0.06, vUv.y);
    }
    gl_FragColor = vec4(vColor.rgb * a, 1.0);
  }
`;

/**
 * Fake local light in a world lit only by the sun: `pools` are additive discs
 * laid on floors, `shafts` are soft cones of light hanging in the air.
 */
export function softLights(
  scene: Scene,
  pools: { pos: Vector3; r: number; color: number; power?: number }[],
  shafts: { top: Vector3; height: number; rTop: number; rBot: number; color: number; power?: number }[],
): Mesh | null {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const rgb = (c: number, p: number) => {
    const r = ((c >> 16) & 255) / 255;
    const g = ((c >> 8) & 255) / 255;
    const b = (c & 255) / 255;
    return [r * r * p, g * g * p, b * b * p];
  };
  for (const p of pools) {
    const c = rgb(p.color, p.power ?? 0.5);
    const i0 = pos.length / 3;
    const cs = [-1, -1, 1, -1, 1, 1, -1, 1];
    for (let k = 0; k < 4; k++) {
      pos.push(p.pos.x + cs[k * 2] * p.r, p.pos.y, p.pos.z + cs[k * 2 + 1] * p.r);
      nor.push(0, 1, 0);
      col.push(c[0], c[1], c[2], 1);
      uv.push(cs[k * 2], cs[k * 2 + 1]);
    }
    idx.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
  }
  const SEG = 20;
  for (const s of shafts) {
    const c = rgb(s.color, s.power ?? 0.35);
    const i0 = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      pos.push(s.top.x + cx * s.rTop, s.top.y, s.top.z + cz * s.rTop, s.top.x + cx * s.rBot, s.top.y - s.height, s.top.z + cz * s.rBot);
      nor.push(cx, 0, cz, cx, 0, cz);
      col.push(c[0], c[1], c[2], 0, c[0], c[1], c[2], 0);
      uv.push(i / SEG, 0, i / SEG, 1);
    }
    for (let i = 0; i < SEG; i++) {
      const a = i0 + i * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  if (!idx.length) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('aColor', new BufferAttribute(new Float32Array(col), 4));
  g.setAttribute('aUv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  const mat = new ShaderMaterial({
    vertexShader: SOFT_VERT,
    fragmentShader: SOFT_FRAG,
    uniforms: withShared({}),
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  });
  const mesh = new Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1870;
  scene.add(mesh);
  return mesh;
}
