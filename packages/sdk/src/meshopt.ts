// three.js ships this one without types. A zone may have given it some of its own, so nothing here depends on whether there are any.
// @ts-ignore
import { MeshoptSimplifier as untyped } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

interface Simplifier {
  ready: Promise<void>;
  getScale(positions: Float32Array, stride: number): number;
  simplify(index: Uint32Array, positions: Float32Array, stride: number, target: number, error: number, flags?: string[]): [Uint32Array, number];
  simplifyWithAttributes(index: Uint32Array, positions: Float32Array, stride: number, extra: Float32Array, extraStride: number, weights: number[], lock: Uint8Array | null, target: number, error: number, flags?: string[]): [Uint32Array, number];
}
export const MeshoptSimplifier = untyped as unknown as Simplifier;
