// The zone's trees (docs/REMASTER-ZONE.md, thing 3): poplars, the lone elm and Schrenk's spruce, built in Blender by
// script (tools/flora/build.py) and drawn here. A tree is wood and leaves: the wood is tapered tubes with a bark map,
// the leaves are cards cut from an atlas the script drew leaf by leaf, each with a normal map, occlusion and how
// thin it is. Three levels of one tree: the near one (every limb and spray), the middle one (bigger, fewer cards,
// plain-coloured limbs), and the far one (crossed cards that carry the near tree's own side view).
//
// Both materials feed the zone's one light (src/gfx/light.ts): a Surface with the leaf's colour, a normal that rounds
// the whole crown (the mesh carries it: out from the middle of the crown, not the card's own facing) with the leaf
// map's tilt laid on it, wrap and thinness so the sun comes through the crown from behind, and occlusion from how
// deep in the crown the card is.
//
// The wind is the one wind (src/core/wind.ts), as the old trees had it: a tree leans with the gust fronts from its
// foot, each limb rocks out of step with the next, and the free edges of the leaf cards flutter.
//
// What is fetched when (the load budget, docs/FEEL.md): before the title, every kind's far level and the colour
// maps, a phone's at half the size (public/flora/trees-far.bin, *_base.webp or *_base-1k.webp); after it the middle
// level and then the near one (trees-mid.bin, trees-near.bin), so for a moment after the title a tree is its far
// level; and the normal maps only on a tier that reads them (uDetail above 0: not the phone's).
//
// Where they stand is the flora's (src/world/flora.ts).

import { fetch } from '../../cuts/files.ts';
import * as THREE from 'three';
import { GLSL_COMMON, GLSL_LIGHT, GLSL_SHADOW, globalUniforms } from '../gfx/globals.ts';
import { unpacked } from '../core/packed.ts';
import { fetchMap, letGoOnceUploaded } from '../gfx/held-maps.ts';

export const TREE_KINDS = ['poplar', 'poplar-b', 'elm', 'spruce', 'spruce-b', 'spruce-c'] as const;
export type TreeKind = (typeof TREE_KINDS)[number];
export type TreeAtlas = 'broadleaf' | 'conifer';
export type TreeBark = 'poplar' | 'spruce';

/** One level of a tree: its wood (the near level only) and its leaves. Each is one unit tall, its foot at the origin. */
export interface TreeLevel {
  wood: THREE.BufferGeometry | null;
  leaf: THREE.BufferGeometry | null;
  tris: number;
}

export interface Tree {
  kind: TreeKind;
  atlas: TreeAtlas;
  bark: TreeBark;
  /** Shares of the tree's height. */
  crownRadius: number;
  crownFrom: number;
  crownTop: number;
  trunkRadius: number;
  /** Near, middle, far. The far one is there from the start; the others are null until treeLevel has fetched them. */
  levels: [TreeLevel | null, TreeLevel | null, TreeLevel];
}

export interface TreeKit {
  trees: Record<TreeKind, Tree>;
  /**
   * `<atlas>_base`, `<atlas>_nrm`, `bark_<bark>_base`, `bark_<bark>_nrm`, each the uniform every material reading
   * that map shares: a normal map is flat until treeDetail has fetched it.
   */
  maps: Record<string, THREE.IUniform<THREE.Texture>>;
}

let kit: TreeKit | null = null;
let loading: Promise<TreeKit | null> | null = null;
const levels: Array<Promise<boolean> | null> = [null, null];
let detail = false;

/** The trees, once loadTrees has fetched them (null before, or where there are no files: the old trees stand). */
export function treeKit(): TreeKit | null {
  return kit;
}

interface PartHead {
  verts: number;
  tris: number;
  pos: number;
  nrm: number;
  uv: number;
  col: number;
  tree: number;
  idx: number;
  wide: boolean;
}
interface Head {
  kind: TreeKind;
  atlas: TreeAtlas;
  bark: TreeBark;
  crown_radius: number;
  crown_from: number;
  crown_top: number;
  trunk_radius: number;
  wood?: PartHead;
  leaf?: PartHead;
}

