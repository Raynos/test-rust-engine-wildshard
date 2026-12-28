// Textures without a browser: files, pixels made by code, or any canvas that can hand over its pixels.
import { readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import jpeg from 'jpeg-js';
import {
  ClampToEdgeWrapping, DataUtils, FloatType, HalfFloatType, NoColorSpace, RedFormat, RepeatWrapping, RGBAFormat, RGFormat, SRGBColorSpace,
  Texture, UnsignedByteType,
} from 'three';
import { ZoneError } from './errors.ts';
import { decodePng } from './png.ts';

export interface TextureOptions {
  /** Colour pictures are sRGB (the default). Normal maps, masks and other numbers are not: say false. */
  srgb?: boolean;
  wrap?: 'repeat' | 'clamp';
  name?: string;
}
let folder = process.cwd();
/** Where relative picture paths start. The build sets it to the zone's folder. */
export function setZoneFolder(path: string): void { folder = path; }
export const zoneFolder = (): string => folder;

/** Wraps pixels, top row first, as an ordinary three.js texture. */
export function pixels(data: Uint8Array | Uint8ClampedArray, width: number, height: number, options: TextureOptions = {}): Texture {
  if (data.length !== width * height * 4) {
    throw new ZoneError(options.name ?? 'texture', `${width} x ${height} pixels need ${width * height * 4} numbers, and it has ${data.length}`, 'give red, green, blue and alpha, 0 to 255, for every pixel');
  }
  const texture = new Texture({ data, width, height });
  texture.name = options.name ?? '';
  texture.colorSpace = options.srgb === false ? NoColorSpace : SRGBColorSpace;
  texture.wrapS = texture.wrapT = options.wrap === 'clamp' ? ClampToEdgeWrapping : RepeatWrapping;
  return texture;
}

/** Reads a PNG or JPEG file. Relative paths start at the zone's folder. */
export function image(path: string | URL, options: TextureOptions = {}): Texture {
  const file = path instanceof URL ? fileURLToPath(path) : isAbsolute(path) ? path : resolve(folder, path);
  const name = options.name ?? file.split('/').at(-1)!;
  let bytes: Uint8Array;
  try { bytes = readFileSync(file); } catch { throw new ZoneError(name, `there is no file at ${file}`, "give a path from the zone's folder, such as 'textures/bark.png'"); }
  try {
    const jpg = bytes[0] === 0xff && bytes[1] === 0xd8;
    const { data, width, height } = jpg ? jpeg.decode(bytes, { useTArray: true, maxMemoryUsageInMB: 2048 }) : decodePng(bytes);
    return pixels(data, width, height, { ...options, name });
  } catch (error) { throw new ZoneError(name, `it can't be read: ${(error as Error).message}`, 'save it as an ordinary PNG or JPEG'); }
}

/** Paints a picture with code. `at` gets each pixel's place, 0 to 1 from the top left, and returns 0 to 255 values. */
export function paint(width: number, height: number, at: (u: number, v: number, x: number, y: number) => readonly number[], options: TextureOptions = {}): Texture {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const c = at((x + 0.5) / width, (y + 0.5) / height, x, y), o = (y * width + x) * 4;
    data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = c[3] ?? 255;
  }
  return pixels(data, width, height, options);
}

/**
 * Says that a picture holds numbers and not colours, say heights in metres, so none may change. It has one channel: the
 * same value in red, green and blue. Any other picture is packed like a photograph, and single texels come out wrong.
 */
export function exact<T extends Texture>(texture: T): T { texture.userData = { ...texture.userData, exact: true }; return texture; }
/**
 * The same for numbers that a shader reads many of for each pixel, say the lamps near it. While the zone is near, all of
 * the picture lies on the card, and `ws_whole_at` reads four of its texels side by side as one, without looking anything
 * up. A zone may have one, 120 x some number wide and at most 8,160; a megabyte in it is one on the card, always.
 * In a world, two zones that have one stand three cells apart or further.
 */
export function whole<T extends Texture>(texture: T): T { texture.userData = { ...texture.userData, exact: true, whole: true }; return texture; }

