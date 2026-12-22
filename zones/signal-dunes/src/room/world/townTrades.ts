// The smithy's standing place and the steel surface over its forged stump.
export const BRASK_FURNACE = { x: 4.4, z: 27.6 };
export const BRASK_ANVIL = { x: 6.3, z: 28.9, strikeX: 6.397, strikeZ: 29.004, surface: .869 };
export const BRASK_STANCE = { x: 6.08, z: 29.7 };

// The lip of the serving shelf and standing place at the edge of the pool.
export const FENN_STALL = { x: -12, z: 29.9 };
export const FENN_CUP = { x: -11.95, z: 29.714, surface: .914, waterline: .168 * .52 - .001 };
export const FENN_ATTENTION = { x: -12.11, z: 29.39 };
export function fennServingPhase(taskTime: number): number { return (taskTime / 2.8 + .291) % 1; }
export const FENN_BANK = { x: -13, z: 25 };
