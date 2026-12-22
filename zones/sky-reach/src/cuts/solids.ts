// Cut: the physics engine. The world only ever adds solids and asks "how high is the ground here?", so this keeps
// the solids as plain lists and answers that one question with a straight ray down. No Rapier.
import { Euler, Matrix4, Object3D, Quaternion, Vector3 } from 'three';

export const G = { WORLD: 1, PLATFORM: 2, PLAYER: 4, GLOW: 8, FENCE: 16 } as const;
export interface Solid { kind: 'mesh' | 'box' | 'cylinder'; surface: string; group: number; mover?: string;
  verts: Float32Array; index: Uint32Array; box?: { c: number[]; h: number[]; q: number[] }; lo: Vector3; hi: Vector3; gone?: boolean }

const CUBE = new Uint32Array([0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3]);
const _q = new Quaternion(), _v = new Vector3(), _e = new Euler(0, 0, 0, 'YXZ'), UP = new Vector3(0, 1, 0);

export class MovingPlatform {
  readonly id: string; readonly object: Object3D; readonly velocity = new Vector3();
  constructor(id: string, object: Object3D) { this.id = id; this.object = object; }
  sync(_dt: number, _carry = true): void { this.object.updateMatrixWorld(true); }
  carry(_pos: Vector3): number { return 0; }
  velocityAt(_pos: Vector3, out: Vector3): Vector3 { return out.set(0, 0, 0); }
}

export class Physics {
  readonly solids: Solid[] = [];
  readonly platforms = new Map<string, MovingPlatform>();
  readonly bounds = { half: 0, top: 0 };
  readonly cloudY: number;
  windFn: unknown = null;
  private before: ((dt: number) => void)[] = [];
  constructor(cloudY: number) { this.cloudY = cloudY; }

  private push(kind: Solid['kind'], verts: Float32Array, index: Uint32Array, surface = 'grass', group: number = G.WORLD, more: Partial<Solid> = {}): Solid {
    const lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity);
    for (let i = 0; i < verts.length; i += 3) { _v.fromArray(verts, i); lo.min(_v); hi.max(_v); }
    const s: Solid = { kind, verts, index, surface, group, lo, hi, ...more }; this.solids.push(s); return s;
  }
  private boxAt(c: number[], h: number[], q: Quaternion, surface: string | undefined, group: number, mover?: string): Solid {
    const v = new Float32Array(24);
    for (let i = 0; i < 8; i++) _v.set(i & 4 ? h[0] : -h[0], i & 2 ? h[1] : -h[1], i & 1 ? h[2] : -h[2]).applyQuaternion(q).add(new Vector3(...c as [number, number, number])).toArray(v, i * 3);
    return this.push('box', v, CUBE, surface, group, { box: { c, h, q: q.toArray() }, mover });
  }
  addTrimesh(verts: Float32Array, index: Uint32Array, o: { surface?: string; group?: number; [k: string]: unknown } = {}): Solid { return this.push('mesh', verts, index, o.surface, o.group); }
  addBox(x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw = 0, o: { surface?: string; group?: number } = {}): Solid {
    return this.boxAt([x, y, z], [hx, hy, hz], _q.setFromAxisAngle(UP, yaw), o.surface, o.group ?? G.WORLD);
  }
  addCylinder(x: number, y: number, z: number, r: number, h: number): Solid {
    const n = r > 3 ? 32 : r > 1 ? 16 : 10, R = r / Math.cos(Math.PI / n), v = new Float32Array(n * 6), ix: number[] = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; v.set([x + Math.cos(a) * R, y + h, z + Math.sin(a) * R, x + Math.cos(a) * R, y, z + Math.sin(a) * R], i * 6);
      const j = (i + 1) % n; ix.push(i * 2, j * 2, i * 2 + 1, j * 2, j * 2 + 1, i * 2 + 1); if (i > 1) ix.push(0, i * 2, i * 2 - 2, 1, i * 2 - 1, i * 2 + 1); }
    return this.push('cylinder', v, new Uint32Array(ix));
  }
  addPlatform(id: string, object: Object3D, verts: Float32Array, index: Uint32Array, surface = 'wood'): MovingPlatform {
    const p = new MovingPlatform(id, object); this.platforms.set(id, p); this.push('mesh', verts, index, surface, G.PLATFORM, { mover: id }); return p;
  }
  addPlatformBoxes(id: string, object: Object3D, boxes: readonly { x: number; y: number; z: number; hx: number; hy: number; hz: number; yaw: number; pitch?: number; roll?: number; surface?: string }[]): MovingPlatform {
    const p = new MovingPlatform(id, object); this.platforms.set(id, p);
    for (const b of boxes) this.boxAt([b.x, b.y, b.z], [b.hx, b.hy, b.hz], _q.setFromEuler(_e.set(b.pitch ?? 0, b.yaw, b.roll ?? 0)), b.surface ?? 'wood', G.PLATFORM, id);
    return p;
  }
  removeCollider(s: Solid): void { s.gone = true; }
  setLocation(): void {}
  onBeforeStep(f: (dt: number) => void): void { this.before.push(f); }
  step(dt: number): void { for (const f of this.before) f(dt); }
  syncColliders(): void {}

  /** The first solid under (x, z), from yFrom + 0.7 down; the same numbers as the room's own groundY. */
  groundY(x: number, z: number, yFrom: number, maxDrop = 6): number | null {
    const top = yFrom + 0.7, inv = new Matrix4(), p = new Vector3(); let best = yFrom - maxDrop, hit = false;
    for (const s of this.solids) {
      if (s.gone || s.group === G.GLOW) continue;
      const m = s.mover ? this.platforms.get(s.mover)!.object.matrixWorld : null;
      // Decks here turn about Y only, so a ray down stays a ray down in their own frame.
      p.set(x, top, z); let lift = 0; if (m) { p.applyMatrix4(inv.copy(m).invert()); lift = top - p.y; }
      if (p.x < s.lo.x || p.x > s.hi.x || p.z < s.lo.z || p.z > s.hi.z || s.lo.y > p.y || s.hi.y + lift < best) continue;
      const v = s.verts, ix = s.index;
      for (let i = 0; i < ix.length; i += 3) {
        const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, ax = v[a] - p.x, az = v[a + 2] - p.z, bx = v[b] - p.x, bz = v[b + 2] - p.z, cx = v[c] - p.x, cz = v[c + 2] - p.z;
        const u = bx * cz - bz * cx, w = cx * az - cz * ax, t = ax * bz - az * bx, d = u + w + t;
        if (d === 0 || !((u >= 0 && w >= 0 && t >= 0) || (u <= 0 && w <= 0 && t <= 0))) continue;
        const y = (u * v[a + 1] + w * v[b + 1] + t * v[c + 1]) / d;
        if (y <= p.y && y + lift > best) { best = y + lift; hit = true; }
      }
    }
    return hit ? best : null;
  }
  isOpenGround(): boolean { return true; }
  findOpenGround(): boolean { return false; }
}
