import * as THREE from 'three';
import { stagePaint } from './paint-upload.ts';

const waiting: Array<() => Promise<void>> = [];
let started = false;
// The same texture can acquire a higher-resolution source in place.
export let paintRevision = 0;
type Paint = HTMLImageElement | ImageBitmap;

// WebKit changed RGB under partial alpha on 18/19 cast and model maps,
// even with premultiplyAlpha: none. That channel stores exposed metal.
// Only take the fast path on the engine verified against all 33 maps.
function bitmapPaintAvailable() {
  return typeof window !== 'undefined' && typeof fetch === 'function' && 'chrome' in window &&
    navigator.vendor === 'Google Inc.' && typeof createImageBitmap === 'function';
}

function replaceImage(texture: THREE.Texture, image: Paint) {
  if (texture.image) texture.dispose();
  texture.image = image;
  texture.needsUpdate = true;
}

// Keep the element for clones, a second renderer or a context restoration.
// The bitmap is large. Release it on first upload, or on disposal if unused.
function firstUpload(texture: THREE.Texture, bitmap: ImageBitmap, original: HTMLImageElement) {
  const next = texture.onUpdate;
  const release = () => {
    clearTimeout(expire);
    texture.removeEventListener('dispose', release);
    if (texture.onUpdate === uploaded) texture.onUpdate = next;
    if (texture.image === bitmap) texture.image = original;
    bitmap.close();
  };
  const uploaded = (t: THREE.Texture) => { release(); next?.call(texture, t); };
  // A player may never draw the other weapons or enter a boss room. Let
  // the browser manage those images again after the first trip into town.
  const expire = setTimeout(release, 12000);
  replaceImage(texture, bitmap);
  texture.onUpdate = uploaded;
  texture.addEventListener('dispose', release);
}

// Keep just the compressed response while the room is still closed. The
// original element remains usable on slower decodes, re-entry and restore.
const doorPaint = new WeakMap<HTMLImageElement, Blob>();

async function loadDetail(images: THREE.ImageLoader, url: string, flipY: boolean, fast: boolean, door: boolean) {
  const plain = async () => ({ original: await images.loadAsync(url), bitmap: null });
  if (!fast || !bitmapPaintAvailable() || images.path) return plain();

  const response = await fetch(images.manager.resolveURL(url)).catch(() => null);
  if (!response) return plain(); // Some hosts permit images but block fetch.
  if (!response.ok) throw new Error('Could not load ' + url + ' (' + response.status + ')');
  const data = await response.blob();
  const local = URL.createObjectURL(data);
  try {
    const original = await images.loadAsync(local).catch(() => null);
    if (!original) return plain();
    if (door) {
      doorPaint.set(original,data);
      return { original, bitmap:null };
    }
    // Decode the response itself. Passing the loaded element to
    // createImageBitmap still decodes the WebP on the main thread.
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(data, {
        colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: flipY ? 'flipY' : 'none'
      });
    } catch { /* The element can still supply full detail. */ }
    return { original, bitmap };
  } finally { URL.revokeObjectURL(local); }
}

function detailJob(texture: THREE.Texture, images: THREE.ImageLoader, url: string, door = false) {
  const preview = texture.image;
  let retired = false;
  const stop = () => { retired = true; };
  texture.addEventListener('dispose', stop);
  return async () => {
    const flipY = texture.flipY;
    try {
      if (retired || texture.image !== preview) return;
      const { original, bitmap } = await loadDetail(images, url, flipY, !texture.premultiplyAlpha, door);
      if (retired || texture.image !== preview) { bitmap?.close(); return; }
      if (bitmap && !flipY && !texture.flipY && !texture.premultiplyAlpha && bitmap.width * bitmap.height >= 2048 * 2048) {
        const current = () => !retired && texture.image === preview;
        if (await stagePaint(texture, bitmap, original, current).catch(() => false)) return;
        if (retired || texture.image !== preview) { bitmap.close(); return; }
      }
      if (bitmap && texture.flipY === flipY && !texture.premultiplyAlpha) firstUpload(texture, bitmap, original);
      else { bitmap?.close(); replaceImage(texture, original); }
    } finally { texture.removeEventListener('dispose', stop); }
  };
}

function queueDetail(texture: THREE.Texture, images: THREE.ImageLoader, url: string) {
  const job = detailJob(texture, images, url);
  const run = () => job().then(() => { paintRevision++; }).catch(() => { /* Leave the preview on an interrupted download. */ });
  if (started) void run();
  else waiting.push(run);
}

/** Scans carry the first mip in the GLB so their UVs, stone colour and footing
 * arrive together. The source paint replaces that mip on the same texture. */
export function refineScan(material: THREE.MeshStandardMaterial, modelUrl: string) {
  const urls = material.userData.detailMaps;
  if (!urls) return;
  const images = new THREE.ImageLoader();
  for (const slot of ['map', 'normalMap', 'roughnessMap'] as const) {
    const texture = material[slot];
    if (texture && urls[slot]) queueDetail(texture, images, new URL(urls[slot], modelUrl).href);
  }
}

/** Share the texture object so every skin, material and instance sees its full paint arrive. */
export class PaintLoader extends THREE.Loader<THREE.Texture<Paint>> {
  override load(url: string, onLoad?: (texture: THREE.Texture<Paint>) => void, onProgress?: (event: ProgressEvent) => void, onError?: (error: unknown) => void): THREE.Texture<Paint> {
    const texture = new THREE.Texture<Paint>();
    const images = new THREE.ImageLoader(this.manager).setPath(this.path).setCrossOrigin(this.crossOrigin);
    const full = () => images.load(url, image => {
      replaceImage(texture, image);
      onLoad?.(texture);
    }, onProgress, onError);
    if (started) full();
    else {
      const preview = url.replace(/\/([^/]+)$/, '/preview/$1');
      images.load(preview, image => {
        replaceImage(texture, image);
        queueDetail(texture, images, url);
        onLoad?.(texture);
      }, onProgress, full);
    }
    return texture;
  }
}

/** Models requested after the first frame skip the preview. */
export async function loadModelPaint(url: string, late: boolean, door = false): Promise<THREE.Texture> {
  if (!late && !started) return new PaintLoader().loadAsync(url);
  const texture = new THREE.Texture();
  texture.flipY = false;
  await detailJob(texture, new THREE.ImageLoader(), url, door)();
  return texture;
}

/** Take no time out of the transition. If a frame is late, let the normal
 * upload win and discard any partial copy. Never fetch the asset again. */
export async function openDoorPaint(map: THREE.Texture, renderer: THREE.WebGLRenderer, pending: () => boolean) {
  const image = map.image as HTMLImageElement, data = doorPaint.get(image);
  if (!data || !pending()) return;
  doorPaint.delete(image);
  let bitmap: ImageBitmap | undefined;
  try {
    if (renderer.properties.has(map) || document.hidden) return;
    bitmap = await createImageBitmap(data, { colorSpaceConversion:'none', premultiplyAlpha:'none', imageOrientation:'none' });
    const current = () => pending() && map.image === image;
    if (current() && await stagePaint(map,bitmap,image,current,renderer)) bitmap = undefined;
  } catch { /* The loaded element is still available. */ }
  finally { bitmap?.close(); }
}

/** Three simultaneous decodes leave bandwidth and frame time for play and interior travel. */
export async function refinePaint() {
  started = true;
  async function drain() {
    let next;
    while ((next = waiting.shift())) await next();
  }
  await Promise.all([drain(), drain(), drain()]);
}
