// The travel version: the same valley, easy to cross. The four roads that already meet at the crossroads are wide enough
// to ride fast, and what stood on them steps to their side. The room's own code asks here, in places marked "travel".

/** Set before the room's modules load: they lay their roads out as they load. */
export const travel = { on: false };

/** Half the wide roads' trodden width, metres. */
export const HALF_ROAD = 7;
export const MAIN = ['north', 'south', 'east', 'west'] as const;
export const isMain = (id: string): boolean => travel.on && (MAIN as readonly string[]).includes(id);
/** A wide road is two cart tracks side by side. The room asks how far a place is from a track's middle, so this says that. */
export const fromTrack = (id: string, far: number): number => (isMain(id) ? (far < 3.4 ? (3.4 - far) * .44 : (far - 3.4) * .7) : far);
/** The full version's number, or the travel version's. */
export const either = <T>(full: T, wide: T): T => (travel.on ? wide : full);
