// Procedural skinned creatures. A Rig is one SkinnedMesh (one draw call) whose bones are posed
// every frame from simulation state. Rigs are modelled facing +Z; all bones rest world-aligned,
// so rotation.x pitches (negative swings a hanging limb forward), .y yaws, .z rolls.
import * as THREE from 'three';
import { envMap, patchMaterial, tex, texPair } from '../../cuts/gfx.ts';
import type { Archetype, Vec3 } from '../../cuts/types.ts';
import { BEAR, BOAR, KING, STAG, WOLF, buildBeast } from './beasts.ts';
import { buildCrawler } from '../../cuts/people.ts';
import { buildPersonRig } from '../../cuts/people.ts';
import { CELL } from './treegen.ts';

export type RGB = [number, number, number];
export interface Ring { p: THREE.Vector3; r: number; b0: number; b1: number; w1: number; sx: number; sy: number; c?: RGB; g?: number }
const X = new THREE.Vector3(1, 0, 0), Yv = new THREE.Vector3(0, 1, 0);
const _t = new THREE.Vector3(), _s = new THREE.Vector3(), _u = new THREE.Vector3(), _p = new THREE.Vector3();
export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** what a point of a panel hangs from: one bone, or two and the second's share */
export type Bind = string | [a: string, b: string, w: number];

export class RigBuilder {
  readonly bones: THREE.Bone[] = [];
  readonly by: Record<string, THREE.Bone> = {};
  private readonly rest: THREE.Vector3[] = [];
  private readonly pos: number[] = []; private readonly uv: number[] = []; private readonly col: number[] = []; private readonly glow: number[] = [];
  private readonly si: number[] = []; private readonly sw: number[] = []; private readonly idx: number[] = [];
  /** vertices lit with a normal borrowed from the skin under them (a lock of fur), not their own face: index, x, y, z */
  private readonly lent: number[] = [];
  /** pairs of vertices at a ring's seam: one point, two texture coordinates */
  private readonly seams: number[] = [];
  color: RGB = [1, 1, 1];

  bone(name: string, parent: string | null, x: number, y: number, z: number): THREE.Bone {
    const b = new THREE.Bone(); b.name = name;
    const pi = parent ? this.bones.indexOf(this.by[parent]) : -1;
    const pr = pi >= 0 ? this.rest[pi] : V(0, 0, 0);
    b.position.set(x - pr.x, y - pr.y, z - pr.z);
    if (pi >= 0) this.bones[pi].add(b);
    this.bones.push(b); this.rest.push(V(x, y, z)); this.by[name] = b;
    return b;
  }
  at(name: string): THREE.Vector3 { return this.rest[this.bones.indexOf(this.by[name])]; }
  private bi(name: string): number { return this.bones.indexOf(this.by[name]); }

  /** Loft a skin through rings. */
  rings(rs: Ring[], seg = 8, o: { capStart?: boolean; capEnd?: boolean; vScale?: number; flat?: boolean; /** colour by side: up is 1 on the ring's dorsal side, -1 on its underside */ shade?: (up: number, ring: number) => RGB } = {}): void {
    const start = this.pos.length / 3;
    let vv = 0;
    for (let i = 0; i < rs.length; i++) {
      const r = rs[i];
      _t.copy(rs[Math.min(rs.length - 1, i + 1)].p).sub(rs[Math.max(0, i - 1)].p).normalize();
      if (Math.abs(_t.dot(X)) > 0.93) _s.copy(Yv); else _s.copy(X);
      _u.crossVectors(_t, _s).normalize(); _s.crossVectors(_u, _t).normalize();
      if (i > 0) vv += r.p.distanceTo(rs[i - 1].p);
      const c = r.c ?? this.color;
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2;
        _p.copy(r.p).addScaledVector(_s, Math.cos(a) * r.r * r.sx).addScaledVector(_u, Math.sin(a) * r.r * r.sy);
        this.pos.push(_p.x, _p.y, _p.z); this.uv.push((k / seg) * (o.flat ? 1 : 2), vv * (o.vScale ?? 1.6));
        const cc = o.shade ? o.shade(Math.sin(a), i) : c;
        this.col.push(cc[0], cc[1], cc[2]); this.glow.push(r.g ?? 0);
        this.si.push(r.b0, r.b1, 0, 0); this.sw.push(1 - r.w1, r.w1, 0, 0);
      }
    }
    const row = seg + 1;
    for (let i = 0; i < rs.length; i++) this.seams.push(start + i * row, start + i * row + seg);
    for (let i = 0; i < rs.length - 1; i++) for (let k = 0; k < seg; k++) {
      const a = start + i * row + k, b = a + 1, c = a + row, d = c + 1;
      this.idx.push(a, b, c, b, d, c);
    }
    const cap = (i: number, flip: boolean) => {
      const r = rs[i], c = r.c ?? this.color; const ci = this.pos.length / 3;
      this.pos.push(r.p.x, r.p.y, r.p.z); this.uv.push(0.5, 0); this.col.push(c[0], c[1], c[2]); this.glow.push(r.g ?? 0); this.si.push(r.b0, r.b1, 0, 0); this.sw.push(1 - r.w1, r.w1, 0, 0);
      for (let k = 0; k < seg; k++) { const a = start + i * row + k; if (flip) this.idx.push(ci, a + 1, a); else this.idx.push(ci, a, a + 1); }
    };
    if (o.capStart !== false) cap(0, true);
    if (o.capEnd !== false) cap(rs.length - 1, false);
  }

  /** Jointed limb through a bone chain; skin blends across each joint. `radii` has one more entry than `chain` (the tip). */
  limb(chain: string[], tip: THREE.Vector3, radii: number[], o: { seg?: number; sx?: number; sy?: number; c?: RGB; g?: number; pre?: [THREE.Vector3, number]; sub?: number } = {}): void {
    const pts = chain.map((n) => this.at(n)); pts.push(tip);
    const rs: Ring[] = []; const sx = o.sx ?? 1, sy = o.sy ?? 1, sub = o.sub ?? 3;
    const b = chain.map((n) => this.bi(n));
    if (o.pre) rs.push({ p: o.pre[0], r: o.pre[1], b0: b[0], b1: b[0], w1: 0, sx, sy, c: o.c, g: o.g });
    for (let i = 0; i < chain.length; i++) {
      for (let k = 0; k < sub; k++) {
        const t = k / sub;
        const p = pts[i].clone().lerp(pts[i + 1], t);
        const r = radii[i] + (radii[i + 1] - radii[i]) * t;
        // at the joint itself blend half with the parent segment
        const w1 = k === 0 && i > 0 ? 0.5 : 0;
        rs.push({ p, r, b0: b[i], b1: i > 0 ? b[i - 1] : b[i], w1, sx, sy, c: o.c, g: o.g });
      }
    }
    rs.push({ p: tip.clone(), r: radii[chain.length], b0: b[chain.length - 1], b1: b[chain.length - 1], w1: 0, sx, sy, c: o.c, g: o.g });
    this.rings(rs, o.seg ?? 8);
  }

  /** Single-bone shape lofted from a to b with a radius profile [[t, r], ...]. */
  blob(bone: string, a: THREE.Vector3, b: THREE.Vector3, profile: [number, number][], o: { seg?: number; sx?: number; sy?: number; c?: RGB; g?: number; flat?: boolean } = {}): void {
    const bi = this.bi(bone);
    this.rings(profile.map(([t, r]) => ({ p: a.clone().lerp(b, t), r, b0: bi, b1: bi, w1: 0, sx: o.sx ?? 1, sy: o.sy ?? 1, c: o.c, g: o.g })), o.seg ?? 8, { flat: o.flat });
  }
  /** A tube through any path, each point with its own girth and its own bone (or two): a stem that winds round
   *  a trunk, a root that leaves a foot, a finger. */
  strand(path: [THREE.Vector3, number, Bind][], o: { seg?: number; sx?: number; sy?: number; c?: RGB; g?: number } = {}): void {
    this.rings(path.map(([q, r, bn]) => { const two = typeof bn !== 'string'; return { p: q, r, b0: this.bi(two ? bn[0] : bn), b1: this.bi(two ? bn[1] : bn), w1: two ? bn[2] : 0, sx: o.sx ?? 1, sy: o.sy ?? 1, c: o.c, g: o.g }; }), o.seg ?? 6);
  }
  /** A bough of needles: a bent card cut from the forest's foliage atlas (`cell`, src/world/treegen.ts CELL), growing
   *  from `base` along `dir` and spread along `side`. Only the bark skin draws it (it is marked with a glow of -1). */
  frond(bone: string, base: THREE.Vector3, dir: THREE.Vector3, side: THREE.Vector3, len: number, width: number, cell: readonly number[], tint: RGB, o: { bend?: number; segs?: number; nrm?: THREE.Vector3 } = {}): void {
    const segs = o.segs ?? 2, s0 = this.pos.length / 3, b = this.bi(bone), n = o.nrm ?? Yv, bend = o.bend ?? 0.2;
    for (let j = 0; j <= segs; j++) {
      const t = j / segs, ao = 0.5 + 0.5 * Math.sqrt(t);
      for (let k = 0; k < 3; k++) {
        const sx = k - 1;
        _p.copy(base).addScaledVector(dir, len * t).addScaledVector(side, sx * width * 0.5); _p.y -= bend * len * t * t + (k !== 1 ? 0.08 * width : 0);
        this.pos.push(_p.x, _p.y, _p.z); this.uv.push(cell[0] + cell[2] * k * 0.5, cell[1] + cell[3] * t); this.col.push(tint[0] * ao, tint[1] * ao, tint[2] * ao); this.glow.push(-1);
        this.si.push(b, 0, 0, 0); this.sw.push(1, 0, 0, 0);
        _t.copy(n).addScaledVector(side, sx * 0.45).normalize(); this.lent.push(s0 + j * 3 + k, _t.x, _t.y, _t.z);
      }
    }
    for (let j = 0; j < segs; j++) for (let k = 0; k < 2; k++) { const a = s0 + j * 3 + k, c = a + 3; this.idx.push(a, a + 1, c, a + 1, c + 1, c); }
  }
  /** A curtain of twigs or lichen: its top edge runs from `base` along `dir`, and it hangs `drop` (a drape cell of the atlas). */
  hang(bone: string, base: THREE.Vector3, dir: THREE.Vector3, len: number, drop: number, cell: readonly number[], tint: RGB): void {
    const s0 = this.pos.length / 3, b = this.bi(bone);
    _t.set(dir.z, 0.7, -dir.x).normalize();
    for (let j = 0; j <= 2; j++) {
      const t = j / 2;
      _p.copy(base).addScaledVector(dir, len * t);
      for (let k = 0; k < 2; k++) {
        this.pos.push(_p.x, _p.y - (k ? drop * (1 - 0.3 * t) : 0), _p.z); this.uv.push(cell[0] + cell[2] * t, cell[1] - (k ? cell[3] : 0));
        const ao = k ? 0.75 : 1; this.col.push(tint[0] * ao, tint[1] * ao, tint[2] * ao); this.glow.push(-1); this.si.push(b, 0, 0, 0); this.sw.push(1, 0, 0, 0);
        this.lent.push(s0 + j * 2 + k, _t.x, _t.y, _t.z);
      }
    }
    for (let j = 0; j < 2; j++) { const a = s0 + j * 2; this.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  /** flat two-sided panel (wings, ears, leaves) between four points, bound per-corner: to one bone, or to
   *  two with a weight ([a, b, w]: w is b's share), as the skin under it is, so it stays on the skin in a bend */
  panel(pts: [THREE.Vector3, Bind][], c?: RGB, g = 0, lend?: THREE.Vector3): void {
    const s = this.pos.length / 3; const col = c ?? this.color;
    if (lend) for (let i = 0; i < pts.length; i++) this.lent.push(s + i, lend.x, lend.y, lend.z);
    pts.forEach(([p, bn], i) => { this.pos.push(p.x, p.y, p.z); this.uv.push(i % 2, i > 1 ? 1 : 0); this.col.push(col[0], col[1], col[2]); this.glow.push(g); if (typeof bn === 'string') { this.si.push(this.bi(bn), 0, 0, 0); this.sw.push(1, 0, 0, 0); } else { this.si.push(this.bi(bn[0]), this.bi(bn[1]), 0, 0); this.sw.push(1 - bn[2], bn[2], 0, 0); } });
    if (pts.length === 3) this.idx.push(s, s + 1, s + 2);
    else this.idx.push(s, s + 1, s + 2, s + 1, s + 3, s + 2);
  }

  /** cloth sheet: rows of points sharing vertices, so it shades as one smooth surface */
  sheet(rows: [THREE.Vector3, string][][], c?: RGB): void {
    const s = this.pos.length / 3, n = rows[0].length; const col = c ?? this.color;
    rows.forEach((row, j) => row.forEach(([p, bn], i) => { this.pos.push(p.x, p.y, p.z); this.uv.push(i / (n - 1), j / (rows.length - 1)); const k = 0.82 + 0.18 * Math.cos(i * 2.6 + j); this.col.push(col[0] * k, col[1] * k, col[2] * k); this.glow.push(0); this.si.push(this.bi(bn), 0, 0, 0); this.sw.push(1, 0, 0, 0); }));
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = s + j * n + i, b = a + 1, d = a + n, e = d + 1; this.idx.push(a, b, d, b, e, d); }
  }
  build(mat: THREE.Material): THREE.SkinnedMesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('aRest', new THREE.Float32BufferAttribute(this.pos.slice(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 1));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx); g.computeVertexNormals();
    // a ring's first and last vertex are one point with two texture coordinates: left with a normal each, every
    // limb and barrel carried a hard line down the side its ring starts on
    { const n = g.getAttribute('normal') as THREE.BufferAttribute; for (let i = 0; i < this.seams.length; i += 2) { const a = this.seams[i], b = this.seams[i + 1]; const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); } }
    { const n = g.getAttribute('normal') as THREE.BufferAttribute; for (let i = 0; i < this.lent.length; i += 4) n.setXYZ(this.lent[i], this.lent[i + 1], this.lent[i + 2], this.lent[i + 3]); }
    const mesh = new THREE.SkinnedMesh(g, mat);
    mesh.add(this.bones[0]); mesh.bind(new THREE.Skeleton(this.bones));
    mesh.frustumCulled = false; mesh.castShadow = true;
    return mesh;
  }
}

