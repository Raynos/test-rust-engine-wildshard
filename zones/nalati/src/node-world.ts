// What the room's world code needs from a browser: its pictures decoded, and a canvas to draw tree shade on.
import { createCanvas, loadImage } from '@napi-rs/canvas';

const g = globalThis as any;
if (!g.document) {
  g.document = { createElement: (tag: string) => { if (tag !== 'canvas') throw new Error(`the room asked for a <${tag}>`); return createCanvas(1, 1); } };
  g.location = new URL('http://zone.local/');
  g.screen = { width: 1920, height: 1080 };
  g.createImageBitmap = async (b: Blob, o?: { imageOrientation?: string }) => {
    const im = await loadImage(Buffer.from(await b.arrayBuffer())), x = createCanvas(im.width, im.height).getContext('2d');
    if (o?.imageOrientation === 'flipY') { x.translate(0, im.height); x.scale(1, -1); }
    x.drawImage(im, 0, 0);
    return { width: im.width, height: im.height, data: new Uint8Array(x.getImageData(0, 0, im.width, im.height).data.buffer), close() { /* kept */ } };
  };
}
