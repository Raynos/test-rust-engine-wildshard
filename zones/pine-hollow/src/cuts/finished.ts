// Cut: the quests. The room's bridge, mill, forge and brake change as its story is told. Here it has been told: all of them are done.
const done = (_?: unknown): boolean => true;
export const millOpen = done, bridgeOpen = done, forgeLit = done, brakeFitted = done, fledged = done;
/** The owls call the patrol away for whoever hunts here. */
export class OwlPassage { open = 0; readonly ready = false; tick(_dt: number, _here: boolean): boolean { return false; } }
