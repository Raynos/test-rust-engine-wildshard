// What the room's world code needs from a browser: a canvas, to paint the roads and the lettered boards on.
import { createCanvas, Path2D } from '@napi-rs/canvas';

const g = globalThis as any;
if (!g.document) g.document = { createElement: (tag: string) => { if (tag !== 'canvas') throw new Error(`the room asked for a <${tag}>`); return createCanvas(1, 1); } };
/** Without it the room leaves its page of prints and signs unpainted. */
if (!g.Path2D) g.Path2D = Path2D;
/** And the page's address, which the room reads its switches from: none is set. */
if (!g.location) g.location = { search: '' };
