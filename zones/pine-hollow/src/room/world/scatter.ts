// Ground cover and forest clutter: ferns, grass, mossy rocks, stumps, fallen logs, branches, cliff pieces.
// Everything is instanced and streamed by distance from the camera.
import * as THREE from 'three';
import { loadModel } from '../../cuts/models.ts';
import type { Part } from '../../cuts/types.ts';
import { patchMaterial, tex, texPair } from '../../cuts/gfx.ts';
import { heightfield, groundHeight, groundNormal, GRID_HALF, CRAG, MANA, POIS } from './layout.ts';
import { keepOut, noGrowth } from './plan.ts';
import { mulberry32, noise2, smoothstep, fbm2 } from '../core/noise.ts';
import { cullOff, farFade } from './lod.ts';
import { Terrain } from './terrain.ts';
import { BREEZE } from './breeze.ts';

interface Kind { mesh: THREE.InstancedMesh; radius: number; cap: number; items: Float32Array; cells: Map<number, number[]>; count: number }
/** A scattered thing that stands in the way, with the matrix it is drawn with: World builds its collider from the drawn mesh. */
export interface Solid { kind: 'rock' | 'stump' | 'log'; part: Part; m: THREE.Matrix4 }

const CELL = 24;
/** Lane T (docs/PERF.md): how far the phone streams deadwood, rocks and cliff pieces (desktop: 95, 130, 260 m),
 * and the band over which each thins out before its edge (lod.ts farFade). Ranges only: the dice are the same. */
export const PHONE_RADIUS = { dead: 70, rock: 90, cliff: 200 };
const FADE_BAND = 14;
const cellKey = (x: number, z: number) => (Math.floor((z + GRID_HALF) / CELL) << 8) | Math.floor((x + GRID_HALF) / CELL);

/** World-space triplanar granite with moss on upward faces — used for cliff pieces, crags and caves. */
export function rockMaterial(o: { moss?: number; scale?: number; tint?: number; key?: string; canopy?: boolean } = {}): THREE.MeshStandardMaterial {
  const rock = texPair('rock_mossy'), moss = texPair('ground_moss');
  const m = new THREE.MeshStandardMaterial({ color: o.tint ?? 0xffffff, roughness: 1 });
  patchMaterial(m, {
    canopy: o.canopy ?? true, key: 'rock' + (o.key ?? '') + (o.moss ?? 1) + (o.scale ?? 0.16),
    uniforms: { tRockA: { value: rock.map }, tRockN: { value: rock.nra }, tMossA: { value: moss.map } },
    vertexPars: `varying vec3 vWNormal;`,
    vertexMain: /* glsl */ `
      #ifdef USE_INSTANCING
        vWNormal = normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * normal );
      #else
        vWNormal = normalize( mat3( modelMatrix ) * normal );
      #endif`,
    fragmentPars: /* glsl */ `uniform sampler2D tRockA; uniform sampler2D tRockN; uniform sampler2D tMossA; varying vec3 vWNormal; vec3 phN; float phRough; float phAO;`,
    fragmentColor: /* glsl */ `
      {
        vec3 wp = vPhWorld; vec3 gn = normalize( vWNormal );
        vec3 bw = pow( abs( gn ), vec3( 4.0 ) ); bw /= ( bw.x + bw.y + bw.z );
        float sc = ${(o.scale ?? 0.16).toFixed(3)};
        vec2 ux = wp.zy * sc, uy = wp.xz * sc, uz = wp.xy * sc;
        vec4 a = texture2D( tRockA, ux ) * bw.x + texture2D( tRockA, uy ) * bw.y + texture2D( tRockA, uz ) * bw.z;
        vec4 nx = texture2D( tRockN, ux ), ny = texture2D( tRockN, uy ), nz = texture2D( tRockN, uz );
        vec3 tx = vec3( nx.xy * 2.0 - 1.0, 0.0 ), ty = vec3( ny.xy * 2.0 - 1.0, 0.0 ), tz = vec3( nz.xy * 2.0 - 1.0, 0.0 );
        phN = normalize( vec3( 0.0, tx.y, tx.x ) * bw.x * 1.5 + vec3( ty.x, 0.0, ty.y ) * bw.y * 1.5 + vec3( tz.x, tz.y, 0.0 ) * bw.z * 1.5 + gn );
        phRough = nx.b * bw.x + ny.b * bw.y + nz.b * bw.z;
        phAO = nx.a * bw.x + ny.a * bw.y + nz.a * bw.z;
        vec3 alb = a.rgb * diffuseColor.rgb;
        float mossW = smoothstep( 0.55, 0.85, phN.y + ( a.g - 0.35 ) * 0.5 ) * ${(o.moss ?? 1).toFixed(2)};
        vec3 mo = texture2D( tMossA, wp.xz * 0.3 ).rgb * vec3( 0.7, 0.9, 0.55 );
        alb = mix( alb, mo, mossW ); phRough = mix( phRough, 0.95, mossW );
        diffuseColor.rgb = alb;
      }`,
  });
  const orig = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    orig.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = phRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( mat3( viewMatrix ) * phN );')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= phAO; reflectedLight.indirectSpecular *= phAO;');
  };
  return m;
}

