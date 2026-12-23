// Cut: the browser. The room paints bark, signs and maps on canvases and loads pictures from its own public folder.
// Import this before any of the room's code. Real pixels, no page.
import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { atOurSize } from '../pictures.ts';
import room from '../../room.json' with { type: 'json' };

/** The room's public folder, which is only ever read. */
export const PUBLIC = fileURLToPath(new URL(`../../${room.room}/public/`, import.meta.url));
export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

const known = new Map<string, Promise<Pixels>>();
/** The pixels of one of the room's pictures, top row first. `path` starts at its public folder. */
export function pixelsOf(path: string): Promise<Pixels> {
  const file = path.replace(/^\.?\//, '');
  let p = known.get(file);
  if (!p) known.set(file, (p = decode(readFileSync(PUBLIC + file)).then((all) => atOurSize(file, all))));
  return p;
}
export async function decode(bytes: Uint8Array): Promise<Pixels> {
  const i = await loadImage(Buffer.from(bytes)), c = createCanvas(i.width, i.height), g = c.getContext('2d');
  g.drawImage(i, 0, 0);
  return { data: g.getImageData(0, 0, i.width, i.height).data, width: i.width, height: i.height };
}

/** Work the room started and never waits for itself. */
export const waiting: Promise<unknown>[] = [];
class Picture {
  onload: (() => void) | null = null; onerror: ((e: unknown) => void) | null = null; width = 0; height = 0; canvas: Canvas | null = null;
  set src(path: string) {
    waiting.push(pixelsOf(path).then((p) => {
      this.width = p.width; this.height = p.height; this.canvas = createCanvas(p.width, p.height);
      const g = this.canvas.getContext('2d'), d = g.createImageData(p.width, p.height); d.data.set(p.data); g.putImageData(d, 0, 0);
      this.onload?.();
    }));
  }
}
const make = (kind: string): unknown => {
  if (kind !== 'canvas') throw new Error(`the room asked the browser for <${kind}>`);
  const c = createCanvas(300, 150), get = c.getContext.bind(c) as (k: '2d') => ReturnType<Canvas['getContext']>;
  return Object.assign(c, { getContext(k: '2d') { const g = get(k); if (!('ours' in g)) { const draw = g.drawImage.bind(g) as (...a: unknown[]) => void; Object.assign(g, { ours: true, drawImage: (i: unknown, ...a: unknown[]) => draw(i instanceof Picture ? i.canvas : i, ...a) }); } return g; } });
};
// `window` only takes the room's debug handles.
Object.assign(globalThis, { window: globalThis, document: { createElement: make, createElementNS: (_: string, kind: string) => make(kind), body: null }, Image: Picture });
