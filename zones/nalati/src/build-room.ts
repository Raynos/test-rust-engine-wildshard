// Builds the room's world as the room does, with nobody in it.
import './node-world.ts';
import { Engine } from './cuts/engine.ts';
import { Physics } from './cuts/solids.ts';
import { G } from './room/gfx/globals.ts';
import { HAND, makeDabTexture } from './room/gfx/hand.ts';
import { makeCloudTexture, makeNoiseTexture } from './room/gfx/textures.ts';
import { placedSolids } from './placed.ts';
import { addSolids } from './room/play/solids.ts';
import { Barrow } from './room/world/barrow.ts';
import { makeStoneTexture } from './room/world/ground-paint.ts';
import { treeKit, treeLevel } from './room/world/trees.ts';
import { World } from './room/world/world.ts';

export async function buildRoom() {
  const engine = new Engine();
  G.uNoiseTex.value = makeNoiseTexture(256); G.uCloudTex.value = makeCloudTexture(256);
  if (HAND) { G.uDabTex.value = makeDabTexture(256); G.uStoneTex.value = makeStoneTexture(256); }
  const world = await World.create(engine as any);
  for (let i = 0; i < 400 && !world.cliffs; i++) await new Promise((r) => setTimeout(r, 10));
  if (!world.cliffs) throw new Error('the cliffs did not load');
  await treeLevel(1); await treeLevel(0);
  const physics = new Physics();
  addSolids(physics as any, { zone: world.zone, placed: world.flora.placed, props: world.props.colliders, ground: (x, z) => world.ground(x, z) });
  placedSolids(physics, (x, z) => world.ground(x, z));
  const barrow = new Barrow(physics as any) as any; engine.scene.add(barrow.group);
  engine.scene.updateMatrixWorld(true);
  return { scene: engine.scene, world, physics, barrow, trees: treeKit()! };
}