/** Read one level's file (tools/flora/build.py writes it, and says what is in it): the level, and each kind's build of it. */
export function parseTrees(buf: ArrayBuffer): { level: number; trees: Array<{ head: Head; build: TreeLevel }> } {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x5352544e || dv.getUint32(4, true) !== 2) throw new Error('not a trees file');
  const hl = dv.getUint32(8, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 12, hl))) as { level: number; trees: Head[] };
  const base = 12 + hl;
  const part = (h: PartHead | undefined): THREE.BufferGeometry | null => {
    if (!h) return null;
    const g = new THREE.BufferGeometry();
    const at = (off: number, bytes: number): ArrayBuffer => buf.slice(base + off, base + off + bytes);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(at(h.pos, h.verts * 12)), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(at(h.nrm, h.verts * 4)), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(at(h.uv, h.verts * 8)), 2));
    g.setAttribute('aColor', new THREE.BufferAttribute(new Uint8Array(at(h.col, h.verts * 4)), 4, true));
    g.setAttribute('aTree', new THREE.BufferAttribute(new Uint8Array(at(h.tree, h.verts * 4)), 4, true));
    g.setIndex(new THREE.BufferAttribute(h.wide ? new Uint32Array(at(h.idx, h.tris * 12)) : new Uint16Array(at(h.idx, h.tris * 6)), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  };
  return {
    level: head.level,
    trees: head.trees.map((h) => ({ head: h, build: { wood: part(h.wood), leaf: part(h.leaf), tris: (h.wood?.tris ?? 0) + (h.leaf?.tris ?? 0) } })),
  };
}

const dir = (): string => `${'/'}flora/`;

async function fetchTrees(name: string): Promise<ReturnType<typeof parseTrees>> {
  const res = await fetch(`${dir()}trees-${name}.bin`);
  if (!res.ok) throw new Error(`no trees-${name}.bin`);
  return parseTrees(await unpacked(res));
}

/**
 * One of the trees' maps, decoded off the frame. Its top row is at v = 1, as the meshes' uv have it. Its decoded
 * picture is let go once it is on the card, its file's bytes kept to make it again (held-maps.ts).
 */
