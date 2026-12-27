// The haze over the country, placed by hand, and the line the sun reaches down to.
//
//  - `LAYERS`: shallow beds of dust and evening haze where a view wants one: behind the town, over a
//    chasm, along a wall's foot. base/air.ts adds the nearest few to its aerial perspective.
//  - `sunLine`: how low the sunlight comes at each column of the country. The sun never moves, so one
//    sweep over the height field at load answers it for good, and the haze can be gold where the sun
//    is in it and violet where a mesa stands in the way.
//
// No three.js in here, so the unit tests can load it.

/** A soft flattened heap of haze: thickest at its heart, a third of that at `r` metres out. */
export interface Layer {
  id: string;
  at: [number, number, number];
  r: [number, number, number];
  /** How much of the view it takes, looked through level at its heart by the shorter way (optical depth). */
  thick: number;
  /** The least share of the sun it is given, for dust that stands in a mesa's long shadow and must still catch the light. */
  lit?: number;
}

export const LAYERS: Layer[] = [
  // Main Street: dust hangs past the wagons, between the last roofs and the rock
  { id: 'street end', at: [230, 253, 152], r: [70, 5, 24], thick: 0.6 },
  // what the wagons have just raised: low, thin and full of sun, so the rock stands well behind them
  { id: 'wagon dust', at: [226, 252.2, 124], r: [34, 2.6, 9], thick: 0.62, lit: 0.85 },
  // and the breath of the canyon stands over the rim behind it
  { id: 'town gulf', at: [240, 236, 226], r: [130, 20, 46], thick: 0.55 },
  // the chasm between the Longrope's shelf and the Needles' wall
  { id: 'needles gulf', at: [392, 216, 156], r: [90, 23, 46], thick: 0.5 },
  { id: 'needles foot', at: [430, 253, 66], r: [46, 4, 26], thick: 0.3 },
  { id: 'lazy k', at: [444, 253, 288], r: [48, 4.5, 34], thick: 0.45 },
  { id: 'mission foot', at: [104, 253, 250], r: [50, 5, 30], thick: 0.5 },
  { id: 'west road', at: [24, 253, 200], r: [60, 4, 60], thick: 0.4 },
  { id: 'perdition', at: [206, 126, 262], r: [44, 5, 30], thick: 0.45 },
  { id: 'narrows', at: [350, 27, 190], r: [80, 9, 34], thick: 0.5 },
  { id: 'widows bend', at: [276, 28, 256], r: [60, 10, 50], thick: 0.55 },
  { id: 'gate rock', at: [150, 27, 366], r: [56, 9, 44], thick: 0.5 },
  { id: 'gulch', at: [392, 176, 388], r: [54, 14, 40], thick: 0.5 },
  { id: 'high rim', at: [390, 374, 474], r: [70, 4, 34], thick: 0.35 },
];

/** For each layer, how much it counts from here: the nearest `n` in full, fading out before the next would come in. */
export function pickLayers(x: number, y: number, z: number, n: number, out: { layer: Layer; k: number }[] = []): { layer: Layer; k: number }[] {
  const far = LAYERS.map((layer) => {
    const { at, r } = layer;
    return { layer, d: Math.hypot(at[0] - x, (at[1] - y) * 1.5, at[2] - z) / (Math.max(r[0], r[2]) + 40) };
  }).sort((a, b) => a.d - b.d);
  const cut = far[n]?.d ?? Infinity;
  out.length = 0;
  for (let i = 0; i < n && i < far.length; i++) out.push({ layer: far[i]!.layer, k: Math.min(1, Math.max(0, (cut - far[i]!.d) / (0.22 * cut))) || (cut === Infinity ? 1 : 0) });
  return out;
}

/**
 * The height at which sunlight starts over each column of a height field: under it the column stands
 * in some mesa's shadow. `sun` is the way to the sun. The edges of the field answer "all lit".
 */
export function sunLine(h: Float32Array, nx: number, nz: number, cell: number, sun: { x: number; y: number; z: number }): Float32Array {
  const out = new Float32Array(nx * nz).fill(-1e3);
  // a step of one column toward the sun, and what of the next row that lands on
  const dx = sun.x < 0 ? -1 : 1;
  const side = sun.z / Math.abs(sun.x);
  if (Math.abs(side) > 1) throw new Error('sunLine sweeps along x: the sun is too far round to z');
  const jd = side < 0 ? -1 : 1;
  const w = Math.abs(side);
  const drop = (cell * Math.hypot(1, side) * sun.y) / Math.hypot(sun.x, sun.z);
  for (let s = 1; s < nx - 1; s++) {
    const i = dx < 0 ? s : nx - 1 - s;
    const from = i + dx;
    for (let j = 1; j < nz - 1; j++) {
      const a = j * nx + from;
      const b = Math.min(nz - 1, Math.max(0, j + jd)) * nx + from;
      const top = (q: number) => Math.max(h[q]!, out[q]!);
      out[j * nx + i] = top(a) * (1 - w) + top(b) * w - drop;
    }
  }
  return out;
}
