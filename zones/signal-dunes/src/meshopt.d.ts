// three ships this file without types. The room gives it both sizes of index.
declare module 'three/addons/libs/meshopt_simplifier.module.js' {
  type Index = Uint16Array | Uint32Array;
  export const MeshoptSimplifier: {
    supported: boolean;
    ready: Promise<void>;
    simplify<I extends Index>(index: I, positions: Float32Array, stride: number, target: number, error: number, flags?: string[]): [I, number];
    simplifyWithAttributes<I extends Index>(index: I, positions: Float32Array, stride: number, extra: Float32Array, extraStride: number, weights: number[], lock: unknown, target: number, error: number, flags?: string[]): [I, number];
  };
}