const PLANT_WIND = /* glsl */ `
  {
    vec3 ip = instanceMatrix[3].xyz;
    float ph = ip.x * 0.7 + ip.z * 0.9;
    float w = max( position.y, 0.0 );
    float g = phBreeze(ip.xz) + 0.19*sin(uTime*3.6 + ph*2.2);
    vec3 localWind = normalize(vec3(uWind.x,0.,uWind.y) * mat3(instanceMatrix));
    transformed += localWind * (g * w * w * 0.31 * uWind.z);
  }`;

/** A fern as it grows: a rosette of fronds, each a strip that climbs from the crown and arches over, on the
 *  drawn frond (tex/fern.webp, scripts/gen-fern.py). Two young fronds stand in the middle. About 0.7 m across. */
function fernPart(seed: number, material: THREE.MeshStandardMaterial): Part {
  const rnd = mulberry32(seed);
  const pos: number[] = [], uv: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  const outer = 7, segs = 4;
  for (let f = 0; f < outer + 2; f++) {
    const young = f >= outer;
    const az = (f / outer) * 6.283 + rnd() * 0.68, L = young ? 0.34 + rnd() * 0.16 : 0.52 + rnd() * 0.46, half = L * 0.248;
    const startAngle = young ? 1.3 : 0.81 + rnd() * 0.52;
    const droop = young ? 0.6 : 1.3 + rnd() * 0.55;         // how far it bends over, in all
    const cx = Math.sin(az), cz = Math.cos(az), sx = cz, sz = -cx;
    // Integrate a curved spine. Roll each pair of leaflets around that
    // spine, leaving the crown fixed. Keep the placement random stream intact.
    const turn = Math.sin(az * 3.2 + seed) * (young ? .26 : .54);
    const radius = L / droop;
    const b = pos.length / 3;
    for (let j = 0; j <= segs; j++) {
      const t = j / segs, ang = startAngle - droop * t;
      const nx = -Math.sin(ang) * cx, ny = Math.cos(ang), nz = -Math.sin(ang) * cz;
      const r = .015 + radius * (Math.sin(startAngle) - Math.sin(ang));
      const y = radius * (ny - Math.cos(startAngle));
      const roll = turn * Math.sin(t * 2.23), width = half * Math.cos(roll);
      const tip = turn * L * .13 * t * t;
      for (let k = -1; k <= 1; k++) {
        const edge = tip + width * k;
        const offset = half * (Math.sin(roll) * k - Math.abs(k) * (.12 + .19 * t));
        pos.push(cx * r + sx * edge + nx * offset, y + ny * offset, cz * r + sz * edge + nz * offset);
        uv.push(0.5 + k * 0.5, t);
        const lateral = k * .3 - Math.sin(roll) * .55;
        const ax = nx * .55 + sx * lateral, ay = ny * .55 + .55, az2 = nz * .55 + sz * lateral, al = Math.hypot(ax, ay, az2);
        nor.push(ax / al, ay / al, az2 / al);
        const shade = (0.42 + 0.66 * Math.sqrt(t)) * (young ? 1.12 : 0.92 + rnd() * 0.16);   // dark in the crown
        col.push(shade, shade, shade * 0.94);
      }
    }
    for (let j = 0; j < segs; j++) for (let k = 0; k < 2; k++) { const a = b + j * 3 + k; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  g.computeBoundingBox(); g.computeBoundingSphere();
  return { name: 'fern' + seed, geometry: g, material, size: g.boundingBox!.getSize(new THREE.Vector3()) };
}

/** Camps whose ground is worn bare by feet: centre and the radius the wear reaches. */
const TROD = ([['poachers', 13.5], ['camp1', 8]] as const).map(([id, r]) => { const q = POIS.find((o) => o.id === id)!; return { x: q.x, z: q.z, r }; });

export class Scatter {
  readonly group = new THREE.Group();
  readonly solids: Solid[] = [];
  private kinds: Kind[] = [];
  private lastX = 1e9; private lastZ = 1e9;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private s = new THREE.Vector3(); private p = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0); private n = new THREE.Vector3();

  private addKind(geo: THREE.BufferGeometry, mat: THREE.Material, radius: number, cap: number, shadow: boolean, receive = true): Kind {
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = shadow; mesh.receiveShadow = receive;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(mesh);
    const k: Kind = { mesh, radius, cap, items: new Float32Array(0), cells: new Map(), count: 0 };
    this.kinds.push(k);
    return k;
  }
  private fill(k: Kind, list: number[]): void {
    // list = flat [x,y,z, yaw, scale, tiltX, tiltZ]
    const n = list.length / 7;
    k.items = new Float32Array(n * 16);
    for (let i = 0; i < n; i++) {
      const o = i * 7;
      this.p.set(list[o], list[o + 1], list[o + 2]);
      this.q.setFromAxisAngle(this.up, list[o + 3]);
      this.n.set(list[o + 5], 1, list[o + 6]).normalize();
      this.q2.setFromUnitVectors(this.up, this.n);
      this.q.premultiply(this.q2);
      this.s.setScalar(list[o + 4]);
      this.m4.compose(this.p, this.q, this.s).toArray(k.items, i * 16);
      const key = cellKey(list[o], list[o + 2]);
      let c = k.cells.get(key); if (!c) k.cells.set(key, (c = []));
      c.push(i);
    }
    k.count = n;
  }

  async build(phone: boolean): Promise<void> {
    const hf = heightfield();
    const [rocksA, rocksB, stumpA, stumpB, logA, logB, branches, roots, cliffA, cliffB, face] = await Promise.all([
      loadModel('rock_moss_set_01'), loadModel('rock_moss_set_02'), loadModel('tree_stump_01'), loadModel('tree_stump_02'),
      loadModel('dead_tree_trunk'), loadModel('dead_tree_trunk_02'), loadModel('dry_branches_medium_01'), loadModel('pine_roots'),
      loadModel('mountainside'), loadModel('namaqualand_cliff_01'), loadModel('rock_face_02'),
    ]);
    const fernTex = tex('tex/fern.webp', true, false);
    fernTex.wrapS = fernTex.wrapT = THREE.ClampToEdgeWrapping;
    const fernMat = new THREE.MeshStandardMaterial({ map: fernTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7, metalness: 0, vertexColors: true, color: new THREE.Color(0.56, 0.62, 0.42) });
    fernMat.alphaToCoverage = true;
    // lit as the ground under it is (a frond's underside would go black), its depth from the vertex shade; greyed like the grass
    patchMaterial(fernMat, { softAlpha: true, canopy: true, nearFade: 1.6, key: 'fern3', vertexPars: BREEZE, vertexMain: PLANT_WIND,
      fragmentColor: '{ float fl = dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) ); diffuseColor.rgb = mix( vec3( fl ) * vec3( 0.98, 1.0, 0.8 ), diffuseColor.rgb, 0.62 ); }',
      fragmentNormal: 'normal = normalize( mat3( viewMatrix ) * vec3(0.,1.,0.) + normal * (gl_FrontFacing ? 0.62 : -0.62) );' });
    const ferns = [fernPart(3, fernMat), fernPart(11, fernMat), fernPart(29, fernMat)];
    const rnd = mulberry32(909);
    const lists = new Map<Part | string, number[]>();
    const push = (key: Part | string, x: number, z: number, yaw: number, scale: number, sink = 0, align = 0) => {
      // The shallow north bank cannot support a full cliff mesh. On this
      // slope its lower edge projected out over the lake and the dock.
      if(x>-103 && x<-60 && z>120 && z<148 && typeof key!=='string') {
        if(key===cliffA[0] || key===cliffB[0] || key===face[0]) return;
        if(logA.includes(key) || logB.includes(key)) sink+=key.size.y*scale*0.42;
      }
      // The run and uphill landing stay open through both visits. A
      // broken band of low growth creeps into the verge between them.
      if (x>-114 && x<-86 && z>125 && z<150 && (key==='grass'||typeof key!=='string' && ferns.includes(key))) {
        const d=z-136.43+(x+103)*.53;
        const root=Math.hypot(x+90.6,z-131.6);
        if (root<2.08 || (d>-.88 && d<2.32 && x<-94)) return;
        const edge=smoothstep(-.78,-2.53,d);
        scale*=Math.min(.27+.73*smoothstep(1.9,4.1,root),x<-94?.32+.68*edge:1);
        if (x<-91 && x>-95 && z>131 && z<135) scale*=.46;
      }
      if (noGrowth(x, z, 1.0)) return; // nothing grows in a building, or through an open shed's boards, or in front of its door (src/world/plan.ts)
      // a camp's ground is trodden: grass only toward its edge (decided by place, so no shared dice are thrown)
      if (key === 'grass') for (const c of TROD) { const dd = Math.hypot(x - c.x, z - c.z); if (dd < c.r) { const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; if (h - Math.floor(h) > smoothstep(c.r * 0.45, c.r, dd) * 0.85 + 0.06) return; } }
      let l = lists.get(key); if (!l) lists.set(key, (l = []));
      let tx = 0, tz = 0;
      if (align > 0) { const nn = { x: 0, y: 1, z: 0 }; groundNormal(x, z, nn); tx = (nn.x / nn.y) * align; tz = (nn.z / nn.y) * align; }
      const plant = key==='grass' || typeof key!=='string' && ferns.includes(key);
      const y = plant ? Terrain.heightAt(x, z) : groundHeight(x,z);
      l.push(x, y - sink, z, yaw, scale, tx, tz);
    };
    const at = (a: Float32Array, x: number, z: number) => a[Math.round(z + hf.half) * hf.n + Math.round(x + hf.half)];
    const E = GRID_HALF - 40;
    const inClear = (x: number, z: number) => at(hf.clear, x, z);

    // --- ferns: moist, shaded hollows -------------------------------------------------------
    for (let z = -E; z < E; z += 2.6) for (let x = -E; x < E; x += 2.6) {
      const px = x + rnd() * 2.6, pz = z + rnd() * 2.6;
      const m = fbm2(px * 0.035 + 11, pz * 0.035 - 5, 2) + smoothstep(30, 4, at(hf.riverDist, px, pz)) * 0.35;
      if (m < 0.16 + rnd() * 0.3) continue;
      if (at(hf.pathDist, px, pz) < 0.8 || at(hf.riverDist, px, pz) < 0.9 || inClear(px, pz) > 0.7) continue;
      push(ferns[(rnd() * ferns.length) | 0], px, pz, rnd() * 6.283, 1.1 + rnd() * 1.3, 0.02, 0.6);
    }
    // --- grass tufts: clearings, path verges, banks -----------------------------------------
    for (let z = -E; z < E; z += 1.5) for (let x = -E; x < E; x += 1.5) {
      const px = x + rnd() * 1.5, pz = z + rnd() * 1.5;
      const pd = at(hf.pathDist, px, pz), rd = at(hf.riverDist, px, pz);
      const open = inClear(px, pz) * 0.75 + smoothstep(5, 0.6, pd) * 0.5 + smoothstep(7, 0.5, rd) * 0.6 + Math.max(0, noise2(px * 0.05, pz * 0.05)) * 0.5;
      if (open < 0.3 + rnd() * 0.5 || pd < 0.2 || rd < 0.2) continue;
      const yaw = rnd() * 6.283, sc = 0.55 + rnd() * 0.8;
      // one tuft in three off the trodden line is a fern: a forest verge is bracken and grass together, not a
      // lawn of tufts. Decided by place, so the shared dice fall as they did and nothing else moves.
      const fh = Math.sin(px * 12.9898 + pz * 78.233) * 43758.5453, ff = fh - Math.floor(fh);
      if (ff < 0.34 && pd > 1.1 && inClear(px, pz) < 0.6) push(ferns[Math.floor(ff * 97) % ferns.length], px, pz, yaw, 0.8 + sc * 0.9, 0.02, 0.6);
      else push('grass', px, pz, yaw, sc, 0.03, 1);
    }
    // --- rocks ------------------------------------------------------------------------------
    const rockParts = [...rocksA, ...rocksB];
    for (let i = 0; i < 2600; i++) {
      const px = (rnd() * 2 - 1) * E, pz = (rnd() * 2 - 1) * E;
      const dc = Math.hypot(px - CRAG.x, pz - CRAG.z);
      const rocky = smoothstep(120, 30, dc) * 0.8 + smoothstep(9, 0, at(hf.riverDist, px, pz)) * 0.7 + Math.max(0, noise2(px * 0.02 + 50, pz * 0.02) - 0.2) + smoothstep(-20, 30, (px - pz) * 0.7071 - 236) * 0.6;
      if (rnd() > rocky + 0.08) continue;
      if (at(hf.pathDist, px, pz) < 1.5 || at(hf.riverDist, px, pz) < -1 || inClear(px, pz) > 0.5) continue;
      const big = rnd();
      const sc = big > 0.93 ? 1.6 + rnd() * 2.2 : 0.25 + rnd() * rnd() * 1.1;
      const part = rockParts[(rnd() * rockParts.length) | 0];
      const yaw = rnd() * 6.283;
      // a rock that stands in the way keeps its whole width off the road
      if (part.size.y * sc * 0.72 > 0.45 && at(hf.pathDist, px, pz) < 1.0 + Math.max(part.size.x, part.size.z) * sc * 0.5) continue;
      push(part, px, pz, yaw, sc, part.size.y * sc * 0.28, 0.4);
    }
    // --- stumps, logs, branches, roots ------------------------------------------------------
    const saw = POIS.find((p) => p.id === 'sawmill')!;
    for (let i = 0; i < 520; i++) {
      let px = (rnd() * 2 - 1) * E, pz = (rnd() * 2 - 1) * E;
      if (i < 90) { const a = rnd() * 6.283, r = saw.r + 4 + rnd() * 46; px = saw.x + Math.sin(a) * r; pz = saw.z + Math.cos(a) * r; }
      if (at(hf.pathDist, px, pz) < 1.2 || at(hf.riverDist, px, pz) < 1 || inClear(px, pz) > 0.5 || Math.hypot(px - MANA.x, pz - MANA.z) < MANA.rootR) continue;
      const part = (rnd() < 0.5 ? stumpA : stumpB)[0];
      const sc = 0.6 + rnd() * 0.7;
      push(part, px, pz, rnd() * 6.283, sc, 0.12 * sc, 0.5);
    }
    for (let i = 0; i < 700; i++) {
      const px = (rnd() * 2 - 1) * E, pz = (rnd() * 2 - 1) * E;
      if (at(hf.pathDist, px, pz) < 2.5 || at(hf.riverDist, px, pz) < 0.5 || inClear(px, pz) > 0.5) continue;
      const two = rnd() < 0.45;
      const part = (two ? logB : logA)[0];
      const sc = two ? 1.0 + rnd() * 1.2 : 1.6 + rnd() * 2.2;
      const yaw = rnd() * 6.283;
      // a log lies along its local x: neither end, nor its middle, may reach a road
      const hx = Math.cos(yaw) * part.size.x * sc * 0.5, hz = -Math.sin(yaw) * part.size.x * sc * 0.5;
      if (Math.min(at(hf.pathDist, px + hx, pz + hz), at(hf.pathDist, px - hx, pz - hz), at(hf.pathDist, px + hx * 0.5, pz + hz * 0.5), at(hf.pathDist, px - hx * 0.5, pz - hz * 0.5)) < 0.8) continue;
      // ...nor reach into a clearing (a camp, a settlement) or a building (src/world/placement.ts rules)
      if (Math.max(inClear(px + hx, pz + hz), inClear(px - hx, pz - hz)) > 0.5 || keepOut(px + hx, pz + hz, 1) || keepOut(px - hx, pz - hz, 1)) continue;
      push(part, px, pz, yaw, sc, part.size.y * sc * 0.22, 1);
    }
    for (let i = 0; i < 2600; i++) {
      const px = (rnd() * 2 - 1) * E, pz = (rnd() * 2 - 1) * E;
      if (at(hf.riverDist, px, pz) < 0.5 || inClear(px, pz) > 0.8) continue;
      push(branches[(rnd() * branches.length) | 0], px, pz, rnd() * 6.283, 0.8 + rnd() * 1.4, 0.01, 1);
    }
    for (let i = 0; i < 900; i++) {
      const px = (rnd() * 2 - 1) * E, pz = (rnd() * 2 - 1) * E;
      if (at(hf.riverDist, px, pz) < 1 || inClear(px, pz) > 0.4) continue;
      push(roots[(rnd() * roots.length) | 0], px, pz, rnd() * 6.283, 1.0 + rnd() * 1.4, 0.03, 1);
    }
    // --- cliff pieces dress the steep heightfield faces -------------------------------------
    const cliffParts = [cliffA[0], cliffB[0], face[0]];
    const nn = { x: 0, y: 1, z: 0 };
    for (let i = 0; i < 9000; i++) {
      const px = (rnd() * 2 - 1) * E, pz = (rnd() * 2 - 1) * E;
      groundNormal(px, pz, nn);
      if (nn.y > 0.72) continue;
      if (at(hf.pathDist, px, pz) < 4.5 || rnd() > 0.5) continue;
      const which = (rnd() * 3) | 0;
      const part = cliffParts[which];
      const sc = which === 0 ? 0.7 + rnd() * 0.9 : which === 1 ? 0.9 + rnd() * 1.1 : 1.6 + rnd() * 2.4;
      const yaw = Math.atan2(nn.x, nn.z) + (rnd() - 0.5) * 0.9;
      push(part, px, pz, yaw, sc, part.size.y * sc * 0.34, 0.25);
    }

    // --- build instanced kinds --------------------------------------------------------------
    const cliffMat = rockMaterial({ moss: 1, scale: 0.15, key: 'cliff' });
    // --- verge ferns: in clumps along the tracks and round the yards, where the walker sees them. Their own
    // seed, after everything else, so the rest of the scatter (and what collides) stays where it was.
    {
      const r2 = mulberry32(4117);
      for (let z = -E; z < E; z += 2.1) for (let x = -E; x < E; x += 2.1) {
        const px = x + r2() * 2.1, pz = z + r2() * 2.1, pd = at(hf.pathDist, px, pz), sc = 0.85 + r2() * 1.1, yaw = r2() * 6.283, pick = r2(), dice = r2();
        const clump = Math.max(0, noise2(px * 0.09 + 3, pz * 0.09 - 8) + 0.25);
        // along a track, and in the yards: a clearing is trodden near its doors and wild at its edges
        const verge = Math.max(smoothstep(0.9, 1.7, pd) * smoothstep(8, 3, pd) * (0.45 + 0.9 * clump), smoothstep(2.2, 4, pd) * smoothstep(0.4, 0.8, inClear(px, pz)) * (0.2 + 1.0 * clump));
        if (verge < 0.22 + dice * 0.6 || at(hf.riverDist, px, pz) < 0.9) continue;
        push(ferns[(pick * ferns.length) | 0], px, pz, yaw, sc, 0.02, 0.6);
      }
    }
    // --- grass in drifts through the woods, low and close-set, so the floor is not bare between the tufts of
    // the clearings. Its own seed too.
    {
      const r3 = mulberry32(7331);
      for (let z = -E; z < E; z += 1.05) for (let x = -E; x < E; x += 1.05) {
        const px = x + r3() * 1.05, pz = z + r3() * 1.05, dice = r3(), sc = 0.36 + r3() * 0.5, yaw = r3() * 6.283;
        const pd = at(hf.pathDist, px, pz), rd = at(hf.riverDist, px, pz);
        const drift = noise2(px * 0.06 + 20, pz * 0.06 + 9) * 0.6 + noise2(px * 0.19 - 4, pz * 0.19 + 31) * 0.3;
        const grow = 0.34 + drift + smoothstep(6, 1, pd) * 0.25 + inClear(px, pz) * 0.2;
        if (grow < dice || pd < 0.35 || rd < 0.3) continue;
        // one in four is a young fern: bracken comes up through the grass (by place, so the dice are as they were)
        const fh = Math.sin(px * 91.7 + pz * 37.3) * 43758.5453, ff = fh - Math.floor(fh);
        if (ff < 0.26 && pd > 1.0) push(ferns[Math.floor(ff * 131) % ferns.length], px, pz, yaw, 0.55 + sc * 1.3, 0.02, 0.6);
        else push('grass', px, pz, yaw, sc, 0.02, 1);
      }
    }
    for (const [key, list] of lists) {
      if (key === 'grass') continue;
      const part = key as Part;
      const n = list.length / 7;
      const isFern = ferns.includes(part), isCliff = cliffParts.includes(part), isRock = rockParts.includes(part);
      let mat: THREE.Material = part.material;
      if (isCliff) mat = cliffMat;
      const short = phone && !cullOff('radius');
      const radius = isFern ? (phone ? 42 : 60) : isCliff ? (short ? PHONE_RADIUS.cliff : 260) : isRock ? (short ? PHONE_RADIUS.rock : 130) : (short ? PHONE_RADIUS.dead : 95);
      // lane T: on the phone these stream to a shorter radius and thin out over the last metres before it
      const fade = short && !isFern ? farFade(mat, radius - FADE_BAND - 4, radius - 4) : null;   // (the set moves every 3 m)
      if (fade) mat = fade.mat;
      const cap = Math.min(n, isFern ? (phone ? 340 : 1600) : isCliff ? n : isRock ? 360 : 260);
      const k = this.addKind(part.geometry, mat, radius, cap, !isFern && (isCliff || isRock || part.size.y > 0.3));
      if (fade) k.mesh.customDepthMaterial = fade.depth;
      this.fill(k, list);
      const kind = isRock ? 'rock' : part === stumpA[0] || part === stumpB[0] ? 'stump' : part === logA[0] || part === logB[0] ? 'log' : null;
      if (kind) for (let i = 0; i < n; i++) this.solids.push({ kind, part, m: new THREE.Matrix4().fromArray(k.items, i * 16) });
    }
    // grass: three crossed alpha cards per tuft, four tuft sprites
    {
      const g = new THREE.BufferGeometry();
      const pos: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = [];
      for (let c = 0; c < 3; c++) {
        const a = (c / 3) * Math.PI, dx = Math.cos(a) * 0.55, dz = Math.sin(a) * 0.55;
        const b = pos.length / 3;
        const h = [0.62, 0.43, 0.52][c], lean = [-0.32, 0.44, 0.26][c];
        pos.push(-dx, -0.048, -dz, dx, -0.048, dz, -dx-dz*lean, h, -dz+dx*lean, dx-dz*lean, h, dz+dx*lean);
        const cell = c % 4, u0 = (cell % 2) * 0.5, v0 = cell < 2 ? 0.5 : 0;
        uv.push(u0 + 0.01, v0 + 0.01, u0 + 0.49, v0 + 0.01, u0 + 0.01, v0 + 0.49, u0 + 0.49, v0 + 0.49);
        nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
      const gt = tex('tex/grass.webp', true, false);
      const gm = new THREE.MeshStandardMaterial({ map: gt, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.8, color: new THREE.Color(0.42, 0.455, 0.31) });
      gm.alphaToCoverage = true;
      patchMaterial(gm, { softAlpha: true, canopy: true, nearFade: 1.1, key: 'grass5',
        vertexPars: BREEZE + ' varying float phGold;', fragmentPars: 'varying float phGold;',
        vertexMain: PLANT_WIND + `{
          vec2 ground = instanceMatrix[3].xz;
          float patchHue = sin(ground.x*.94 + sin(ground.y*1.4)) * sin(ground.y*.61);
          float grain = fract(dot(ground,vec2(11.31,24.15)));
          phGold = clamp(0.34 + 0.63*patchHue + 0.44*grain, 0., 1.);
          transformed.y *= .57 + .53*grain - .25*patchHue;
          transformed.xz *= .89 + .47*(1.-grain);
          vMapUv = fract(vMapUv + .5*step(vec2(.5),fract(ground*2.23)));
        }`,
        // dark where the blades crowd at the root, pale at the tips; one tuft in a few is dry
        fragmentColor: `{ float gv = fract( vMapUv.y * 2.0 );
          diffuseColor.rgb *= mix( vec3( 0.61, 0.65, 0.51 ), mix( vec3( 1.04, 1.14, 0.88 ), vec3( 1.86, 1.29, 0.72 ), phGold * phGold ), smoothstep( 0.04, 0.8, gv ) );
          // (lit from straight above it out-shone the ground it grows from: greyer, and darker)
          float gl = dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) ); diffuseColor.rgb = mix( vec3( gl ) * vec3( 0.98, 1.0, 0.8 ), diffuseColor.rgb, 0.6 ) * 0.96; }`,
        fragmentNormal: `normal = normalize( mat3( viewMatrix ) * vec3( 0.0, 1.0, 0.0 ) );` });
      const list = lists.get('grass') ?? [];
      const k = this.addKind(g, gm, phone ? 30 : 46, Math.min(list.length / 7, phone ? 3200 : 9000), false);
      this.fill(k, list);
    }
    this.lastX = 1e9;
  }

  update(cam: THREE.Vector3): void {
    if (Math.abs(cam.x - this.lastX) + Math.abs(cam.z - this.lastZ) < 3) return;
    this.lastX = cam.x; this.lastZ = cam.z;
    for (const k of this.kinds) {
      const dst = k.mesh.instanceMatrix.array as Float32Array;
      const r = k.radius, r2 = r * r;
      let c = 0;
      const c0x = Math.floor((cam.x - r + GRID_HALF) / CELL), c1x = Math.floor((cam.x + r + GRID_HALF) / CELL);
      const c0z = Math.floor((cam.z - r + GRID_HALF) / CELL), c1z = Math.floor((cam.z + r + GRID_HALF) / CELL);
      outer: for (let cz = c0z; cz <= c1z; cz++) for (let cx = c0x; cx <= c1x; cx++) {
        const list = k.cells.get((cz << 8) | cx);
        if (!list) continue;
        for (let li = 0; li < list.length; li++) {
          const s = list[li] * 16;
          const dx = k.items[s + 12] - cam.x, dz = k.items[s + 14] - cam.z;
          if (dx * dx + dz * dz > r2) continue;
          if (c >= k.cap) break outer;
          const o = c * 16;
          for (let e = 0; e < 16; e++) dst[o + e] = k.items[s + e];
          c++;
        }
      }
      k.mesh.count = c; k.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
