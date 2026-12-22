import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { P, TAU, V, brass } from './craft.ts';

/** The same loop crosses over, then under, on the two bridles. */
export function lineKnot(b: MeshBuilder): void {
  const thread = { color: [P.red, 0xf56d32] as [number, number], finish: 16 };
  const point = (t: number) => V(0.363 * Math.sin(t), 0.144 * Math.sin(2 * t), 0.044 * Math.cos(t));
  for (let i = 0; i < 24; i++) b.pole(point(TAU * i / 24), point(TAU * (i + 1) / 24), 0.046, 5, thread);
  b.box(0.105, 0.134, 0.203, brass);
  b.box(0.148, 0.073, 0.219, { color: P.ivory });
}
