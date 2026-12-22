// Cut: the game round the world. Its world code still asks for people, quests, travel and an exam; these answer with nothing.
import { nothing } from './browser.ts';

export const addEmitter = (..._: unknown[]): void => {};                                // sounds that hang in the air
export const KEY_IDS: string[] = [], FOLK: Record<string, unknown> = {};    // the people of the town
export const GUIDE_TARGETS: unknown[] = [], GUIDE_GIVERS: string[] = [], GUIDE_INTERIOR: Record<string, unknown> = {};
export const Travel = nothing, JobBoards = nothing, FieldRunner = nothing;
export type Travel = any;
export type JobBoards = any;
export const arrival = (..._: unknown[]): { x: number; z: number; yaw: number } => ({ x: 0, z: 0, yaw: 0 });

/** Where the vault's eight pillars and their lamps stand (the room: systems/mechanics/exam.ts). The exam itself stayed behind. */
export const EXAM_LAMP_HEIGHT = 4.2;
export const EXAM_PILLARS = Array.from({ length: 8 }, (_, i) => {
  const a = i * Math.PI / 4 + .39, x = Math.cos(a) * 15.6, z = Math.sin(a) * 19.5, length = Math.hypot(x, z), nx = -x / length, nz = -z / length;
  return { i, x, z, yaw: Math.atan2(nx, nz), lampX: x + nx * 1.44, lampZ: z + nz * 1.44 };
});
export class WardenExam { constructor(..._: unknown[]) {} stop(): void {} start(..._: unknown[]): void {} update(..._: unknown[]): void {} }
