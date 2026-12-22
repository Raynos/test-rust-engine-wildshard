// where the time goes in Pine Hollow
const t0 = performance.now(); (globalThis as any).__stage = (n: string) => console.error(((performance.now() - t0) / 1000).toFixed(1) + 's', n);
await import('./pine-hollow.ts');
