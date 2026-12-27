// The one hour it always is here. Everything that light touches follows from this word: sun, sky, haze, last colour step, the glow in leaves and cloth, the far looks and
// the light that the cook stores. tools/shoot-room.ts takes the room's pictures at it too, so the two can't part.
import './cuts/browser.ts';
import { MOODS } from './room/render/atmosphere.ts';
import { clockMood } from './room/worldlogic/weather.ts';

/** On the room's own clock: a new player arrives at 6, at dawn. 17.1 is its golden afternoon. */
export const HOUR = Number(process.env.DUNES_HOUR ?? 6);
const at = clockMood(HOUR);
// Between two moods the room blends them; a zone stands still, and its numbers are held against one of them. So the hour has to be one that is all one mood.
if (at.from !== at.to && at.fraction > .001 && at.fraction < .999) throw new Error(`At ${HOUR} the room is between ${at.from} and ${at.to}: take an hour that is one of them alone`);
/** The name of the room's mood at that hour, and its numbers. */
export const MOOD_NAME = at.fraction < .5 ? at.from : at.to, MOOD = MOODS[MOOD_NAME];
