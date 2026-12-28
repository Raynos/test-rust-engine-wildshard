// That game's own people, set going with nobody playing: its director's list of who stands where, its day plans by the hour,
// and its bodies.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Glb } from './body.ts';

export const imports = `
export { Vector3 } from 'three';
export { People, BODY_OF } from './src/play/people';
export { PEOPLE_DAYS, WALK, layWalks, legAt, wayTo } from './src/play/people-days';
export { HOUR_S } from './src/play/valley-riders';
export { NPC_SPOTS } from './src/play/placements';
export { surfaceGround, openAt } from './src/play/safe-ground';
export { NPCS } from './src/game/data/npcs';
export { Figure } from './src/actors/figure';
export { parseBody } from './src/actors/skin-body';
export { Physics } from './src/core/physics';
export { QUALITIES } from './src/core/engine';
export { Flora } from './src/world/flora';
export { getZone } from './src/world/layout';
export { Props } from './src/world/props';
export { addSolids } from './src/play/solids';
export { Herd } from './src/game/ai/herd';
export { HorseBody, IDLE_SECS, useHorseFiles, whiteMark } from './src/actors/horse-body';
export { parseHorseGlb } from './src/actors/horse-glb';
export { Gait, setGaitSource } from './src/actors/gait';
export { HORSE_COATS } from './src/actors/quadruped';
export { hash2 } from './src/core/math';
export { getPoi } from './src/world/layout';
`;
/* eslint-disable @typescript-eslint/no-explicit-any */
export type Room = any;
export interface Someone { id: string; name: string; title: string; person: any; file: { glb: Glb; extras: any }; folder: string }

export class Valley {
  readonly people: Someone[]; readonly #all: any; readonly #director: any; readonly #eye: any;
  /** Whether something as large as a person can stand there. */
  readonly open: (x: number, z: number) => boolean;
  private constructor(room: Room, all: any, director: any, people: Someone[], open: (x: number, z: number) => boolean) { this.open = open; this.#all = all; this.#director = director; this.people = people; this.#eye = new room.Vector3(); }
  static async open(room: Room, folder: string): Promise<Valley> {
    // The land with all that stands on it, so that everybody's way goes round it, as `tests/world-fixture.ts` there has it.
    const zone = room.getZone(), engine = { quality: { ...room.QUALITIES.high, tier: 'desktop' }, castShadow() {}, removeShadow() {}, scene: { add() {} } }, flora = new room.Flora(zone, engine), props = new room.Props(zone, engine), physics = await room.Physics.create();
    const ground = (x: number, z: number): number => { const h = zone.heightAt(x, z), d = props.deckAt(x, z); return d !== undefined && d > h ? d : h; }, water = (x: number, z: number): number => (props.deckAt(x, z) !== undefined ? 0 : zone.waterDepthAt(x, z));
    room.addSolids(physics, { zone, placed: flora.placed, props: props.colliders, ground }); const surface = room.surfaceGround(physics, ground, water); room.layWalks((x: number, z: number) => room.openAt(surface, x, z).why === 'open');
    // Nobody has done anything for anybody yet, so nobody waits at their post for a player.
    const director = { interactables: Object.values(room.NPC_SPOTS).map((s: any) => ({ kind: 'npc', ref: s.npc, x: s.x, y: ground(s.x, s.z), z: s.z, yaw: s.yaw, radius: 2.6 })), dialogue: null }, logic = { data: { npcs: room.NPCS, quests: {} }, active: () => [], questState: () => '', kept: () => undefined };
    const all = new room.People(engine, logic, director), people: Someone[] = []; all.ground = ground;
    all.list.forEach((p: any, i: number) => {
      const name = room.BODY_OF[p.id], bytes = readFileSync(join(folder, 'public/bodies', `${name}.glb`)), file = room.parseBody(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      p.asked = true; p.body = new room.Figure(file, null, undefined, (i * 0.213) % 1); p.body.follow(p.human); p.body.pose({ dt: 0 }); people.push({ id: p.id, name: p.name, title: p.title, person: p, file, folder: join(folder, 'public/bodies', file.extras.maps.dir) });
    });
    return new Valley(room, all, director, people, (x, z) => room.openAt(surface, x, z).why === 'open');
  }
  /** One step of one of them at an hour, seen from close by. While they talk, a player stands two metres before them. */
  step(who: Someone, dt: number, hour: number, talks = false): void {
    const p = who.person, away = talks ? 2 : 40; this.#director.dialogue = talks ? { npc: who.id } : null; const list = this.#all.list; this.#all.list = [p];
    this.#eye.set(p.x + 3, p.y + 1.7, p.z + 3); this.#all.update(dt, p.x + Math.sin(p.yaw) * away, p.y, p.z + Math.cos(p.yaw) * away, this.#eye, hour); this.#all.list = list;
  }
  /** How high that game's land is, with its decks. */
  ground(x: number, z: number): number { return this.#all.ground(x, z); }
}
