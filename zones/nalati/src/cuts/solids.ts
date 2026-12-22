// Cut: the physics engine. The world only registers solids, so this keeps them as plain lists. No Rapier.
export const GROUP = { TERRAIN: 1, STATIC: 2, PLAYER: 4, ACTOR: 8, DUNGEON: 16, TRIGGER: 32, TRUNK: 64, EDGE: 128, LENS: 256, LEAVES: 512 } as const;
export const FLORA = 'flora';

export interface Solid { group: number; user?: unknown; verts: Float32Array; index: Uint32Array; on: boolean }
export interface StaticHandle { remove(): void; setEnabled(on: boolean): void }

const BOX = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];

export class Physics {
  readonly solids: Solid[] = [];
  private push(verts: number[] | Float32Array, index: number[] | Uint32Array, group: number, user?: unknown): StaticHandle {
    const s: Solid = { group, user, verts: Float32Array.from(verts), index: Uint32Array.from(index), on: true }; this.solids.push(s);
    return { remove: () => { s.on = false; }, setEnabled: (on) => { s.on = on; } };
  }
  /** The land is its own mesh in the zone, so nothing to keep here. */
  addTerrain(_zone: unknown): void { /* the terrain mesh is solid */ }
  addStaticBox(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, yaw = 0, group: number = GROUP.STATIC, user?: unknown): StaticHandle {
    const v: number[] = [], c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = 0; i < 8; i++) { const x = i & 4 ? hx : -hx, y = i & 2 ? hy : -hy, z = i & 1 ? hz : -hz; v.push(cx + x * c + z * s, cy + y, cz - x * s + z * c); }
    return this.push(v, BOX, group, user);
  }
  addStaticCylinder(cx: number, cy: number, cz: number, r: number, half: number, group: number = GROUP.STATIC, user?: unknown): StaticHandle {
    const n = r > 3 ? 24 : r > 1 ? 12 : 8, R = r / Math.cos(Math.PI / n), v: number[] = [], ix: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, j = (i + 1) % n; v.push(cx + Math.cos(a) * R, cy + half, cz + Math.sin(a) * R, cx + Math.cos(a) * R, cy - half, cz + Math.sin(a) * R);
      ix.push(i * 2, j * 2, i * 2 + 1, j * 2, j * 2 + 1, i * 2 + 1); if (i > 1) ix.push(0, i * 2, i * 2 - 2, 1, i * 2 - 1, i * 2 + 1);
    }
    return this.push(v, ix, group, user);
  }
  addStaticBall(cx: number, cy: number, cz: number, r: number, group: number = GROUP.STATIC, user?: unknown): StaticHandle {
    const v: number[] = [], ix: number[] = [], N = 8, M = 5;
    for (let j = 0; j <= M; j++) for (let i = 0; i < N; i++) { const b = (j / M) * Math.PI, a = (i / N) * Math.PI * 2; v.push(cx + r * Math.sin(b) * Math.cos(a), cy + r * Math.cos(b), cz + r * Math.sin(b) * Math.sin(a)); }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const k = (i + 1) % N, a = j * N + i, b = j * N + k; ix.push(a, b, a + N, b, b + N, a + N); }
    return this.push(v, ix, group, user);
  }
  addStaticTrimesh(verts: Float32Array, index: Uint32Array, group: number = GROUP.STATIC, user?: unknown): StaticHandle { return this.push(verts, index, group, user); }
}
