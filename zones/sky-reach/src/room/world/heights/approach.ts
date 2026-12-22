import { smoothstep } from '../../util/noise.ts';

export const HARP = { x: 4, z: 10, yaw: 0.4 };
const c = Math.cos(HARP.yaw),
  s = Math.sin(HARP.yaw);

/** Ease the cross-slope into the string bed. The eastern terrace used
 * to displace riders by a metre just before the first note. */
export function stringBed(x: number, z: number, h: number): number {
  const u = (x - HARP.x) * c - (z - HARP.z) * s;
  const v = (x - HARP.x) * s + (z - HARP.z) * c;
  const weight = (1 - smoothstep(4.633, 8.113, Math.abs(u))) * (1 - smoothstep(1.971, 5.423, Math.abs(v)));
  const bed = -1.903 + 0.131 * v + 0.104 * u + 0.912 * smoothstep(1.171, 4.432, v);
  return h + (bed - h) * weight;
}

/** Both the stairs and the shoulders down to Hesk’s watch fire use
 * this same survey. Heights are relative to the island nominal Y.
 * The shrine once sat across a 6 m step with a broken pillar in the
 * middle of its return point. The old way now descends through two
 * rock cuts into the sheltered court. */
export const SIGNAL = {
  foot: -1.949,
  summit: 4.433,
  altar: 1.086,
  first: 2.34,
  yaw: Math.atan2(13, -7),
  length: Math.hypot(13, 7),
  shrine: Math.atan2(-8, -6),
  westEnd: 7.532,
};
export function rise(t: number) {
  return 0.067 + (SIGNAL.summit - SIGNAL.foot - 0.004) * t + 0.435 * Math.sin(Math.PI * t);
}
export function westernRise(t: number) {
  return (SIGNAL.altar - SIGNAL.foot) * t + 0.139 * Math.sin(Math.PI * t);
}

export function signalCut(x: number, z: number, h: number) {
  const { foot, summit, altar, first, length, westEnd } = SIGNAL;
  const court = Math.hypot(x, z);
  if (court > 19.73) return h;
  const blend = (a: number, b: number, t: number) => a + (b - a) * t;
  // Shallow basin with low shoulders for the tips of the wings.
  h = blend(foot, h, smoothstep(3.8, 7.81, court));
  const d = (13 * x - 7 * z) / length,
    u = (7 * x + 13 * z) / length;
  if (d > first - 1 && Math.abs(u) < 5.7) {
    const t = Math.max(0, Math.min(1, (d - first) / (length - first)));
    const shoulder = (1 - smoothstep(2.013, 5.692, Math.abs(u))) * (1 - smoothstep(length + 1, length + 4.915, d));
    const cut = foot + rise(t) - 0.331 + 0.268 * smoothstep(length - 0.722, length + 0.36, d);
    h = blend(h, d >= length ? summit : cut, shoulder);
  }
  // The lower leg joins the attunement point on the opposite side.
  const v = -(0.8 * x + 0.6 * z),
    a = 0.6 * x - 0.8 * z;
  if (v > first - 1 && Math.abs(a) < 6.2) {
    const landing = Math.hypot(x + 8, z + 6);
    h = blend(altar, h, smoothstep(2.811, 6.431, landing));
    const t = Math.max(0, Math.min(1, (v - first) / (westEnd - first)));
    const cut = foot + westernRise(t);
    h = blend(h, cut, (1 - smoothstep(1.988, 5.661, Math.abs(a))) * (1 - smoothstep(westEnd, westEnd + 2.41, v)));
  }
  return h;
}
