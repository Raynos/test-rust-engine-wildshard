// The forest: ~9k instanced trees with three LOD tiers, the giant firs, and the baked canopy shade.
import * as THREE from 'three';
import { patchMaterial, pbr, tex, texPair, shared, SUN_DIR, LEAF_LIGHT } from '../../cuts/gfx.ts';
import { trees, Species, GRID_HALF } from './layout.ts';
import type { TreeInst } from './layout.ts';
import { buildSpruce, buildPine, buildBirch, buildGiant, GIANT_CLEAR } from './treegen.ts';
import type { TreeModel } from './treegen.ts';
import { mulberry32 } from '../core/noise.ts';
import { BREEZE } from './breeze.ts';
import { crownFade, crownGate, cullOff, flattenCards, GIANT_CROWN, GIANT_FAR } from './lod.ts';
import type { LodRange } from './lod.ts';

const TREE_VARYING = /* glsl */ `varying vec3 vTree;`;
const WIND_PARS = /* glsl */ `attribute float aWind; uniform float uTreeH; ${TREE_VARYING} ${BREEZE}`;
const windMain = (leaf: boolean) => /* glsl */ `
  {
    #ifdef USE_INSTANCING
      vec3 phIp = instanceMatrix[3].xyz;
      vec2 phDir = normalize((vec3(uWind.x,0.,uWind.y) * mat3(instanceMatrix)).xz);
    #else
      vec3 phIp = modelMatrix[3].xyz;
      vec2 phDir = normalize((vec3(uWind.x,0.,uWind.y) * mat3(modelMatrix)).xz);
    #endif
    float phase = phIp.x * 0.13 + phIp.z * 0.17;
    float gust = phBreeze(phIp.xz);
    float hgt = clamp( transformed.y / uTreeH, 0.0, 1.0 );
    vec2 habit = fract(phIp.xz * vec2(.18273,.16153) + phase*2.1);
    vTree = vec3(position.y,habit);
    // Keep the lower trunk, climbable giants and their attachments fixed.
    // Young shoots and mature crowns share the same bend at both distances.
    if(uTreeH<40.) {
      float bow = smoothstep(.068,.78,hgt);
      transformed.xz += (habit-.5)*uTreeH*.074*bow;
    }
    float sway = hgt * hgt * gust * uWind.z * uTreeH * 0.012;
    ${leaf ? `
    float fl = sin( uTime * 2.6 + transformed.y * 0.8 + transformed.x * 1.1 + phase * 3.0 ) + 0.5 * sin( uTime * 4.3 + transformed.z * 1.7 + phase );
    transformed.y += fl * aWind * 0.07 * uWind.z;
    sway += fl * aWind * 0.05 * uWind.z + gust * aWind * 0.12 * uWind.z;` : `sway += gust * aWind * 0.1 * uWind.z;`}
    transformed.xz += sway * phDir;
  }
`;
const LEAF_NORMAL = LEAF_LIGHT + /* glsl */ `
  {
    // Differentiate the sun-loving ends from older, rain-heavy interior growth.
    float growth = clamp(vTree.x*.028,0.,1.);
    diffuseColor.rgb *= mix(vec3(.9,.96,1.05), vec3(1.19,1.08,.88),vTree.y);
    diffuseColor.rgb *= mix(vec3(.85,.92,.88),vec3(1.10,1.07,1.),growth);
    diffuseColor.rgb *= 1.-.15*uWet;
    roughnessFactor *= 1.-.31*uWet;
  }
`;
// Bark in forest shade is lit almost evenly, so its relief has to be in its colour: the fissures between the
// plates (the occlusion map, widened, and the photo's own darks) go near black and the plates stay light.
const BARK_RELIEF = /* glsl */ `
  {
    float phCav = smoothstep( 0.66, 0.93, phNRA.a );
    float phBl = dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) );
    diffuseColor.rgb *= mix( 0.49, 1.23, phCav ) * ( 0.78 + 2.2 * min( phBl, 0.25 ) );
    diffuseColor.rgb *= mix(vec3(.78,.9,.96),vec3(1.16,1.06,.92),vTree.z);
    // Streaks of rain darken the wood above an uneven high-water mark.
    // Moss uses the floor's actual albedo, in world coordinates across UV seams.
    float belt = 1.-smoothstep(1.7,6.5,vTree.x);
    float shade = phDapN(vPhWorld.xz*2.8 + vPhWorld.y*.41);
    float runnel = smoothstep(.32,.81,shade*.75 + phCav*.25);
    float wetBark = max((1.-runnel*.74)*uWet,belt*uSoil*.55);
    diffuseColor.rgb *= 1.-.30*wetBark;
    roughnessFactor *= 1.-.34*wetBark;
    // Blend two upright projections so the growth wraps the bole without
    // stretching into diagonal bands on surfaces parallel to one axis.
    vec3 face = nonPerturbedNormal*mat3(viewMatrix);
    vec3 velvet = mix(texture2D(tTreeMoss,vPhWorld.xy*.61).rgb,
                      texture2D(tTreeMoss,vPhWorld.zy*.61).rgb,
                      smoothstep(-.42,.42,abs(face.x)-abs(face.z)));
    float moss = smoothstep(.37,.63,
      .63*shade+.34*velvet.g+.18*phCav+.19*vTree.y - max(0.,vTree.x-.28)*.36);
    float bloom = smoothstep(.82,1.08,velvet.g*1.3+shade*.53+.28*phCav);
    diffuseColor.rgb = mix(diffuseColor.rgb,velvet*vec3(.31,.43,.21)*(.32+.53*phCav),.89*moss);
    diffuseColor.rgb += vec3(.13,.15,.096)*bloom*belt*(1.-moss)*phCav;
    roughnessFactor = mix(roughnessFactor,.85,moss);
  }
`;

