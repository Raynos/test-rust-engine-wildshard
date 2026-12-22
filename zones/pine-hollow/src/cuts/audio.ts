// Cut: sound.
export const audio = new Proxy({}, { get: () => () => {} }) as Record<string, (...a: unknown[]) => void>;
export const doorShut = (): void => {}, doorSwing = (): void => {};
