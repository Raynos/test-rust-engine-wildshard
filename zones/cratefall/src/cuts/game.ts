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

// ---- V4, "Last Shift" ----
// Numbers that shapes stand by are the room's own (its systems/crane-order.ts, saveguard.ts and drops/cargo.ts).
export const BRAKE = { id: 'berth_brake', x: 61.55, z: 113.3 } as const, SALVAGE = { id: 'berth_offcut', x: 52.75, z: 113.3 } as const;
export const CART_PARTS = ['Oak boards', 'Brake blocks', 'Brass wheel bands'] as const, JAW = .72;
export const receivingMark = (order: number): number => [0, -1.08, .9][order % CART_PARTS.length];
export const HERO_CENTER_Y = .86, TITAN_BOX = { scrip: 0, parts: {} };
/** Nobody works the road crane here: its load hangs where a new game finds it. */
export const craneStop = (..._: unknown[]): typeof BRAKE | typeof SALVAGE | null => null;
export const sendLoad = (..._: unknown[]): { xp: number; scrip: number } | undefined => undefined;
export const enclosed = (..._: unknown[]): boolean => false, screenBusy = enclosed;
export const advanceCrack = (..._: unknown[]): void => {}, deliver = advanceCrack, claimTitanBox = advanceCrack;
export const climbTips = (..._: unknown[]): (() => void) => () => {}, jumpHint = (..._: unknown[]): string => '', keyFor = jumpHint, skillKeys = (..._: unknown[]): string[] => [];
/** Campaign and drill: made and never asked again. They put nothing into the world. */
class Quiet { [k: string]: any; constructor(..._: unknown[]) {} update(..._: unknown[]): void {} }
export class LastShift extends Quiet {}
export class BellDrill extends Quiet {}
/** How far the Titan's hall has let its load go: nothing yet (the room: systems/relief.ts). */
export class Relief { left = false; right = false; crewClear = false; vented = false; recalled = false; crewProgress = 0; advance(_: number): void {} release(..._: unknown[]): boolean { return false; } minHp(..._: unknown[]): number { return 0; } phaseLabel(_: number): string { return ''; } instruction(_: number): string { return ''; } }
