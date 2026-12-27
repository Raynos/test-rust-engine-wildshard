// @ts-nocheck
/**
 * The Blender kit (lane K, docs/REMASTER-PLAN.md Phase 4c): props and buildings modelled by bpy scripts
 * (tools/blender/sets/*.py), baked (Cycles occlusion, bevel flags, glow) and shipped as meshopt GLBs in
 * public/models/kit/. No materials, no UVs: each vertex carries a base colour (COLOR_0) and a bake
 * (_BAKE: occlusion, bevel, glow, painted tile) that `finish` turns into the vertex colour the site material reads,
 * so a piece merges into its site's one mesh and costs triangles, never a draw.
 *
 * A Site places a piece with `site.piece(name, matrix, code)` (models/kit.ts): `code` is the primitive
 * it replaces, which still lays the colliders, lights, anchors and flights; only its drawing is dropped.
 * Without the kit (`?look=old`, the node tests, a failed download) `code` draws as before.
 *
 * `loadKit` must settle before the sites are built (game.ts awaits it). `?kit=0` leaves it out (A/B shots).
 */
import * as THREE from 'three';
import { roomFile } from '../../../cuts/files.ts';
import { LOOK_NEW } from '../look.ts';
import { loadGlb } from '../fetchPacked.ts';
import { pageTier } from '../tier.ts';
import { KIT_BAKE } from './bakeLook.ts';
import { addAtlas, buildAtlas } from './atlas.ts';

/** a piece as flat triangle arrays in its own space: positions, normals, finished linear colours */
interface KitPiece { pos: Float32Array; nor: Float32Array; col: Float32Array; tile: Uint8Array; kit: Float32Array | null; tris: number; used: number; /** half its box's diagonal, m */ r: number; /** some of it glows */ lit: boolean }

const pieces = new Map<string, KitPiece>();
/**
 * The far kit, desktop only: every piece's phone LOD, shaded from its vertex bake (no atlas). A site a long way
 * from the lens draws from these and leaves its smallest pieces out (`placeKit(.., .., true)`, render/sites.ts):
 * Port Barnacle is 297k triangles close to, and it was drawn in full from the camp, 334 m off.
 * It is fetched after the first frames, in idle time (`loadFarKit`), so the first load is no slower: a site
 * draws whole until its far geometry is built. `?sitefar=0` leaves the far kit out (A/B shots).
 */
const farPieces = new Map<string, KitPiece>();
/** a piece smaller than this (half its box's diagonal, m, as placed) is left out of a far site: a crate, a barrel, a
 *  sack, a tub of flowers: three or four pixels at 160 m. One that glows stays: a lamp is a point of light at night. */
const FAR_SMALL = 0.8;
const SETS = ['camp', 'port', 'deep', 'rocks'];

export { KIT_BAKE } from './bakeLook.ts';

function finish(base: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, bake: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined, i: number, out: Float32Array, o: number, atlas = false): void {
  let r = base.getX(i), g = base.getY(i), b = base.getZ(i);
  // (an atlas vertex is shaded per pixel by kit/atlas.ts: no vertex occlusion or edge here)
  const ao = bake && !atlas ? bake.getX(i) : 1, bev = bake && !atlas ? bake.getY(i) : 0, glow = bake ? bake.getZ(i) : 0;
  if (glow > 0.001) {
    const k = 1 + glow * KIT_BAKE.glow;
    out[o] = r * k; out[o + 1] = g * k; out[o + 2] = b * k;
    return;
  }
  const k = KIT_BAKE.aoFloor + (1 - KIT_BAKE.aoFloor) * ao, c = 1 - ao;
  r *= k * (1 - c * (1 - KIT_BAKE.aoCool[0])); g *= k * (1 - c * (1 - KIT_BAKE.aoCool[1])); b *= k * (1 - c * (1 - KIT_BAKE.aoCool[2]));
  const e = bev * KIT_BAKE.edge, ea = bev * KIT_BAKE.edgeAdd;
  out[o] = Math.min(1, r * (1 + e) + ea); out[o + 1] = Math.min(1, g * (1 + e) + ea); out[o + 2] = Math.min(1, b * (1 + e) + ea);
}

