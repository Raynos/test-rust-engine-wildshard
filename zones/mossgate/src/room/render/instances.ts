// Scattered scenery: thousands of instances, binned into cells so the frustum
// culls them and far cells can swap to a cheaper model.
import * as THREE from 'three';
import { SHADOW_LAYER } from '../../cuts/engine.ts';

export interface KindDef {
  geo: THREE.BufferGeometry;
  /** Cheaper model for far cells. */
  far?: THREE.BufferGeometry;
  mat: THREE.Material;
  /** Distance where the far model takes over. */
  lodAt?: number;
  /** Beyond this the cell is hidden. */
  maxDist?: number;
  /** The zone draws this one as a copy of that shape, with roots of its own (convert.ts). */
  like?: THREE.BufferGeometry;
  /** Close-spaced groups can exchange detail over shorter distances. */
  smallCells?: boolean;
  /** Use the far geometry for the close shadow when the leaf detail is subpixel in the shadow map. */
  shadow?: boolean | 'far';
}

interface Inst { x: number; y: number; z: number; ry: number; sx: number; sy: number; sz: number; tint: number; tilt?: number; tiltDir?: number; }

const CELL = 62.5;

export class InstanceField {
  readonly group = new THREE.Group();
  private kinds = new Map<string, KindDef>();
  private pending = new Map<string, Map<number, Inst[]>>();
  private cells: { near: THREE.InstancedMesh; far?: THREE.InstancedMesh; cx: number; cy: number; cz: number; r: number; def: KindDef }[] = [];

  define(name: string, def: KindDef): void { this.kinds.set(name, def); this.pending.set(name, new Map()); }

  /** tint: a brightness multiplier (0.8..1.2) or a full sRGB hex if > 2. */
  add(name: string, x: number, y: number, z: number, ry = 0, sx = 1, sy = sx, sz = sx, tint = 1, tilt = 0, tiltDir = 0): void {
    const m = this.pending.get(name);
    if (!m) throw new Error(`unknown instance kind ${name}`);
    const size = this.kinds.get(name)?.smallCells ? CELL / 4 : CELL;
    const key = Math.floor((x + 250) / size) * 64 + Math.floor((z + 250) / size);
    let a = m.get(key);
    if (!a) m.set(key, (a = []));
    a.push({ x, y, z, ry, sx, sy, sz, tint, tilt, tiltDir });
  }

  /** Build the meshes. Call once after all add() calls. */
  build(): void {
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const col = new THREE.Color(), ax = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const [name, cells] of this.pending) {
      const def = this.kinds.get(name)!;
      def.geo.computeBoundingSphere();
      const gr = def.geo.boundingSphere!.radius;
      for (const list of cells.values()) {
        const mk = (geo: THREE.BufferGeometry) => {
          const im = new THREE.InstancedMesh(geo, def.mat, list.length);
          im.instanceMatrix.setUsage(THREE.StaticDrawUsage);
          let cx = 0, cy = 0, cz = 0, maxS = 0;
          list.forEach((it, i) => {
            q.setFromAxisAngle(up, it.ry);
            if (it.tilt) { ax.set(Math.cos(it.tiltDir ?? 0), 0, Math.sin(it.tiltDir ?? 0)); q2.setFromAxisAngle(ax, it.tilt); q.premultiply(q2); }
            mtx.compose(p.set(it.x, it.y, it.z), q, s.set(it.sx, it.sy, it.sz));
            im.setMatrixAt(i, mtx);
            if (it.tint > 2) col.setHex(it.tint, THREE.SRGBColorSpace); else col.setRGB(it.tint, it.tint, it.tint);
            im.setColorAt(i, col);
            cx += it.x; cy += it.y; cz += it.z;
            maxS = Math.max(maxS, it.sx, it.sy, it.sz);
          });
          cx /= list.length; cy /= list.length; cz /= list.length;
          let r = 0;
          for (const it of list) r = Math.max(r, Math.hypot(it.x - cx, it.y - cy, it.z - cz));
          r += gr * maxS;
          im.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), r);
          im.instanceMatrix.needsUpdate = true;
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
          im.matrixAutoUpdate = false;
          if (def.shadow) im.layers.enable(SHADOW_LAYER);
          im.name = name;
          this.group.add(im);
          return { im, cx, cy, cz, r };
        };
        const a = mk(def.geo);
        const b = def.far ? mk(def.far) : undefined;
        if (b && def.shadow === 'far') {
          a.im.layers.disable(SHADOW_LAYER);
          b.im.layers.set(SHADOW_LAYER);
        } else if (b) {
          b.im.visible = false;
          b.im.layers.disable(SHADOW_LAYER);
        }
        this.cells.push({ near: a.im, far: b?.im, cx: a.cx, cy: a.cy, cz: a.cz, r: a.r, def });
      }
    }
    this.pending.clear();
  }

  /** Swap LODs and hide far cells. Cheap: a few hundred cells. */
  update(cam: THREE.Vector3, distScale = 1): void {
    for (const c of this.cells) {
      const d = Math.max(0, Math.hypot(c.cx - cam.x, c.cy - cam.y, c.cz - cam.z) - c.r * 0.6);
      const max = (c.def.maxDist ?? 1e9) * distScale;
      if (d > max) { c.near.visible = false; if (c.far) c.far.visible = false; continue; }
      if (c.far) {
        const far = d > (c.def.lodAt ?? 120) * distScale;
        c.near.visible = !far;
        if (c.def.shadow === 'far') {
          c.far.visible = true;
          c.far.layers.set(far ? 0 : SHADOW_LAYER);
        } else {
          c.far.visible = far;
        }
      } else c.near.visible = true;
    }
  }
}
