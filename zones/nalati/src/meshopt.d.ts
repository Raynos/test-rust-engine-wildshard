// three ships this file without types.
declare module 'three/examples/jsm/libs/meshopt_simplifier.module.js' {
  export const MeshoptSimplifier: {
    ready: Promise<void>;
    simplify(index: Uint32Array, positions: Float32Array, stride: number, target: number, error: number, flags?: string[]): [Uint32Array, number];
    simplifyWithAttributes(index: Uint32Array, positions: Float32Array, stride: number, extra: Float32Array, extraStride: number, weights: number[], lock: unknown, target: number, error: number, flags?: string[]): [Uint32Array, number];
  };
}
