// The climbs (V2-BUILD 6.1, 7.14): every marked ledge in the valley, by route. A ledge not in this list cannot
// be hung from (src/game/climb.ts findGrab reads only these), and every one here is drawn with its mark
// (src/play/climbing.ts); tests/climb.test.ts holds both to it.
//
// The eyrie (chapter 6, "the way up the Leopard Crags is a climb, the first in the game"): the splintered crag at
// the head of the glade with the eagle's nest on top (src/world/props.ts, "the eyrie on the Leopard Crags"; its
// solid is a cylinder 2.7 m round, from 4 m under the ground at its middle to 6.5 m over it). Its glade side falls
// away three metres below the middle, and the climb goes up that side and round to the south: jump to the low lip
// from the glade, edge along it until the second is in reach, leap to it, edge round the crag on it, leap to the
// third, and from it to the rim; pull up beside the nest. No hold is in reach of the next from where it is taken:
// each must be edged along. The holds are angles round the crag (0: +z, south; 90: +x, east).

import { CLIMB } from '../climb.ts';
import type { ClimbRoute, Ledge } from '../climb.ts';

/** The eyrie crag's middle (props.ts ex2, ez2) and its solid's top over the ground there. */
export const EYRIE = { x: -128.5, z: -198.5, r: 2.7, top: 6.5 } as const;

const deg = (d: number): number => (d * Math.PI) / 180;

/**
 * The Snow Crag (order 8.6, The Leopard and the Snow): the tall crag at the back of Lotus Ledge, its feet on the
 * ledge where Ak Bars hunts, its crown at the snow line, the highest place in the valley a rider can stand. Its solid
 * (src/world/props.ts) is a cylinder r round, from 4 m under the ledge to `top` over it; `base` is the ledge's height
 * at its foot, `at` metres out in front of its face (south). The climb goes round it: eleven ledges, each 2.1 m over
 * the last and starting 5 degrees short of where the last ends, so each is caught at one end and edged along to the
 * other, and the route winds once and a half round the rock to the rim.
 */
export const SNOW_CRAG = { x: -213, z: -157, r: 3.2, top: 24.1, at: 0.5, first: 3.1, rise: 2.1, ledges: 11 } as const;

/** The ledge's height at the Snow Crag's foot. */
export const snowBase = (heightAt: (x: number, z: number) => number): number => heightAt(SNOW_CRAG.x, SNOW_CRAG.z + SNOW_CRAG.r + SNOW_CRAG.at);

/**
 * Behind the Veil (order 7.3, chapter 11, The Verse No One Sings): the rock face behind the Snow Maiden's fall, from
 * the cave at its foot (layout.ts veil_cave, a pad at 45.3) up to the shelf the water pours off (about 69.5), where
 * the verse is cut. The face rises nearly sheer behind the water at x -140 from z -154 to -157 and lies back to the
 * shelf by -159. Its ledges run across it, lip along x at the face's own contour, each at most `rise` over the last
 * and with the hands no more than `reach` from it, so each is leapt to straight up from the last (closer where the
 * face lies back). The top is the shelf's own edge. Three reaches: the first hold of each (the first, and those a
 * third and two thirds of the way up) is under the water (`gust`) and is taken only while a gust parts it.
 */
export const VEIL = { x0: -140.9, x1: -139.1, x: -140, zFrom: -153.8, zTo: -161, first: 3.0, rise: 2.1, reach: 2.35 } as const;

/** The cave floor behind the Veil (the first hold is measured from it). */
export const veilBase = (heightAt: (x: number, z: number) => number): number => heightAt(VEIL.x, VEIL.zFrom + 0.4);

