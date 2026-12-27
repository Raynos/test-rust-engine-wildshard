export const surface: Partial<Record<'noise' | 'cloud' | 'detail', Uint8Array<ArrayBuffer>>> = {};

export async function prepareSurfaces(): Promise<void> {
  let worker: Worker | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    worker = new Worker(new URL('./surface-thread.ts', import.meta.url), { type: 'module' });
    const w = worker;
    await new Promise<void>((resolve, reject) => {
      timeout = setTimeout(resolve, 5000);
      w.onerror = w.onmessageerror = reject;
      w.onmessage = ({ data }) => { Object.assign(surface, data); resolve(); };
    });
  } catch {
    // Each texture has a synchronous fallback.
  } finally {
    clearTimeout(timeout);
    worker?.terminate();
  }
}