function birchBark(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const g = c.getContext('2d')!;
  const rnd = mulberry32(5);
  g.fillStyle = '#d9d6cc'; g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 900; i++) {
    const y = rnd() * 512, x = rnd() * 256, w = 6 + rnd() * 40, v = 150 + rnd() * 90;
    g.fillStyle = `rgba(${v},${v - 4},${v - 14},0.25)`; g.fillRect(x, y, w, 1 + rnd() * 2);
  }
  for (let i = 0; i < 150; i++) {
    const y = rnd() * 512, x = rnd() * 256, w = 4 + rnd() * 26;
    g.fillStyle = `rgba(30,26,22,${0.5 + rnd() * 0.4})`; g.fillRect(x, y, w, 1 + rnd() * 1.6);
    if (x + w > 256) g.fillRect(x - 256, y, w, 1.5);
  }
  for (let i = 0; i < 9; i++) {
    const y = rnd() * 512, x = rnd() * 256, w = 16 + rnd() * 30, h = 8 + rnd() * 16;
    g.fillStyle = 'rgba(24,20,17,0.9)';
    g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x, y - h, x + w, y); g.quadraticCurveTo(x, y + h * 0.6, x - w, y); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

interface Kind { model: TreeModel[]; lodMesh: THREE.InstancedMesh[][]; cell: number }
const CAP0 = 96, CAP1 = 640;

/** A giant with its own model when something is built in its crown (GIANT_CLEAR), else null. */
function clearedGiant(t: TreeInst, seed: number, sc: number, rs: number): TreeModel | null {
  const near = GIANT_CLEAR.filter((q) => {
    const dx = q.b[0] - q.a[0], dz = q.b[2] - q.a[2], l2 = dx * dx + dz * dz;
    const u = l2 > 1e-6 ? Math.max(0, Math.min(1, ((t.x - q.a[0]) * dx + (t.z - q.a[2]) * dz) / l2)) : 0;
    return Math.hypot(q.a[0] + dx * u - t.x, q.a[2] + dz * u - t.z) < q.r + 40;
  });
  if (!near.length) return null;
  const c = Math.cos(t.rot), s = Math.sin(t.rot);
  return buildGiant(seed, (p) => {
    const x = t.x + (p.x * c + p.z * s) * rs, y = t.y + p.y * sc, z = t.z + (-p.x * s + p.z * c) * rs;
    for (const q of near) {
      const ax = q.b[0] - q.a[0], ay = q.b[1] - q.a[1], az = q.b[2] - q.a[2], l2 = ax * ax + ay * ay + az * az;
      let u = l2 > 1e-6 ? ((x - q.a[0]) * ax + (y - q.a[1]) * ay + (z - q.a[2]) * az) / l2 : 0;
      if (q.cyl && (u < 0 || u > 1)) continue;
      u = Math.max(0, Math.min(1, u));
      if (Math.hypot(x - q.a[0] - ax * u, y - q.a[1] - ay * u, z - q.a[2] - az * u) < q.r) return true;
    }
    return false;
  });
}

