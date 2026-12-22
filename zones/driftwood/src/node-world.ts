// What the room's world code needs from a browser: a page with no address, and a canvas to read pictures through.
import { createCanvas, loadImage } from '@napi-rs/canvas';

const g = globalThis as any;
g.location ??= { search: '' };
g.document ??= {
  documentElement: { dataset: {} },
  createElement: (tag: string) => { if (tag !== 'canvas') throw new Error(`the room asked for a <${tag}>`); return createCanvas(1, 1); },
};
g.createImageBitmap ??= async (b: Blob) => { const im: any = await loadImage(Buffer.from(await b.arrayBuffer())); im.close ??= () => {}; return im; };
