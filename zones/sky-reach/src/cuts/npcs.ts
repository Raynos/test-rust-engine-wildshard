// Cut: the people. A person becomes a name and a place, kept so that anything placed beside them still lands right.
import { Object3D } from 'three';
import type { Vector3 } from 'three';
export const NPCS: Record<string, any> = {};
export const NPC_LOOKS: Record<string, any> = {};
export class NpcActors {
  readonly actors = new Map<string, { id: string; node: Object3D; yaw: number }>();
  horizon = -1;
  salute = 0;
  constructor(..._game: unknown[]) {}
  workTime(_id: string, t: number): number { return t; }
  add(id: string, pos: Vector3, yaw: number, anchor?: Object3D): any {
    const node = new Object3D(); node.position.copy(pos); node.rotation.y = yaw; anchor?.add(node);
    const a = { id, node, yaw }; this.actors.set(id, a); return a;
  }
  get(id: string): any { return this.actors.get(id); }
  celebrate(): void {}
}
