// The fingerposts at the roads' forks: where each stands, which way each arm
// points, what it names and which country that road walks into. One table,
// read by the dressing (the posts themselves), by the HUD (the plate that
// prints an arm's name and the levels its country asks for when you stand at
// the post) and by the audit that every fork has one (posts.test.ts).
// BORROW-R1 borrow 4: "a fingerpost with levels at every fork".
import { ZONES } from '../data/roster.ts';
import type { ZoneId } from '../data/roster.ts';
import { ROADS } from './layout.ts';
import type { V2 } from './layout.ts';

export interface PostArm { dx: number; dz: number; to: string; zone: ZoneId }
export interface Post { id: string; x: number; z: number; seed: number; arms: PostArm[] }

const arm = (dx: number, dz: number, to: string, zone: ZoneId): PostArm => {
  const l = Math.hypot(dx, dz);
  return { dx: dx / l, dz: dz / l, to, zone };
};

export const POSTS: Post[] = [
  // the yard: the four roads out of the Hollow
  { id: 'yard', x: -9.5, z: 19.2, seed: 600, arms: [arm(0, -1, 'North road', 'meadow'), arm(1, -0.1, 'East road, the mill', 'meadow'), arm(0.05, 1, 'South road', 'meadow'), arm(-1, 0, 'West road', 'meadow')] },
  { id: 'east_quarry', x: 78.5, z: 15, seed: 601, arms: [arm(-1, -0.15, 'Mossgate Hollow', 'hollow'), arm(1, -0.1, 'The mill pond', 'meadow'), arm(0.27, -1, 'The quarry road', 'quarry')] },
  { id: 'mill_lane', x: 134, z: 11, seed: 602, arms: [arm(-1, 0.1, 'Mossgate Hollow', 'hollow'), arm(-0.2, 1, 'The mill', 'meadow'), arm(1, -0.2, 'East gate', 'quarry')] },
  { id: 'south_fork', x: 3.5, z: 77.5, seed: 603, arms: [arm(-0.2, -1, 'Mossgate Hollow', 'hollow'), arm(1, -0.2, 'The Ford, the causeway', 'bog'), arm(-1, 0.35, 'The downs track', 'downs'), arm(0.05, 1, 'Boar paddock, south gate', 'meadow')] },
  { id: 'north_fork', x: 24, z: -123, seed: 604, arms: [arm(-0.2, 1, 'Mossgate Hollow', 'hollow'), arm(-1, -1, 'The ridge trail', 'ridge'), arm(0, -1, 'The pass, north gate', 'ridge')] },
  { id: 'quarry_ramp', x: 109.8, z: -82.6, seed: 605, arms: [arm(-0.43, 0.9, 'The east road', 'meadow'), arm(0.43, -0.9, 'The quarry floor, by the road', 'quarry'), arm(0.83, -0.55, 'The pit, by the ramp', 'quarry')] },
  { id: 'ford', x: 77.6, z: 119.4, seed: 606, arms: [arm(-0.72, -0.69, 'The stile, the Hollow', 'meadow'), arm(0.62, -0.78, 'The mill, by the Ford path', 'meadow'), arm(0.55, 0.83, 'The causeway', 'bog')] },
  { id: 'thicket_oak', x: -121.5, z: 25.5, seed: 61, arms: [arm(1, 0.1, 'Mossgate Hollow', 'hollow'), arm(-27, -32, 'The Great Oak', 'thicket'), arm(-1, -0.2, 'West gate', 'thicket')] },
  { id: 'causeway', x: 107.5, z: 155.5, seed: 951, arms: [arm(1, 0.05, 'The causeway', 'bog'), arm(-0.63, -0.78, 'The Ford', 'meadow'), arm(1, 0.9, 'The Sinkhole', 'bog')] },
  { id: 'tor', x: 147.2, z: 157.4, seed: 952, arms: [arm(-1, -0.05, 'The causeway, the Ford', 'bog'), arm(0.55, 0.83, 'Sedge Tor, by the path', 'bog'), arm(-0.13, 1, 'The Sinkhole', 'bog')] },
  { id: 'downs', x: -146.5, z: 177.5, seed: 2501, arms: [arm(1, -0.7, 'Thornring, the Hollow', 'downs'), arm(-1, 0.45, 'The barrow', 'downs'), arm(0.05, -1, 'Nine Wicks', 'downs')] },
  { id: 'ridge', x: -157.5, z: -186, seed: 1823, arms: [arm(1, 0, 'The saddle, the pass', 'ridge'), arm(-1, -0.4, 'High Beacon', 'ridge'), arm(0.7, 0.7, 'The tarn', 'ridge')] },
];

export const postById = (id: string): Post => {
  const p = POSTS.find((q) => q.id === id);
  if (!p) throw new Error(`no fingerpost ${id}`);
  return p;
};

/** The paint on the tail of an arm's board: the colour its country has on the map. */
export const COUNTRY_PAINT: Record<string, number> = {
  hollow: 0xe0a030, meadow: 0x6fa64a, thicket: 0x2f6b4a, bog: 0x8a7340, quarry: 0xb9b0a0, ridge: 0x5a86b8, downs: 0x9a78b0,
};

/** What an arm says under its name: the country it walks into and the levels that country asks for. */
export function armLevels(a: PostArm): string {
  const z = ZONES[a.zone], says = z.band ? `levels ${z.band[0]} to ${z.band[1]}` : 'a safe place';
  // (an arm that already names its country does not say the name twice)
  return a.to === z.name ? says[0].toUpperCase() + says.slice(1) : `${z.name} · ${says}`;
}

/**
 * Every fork of the roads: a point where three or more legs of road meet. A road passing through counts two legs, a
 * road ending there one. The roads that leave the yard meet round the pond, so the yard is one fork.
 */
export function roadForks(roads: readonly { pts: V2[] }[] = ROADS): V2[] {
  const HUB = 40, out: V2[] = [];
  let hub = 0;
  const legsAt = (x: number, z: number): number => {
    let legs = 0;
    for (const R of roads) {
      const n = R.pts.length;
      const first = Math.hypot(R.pts[0][0] - x, R.pts[0][1] - z) < 3, last = Math.hypot(R.pts[n - 1][0] - x, R.pts[n - 1][1] - z) < 3;
      if (first || last) { legs += 1; continue; }
      for (let q = 0; q < n - 1; q++) {
        const a = R.pts[q], b = R.pts[q + 1], ex = b[0] - a[0], ez = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez)));
        if (Math.hypot(a[0] + ex * t - x, a[1] + ez * t - z) < 3) { legs += 2; break; }
      }
    }
    return legs;
  };
  for (const R of roads) {
    for (const e of [R.pts[0], R.pts[R.pts.length - 1]]) {
      if (Math.hypot(e[0], e[1]) < HUB) { hub++; continue; }
      if (legsAt(e[0], e[1]) >= 3 && !out.some((f) => Math.hypot(f[0] - e[0], f[1] - e[1]) < 10)) out.push([e[0], e[1]]);
    }
  }
  if (hub >= 3) out.unshift([0, 7]);
  return out;
}