async function loadMap(file: string, colour: boolean, tile: boolean): Promise<THREE.Texture> {
  const { img, decode } = await fetchMap(dir() + file, { imageOrientation: 'flipY' });
  const t = new THREE.Texture(img);
  letGoOnceUploaded(t, decode);
  t.name = file;
  t.flipY = false;
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = tile ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** A normal map that says nothing: no tilt, open, as thin as the material says. */
function flatMap(): THREE.Texture {
  const t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
}

const MAPS: Array<[name: string, tile: boolean, phone: string]> = [
  ['broadleaf', false, '-1k'],
  ['conifer', false, '-1k'],
  ['bark_poplar', true, '-s'],
  ['bark_spruce', true, '-s'],
];

/**
 * Fetch what the trees need before the world is built: every kind's far level and the colour maps, a phone's at
 * half the size. Null where any of it is missing.
 */
export function loadTrees(phone: boolean): Promise<TreeKit | null> {
  loading ??= (async (): Promise<TreeKit | null> => {
    const [far, maps] = await Promise.all([fetchTrees('far'), Promise.all(MAPS.map(([n, tile, p]) => loadMap(`${n}_base${phone ? p : ''}.webp`, true, tile)))]);
    const trees = {} as Record<TreeKind, Tree>;
    for (const { head: h, build } of far.trees) {
      trees[h.kind] = { kind: h.kind, atlas: h.atlas, bark: h.bark, crownRadius: h.crown_radius, crownFrom: h.crown_from, crownTop: h.crown_top, trunkRadius: h.trunk_radius, levels: [null, null, build] };
    }
    for (const k of TREE_KINDS) if (!trees[k]) throw new Error(`no ${k}`);
    const flat = flatMap();
    const out: TreeKit['maps'] = {};
    MAPS.forEach(([n], i) => {
      out[`${n}_base`] = { value: maps[i] };
      out[`${n}_nrm`] = { value: flat };
    });
    return { trees, maps: out };
  })()
    .catch(() => null)
    .then((k) => (kit = k));
  return loading;
}

/**
 * Fetch a level the title did not wait for (1 the middle, 0 the near; the middle first) and put it in the kit.
 * True once it is there.
 */
export function treeLevel(level: 0 | 1): Promise<boolean> {
  levels[level] ??= (async (): Promise<boolean> => {
    if (!kit) return false;
    if (level === 0) await treeLevel(1);
    const got = await fetchTrees(level === 0 ? 'near' : 'mid');
    for (const { head: h, build } of got.trees) if (kit.trees[h.kind]) kit.trees[h.kind].levels[level] = build;
    return true;
  })().catch(() => false);
  return levels[level];
}

/** Fetch the normal maps, once, where they are read (a tier with uDetail above 0). Each is flat until it lands. */
export function treeDetail(): void {
  if (detail || !kit) return;
  detail = true;
  const k = kit;
  for (const [n, tile] of MAPS) {
    void loadMap(`${n}_nrm.webp`, false, tile)
      .then((t) => (k.maps[`${n}_nrm`].value = t))
      .catch(() => undefined);
  }
}

/** Uniforms every tree material shares. The flora writes uA2C: 1 where the frame is multisampled, 0 where it is not. */
export const TREE_UNIFORMS = {
  uA2C: { value: 1 },
};

// ---- the vertex stage, shared by the leaves, the bark and their shadows: the tree in the wind
const VERT_PARS = /* glsl */ `
  attribute vec4 aColor;
  attribute vec4 aTree;   // x the whole tree's bend, y the limb's sway and the leaf's flutter, z phase, w occlusion
  uniform vec3 uSwayK;    // x the lean at the top (a share of the height at full wind), y a limb's rock (m), z a leaf's flutter (m)
  varying vec3 vWorld;
  varying vec2 vUv;
  varying vec4 vColor;
`;
const VERT_MOVE = /* glsl */ `
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
    m = modelMatrix * instanceMatrix;
  #endif
  vec4 wp = m * vec4(position, 1.0);
  vec3 origin = m[3].xyz;
  float tall = length(m[1].xyz);
  // gust fronts cross the valley: the tree leans with them from its foot, and rocks a little on its own
  float g = windGust(origin.xz);
  float lv = windLevel(uWind.z);
  float ph = origin.x * 0.31 + origin.z * 0.17;
  float blow = (0.25 + g * 0.75) * lv;
  vec2 lean = uWind.xy * blow + vec2(sin(uTime * 1.7 + ph), cos(uTime * 1.3 + ph * 1.3)) * 0.22 * (0.4 + lv);
  wp.xz += lean * (aTree.x * uSwayK.x * tall);
  // each limb rocks out of step with the next
  float lp = aTree.z * 6.2831 + ph;
  wp.xyz += vec3(sin(uTime * 1.1 + lp), 0.35 * sin(uTime * 1.9 + lp * 1.7), cos(uTime * 0.9 + lp * 1.3)) * (aTree.y * uSwayK.y * (0.3 + blow));
  // and what is free to flutter does: the cards' outer edges
  float fl = aTree.y * aTree.y * uSwayK.z * (0.3 + blow);
  wp.xyz += vec3(sin(uTime * 5.1 + wp.y * 2.0 + lp * 3.0), sin(uTime * 6.3 + wp.x * 2.3 + lp), cos(uTime * 4.3 + wp.x * 2.0)) * fl;
  vWorld = wp.xyz;
  vUv = uv;
  vColor = aColor;
`;

// the window to the rider through what stands between the lens and him, and the dissolve of what the lens is pushed
// into (the old trees had both, src/gfx/materials.ts SEETHRU and PRUNE; the window is now fitted to the rider).
// `soft` is 1 on leaves, 0 on wood: a bole only parts for the rider's window and when the lens is on it. `prune` is
// 1 on a spruce. treeGrain is the dissolve's grain, the horse's: a fine even scatter with no ruled rows in it.
const FRAG_HOLE = /* glsl */ `
  float treeGrain() {
    return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  }
  float treeHole(vec3 wp, float soft, float prune) {
    vec3 cf = uFocus.xyz - uCamPos;
    float fl = max(length(cf), 0.001);
    vec3 cd = cf / fl;
    vec3 rel = wp - uCamPos;
    float along = dot(rel, cd);
    vec3 off = rel - cd * along;
    // the rider's window, by the rule the horse and the beasts keep (riderWindow in src/actors/horse-body.ts, kept
    // alike by hand): where a tree covers the rider a hole his own size opens in it, a cone from the lens that is
    // 0.6 m wide and 0.9 m tall where he is, open in its middle and soft over its outer 45 percent; and none in a
    // staged shot (uNearFade is 0 there). Not the old trees' hole of 2 to 3 m, which opened half a crown. A tree's
    // one difference: it opens right up to him (a bole he stands behind, a bough across his chest), where a body
    // leaves the last 1.7 m alone for his own horse.
    vec3 across = normalize(vec3(cd.z, 0.0, -cd.x) + vec3(1e-4, 0.0, 0.0));
    vec3 up = cross(across, cd);
    float w = length(vec2(dot(off, across) / 0.30, dot(off, up) / 0.45)) / max(along / fl, 0.05);
    float hole = min(uFocus.w, uNearFade) * (1.0 - smoothstep(0.55, 1.0, w)) * step(0.0, along) * (1.0 - smoothstep(fl - 0.9, fl + 0.4, along));
    float d = length(rel);
    // leaf cards read as paper against the lens: they go by 1.2 m and are whole by 3 (a spruce's by 1.6 and 2.8)
    float cut = 1.0 - smoothstep(mix(1.2, 1.6, prune), mix(3.0, 2.8, prune), d);
    // boughs that sweep the ground: in a thicket the low ones part round the rider, the crowns stay overhead
    cut = max(cut, prune * uPrune * (1.0 - smoothstep(7.0, 9.0, length(rel.xz))) * (1.0 - smoothstep(2.2, 3.2, rel.y)));
    hole = max(hole, cut * soft);
    // wood goes only when the lens is on it
    return max(hole, 1.0 - smoothstep(0.35, 0.8, d));
  }
`;

export interface LeafOpts {
  /** The low boughs part round the rider in a thicket (the spruce). */
  prune?: boolean;
  /** Snow lies on it above the snow line (the spruce). */
  snow?: boolean;
  /** The lean at the top as a share of the height at full wind. */
  sway?: number;
}

// (what differs between a spruce and a poplar is in uniforms, so every leaf in the zone is one shader program:
// a program is about 4 MB of a phone's page, docs/FEEL.md)
const leafUniforms = (k: TreeKit, atlas: TreeAtlas, o: LeafOpts): Record<string, THREE.IUniform> => ({
  ...globalUniforms(),
  ...TREE_UNIFORMS,
  uBase: k.maps[`${atlas}_base`],
  uNrm: k.maps[`${atlas}_nrm`],
  // x 1 the low boughs part round the rider, y 1 snow lies on it above the snow line
  uKind: { value: new THREE.Vector2(o.prune ? 1 : 0, o.snow ? 1 : 0) },
  uSwayK: { value: new THREE.Vector3(o.sway ?? 0.06, atlas === 'conifer' ? 0.05 : 0.09, atlas === 'conifer' ? 0.012 : 0.03) },
  // x thin, y roughness, z the leaf map's tilt, w wrap
  uLeafK: { value: atlas === 'conifer' ? new THREE.Vector4(0.3, 0.85, 0.55, 0.45) : new THREE.Vector4(0.75, 0.62, 0.6, 0.5) },
  // x how far toward the sun a leaf looks for its cast shade, as a share of the tree's height (about half the
  // crown's radius: the crown's sunward half is in the sun, its far half in its own shade); y the sun that still
  // comes down through the leaves above, as a share (a crown's shade is flecked, never shut)
  uShadeK: { value: atlas === 'conifer' ? new THREE.Vector2(0.1, 0.3) : new THREE.Vector2(0.13, 0.22) },
});

/** The leaves of a broadleaf or the needles of a spruce: cards cut from their atlas, lit as a crown. */
export function leafMaterial(k: TreeKit, atlas: TreeAtlas, o: LeafOpts = {}): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: leafUniforms(k, atlas, o),
    vertexShader: /* glsl */ `
      ${GLSL_COMMON}
      ${VERT_PARS}
      uniform vec2 uShadeK;
      varying vec3 vNormal;
      varying float vAo;
      varying float vPush;
      void main() {
        ${VERT_MOVE}
        vNormal = normalize(mat3(m) * normal);
        vAo = aTree.w;
        vPush = tall * uShadeK.x;
        // each tree a little its own green
        float hv = hash12(origin.xz * 0.37);
        float hv2 = hash12(origin.zx * 0.91 + 3.0);
        vColor.rgb *= 1.0 + (hv - 0.5) * 0.34;
        vColor.rgb = mix(vColor.rgb, vColor.rgb * vec3(1.12, 1.0, 0.8), (hv2 - 0.5) * 0.5);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      ${GLSL_SHADOW}
      ${GLSL_LIGHT}
      uniform sampler2D uBase;
      uniform sampler2D uNrm;
      uniform float uA2C;
      uniform vec4 uLeafK;
      uniform vec2 uShadeK;
      uniform vec2 uKind;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec2 vUv;
      varying vec4 vColor;
      varying float vAo;
      varying float vPush;
      ${FRAG_HOLE}
      void main() {
        vec4 base = texture2D(uBase, vUv);
        // (a vertex of plain-coloured wood reads no map: vColor.a is 0 there)
        float leaf = vColor.a;
        float cov = mix(1.0, base.a, leaf);
        float dith = fract(dot(gl_FragCoord.xy, vec2(0.7548777, 0.5698403)));
        if (treeHole(vWorld, leaf, uKind.x) > treeGrain()) discard;
        // (Gate 4, B7: near trees read as flat green cards under a low bough) a card the lens sees edge on is a
        // smear of stretched leaves, a plane's edge: near the lens it thins out as it turns its edge, so what is
        // left is the sprays seen open, layered over each other. Far off a crown keeps every card for its mass
        {
          vec3 rel = vWorld - uCamPos;
          float dl = length(rel);
          vec3 fn = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
          float open = abs(dot(fn, rel / max(dl, 1e-3)));
          float edgeOn = (1.0 - smoothstep(0.1, 0.32, open)) * (1.0 - smoothstep(9.0, 16.0, dl)) * leaf;
          if (edgeOn > treeGrain() * 0.98 + 0.01) discard;
        }
        // the cut (the graphics bible, 6.11): near, the map's edge sharpened to a pixel; far, where a leaf is
        // smaller than a pixel, the map's own averaged cover, as a share of the pixel's samples
        vec2 tx = vUv * vec2(textureSize(uBase, 0));
        float lod = 0.5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx))) + 1e-8);
        float farK = smoothstep(1.0, 3.0, lod);
        // (a crown keeps its mass as it shrinks: the averaged cover is raised with each halving past the first)
        float a = mix(saturate((cov - 0.42) / max(fwidth(cov), 1e-4) + 0.5), saturate(cov * (1.3 + 0.3 * clamp(lod - 1.0, 0.0, 4.0))), farK);
        // (where the frame has one sample a pixel the far cover is dithered instead)
        if (a < mix(mix(0.5, 0.2 + 0.6 * dith, farK), 0.03, uA2C)) discard;

        vec3 alb = mix(vColor.rgb, base.rgb * vColor.rgb, leaf);
        vec3 N = normalize(vNormal);
        // (deep in the crown the sky is shut out, and the leaves round a leaf still light it)
        float ao = 0.3 + 0.7 * vAo;
        float thin = uLeafK.x * leaf;
        vec3 Nl = N;
        if (uDetail > 0.5) {
          // the leaf map: each leaf's own tilt on the crown's roundness, the shade of leaf on leaf, and how thin
          vec4 nt = texture2D(uNrm, vUv);
          // (near the lens each leaf turns twice as far from the crown's roundness: one spray is many leaves
          // catching the light each its own way, not one lit sheet)
          float nearLeaf = 1.0 - smoothstep(4.0, 12.0, length(vWorld - uCamPos));
          vec2 t = (nt.rg * 2.0 - 1.0) * (uLeafK.z * leaf * (1.0 - farK) * (1.0 + nearLeaf));
          t *= min(1.0, 0.9 / max(length(t), 1e-4));
          Nl = nrmMap(N, vWorld, vUv, vec3(t, sqrt(max(1.0 - dot(t, t), 0.0))));
          ao *= mix(1.0, nt.b, leaf);
          thin *= nt.a;
        } else {
          thin *= 0.8;
          ao *= 0.9;
        }
        if (uKind.y > 0.5) {
          float bn = texture2D(uNoiseTex, vWorld.xz * 0.06).g;
          float snowLine = smoothstep(96.0, 124.0, vWorld.y + (bn - 0.5) * 30.0);
          // (the normal rounds the crown and mostly looks up: snow by it alone whitens the whole tree. It lies on
          // the boughs' lit tops, which the map has lighter, and never covers them)
          float sn = snowLine * smoothstep(0.45, 0.9, N.y + (bn - 0.5) * 0.4) * 0.7 * mix(1.0, smoothstep(0.03, 0.2, luma(base.rgb)), leaf);
          alb = mix(alb, hex(244., 247., 255.), sn);
          thin *= 1.0 - sn;
        }
        Surface s = surface(alb, Nl);
        s.rough = uLeafK.y;
        s.wrap = uLeafK.w * leaf;
        s.thin = thin;
        s.ao = ao;
        // the normal rounds the whole crown, so most of it looks along the crown's edge: an edge of sky there would
        // blue the whole shade side. A leaf's edge is its own green
        s.edge = 1.0;
        float sh = cloudShadow(vWorld);
        // cast shade is read from a place toward the sun, clear of the leaves next to this one: the shadow map
        // cannot tell a crown's sunward leaves from each other, and without this the lit half is blotched black
        if (length(vWorld.xz - uCamPos.xz) < uShadowParams.z) sh *= mix(uShadeK.y, 1.0, sunShadow(vWorld + uSunDir * vPush + N * 0.25, dot(N, uSunDir)));
        s.shadow = sh;
        vec3 col = lightSurface(s, vWorld);
        // (Gate 4, B9 night, pass 2: a wood by night was one flat dark) the moon's side of each crown takes a cold
        // light, by the crown's roundness, so tree stands apart from tree; at its edge a third of a body's moon rim
        {
          float mside = smoothstep(-0.2, 0.7, dot(N, uSunDir));
          float mrim = pow(1.0 - saturate(abs(dot(N, normalize(uCamPos - vWorld)))), 2.4);
          col += (alb * 0.8 + 0.012) * vec3(0.4, 0.54, 0.95) * (mside * 0.5 + mrim * 0.2 * mside) * mix(0.45, 1.0, sh) * ao * uWeather.z;
        }
        gl_FragColor = vec4(applyHaze(col, vWorld), a);
      }`,
    side: THREE.DoubleSide,
  });
  mat.alphaToCoverage = true;
  return mat;
}

