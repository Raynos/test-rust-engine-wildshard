// Maps whose decoded pictures are let go once they are on the card (the load budget, docs/FEEL.md). three.js keeps a
// texture's picture after it is uploaded, for a lost drawing context to upload again; a 1024 map's is 4 MB of the
// page's memory, held for nothing until then. A map named here keeps only its file's bytes (a few hundred KB), and is
// decoded again from them when the context is lost (as the bodies' maps are, src/actors/skin-body.ts).
import { fetch } from '../../cuts/files.ts';
import type * as THREE from 'three';

/** the maps let go, and how each is decoded again */
const held = new Map<THREE.Texture, () => Promise<ImageBitmap>>();

/**
 * Let `t`'s picture (an ImageBitmap) go each time it is uploaded; `decode` makes it again from the kept bytes.
 * Only a picture nothing reads on this side of the card (a map the shaders alone sample).
 */
export function letGoOnceUploaded(t: THREE.Texture, decode: () => Promise<ImageBitmap>): void {
  t.onUpdate = () => (t.image as ImageBitmap | null)?.close?.();
  held.set(t, decode);
  t.addEventListener('dispose', () => held.delete(t));
}

/**
 * A file's bytes, and a decode of them to a picture with these options (the options three's ImageBitmapLoader would
 * give it, or a TextureLoader's image's upload would: no premultiplying, no colour conversion).
 */
export async function fetchMap(url: string, opts: ImageBitmapOptions = {}): Promise<{ img: ImageBitmap; decode: () => Promise<ImageBitmap> }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`no map ${url} (${res.status})`);
  const blob = await res.blob();
  const o: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...opts };
  const decode = (): Promise<ImageBitmap> => createImageBitmap(blob, o);
  return { img: await decode(), decode };
}

/**
 * The drawing context is lost: every map let go is decoded again, to be uploaded when the context is back. Its
 * picture is null meanwhile, so nothing uploads a closed one.
 */
function remakeMaps(): void {
  for (const [t, decode] of held) {
    t.image = null;
    void decode().then((img) => {
      if (!held.has(t)) return img.close();
      t.image = img;
      t.needsUpdate = true;
    });
  }
}
// the event is the canvas's; a listener on the window, in the capture phase, hears it before three.js does
if (typeof window !== 'undefined') window.addEventListener('webglcontextlost', remakeMaps, true);
