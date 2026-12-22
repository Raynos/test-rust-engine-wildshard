// A whole district has one material. Retain that single draw while selecting its visible tiles
// independently for each lens and each shadow. Vertex attributes, topology and collision stay
// untouched. A cell contains full triangles, including their extents outside the nominal cell.
import * as THREE from 'three';
import { G } from '../core/g.ts';
import { behindDune } from './duneSight.ts';
import { posedBounds } from './posedBounds.ts';
import { blockers, hidden } from './occlusion.ts';
import { faceCode, Facing } from './facing.ts';
import { cliffIndices, cuts, propCuts, propIndices } from './geology.ts';

type Indices = Uint16Array | Uint32Array;
type Tile = { bounds: THREE.Box3; start: number; end: number; cuts?: Indices[]; caster?: Indices; hidden?: boolean; facing?:Facing };
export interface Table {
  source: Indices;
  tiles: Tile[];
  errors?: readonly number[];
  /** Distance to the nearest part of the bound, in world metres. */
  protect?: readonly [number,number];
  /** Static world mesh. Never apply the sand test to the bed itself. */
  fixed?: boolean;
}

/** An open sheet needs its own distant silhouette. Local topology uses
 * vertices from the near panel, with matching normals, colour and wind. */
export interface Panel {
  vertices: number;
  back: boolean;
  levels: readonly (readonly number[])[];
  /** Use a selected authored silhouette in the local shadow only. */
  shadowLevel?: number;
}
export type Panels = Map<number, Panel>;

function panelIndices(out: number[], base: number, panel: Panel, layer: number) {
  const list = panel.levels[Math.min(layer,panel.levels.length-1)];
  for (let i=0; i<list.length; i++) out.push(base+list[i]);
  if (!panel.back) return;
  base += panel.vertices;
  for (let i=0; i<list.length; i+=3) out.push(base+list[i],base+list[i+2],base+list[i+1]);
}

const bypass = new URLSearchParams(globalThis.location?.search).get('nocull');
export const skipCut = (name: string) => bypass === 'all' || bypass === name;

/** Reorder triangles by the cell containing their centroid once, during construction. */
export function tilesFor(geometry: THREE.BufferGeometry, width: number, sway = 0, indices?: Indices, classify=false): Table {
  const pos = geometry.getAttribute('position');
  const input = indices ? new THREE.BufferAttribute(indices, 1) : geometry.index!;
  const normal=new THREE.Vector3();
  const sorted = new Map<number, { bounds: THREE.Box3; ids: number[]; facing?:Facing }>();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const step = 1 / (3 * width);
  for (let i = 0; i < input.count; i += 3) {
    const ai = input.getX(i), bi = input.getX(i + 1), ci = input.getX(i + 2);
    a.fromBufferAttribute(pos, ai);
    b.fromBufferAttribute(pos, bi);
    c.fromBufferAttribute(pos, ci);
    const x = Math.floor((a.x + b.x + c.x) * step);
    const y = Math.floor((a.y + b.y + c.y) * step);
    const z = Math.floor((a.z + b.z + c.z) * step);
    const code=classify?faceCode(a,b,c,normal):62;
    const key = (x * 1048576 + y * 1024 + z)*128+code;
    let entry = sorted.get(key);
    if (!entry) {
      entry = { bounds: new THREE.Box3(), ids: [] };
      if(code!==62)entry.facing=new Facing(code,a.clone());
      sorted.set(key, entry);
    }
    entry.facing?.include(a,normal);
    entry.ids.push(ai, bi, ci);
    entry.bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c);
  }
  const source: Indices = input.array instanceof Uint32Array ? new Uint32Array(input.count) : new Uint16Array(input.count);
  let start = 0;
  const tiles: Tile[] = [];
  for (const { bounds, ids, facing } of sorted.values()) {
    source.set(ids, start);
    tiles.push({ bounds: bounds.expandByScalar(sway), start, end: start + ids.length, facing });
    start += ids.length;
  }
  return {source, tiles};
}

/** Place every object in a single cell, even a rope that crosses ten of them.
 * Switching detail on a single side of its triangles could leave a hole.
 * Grouped arrays are temporary. Retain only compact indices and cell bounds. */
