// The only thing the room's world code wants from a browser: an address, which picks its painted "cel" look.
(globalThis as any).location ??= new URL('http://zone.local/');
export {};
