// Builds the room's world as the room does, with nobody in it.
import './node-world.ts';
import { Engine } from './cuts/engine.ts';
import { World } from './room/game/world.ts';

export function buildRoom() {
  const engine = new Engine(), bus = { on: () => () => {}, off() {}, emit() {} };
  const world = new World(engine as any, bus as any);
  engine.scene.updateMatrixWorld(true);
  return { scene: engine.scene, engine, world };
}
