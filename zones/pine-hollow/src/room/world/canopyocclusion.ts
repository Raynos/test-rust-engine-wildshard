// A crown contains gaps. Test the entire box against the depth that actually
// reached the framebuffer, including the alpha-tested gaps between needles.
import * as THREE from 'three';

export interface TownCell { hidden: boolean; misses: number }
interface Cell extends TownCell {
  box: THREE.Box3; center: THREE.Vector3; size: THREE.Vector3;
  triangles: number; pending: boolean;
}
interface Slot {
  proxy: THREE.Mesh; query: WebGLQuery | null; cell: Cell | null; generation: number;
}

export class CanopyOcclusion {
  enabled = true;
  private readonly cells = new Map<string, Cell>();
  private readonly probes = new THREE.Scene();
  private readonly geometry = new THREE.BoxGeometry();
  private readonly material = new THREE.MeshBasicMaterial({colorWrite:false, depthWrite:false});
  private readonly eye = new THREE.Vector3(Infinity,0,0);
  private readonly rotation = new THREE.Quaternion();
  private readonly volume = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly slots: Slot[] = [];
  private readonly confirm: Cell[] = [];
  private list: Cell[] = [];
  private active = false;
  private generation = 0;
  private tick = 0;
  private cursor = 0;

  add(box: THREE.Box3, triangles: number): TownCell | null {
    if (box.min.y < 65) return null;
    const center = box.getCenter(new THREE.Vector3());
    const key = [center.x, center.y, center.z].map(v => Math.floor(v/6)).join(',');
    let cell = this.cells.get(key);
    if (!cell) {
      cell = {box:box.clone(), center, size:new THREE.Vector3(), triangles:0,
        pending:false, hidden:false, misses:0};
      this.cells.set(key, cell);
    } else cell.box.union(box);
    cell.triangles += triangles;
    return cell;
  }

  finish(): void {
    this.list = [...this.cells.values()].sort((a,b) => b.triangles-a.triangles);
    for (const cell of this.list) {
      cell.box.expandByScalar(0.5);
      cell.box.getCenter(cell.center); cell.box.getSize(cell.size);
    }
    // Only four boxes and four GL queries exist, regardless of town size.
    // Reuse a slot only when the previous asynchronous result is available.
    for (let n = 0; n < 4; n++) {
      const proxy = new THREE.Mesh(this.geometry, this.material);
      const slot: Slot = {proxy, query:null, cell:null, generation:-1};
      proxy.frustumCulled = false; proxy.matrixAutoUpdate = false;
      proxy.onBeforeRender = renderer => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        slot.query ??= gl.createQuery();
        if (slot.query) gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, slot.query);
      };
      proxy.onAfterRender = renderer => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (slot.query) gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
      };
      this.slots.push(slot);
    }
  }

  valid(cam: THREE.Camera): boolean {
    return this.enabled && this.active && cam.position.y < 65 &&
      this.eye.distanceToSquared(cam.position) < 0.04 &&
      this.rotation.angleTo(cam.quaternion) < 0.012;
  }

  private next(cam: THREE.Camera): Cell | undefined {
    for (let n=0; n<this.list.length; n++) {
      const c = this.confirm.pop() ?? this.list[this.cursor++ % this.list.length];
      if (!c.pending && this.volume.intersectsBox(c.box) && !c.box.containsPoint(cam.position) &&
          !c.box.intersectsPlane(this.volume.planes[5])) return c;
    }
  }

  afterWorld(renderer: THREE.WebGLRenderer, cam: THREE.Camera, townVisible: boolean): void {
    if (!this.enabled || !this.list.length || !townVisible || cam.position.y >= 65) {
      this.active = false; return;
    }
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (!gl.createQuery) return;
    if (!this.valid(cam)) {
      this.active = true; this.generation++; this.confirm.length = 0; this.cursor = 0;
      this.eye.copy(cam.position); this.rotation.copy(cam.quaternion);
      for (const c of this.list) { c.hidden = false; c.misses = 0; }
    }
    if (++this.tick % 3) return;
    this.volume.setFromProjectionMatrix(this.matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
    this.probes.clear();
    for (const s of this.slots) {
      if (s.cell) {
        if (s.query && !gl.getQueryParameter(s.query,gl.QUERY_RESULT_AVAILABLE)) continue;
        if (s.query && s.generation === this.generation) {
          const c = s.cell;
          c.misses = gl.getQueryParameter(s.query,gl.QUERY_RESULT) ? 0 : c.misses+1;
          c.hidden = c.misses >= 2;
          if (c.misses === 1) this.confirm.push(c);
        }
        s.cell.pending = false; s.cell = null;
      }
      const c = this.next(cam); if (!c) continue;
      c.pending = true; s.cell = c; s.generation = this.generation;
      s.proxy.position.copy(c.center); s.proxy.scale.copy(c.size);
      s.proxy.updateMatrix(); this.probes.add(s.proxy);
    }
    if (this.probes.children.length) renderer.render(this.probes,cam);
  }
}
