// The places under the yard that one can walk into. In the room a door moves you there; here stairs lead down to them (src/ways.ts).
// Nothing here needs three.js or the room, because the room's modules read it as they load.
export const OPEN: readonly string[] = ['vault', 'locks', 'workings', 'arena'];
/** Whether stairs stand where the room has the lift that takes you to a place, or back up from where you arrive. */
export const noLift = (place: string): boolean => OPEN.includes(place);