export function propTable(g: THREE.BufferGeometry, width: number, sway: number, ends: number[], panels?: Panels): Table | undefined {
  if (!ends.length || ends.length < 4 || ends.at(-1) !== g.getAttribute('position').count) return;
  if (!g.index || g.index.count < 9000) return;
  const pos = g.getAttribute('position');
  const owner = new Uint32Array(pos.count);
  const pinned = new Uint8Array(pos.count);
  const dressed = !!g.getAttribute('aSurf');
  const point = new THREE.Vector3(), box = new THREE.Box3();
  const lookup = new Map<number,number>();
  const tiles: Tile[] = [];
  const tailored = new Map<Tile,number[][]>();
  const casting = new Map<Tile,number[]>();
  let prev = 0;
  for (const end of ends) {
    if (end <= prev) continue;
    box.makeEmpty();
    for (let i = prev; i < end; i++) box.expandByPoint(point.fromBufferAttribute(pos,i));
    box.getCenter(point);
    const key = Math.floor(point.x/width)*1048576 + Math.floor(point.y/width)*1024 + Math.floor(point.z/width);
    let id = lookup.get(key);
    if (id === undefined) {
      id = tiles.length;
      tiles.push({ bounds: new THREE.Box3(), start: 0, end: 0, cuts: [] });
      lookup.set(key,id);
    }
    tiles[id].bounds.union(box);
    owner.fill(id,prev,end);
    // Long thin flags, fronds, gate lintels and tent sheets carry a lot of
    // silhouette despite covering little area. Never let pruning erase them.
    const panel = panels?.get(prev);
    if (panel?.levels.length) {
      if (prev+panel.vertices*(panel.back?2:1) !== end) throw Error('Panel vertices left their tile');
      const target = tiles[id];
      let sets = tailored.get(target);
      if (!sets) tailored.set(target,sets=propCuts.map(()=>[]));
      for (let layer=0;layer<sets.length;layer++) panelIndices(sets[layer],prev,panel,layer);
      if (panel.shadowLevel !== undefined) {
        let sun=casting.get(target);
        if (!sun) casting.set(target,sun=[]);
        panelIndices(sun,prev,panel,panel.shadowLevel);
        pinned.fill(3,prev,end);
      } else pinned.fill(2,prev,end);
    } else if (dressed && box.max.distanceToSquared(box.min) >= .85*.85 && end-prev <= 180) {
      pinned.fill(1,prev,end);
    }
    prev = end;
  }
  for (const tile of tiles) tile.bounds.expandByScalar(sway);
  const original = g.index!.array as Indices;
  const source = original.slice();
  // Make a compact local index for each cell. Each batch element owns its
  // vertices. This also prevents two nearby pegs sharing an accidental weld.
  for (let i=0; i<original.length; i+=3) {
    const id = owner[original[i]];
    if (owner[original[i+1]] !== id || owner[original[i+2]] !== id) return;
    tiles[id].end += 3;
  }
  let start = 0;
  for (const tile of tiles) {
    const n = tile.end;
    tile.start = tile.end = start;
    start += n;
  }
  for (let i=0; i<original.length; i++) source[tiles[owner[original[i]]].end++] = original[i];
  const local = new Uint32Array(pos.count);
  for (const tile of tiles) {
    const n = tile.end - tile.start;
    const ids = new Uint32Array(n), xyz = new Float32Array(n*3), remap = new Uint32Array(n);
    let k = 0, used = 0;
    // A torn thread or a grain cut is smaller than one sun texel. A
    // plank still casts its bevel and broken end. Carry the exact source
    // faces for everything else, including the undersides of double sheets.
    const shadow=casting.get(tile);
    if (shadow) {
      for (let i=tile.start; i<tile.end; i+=3) {
        if (pinned[source[i]]!==3) shadow.push(source[i],source[i+1],source[i+2]);
      }
      if (shadow.length>n) throw Error('Shadow proxy exceeds source');
      tile.caster=source instanceof Uint32Array ? new Uint32Array(shadow) : new Uint16Array(shadow);
    }
    const keep: number[] = [];
    for (let i=0; i<n; i++) {
      const vertex = source[tile.start+i];
      if (pinned[vertex]) {
        if (pinned[vertex]===1) keep.push(vertex);
        continue;
      }
      if (!local[vertex]) {
        point.fromBufferAttribute(pos,vertex).toArray(xyz,k*3);
        remap[k] = vertex;
        local[vertex] = ++k;
      }
      ids[used++] = local[vertex]-1;
    }
    const sets = tailored.get(tile);
    const dense = ids.subarray(0,used);
    const choices = propIndices(dense,xyz.subarray(0,k*3));
    // A tile of leaves can have too little solid geometry to simplify.
    // Its woody parts still have to appear at every distance.
    if (!choices.length && sets) for (let i=0;i<sets.length;i++) choices.push(dense);
    for (const [layer,reduced] of choices.entries()) {
      const panel = sets?.[layer];
      const length = reduced.length+keep.length+(panel?.length??0);
      const cut = source instanceof Uint32Array ? new Uint32Array(length) : new Uint16Array(length);
      cut.set(keep, reduced.length);
      if (panel) cut.set(panel, reduced.length+keep.length);
      for (let i=0; i<reduced.length; i++) cut[i] = remap[reduced[i]];
      tile.cuts!.push(cut);
    }
  }
  return {source, tiles};
}

