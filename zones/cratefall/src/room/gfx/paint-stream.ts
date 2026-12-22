import * as THREE from 'three';

const waiting: Array<() => Promise<void>> = [];
let started = false;

function replaceImage(texture: THREE.Texture, image: HTMLImageElement) {
  if (texture.image) texture.dispose();
  texture.image = image;
  texture.needsUpdate = true;
}

function queueDetail(texture: THREE.Texture, images: THREE.ImageLoader, url: string) {
  const refine = async () => {
    try { replaceImage(texture, await images.loadAsync(url)); }
    catch { /* Keep the first paint when the connection is interrupted. */ }
  };
  if (started) void refine();
  else waiting.push(refine);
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
export class PaintLoader extends THREE.TextureLoader {
  override load(url: string, onLoad?: (texture: THREE.Texture<HTMLImageElement>) => void, onProgress?: (event: ProgressEvent) => void, onError?: (error: unknown) => void): THREE.Texture<HTMLImageElement> {
    if (started) return super.load(url, onLoad, onProgress, onError);
    const preview = url.replace(/\/([^/]+)$/, '/preview/$1');
    const texture = new THREE.Texture<HTMLImageElement>();
    const images = new THREE.ImageLoader(this.manager);
    images.load(preview, image => {
      replaceImage(texture, image);
      queueDetail(texture, images, url);
      onLoad?.(texture);
    }, onProgress, () => {
      images.load(url, image => { replaceImage(texture, image); onLoad?.(texture); }, onProgress, onError);
    });
    return texture;
  }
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
