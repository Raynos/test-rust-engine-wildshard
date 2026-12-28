// What the room's world code needs from a browser: a canvas, to paint the roads and the lettered boards on.
import { readFileSync } from 'node:fs';
import { createCanvas, Image, Path2D } from '@napi-rs/canvas';

const g = globalThis as any;
if (!g.document) g.document = { createElement: (tag: string) => { if (tag !== 'canvas') throw new Error(`the room asked for a <${tag}>`); return createCanvas(1, 1); }, documentElement: { classList: { add: () => {} } } };
/** Without it the room leaves its page of prints and signs unpainted. */
if (!g.Path2D) g.Path2D = Path2D;
/** The woodcuts on the bills. A picture's address is that of a file in assets/. */
if (!g.Image) g.Image = class extends Image {
  // @ts-expect-error: the room gives an address, and the canvas takes the file itself
  set src(path: string) { super.src = readFileSync(new URL(`../assets${path}`, import.meta.url)); }
};
/** And the page's address, which the room reads its switches from: none is set. */
if (!g.location) g.location = { search: '' };
