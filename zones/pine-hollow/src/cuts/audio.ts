// Cut: sound.
const still = (): unknown => new Proxy({}, { get: () => () => {} });
export const audio = still() as Record<string, (...a: unknown[]) => void>, speech = still() as any;
export const doorShut = (..._: unknown[]): void => {}, doorSwing = (..._: unknown[]): void => {};
