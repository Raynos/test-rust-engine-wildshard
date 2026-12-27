/** The one hour it always is here: the room's own when somebody begins (its src/systems/state.ts). shaders/sky.ts and common.ts hold numbers of this hour.
 * tools/shoot-room.ts takes the room's pictures at it too, so the two can't part. */
export const HOUR = Number(process.env.CRATEFALL_HOUR ?? 9.3);
