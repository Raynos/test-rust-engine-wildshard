// Each country's own light (BORROW-R1 borrow 4: "six surface countries with
// their own ground, trees and light"). A tint on the sun, the sky's fill and
// the haze, and how thick the haze lies, blended by how much of each country
// the eye stands in. The Hollow is the plain day the others depart from.
import { zoneWeights } from '../world/layout.ts';

export interface Air { sun: [number, number, number]; sky: [number, number, number]; fog: [number, number, number]; haze: number }

export const COUNTRY_AIR: Record<string, Air> = {
  hollow: { sun: [1, 1, 1], sky: [1, 1, 1], fog: [1, 1, 1], haze: 1 },
  // a warm gold morning
  meadow: { sun: [1.04, 1.0, 0.94], sky: [1.0, 1.0, 0.98], fog: [1.03, 1.0, 0.95], haze: 1 },
  // green shade under the oaks, the far trees lost in it
  thicket: { sun: [0.88, 1.0, 0.82], sky: [0.84, 1.0, 0.88], fog: [0.8, 1.0, 0.84], haze: 1.7 },
  // a flat sallow light and a mist that never quite lifts
  bog: { sun: [0.95, 0.92, 0.76], sky: [0.96, 0.96, 0.84], fog: [0.98, 0.97, 0.78], haze: 2.4 },
  // hard white light off cut stone
  quarry: { sun: [1.12, 1.06, 0.96], sky: [1.05, 1.02, 0.97], fog: [1.08, 1.03, 0.93], haze: 0.8 },
  // thin cold air: a white sun, blue in every shadow, and you can see for miles
  ridge: { sun: [0.96, 1.0, 1.1], sky: [0.82, 0.97, 1.26], fog: [0.8, 0.94, 1.24], haze: 0.5 },
  // a silver, heathery light with a soft haze on the barrows
  downs: { sun: [1.0, 0.95, 1.03], sky: [1.0, 0.93, 1.1], fog: [1.03, 0.93, 1.12], haze: 1.3 },
};

const _w: Record<string, number> = {};

// Above the pool, clear sunlight reaches the turf and cool skylight opens up
// the cliff shade. The Mistfall and wet lowland retain their sallow air.
const clearMarshAir: Air = {
  sun: [1.02, 1, 0.93], sky: [0.74, 0.90, 1.13], fog: [0.69, 0.87, 1.07], haze: 0.39,
};

/** The air at a point on the surface, written into `out`. */
export function airAt(x: number, z: number, out: Air, clearMarsh = 0): Air {
  for (const k in _w) delete _w[k];
  zoneWeights(x, z, _w);
  // the yard and the land about it: the Hollow's own plain day, as the ground map has it
  const d = Math.hypot(x, z), t = Math.min(1, Math.max(0, (d - 32) / 24)), hub = 1 - t * t * (3 - 2 * t);
  const H = COUNTRY_AIR.hollow;
  let haze = H.haze * hub;
  for (let i = 0; i < 3; i++) { out.sun[i] = H.sun[i] * hub; out.sky[i] = H.sky[i] * hub; out.fog[i] = H.fog[i] * hub; }
  for (const k in _w) {
    const a = COUNTRY_AIR[k] ?? H, w = _w[k] * (1 - hub);
    for (let i = 0; i < 3; i++) { out.sun[i] += a.sun[i] * w; out.sky[i] += a.sky[i] * w; out.fog[i] += a.fog[i] * w; }
    haze += a.haze * w;
    if (k === 'bog' && clearMarsh > 0) {
      const lifted = w * clearMarsh;
      haze += (clearMarshAir.haze - a.haze) * lifted;
      for (let i = 0; i < 3; i++) {
        out.sun[i] += (clearMarshAir.sun[i] - a.sun[i]) * lifted;
        out.sky[i] += (clearMarshAir.sky[i] - a.sky[i]) * lifted;
        out.fog[i] += (clearMarshAir.fog[i] - a.fog[i]) * lifted;
      }
    }
  }
  out.haze = haze;
  return out;
}

export const plainAir = (): Air => ({ sun: [1, 1, 1], sky: [1, 1, 1], fog: [1, 1, 1], haze: 1 });