/** What a tree's leaves throw on the shadow map: the same cards, cut by the same map (dappled, not a slab). */
export function leafShadowMaterial(k: TreeKit, atlas: TreeAtlas, o: LeafOpts = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: leafUniforms(k, atlas, o),
    vertexShader: /* glsl */ `
      ${GLSL_COMMON}
      ${VERT_PARS}
      void main() {
        ${VERT_MOVE}
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform sampler2D uBase;
      varying vec3 vWorld;
      varying vec2 vUv;
      varying vec4 vColor;
      void main() {
        float cov = mix(1.0, texture2D(uBase, vUv).a, vColor.a);
        // (the map is far smaller than a shadow texel here: its averaged cover is kept as a share of texels, by a
        // pattern fixed in the world so the shade does not crawl)
        if (cov * 1.15 < 0.15 + 0.7 * hash12(floor(vWorld.xz * 14.0) + floor(vWorld.y * 14.0) * 7.3)) discard;
        gl_FragColor = vec4(1.0);
      }`,
    side: THREE.DoubleSide,
    colorWrite: false,
  });
}

/** A near tree's wood: the bole and limbs in their bark, furrows by a normal map. */
export function barkMaterial(k: TreeKit, bark: TreeBark, o: { sway?: number } = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...globalUniforms(),
      ...TREE_UNIFORMS,
      uBase: k.maps[`bark_${bark}_base`],
      uNrm: k.maps[`bark_${bark}_nrm`],
      uSwayK: { value: new THREE.Vector3(o.sway ?? 0.06, bark === 'spruce' ? 0.05 : 0.09, 0) },
    },
    vertexShader: /* glsl */ `
      ${GLSL_COMMON}
      ${VERT_PARS}
      varying vec3 vNormal;
      varying float vAo;
      varying vec3 vOrigin;
      void main() {
        ${VERT_MOVE}
        vNormal = normalize(mat3(m) * normal);
        vAo = aTree.w;
        vOrigin = origin;
        float hv = hash12(origin.xz * 0.37);
        vColor.rgb *= 1.0 + (hv - 0.5) * 0.3;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      ${GLSL_SHADOW}
      ${GLSL_LIGHT}
      uniform sampler2D uBase;
      uniform sampler2D uNrm;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec2 vUv;
      varying vec4 vColor;
      varying float vAo;
      varying vec3 vOrigin;
      ${FRAG_HOLE}
      void main() {
        if (treeHole(vWorld, 0.0, 0.0) > treeGrain()) discard;
        vec3 N = normalize(vNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 alb = texture2D(uBase, vUv).rgb * vColor.rgb;
        float ao = vAo;
        vec3 Nm = N;
        if (uDetail > 0.5) {
          vec4 nt = texture2D(uNrm, vUv);
          vec2 t = (nt.rg * 2.0 - 1.0) * 0.9;
          Nm = nrmMap(N, vWorld, vUv, vec3(t, sqrt(max(1.0 - dot(t, t), 0.05))));
          ao *= nt.b;
        } else {
          ao *= 0.85;
        }
        // where it meets the ground it is stained with the earth and the damp
        float foot = 1.0 - smoothstep(0.0, 0.9, vWorld.y - vOrigin.y);
        alb *= mix(1.0, 0.72, foot);
        ao *= mix(1.0, 0.7, foot * foot);
        Surface s = surface(alb, Nm);
        s.rough = 0.9;
        s.ao = ao;
        s.edge = 0.6;
        float sh = cloudShadow(vWorld);
        if (length(vWorld.xz - uCamPos.xz) < uShadowParams.z) sh *= sunShadow(vWorld + N * 0.08, dot(N, uSunDir));
        s.shadow = sh;
        vec3 col = lightSurface(s, vWorld);
        gl_FragColor = vec4(applyHaze(col, vWorld), 1.0);
      }`,
  });
}
