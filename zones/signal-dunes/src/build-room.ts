// Runs the room's own world code, in the order its src/stage.ts and src/game.ts do, and gives back the finished scene.
// Left behind: everyone who lives there, the Undercroft under the Sink, the boss fight, quests, particles and sound.
import './cuts/browser.ts';
import { type BufferGeometry, PerspectiveCamera, Scene, type Mesh, type Object3D } from 'three';
import { G } from './room/core/g.ts';
import { Events } from './room/core/events.ts';
import { buildTerrainCollider, initPhysics } from './room/core/physics.ts';
import { prepareGeology } from './room/render/geology.ts';
import { makeNoiseTexture } from './room/render/textures.ts';
import { TerrainData } from './room/world/height.ts';
import { TerrainMesh } from './room/world/terrainMesh.ts';
import { buildLandforms } from './room/world/landforms.ts';
import { sleepingGround } from './room/world/sleepingGround.ts';
import { SleeperRig } from './room/entities/sleeperRig.ts';
import { GrapplePoints } from './room/combat/grapplePoints.ts';
import { buildTown } from './room/world/dressing/town.ts';
import { buildWatchChute } from './room/world/dressing/watchChute.ts';
import { buildHuntSites } from './room/enemies/huntSites.ts';
import { buildSites } from './room/world/dressing/sites.ts';
import { buildSetPieces } from './room/world/dressing/setpieces.ts';
import { Interactables } from './room/worldlogic/interact.ts';
import { QuestGate } from './room/worldlogic/questGate.ts';
import { Weather } from './room/worldlogic/weather.ts';
import { WorldScript } from './room/worldlogic/world.ts';
import { Discovery } from './room/worldlogic/discovery.ts';
import { regrade } from './wide.ts';

export interface Room { scene: Scene; terrain: TerrainData; ground: TerrainMesh; sleeper: Object3D; g: typeof G }

export async function buildRoom(): Promise<Room> {
  const nothing: unknown = new Proxy(() => {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : nothing), apply: () => nothing, set: () => true });
  Object.assign(G, { events: new Events(), time: { now: 0, dt: 0, rawDt: 0, real: 0, scale: 1, frame: 0 }, scene: new Scene(), camera: new PerspectiveCamera(), renderer: nothing, render: nothing, canvas: nothing, uiRoot: nothing });
  const physics = initPhysics(), geology = prepareGeology(), terrain = new TerrainData();
  terrain.build(); regrade(terrain); G.terrain = terrain;
  await physics; buildTerrainCollider(terrain);
  const noise = makeNoiseTexture(256); G.noiseTex = noise;
  const ground = new TerrainMesh(terrain, noise);
  G.terrainMesh = ground;
  await geology;
  G.landforms = buildLandforms();
  const rig = new SleeperRig(), ridge = (G.ridge = sleepingGround());
  rig.ground = ridge; rig.root.position.set(ridge.x, ridge.y, ridge.z); rig.root.rotation.y = ridge.yaw;
  G.scene.add(rig.root); G.sleeperRig = rig; rig.update(0, 0);
  G.physics.step();
  G.grapplePoints = new GrapplePoints().build(terrain);
  buildTown(G.scene); buildWatchChute(G.scene); buildHuntSites(G.scene);
  G.physics.step();
  // The camps, cairns and standing stones go where the room's script settles its rest and quest places.
  G.interact = new Interactables();
  G.worldScript = new WorldScript(G.interact, new QuestGate(), new Weather(), new Discovery());
  buildSites(G.scene); buildSetPieces(G.scene);
  G.physics.step();
  return { scene: G.scene, terrain, ground, sleeper: rig.root, g: G };
}

/** Triangles a mesh draws, copies counted. */
export const drawn = (m: Mesh): number => {
  const g = m.geometry as BufferGeometry & { instanceCount?: number }, n = (g.index?.count ?? g.getAttribute('position').count) / 3, copies = (m as unknown as { isInstancedMesh?: boolean; count: number }).isInstancedMesh ? (m as unknown as { count: number }).count : Number.isFinite(g.instanceCount) ? g.instanceCount! : 1;
  return n * copies;
};
