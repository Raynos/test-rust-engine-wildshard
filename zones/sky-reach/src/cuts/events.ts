// Cut: the room's event bus. World modules still subscribe while they build; nobody ever emits.
export type GameEvents = Record<string, any>;
export const bus = { on: (_type: string, _fn: (e: any) => void) => () => {}, once: (_type: string, _fn: (e: any) => void) => () => {}, off: (_type: string, _fn: (e: any) => void) => {}, emit: (_type: string, _e?: unknown) => {} };