// A caster need not be in the shot. Sweep its box down the incoming
// light ray. For each camera plane, retain every distance at which
// *some* point in the moving box might enter. Empty intersection means
// this box cannot shade visible geometry at any distance along that ray.
export class SunReach {
  private readonly camera = new THREE.Frustum();
  private readonly transform = new THREE.Matrix4();
  private readonly direction = new THREE.Vector3();
  private readonly positive = new THREE.Vector3();
  private margin = .4;

  set(view:THREE.Camera, sun:THREE.Camera, world:THREE.Matrix4) {
    this.transform.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse).multiply(world);
    this.camera.setFromProjectionMatrix(this.transform);
    this.transform.copy(world).invert();
    this.direction.set(0,0,-1).transformDirection(sun.matrixWorld).transformDirection(this.transform);
    // PCF tap radius, receiver bias and a little space at silhouette edges.
    this.margin = .4*this.transform.getMaxScaleOnAxis();
    return this;
  }

  reaches({min,max}:THREE.Box3) {
    let enter=0, exit=Infinity;
    for (const plane of this.camera.planes) {
      const n=plane.normal;
      this.positive.set(n.x>=0?max.x:min.x,n.y>=0?max.y:min.y,n.z>=0?max.z:min.z);
      const d=plane.distanceToPoint(this.positive)+this.margin;
      const rate=n.dot(this.direction);
      if (rate>0) enter=Math.max(enter,-d/rate);
      else if (rate<0) exit=Math.min(exit,-d/rate);
      else if (d<0) return false;
      if (enter>exit) return false;
    }
    return true;
  }
}

const identity=new THREE.Matrix4();
const minimumScreenIndices=128*3;

export class VisibleTiles {
  readonly attribute: THREE.BufferAttribute;
  readonly mask: Uint8Array;
  private readonly level: Uint8Array;
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly fullBounds = new THREE.Box3();
  count = 0;
  private table: Table;
  private caster = false;
  constructor(table: Table, caster=false) { this.table = table; this.caster = caster;
    this.mask = new Uint8Array(table.tiles.length);
    this.level = new Uint8Array(table.tiles.length);
    this.attribute = new THREE.BufferAttribute(table.source.slice(), 1).setUsage(THREE.DynamicDrawUsage);
  }

