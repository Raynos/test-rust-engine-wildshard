// Where Brasscap's people can do a job of work: at a real bar, bench, rail or
// pump, standing or sitting clear of every wall. Each spot is written down by
// the code that builds the piece it belongs to, from the same numbers
// (rooms.ts `c.spot`, brasscap.ts `mark`), so a bar that moves takes its spot
// along. The lists fill while the town is built (world.ts `buildWorld`), and
// are empty before. spots.world.test.ts stands a body at each.

import type { When } from '../../game/data/town-stages.ts';

/** The jobs, by the names chars/workTools.ts gives them. */
export type JobName = 'sweep' | 'crate' | 'wipe' | 'smoke' | 'paper' | 'hammer' | 'saw' | 'pump' | 'cards' | 'horse';
export type SpotPlace = 'saloon' | 'sheriff' | 'guns' | 'store' | 'telegraph' | 'hotel' | 'bank' | 'assay' | 'street';

export interface WorkSpot {
  /** Its own name: `saloon-bar`, `depot-wagon`. */
  id: string;
  job: JobName;
  /** The boots, in the world; for `cards` the middle of the chair, which stands there. */
  position: { x: number; y: number; z: number };
  /** Yaw in radians: 0 looks along +z, a quarter turn along +x. */
  facing: number;
  /** Top of what is worked at, over that floor: a bar, a board, a rail, the pump's hinge; for `paper` the seat behind the knees. 0 where nothing is. */
  surfaceHeight: number;
  /** Free radius round the boots, from the knee up (a chair one sits on not counted). */
  clearance: number;
  /** Worked at only from one stage of the town to another (game/data/town-stages.ts). */
  when?: When;
}

/** One list for each room, and one for the street with its porches. */
export const WORK_SPOTS: Record<SpotPlace, WorkSpot[]> = { saloon: [], sheriff: [], guns: [], store: [], telegraph: [], hotel: [], bank: [], assay: [], street: [] };

/** How far ahead of the boots each job has its work (chars/townWork.ts poses the hands there). */
export const REACH = {
  /** From the near edge of a bar or a bench to the boots. */
  edge: 0.33,
  /** To the middle of a rail with a palm on it. */
  rail: 0.416,
  /** To the hinge of a pump's handle. */
  pump: 0.67,
  /** To the middle of a card table. */
  table: 0.85,
} as const;

/** A thing in a room that the game does something with (game/extras/rooms.ts): written down by what builds it, for the stages it is there. */
export interface RoomMark {
  id: string;
  at: { x: number; y: number; z: number };
  yaw: number;
  when?: When;
}
export const ROOM_MARKS: RoomMark[] = [];
export function addMark(id: string, at: { x: number; y: number; z: number }, yaw: number, when?: When): void {
  ROOM_MARKS.push({ id, at: { x: at.x, y: at.y, z: at.z }, yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)), ...(when && { when }) });
}

export function clearSpots(): void {
  ROOM_MARKS.length = 0;
  for (const list of Object.values(WORK_SPOTS)) list.length = 0;
}

export function addSpot(place: SpotPlace, id: string, job: JobName, at: { x: number; y: number; z: number }, facing: number, surfaceHeight: number, clearance: number, when?: When): void {
  const turn = Math.atan2(Math.sin(facing), Math.cos(facing));
  WORK_SPOTS[place].push({ id, job, position: { x: at.x, y: at.y, z: at.z }, facing: turn, surfaceHeight, clearance, ...(when && { when }) });
}
