import { PaintLoader } from './paint-stream.ts';
/**
 * Authored models: skinned, Draco-compressed .glb files built by the Blender scripts in art/
 * (see art/build.py), each with one painted texture.
 *
 * A model is one SkinnedMesh on a skeleton of plainly named bones with no rest rotation, so the
 * procedural animation code poses bones exactly as it used to pose pivot groups. The texture is
 * a value map multiplied by a per-instance palette (the vertex's `slot` picks the entry), which
 * is how one mite model serves every variant and one body serves every townsperson.
 *
 * `loadModels` must finish before `instantiate` is called; the game does it behind the loading
 * screen.
 */
import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { loadstats } from '../core/loadstats.ts';
import { WorldMaterial } from './material.ts';
import { makeModelGrain } from './modelgrain.ts';
import type { WorldMatOpts } from './material.ts';

/** Palette slots, in the order art/lib/kit.py writes them. Keep both in step. */
export const SLOTS = [
  'fixed', 'body', 'body2', 'steel', 'dark', 'rubber', 'glow', 'glow2', 'trim', 'wood', 'woodDark',
  'skin', 'hair', 'top', 'bottom', 'accent', 'boots', 'top2', 'glove', 'iris', 'cloth2', 'leather',
] as const;
export type Slot = (typeof SLOTS)[number];
export type Palette = Partial<Record<Slot, number>>;
const PAL_N = 24;
const HAIR_SLOT = SLOTS.indexOf('hair').toFixed(1);
// Hair uses the atlas alpha for fibre coverage. Elsewhere it represents exposed alloy.
const hairSlot = `abs(vModelSlot - ${HAIR_SLOT}) < .25`;
const fibreCutoff = '.42';
/** The painter stores values scaled by this so highlights have headroom (art/lib/paint.py). */
const HEADROOM = 0.8;

/** Every model the game uses, one art/ script each (art/build.py). */
export const MODEL_NAMES = [
  'mite', 'pallet', 'drone', 'sentry', 'riveter', 'welder', 'foreman', 'warden', 'titan',
  'rook', 'folk', 'adv', 'fparms',
  'swords', 'spears', 'bows', 'guns', 'board',
] as const;
export type ModelName = (typeof MODEL_NAMES)[number];
/** Residents and the player load before play. Roaming adventurers get their bodies on the
 * existing simulation queue. Travel waits for the two interior bosses before entry. */
export const LATE_MODELS: readonly ModelName[] = ['adv', 'titan', 'warden'];
export const BOOT_MODELS: readonly ModelName[] = MODEL_NAMES.filter((n) => !LATE_MODELS.includes(n));

interface Asset {
  name: string;
  /** template hierarchy: skeleton root(s) plus the skinned mesh */
  scene: THREE.Object3D;
  texture: THREE.Texture;
  tris: number;
  sphere: THREE.Sphere;
  /** some triangles are marked fine-only or far-only (see LOD below) */
  lod: boolean;
}
const assets = new Map<string, Asset>();

/** Site root: the dev server serves from '/', the built site from wherever index.html lives. */
const ROOT = false ? '/' : new URL('./', document.baseURI).href;

let castTexture: THREE.Texture | undefined;
const castReady = { value: 0 };
function sharedCastPaint() {
  if (!castTexture) {
    castTexture = new PaintLoader().load(ROOT + 'tex/cast-faces.webp', () => { castReady.value = 1; });
    castTexture.flipY = false;
    castTexture.colorSpace = THREE.SRGBColorSpace;
    castTexture.anisotropy = 4;
  }
  return castTexture;
}

/**
 * The world material reading a model's own painted texture instead of the shared texture array.
 * Everything downstream (sun, shadows, fog, rim, character fill, hit flash) is inherited: only
 * the albedo / roughness / metalness inputs and the vertex tint are swapped.
 *   texture rgb  painted value, multiplied by the palette colour of the vertex's slot
 *   texture a    paint coverage; where it falls to 0 the paint has chipped to bare metal
 */