  /** Cache surviving tiles, not the camera position. Small rotations usually cost no upload. */
  select(camera: THREE.Camera, world: THREE.Matrix4, eye?: THREE.Vector3, footprint = 0, reach?:SunReach) {
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(world);
    const f = this.frustum.setFromProjectionMatrix(this.matrix);
    const { source, tiles, errors=propCuts, protect } = this.table;
    const volumes=blockers(camera);
    const screen=this.table.fixed && G.camera===camera && G.camera?.near<.5 && !this.caster && !skipCut('dunes') &&
      !(false && camera.userData.showBehindDunes) && G.terrain;
    const localIsWorld=world.equals(identity);
    const enter=protect?.[0]??28, leave=protect?.[1]??24;
    let changed = false;
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      let v = !tile.hidden && f.intersectsBox(tile.bounds) && (!reach || reach.reaches(tile.bounds)) ? 1 : 0;
      if(v && eye && tile.facing?.away(eye))v=0;
      const checkBank=v && screen && tile.end-tile.start>=minimumScreenIndices;
      const box=v && !localIsWorld && (checkBank || volumes?.length)
        ? this.fullBounds.copy(tile.bounds).applyMatrix4(world) : tile.bounds;
      if(v && volumes?.length && hidden(box,volumes))v=0;
      if (v && eye && tile.cuts) {
        const d = tile.bounds.distanceToPoint(eye);
        const m = d * footprint;
        v = Math.max(1,this.level[i]);
        while (v <= tile.cuts.length && d > enter && m > errors[v-1]*1.1) v++;
        while (v > 1 && (d < leave || m < errors[v-2]*.91)) v--;
      }
      // Keep distance hysteresis while the cell is behind a crest.
      // Dropping it would change detail when the camera clears the ridge.
      this.level[i]=v;
      if(v && checkBank && behindDune(camera.position,box,G.terrain))v=0;
      if (v !== this.mask[i]) { this.mask[i] = v; changed = true; }
    }
    if (!changed) return;
    const buffer = this.attribute;
    let n = 0;
    for (let i = 0; i < tiles.length; i++) {
      if (!this.mask[i]) continue;
      const { start, end, cuts, caster } = tiles[i];
      const index = this.caster && caster ? caster :
        this.mask[i] > 1 ? cuts![this.mask[i]-2] : source.subarray(start, end);
      buffer.array.set(index, n);
      n += index.length;
    }
    this.count = n;
    if (!n) return;
    buffer.clearUpdateRanges();
    buffer.addUpdateRange(0, n);
    buffer.needsUpdate = true;
  }
}

/** Reuse the same swept test for moving characters and small fittings.
 * Three already tested the light's frustum when we see the command.
 * A culling sphere belongs to the object for skins and instances. */
export function movingSunReach(light:THREE.Camera,eye:THREE.Camera){
  const sweep=new SunReach(),identity=new THREE.Matrix4();
  const sphere=new THREE.Sphere(),bounds=new THREE.Box3();
  const disabled=skipCut('reach')||skipCut('movingSun');
  const tight=!skipCut('posed');
  const dunes=!skipCut('dunes');
  const belowSand=()=>dunes && G.camera===eye && G.camera.near<.5 && G.terrain &&
    !(false && eye.userData.showBehindDunes) && behindDune(eye.position,bounds,G.terrain);
  const clip=new THREE.Matrix4(),frustum=new THREE.Frustum();
  return (camera:THREE.Camera,obj:THREE.Object3D,g:THREE.BufferGeometry)=>{
    const volumes=camera===eye?blockers(eye):undefined;
    if(!obj.frustumCulled || (camera!==eye && camera!==light))return true;
    const mesh=obj as THREE.SkinnedMesh;
    if(tight && mesh.isSkinnedMesh && !mesh.morphTargetInfluences) {
      posedBounds(mesh,bounds);
      frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      if(!frustum.intersectsBox(bounds))return false;
      if(camera===eye)return !belowSand() && (!volumes?.length || !hidden(bounds,volumes));
      return disabled || sweep.set(eye,light,identity).reaches(bounds);
    }
    if(!volumes?.length && !(dunes&&camera===eye) && (disabled || camera!==light))return true;
    const source='boundingSphere' in obj?mesh.boundingSphere:g.boundingSphere;
    if(!source || source.radius>12)return true;
    sphere.copy(source).applyMatrix4(obj.matrixWorld);
    if(camera===eye){
      if(!mesh.isSkinnedMesh)sphere.radius+=1.2;
      sphere.getBoundingBox(bounds);
      return !belowSand() && (!volumes?.length || !hidden(bounds,volumes));
    }
    if(obj.userData.liesOnCoat && eye.position.distanceToSquared(sphere.center)>16*16)return false;
    if(!mesh.isSkinnedMesh)sphere.radius+=1.2;
    sphere.getBoundingBox(bounds);
    return sweep.set(eye,light,identity).reaches(bounds);
  };
}