function veil(heightAt: (x: number, z: number) => number): ClimbRoute {
  const V = VEIL;
  const by = veilBase(heightAt);
  // where the face at x reaches height y, stepping back into it from the cave (the face runs a little across x, so
  // each lip is laid from its contour at both ends)
  const faceZ = (x: number, y: number): number => {
    let z = V.zFrom;
    while (z > V.zTo && heightAt(x, z) < y) z -= 0.05;
    return z;
  };
  // (the lip stands where the rock is a hand under it: where the face lies back, the lip is its edge)
  const lipZ = (x: number, y: number): number => faceZ(x, y - 0.3) + 0.05;
  // the top's lip is the shelf's own edge: as high as the ground a step in over it
  let yTop = by + 24;
  for (let i = 0; i < 8; i++) yTop = heightAt(V.x, lipZ(V.x, yTop) - CLIMB.pullIn);
  // the holds: up the face from the first, each as high as a leap reaches, until the top is in reach
  const ys = [by + V.first];
  for (let i = 0; i < 30; i++) {
    const y0 = ys[ys.length - 1];
    const z0 = lipZ(V.x, y0);
    if (Math.hypot(yTop - y0, lipZ(V.x, yTop) - z0) <= V.reach) break;
    let y = y0 + V.rise;
    while (y > y0 + 0.5 && Math.hypot(y - y0, lipZ(V.x, y) - z0) > V.reach) y -= 0.05;
    ys.push(y);
  }
  ys.push(yTop);
  const n = ys.length;
  const reaches = [0, Math.round(n / 3), Math.round((2 * n) / 3)];
  const ledges: Ledge[] = ys.map((y, k) => {
    const top = k === n - 1;
    // the top's lip at each end: a step out from where the shelf reaches its height
    // (and it is shorter: the shelf's edge is level only so far across)
    const x0 = top ? V.x0 + 0.3 : V.x0;
    const x1 = top ? V.x1 - 0.3 : V.x1;
    const az = top ? faceZ(x0, y) + CLIMB.pullIn : lipZ(x0, y);
    const bz = top ? faceZ(x1, y) + CLIMB.pullIn : lipZ(x1, y);
    const l = Math.hypot(x1 - x0, bz - az);
    return { id: top ? 'veil-top' : `veil-${k + 1}`, kind: 'line', ax: x0, az, bx: x1, bz, nx: -(bz - az) / l, nz: (x1 - x0) / l, y, top, gust: reaches.includes(k) };
  });
  const last = ledges[ledges.length - 1];
  const tz = (last.kind === 'line' ? last.az : V.zTo) - 0.8;
  return {
    id: 'veil',
    name: 'Behind the Veil',
    flag: 'climb:veil',
    foot: { x: V.x, y: by, z: V.zFrom + 0.6, yaw: Math.PI },
    top: { x: V.x, y: heightAt(V.x, tz), z: tz, r: 1.4 },
    ledges,
  };
}

/** Every climb, laid on the ground as it is (heightAt: the zone's). */
export function climbRoutes(heightAt: (x: number, z: number) => number): ClimbRoute[] {
  return [...eyrie(heightAt), snow(heightAt), veil(heightAt)];
}

function snow(heightAt: (x: number, z: number) => number): ClimbRoute {
  const S = SNOW_CRAG;
  const by = snowBase(heightAt);
  const ledges: Ledge[] = [];
  for (let k = 0; k < S.ledges; k++) {
    const top = k === S.ledges - 1;
    const a0 = -60 + 65 * k;
    ledges.push({ id: top ? 'snow-rim' : `snow-${k + 1}`, kind: 'arc', cx: S.x, cz: S.z, r: S.r, a0: deg(a0), a1: deg(a0 + (top ? 40 : 70)), y: by + S.first + S.rise * k, top });
  }
  const fx = S.x + Math.sin(deg(-25)) * (S.r + 1.2);
  const fz = S.z + Math.cos(deg(-25)) * (S.r + 1.2);
  return {
    id: 'snow',
    name: 'The Snow Crag',
    flag: 'climb:snow',
    foot: { x: fx, y: heightAt(fx, fz), z: fz, yaw: deg(-25) + Math.PI },
    top: { x: S.x, y: by + S.top, z: S.z, r: S.r - 0.25 },
    ledges,
  };
}

function eyrie(heightAt: (x: number, z: number) => number): ClimbRoute[] {
  const E = EYRIE;
  const ey = heightAt(E.x, E.z);
  const arc = (id: string, a0: number, a1: number, dy: number, top = false): Ledge => ({ id, kind: 'arc', cx: E.x, cz: E.z, r: E.r, a0: deg(a0), a1: deg(a1), y: ey + dy, top });
  const footA = deg(52);
  const fx = E.x + Math.sin(footA) * 3.9;
  const fz = E.z + Math.cos(footA) * 3.9;
  return [
    {
      id: 'eyrie',
      name: 'The eyrie',
      flag: 'climb:eyrie',
      foot: { x: fx, y: heightAt(fx, fz), z: fz, yaw: footA + Math.PI },
      top: { x: E.x, y: ey + E.top, z: E.z, r: E.r - 0.25 },
      ledges: [
        arc('eyrie-1', 15, 75, 0.2),
        arc('eyrie-2', 95, 155, 2.3),
        arc('eyrie-3', 145, 172, 4.4),
        arc('eyrie-rim', 150, 170, E.top, true),
      ],
    },
  ];
}