export class ModelMaterial extends WorldMaterial {
  private static grain = makeModelGrain();
  palette = { value: new Float32Array(PAL_N * 3).fill(1 / HEADROOM) };
  forgeFinish = { value: 0 };
  map2 = { value: null as THREE.Texture | null };
  /** the shade a hat's brim lays on the face: the brim's height in the model's rest pose, and how deep the shade is (0 = no brim) */
  brim = { value: new THREE.Vector2(0, 0) };
  /** the height of the head's centre in the model's rest pose (0 = not a person): the face's regions are found from it */
  headY = { value: 0 };
  private readonly groom: boolean = false;
  private readonly skinRow?: number;
  constructor(texture: THREE.Texture, o: WorldMatOpts = {}, groom = false, skinRow?: number) {
    super({ rim: true, ...o }); this.groom = groom; this.skinRow = skinRow;
    this.map2.value = texture;
    const cast = skinRow === undefined ? undefined : sharedCastPaint();
    const base = this.onBeforeCompile;
    this.onBeforeCompile = (sh, renderer) => {
      base.call(this, sh, renderer);
      sh.uniforms.uGrain = { value: ModelMaterial.grain };
      sh.uniforms.uModelMap = this.map2; sh.uniforms.uPal = this.palette;
      sh.uniforms.uForgeFinish = this.forgeFinish;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
attribute vec3 aMRE; attribute float aSlot; uniform vec3 uPal[${PAL_N}]; varying vec2 vMR; varying float vModelSlot;`)
        .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
vModelSlot = mod(aSlot + 0.5, 32.0) - 0.5; vMR = aMRE.xy; vEmit = aMRE.z; vColor.rgb = uPal[int(mod(aSlot + 0.5, 32.0))];`);
      if (cast) {
        sh.uniforms.uCastMap = { value: cast };
        sh.uniforms.uCastRow = { value: skinRow };
        sh.uniforms.uCastReady = castReady;
        sh.uniforms.uBrim = this.brim; sh.uniforms.uHeadY = this.headY;
        sh.vertexShader = sh.vertexShader.replace('#include <common>',
          '#include <common>\nattribute vec2 aSkinChart; varying vec2 vSkinChart; varying float vRestY; varying vec3 vRest;')
          .replace('#include <uv_vertex>', '#include <uv_vertex>\nvSkinChart = aSkinChart; vRestY = position.y; vRest = position;');
      }
      const f0 = sh.fragmentShader;
      sh.fragmentShader = f0
        .replace('#include <common>', /* glsl */ `#include <common>
${cast ? 'uniform sampler2D uCastMap; uniform float uCastRow, uCastReady; uniform vec2 uBrim; uniform float uHeadY; varying vec2 vSkinChart; varying float vRestY; varying vec3 vRest;' : ''}
uniform sampler2D uModelMap, uGrain; uniform float uForgeFinish; varying vec2 vMR; varying float vModelSlot;`)
        // The atlas alpha is paint coverage. Apply the palette here once so a
        // worn-through texel shows its baked steel and intact pigment keeps its dye.
        .replace('#include <color_fragment>', 'diffuseColor.a *= vColor.a;')
        .replace(/gTA = texture\(uTexA[^;]*;/, /* glsl */ `vec4 mt = texture2D(uModelMap, vWUv);
  ${cast ? `if (uCastReady>.5 && vSkinChart.x>.001) {
    mt = vec4(texture2D(uCastMap,vec2(vSkinChart.x,(vSkinChart.y+uCastRow)*.25)).rgb,1.);
  }` : ''}
  ${groom ? `if (${hairSlot}) {
    if (mt.a < ${fibreCutoff}) discard;
    mt.a = 1.0;
  }` : ''}
  float mPaint = smoothstep(0.02, 0.9, mt.a);
  diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb, mPaint);
  ${cast ? `// under a brim the brow is in its shade, deepest at the brim and gone by the cheek; the sky still fills it a little blue
  // (a brim's shade is the hat's own shadow, warm and dark, not sky blue: deepest across the brow and the
  // sockets, fading out down the cheeks)
  // (and deep enough to be seen: a brow the sun lights most, shaded only to the cheeks' own value, reads as no shade at all)
  if (vSkinChart.x>.001) diffuseColor.rgb *= mix(vec3(1.0), vec3(.27,.22,.24), uBrim.y*smoothstep(uBrim.x-.18,uBrim.x-.05,vRestY));` : ''}
  // Exposed alloy takes the smith's finish. Recesses retain their patina.
  float dressed = uForgeFinish*smoothstep(.65,.9,vMR.x)*smoothstep(.045,.37,dot(mt.rgb,vec3(.21,.72,.07)));
  vec3 alloy = mt.rgb + dressed*(vec3(.13,.14,.14) + mt.rgb*.09);
  float rough = mix(.42,vMR.y,mPaint);
  gTA = vec4(alloy, mix(rough,max(.17,rough*.54),dressed));`)
        .replace(/gTN = texture\(uTexN[^;]*;/, /* glsl */ `// Only close surfaces need grain. The material slots keep eyes and skin smooth.
  vec2 relief = vec2(0.0);
  float metal = max(vMR.x,1.0-mPaint);
  float woven = (vModelSlot>=12.9 && vModelSlot<=18.1 || abs(vModelSlot-20.0)<.1) ? 1.0 : 0.0;
  float range = 1.0-smoothstep(2.0,10.0,length(vViewPosition));
  if (range>0.0 && (woven>.5 || metal>.35)) {
    vec4 tile=texture2D(uGrain,vWUv*18.0);
    relief=range*mix((tile.ba-.5)*.30,(tile.rg-.5)*.32,woven);
  }
  // Skin at talking distance is not one finish: pores break the sheen on cheek, nose and brow, finer and
  // tighter than any weave, and gone by three metres. (Lips and lids carry their own gloss from the model.)
  float pores = (abs(vModelSlot-11.0)<.25 ? 1.0 : 0.0) * (1.0-smoothstep(1.1,3.2,length(vViewPosition)));
  if (pores>0.0) {
    vec4 fine=texture2D(uGrain,vWUv*52.0), wide=texture2D(uGrain,vWUv*17.0+.37);
    relief=pores*((fine.ba-.5)*.20+(wide.ba-.5)*.10);
    gTA.a=clamp(gTA.a*(1.0+pores*(fine.b-.5)*.7)-pores*.07,.2,1.0);
  }
  ${cast ? `// A face is several surfaces: lips are wet and red, lids thin and glossy with a cool hollow under the eye,
  // cheeks matt and flushed, nose and brow oily. Each is found from the head's rest pose, where the model puts them.
  if (uHeadY>0.0 && vSkinChart.x>.001) {
    vec3 q = vRest - vec3(0.0, uHeadY, 0.0);
    float ax = abs(q.x), front = smoothstep(.03,.075,q.z);
    float lipU = step(-.0925,q.y)*smoothstep(0.0,.003,-.0925+.0118*pow(max(0.0,1.0-pow(q.x/.042,2.0)),.8)-q.y);
    float lipL = step(q.y,-.0925)*smoothstep(0.0,.003,q.y-(-.0925-.0138*pow(max(0.0,1.0-pow(q.x/.039,2.0)),.7)));
    float lips = front*max(lipU,lipL);
    float lid = front*exp(-pow((ax-.061)/.03,2.0)-pow((q.y-.004)/.011,2.0));
    float hollow = front*exp(-pow((ax-.058)/.03,2.0)-pow((q.y+.036)/.011,2.0));
    float cheek = front*exp(-pow((ax-.088)/.036,2.0)-pow((q.y+.062)/.026,2.0));
    float oily = front*max(exp(-pow(q.x/.02,2.0)-pow((q.y+.045)/.03,2.0)), .8*exp(-pow(q.x/.06,2.0)-pow((q.y-.075)/.03,2.0)));
    // (in open shade a face still has form: the brow shades the socket, the nose shades the lip under it,
    // the lower lip shades the chin, and the cheek falls away under the cheekbone)
    float socket = front*exp(-pow((ax-.056)/.036,2.0)-pow((q.y-.008)/.015,2.0));
    float underNose = front*exp(-pow(q.x/.022,2.0)-pow((q.y+.071)/.008,2.0));
    float underLip = front*exp(-pow(q.x/.03,2.0)-pow((q.y+.121)/.01,2.0));
    float noseSide = front*exp(-pow((ax-.021)/.008,2.0)-pow((q.y+.04)/.026,2.0));
    float underCheek = exp(-pow((ax-.078)/.03,2.0)-pow((q.y+.092)/.03,2.0));
    gTA.rgb *= mix(vec3(1.0), vec3(.56,.5,.52), min(1.0, .62*socket + .5*underNose + .42*underLip + .3*noseSide + .26*underCheek));
    gTA.rgb *= mix(vec3(1.0), vec3(.9,.66,.64), .55*lips);
    gTA.rgb *= mix(vec3(1.0), vec3(.86,.8,.86), .5*hollow);
    gTA.rgb *= mix(vec3(1.0), vec3(1.07,.9,.87), .45*cheek);
    gTA.a = clamp(gTA.a - .3*lips - .2*lid - .14*oily + .1*cheek + .05*hollow, .2, 1.0);
  }
  // teeth stand behind the lips, in their shade: through a mouth just open they are a dim line, not a white row
  if (uHeadY>0.0 && vSkinChart.x<=.001) {
    vec3 q = vRest - vec3(0.0, uHeadY, 0.0);
    if (abs(q.x)<.04 && abs(q.y+.0925)<.024 && q.z>.04 && q.z<.125) gTA.rgb *= vec3(.4,.34,.33);
  }` : ''}
  gTN = vec4(.5+relief,metal,1.0);`);
      // a hit lights the rim and lifts the model; it never whites it out (docs/LOOK.md, Robots)
      sh.fragmentShader = sh.fragmentShader.replace('outgoingLight = mix(outgoingLight, uFlash.rgb, uFlash.a);', /* glsl */ `{
  float hitRim = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0);
  outgoingLight = mix(outgoingLight, outgoingLight * 1.3 + uFlash.rgb * (0.04 + 0.8 * hitRim), uFlash.a);
}
// A wet cornea always holds a small light: the sky over the viewer's shoulder. Without it an eye in shade,
// under a brim or at dusk, is a dull bead. (The cornea is the only skin-smooth, unmetalled surface this glossy.)
if (vMR.y < .16 && vMR.x < .1) {
  // (an iris in the shade of a brow still shows its colour: a black disc with a white spot is a doll's eye)
  float eyeLum = dot(diffuseColor.rgb, vec3(.3, .6, .1));
  // (an eye under a brim is in the brim's shade with the socket round it. Left out of that shade, the whites
  // and the glint stood bright in a dark socket: two lights in a mask)
  ${cast ? 'float brimEye = uBrim.y * smoothstep(uBrim.x-.18, uBrim.x-.05, vRestY);' : 'float brimEye = 0.0;'}
  outgoingLight *= mix(1.0, .52, brimEye);
  // (an upper lid stands a few millimetres proud of the ball and shades the top of it. An eye lit evenly from
  // lid to lid is a painted disc; the shade under the lid is what sets it back in the head)
  ${cast ? 'outgoingLight *= mix(1.0, .5, smoothstep(-.0115, -.0045, vRest.y - uHeadY));' : ''}
  outgoingLight += diffuseColor.rgb * .3 * (1.0 - smoothstep(.2, .55, eyeLum));
  // (the white of an eye sits back in its socket and is never the brightest thing on a face: left bright, it
  // rings the iris and the eye is glass)
  outgoingLight *= mix(1.0, .74, smoothstep(.45, .8, eyeLum));
  float glintEye = smoothstep(.4, .8, pow(saturate(dot(normal, normalize(vec3(-.2, .08, .98)))), 260.0));
  outgoingLight = mix(outgoingLight, vec3(.95, .93, .9), glintEye * .65 * (1.0 - .62 * brimEye));
}`);
      if (!sh.fragmentShader.includes('gTN = vec4(.5+relief,metal,1.0)')) console.warn('ModelMaterial: world shader changed shape; model textures are not applied');
    };
  }
  override customProgramCacheKey() { return super.customProgramCacheKey() + (this.groom ? '|model-hair' : '|model') + (this.skinRow === undefined ? '' : '|cast-skin'); }
  /** Set palette entries from 0xRRGGBB colours. */
  setPalette(p: Palette) {
    const a = this.palette.value;
    for (const k in p) {
      const i = SLOTS.indexOf(k as Slot), c = p[k as Slot];
      if (i < 0 || c === undefined) continue;
      _c.setHex(c);
      a[i * 3] = _c.r / HEADROOM; a[i * 3 + 1] = _c.g / HEADROOM; a[i * 3 + 2] = _c.b / HEADROOM;
    }
  }
}
const _c = new THREE.Color();

/** The same clipped tips cast the hero's shadow. The streamed atlas upgrades in place. */
function groomShadow(texture: THREE.Texture) {
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = shader => {
    shader.uniforms.uGroom = { value: texture };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSlot; varying float vModelSlot; varying vec2 vGroomUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvModelSlot = mod(aSlot + .5, 32.0) - .5; vGroomUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uGroom; varying float vModelSlot; varying vec2 vGroomUv;')
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\nif (${hairSlot} && texture2D(uGroom,vGroomUv).a < ${fibreCutoff}) discard;`);
  };
  return depth;
}

let gltfLoader: GLTFLoader | null = null;
function loader() {
  if (gltfLoader) return gltfLoader;
  const draco = new DRACOLoader();
  draco.setDecoderPath(ROOT + 'draco/');
  gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(draco);
  return gltfLoader;
}
/** The game's one glTF + Draco loader, for other kinds of authored geometry (world/pieces.ts). */
export function sharedLoader(): GLTFLoader { return loader(); }

async function loadOne(name: string, maxAniso: number): Promise<Asset> {
  // the loading screen counts these: the mesh reports bytes as they stream, the texture when it lands
  const tg = loadstats.begin(`${ROOT}models/${name}.glb`, 'models', `${name} model`), tt = loadstats.begin(`${ROOT}models/${name}.webp`, 'models', `${name} paint`);
  const [gltf, texture] = await Promise.all([
    loader().loadAsync(`${ROOT}models/${name}.glb`, (e) => tg.progress(e.loaded, e.total)).then((r) => { tg.end(); return r; }, (e) => { tg.end(false); throw e; }),
    (LATE_MODELS.includes(name as ModelName) ? new THREE.TextureLoader() : new PaintLoader()).loadAsync(`${ROOT}models/${name}.webp`).then((r) => { tt.end(); return r; }, (e) => { tt.end(false); throw e; }),
  ]);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(4, maxAniso);
  texture.premultiplyAlpha = false;
  texture.needsUpdate = true;
  let mesh: THREE.SkinnedMesh | null = null;
  gltf.scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh; });
  if (!mesh) throw new Error(`model ${name}: no skinned mesh`);
  const m = mesh as THREE.SkinnedMesh, g = m.geometry;
  // the exporter's custom attributes arrive lower-cased
  const mre = g.getAttribute('_mre'), slot = g.getAttribute('_slot');
  const skinChart = g.getAttribute('uv1');
  if (skinChart) g.setAttribute('aSkinChart', skinChart);
  if (!mre || !slot) throw new Error(`model ${name}: missing shading attributes`);
  g.setAttribute('aMRE', mre); g.setAttribute('aSlot', slot);
  g.deleteAttribute('_mre'); g.deleteAttribute('_slot');
  g.computeBoundingSphere();
  const sphere = g.boundingSphere!.clone();
  m.castShadow = true; m.receiveShadow = true;
  let lod = false;
  for (let i = 0; i < slot.count && !lod; i++) lod = slot.getX(i) > 31.5;
  return { name, scene: gltf.scene, texture, tris: (g.index ? g.index.count : g.getAttribute('position').count) / 3, sphere, lod };
}

/** Download and decode models. `progress(done, total)` fires as each one lands. */
export async function loadModels(names: readonly string[] = MODEL_NAMES, maxAniso = 4, progress?: (done: number, total: number, name: string) => void): Promise<void> {
  const need = names.filter((n) => !assets.has(n));
  let done = 0;
  await Promise.all(need.map(async (n) => {
    // a second request for a model already on its way waits for the first instead of fetching again
    let p = inflight.get(n);
    if (!p) {
      // a model that is not built yet must not stop the game: whoever needs it checks hasModel
      p = loadOne(n, maxAniso).then((a) => { assets.set(n, a); }, (e) => { console.warn(`model ${n} not loaded:`, (e as Error)?.message ?? e); });
      inflight.set(n, p);
      void p.then(() => inflight.delete(n));
    }
    await p;
    progress?.(++done, need.length, n);
  }));
}
const inflight = new Map<string, Promise<void>>();
export function hasModel(name: string): boolean { return assets.has(name); }

export interface ModelInstance {
  /** add this to the scene graph; origin and axes are the model's own (feet at 0, facing +Z) */
  root: THREE.Object3D;
  mesh: THREE.SkinnedMesh;
  bones: Record<string, THREE.Bone>;
  material: ModelMaterial;
  tris: number;
  /** the same surface without its fine-only detail: for far stand-ins and baked copies */
  low(): THREE.BufferGeometry;
}

export interface InstanceOpts {
  /** Row of the shared face atlas for residents and adventurers. */
  skinRow?: number;
  /** beyond this many metres from the camera the instance stops casting a sun shadow (the contact shadow carries it). Default grows with the model's size. */
  shadowDist?: number;
  /** beyond this many metres the fine-only detail is dropped. Default grows with the model's size. */
  lodDist?: number;
  /**
   * Draw the sun shadow from the low level at any distance (a shadow never shows the fine detail).
   * The instance's geometry then holds both levels in one index, so nothing may read its index as
   * one surface: not for a body whose geometry is re-indexed elsewhere (the hero's first-person cut).
   */
  shadowLow?: boolean;
}

/*
 * LOD. A triangle's vertices can carry a level flag in the upper part of their slot value
 * (art/lib/kit.py, brush `lod`): +32 marks fine-only detail (bolts, fingers, cables: dropped
 * when the instance is far or baked), +64 marks its far-only stand-in (a mitt for the fingers).
 */
const trimmed = new Map<string, { geo: THREE.BufferGeometry; tris: number }>();
/** The asset's geometry at one detail level, without the triangles skinned to the bones `hide` rejects (shared attributes, own index). */
function trimmedGeometry(a: Asset, mesh: THREE.SkinnedMesh, hide: ((bone: string) => boolean) | undefined, low: boolean): { geo: THREE.BufferGeometry; tris: number } {
  const bones = mesh.skeleton.bones;
  const gone = new Set<number>();
  if (hide) bones.forEach((b, i) => { if (hide(b.name)) gone.add(i); });
  const src = mesh.geometry;
  if (!gone.size && !a.lod && !low) return { geo: src, tris: a.tris };
  const key = `${a.name}|${low ? 'low' : 'full'}|${[...gone].join(',')}`;
  let hit = trimmed.get(key);
  if (!hit) {
    const ix = src.index!, sk = src.getAttribute('skinIndex'), slot = src.getAttribute('aSlot');
    const drop = low ? 1 : 2;
    const keep: number[] = [];
    for (let i = 0; i < ix.count; i += 3) {
      const v = ix.getX(i);
      if (gone.has(sk.getX(v)) || Math.floor((slot.getX(v) + 0.5) / 32) === drop) continue;
      keep.push(v, ix.getX(i + 1), ix.getX(i + 2));
    }
    const geo = new THREE.BufferGeometry();
    if (low) {
      // the low level is also what gets baked into unskinned stand-ins, so it carries only its own vertices
      const map = new Int32Array(src.getAttribute('position').count).fill(-1);
      let n = 0;
      for (let i = 0; i < keep.length; i++) { if (map[keep[i]] < 0) map[keep[i]] = n++; keep[i] = map[keep[i]]; }
      for (const k in src.attributes) {
        const a0 = src.attributes[k] as THREE.BufferAttribute, sz = a0.itemSize;
        const arr = new (a0.array.constructor as new (n: number) => THREE.TypedArray)(n * sz);
        for (let v = 0; v < map.length; v++) { const t = map[v]; if (t >= 0) for (let c = 0; c < sz; c++) arr[t * sz + c] = a0.array[v * sz + c]; }
        geo.setAttribute(k, new THREE.BufferAttribute(arr, sz, a0.normalized));
      }
    } else for (const k in src.attributes) geo.setAttribute(k, src.attributes[k]);
    geo.setIndex(keep);
    geo.boundingSphere = src.boundingSphere!.clone();
    geo.boundingBox = src.boundingBox ? src.boundingBox.clone() : null;
    hit = { geo, tris: keep.length / 3 };
    trimmed.set(key, hit);
  }
  return hit;
}

const duals = new Map<string, { geo: THREE.BufferGeometry; nFull: number; nLow: number }>();
/** Both levels in one index, full first: the main pass draws the front range, the shadow pass the back one. */
function dualGeometry(a: Asset, mesh: THREE.SkinnedMesh, hide: ((bone: string) => boolean) | undefined) {
  const bones = mesh.skeleton.bones, gone = new Set<number>();
  if (hide) bones.forEach((b, i) => { if (hide(b.name)) gone.add(i); });
  const key = `${a.name}|${[...gone].join(',')}`;
  let hit = duals.get(key);
  if (!hit) {
    const src = mesh.geometry, ix = src.index!, sk = src.getAttribute('skinIndex'), slot = src.getAttribute('aSlot');
    const full: number[] = [], low: number[] = [];
    for (let i = 0; i < ix.count; i += 3) {
      const v = ix.getX(i);
      if (gone.has(sk.getX(v))) continue;
      const lod = Math.floor((slot.getX(v) + 0.5) / 32);
      if (lod !== 2) full.push(v, ix.getX(i + 1), ix.getX(i + 2));
      if (lod !== 1) low.push(v, ix.getX(i + 1), ix.getX(i + 2));
    }
    const geo = new THREE.BufferGeometry();
    for (const k in src.attributes) geo.setAttribute(k, src.attributes[k]);
    const all = full.concat(low);
    geo.setIndex(new THREE.BufferAttribute(src.getAttribute('position').count > 65535 ? new Uint32Array(all) : new Uint16Array(all), 1));
    geo.setDrawRange(0, full.length);
    geo.boundingSphere = src.boundingSphere!.clone();
    geo.boundingBox = src.boundingBox ? src.boundingBox.clone() : null;
    hit = { geo, nFull: full.length, nLow: low.length };
    duals.set(key, hit);
  }
  return hit;
}

/**
 * A fresh, independently posable copy: shares geometry and texture, owns its skeleton and its
 * material uniforms (palette, flash, rim, emission). `hide` names bones whose geometry this
 * instance does not want (variant dressing, unworn outfit pieces): those triangles are dropped.
 */
export function instantiate(name: string, palette: Palette = {}, hide?: (bone: string) => boolean, cullScale = 1.8, opts: InstanceOpts = {}): ModelInstance {
  const a = assets.get(name);
  if (!a) throw new Error(`model ${name} is not loaded`);
  const root = cloneSkinned(a.scene);
  let mesh!: THREE.SkinnedMesh;
  const bones: Record<string, THREE.Bone> = {};
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh;
    else if ((o as THREE.Bone).isBone) bones[o.name] = o as THREE.Bone;
  });
  const groom = name === 'rook' || name === 'folk' || name === 'adv';
  const material = new ModelMaterial(a.texture, {}, groom, mesh.geometry.hasAttribute('aSkinChart') ? opts.skinRow : undefined);
  if (groom) mesh.customDepthMaterial = groomShadow(a.texture);
  material.setPalette(palette);
  mesh.material = material;
  // the levels are cut from the asset's own geometry, whatever this instance's mesh is switched to later
  const template = { geometry: mesh.geometry, skeleton: mesh.skeleton } as THREE.SkinnedMesh;
  const dual = opts.shadowLow && a.lod ? dualGeometry(a, template, hide) : null;
  const full = dual ? { geo: dual.geo, tris: dual.nFull / 3 } : trimmedGeometry(a, template, hide, false);
  if (dual) {
    mesh.onBeforeShadow = (_r, _o, _c, _sc, geo) => { if (geo === dual.geo) geo.setDrawRange(dual.nFull, dual.nLow); };
    mesh.onAfterShadow = (_r, _o, _c, _sc, geo) => { if (geo === dual.geo) geo.setDrawRange(0, dual.nFull); };
  }
  let lowGeo: THREE.BufferGeometry | null = null;
  const low = () => (lowGeo ??= trimmedGeometry(a, template, hide, true).geo);
  mesh.geometry = full.geo;
  // bones move the surface well outside the rest pose (lunges, jumps), so cull against a fat sphere
  mesh.boundingSphere = new THREE.Sphere(a.sphere.center.clone(), a.sphere.radius * cullScale);
  // far instances: no sun shadow of their own, and no fine detail. Decided as the main pass draws
  // the mesh, so it applies from the next frame on (shadow pass included).
  const shadowDist = opts.shadowDist ?? 16 + a.sphere.radius * 8, lodDist = opts.lodDist ?? 16 + a.sphere.radius * 10;
  if (Number.isFinite(shadowDist) || (a.lod && Number.isFinite(lodDist))) {
    const m = mesh;
    m.onBeforeRender = (_r, _s, camera) => {
      const e = m.matrixWorld.elements, c = camera.matrixWorld.elements;
      const dx = e[12] - c[12], dy = e[13] - c[13], dz = e[14] - c[14], d2 = dx * dx + dy * dy + dz * dz;
      const sx = Math.hypot(e[0], e[1], e[2]);
      m.castShadow = d2 < shadowDist * shadowDist * sx * sx;
      if (a.lod) { const g = d2 > lodDist * lodDist * sx * sx ? low() : full.geo; if (m.geometry !== g) m.geometry = g; }
    };
  }
  return { root, mesh, bones, material, tris: full.tris, low };
}