// ---------------------------------------------------------------------------------------------
// Material: bark / cloth / bronze skins with mana veins, hit flash and dissolve.
export type Skin = 'bark' | 'fur' | 'cloth' | 'bronze' | 'pale' | 'spirit';
export interface SkinUniforms { uGlow: { value: THREE.Color }; uGlowAmt: { value: number }; uFlash: { value: number }; uDissolve: { value: number }; uVein: { value: number }; uH: { value: number }; /** rest z beyond which no bark grows: a beast keeps its face */ uFace: { value: number }; /** a short sleek coat (a horse): 1 takes the streaks of long fur out */ uSleek: { value: number } }
const GLSL_NOISE = /* glsl */ `
  float phH( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
  float phN( vec3 x ) { vec3 i = floor( x ); vec3 f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( mix( phH( i ), phH( i + vec3( 1, 0, 0 ) ), f.x ), mix( phH( i + vec3( 0, 1, 0 ) ), phH( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
                mix( mix( phH( i + vec3( 0, 0, 1 ) ), phH( i + vec3( 1, 0, 1 ) ), f.x ), mix( phH( i + vec3( 0, 1, 1 ) ), phH( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }`;
export function skinMaterial(skin: Skin): { mat: THREE.MeshStandardMaterial; u: SkinUniforms } {
  const u: SkinUniforms = { uGlow: { value: new THREE.Color(1, 0.55, 0.15) }, uGlowAmt: { value: 1 }, uFlash: { value: 0 }, uDissolve: { value: 0 }, uVein: { value: skin === 'cloth' ? 0 : 1 }, uH: { value: 1 }, uFace: { value: 1e3 }, uSleek: { value: 0 } };
  const tp = skin === 'bark' || skin === 'pale' ? texPair('bark_old') : skin === 'bronze' ? texPair('metal_rust') : null;   // (pitted, for beaten plate: metal_plate is tread plate, and a walking boiler wore a factory floor)
  const mat = new THREE.MeshStandardMaterial({
    map: tp ? tp.map : null, normalMap: tp ? tp.nra : null, vertexColors: true,
    roughness: skin === 'bronze' ? 0.5 : skin === 'cloth' ? 0.92 : 1, metalness: skin === 'bronze' ? 0.6 : 0, side: THREE.DoubleSide, envMap: skin === 'bronze' ? envMap() : null, envMapIntensity: skin === 'bronze' ? 0.6 : 0.22,
  });
  if (skin === 'spirit') { mat.transparent = false; }
  patchMaterial(mat, {
    key: 'skin16-' + skin, nra: !!tp, canopy: true, uniforms: (skin === 'bark' ? { ...u, uBough: { value: tex('tex/boughs.webp', true, false) } } : u) as unknown as Record<string, THREE.IUniform>,
    vertexPars: 'attribute vec3 aRest; attribute float aGlow; varying vec3 vRest; varying float vGlow;' + (skin === 'bark' ? ' varying vec2 vLeafUv;' : ''),
    vertexMain: 'vRest = aRest; vGlow = aGlow;' + (skin === 'bark' ? ' vLeafUv = uv;' : ''),
    fragmentPars: `uniform vec3 uGlow; uniform float uGlowAmt; uniform float uFlash; uniform float uDissolve; uniform float uVein; uniform float uH; uniform float uFace; uniform float uSleek; varying vec3 vRest; varying float vGlow;${skin === 'bark' ? ' uniform sampler2D uBough; varying vec2 vLeafUv;' : ''}\n${GLSL_NOISE}`,
    fragmentColor: /* glsl */ `
      float phDn = phN( vRest * 7.0 ) * 0.7 + phN( vRest * 19.0 ) * 0.3;
      if ( uDissolve > 0.0 && phDn < uDissolve * 1.15 - 0.08 ) discard;
      // a beast against the lens thins out to nothing: at 30 cm its fur tufts were a wall of paper strips (not a mount under its rider)
      { float phNd = length( vViewPosition ), phNr = 0.85 * ( 1.0 - uSleek ); if ( phNd < phNr ) { float phIg = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ); if ( phIg > smoothstep( 0.3 * phNr, phNr, phNd ) ) discard; } }
      float phBark = 1.0, phSeam = 0.0, phLap = 0.0;
${skin === 'fur' ? `
      {
        float st = phN( vec3( vRest.x * 46.0, vRest.y * 46.0, vRest.z * 9.0 ) ) * 0.3 + phN( vRest * 90.0 ) * 0.16 + phN( vec3( vRest.x * 320.0, vRest.y * 320.0, vRest.z * 42.0 ) ) * 0.26 + phN( vec3( vRest.x * 900.0, vRest.y * 900.0, vRest.z * 80.0 ) ) * 0.28;   // locks, then strands
        float mott = phN( vRest * 4.0 + 5.0 );
        vec3 fur = diffuseColor.rgb * mix( ( 0.22 + 1.75 * st * st ) * ( 0.7 + 0.6 * mott ), 0.46 * ( 0.9 + 0.2 * phN( vRest * vec3( 300.0, 300.0, 60.0 ) ) ) * ( 0.9 + 0.2 * mott ) * ( 0.74 + 0.5 * phN( vRest * 7.0 + 3.0 ) ) * ( 0.9 + 0.2 * phN( vec3( vRest.x * 40.0, vRest.y * 14.0, vRest.z * 40.0 ) ) ), uSleek );   // (a groomed coat is not one flat paint: it runs darker and lighter in hand-wide patches)
        phBark = smoothstep( 0.5, 0.64, phN( vRest * 3.4 + 11.0 ) * 0.75 + ( vRest.y / uH - 0.55 ) * 0.55 + 0.1 ) * ( 1.0 - smoothstep( uFace - 0.12, uFace + 0.04, vRest.z ) );
        // the bark lies in plates like shingles, each lapping the next toward the tail; some seams between them are lit
        float pz = vRest.z * 10.0, prow = floor( pz ), pf = fract( pz );
        float py = atan( vRest.x, max( vRest.y - 0.3 * uH, 0.02 ) ) * 2.6 + prow * 0.47, pcol = floor( py ), pg = fract( py );
        float pid = phN( vec3( prow * 3.7, pcol * 2.3, 1.7 ) );
        float lap = smoothstep( 0.0, 0.14, pf ) * smoothstep( 0.0, 0.1, min( pg, 1.0 - pg ) );
        phSeam = ( 1.0 - lap ) * smoothstep( 0.52, 0.7, phN( vec3( prow * 0.9, pcol * 0.7, 4.0 ) ) );
        vec3 bark = vec3( 0.2, 0.17, 0.14 ) * ( 0.5 + 0.8 * pid ) * mix( 0.22, 1.0, lap ) * ( 0.6 + 0.6 * pf ) * ( 0.6 + 0.7 * phN( vec3( vRest.x * 120.0, vRest.y * 120.0, vRest.z * 22.0 ) ) );
        diffuseColor.rgb = mix( fur * mix( 1.55, 2.4, uSleek ), bark, phBark );   // a coat in full sun is still a dark coat
        // a bark plate built as its own piece (aGlow below zero marks it): grooved along its length, lichen-pale in patches
        if ( vGlow < -0.5 ) { phBark = 1.0; phSeam = 0.0; float gr = phN( vec3( vRest.x * 150.0, vRest.y * 150.0, vRest.z * 26.0 ) ), bl = phN( vRest * 31.0 + 2.0 ); float fis = ( 1.0 - smoothstep( 0.0, 0.05, abs( phN( vRest * vec3( 85.0, 85.0, 30.0 ) + 5.0 ) - 0.5 ) ) ) + ( 1.0 - smoothstep( 0.0, 0.035, abs( phN( vRest * vec3( 210.0, 210.0, 60.0 ) + 9.0 ) - 0.5 ) ) ) * 0.6; diffuseColor.rgb = vColor.rgb * ( 0.5 + 1.2 * gr ) * ( 0.7 + 0.6 * bl ) * ( 1.0 - 0.72 * min( fis, 1.0 ) ) + vec3( 0.05, 0.055, 0.045 ) * smoothstep( 0.62, 0.8, phN( vRest * 60.0 ) ); }
      }` : skin === 'pale' ? /* glsl */ `
      {
        // pale heartwood is weathered silver, not straw: the bark texture gives its grain and none of its orange,
        // and long checks run with the grain, dark where the wood has opened
        float lum = dot( diffuseColor.rgb, vec3( 0.3333 ) );
        float chk = ( 1.0 - smoothstep( 0.0, 0.07, abs( phN( vec3( vRest.x * 54.0, vRest.y * 54.0, vRest.z * 6.0 ) ) - 0.5 ) ) ) * smoothstep( 0.35, 0.6, phN( vRest * 3.1 + 2.0 ) );
        diffuseColor.rgb = mix( vec3( lum ), diffuseColor.rgb, vGlow > 0.01 ? 1.0 : 0.3 ) * 2.3 * ( 0.8 + 0.4 * phDn ) * ( 0.82 + 0.36 * phN( vRest * vec3( 210.0, 60.0, 210.0 ) ) ) * ( 1.0 - 0.62 * chk * step( vGlow, 0.01 ) );
      }` : skin === 'bark' ? /* glsl */ `
      if ( vGlow < -0.5 ) {
        // a bough of needles, cut from the forest's own foliage (RigBuilder.frond)
        vec4 lf = texture2D( uBough, vLeafUv ); if ( lf.a < 0.4 ) discard;
        diffuseColor.rgb = lf.rgb * 2.3;
      } else {
        diffuseColor.rgb *= 2.3 * ( 0.8 + 0.4 * phDn ) * ( 0.82 + 0.36 * phN( vRest * vec3( 210.0, 60.0, 210.0 ) ) );
        // old bark is grey-brown and furrowed along the stem: dark in the furrow, pale and dry on the ridge
        { float fw = phN( vec3( vRest.x * 34.0, vRest.y * 4.5, vRest.z * 34.0 ) ) * 0.7 + phN( vec3( vRest.x * 90.0, vRest.y * 12.0, vRest.z * 90.0 ) ) * 0.3;
          float lum = dot( diffuseColor.rgb, vec3( 0.3333 ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( lum ) * vec3( 1.06, 1.0, 0.92 ), 0.68 ) * mix( 0.3, 1.25, smoothstep( 0.34, 0.6, fw ) ); }
        // moss in patches, thicker toward the ground
        float ms = smoothstep( 0.6, 0.74, phN( vRest * 2.2 + 4.0 ) * 0.62 + phN( vRest * 9.0 ) * 0.38 + 0.1 * ( 1.0 - clamp( vRest.y / max( uH, 0.5 ), 0.0, 1.0 ) ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.2, 0.36, 0.07 ) * ( 0.45 + 0.9 * phN( vRest * 55.0 ) ) * ( 0.7 + 0.6 * phN( vRest * 170.0 ) ), ms * 0.75 );
      }` : skin === 'bronze' ? /* glsl */ `
      {
        // Dwarf-made brass: beaten plate, each course lapping the one below with a row of rivets along the lap,
        // bright where hands and weather rub it and black-brown in the laps and the low places.
        float pl = vRest.y * 2.7 + 0.1 * phN( vRest * 1.7 ), pf = fract( pl );
        phLap = 1.0 - smoothstep( 0.0, 0.03, min( pf, 1.0 - pf ) );
        float rr = max( length( vRest.xz ), 0.08 ), ang = atan( vRest.x, vRest.z ) * 7.0;
        float rv = 1.0 - smoothstep( 0.009, 0.02, length( vec2( ( fract( ang ) - 0.5 ) * rr / 7.0, ( pf - 0.17 ) / 2.7 ) ) );
        float ham = phN( vRest * 62.0 ) * 0.6 + phN( vRest * 150.0 ) * 0.4;
        float grime = smoothstep( 0.42, 0.7, phN( vRest * 4.6 + 2.0 ) * 0.65 + phN( vRest * 15.0 ) * 0.35 + 0.25 * ( 1.0 - smoothstep( 0.0, 0.12, pf ) ) );
        float lm = dot( diffuseColor.rgb, vec3( 0.3333 ) ), lv = dot( vColor.rgb, vec3( 0.3333 ) );
        if ( vGlow < 0.01 ) {
          // the colour is brass whatever the part was painted: its paint gives only how dark it is
          vec3 want = mix( vec3( 1.56, 1.0, 0.4 ), vColor.rgb / max( lv, 0.004 ), 0.25 ) * lv;
          diffuseColor.rgb = want / max( vColor.rgb, vec3( 0.004 ) ) * 2.1 * ( 0.45 + 1.1 * lm ) * ( 0.72 + 0.56 * ham ) * mix( vec3( 1.0 ), vec3( 0.26, 0.2, 0.16 ), grime * 0.85 ) * ( 1.0 - 0.8 * phLap ) * ( 1.0 + 0.9 * rv );
        } else diffuseColor.rgb *= 2.3;
      }` : 'diffuseColor.rgb *= 2.3 * ( 0.8 + 0.4 * phDn ) * ( 0.82 + 0.36 * phN( vRest * vec3( 210.0, 60.0, 210.0 ) ) );'}`,
    fragmentEnd: /* glsl */ `
      {
        float vn = abs( phN( vRest * 5.5 + 3.1 ) - 0.5 ) + abs( phN( vRest * 13.0 ) - 0.5 ) * 0.35;
        float veins = ( 1.0 - smoothstep( 0.0, 0.05, vn ) ) * smoothstep( 0.35, 0.6, phN( vRest * 2.3 + 7.0 ) ) * uVein;
        ${skin === 'fur' ? 'veins = ( 1.0 - smoothstep( 0.0, 0.1, abs( phBark - 0.5 ) ) ) * 0.3 * uVein;' : skin === 'bark' ? '{ float sv = abs( phN( vec3( vRest.x * 8.0, vRest.y * 1.5, vRest.z * 8.0 ) + 3.1 ) - 0.5 ); veins = ( 1.0 - smoothstep( 0.0, 0.013, sv ) ) * smoothstep( 0.5, 0.72, phN( vRest * 1.2 + 7.0 ) ) * uVein * step( -0.5, vGlow ); }   // sap in long seams that run with the stems' : skin === 'bronze' ? 'veins = phLap * smoothstep( 0.6, 0.78, phN( vRest * 1.5 + 7.0 ) ) * 0.45 * uVein;   // the light inside leaks at a lap here and there, not in dashes all over' : ''}
        float pulse = 0.7 + 0.3 * sin( uTime * 2.2 + vRest.y * 3.0 + vRest.z * 2.0 );
        float edge = uDissolve > 0.0 ? ( 1.0 - smoothstep( 0.0, 0.12, phDn - ( uDissolve * 1.15 - 0.08 ) ) ) : 0.0;
        // (lit amber keeps its colour as it brightens: past the knee the glow would clip to cream, and a king's antlers were pale sticks)
        { float gl = veins * pulse * 2.6 * uGlowAmt + max( vGlow, 0.0 ) * 3.0 * uGlowAmt;
          ${skin === 'spirit' ? 'gl *= 0.22 + 0.95 * pow( abs( dot( normal, normalize( vViewPosition ) ) ), 2.5 );   // a ball of light is hot at its heart and thin at its edge, not a flat disc' : ''}
          vec3 gc = pow( uGlow, vec3( 1.0 + 0.3 * min( gl, 3.0 ) ) ) * gl; gc *= min( 1.0, 1.3 / max( gc.r, max( gc.g, max( gc.b, 0.001 ) ) ) );
          outgoingLight += gc + uGlow * edge * 9.0; }
        // black hair and black points on a groomed coat take no shine: a sunlit mane went pale as the coat
        ${skin === 'fur' ? '{ float dk = uSleek * ( 1.0 - smoothstep( 0.008, 0.02, dot( diffuseColor.rgb, vec3( 0.3333 ) ) ) ); outgoingLight = mix( outgoingLight, min( outgoingLight, diffuseColor.rgb * 6.0 + 0.003 ), dk ); }' : ''}
        float rim = pow( 1.0 - abs( dot( normal, normalize( vViewPosition ) ) ), 3.0 );
        outgoingLight += rim * vec3( 0.3, 0.34, 0.36 ) * ${skin === 'fur' ? '( 0.34 - 0.2 * phBark ) * ( 1.0 - 0.75 * uSleek )' : '0.22'};   // a breath of sky on the fuzz, never a plastic sheen
        // a hit: the lit body brightens and its edge catches a warm rim. (It was a flat add, which turned a big
        // boss into a white cut-out: the shading has to survive the flash for the blow to read as landing on a body.)
        { float fr = 1.0 - abs( dot( normalize( normal ), normalize( vViewPosition ) ) ); outgoingLight = outgoingLight * ( 1.0 + uFlash * 1.1 ) + vec3( 1.0, 0.5, 0.2 ) * uFlash * ( 0.012 + 0.14 * fr * fr ); }
      }`,
  });
  return { mat, u };
}

// ---------------------------------------------------------------------------------------------
export interface Pose {
  /** accumulated gait phase (radians) */ gait: number;
  /** 0..~1.5 speed relative to this creature's run speed */ pace: number;
  state: string; t: number; dur: number; atk: string;
  /** seconds since spawn, for idle motion */ time: number;
  hit: number; phase: number; aggro: boolean; dying: number;
  /** rigs that stand in the world themselves (people, `RigInst.world`): the enemy as the sim has it, read-only */ body?: PoseBody;
  /** the attack's own id (the kind is `atk`) */ atkId?: string;
  /** seconds since the last pose, and metres from the camera (for detail) */ dt?: number; camD?: number;
  /** where the one it fights stands (feet), when the view knows */ focus?: Vec3 | null;
}
/** What a person needs of an enemy to stand, aim and fall in the world (src/game/ai/types.ts Enemy fits it). */
export interface PoseBody {
  readonly id: number; readonly pos: Vec3; readonly yaw: number; readonly vel: Vec3; readonly scale: number;
  readonly attackTarget: Vec3; readonly lastHitDir: Vec3; readonly groundNormal: Vec3;
}
/** One skinned mesh posed from the sim (beasts, crawlers, the old bipeds, mounts): one draw. */
export interface SkinRig { mesh: THREE.SkinnedMesh; u: SkinUniforms; pose(p: Pose): void; height: number; radius: number; head: THREE.Bone; kind: string }
/** What the enemy view (src/world/creatures.ts) needs of a rig. */
export interface RigInst {
  /** the thing to add to the scene: one skinned mesh, or a person's group of meshes */ mesh: THREE.Object3D;
  u: SkinUniforms; pose(p: Pose): void; height: number; radius: number; head: THREE.Object3D; kind: string;
  /** frees its geometry and materials */ dispose(): void;
  /** true: the rig places itself from `Pose.body` (the view leaves its transform alone) */ world?: boolean;
  /** shadow casting on or off (default: the mesh's own flag) */ shadow?(on: boolean): void;
  /** share of the dying time the body takes to fall before the dissolve starts (default 0.45) */ settle?: number;
  /** where a gun's muzzle is in the world, if one is in its hands */ muzzle?(out: THREE.Vector3): boolean;
  /** where a burning thing in its hand is (a fire pot), if it holds one */ hot?(out: THREE.Vector3): boolean;
}
/** Which enemy a rig is for, beyond its archetype (people take their look from it). */
export interface RigFor { def?: string; rare?: boolean; elite?: boolean; seed?: number }

const S = Math.sin, C = Math.cos;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const hex = (h: number, k = 1): RGB => { const c = new THREE.Color(h); return [c.r * k, c.g * k, c.b * k]; };

export interface BipedSpec { h: number; shoulder: number; limb: number; torso: number; head: number; style: 'human' | 'automaton' | 'sentinel' | 'treant' | 'engine'; gun?: boolean; hood?: boolean; cloak?: boolean; hat?: boolean; beard?: boolean; ears?: boolean; pack?: boolean; eyes?: number; accent?: RGB; hair?: RGB; skin?: RGB }
export const BIPEDS: Record<string, BipedSpec> = {
  human: { h: 1.78, shoulder: 0.22, limb: 0.055, torso: 0.17, head: 0.11, style: 'human', gun: true, hood: true, cloak: true, eyes: 1, accent: [0.2, 0.045, 0.02] },
  automaton: { h: 1.5, shoulder: 0.3, limb: 0.085, torso: 0.26, head: 0.14, style: 'automaton', gun: true },
  sentinel: { h: 2.25, shoulder: 0.26, limb: 0.05, torso: 0.15, head: 0.1, style: 'sentinel' },
  treant: { h: 3.6, shoulder: 0.7, limb: 0.19, torso: 0.5, head: 0.3, style: 'treant' },
  engine: { h: 4.4, shoulder: 1.15, limb: 0.3, torso: 0.9, head: 0.42, style: 'engine' },
};
/** A dressed figure: long coat, shoulder mantle, boots, hood or hat. Colours are albedo / 2.3 (the cloth shader lifts them). */
function human(R: RigBuilder, s: BipedSpec, base: RGB, hip: number, sh: number): void {
  const T = s.torso, L = s.limb, Hd = s.head, H = s.h, armLen = H * 0.36;
  const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
  const coat = base, dark = mul(base, 0.5);
  const cloth: RGB = [0.036, 0.032, 0.03], leather: RGB = [0.07, 0.042, 0.024], boot: RGB = [0.02, 0.017, 0.015];
  const skinC: RGB = s.skin ?? [0.26, 0.17, 0.115], hair: RGB = s.hair ?? [0.035, 0.026, 0.018], acc = s.accent ?? leather;
  for (const sx of [-1, 1]) {
    const n = sx < 0 ? 'l' : 'r', lx = sx * T * 0.55, ax = sx * (s.shoulder + 0.03);
    R.limb(['l' + n + '0', 'l' + n + '1'], V(lx, 0.07, 0), [L * 1.8, L * 1.42, L * 1.1], { seg: 8, c: cloth });
    R.blob('l' + n + '1', V(lx, hip * 0.4, 0.012), V(lx, 0.05, 0), [[0, L * 1.5], [0.1, L * 1.58], [0.7, L * 1.25], [1, L * 1.32]], { seg: 8, c: boot });
    R.blob('l' + n + '1', V(lx, 0.06, -L * 1.2), V(lx, 0.042, L * 3.3), [[0, L * 1.0], [0.4, L * 1.32], [0.85, L * 1.12], [1, L * 0.5]], { seg: 6, sy: 0.62, c: boot });
    R.limb(['a' + n + '0', 'a' + n + '1'], V(ax, sh - armLen * 0.9, 0.02), [L * 1.4, L * 1.12, L * 0.95], { seg: 8, c: mul(coat, 0.82) });
    R.blob('a' + n + '1', V(ax, sh - armLen * 0.66, 0.02), V(ax, sh - armLen * 0.9, 0.02), [[0, L * 1.16], [1, L * 1.04]], { seg: 8, c: leather });
    R.blob('a' + n + '1', V(ax, sh - armLen * 0.9, 0.02), V(ax, sh - armLen * 1.09, 0.035), [[0, L * 0.85], [0.5, L * 0.98], [1, L * 0.5]], { seg: 6, sx: 0.72, c: boot });
  }
  // body: pelvis to collar, coat skirt, belt, strap, pouch
  R.limb(['root', 'spine', 'chest'], V(0, sh + 0.03, 0), [T * 1.0, T * 0.94, T * 1.14, T * 0.6], { sy: 0.68, seg: 10, c: coat, pre: [V(0, hip - 0.09, 0), T * 0.8] });
  const N = 14, y0 = hip + 0.05, y1 = hip * 0.58;
  const legBone = (p: THREE.Vector3) => (p.z > -0.03 && Math.abs(p.x) > 0.03 ? (p.x < 0 ? 'll0' : 'lr0') : 'root');
  const ringAt = (y: number, r: number, bound: boolean): [THREE.Vector3, string][] => { const o: [THREE.Vector3, string][] = []; for (let i = 0; i <= N; i++) { const a = (i / N) * 6.2832, w = 1 + (bound ? 0.07 * C(i * 3.1416) : 0); const p = V(S(a) * T * r * w, y, C(a) * T * r * 0.72 * w - (bound ? 0.01 : 0)); o.push([p, bound ? legBone(p) : 'root']); } return o; };
  R.sheet([ringAt(y0, 1.03, false), ringAt((y0 + y1) / 2, 1.22, true), ringAt(y1, 1.42, true)], mul(coat, 0.88));
  R.blob('root', V(0, hip + 0.03, 0), V(0, hip + 0.1, 0), [[0, T * 1.07], [1, T * 1.03]], { sy: 0.71, seg: 10, c: leather });
  R.blob('root', V(0, hip + 0.065, T * 0.72), V(0, hip + 0.065, T * 0.79), [[0, 0.032], [1, 0.03]], { seg: 4, c: [0.2, 0.15, 0.06] });
  R.blob('root', V(-T * 1.0, hip + 0.03, 0.03), V(-T * 1.02, hip - 0.13, 0.03), [[0, 0.04], [0.2, 0.06], [1, 0.055]], { seg: 4, c: leather });
  R.panel([[V(-T * 0.8, sh - 0.03, T * 0.7), 'chest'], [V(-T * 0.5, sh - 0.02, T * 0.76), 'chest'], [V(T * 0.72, hip + 0.1, T * 0.8), 'root'], [V(T * 0.98, hip + 0.1, T * 0.66), 'root']], leather);
  // mantle over the shoulders
  R.blob('chest', V(0, sh - T * 1.0, -0.012), V(0, sh + 0.06, 0), [[0, s.shoulder * 1.24], [0.45, s.shoulder * 1.22], [0.8, s.shoulder * 0.82], [1, T * 0.45]], { sy: 0.66, seg: 10, c: dark });
  if (s.cloak) {
    const row = (y: number, rx: number, rz: number, back: number, bone: string): [THREE.Vector3, string][] => { const o: [THREE.Vector3, string][] = []; for (let i = 0; i <= 10; i++) { const a = Math.PI * (0.56 + (i / 10) * 0.88), w = 1 + 0.06 * C(i * 3.1416) * back; o.push([V(S(a) * rx * w, y, C(a) * rz * w - back * 0.05), bone]); } return o; };
    R.sheet([row(sh + 0.01, s.shoulder * 1.2, 0.2, 0, 'chest'), row(sh - T * 1.2, s.shoulder * 1.36, 0.25, 0.4, 'chest'), row(hip + 0.02, 0.36, 0.3, 0.8, 'root'), row(hip * 0.5, 0.42, 0.36, 1, 'root')], dark);
  }
  if (s.pack) R.blob('chest', V(-T * 0.95, sh - T * 1.35, -T * 0.98), V(T * 0.95, sh - T * 1.35, -T * 0.98), [[0, 0.06], [0.08, 0.085], [0.92, 0.085], [1, 0.06]], { seg: 7, c: leather });
  // head
  R.blob('chest', V(0, sh, 0), V(0, sh + Hd * 0.6, 0.01), [[0, Hd * 0.5], [1, Hd * 0.42]], { seg: 6, c: skinC });
  R.blob('head', V(0, sh + Hd * 0.35, 0.012), V(0, sh + Hd * 2.3, 0), [[0, Hd * 0.5], [0.22, Hd * 0.82], [0.55, Hd * 0.95], [0.82, Hd * 0.78], [1, Hd * 0.2]], { seg: 10, sx: 0.86, c: skinC });
  R.blob('head', V(0, sh + Hd * 1.3, Hd * 0.84), V(0, sh + Hd * 1.1, Hd * 1.07), [[0, Hd * 0.09], [1, Hd * 0.13]], { seg: 4, c: skinC });
  for (const sx of [-1, 1]) R.blob('head', V(sx * Hd * 0.33, sh + Hd * 1.46, Hd * 0.78), V(sx * Hd * 0.33, sh + Hd * 1.46, Hd * 0.9), [[0, Hd * 0.1], [1, Hd * 0.055]], { seg: 5, c: s.eyes ? [0.5, 0.2, 0.05] : [0.015, 0.015, 0.015], g: s.eyes ?? 0 });
  if (s.hood) {
    R.blob('head', V(0, sh - Hd * 0.1, -Hd * 0.5), V(0, sh + Hd * 2.64, -Hd * 0.5), [[0, Hd * 1.36], [0.3, Hd * 1.2], [0.62, Hd * 1.25], [0.86, Hd * 0.95], [1, Hd * 0.2]], { seg: 10, c: dark });
    R.blob('head', V(0, sh + Hd * 1.92, Hd * 0.2), V(0, sh + Hd * 2.24, -Hd * 0.12), [[0, Hd * 0.98], [1, Hd * 0.86]], { seg: 10, c: mul(dark, 0.8) });
    if (s.accent) R.blob('head', V(0, sh + Hd * 0.42, Hd * 0.15), V(0, sh + Hd * 1.2, Hd * 0.13), [[0, Hd * 0.74], [0.5, Hd * 0.93], [1, Hd * 0.87]], { seg: 10, sx: 0.9, c: acc });
  } else {
    R.blob('head', V(0, sh + Hd * 1.2, -Hd * 0.2), V(0, sh + Hd * 2.42, -Hd * 0.07), [[0, Hd * 0.82], [0.5, Hd * 0.98], [0.85, Hd * 0.76], [1, Hd * 0.2]], { seg: 10, sx: 0.9, c: hair });
    if (s.accent) R.blob('chest', V(0, sh - 0.01, 0.01), V(0, sh + Hd * 0.5, 0.012), [[0, Hd * 0.74], [1, Hd * 0.62]], { seg: 8, c: acc });
  }
  if (s.hat) {
    R.blob('head', V(0, sh + Hd * 2.02, 0), V(0, sh + Hd * 2.1, 0), [[0, Hd * 1.95], [1, Hd * 1.9]], { seg: 12, c: leather });
    R.blob('head', V(0, sh + Hd * 2.08, 0), V(0, sh + Hd * 2.8, -Hd * 0.05), [[0, Hd * 1.0], [0.8, Hd * 0.9], [1, Hd * 0.55]], { seg: 10, c: leather });
  }
  if (s.beard) R.blob('head', V(0, sh + Hd * 1.12, Hd * 0.5), V(0, sh - Hd * 0.5, Hd * 0.8), [[0, Hd * 0.82], [0.4, Hd * 0.74], [1, Hd * 0.14]], { seg: 8, sy: 0.7, c: hair });
  if (s.ears) for (const sx of [-1, 1]) R.panel([[V(sx * Hd * 0.78, sh + Hd * 1.3, 0), 'head'], [V(sx * Hd * 0.8, sh + Hd * 1.62, Hd * 0.1), 'head'], [V(sx * Hd * 1.25, sh + Hd * 2.15, -Hd * 0.35), 'head']], skinC);
}

/**
 * The hollowed treant: a fir that got up. Its bole is a core with six stems wound round it, all twisting one way;
 * each leg is a lesser bole whose stems leave it at the ground as roots; its arms are limbs with a knot for a
 * fist and twigs for fingers. A face is grown into the top of the bole (a scowling brow, a nose, lit sockets, a
 * gash of a mouth, a beard of rootlets and lichen), an iron band is grown into its neck, and it wears the top of
 * a fir: tiers of real boughs from the forest's foliage. (It was a tapered post under sixteen plain green cards.)
 */
function treant(R: RigBuilder, s: BipedSpec, base: RGB, hip: number, sh: number): void {
  const T = s.torso, L = s.limb, armLen = s.h * 0.44;
  const m = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
  const dark = m(base, 0.5), deep = m(base, 0.16), needle: RGB = [0.3, 0.38, 0.24], lichen: RGB = [0.24, 0.27, 0.2];
  let sd = 5; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const ys = hip + (sh - hip) * 0.45, yc = sh - T * 0.3;
  /** the bones a point of the bole hangs from, by its height */
  const tb = (y: number): Bind => {
    if (y < hip) return 'root';
    if (y < ys) return ['root', 'spine', clamp01(((y - hip) / (ys - hip) - 0.5) * 2) * 0.5];
    if (y < yc) { const t = (y - ys) / (yc - ys); return t < 0.3 ? ['spine', 'root', 0.5 * (1 - t / 0.3)] : ['spine', 'chest', clamp01((t - 0.6) / 0.4) * 0.5]; }
    const t = (y - yc) / 0.3; return t < 1 ? ['chest', 'spine', 0.5 * (1 - t)] : 'chest';
  };
  // ---- the bole and the stems wound round it
  R.limb(['root', 'spine', 'chest'], V(0, sh + 0.25, 0), [T * 0.74, T * 0.78, T * 0.82, T * 0.7], { seg: 12, sy: 0.94, c: dark, pre: [V(0, hip - 0.42, 0), T * 0.5] });
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * 6.283 + rnd() * 0.5, tw = 1.5 + rnd() * 0.6, y0 = hip - 0.34 - rnd() * 0.15, y1 = sh + 0.1 + rnd() * 0.3, r0 = 0.15 + rnd() * 0.06, shade = 0.72 + rnd() * 0.4;
    const path: [THREE.Vector3, number, Bind][] = [];
    for (let j = 0; j <= 12; j++) {
      const t = j / 12, y = y0 + (y1 - y0) * t, a = a0 + tw * t, rr = T * (0.8 + 0.1 * S(t * 7 + i * 2.1)) * (t > 0.85 ? 1 - (t - 0.85) * 1.6 : 1) * (t < 0.12 ? 0.7 + t * 2.5 : 1);
      path.push([V(S(a) * rr, y, C(a) * rr * 0.94), r0 * (0.85 + 0.3 * S(t * 3.14)) * (j === 0 || j === 12 ? 0.5 : 1), tb(y)]);
    }
    R.strand(path, { seg: 7, c: m(base, shade) });
  }
  // the hollowing: an amber-lit cavity eaten into the chest, seen between the stems
  R.blob('chest', V(0, sh - T * 0.95, T * 0.5), V(0, sh - T * 0.95, T * 0.86), [[0, T * 0.5], [1, T * 0.3]], { seg: 8, sy: 1.7, g: 1, c: [0.12, 0.05, 0.01] });
  // an iron band grown into the neck
  R.blob('chest', V(0, sh - 0.02, 0), V(0, sh + 0.13, 0), [[0, T * 1.13], [0.15, T * 1.17], [0.85, T * 1.17], [1, T * 1.13]], { seg: 14, sy: 0.96, c: [0.07, 0.065, 0.06] });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + 0.3; R.blob('chest', V(S(a) * T * 1.15, sh + 0.055, C(a) * T * 1.1), V(S(a) * T * 1.22, sh + 0.055, C(a) * T * 1.17), [[0, 0.035], [1, 0.03]], { seg: 5, c: [0.05, 0.045, 0.04] }); }
  for (const sx of [-1, 1]) {
    const n = sx < 0 ? 'l' : 'r';
    // ---- a leg: a lesser bole, and stems that leave it at the ground as roots
    const lx = sx * T * 0.55, l0 = 'l' + n + '0', l1 = 'l' + n + '1', kn = hip * 0.5;
    R.limb([l0, l1], V(lx, 0.04, 0.02), [L * 1.7, L * 1.4, L * 1.75], { seg: 9, c: dark });
    const lb = (y: number): Bind => y > hip ? 'root' : y > kn ? [l0, l1, clamp01((1 - (y - kn) / (hip - kn) - 0.5) * 2) * 0.5] : [l1, l0, 0.5 * clamp01(1 - (kn - y) / 0.3)];
    for (let i = 0; i < 4; i++) {
      const a0 = (i / 4) * 6.283 + 0.6 + sx * 0.4, tw = sx * (0.9 + rnd() * 0.4), r0 = 0.11 + rnd() * 0.04, reach = 0.5 + rnd() * 0.35, a1 = a0 + tw;
      const path: [THREE.Vector3, number, Bind][] = [];
      for (let j = 0; j <= 9; j++) { const t = j / 9, y = (hip + 0.2) * (1 - t) + 0.12 * t, a = a0 + tw * t, rr = L * (1.42 + 0.5 * t * t); path.push([V(lx + S(a) * rr, y, 0.02 + C(a) * rr), r0 * (j === 0 ? 0.5 : 1), lb(y)]); }
      path.push([V(lx + S(a1) * (L * 2 + reach * 0.5), 0.08, 0.02 + C(a1) * (L * 2 + reach * 0.5)), r0 * 0.85, l1]);
      path.push([V(lx + S(a1) * (L * 2 + reach), 0.0, 0.02 + C(a1) * (L * 2 + reach)), r0 * 0.3, l1]);
      R.strand(path, { seg: 6, c: m(base, 0.5 + rnd() * 0.3) });
    }
    // ---- an arm: a burl for a shoulder, a limb with creeper round it, a knot for a fist, twigs for fingers
    const a0n = 'a' + n + '0', a1n = 'a' + n + '1', ax = sx * (s.shoulder + 0.03), ye = sh - armLen * 0.5, yh = sh - armLen;
    R.blob('chest', V(sx * s.shoulder * 0.5, sh - 0.2, 0), V(sx * (s.shoulder + 0.14), sh + 0.02, 0), [[0, 0.26], [0.6, 0.29], [1, 0.17]], { seg: 8, c: dark });
    R.limb([a0n, a1n], V(ax, yh, 0.02), [L * 1.05, L * 0.8, L * 0.95], { seg: 8, c: dark });
    const ab = (y: number): Bind => y > ye ? [a0n, a1n, clamp01((1 - (y - ye) / (sh - ye) - 0.5) * 2) * 0.5] : [a1n, a0n, 0.5 * clamp01(1 - (ye - y) / 0.25)];
    for (let i = 0; i < 3; i++) {
      const a0 = i * 2.09 + rnd(), tw = sx * (1.6 + rnd() * 0.8), path: [THREE.Vector3, number, Bind][] = [];
      for (let j = 0; j <= 8; j++) { const t = j / 8, y = sh - 0.05 - (armLen - 0.1) * t, a = a0 + tw * t, rr = L * (0.95 - 0.16 * S(t * 3.14)); path.push([V(ax + S(a) * rr, y, 0.02 + C(a) * rr), (0.06 + 0.018 * S(t * 5 + i)) * (j === 0 || j === 8 ? 0.5 : 1), ab(y)]); }
      R.strand(path, { seg: 5, c: m(base, 0.55 + rnd() * 0.35) });
    }
    R.blob(a1n, V(ax, yh + 0.22, 0.02), V(ax, yh - 0.14, 0.06), [[0, L * 0.95], [0.5, L * 1.45], [1, L * 0.85]], { seg: 8, c: m(base, 0.62) });
    for (let k = 0; k < 4; k++) {
      const f = (k - 1.5) * 0.13;
      R.strand([[V(ax + f * 0.6, yh - 0.02, 0.07), 0.085, a1n], [V(ax + f * 1.5 + sx * 0.04, yh - 0.36 - rnd() * 0.1, 0.22 + rnd() * 0.08), 0.06, a1n], [V(ax + f * 1.7 + sx * 0.02, yh - 0.64 - rnd() * 0.14, 0.13 + rnd() * 0.1), 0.016, a1n]], { seg: 5, c: dark });
    }
    R.strand([[V(ax - sx * 0.1, yh + 0.05, 0.13), 0.075, a1n], [V(ax - sx * 0.27, yh - 0.2, 0.27), 0.05, a1n], [V(ax - sx * 0.25, yh - 0.42, 0.22), 0.015, a1n]], { seg: 5, c: dark });
    // lichen hangs from the forearm
    for (let k = 0; k < 2; k++) R.hang(a1n, V(ax - 0.22, ye - 0.1 - k * 0.35, 0.02 + (k ? -0.08 : 0.1)), V(1, 0, k ? 0.25 : -0.2).normalize(), 0.5, 0.42 + rnd() * 0.2, k ? CELL.drapeB : CELL.drapeA, lichen);
    // broken boughs stand on the shoulder; one still carries green
    const b1 = V(sx * s.shoulder * (1.3 + rnd() * 0.3), sh + 0.6 + rnd() * 0.35, -0.3);
    R.strand([[V(sx * s.shoulder * 0.8, sh, -0.08), 0.17, 'chest'], [V(sx * s.shoulder * 1.02, sh + 0.34, -0.2), 0.11, 'chest'], [b1, 0.055, 'chest']], { seg: 6, c: dark });
    R.strand([[V(sx * s.shoulder * 0.45, sh + 0.1, -0.22), 0.12, 'chest'], [V(sx * s.shoulder * 0.62, sh + 0.75 + rnd() * 0.3, -0.5), 0.03, 'chest']], { seg: 5, c: dark });
    for (let k = 0; k < 3; k++) { const a = sx * (0.6 + k * 0.9) + rnd() * 0.4, d = V(S(a), 0.25 - k * 0.2, C(a) * 0.7 - 0.3).normalize(); R.frond('chest', b1.clone().addScaledVector(d, -0.08), d, V(d.z, 0, -d.x).normalize(), 0.62, 0.5, CELL.spruce, needle, { bend: 0.25 }); }
  }
  // ---- the face, grown into the top of the bole
  const yb = sh + 0.72, fz = 0.4;
  R.blob('head', V(0, sh + 0.04, 0.03), V(0, sh + 1.04, 0), [[0, 0.44], [0.3, 0.47], [0.72, 0.45], [1, 0.36]], { seg: 14, c: m(base, 0.72) });
  for (const sx of [-1, 1]) {
    // a brow that scowls, a deep socket under it with a lit eye, a cheek
    R.strand([[V(sx * 0.42, yb + 0.1, 0.16), 0.07, 'head'], [V(sx * 0.27, yb + 0.05, fz + 0.03), 0.1, 'head'], [V(sx * 0.03, yb - 0.08, fz + 0.12), 0.085, 'head']], { seg: 6, c: m(base, 0.55) });
    R.blob('head', V(sx * 0.17, yb - 0.14, fz - 0.02), V(sx * 0.17, yb - 0.15, fz + 0.07), [[0, 0.1], [1, 0.085]], { seg: 8, sy: 0.8, c: deep });
    R.blob('head', V(sx * 0.17, yb - 0.15, fz + 0.04), V(sx * 0.17, yb - 0.15, fz + 0.095), [[0, 0.045], [0.6, 0.04], [1, 0.02]], { seg: 10, g: 1, c: [0.12, 0.06, 0.015] });
    R.blob('head', V(sx * 0.24, yb - 0.44, fz - 0.16), V(sx * 0.27, yb - 0.3, fz + 0.02), [[0, 0.1], [0.6, 0.15], [1, 0.08]], { seg: 7, c: m(base, 0.66) });
  }
  R.blob('head', V(0, yb - 0.04, fz + 0.08), V(0, yb - 0.44, fz + 0.2), [[0, 0.06], [0.75, 0.105], [1, 0.06]], { seg: 7, sx: 0.8, c: m(base, 0.6) });
  R.strand([[V(-0.2, yb - 0.6, fz - 0.03), 0.03, 'head'], [V(-0.08, yb - 0.56, fz + 0.05), 0.055, 'head'], [V(0.08, yb - 0.56, fz + 0.05), 0.055, 'head'], [V(0.2, yb - 0.6, fz - 0.03), 0.03, 'head']], { seg: 6, sy: 0.7, c: deep });
  // a beard of rootlets and lichen
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 0.075 + (rnd() - 0.5) * 0.03, l = 0.34 + rnd() * 0.42 - Math.abs(i - 3) * 0.05, z0 = fz + 0.03 - Math.abs(i - 3) * 0.03;
    R.strand([[V(x, yb - 0.66, z0 - 0.04), 0.05, 'head'], [V(x * 1.2, yb - 0.66 - l * 0.5, z0 + 0.1), 0.036, 'head'], [V(x * 1.3 + (rnd() - 0.5) * 0.08, yb - 0.66 - l, z0 + 0.07), 0.01, 'head']], { seg: 5, c: m(base, 0.45 + rnd() * 0.3) });
  }
  R.hang('head', V(-0.3, yb - 0.66, fz + 0.01), V(1, 0, 0.12).normalize(), 0.3, 0.5, CELL.drapeA, lichen);
  R.hang('head', V(0.02, yb - 0.66, fz + 0.03), V(1, 0, -0.14).normalize(), 0.3, 0.46, CELL.drapeB, lichen);
  // ---- the crown: the top of a fir, tier on tier of boughs
  const top = sh + 0.98, up = V(0, 1, 0);
  R.blob('head', V(0, top - 0.12, 0), V(0, top + 1.8, -0.03), [[0, 0.36], [0.25, 0.2], [0.8, 0.08], [1, 0.025]], { seg: 8, c: dark });
  for (let tier = 0; tier < 6; tier++) {
    const u = tier / 5, y = top + 0.12 + u * 1.4, nb = 8 - tier, len = 1.2 - 0.68 * u, shade = 0.62 + 0.38 * u;
    for (let b = 0; b < nb; b++) {
      const a = (b / nb) * 6.283 + tier * 0.7 + rnd() * 0.3, fore = Math.max(0, C(a)), l = len * (0.85 + rnd() * 0.3) * (tier < 2 ? 1 - 0.45 * fore : 1), droop = -0.3 + 0.14 * u + (tier < 2 ? 0.34 * fore : 0);   // the boughs over the face are short and lift: it looks out from under them
      const dir = V(S(a), droop, C(a)).normalize(), side = V(C(a), 0, -S(a)), p0 = V(S(a) * 0.1, y, C(a) * 0.1), nrm = V(S(a) * 0.5, 1, C(a) * 0.5).normalize(), tint = m(needle, shade * (0.9 + rnd() * 0.2));
      R.strand([[p0.clone().add(V(0, -0.05, 0)), 0.05, 'head'], [p0.clone().addScaledVector(dir, l * 0.4).add(V(0, -0.07, 0)), 0.03, 'head'], [p0.clone().addScaledVector(dir, l * 0.7).add(V(0, -l * 0.1, 0)), 0.012, 'head']], { seg: 4, c: m(base, 0.2) });
      R.frond('head', p0.clone().addScaledVector(dir, 0.08), dir, side, l, l * 0.78, CELL.spruce, tint, { bend: 0.22, nrm });
      for (const sg of [-1, 1]) {
        const a2 = a + sg * 0.55, d2 = V(S(a2), droop - 0.06, C(a2)).normalize();
        R.frond('head', p0.clone().addScaledVector(dir, l * 0.26).add(V(0, -0.03, 0)), d2, V(C(a2), 0, -S(a2)), l * 0.7, l * 0.55, CELL.spruce, m(tint, 0.9), { bend: 0.25, nrm });
      }
    }
  }
  for (let i = 0; i < 3; i++) { const a = i * 2.09 + 0.4; R.frond('head', V(0, top + 1.42, 0), V(S(a) * 0.22, 1, C(a) * 0.22).normalize(), V(C(a), 0, -S(a)), 0.72, 0.5, CELL.spruce, needle, { bend: 0, nrm: up }); }
}

