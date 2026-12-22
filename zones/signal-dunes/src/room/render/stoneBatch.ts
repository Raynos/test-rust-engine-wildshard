// Independent rigid pieces, one draw. Both camera and sunlight consume the same transform
// palette. Original meshes remain on the skeleton for queries and moving collision bodies.
import * as THREE from 'three';
import { replaceChunk } from './air.ts';
import { pieceIndices, stoneCuts } from './geology.ts';
import { skipCut, VisibleTiles } from './visibility.ts';
import type { Table } from './visibility.ts';

export const PIECE_PARS = /* glsl */ `
attribute float aPiece;
uniform highp sampler2D uPieceMatrices;
mat4 stoneTransform() {
  int row = int(aPiece);
  return mat4(
    texelFetch(uPieceMatrices,ivec2(0,row),0),texelFetch(uPieceMatrices,ivec2(1,row),0),
    texelFetch(uPieceMatrices,ivec2(2,row),0),texelFetch(uPieceMatrices,ivec2(3,row),0));
}
`;

function combine(pieces: THREE.Mesh[]) {
  let verts = 0, elements = 0;
  for (const {geometry:g} of pieces) {
    verts += g.attributes.position.count;
    elements += g.index?.count ?? g.attributes.position.count;
  }
  const combined = new THREE.BufferGeometry();
  const pos = new Float32Array(verts*3), nor = new Float32Array(verts*3), offset = new Float32Array(verts*3);
  const dust = new Float32Array(verts), id = new Float32Array(verts);
  const idx = verts > 65535 ? new Uint32Array(elements) : new Uint16Array(elements);
  let v = 0, k = 0;
  pieces.forEach(({geometry:g},i)=>{
    const {position,normal,aTexOff,aDust} = g.attributes;
    pos.set(position.array, v*3);
    nor.set(normal.array, v*3);
    offset.set(aTexOff.array, v*3);
    if (aDust) dust.set(aDust.array,v);
    id.fill(i,v,v+position.count);
    if (g.index) {
      for (let j=0;j<g.index.count;j++) idx[k++]=g.index.getX(j)+v;
    } else {
      for (let j=0;j<position.count;j++) idx[k++]=v+j;
    }
    v+=position.count;
  });
  combined.setIndex(new THREE.BufferAttribute(idx,1));
  combined.setAttribute('position',new THREE.BufferAttribute(pos,3));
  combined.setAttribute('normal',new THREE.BufferAttribute(nor,3));
  combined.setAttribute('aTexOff',new THREE.BufferAttribute(offset,3));
  combined.setAttribute('aDust',new THREE.BufferAttribute(dust,1));
  combined.setAttribute('aPiece',new THREE.BufferAttribute(id,1));
  return combined;
}

// Indices address the original buffer, so colours, fissures and normals still
// move with the same stone. Tile bounds are refreshed by the pose palette.
function survey(pieces: THREE.Mesh[], combined: THREE.BufferGeometry): Table {
  let start = 0, base = 0;
  const source = combined.index!.array as Uint16Array | Uint32Array;
  const tiles = pieces.map(({geometry:g})=>{
    if (!g.boundingBox) g.computeBoundingBox();
    const cuts = pieceIndices(g).map(local=>{
      const data = source instanceof Uint16Array ? new Uint16Array(local.length) : new Uint32Array(local.length);
      for (let i=0;i<local.length;i++) data[i]=base+local[i];
      return data;
    });
    const bounds = g.boundingBox!.clone();
    const end = start + (g.index?.count ?? g.attributes.position.count);
    const tile = {bounds,start,end,cuts};
    base += g.attributes.position.count;
    start = end;
    return tile;
  });
  return {source,tiles,errors:stoneCuts};
}

// Each deformed cube still has the six regular grids of the original BoxGeometry.
// Draw a coarser grid through the very same displaced points. Keep slab cracks, spire,
// and the pose indices unchanged. No additional vertex data or CPU skinning.
function shadowGrid(pieces: THREE.Mesh[], combined: THREE.BufferGeometry, limits: number[], table?:Table) {
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position',combined.attributes.position);
  mesh.setAttribute('aPiece',combined.attributes.aPiece);
  const data = combined.index!;
  const reduced: number[] = [];
  let offset = 0;
  for (const piece of pieces) {
    const geo = piece.geometry;
    const count = geo.index?.count ?? geo.attributes.position.count;
    const n = geo.userData.gridFaces;
    // A texel covers 26 cm in the small sun map. Simplify the
    // fractured slabs independently while preserving all their seams.
    const cut = !n && table?.tiles[limits.length-1].cuts?.[2];
    if (cut) {
      for (let i=0;i<cut.length;i++) reduced.push(cut[i]);
    } else if (n && n%2===0 && count===36*n*n) {
      for(let f=0;f<6;f++) for(let j=0;j<n;j+=2) for(let i=0;i<n;i+=2) {
        const k = offset+6*(n*n*f+j*n+i);
        const a = data.getX(k), b = data.getX(k+n*6+1);
        const d = data.getX(k+6+2), c = data.getX(k+n*6+6+4);
        reduced.push(a,b,d,b,c,d);
      }
    } else {
      for (let i=geo.userData.firstShadow??0;i<count;i++) reduced.push(data.getX(offset+i));
    }
    offset+=count;
    limits.push(reduced.length);
  }
  mesh.setIndex(reduced);
  mesh.boundingSphere = combined.boundingSphere;
  return mesh;
}

