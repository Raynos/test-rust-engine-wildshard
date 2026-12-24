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

/** Places near the border that stay exactly where they are: x, z and how far round them, metres. */
const KEPT = [[230, -78, 14], [-212, -150, 13], [-144, -158, 15], [-119, -164, 16]] as const;
const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * The mountains end inside the square. The room's own go on past 250 m, so at the border the land stood up to 157 m high and was cut off there
 * like a board. Now their crest stands some 29 m further in, as high as the room's, so that the skyline from inside is the same, and behind it
 * the land falls to the road as a face of rock: buttresses with narrow ledges, gullies between them that climb less steeply, and scree at the
 * foot. The room does the rest by its own rules: it stands its walls on whatever is steeper than 52 degrees, and its snow and spruces go by
 * height and slope. `base` is the room's land, `noise` gives 0 to 1. Land that is lower than the face stays as it is.
 */
export function flank(x: number, z: number, base: (x: number, z: number) => number, noise: (x: number, z: number) => number): number {
  const a = 250 - Math.abs(x), b = 250 - Math.abs(z);
  if (!travel.on || Math.min(a, b) > 108) return base(x, z);
  const hold = Math.max(...KEPT.map(([u, v, r]) => smooth(r * 2.6, r, Math.hypot(x - u, z - v))));
  // The land further out, moved in: 29 m at the crest and less behind it, down to nothing 108 m in. Only what is a mountain moves.
  const moved = (w: number): number => base(x + Math.sign(x) * 29 * w * (1 - smooth(40, 108, a)), z + Math.sign(z) * 29 * w * (1 - smooth(40, 108, b)));
  const own = base(x, z), h = moved(smooth(45, 95, Math.max(own, moved(1))) * (1 - hold)); if (h < 2) return h;
  // Metres from the border. Round a corner it is measured from an arc, so there is no edge there.
  const ROUND = 36, m = Math.max(0, 1 - Math.abs(a - b) / ROUND), d = Math.min(a, b) - m * m * ROUND / 4;
  // Buttress (1) or gully (0): by the bearing from the middle, so that they run up the face and round the corners. They bend a little on the way.
  const far = Math.hypot(x, z) || 1, bend = (noise(x * .03 + 7, z * .03) - .5) * .35, cx = x / far - bend * z / far, cz = z / far + bend * x / far;
  const rib = Math.max(hold, smooth(.37, .56, noise(cx * 6.5 + 20, cz * 6.5 + 20) * .85 + noise(cx * 17 + 5, cz * 17 + 50) * .15)), inwards = Math.min(1, Math.max(0, d) / 10);
  const deep = Math.max(0, d + ((noise(x * .035, z * .035) - .5) * 12 + (noise(x * .11 + 40, z * .11) - .5) * .8 - (1 - rib) * 2) * inwards * (1 - hold) + hold * 2 * inwards);
  // Scree at the foot, wide in some places and narrow in others. Then faces and ledges on a buttress, or the gully's floor, which steepens higher up.
  const scree = 2 + 5 * smooth(.35, .65, noise(x * .024 + 70, z * .024 + 9)) * (1 - hold), up = Math.max(0, deep - scree), STEP = 8 + 7 * noise(cx * 4 + 90, cz * 4), LEDGE = 2 + 3.4 * smooth(.35, .6, noise(x * .03 + 30, z * .03 + 60)), FACE = STEP - LEDGE;
  const shift = noise(x * .016 + 9, z * .016 + 70) * 40, at = (v: number): number => { const k = Math.floor(v / STEP), r = v - k * STEP; return k * (FACE * 7.4 + LEDGE * .6) + Math.min(r, FACE) * 7.4 + Math.max(0, r - FACE) * .6; };
  const rock = at(up + shift) - at(shift), gully = up * 1.9 + Math.max(0, up - 7) ** 2 * .2;
  const top = 2.5 + Math.min(deep, scree) * .9 + gully + (rock - gully) * rib, soft = 3, k = Math.max(0, soft - Math.abs(h - top)) / soft;
  return Math.min(h, top) - k * k * soft * .25 * Math.min(1, Math.max(0, h - 2) / 6);
}