/** A flame is pale gold at its foot and orange at its tips (all of one bright orange, it went through the grade as pink). */
function burn(pos: Float32Array, col: Float32Array, n: number): void {
  const isFire = (k: number): boolean => col[k * 3] > 1.2 && col[k * 3 + 1] < col[k * 3] * 0.42 && col[k * 3 + 2] < col[k * 3] * 0.12;
  let y0 = Infinity, y1 = -Infinity;
  for (let k = 0; k < n; k++) if (isFire(k)) { y0 = Math.min(y0, pos[k * 3 + 1]); y1 = Math.max(y1, pos[k * 3 + 1]); }
  if (!(y1 - y0 > 0.3)) return; // (a bed of embers keeps its own colour)
  for (let k = 0; k < n; k++) if (isFire(k)) { const t = Math.min(1, ((pos[k * 3 + 1] - y0) / (y1 - y0)) * 1.25); col[k * 3] = 1.5 - 0.35 * t; col[k * 3 + 1] = 0.92 - 0.6 * t; col[k * 3 + 2] = 0.16 - 0.13 * t; }
}

function unpack(mesh: THREE.Mesh, layer0: number): KitPiece {
  const g = mesh.geometry, m = mesh.matrixWorld, nm = new THREE.Matrix3().getNormalMatrix(m);
  const P = g.getAttribute('position'), N = g.getAttribute('normal'), C = g.getAttribute('color'), B = g.getAttribute('_bake'), A = layer0 >= 0 ? g.getAttribute('_atlas') : undefined;
  const I = g.index;
  const n = I ? I.count : P.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), tile = new Uint8Array(n);
  const kit = A ? new Float32Array(n * 3) : null;
  const v = new THREE.Vector3(), box = new THREE.Box3();
  let lit = false;
  for (let k = 0; k < n; k++) {
    const i = I ? I.getX(k) : k;
    v.fromBufferAttribute(P, i).applyMatrix4(m); pos[k * 3] = v.x; pos[k * 3 + 1] = v.y; pos[k * 3 + 2] = v.z;
    box.expandByPoint(v);
    if (B && B.getZ(i) > 0.001) lit = true;
    v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor[k * 3] = v.x; nor[k * 3 + 1] = v.y; nor[k * 3 + 2] = v.z;
    // the atlas: (u, v, layer + 1) in the site's texture array, 0 where the piece's cell does not shade
    const cell = A ? Math.round(A.getZ(i) * 16) : 0;
    if (kit && cell > 0) { kit[k * 3] = A!.getX(i); kit[k * 3 + 1] = A!.getY(i); kit[k * 3 + 2] = layer0 + cell; }
    if (C) finish(C, B, i, col, k * 3, cell > 0); else col.fill(1, k * 3, k * 3 + 3);
    // the painted tile (render/tiles.ts TILE + 1, 0 = none) the bake named for this vertex's material
    // (+ 32: a material the placement tints, see KitPlace.tint)
    if (B && B.itemSize > 3) tile[k] = Math.round(B.getW(i) * 64);
  }
  if (lit) burn(pos, col, n);
  return { pos, nor, col, tile, kit, tris: n / 3, used: 0, r: n ? box.min.distanceTo(box.max) / 2 : 0, lit };
}

// lane KF's sets: Lanternroot's mushroom cottages
SETS.push('lanternroot');
// lane K3's set: the island cliffs, turf lips and shore boulders (render/cliffRocks.ts)
SETS.push('cliffs');
// lane homes: what stands on the land V3 added (render/sitesGrown.ts)
SETS.push('homes');

let loading: Promise<void> | null = null;
/** what the harness waits on before it counts or shoots (tools/look/budget.mjs, tools/media/adapter.js):
 *  set once the kit has settled, with the sets that loaded and the ones that did not */
const settled = (off: boolean, failed: string[] = []) => { (globalThis as { __dwKit?: unknown }).__dwKit = { off, sets: SETS.length - failed.length, pieces: pieces.size, failed, far: wantFarKit() ? 'pending' : 'off' }; };
/** the far kit's state for the harness: 'off' (phone, no kit, `?sitefar=0`), 'pending' until the sites have their far
 *  geometries (render/sites.ts calls this), then 'ready' */
export function farKitSettled(): void { const k = (globalThis as { __dwKit?: { far?: string } }).__dwKit; if (k) k.far = 'ready'; }
/** this page draws far sites from the far kit: desktop, the kit loaded, not `?sitefar=0` */
export function wantFarKit(): boolean {
  return typeof document !== 'undefined' && pieces.size > 0 && pageTier().name !== 'phone' && new URLSearchParams(location.search).get('sitefar') !== '0';
}
let farLoading: Promise<void> | null = null;
/** Download and unpack the far kit, a set at a time, waiting on `idle` before each (render/sites.ts starts it
 *  once the game has drawn). Never rejects: a set that fails leaves its pieces whole at any distance. */