/** Only install on a static mesh with its own index. Restore the original for solid queries. */
export function tileMesh(mesh: THREE.Mesh, width = 14, sway = 0, shape?: 'cliff' | number[], panels?: Panels) {
  const geo = mesh.geometry;
  const original = geo.index;
  if (skipCut('tiles') || !original || original.count < 3000) return;
  const props = Array.isArray(shape) && !skipCut('sets') ? propTable(geo,width,sway,shape,skipCut('panels') ? undefined : panels) : undefined;
  const table = props || tilesFor(geo, width, sway);
  if (table.tiles.length < 3) return;
  const levels = [table];
  if (shape === 'cliff' && !skipCut('cliffs')) {
    const front=!Array.isArray(mesh.material) && mesh.material.side===THREE.FrontSide && !skipCut('faces');
    for (const indices of cliffIndices(geo)) levels.push(tilesFor(geo, front?Math.max(36,width):width, sway, indices,front));
  }
  for(const level of levels)level.fixed=true;
  if (levels.length > 1 && !geo.boundingBox) geo.computeBoundingBox();
  const views = new WeakMap<THREE.Camera, {level: number; select: VisibleTiles[]}>();
  const eye = new THREE.Vector3(), inverse = new THREE.Matrix4();
  const size = new THREE.Vector2();
  const sun = new SunReach();
  function select(renderer: THREE.WebGLRenderer, camera: THREE.Camera, receiver?:THREE.Camera) {
    let view = views.get(camera);
    if (!view) {
      view = {level:0, select:[]};
      views.set(camera, view);
    }
    const perspective = (camera as THREE.PerspectiveCamera).isPerspectiveCamera;
    let footprint = 0;
    if ((props || levels.length > 1) && perspective) {
      eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse.copy(mesh.matrixWorld).invert());
      const h = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y;
      footprint = 2 / (h * camera.projectionMatrix.elements[5]);
    }
    if (levels.length > 1 && perspective && geo.boundingBox) {
      const distance = geo.boundingBox.distanceToPoint(eye);
      const metres = distance * footprint;
      // Use a single level around the rim. Never expose the seam of a nearby
      // climb. Hysteresis also prevents chatter under a breathing camera.
      while (view.level+1 < levels.length && distance > 60 && metres > cuts[view.level]*.95) view.level++;
      while (view.level > 0 && (distance < 52 || metres < cuts[view.level-1]*.77)) view.level--;
    }
    const v = view.select[view.level] ??= new VisibleTiles(levels[view.level],!!receiver && !skipCut('fittings'));
    const reach = receiver && !skipCut('reach') && (camera as THREE.OrthographicCamera).isOrthographicCamera
      ? sun.set(receiver,camera,mesh.matrixWorld) : undefined;
    const facing=view.level>0&&!Array.isArray(mesh.material)&&mesh.material.side===THREE.FrontSide;
    v.select(camera, mesh.matrixWorld, (props||facing) && perspective ? eye : undefined, footprint, reach);
    geo.setIndex(v.attribute);
    geo.setDrawRange(0,v.count);
  }
  function restore() {
    geo.setIndex(original);
    geo.setDrawRange(0,Infinity);
  }
  mesh.onBeforeRender = (_renderer, _scene, camera) => select(_renderer, camera);
  mesh.onBeforeShadow = (_renderer, _scene, camera, shadow) => select(_renderer, shadow, camera);
  mesh.onAfterShadow = mesh.onAfterRender = restore;
}

/** Never ask SkinnedMesh to CPU-skin all its vertices on the first frame or after each pose.
 * The bound travels with the character root, the extra radius permits an extended hand, turn,
 * bent neck or fall, and both camera and shadow apply their own test to the same volume. */
export function boundRig(mesh: THREE.SkinnedMesh) {
  if (skipCut('rigs')) { mesh.frustumCulled = false; return; }
  if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
  mesh.boundingSphere = mesh.geometry.boundingSphere!.clone();
  mesh.boundingSphere.radius = mesh.boundingSphere.radius * 1.5 + 1.5;
  mesh.frustumCulled = true;
}