export interface Placed {
  /** Metres from a surface's point to the farthest place that any shader asks this picture for. */
  reach: number;
  /**
   * Ten numbers for each square of texels: x, y, width and height as the shader reads them (x = u * the picture's width),
   * then the lowest and the highest corner of the box in the zone, in metres, for whose places it reads them.
   */
  squares: Float32Array;
  /** What a lookup gives until its texels are there: four numbers from 0 to 255. The picture's average if left out. */
  missing?: readonly [number, number, number, number];
}
/**
 * Says that shaders read a picture by the place they are at, say the light in a room, and where. Each part of the zone then
 * loads only the texels of its own places, at full size, for as far as it is seen. Texels in no square are never loaded.
 * The picture has no smaller sizes. Those would mix places that only lie side by side on the picture.
 */
export function placed<T extends Texture>(texture: T, by: Placed): T { texture.userData = { ...texture.userData, placed: by }; return texture; }

export interface RawTexture { w: number; h: number; layers: number; srgb: boolean; wrap: 'repeat' | 'clamp'; rgba: Uint8Array; exact?: true; whole?: true; placed?: Placed }
interface Context { getImageData(x: number, y: number, w: number, h: number): { data: Uint8ClampedArray } }
interface Source { data?: ArrayLike<number>; width?: number; height?: number; depth?: number; getContext?: (kind: '2d') => Context }
interface Flags { isCompressedTexture?: boolean; isData3DTexture?: boolean; isCubeTexture?: boolean; isRenderTargetTexture?: boolean }

/** Takes the pixels out of a three.js texture as RGBA bytes, with row 0 at v = 0. */
export function readTexture(texture: Texture, owner: string, lose: (text: string) => void): RawTexture {
  const label = `${owner}: texture '${texture.name || 'unnamed'}'`, flags = texture as Flags;
  if (flags.isCompressedTexture || flags.isData3DTexture || flags.isCubeTexture || flags.isRenderTargetTexture) {
    throw new ZoneError(label, 'compressed, 3D, cube and render target textures have no plain pixels', 'use a flat picture: image(), paint(), pixels() or a DataTexture');
  }
  const source = texture.image as Source | null | undefined;
  const w = source?.width ?? 0, h = source?.height ?? 0, layers = source?.depth ?? 1;
  // A canvas from @napi-rs/canvas has a function called data, which isn't its pixels.
  const own = typeof source?.data === 'function' ? undefined : source?.data, data = own ?? (source?.getContext && w * h > 0 ? source.getContext('2d').getImageData(0, 0, w, h).data : undefined);
  if (!data || w * h === 0) throw new ZoneError(label, 'it has no pixels', "load it with image('file.png') instead of TextureLoader, which only works in a browser");
  const fromData = own !== undefined;
  const channels = !fromData || texture.format === RGBAFormat ? 4 : texture.format === RGFormat ? 2 : texture.format === RedFormat ? 1 : 0;
  if (channels === 0 || data.length < w * h * layers * channels) {
    throw new ZoneError(label, 'its format is not RGBA, RG or Red, or it has too few numbers', 'make it a DataTexture with four numbers for each pixel');
  }
  let value = (i: number): number => data[i];
  if (fromData && texture.type !== UnsignedByteType) {
    if (texture.type !== FloatType && texture.type !== HalfFloatType) throw new ZoneError(label, 'its numbers are neither bytes nor floats', 'use Uint8Array pixels');
    const read = texture.type === HalfFloatType ? DataUtils.fromHalfFloat : (v: number): number => v;
    let clipped = false;
    for (let i = 0; i < data.length && !clipped; i++) { const v = read(data[i]); clipped = !(v >= 0 && v <= 1); }
    lose(`${label}: decimal numbers were rounded to 0 to 255${clipped ? ', and those outside 0 to 1 were cut off' : ''}`);
    value = (i) => Math.round(Math.min(1, Math.max(0, read(data[i]))) * 255);
  }
  const rgba = new Uint8Array(w * h * layers * 4);
  for (let l = 0; l < layers; l++) for (let y = 0; y < h; y++) {
    const row = texture.flipY ? h - 1 - y : y;
    for (let x = 0; x < w; x++) {
      const from = ((l * h + row) * w + x) * channels, to = ((l * h + y) * w + x) * 4;
      rgba[to] = value(from);
      rgba[to + 1] = channels > 1 ? value(from + 1) : 0;
      rgba[to + 2] = channels > 2 ? value(from + 2) : 0;
      rgba[to + 3] = channels > 3 ? value(from + 3) : 255;
    }
  }
  const wrap = texture.wrapS === ClampToEdgeWrapping && texture.wrapT === ClampToEdgeWrapping ? 'clamp' : 'repeat';
  const wanted = wrap === 'clamp' ? ClampToEdgeWrapping : RepeatWrapping;
  if (texture.wrapS !== wanted || texture.wrapT !== wanted) lose(`${label}: mirrored or mixed wrapping became '${wrap}' both ways`);
  const srgb = texture.colorSpace === SRGBColorSpace, by = (texture.userData as { placed?: Placed } | undefined)?.placed;
  if (by) checkPlaced(by, label, { w, h, plain: !srgb && layers === 1 && wrap === 'clamp' });
  const row = { w, h, layers, srgb, wrap, rgba, ...(by ? { placed: by } : {}) } as const;
  if ((texture.userData as { exact?: boolean } | undefined)?.exact !== true) return row;
  if (srgb || layers !== 1) throw new ZoneError(label, 'it is marked with exact, which is for numbers, and is sRGB or has layers', 'say srgb: false, and give each layer a picture of its own');
  for (let i = 0; i < rgba.length; i += 4) {
    if (channels === 1) rgba[i + 1] = rgba[i + 2] = rgba[i];
    else if (rgba[i + 1] !== rgba[i] || rgba[i + 2] !== rgba[i] || rgba[i + 3] !== 255) {
      throw new ZoneError(label, `it is marked with exact, but pixel ${(i / 4) % w}, ${Math.floor(i / 4 / w)} is ${[...rgba.subarray(i, i + 4)]}: that is more than one channel`, 'give each number a picture of its own, the same in red, green and blue');
    }
  }
  if ((texture.userData as { whole?: boolean }).whole !== true) return { ...row, exact: true };
  if (wrap !== 'clamp' || w % 120 !== 0 || w > 8160) throw new ZoneError(label, `it is marked with whole, and is ${w} wide and ${wrap === 'clamp' ? 'clamped' : 'repeats'}`, "make it a multiple of 120 wide, at most 8,160, and say wrap: 'clamp'");
  return { ...row, exact: true, whole: true };
}