export function buildBiped(s: BipedSpec, base: RGB, skin: Skin): SkinRig {
  const R = new RigBuilder(); R.color = base;
  const dark: RGB = [base[0] * 0.5, base[1] * 0.5, base[2] * 0.5], light: RGB = [Math.min(1, base[0] * 1.4), Math.min(1, base[1] * 1.4), Math.min(1, base[2] * 1.3)];
  const H = s.h, hip = H * 0.52, sh = H * 0.82, boxy = s.style === 'automaton' || s.style === 'engine';
  const seg = boxy ? 4 : 8, hum = s.style === 'human', plain = !hum && !boxy && s.style !== 'treant';
  R.bone('root', null, 0, hip, 0); R.bone('spine', 'root', 0, hip + (sh - hip) * 0.45, 0); R.bone('chest', 'spine', 0, sh - s.torso * 0.3, 0); R.bone('head', 'chest', 0, sh + s.head * 0.9, 0);
  for (const sx of [-1, 1]) {
    const n = sx < 0 ? 'l' : 'r';
    const armLen = H * (s.style === 'treant' || s.style === 'engine' ? 0.44 : 0.36);
    R.bone('a' + n + '0', 'chest', sx * s.shoulder, sh, 0); R.bone('a' + n + '1', 'a' + n + '0', sx * (s.shoulder + 0.02), sh - armLen * 0.5, 0);
    if (plain) R.limb(['a' + n + '0', 'a' + n + '1'], V(sx * (s.shoulder + 0.03), sh - armLen, 0.02), [s.limb * 1.25, s.limb, s.limb * (s.style === 'treant' ? 1.6 : boxy ? 1.3 : 0.8)], { seg, c: s.style === 'human' ? base : dark });
    R.bone('l' + n + '0', 'root', sx * s.torso * 0.55, hip, 0); R.bone('l' + n + '1', 'l' + n + '0', sx * s.torso * 0.55, hip * 0.5, 0.02);
    if (plain) R.limb(['l' + n + '0', 'l' + n + '1'], V(sx * s.torso * 0.55, 0.02, 0), [s.limb * 1.6, s.limb * 1.2, s.limb * (boxy || s.style === 'treant' ? 1.7 : 1.0)], { seg, c: dark });
    if (plain) R.blob('l' + n + '1', V(sx * s.torso * 0.55, 0.06, -s.limb), V(sx * s.torso * 0.55, 0.04, s.limb * 2.6), [[0, s.limb * 0.9], [0.5, s.limb * 1.2], [1, s.limb * 0.7]], { seg: boxy ? 4 : 6, sy: 0.6, c: dark });
  }
  // torso
  if (hum) {
    human(R, s, base, hip, sh);
  } else if (s.style === 'treant') {
    treant(R, s, base, hip, sh);
  } else if (s.style === 'sentinel') {
    R.limb(['root', 'spine', 'chest'], V(0, sh + 0.04, 0), [s.torso * 0.7, s.torso * 0.6, s.torso * 1.1, s.torso * 0.5], { sy: 0.7, seg: 8 });
    R.blob('head', V(0, sh, 0), V(0, sh + s.head * 2.6, 0.02), [[0, s.head * 0.6], [0.4, s.head], [0.8, s.head * 0.8], [1, s.head * 0.2]], { seg: 8, c: light });
    R.blob('head', V(0, sh + s.head * 1.2, s.head * 0.7), V(0, sh + s.head * 1.25, s.head * 0.98), [[0, 0.05], [1, 0.03]], { g: 1, seg: 6, sx: 2.2, c: [0.02, 0.06, 0.06] });
    for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.28; R.panel([[V(S(a) * 0.05, sh + s.head * 2.2, C(a) * 0.05), 'head'], [V(S(a + 0.5) * 0.05, sh + s.head * 2.2, C(a + 0.5) * 0.05), 'head'], [V(S(a) * 0.4, sh + s.head * 3.4, C(a) * 0.4), 'head']], [0.25, 0.5, 0.3], 0.1); }
    for (const sx of [-1, 1]) R.blob('a' + (sx < 0 ? 'l' : 'r') + '1', V(sx * (s.shoulder + 0.03), sh - H * 0.36, 0.02), V(sx * (s.shoulder + 0.03), sh - H * 0.36 - 0.65, 0.3), [[0, 0.04], [0.7, 0.03], [1, 0.004]], { seg: 5, c: light, g: 0.3 });
  } else {
    // automaton / engine: a dwarven machine. A riveted boiler for a body with a furnace door in the chest, a helm
    // with a lit visor, pauldrons, arms and legs of sleeves on piston rods with ball joints, plated feet.
    const T = s.torso, L = s.limb, hd = s.head, big = s.style === 'engine';
    const brass: RGB = [0.5, 0.33, 0.1], steel: RGB = [0.2, 0.2, 0.21], soot: RGB = [0.015, 0.013, 0.012], ember: RGB = [0.1, 0.05, 0.02];
    const ySp = hip + (sh - hip) * 0.45, yCh = sh - T * 0.3;
    const ball = (bone: string, c0: THREE.Vector3, r: number, c: RGB): void => R.blob(bone, c0.clone().add(V(0, r, 0)), c0.clone().add(V(0, -r, 0)), [[0, r * 0.3], [0.15, r * 0.72], [0.5, r], [0.85, r * 0.72], [1, r * 0.3]], { seg: 8, c });
    R.limb(['root', 'spine', 'chest'], V(0, sh + T * 0.3, 0), [T * 0.85, T * 1.05, T * 1.15, T * 0.7], { seg: 14 });
    // hoops round the boiler, each with its ring of rivets
    for (const [bone, y, r] of [['root', hip + T * 0.08, T * 0.87], ['spine', ySp, T * 1.05], ['chest', yCh, T * 1.15]] as [string, number, number][]) {
      R.blob(bone, V(0, y - T * 0.07, 0), V(0, y + T * 0.07, 0), [[0, r * 1.035], [1, r * 1.035]], { seg: 14, c: brass });
      for (let i = 0; i < 12; i++) { const an = ((i + 0.5) / 12) * Math.PI * 2, q = V(S(an) * r * 1.03, y, C(an) * r * 1.03); R.blob(bone, q, q.clone().add(V(S(an) * T * 0.035, 0, C(an) * T * 0.035)), [[0, T * 0.04], [0.6, T * 0.034], [1, T * 0.012]], { seg: 5, c: light }); }
    }
    R.blob('root', V(-T * 0.78, hip - T * 0.06, 0), V(T * 0.78, hip - T * 0.06, 0), [[0, L * 0.8], [0.1, L * 1.15], [0.9, L * 1.15], [1, L * 0.8]], { seg: 8, c: dark });   // the axle the legs hang on
    // the furnace door: a brass frame, the fire behind bars, hinges and a latch
    const fy = (ySp + yCh) / 2, fz = T * 1.08;
    R.blob('chest', V(0, fy, fz - T * 0.12), V(0, fy, fz + T * 0.07), [[0, T * 0.5], [1, T * 0.47]], { seg: 12, c: brass });
    R.blob('chest', V(0, fy, fz + T * 0.05), V(0, fy, fz + T * 0.085), [[0, T * 0.38], [1, T * 0.36]], { seg: 12, g: 1, c: ember });
    for (let i = -2; i <= 2; i++) { const hh = Math.sqrt(0.4 * 0.4 - 0.14 * 0.14 * i * i) * T; R.blob('chest', V(i * T * 0.14, fy - hh, fz + T * 0.1), V(i * T * 0.14, fy + hh, fz + T * 0.1), [[0, T * 0.03], [1, T * 0.03]], { seg: 5, c: soot }); }
    for (const dy of [-0.26, 0.26]) R.blob('chest', V(-T * 0.5, fy + dy * T - T * 0.09, fz - T * 0.02), V(-T * 0.5, fy + dy * T + T * 0.09, fz - T * 0.02), [[0, T * 0.06], [1, T * 0.06]], { seg: 6, c: light });
    R.blob('chest', V(T * 0.4, fy, fz + T * 0.05), V(T * 0.62, fy, fz - T * 0.04), [[0, T * 0.05], [1, T * 0.04]], { seg: 5, c: light });
    // a pressure gauge on the breast
    { const an = 0.78, nn = V(S(an), 0.3, C(an)).normalize(), q = V(S(an) * T * 0.98, yCh + T * 0.17, C(an) * T * 0.98);
      R.blob('chest', q, q.clone().addScaledVector(nn, T * 0.1), [[0, T * 0.16], [1, T * 0.15]], { seg: 10, c: brass });
      R.blob('chest', q.clone().addScaledVector(nn, T * 0.09), q.clone().addScaledVector(nn, T * 0.112), [[0, T * 0.12], [1, T * 0.115]], { seg: 10, c: [0.5, 0.47, 0.38] });
      const q2 = q.clone().addScaledVector(nn, T * 0.118); R.blob('chest', q2, q2.clone().add(V(-T * 0.05, T * 0.08, T * 0.02)), [[0, T * 0.014], [1, T * 0.006]], { seg: 4, c: soot }); }
    // a tank on the back, and for the small machine one stack
    R.blob('chest', V(0, ySp - T * 0.25, -T * 0.95), V(0, yCh + T * 0.3, -T * 1.0), [[0, T * 0.3], [0.15, T * 0.52], [0.85, T * 0.52], [1, T * 0.3]], { seg: 10, c: dark });
    if (!big) R.blob('chest', V(T * 0.3, yCh, -T * 1.3), V(T * 0.36, sh + T * 1.15, -T * 1.42), [[0, T * 0.16], [0.88, T * 0.14], [0.9, T * 0.2], [1, T * 0.2]], { seg: 8, c: soot });
    // the helm: a collar, a domed helmet with a rim, a lit visor under a brow, breather slats, bolts at the ears, a valve on the crown
    const hy = sh + T * 0.26, vy = hy + hd * 1.05;
    R.blob('chest', V(0, sh + T * 0.2, 0), V(0, sh + T * 0.36, 0), [[0, T * 0.78], [1, T * 0.6]], { seg: 14, c: brass });
    R.blob('head', V(0, hy, 0), V(0, hy + hd * 2.0, 0), [[0, hd * 0.8], [0.1, hd * 1.02], [0.55, hd * 1.02], [0.8, hd * 0.86], [0.95, hd * 0.5], [1, hd * 0.2]], { seg: 12, c: light });
    R.blob('head', V(0, hy + hd * 0.1, 0), V(0, hy + hd * 0.28, 0), [[0, hd * 1.08], [1, hd * 1.08]], { seg: 12, c: brass });
    R.blob('head', V(0, vy, hd * 0.8), V(0, vy, hd * 1.06), [[0, hd * 0.7], [1, hd * 0.6]], { seg: 10, sy: 0.3, g: 1, c: ember });
    R.blob('head', V(-hd * 0.85, vy + hd * 0.3, hd * 0.72), V(hd * 0.85, vy + hd * 0.3, hd * 0.72), [[0, hd * 0.12], [0.2, hd * 0.24], [0.8, hd * 0.24], [1, hd * 0.12]], { seg: 6, c: brass });
    for (let i = -2; i <= 2; i++) R.blob('head', V(i * hd * 0.2, vy - hd * 0.3, hd * (1.0 - 0.045 * i * i)), V(i * hd * 0.2, vy - hd * 0.75, hd * (0.98 - 0.045 * i * i)), [[0, hd * 0.06], [1, hd * 0.06]], { seg: 4, c: soot });
    for (const sx of [-1, 1]) R.blob('head', V(sx * hd * 0.95, vy, 0), V(sx * hd * 1.22, vy, 0), [[0, hd * 0.3], [0.7, hd * 0.26], [1, hd * 0.14]], { seg: 8, c: brass });
    R.blob('head', V(0, hy + hd * 1.9, 0), V(0, hy + hd * 2.3, 0), [[0, hd * 0.16], [0.6, hd * 0.16], [0.62, hd * 0.3], [1, hd * 0.3]], { seg: 8, c: brass });
    for (const sx of [-1, 1]) {
      const n = sx < 0 ? 'l' : 'r', armLen = H * (big ? 0.44 : 0.36);
      const S0 = V(sx * s.shoulder, sh, 0), E0 = V(sx * (s.shoulder + 0.02), sh - armLen * 0.5, 0), W0 = V(sx * (s.shoulder + 0.03), sh - armLen, 0.02);
      // pauldron with a brass rim
      R.blob('chest', V(sx * s.shoulder * 0.8, sh + L * 0.2, 0), V(sx * (s.shoulder + L * 1.5), sh + L * 0.1, 0), [[0, L * 1.3], [0.35, L * 1.62], [0.75, L * 1.45], [1, L * 0.6]], { seg: 10, c: light });
      R.blob('chest', V(sx * s.shoulder * 0.8, sh + L * 0.2, 0), V(sx * (s.shoulder * 0.8 + L * 0.3), sh + L * 0.2, 0), [[0, L * 1.5], [1, L * 1.5]], { seg: 10, c: brass });
      // upper arm: a piston rod in a sleeve; a ball at the elbow; a gauntlet with a cuff
      R.blob('a' + n + '0', S0, E0, [[0, L * 0.5], [1, L * 0.5]], { seg: 6, c: steel });
      R.blob('a' + n + '0', S0.clone().lerp(E0, 0.1), S0.clone().lerp(E0, 0.68), [[0, L * 0.95], [0.9, L * 0.95], [1, L * 0.7]], { seg: 8, c: dark });
      ball('a' + n + '1', E0, L * 0.9, brass);
      R.blob('a' + n + '1', E0.clone().lerp(W0, 0.12), W0, [[0, L * 0.7], [0.2, L * 1.2], [0.85, L * 1.35], [1, L * 1.2]], { seg: 8, c: dark });
      R.blob('a' + n + '1', E0.clone().lerp(W0, 0.76), E0.clone().lerp(W0, 0.92), [[0, L * 1.48], [1, L * 1.48]], { seg: 8, c: brass });
      // a hand of three hooked claws (the small machine's right arm ends in its rivet gun)
      if (!(s.gun && sx > 0)) for (let k = 0; k < 3; k++) {
        const an = k * 2.094 + 0.5, c0 = W0.clone().add(V(C(an) * L * 0.75, -L * 0.1, S(an) * L * 0.75)), mid = c0.clone().add(V(C(an) * L * 0.7, -L * 1.5, S(an) * L * 0.7)), tip = V(W0.x + C(an) * L * 0.25, W0.y - L * 2.9, W0.z + S(an) * L * 0.25);
        R.blob('a' + n + '1', c0, mid, [[0, L * 0.34], [1, L * 0.28]], { seg: 5, c: steel }); R.blob('a' + n + '1', mid, tip, [[0, L * 0.28], [1, L * 0.06]], { seg: 5, c: steel });
      }
      // legs: a ball at the hip, a thigh sleeve with a piston behind it, a ball and a cap at the knee, a heavy shin, a plated foot
      const lx = sx * T * 0.55, HP = V(lx, hip, 0), KN = V(lx, hip * 0.5, 0.02), AN = V(lx, L * 1.2, 0);
      ball('l' + n + '0', HP, L * 1.35, brass);
      R.blob('l' + n + '0', HP.clone().lerp(KN, 0.1), KN.clone().lerp(HP, 0.08), [[0, L * 1.1], [0.15, L * 1.45], [0.8, L * 1.25], [1, L * 0.95]], { seg: 8, c: dark });
      R.blob('l' + n + '0', HP.clone().add(V(0, 0, -L * 1.3)), KN.clone().add(V(0, L * 0.5, -L * 1.1)), [[0, L * 0.3], [1, L * 0.3]], { seg: 5, c: steel });
      ball('l' + n + '1', KN, L * 1.2, brass);
      R.blob('l' + n + '1', KN.clone().add(V(0, 0, L * 0.9)), KN.clone().add(V(0, 0, L * 1.4)), [[0, L * 1.0], [0.6, L * 0.9], [1, L * 0.5]], { seg: 8, c: light });
      R.blob('l' + n + '1', KN.clone().lerp(AN, 0.14), AN, [[0, L * 0.9], [0.2, L * 1.4], [0.75, L * 1.6], [1, L * 1.3]], { seg: 8, c: dark });
      R.blob('l' + n + '1', KN.clone().lerp(AN, 0.66), KN.clone().lerp(AN, 0.8), [[0, L * 1.68], [1, L * 1.7]], { seg: 8, c: brass });
      R.blob('l' + n + '1', V(lx, L * 0.78, -L * 1.5), V(lx, L * 0.62, L * 3.0), [[0, L * 0.9], [0.15, L * 1.4], [0.7, L * 1.5], [1, L * 1.1]], { seg: 8, sy: 0.55, c: dark });
      R.blob('l' + n + '1', V(lx, L * 0.62, L * 2.1), V(lx, L * 0.56, L * 3.15), [[0, L * 1.54], [0.6, L * 1.46], [1, L * 0.9]], { seg: 8, sy: 0.55, c: brass });
    }
    if (s.style === 'engine') { for (const sx of [-1, 1]) R.blob('chest', V(sx * s.torso * 0.5, sh + s.torso * 0.2, -s.torso * 0.6), V(sx * s.torso * 0.6, sh + s.torso * 1.5, -s.torso * 0.9), [[0, 0.22], [0.9, 0.18], [1, 0.24]], { seg: 6, c: dark }); }
  }
  if (s.gun && hum) {
    // long gun: stock, receiver, barrel
    const hx = s.shoulder + 0.03, hy = sh - H * 0.36;
    R.blob('ar1', V(hx, hy - 0.02, -0.34), V(hx, hy + 0.035, -0.02), [[0, 0.03], [0.15, 0.04], [1, 0.028]], { seg: 5, sx: 0.55, c: [0.07, 0.04, 0.02] });
    R.blob('ar1', V(hx, hy + 0.035, -0.04), V(hx, hy + 0.05, 0.3), [[0, 0.03], [0.85, 0.028], [1, 0.02]], { seg: 5, sx: 0.6, c: [0.02, 0.02, 0.022] });
    R.blob('ar1', V(hx, hy + 0.058, 0.28), V(hx, hy + 0.066, 0.86), [[0, 0.014], [1, 0.012]], { seg: 5, c: [0.015, 0.015, 0.018] });
    R.blob('ar1', V(hx, hy + 0.03, 0.26), V(hx, hy + 0.036, 0.6), [[0, 0.024], [1, 0.02]], { seg: 5, sx: 0.7, c: [0.07, 0.04, 0.02] });
  } else if (s.gun) {
    const hx = s.shoulder + 0.03, hy = sh - H * 0.36;
    R.blob('ar1', V(hx, hy + 0.03, -0.16), V(hx, hy + 0.05, 0.3), [[0, 0.05], [0.1, 0.085], [0.9, 0.08], [1, 0.05]], { seg: 6, c: [0.05, 0.045, 0.04] });
    R.blob('ar1', V(hx - 0.075, hy - 0.05, 0.06), V(hx + 0.075, hy - 0.05, 0.06), [[0, 0.05], [0.12, 0.08], [0.88, 0.08], [1, 0.05]], { seg: 8, c: [0.5, 0.33, 0.1] });
    R.blob('ar1', V(hx, hy + 0.05, 0.28), V(hx, hy + 0.06, 0.74), [[0, 0.036], [0.9, 0.03], [0.91, 0.046], [1, 0.044]], { seg: 7, c: [0.09, 0.09, 0.1] });
  }
  const { mat, u } = skinMaterial(skin);
  const mesh = R.build(mat); const B = R.by;
  const heavy = s.style === 'treant' || s.style === 'engine';
  return {
    mesh, u, height: H * 1.05, radius: s.shoulder * 1.4, head: B.head, kind: 'biped',
    pose(p) {
      const g = p.gait, amp = Math.min(1.2, p.pace * 1.5 + (p.pace > 0.02 ? 0.25 : 0));
      const k = p.dur > 0 ? clamp01(p.t / p.dur) : clamp01(p.t * 2);
      let lean = 0.04 + amp * 0.1, armL = 0, armR = 0, foreL = 0.2, foreR = 0.2, rise = 0, twist = 0, roll = 0, headP = 0, sideL = 0.08, sideR = -0.08;
      const aim = s.gun && p.aggro;
      if (aim) { armR = -1.25; foreR = -0.25; armL = -1.05; foreL = -0.7; sideL = 0.3; twist = -0.25; }
      const ranged = p.atk === 'shot' || p.atk === 'burst' || p.atk === 'lob' || p.atk === 'beam';
      if (p.state === 'windup') {
        if (ranged) { armR = -1.5; foreR = 0; armL = -1.3; foreL = -0.45; sideL = 0.35; twist = -0.3; lean = 0.02; }
        else if (p.atk === 'slam' || p.atk === 'nova') { const e = ease(k); armL = armR = -2.9 * e; foreL = foreR = -0.4 * e; lean = -0.25 * e; rise = 0.04 * e * s.h; }
        else { const e = ease(k * 1.4); armR = -2.4 * e; foreR = -0.9 * e; twist = 0.5 * e; lean = -0.1 * e; }
      } else if (p.state === 'attack') {
        if (ranged) { armR = -1.5 + S(Math.min(1, k * 4) * Math.PI) * 0.25; foreR = 0; armL = -1.3; foreL = -0.45; sideL = 0.35; twist = -0.3; lean = -0.03; }
        else if (p.atk === 'slam' || p.atk === 'nova') { const e = ease(k * 3.5); armL = armR = -2.9 + 2.5 * e; foreL = foreR = -0.4; lean = -0.25 + 0.75 * e; rise = -0.08 * e * s.h; }
        else { const e = ease(k * 3); armR = -2.4 + 2.6 * e; foreR = -0.9 + 0.7 * e; twist = 0.5 - 1.1 * e; lean = 0.3 * e; }
      } else if (p.state === 'stagger') { const e = S(k * Math.PI); lean = -0.4 * e; armL = armR = -0.6 * e; sideL = 0.7 * e; sideR = -0.7 * e; headP = -0.4 * e; }
      else if (p.state === 'recover' && (p.atk === 'slam' || p.atk === 'nova')) { lean = 0.5 * (1 - ease(k)); armL = armR = -0.4 * (1 - k); }
      if (p.dying > 0) { const d = ease(p.dying * 1.5); lean = lean * (1 - d) - 1.45 * d; rise = -hip * 0.72 * d; armL = armR = -0.5 * d; sideL = 0.9 * d; sideR = -0.9 * d; }
      const bob = Math.abs(C(g)) * (heavy ? 0.03 : 0.02) * amp * s.h;
      B.root.position.set(0, hip + rise + bob - (heavy ? 0 : amp * 0.02), 0);
      B.root.rotation.set(lean * 0.5, twist * 0.4 + S(g) * 0.08 * amp, roll + (heavy ? S(g) * 0.06 * amp : 0));
      B.spine.rotation.set(lean * 0.5 + S(p.time * 1.7) * 0.012, twist * 0.6, 0);
      B.chest.rotation.set(0, -S(g) * 0.14 * amp, 0);
      B.head.rotation.set(headP - lean * 0.6, p.state === 'idle' ? S(p.time * 0.45) * 0.5 : -twist, 0);
      const swing = S(g) * 0.7 * amp;
      const noSwing = aim || p.state === 'windup' || p.state === 'attack';
      B.al0.rotation.set(armL + (noSwing ? 0 : swing), 0, sideL); B.al1.rotation.x = foreL - (noSwing ? 0 : Math.max(0, swing) * 0.5 + amp * 0.3);
      B.ar0.rotation.set(armR + (noSwing ? 0 : -swing), 0, sideR); B.ar1.rotation.x = foreR - (noSwing ? 0 : Math.max(0, -swing) * 0.5 + amp * 0.3);
      for (const [n, o] of [['l', 0], ['r', Math.PI]] as [string, number][]) {
        const sw = S(g + o), lift = Math.max(0, C(g + o));
        let up = -sw * 0.62 * amp, lo = lift * 1.05 * amp + 0.04;
        if (p.dying > 0) { const d = ease(p.dying * 1.5); up = up * (1 - d) - 1.2 * d; lo = lo * (1 - d) + 2.2 * d; }
        B['l' + n + '0'].rotation.x = up - lean * 0.5; B['l' + n + '1'].rotation.x = lo;
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------
export function buildFlyer(base: RGB, skin: Skin, owl: boolean): SkinRig {
  const R = new RigBuilder(); R.color = base; const dark: RGB = [base[0] * 0.5, base[1] * 0.5, base[2] * 0.5];
  const k = owl ? 1.5 : 0.6, span = owl ? 1.5 : 0.75;
  R.bone('root', null, 0, 0, 0); R.bone('head', 'root', 0, 0.06 * k, 0.26 * k);
  if (owl) {
    // An owl, not a ball between two blades: a barrel of a body, pale and barred beneath; a round head with a face of
    // two pale discs, a dark brow, ear tufts and a hooked beak; wings of separate feathers, the primaries spread like
    // fingers and barred; a fanned tail; feathered legs tucked under with the talons showing.
    const mixc = (x: RGB, y: RGB, t: number): RGB => [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t];
    const pale = mixc(base, [0.5, 0.46, 0.38], 0.7), mid = mixc(base, dark, 0.35), bar = mixc(mid, pale, 0.45), horn: RGB = [0.03, 0.026, 0.022], UP = V(0, 1, 0);
    const bi = (n: string): number => R.bones.indexOf(R.by[n]);
    const ringAt = (bone: string, z: number, y: number, rx: number, ry: number): Ring => ({ p: V(0, y, z), r: 1, sx: rx, sy: ry, b0: bi(bone), b1: bi(bone), w1: 0 });
    for (const sx of [-1, 1]) { const n = sx < 0 ? 'l' : 'r'; R.bone('w' + n + '0', 'root', sx * 0.1 * k, 0.05 * k, 0.08 * k); R.bone('w' + n + '1', 'w' + n + '0', sx * span * 0.5, 0.07 * k, 0.1 * k); }
    // body: tail root to breast; the underside pale, barred ring by ring
    R.rings([[-0.36, 0.0, 0.035, 0.03], [-0.3, 0.0, 0.085, 0.07], [-0.22, -0.004, 0.125, 0.11], [-0.12, -0.008, 0.155, 0.14], [-0.02, -0.01, 0.172, 0.158], [0.08, -0.008, 0.176, 0.165], [0.17, 0.0, 0.165, 0.158], [0.24, 0.016, 0.14, 0.138], [0.29, 0.03, 0.105, 0.105]]
      .map(([z, y, rx, ry]) => ringAt('root', z * k, y * k, rx * k, ry * k)), 14, { shade: (up, i) => up > 0.1 ? mixc(base, dark, 0.25 + 0.2 * (i % 2)) : mixc(pale, mid, i % 2 ? 0.75 : 0.1) });
    // head: wide and round, flat across the face
    R.rings([[0.2, 0.05, 0.1, 0.1], [0.26, 0.07, 0.165, 0.158], [0.33, 0.085, 0.19, 0.178], [0.4, 0.09, 0.185, 0.172], [0.455, 0.088, 0.15, 0.146], [0.478, 0.086, 0.1, 0.1]]
      .map(([z, y, rx, ry]) => ringAt('head', z * k, y * k, rx * k, ry * k)), 14, { shade: (up, i) => up > 0.0 ? mixc(base, dark, 0.2 + 0.15 * (i % 2)) : mixc(pale, base, 0.4) });
    for (const sx of [-1, 1]) {
      const n = sx < 0 ? 'l' : 'r', ex = sx * 0.078 * k, ey = 0.094 * k;
      // the face: a dark rim, a pale dished disc, a lit eye with a black pupil
      R.blob('head', V(ex, ey, 0.452 * k), V(ex, ey, 0.474 * k), [[0, 0.098 * k], [1, 0.09 * k]], { seg: 14, c: dark });
      R.blob('head', V(ex, ey, 0.468 * k), V(ex * 0.96, ey, 0.482 * k), [[0, 0.086 * k], [0.6, 0.07 * k], [1, 0.034 * k]], { seg: 14, c: pale });
      R.blob('head', V(ex * 0.96, ey, 0.474 * k), V(ex * 0.96, ey, 0.492 * k), [[0, 0.034 * k], [0.6, 0.03 * k], [1, 0.014 * k]], { seg: 10, g: 1, c: [0.1, 0.05, 0.02] });
      R.blob('head', V(ex * 0.96, ey, 0.488 * k), V(ex * 0.96, ey, 0.496 * k), [[0, 0.013 * k], [1, 0.006 * k]], { seg: 8, c: [0.004, 0.004, 0.004] });
      // the brow: a dark stroke from the beak up and out to the ear tuft
      R.panel([[V(0, 0.118 * k, 0.492 * k), 'head'], [V(0, 0.15 * k, 0.488 * k), 'head'], [V(sx * 0.15 * k, 0.168 * k, 0.455 * k), 'head'], [V(sx * 0.15 * k, 0.2 * k, 0.44 * k), 'head']], dark, 0, V(0, 0.5, 0.86));
      // ear tufts: two feathers each, up and out
      for (const [dx, dz, h] of [[0, 0, 1], [0.03, -0.03, 0.78]]) R.panel([[V(sx * (0.085 + dx) * k, 0.2 * k, (0.4 + dz) * k), 'head'], [V(sx * (0.145 + dx) * k, 0.185 * k, (0.37 + dz) * k), 'head'], [V(sx * (0.165 + dx) * k, (0.2 + 0.16 * h) * k, (0.33 + dz) * k), 'head']], mixc(base, dark, 0.5 + dx * 8), 0, V(sx * 0.3, 0.6, 0.74).normalize());
      // wings: a feathered arm, coverts over the feather roots, secondaries, then primaries spread like fingers
      const S0 = V(sx * 0.1 * k, 0.05 * k, 0.1 * k), W0 = V(sx * span * 0.5, 0.07 * k, 0.14 * k), T0 = V(sx * span * 0.97, 0.05 * k, 0.02 * k);
      R.limb(['w' + n + '0', 'w' + n + '1'], T0.clone(), [0.05 * k, 0.034 * k, 0.012 * k], { seg: 6, c: mid });
      const feather = (root: THREE.Vector3, dir: THREE.Vector3, len: number, w: number, bone: string, cols: RGB[], taper: number): void => {
        const side = dir.clone().cross(UP).normalize(); if (side.y < 0) side.negate();
        const sd = sx > 0 ? side : side;   // the front face is the upper one on both wings: side = dir x up
        for (let i = 0; i < cols.length; i++) {
          const t0 = i / cols.length, t1 = (i + 1) / cols.length, w0 = w * (1 - (1 - taper) * t0 * t0), w1 = w * (1 - (1 - taper) * t1 * t1);
          const p0 = root.clone().addScaledVector(dir, len * t0), p1 = root.clone().addScaledVector(dir, len * t1);
          R.panel([[p0.clone().addScaledVector(sd, -w0 / 2), bone], [p0.clone().addScaledVector(sd, w0 / 2), bone], [p1.clone().addScaledVector(sd, -w1 / 2), bone], [p1.clone().addScaledVector(sd, w1 / 2), bone]], cols[i], 0, UP);
        }
      };
      const NSEC = 8, NPRI = 9, step = (W0.x - S0.x) / NSEC;
      for (let i = 0; i < NSEC; i++) { const t = (i + 0.5) / NSEC, root = S0.clone().lerp(W0, t); root.y -= 0.004 + i * 0.0012; root.z -= 0.02 * k;
        feather(root, V(sx * 0.06, -0.02, -1).normalize(), (0.4 - 0.05 * t) * k, Math.abs(step) * 1.3, 'w' + n + '0', [mid, i % 2 ? base : mid, bar, mixc(base, dark, 0.6)], 0.8); }
      for (let i = 0; i < NPRI; i++) { const t = i / (NPRI - 1), root = W0.clone().lerp(T0, t * 0.92), ph = 0.12 + 1.2 * t * t; root.y -= 0.016 + i * 0.0012;
        feather(root, V(sx * Math.sin(ph), -0.03, -Math.cos(ph)).normalize(), (0.44 + 0.1 * Math.sin(t * 2.6)) * k, 0.085 * k, 'w' + n + '1', i % 2 ? [mid, bar, mixc(base, dark, 0.5), bar, dark] : [mid, mid, bar, mixc(base, dark, 0.5), dark], 0.45); }
      for (let i = 0; i < 12; i++) { const t = (i + 0.5) / 12, on1 = t > 0.5, root = on1 ? W0.clone().lerp(T0, (t - 0.5) * 2 * 0.9) : S0.clone().lerp(W0, t * 2); root.y += 0.012 * k; root.z += 0.012 * k;
        feather(root, V(sx * (on1 ? 0.3 : 0.05), -0.04, -1).normalize(), (on1 ? 0.15 : 0.2) * k, 0.1 * k, 'w' + n + (on1 ? '1' : '0'), [i % 2 ? base : mixc(base, pale, 0.35), mixc(base, dark, 0.3)], 0.7); }
      // a leg tucked under: feathered to the foot, three talons forward and one back
      const hip = V(sx * 0.07 * k, -0.11 * k, -0.04 * k), foot = V(sx * 0.075 * k, -0.2 * k, -0.15 * k);
      R.blob('root', hip, foot, [[0, 0.05 * k], [0.5, 0.042 * k], [1, 0.024 * k]], { seg: 8, c: pale });
      for (const [tx, tz] of [[-0.03, -0.06], [0, -0.075], [0.03, -0.06], [0, 0.04]]) { const e = foot.clone().add(V(tx * k, -0.035 * k, tz * k)); R.blob('root', foot, e, [[0, 0.011 * k], [0.7, 0.008 * k], [1, 0.002 * k]], { seg: 5, c: horn }); }
    }
    // the beak: short and hooked, between the discs
    R.blob('head', V(0, 0.088 * k, 0.474 * k), V(0, 0.058 * k, 0.512 * k), [[0, 0.026 * k], [0.5, 0.019 * k], [1, 0.004 * k]], { seg: 7, sy: 1.2, c: horn });
    // the tail: a fan of barred feathers
    for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.17, root = V(Math.sin(a) * 0.06 * k, 0.004 - Math.abs(i - 3) * 0.002, -0.3 * k), dir = V(Math.sin(a), -0.03, -Math.cos(a)).normalize(), side = dir.clone().cross(UP).normalize();
      const cols: RGB[] = [mid, bar, mixc(base, dark, 0.5), bar, dark], len = 0.34 * k, w = 0.09 * k;
      for (let j = 0; j < cols.length; j++) { const t0 = j / cols.length, t1 = (j + 1) / cols.length, p0 = root.clone().addScaledVector(dir, len * t0), p1 = root.clone().addScaledVector(dir, len * t1);
        R.panel([[p0.clone().addScaledVector(side, -w / 2), 'root'], [p0.clone().addScaledVector(side, w / 2), 'root'], [p1.clone().addScaledVector(side, -w / 2), 'root'], [p1.clone().addScaledVector(side, w / 2), 'root']], cols[j], 0, UP); } }
  } else {
    R.blob('root', V(0, 0, -0.34 * k), V(0, 0.03 * k, 0.26 * k), [[0, 0.03 * k], [0.35, 0.15 * k], [0.75, 0.17 * k], [1, 0.1 * k]], { seg: 8, sy: 0.85 });
    R.blob('head', V(0, 0.06 * k, 0.2 * k), V(0, 0.07 * k, 0.48 * k), [[0, 0.1 * k], [0.5, owl ? 0.15 * k : 0.11 * k], [0.9, 0.08 * k], [1, 0.02 * k]], { seg: 8, c: dark });
    for (const sx of [-1, 1]) {
      R.blob('head', V(sx * 0.07 * k, 0.1 * k, 0.4 * k), V(sx * 0.075 * k, 0.1 * k, 0.455 * k), [[0, 0.028 * k], [1, 0.02 * k]], { g: 1, seg: 6, c: [0.1, 0.05, 0.02] });
      R.panel([[V(sx * 0.05 * k, 0.16 * k, 0.26 * k), 'head'], [V(sx * 0.11 * k, 0.16 * k, 0.3 * k), 'head'], [V(sx * 0.1 * k, (owl ? 0.3 : 0.36) * k, 0.24 * k), 'head']], dark);
      const n = sx < 0 ? 'l' : 'r';
      R.bone('w' + n + '0', 'root', sx * 0.1 * k, 0.05 * k, 0.08 * k); R.bone('w' + n + '1', 'w' + n + '0', sx * span * 0.5, 0.07 * k, 0.1 * k);
      const a = V(sx * 0.1 * k, 0.05 * k, 0.14 * k), a2 = V(sx * 0.1 * k, 0.04 * k, -0.2 * k), m = V(sx * span * 0.5, 0.07 * k, 0.16 * k), m2 = V(sx * span * 0.5, 0.05 * k, -0.24 * k), t = V(sx * span, 0.05 * k, 0.02 * k), t2 = V(sx * span * 0.92, 0.04 * k, -0.22 * k);
      R.panel([[a, 'w' + n + '0'], [a2, 'w' + n + '0'], [m, 'w' + n + '1'], [m2, 'w' + n + '1']], base);
      R.panel([[m, 'w' + n + '1'], [m2, 'w' + n + '1'], [t, 'w' + n + '1'], [t2, 'w' + n + '1']], dark, owl ? 0.05 : 0);
      R.limb(['w' + n + '0', 'w' + n + '1'], t.clone(), [0.03 * k, 0.022 * k, 0.006], { seg: 4, c: dark });
    }
    R.panel([[V(-0.06 * k, 0, -0.3 * k), 'root'], [V(0.06 * k, 0, -0.3 * k), 'root'], [V(-0.14 * k, -0.02, -0.58 * k), 'root'], [V(0.14 * k, -0.02, -0.58 * k), 'root']], dark);
  }
  const { mat, u } = skinMaterial(skin); const mesh = R.build(mat); const B = R.by;
  return {
    mesh, u, height: 0.4 * k, radius: span * 0.7, head: B.head, kind: 'flyer',
    pose(p) {
      const diving = p.state === 'attack'; const kk = p.dur > 0 ? clamp01(p.t / p.dur) : 0;
      const rate = diving ? 3 : p.state === 'windup' ? 15 : owl ? 6.5 : 13;
      const f = S(p.time * rate), amp = diving ? 0.15 : 0.85;
      const d = ease(p.dying * 1.6);
      B.root.rotation.set(diving ? 0.9 : p.state === 'windup' ? -0.5 * ease(kk) : -0.12 + f * 0.05, 0, d * 2.4 + (p.state === 'stagger' ? S(kk * Math.PI) * 0.9 : 0));
      B.root.position.y = -f * 0.05 * k * (diving ? 0 : 1);
      B.head.rotation.x = diving ? -0.6 : 0.15;
      const fold = diving ? 1.0 : 0;
      B.wl0.rotation.set(0, fold * 0.9, -(f * amp + 0.15) - fold * 0.3 + d); B.wr0.rotation.set(0, -fold * 0.9, f * amp + 0.15 + fold * 0.3 - d);
      B.wl1.rotation.z = -(S(p.time * rate - 0.9) * amp * 0.7) + fold * 0.6; B.wr1.rotation.z = S(p.time * rate - 0.9) * amp * 0.7 - fold * 0.6;
    },
  };
}

export function buildWisp(base: RGB): SkinRig {
  const R = new RigBuilder(); R.color = [0.05, 0.05, 0.05];
  R.bone('root', null, 0, 0, 0); R.bone('head', 'root', 0, 0, 0); R.bone('ring', 'root', 0, 0, 0); R.bone('ring2', 'root', 0, 0, 0);
  R.blob('head', V(0, -0.2, 0), V(0, 0.2, 0), [[0, 0.01], [0.07, 0.1], [0.2, 0.16], [0.35, 0.19], [0.5, 0.2], [0.65, 0.19], [0.8, 0.16], [0.93, 0.1], [1, 0.01]], { seg: 18, g: 1.4 });   // (an octagon of five rings read as a paper lantern)
  for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283, r = 0.42; const p = V(C(a) * r, S(a * 2) * 0.1, S(a) * r);
    R.panel([[p.clone().add(V(0, 0.13, 0)), i % 2 ? 'ring' : 'ring2'], [p.clone().add(V(C(a + 1.5) * 0.06, 0, S(a + 1.5) * 0.06)), i % 2 ? 'ring' : 'ring2'], [p.clone().add(V(0, -0.15, 0)), i % 2 ? 'ring' : 'ring2']], [base[0] * 0.5, base[1] * 0.5, base[2] * 0.5], 0.35); }
  const { mat, u } = skinMaterial('spirit'); u.uVein.value = 0; const mesh = R.build(mat); const B = R.by; mesh.castShadow = false;
  return {
    mesh, u, height: 0.5, radius: 0.45, head: B.head, kind: 'wisp',
    pose(p) {
      const kk = p.dur > 0 ? clamp01(p.t / p.dur) : 0;
      const sc = 1 + S(p.time * 4) * 0.08 + (p.state === 'windup' ? ease(kk) * 0.6 : 0) - ease(p.dying * 1.4) * 0.9;
      B.head.scale.setScalar(Math.max(0.05, sc));
      B.ring.rotation.set(S(p.time * 0.7) * 0.4, p.time * (p.aggro ? 2.6 : 1.1), 0); B.ring2.rotation.set(C(p.time * 0.6) * 0.5, -p.time * (p.aggro ? 2.1 : 0.8), 0.4);
      B.root.position.y = S(p.time * 1.6) * 0.07;
    },
  };
}

/** A skinned rig as the view takes it: it frees its one mesh. */
export function viewRig(r: SkinRig): RigInst {
  r.u.uH.value = r.height * ((r.mesh.userData.barkH as number | undefined) ?? 1);
  return { ...r, pose: r.pose, dispose: () => { r.mesh.geometry.dispose(); (r.mesh.material as THREE.Material).dispose(); } };
}
/** Pick and build the rig for an enemy archetype. People (`human`) are the person rig (src/world/personrig.ts), their look from `o`. */
export function buildRig(a: Archetype, tint: number, boss: boolean, o: RigFor = {}): RigInst {
  if (a === 'human') return buildPersonRig(tint, boss, o);
  return viewRig(buildRig0(a, tint, boss));
}
function buildRig0(a: Exclude<Archetype, 'human'>, tint: number, boss: boolean): SkinRig {
  const c = hex(tint, 1.9); const f = hex(tint, 1.0);
  switch (a) {
    case 'wolf': return buildBeast(WOLF, f);
    case 'boar': return buildBeast(BOAR, f);
    case 'bear': return buildBeast(BEAR, f);
    case 'stag': return buildBeast(STAG, f);
    case 'king': return buildBeast(KING, c);
    case 'automaton': return buildBiped(BIPEDS.automaton, hex(tint, 1.6), 'bronze');
    case 'engine': return buildBiped(BIPEDS.engine, hex(tint, 1.6), 'bronze');
    case 'sentinel': return buildBiped(BIPEDS.sentinel, c, 'pale');
    case 'treant': return buildBiped(BIPEDS.treant, c, 'bark');
    case 'crawler': return buildCrawler(c, boss ? 2.4 : 1);
    case 'bat': return buildFlyer(f, 'fur', false);
    case 'owl': return buildFlyer(f, 'fur', true);
    case 'wisp': return buildWisp(c);
  }
  throw new Error(`there is no rig for ${String(a)}`);
}
