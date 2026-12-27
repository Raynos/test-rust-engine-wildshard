// Canvas painting without a browser. Only zones that paint this way need the package, so it isn't one of the SDK's own.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { Texture } from 'three';
import { ZoneError } from './errors.ts';
import { pixels, zoneFolder, type TextureOptions } from './texture.ts';

export interface Canvas { width: number; height: number; getContext(kind: '2d'): CanvasRenderingContext2D }

/** A canvas with the usual 2D context. Don't draw text with system fonts: they differ between machines. */
export function canvas(width: number, height: number): Canvas {
  let load: { createCanvas(w: number, h: number): Canvas };
  try { load = createRequire(join(zoneFolder(), 'zone.ts'))('@napi-rs/canvas'); } catch {
    throw new ZoneError('canvas()', '@napi-rs/canvas is not installed in this zone', "run `npm install @napi-rs/canvas` (or `pnpm add`) in the zone's folder, or use paint(), which needs nothing");
  }
  return load.createCanvas(width, height);
}

/** Draws on a canvas and gives the result as a three.js texture. */
export function canvasTexture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void, options: TextureOptions = {}): Texture {
  const g = canvas(width, height).getContext('2d');
  draw(g);
  return pixels(g.getImageData(0, 0, width, height).data, width, height, options);
}