export function loadFarKit(idle: () => Promise<void>): Promise<void> {
  if (!wantFarKit()) return Promise.resolve();
  return (farLoading ??= (async () => {
    const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/libs/meshopt_decoder.module.js')]);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const base = '/' ?? '/';
    // (the scatter's rocks are instanced and have their own LODs)
    for (const set of SETS) {
      if (set === 'rocks') continue;
      try {
        await idle();
        const gltf = await loadGlb(loader, `${base}models/kit/${set}.phone.glb`);
        await idle();
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          farPieces.set(mesh.name || o.parent?.name || '', unpack(mesh, -1));
          mesh.geometry.dispose();
        });
      } catch (e) {
        console.warn(`far kit ${set} not loaded, its sites draw whole at any distance:`, (e as Error)?.message ?? e);
      }
    }
  })());
}
/** Download and unpack the kit for this page's tier. Safe to call more than once; never rejects. */
export function loadKit(): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();
  if (!LOOK_NEW || new URLSearchParams(location.search).get('kit') === '0') { settled(true); return Promise.resolve(); }
  return (loading ??= (async () => {
    const failed: string[] = [];
    const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/libs/meshopt_decoder.module.js')]);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const phone = pageTier().name === 'phone';
    const base = '/' ?? '/';
    // (one after another: their pictures are given places in the order they arrive)
    for (const set of SETS) {
      try {
        const gltf = await loader.parseAsync(roomFile(`public${base}models/kit/${set}${phone ? '.phone' : ''}.glb`).buffer, '');
        gltf.scene.updateMatrixWorld(true);
        // the set's baked atlas, if it has one (tools/blender/lib/runner.py writes its cell count in the extras)
        const at = (gltf.parser.json as { extras?: { atlas?: { cells: number } } }).extras?.atlas;
        // (`?kitatlas=0`: shade atlas pieces from their vertex bake instead, for A/B shots)
        const layer0 = at && new URLSearchParams(location.search).get('kitatlas') !== '0' ? await addAtlas(`${base}models/kit/${set}${phone ? '.phone' : ''}.atlas.webp`, at.cells).catch((e) => { console.warn(`kit atlas ${set}:`, e?.message ?? e); return -1; }) : -1;
        gltf.scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          pieces.set(mesh.name || o.parent?.name || '', unpack(mesh, layer0));
          mesh.geometry.dispose();
        });
      } catch (e) {
        failed.push(set);
        console.warn(`kit set ${set} not loaded, the sites draw their primitives:`, (e as Error)?.message ?? e);
      }
    }
    buildAtlas();
    settled(false, failed);
  })());
}

const WHITE = new THREE.Color(1, 1, 1);

export function hasKit(name: string): boolean { return pieces.has(name); }

/** the kit's sets (public/models/kit/<set>.glb), for the tests that read their piece names */
export function kitSets(): readonly string[] { return SETS; }

/**
 * For headless tests: mark these pieces loaded, with no geometry. The sites lay some colliders only with the
 * kit (the Throne's tiers, the skull's snout), so a test world built this way has the browser's solids
 * (docs/SAVES.md). Nothing is drawn for them.
 */
export function markKitLoaded(names: Iterable<string>): void {
  for (const n of names) if (!pieces.has(n)) pieces.set(n, { pos: new Float32Array(0), nor: new Float32Array(0), col: new Float32Array(0), tile: new Uint8Array(0), kit: null, tris: 0, used: 0, r: 0, lit: false });
}

/** A piece placed by a site: `tint` (a colour) multiplies the piece's tinted materials (a roof, shutters,
 *  a stall's stripes), so one house serves every roof colour. */
export interface KitPlace { name: string; m: THREE.Matrix4; tint?: number; /** casts from a shadow proxy the site keeps, not from itself (models/kit.ts Site.piece) */ proxy?: boolean; /** a small thing, or one indoors: not drawn from far off (userData.keepTo) */ near?: boolean }

/**
 * The site's built geometry (non-indexed position, normal, color: geo.ts Builder.build) with every placed
 * piece appended, transformed into place. Returns `g` itself when nothing is placed.
 * `far`: from the far kit instead (each piece's phone LOD), without the pieces too small to see from there.
 */