export class Forest {
  readonly group = new THREE.Group();
  readonly all: TreeInst[] = trees();
  private kinds: Kind[] = []; // index = species * VAR + variant
  private mats = new Float32Array(0);
  private cells = new Map<number, number[]>();
  private billboards!: THREE.InstancedMesh;
  private billCell!: THREE.InstancedBufferAttribute;
  private lastX = 1e9; private lastZ = 1e9; private lastY = 1e9;
  private leafMats: THREE.MeshStandardMaterial[] = [];
  private barkMats: THREE.Material[] = [];
  private giantMeshes: THREE.Mesh[] = [];
  static readonly VAR = 2;
  near0 = 30; near1 = 84;

  constructor(phone: boolean) {
    if (phone) { this.near0 = 24; this.near1 = 64; }
    const boughs = tex('tex/boughs.webp', true, false);
    boughs.wrapS = boughs.wrapT = THREE.ClampToEdgeWrapping;
    const leafMat = (h: number, lod?: 'near' | 'far') => {
      const m = new THREE.MeshStandardMaterial({ map: boughs, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: 0.82, metalness: 0 });
      m.alphaToCoverage = true;
      const x = lod ? crownFade(lod) : null;   // lane T: a giant's near and far crown, cross-faded
      if (lod) m.name = 'leaf' + h;
      patchMaterial(m, { softAlpha: true, nearFade: true, key: 'leaf' + h + (lod ?? ''), vertexPars: WIND_PARS + (x?.vertexPars ?? ''), vertexMain: windMain(true) + (x?.vertexMain ?? ''), fragmentPars: TREE_VARYING + (x?.fragmentPars ?? ''), fragmentColor: x?.fragmentColor, fragmentNormal: LEAF_NORMAL, uniforms: { uTreeH: { value: h } } });
      this.leafMats.push(m);
      return m;
    };
    const tTreeMoss = {value:texPair('ground_moss').map};
    const barkMat = (name: string, h: number) => {
      const m = pbr(name, { canopy: true });
      m.vertexColors = true;
      const orig = m.onBeforeCompile;
      m.normalScale.setScalar(1.8);
      patchMaterial(m, { nra: true, canopy: true, occ: true, key: 'bark' + name + h, vertexPars: WIND_PARS, vertexMain: windMain(false), fragmentPars: TREE_VARYING+'uniform sampler2D tTreeMoss;', fragmentNormal: BARK_RELIEF, uniforms: { uTreeH: { value: h }, tTreeMoss } });
      void orig;
      this.barkMats.push(m);
      return m;
    };
    const birchMat = new THREE.MeshStandardMaterial({ map: birchBark(), roughness: 0.75, vertexColors: true });
    patchMaterial(birchMat, { canopy: true, occ: true, key: 'birch', vertexPars: WIND_PARS, vertexMain: windMain(false), uniforms: { uTreeH: { value: 15 } } });
    const builders = [buildPine, buildSpruce, buildBirch];
    const barkMats = [barkMat('bark_pine', 27), barkMat('bark_fir', 30), birchMat];
    const leafMats = [leafMat(27), leafMat(30), leafMat(15)];
    for (let sp = 0; sp < 3; sp++) for (let v = 0; v < Forest.VAR; v++) {
      const model = [builders[sp](sp * 31 + v * 7 + 3, 0), builders[sp](sp * 31 + v * 7 + 3, 1)];
      const lodMesh: THREE.InstancedMesh[][] = [];
      for (let l = 0; l < 2; l++) {
        const cap = l === 0 ? CAP0 : CAP1;
        // Both variants keep distinct crowns and share a middle-distance
        // trunk, the pine's six main limbs and their two shadow batches.
        const sharedBark = l === 1 && v > 0;
        const b = sharedBark ? this.kinds[sp * Forest.VAR].lodMesh[1][0]
          : new THREE.InstancedMesh(model[l].bark, barkMats[sp], l === 1 ? cap * Forest.VAR : cap);
        const f = new THREE.InstancedMesh(model[l].leaf, leafMats[sp], cap);
        for (const m of sharedBark ? [f] : [b, f]) { m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); }
        lodMesh.push([b, f]);
      }
      this.kinds.push({ model, lodMesh, cell: sp * Forest.VAR + v });
    }
    // per-tree matrices + spatial cells
    const n = this.all.length;
    this.mats = new Float32Array(n * 16);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < n; i++) {
      const t = this.all[i];
      if (t.sp === Species.Giant) continue;
      const k = this.kinds[t.sp * Forest.VAR + (t.variant % Forest.VAR)];
      const sc = t.s / k.model[0].height;
      q.setFromAxisAngle(Y, t.rot); s.set(sc, sc, sc); p.set(t.x, t.y, t.z);
      m4.compose(p, q, s); m4.toArray(this.mats, i * 16);
      const key = (Math.floor((t.z + GRID_HALF) / 32) << 8) | Math.floor((t.x + GRID_HALF) / 32);
      let c = this.cells.get(key); if (!c) this.cells.set(key, (c = []));
      c.push(i);
    }
    // giants: individual meshes (frustum culled), three shared models
    const giantBark = barkMat('bark_old', 165), giantLeaf = leafMat(165);
    const leafNear = leafMat(165, 'near'), leafFar = leafMat(165, 'far');   // lane T
    const gm = [buildGiant(11), buildGiant(23), buildGiant(37)];
    const giantInst: THREE.Matrix4[][] = [[], [], []];   // lane P
    for (const t of this.all) {
      if (t.sp !== Species.Giant) continue;
      const sc0 = t.s / gm[t.variant % 3].height, rs0 = t.r / gm[t.variant % 3].radius;
      const model = clearedGiant(t, [11, 23, 37][t.variant % 3], sc0, rs0) ?? gm[t.variant % 3];
      const sc = t.s / model.height, rs = (t.r / model.radius);
      if (model === gm[t.variant % 3]) { giantInst[t.variant % 3].push(m4.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(Y, t.rot), s.set(rs, sc, rs)).clone()); continue; }   // lane P: drawn instanced, below
      const farC = cullOff('far') ? null : flattenCards(model.leaf);   // lane T: its crown in two levels too, as below
      const own: [THREE.BufferGeometry, THREE.Material, boolean, 'near' | 'far' | null][] = farC
        ? [[model.bark, giantBark, true, null], [model.leaf, leafNear, false, 'near'], [farC, leafFar, false, 'far']]
        : [[model.bark, giantBark, true, null], [model.leaf, giantLeaf, false, null]];
      for (const [geo, mat, cast, lod] of own) {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(t.x, t.y, t.z); mesh.rotation.y = t.rot; mesh.scale.set(rs, sc, rs);
        mesh.castShadow = cast; mesh.receiveShadow = true;
        mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
        if (lod) crownGate(mesh, lod);
        this.group.add(mesh); this.giantMeshes.push(mesh);
      }
    }
    // lane P (docs/PERF.md): the giants on the three shared models are one instanced batch per model and part, the
    // same geometry, material and matrices as a mesh each; lod.ts culls them per instance. 6 draws instead of ~70.
    // lane T: and each crown in two levels of detail, the far one with flat cards, cross-faded (lod.ts GIANT_FAR)
    gm.forEach((model, v) => {
      const list = giantInst[v]; if (!list.length) return;
      const far = cullOff('far') ? null : flattenCards(model.leaf);
      const parts: [THREE.BufferGeometry, THREE.Material, boolean, LodRange | null][] = far
        ? [[model.bark, giantBark, true, null], [model.leaf, leafNear, false, { min: -1, max: GIANT_FAR[1] + 1, ...GIANT_CROWN }], [far, leafFar, false, { min: GIANT_FAR[0] - 1, max: 1e9, ...GIANT_CROWN }]]
        : [[model.bark, giantBark, true, null], [model.leaf, giantLeaf, false, null]];
      for (const [geo, mat, cast, lodRange] of parts) {
        const mesh = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((m, i) => mesh.setMatrixAt(i, m));
        mesh.castShadow = cast; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        if (lodRange) mesh.userData.lodRange = lodRange;
        this.group.add(mesh);
      }
    });
    shared.uCanopy.value = this.bakeCanopy();
  }

  /** Top-down sun transmittance of the canopy, used for lighting beyond the shadow cascades. */
  private bakeCanopy(): THREE.Texture {
    const N = 512, c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
    const k = N / (GRID_HALF * 2);
    const sx = -SUN_DIR.x / SUN_DIR.y, sz = -SUN_DIR.z / SUN_DIR.y; // ground offset per metre of height
    g.lineCap = 'round';
    for (const t of this.all) {
      const giant = t.sp === Species.Giant;
      const crown = giant ? 0.5 : t.sp === Species.Pine ? 0.62 : t.sp === Species.Birch ? 0.4 : 0.25;
      const w = giant ? 30 : t.sp === Species.Pine ? t.s * 0.36 : t.sp === Species.Birch ? t.s * 0.3 : t.s * 0.26;
      const x0 = (t.x + sx * t.s * crown + GRID_HALF) * k, z0 = (t.z + sz * t.s * crown + GRID_HALF) * k;
      const x1 = (t.x + sx * t.s * 0.96 + GRID_HALF) * k, z1 = (t.z + sz * t.s * 0.96 + GRID_HALF) * k;
      g.strokeStyle = giant ? 'rgba(0,0,0,0.34)' : 'rgba(0,0,0,0.2)';
      g.lineWidth = w * k;
      g.beginPath(); g.moveTo(x0, z0); g.lineTo(x1, z1); g.stroke();
    }
    // soften: downsample / upsample
    const c2 = document.createElement('canvas'); c2.width = c2.height = 128;
    const g2 = c2.getContext('2d')!; g2.imageSmoothingEnabled = true; g2.drawImage(c, 0, 0, 128, 128);
    g.globalAlpha = 0.65; g.imageSmoothingEnabled = true; g.drawImage(c2, 0, 0, N, N); g.globalAlpha = 1;
    g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(0, 0, N, N);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
    return t;
  }

  /** Renders each species to an impostor atlas and creates the far-LOD billboards. Call once textures are loaded. */
  finish(renderer: THREE.WebGLRenderer): void {
    const CW = 256, CHh = 512, cells = this.kinds.length;
    const rt = new THREE.WebGLRenderTarget(CW * cells, CHh, { depthBuffer: true, samples: 4 });
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    rt.texture.generateMipmaps = true; rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a80, 2.6));
    const dl = new THREE.DirectionalLight(0xfff0dd, 1.6); dl.position.set(0.5, 1, 0.6); scene.add(dl);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
    const prevRT = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    renderer.setClearColor(new THREE.Color(0.05, 0.08, 0.04), 0);
    renderer.clear(true, true, false);
    const sm = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false;
    this.kinds.forEach((k, i) => {
      const model = k.model[1], H = model.height;
      const [b, f] = k.lodMesh[1];
      const mb = new THREE.Mesh(model.bark, b.material), mf = new THREE.Mesh(model.leaf, f.material);
      const g = new THREE.Group(); g.add(mb, mf); scene.add(g);
      // Allow for the leader and the longest outer tips above and beside
      // the measured trunk. The billboard dimensions match this window.
      cam.left = -H * 0.36; cam.right = H * 0.36; cam.bottom = 0; cam.top = H * 1.15; cam.position.set(0, 0, 200); cam.lookAt(0, 0, 0); cam.position.set(0, 0, 200);
      cam.rotation.set(0, 0, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      rt.viewport.set(i * CW, 0, CW, CHh); rt.scissor.set(i * CW, 0, CW, CHh); rt.scissorTest = true;
      renderer.setRenderTarget(rt);
      renderer.render(scene, cam);
      scene.remove(g);
    });
    rt.scissorTest = false; rt.viewport.set(0, 0, CW * cells, CHh);
    renderer.shadowMap.enabled = sm;
    renderer.setRenderTarget(prevRT);

    // crossed quads
    const g = new THREE.BufferGeometry();
    const pos: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = [];
    for (let k = 0; k < 2; k++) {
      const dx = k === 0 ? 0.5 : 0, dz = k === 0 ? 0 : 0.5;
      const b = pos.length / 3;
      pos.push(-dx, 0, -dz, dx, 0, dz, -dx, 1, -dz, dx, 1, dz);
      uv.push(0, 0, 1, 0, 0, 1, 1, 1);
      nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    const n = this.all.length;
    this.billCell = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); this.billCell.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aCell', this.billCell);
    const mat = new THREE.MeshLambertMaterial({ map: rt.texture, alphaTest: 0.5, side: THREE.DoubleSide });
    mat.alphaToCoverage = true;
    patchMaterial(mat, {
      softAlpha: true, key: 'bill', vertexPars: `attribute float aCell; varying float vShade;`,
      vertexMain: `vShade = 0.42 + 0.58 * smoothstep( 0.1, 0.8, position.y );`,
      fragmentPars: `varying float vShade;`, fragmentColor: `diffuseColor.rgb *= vShade * 0.55;`,
    });
    const orig = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      orig.call(mat, sh, r);
      sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv = vec2( ( uv.x + aCell ) / ${cells}.0, uv.y );\n#endif`);
    };
    this.billboards = new THREE.InstancedMesh(g, mat, n);
    this.billboards.frustumCulled = false; this.billboards.count = 0; this.billboards.castShadow = false; this.billboards.receiveShadow = false;
    this.billboards.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.billboards);
    this.lastX = 1e9;
  }

  /** Re-buckets instances into LODs when the camera has moved. */
  update(cam: THREE.Vector3, force = false): void {
    if (!this.billboards) return;
    if (!force && Math.abs(cam.x - this.lastX) + Math.abs(cam.z - this.lastZ) + Math.abs(cam.y - this.lastY) < 2.5) return;
    this.lastX = cam.x; this.lastZ = cam.z; this.lastY = cam.y;
    const counts = new Int32Array(this.kinds.length * 2);
    const trunks = new Int32Array(3);
    const bm = this.billboards.instanceMatrix.array as Float32Array, bc = this.billCell.array as Float32Array;
    let nb = 0;
    const high = cam.y > 60;
    const r0 = this.near0, r1 = high ? this.near1 * 2 : this.near1;
    const r0s = r0 * r0, r1s = r1 * r1;
    const mats = this.mats;
    for (const [key, list] of this.cells) {
      const cx = (key & 255) * 32 + 16 - GRID_HALF, cz = (key >> 8) * 32 + 16 - GRID_HALF;
      const dc = Math.hypot(cx - cam.x, cz - cam.z);
      const allFar = dc - 23 > r1;
      for (let li = 0; li < list.length; li++) {
        const i = list[li], t = this.all[i];
        const ki = t.sp * Forest.VAR + (t.variant % Forest.VAR);
        let lod = 2;
        if (!allFar) {
          const dx = t.x - cam.x, dz = t.z - cam.z, dy = Math.max(0, cam.y - (t.y + t.s));
          const d2 = dx * dx + dz * dz + dy * dy;
          lod = d2 < r0s ? 0 : d2 < r1s ? 1 : 2;
        }
        if (lod < 2) {
          const k = this.kinds[ki], c = counts[ki * 2 + lod];
          if (c >= (lod === 0 ? CAP0 : CAP1)) { lod = lod === 0 ? 1 : 2; }
          if (lod < 2) {
            const c2 = counts[ki * 2 + lod]++;
            const [b, f] = k.lodMesh[lod];
            const dst = b.instanceMatrix.array as Float32Array, dst2 = f.instanceMatrix.array as Float32Array;
            const o = c2 * 16, stem = lod === 1 ? trunks[t.sp]++ * 16 : o, s = i * 16;
            for (let e = 0; e < 16; e++) { const v = mats[s + e]; dst[stem + e] = v; dst2[o + e] = v; }
            continue;
          }
        }
        const o = nb * 16;
        const w = t.s * 0.72;
        const cr = Math.cos(t.rot), sr = Math.sin(t.rot);
        bm[o] = cr * w; bm[o + 1] = 0; bm[o + 2] = -sr * w; bm[o + 3] = 0;
        bm[o + 4] = 0; bm[o + 5] = t.s * 1.15; bm[o + 6] = 0; bm[o + 7] = 0;
        bm[o + 8] = sr * w; bm[o + 9] = 0; bm[o + 10] = cr * w; bm[o + 11] = 0;
        bm[o + 12] = t.x; bm[o + 13] = t.y; bm[o + 14] = t.z; bm[o + 15] = 1;
        bc[nb] = ki; nb++;
      }
    }
    this.kinds.forEach((k, ki) => {
      for (let l = 0; l < 2; l++) {
        const [b, f] = k.lodMesh[l];
        f.count = counts[ki * 2 + l]; f.instanceMatrix.needsUpdate = true;
        if (l === 1 && ki % Forest.VAR) continue;
        b.count = l === 1 ? trunks[ki / Forest.VAR] : f.count; b.instanceMatrix.needsUpdate = true;
      }
    });
    this.billboards.count = nb; this.billboards.instanceMatrix.needsUpdate = true; this.billCell.needsUpdate = true;
  }
}
