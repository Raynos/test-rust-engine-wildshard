// The town's own code, set going: who lives there is where that game has them on a golden evening, once the traveller has
// come in from the wreck and before they have done anything for anybody.
import type { Frame } from './trace.ts';

export const imports = `
import { G } from './src/core/g';
import { Events } from './src/core/events';
import { buildTerrainCollider, initPhysics } from './src/core/physics';
import { prepareGeology } from './src/render/geology';
import { makeNoiseTexture } from './src/render/textures';
import { hideGrain } from './src/entities/garmentWear';
import { MOODS } from './src/render/atmosphere';
import { TerrainData } from './src/world/height';
import { TerrainMesh } from './src/world/terrainMesh';
import { buildLandforms } from './src/world/landforms';
import { sleepingGround } from './src/world/sleepingGround';
import { buildTown } from './src/world/dressing/town';
import { buildWatchChute } from './src/world/dressing/watchChute';
import { buildSites } from './src/world/dressing/sites';
import { buildSetPieces } from './src/world/dressing/setpieces';
import { Interactables } from './src/worldlogic/interact';
import { Npcs } from './src/worldlogic/npcs';
import { Routes } from './src/worldlogic/routes';
import { LastwaterLife } from './src/worldlogic/life';
import { DesertSocial } from './src/worldlogic/social';
import { QuestGate } from './src/worldlogic/questGate';
import { Weather } from './src/worldlogic/weather';
import { Discovery } from './src/worldlogic/discovery';
import { WorldScript } from './src/worldlogic/world';
import { Caravans } from './src/mounts/caravans';
import { makeCamel } from './src/render/creatures/camel';
import { Hoofbeats } from './src/mounts/hoofbeats';
import { CAMEL_TUNING } from './src/mounts/camel';
import { DROVER_BARKS } from './src/mounts/data';
import { NPCS } from './src/world/cast';
import { NPC_SCRIPTS } from './src/quests/content/npcDialogue';
import { Dialogue } from './src/quests/dialogue';
import { makeHumanKind, makeNpc } from './src/render/humans';
import { BONE_NAMES } from './src/entities/humanoidBody';
import * as THREE from 'three';
export { G, Events, buildTerrainCollider, initPhysics, prepareGeology, makeNoiseTexture, hideGrain, MOODS, TerrainData, TerrainMesh, buildLandforms, sleepingGround, buildTown, buildWatchChute, buildSites, buildSetPieces,
  Interactables, Npcs, Routes, LastwaterLife, DesertSocial, QuestGate, Weather, Discovery, WorldScript, Caravans, makeCamel, Hoofbeats, CAMEL_TUNING, DROVER_BARKS, NPCS, NPC_SCRIPTS, Dialogue, makeHumanKind, makeNpc, BONE_NAMES, THREE };`;

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Room = any;

/** The land, the houses and the camps, so that everybody finds their way round them. */
export async function build(room: Room, page: unknown): Promise<void> {
  Object.assign(globalThis, { document: page });
  const { G, THREE } = room, nothing: unknown = new Proxy(() => {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : nothing), apply: () => nothing, set: () => true });
  Object.assign(G, { events: new room.Events(), time: { now: 0, dt: 0, rawDt: 0, real: 0, scale: 1, frame: 0 }, scene: new THREE.Scene(), camera: undefined, renderer: nothing, render: nothing, canvas: nothing, uiRoot: nothing });
  const done = new Set(['main_01_dead_air']), flags = new Set(['imra_at_lastwater']);
  G.story = { has: (f: string) => flags.has(f), get: (f: string) => flags.has(f), set() {}, inc() {} };
  G.quests = { status: (id: string) => (done.has(id) ? 'done' : 'none'), currentStep: () => undefined, stepIndex: () => -1, stepIndexOf: () => 0, hasRequiredTalk: () => false, npcMarker: () => null, availableAt: () => [], talksAt: () => [], def: () => undefined };
  const physics = room.initPhysics(), geology = room.prepareGeology(), terrain = new room.TerrainData();
  terrain.build(); G.terrain = terrain; await physics; room.buildTerrainCollider(terrain);
  G.noiseTex = room.makeNoiseTexture(256); G.terrainMesh = new room.TerrainMesh(terrain, G.noiseTex); await geology;
  G.landforms = room.buildLandforms(); G.ridge = room.sleepingGround(); G.physics.step();
  room.buildTown(G.scene); room.buildWatchChute(G.scene); G.physics.step();
  G.interact = new room.Interactables(); G.worldScript = new room.WorldScript(G.interact, new room.QuestGate(), new room.Weather(), new room.Discovery());
  room.buildSites(G.scene); room.buildSetPieces(G.scene); G.physics.step();
}

export interface Someone { id: string; name: string; title: string; kind: 'resident' | 'worker' | 'traveller' | 'caravan'; def: any; frames: Frame[] }
/** So many seconds of everybody, 30 times a second. */
export function watch(room: Room, seconds: number, rate: number): { people: Someone[]; social: any } {
  const { G, THREE } = room, actors: any[] = [];
  const body = (): unknown => ({ root: new THREE.Group(), height: 1.82, radius: 0.4, pose: { action: 'idle', task: '', gesture: '', speed: 0, aimYaw: 0, aimPitch: 0, progress: 0, taskTime: 0, actionT: 0 }, update() {}, point: () => false, dispose() {} });
  G.visuals = { npc: body, humanoid: body }; G.actors = { add: (a: unknown) => actors.push(a) };
  // The hour at which that game's sky is the golden one.
  const weather = { shift: 'evening', night: 0, hour: 17.1, kind: 'clear' }; G.weather = weather;
  const interact = new room.Interactables(), npcs = new room.Npcs(interact); G.npcs = npcs; const routes = new room.Routes(); G.routes = routes;
  const life = new room.LastwaterLife(routes, npcs, weather), social = new room.DesertSocial(interact, routes), people: Someone[] = [
    ...[...npcs.actors.values()].map((a: any): Someone => ({ id: a.def.id, name: a.def.name, title: a.def.title, kind: 'resident', def: a.def, frames: [] })),
    ...life.people.map((a: any): Someone => ({ id: a.def.id, name: a.def.name, title: a.def.role, kind: 'worker', def: a.def, frames: [] })),
    ...social.people.map((p: any): Someone => ({ id: p.id, name: p.name, title: p.role, kind: 'traveller', def: p.actor.def, frames: [] })),
  ], dt = 1 / rate;
  for (let t = 0; t < seconds; t += dt) {
    G.time.now = t; G.time.dt = dt; npcs.update(dt); life.update(dt); social.update(dt);
    actors.forEach((a, i) => {
      a.update(dt); const p = a.body.pose;
      people[i]!.frames.push({ x: a.pos.x, y: a.pos.y, z: a.pos.z, yaw: a.yaw, pose: { action: p.action, task: p.task ?? '', gesture: p.gesture ?? '', speed: p.speed, aimYaw: p.aimYaw, aimPitch: p.aimPitch, progress: p.progress ?? 0, taskTime: p.taskTime ?? 0, actionT: p.actionT } });
    });
  }
  return { people, social };
}