export function placeKit(g: THREE.BufferGeometry, placed: readonly KitPlace[], far = false): THREE.BufferGeometry {
  // (places that cast from a proxy go last, so the shadow pass can stop before them: userData.castTo)
  const list = placed.map((p) => ({ p, k: ((far && farPieces.get(p.name)) || pieces.get(p.name))! })).filter((e) => e.k && !(far && !e.k.lit && e.k.r * e.p.m.getMaxScaleOnAxis() < FAR_SMALL)).sort((a, b) => Number(!!a.p.proxy) - Number(!!b.p.proxy) || Number(!!a.p.near) - Number(!!b.p.near));
  if (!list.length) return g;
  const P0 = g.getAttribute('position').array as Float32Array, N0 = g.getAttribute('normal')?.array as Float32Array | undefined, C0 = g.getAttribute('color').array as Float32Array;
  let n = P0.length;
  for (const { k } of list) n += k.pos.length;
  const pos = new Float32Array(n), nor = new Float32Array(n), col = new Float32Array(n), tile = new Uint8Array(n / 3);
  pos.set(P0); col.set(C0);
  const T0 = g.getAttribute('aTile')?.array as Uint8Array | undefined;
  if (T0) tile.set(T0);
  // atlas coordinates (kit/atlas.ts) only when a placed piece has them; 0 = no atlas
  const kit = list.some((e) => e.k.kit) ? new Float32Array(n) : null;
  if (N0) nor.set(N0);
  let o = P0.length;
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), tc = new THREE.Color();
  // (the zone places a prop that stands in several places as copies: here is which triangles are which prop)
  const ranges: { name: string; tint?: number; m: THREE.Matrix4; from: number; to: number }[] = [];
  for (const { p, k } of list) {
    ranges.push({ name: p.name, tint: p.tint, m: p.m, from: o / 3, to: (o + k.pos.length) / 3 });
    nm.getNormalMatrix(p.m);
    if (p.tint !== undefined) tc.set(p.tint); else tc.setRGB(1, 1, 1);
    const flip = p.m.determinant() < 0;
    for (let i = 0; i < k.pos.length; i += 9) {
      for (let c = 0; c < 3; c++) {
        const s = i + (flip ? [0, 2, 1][c] : c) * 3, d = o + c * 3;
        v.set(k.pos[s], k.pos[s + 1], k.pos[s + 2]).applyMatrix4(p.m); pos[d] = v.x; pos[d + 1] = v.y; pos[d + 2] = v.z;
        v.set(k.nor[s], k.nor[s + 1], k.nor[s + 2]).applyMatrix3(nm).normalize(); nor[d] = v.x; nor[d + 1] = v.y; nor[d + 2] = v.z;
        const t = k.tile[s / 3], tint = t & 32 ? tc : WHITE;
        col[d] = k.col[s] * tint.r; col[d + 1] = k.col[s + 1] * tint.g; col[d + 2] = k.col[s + 2] * tint.b;
        tile[d / 3] = t & 31;
        if (kit && k.kit) { kit[d] = k.kit[s]; kit[d + 1] = k.kit[s + 1]; kit[d + 2] = k.kit[s + 2]; }
      }
      o += 9;
    }
    if (!far) k.used++;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // the kit's own painted tiles (render/tiles.ts reads aTile; tagSiteTiles fills the code-built part)
  out.setAttribute('aTile', new THREE.BufferAttribute(tile, 1));
  if (kit) out.setAttribute('aKit', new THREE.BufferAttribute(kit, 3));
  if (!N0) out.computeVertexNormals();
  out.userData.kit = ranges;
  let proxied = 0;
  for (const { p, k } of list) if (p.proxy) proxied += k.pos.length / 3;
  if (proxied && !far) out.userData.castTo = n / 3 - proxied;
  // (and of those the small things last of all: a phone, which has no far kit, stops before them far off: render/sites.ts)
  let small = 0;
  for (const { p, k } of list) if (p.near) small += k.pos.length / 3;
  if (small && !far) out.userData.keepTo = n / 3 - small;
  out.computeBoundingSphere(); out.computeBoundingBox();
  g.dispose();
  return out;
}

/**
 * A piece as a geometry of its own, for an instanced draw that already exists (the scatter's rocks: lane K2's
 * tools/blender/sets/rocks.py): non-indexed position, normal, color (the finished bake on a near-white stone, so
 * a per-instance colour tints it) and `aTile`. Null when the kit is not loaded (the tests, `?kit=0`, `?look=old`).
 */
export function kitGeometry(name: string): THREE.BufferGeometry | null {
  const k = pieces.get(name);
  if (!k) return null;
  const g = new THREE.BufferGeometry(), tile = new Uint8Array(k.tile.length);
  for (let i = 0; i < tile.length; i++) tile[i] = k.tile[i] & 31;
  g.setAttribute('position', new THREE.BufferAttribute(k.pos.slice(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(k.nor.slice(), 3));
  g.setAttribute('color', new THREE.BufferAttribute(k.col.slice(), 3));
  g.setAttribute('aTile', new THREE.BufferAttribute(tile, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  k.used++;
  return g;
}

/** Everything the kit's pieces are part of is built: let the pieces go (a phone only: the laptop keeps them for its far sites). */
export function dropKit(): void { pieces.clear(); }

/** Dev: what the kit holds, how often each piece is placed and its triangles. */
export function kitStats(): Array<{ name: string; tris: number; used: number }> {
  return [...pieces].map(([name, k]) => ({ name, tris: k.tris, used: k.used }));
}