function checkPlaced({ reach, squares, missing }: Placed, label: string, { w, h, plain }: { w: number; h: number; plain: boolean }): void {
  if (!plain) throw new ZoneError(label, 'it is read by place, and is sRGB, has layers or repeats', "say srgb: false and wrap: 'clamp', and give each layer a picture of its own");
  if (!(reach >= 0 && reach < 1000)) throw new ZoneError(label, `its reach is ${reach}`, 'give the metres from a surface to the farthest place its shader asks for');
  if (missing && (missing.length !== 4 || missing.some((v) => !(Number.isInteger(v) && v >= 0 && v <= 255)))) throw new ZoneError(label, `missing is ${JSON.stringify(missing)}`, 'give four whole numbers from 0 to 255');
  if (squares.length === 0 || squares.length % 10 !== 0) throw new ZoneError(label, `squares has ${squares.length} numbers`, 'give ten for each square, and at least one square');
  for (let i = 0; i < squares.length; i += 10) {
    const [x, y, wide, high, ...box] = squares.subarray(i, i + 10), on = x >= 0 && y >= 0 && wide > 0 && high > 0 && x + wide <= w && y + high <= h;
    if (!on || [0, 1, 2].some((k) => !(box[k] >= -32000 && box[k + 3] <= 32000 && box[k] <= box[k + 3]))) throw new ZoneError(label, `square ${i / 10} is ${[...squares.subarray(i, i + 10)].join(', ')}, on a picture of ${w} x ${h}`, 'keep it on the picture, and give its box a lowest and a highest corner in metres');
  }
}
