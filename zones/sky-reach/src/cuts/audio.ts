// Cut: the room's sound. Every call is accepted and does nothing.
export type SfxName = string;
const quiet: any = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : quiet), apply: () => undefined });
export const audio: any = quiet;