export class StoneBatch {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>;
  readonly texture: THREE.DataTexture;
  readonly shadow: THREE.BufferGeometry;
  private table?:Table;
  private limits = [0];
  private pieces: THREE.Mesh[] = [];
  private matrices: Float32Array;
  private inverse = new THREE.Matrix4();
  private local = new THREE.Matrix4();
  private changed = new THREE.Matrix4();
  private previous: THREE.Matrix4[] = [];
  private shown: boolean[] = [];
  revision = 0;

  private root: THREE.Group;
  constructor(root: THREE.Group, material: THREE.ShaderMaterial, name: string) { this.root = root;
    root.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material === material) {
        m.layers.disableAll();
        this.pieces.push(m);
        this.previous.push(new THREE.Matrix4());
        this.shown.push(false);
      }
    });
    if (!this.pieces.length) throw Error('No rock in '+name);
    this.matrices = new Float32Array(this.pieces.length * 16);
    this.texture = new THREE.DataTexture(this.matrices,4,this.pieces.length,THREE.RGBAFormat,THREE.FloatType);
    this.texture.name = name;
    material.uniforms.uPieceMatrices = {value:this.texture};
    material.vertexShader = PIECE_PARS + replaceChunk(material.vertexShader, 'vec3 n = normal;', `
      mat4 piece = stoneTransform();
      if (piece[3].w == 0.) { gl_Position = vec4(2.,2.,2.,1.); return; }
      wp = piece * wp;
      rest = rest * mat3(piece);
      vec3 n = mat3(piece) * normal;
    `);
    const mesh = this.mesh = new THREE.Mesh(combine(this.pieces),material);
    mesh.name = name;
    mesh.geometry.boundingSphere = new THREE.Sphere();
    if (!skipCut('pieces')) {
      this.table = survey(this.pieces,mesh.geometry);
      const visible = new VisibleTiles(this.table);
      const original = mesh.geometry.index!;
      const eye = new THREE.Vector3(), size = new THREE.Vector2();
      let start = 0, count = 0;
      mesh.onBeforeRender=(r,_s,camera,g)=>{
        if (!(camera as THREE.PerspectiveCamera).isPerspectiveCamera) return;
        start = g.drawRange.start; count = g.drawRange.count;
        const h=r.getRenderTarget()?.height ?? r.getDrawingBufferSize(size).y;
        eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.inverse);
        visible.select(camera,mesh.matrixWorld,eye,2/(h*camera.projectionMatrix.elements[5]));
        g.setIndex(visible.attribute);
        g.setDrawRange(0,visible.count);
      };
      mesh.onAfterRender=(_r,_s,_c,g)=>{
        if (g.index !== visible.attribute) return;
        g.setIndex(original);
        g.setDrawRange(start,count);
      };
    }
    this.shadow = shadowGrid(this.pieces,mesh.geometry,this.limits,this.table);
    root.add(mesh);
    this.update();
  }

  update() {
    const m = this.mesh;
    this.inverse.copy(this.root.matrixWorld).invert();
    let dirty = false, visible = false;
    for (let i=0;i<this.pieces.length;i++) {
      const piece = this.pieces[i];
      let show = true;
      for (let p: THREE.Object3D | null=piece;p;p=p.parent) if (!p.visible) { show = false; break; }
      const tile = this.table?.tiles[i];
      if (tile) tile.hidden = !show;
      if (!show) {
        if (this.shown[i]) {
          this.matrices[i*16+15] = 0;
          this.shown[i] = false;
          dirty = true;
        }
        continue;
      }
      visible = true;
      this.local.multiplyMatrices(this.inverse,piece.matrixWorld);
      if (this.shown[i] && this.previous[i].equals(this.local)) continue;
      if (tile) tile.bounds.copy(piece.geometry.boundingBox!).applyMatrix4(this.local);
      this.previous[i].copy(this.local);
      this.local.toArray(this.matrices,i*16);
      this.shown[i] = true;
      dirty = true;
    }
    const wake = !m.visible && visible;
    m.visible = visible;
    if (this.changed.equals(this.root.matrixWorld) && !dirty && !wake && this.revision) return;
    this.changed.copy(this.root.matrixWorld);
    this.revision++;
    if (!dirty) return;
    this.texture.needsUpdate = true;
    const bounds = m.geometry.boundingSphere!;
    bounds.makeEmpty();
    let start = Infinity, end = 0, offset = 0, near = Infinity, far = 0;
    for (let i=0;i<this.pieces.length;i++) {
      const geometry = this.pieces[i].geometry;
      const first = offset;
      offset += geometry.index?.count ?? geometry.attributes.position.count;
      if (!this.shown[i]) continue;
      near = Math.min(near,this.limits[i]);
      far = this.limits[i+1];
      start = Math.min(start,first);
      end = offset;
      const g = this.pieces[i].geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      bounds.union(sphere.copy(g.boundingSphere!).applyMatrix4(this.previous[i]));
    }
    // The summit spire shares stone with the skeleton but is all that shows at rest.
    m.geometry.setDrawRange(visible ? start : 0,visible ? end-start : 0);
    this.shadow.setDrawRange(visible ? near : 0,visible ? far-near : 0);
    bounds.radius += .5;
  }
}
const sphere = new THREE.Sphere();
