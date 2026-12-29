import * as THREE from 'three';

const renderers = new WeakMap<THREE.Texture, THREE.WebGLRenderer>();

export function trackModelPaint(texture: THREE.Texture, renderer: THREE.WebGLRenderer) {
  renderers.set(texture, renderer);
}

// Rook's 2048 x 2560 atlas crosses the browser's transfer buffer in one
// call. Copy horizontal bands into a private texture while the current
// preview stays live, then bind the completed source to the shared map.
export async function stagePaint(map: THREE.Texture, bitmap: ImageBitmap, original: HTMLImageElement, current: () => boolean, firstUse?: THREE.WebGLRenderer) {
  const { width, height } = bitmap;
  const renderer = firstUse ?? renderers.get(map);
  // Entry can also stage a never-drawn boss during the door fade. Stop
  // immediately if a live draw gets there first.
  if (!renderer || document.hidden) return false;
  const resident = renderer.properties.has(map);
  if (firstUse ? resident : !resident) return false;
  if (map.mapping !== THREE.UVMapping || map.format !== THREE.RGBAFormat || map.type !== THREE.UnsignedByteType ||
      map.flipY || map.premultiplyAlpha || !map.generateMipmaps || !map.mipmapsAutoUpdate ||
      Math.max(width, height) > renderer.capabilities.maxTextureSize) return false;

  const src = new THREE.Texture(bitmap);
  const dst = new THREE.Texture(bitmap, THREE.UVMapping, map.wrapS, map.wrapT, map.magFilter, map.minFilter,
    map.format, map.type, map.anisotropy);
  dst.colorSpace = map.colorSpace;
  dst.flipY = false;
  dst.source.dataReady = false;
  dst.needsUpdate = true;
  const rect = new THREE.Box2(), offset = new THREE.Vector2();
  try {
    renderer.initTexture(dst);
    dst.mipmapsAutoUpdate = false;
    for (let y = 0; y < height; y += 512) {
      // Background tabs can suspend animation frames indefinitely. Fall
      // back to the regular expiring bitmap if the view stops drawing.
      if (y && !await nextFrame()) return false;
      if (!current() || firstUse?.properties.has(map) || map.flipY || map.premultiplyAlpha || renderer.getContext().isContextLost()) return false;
      rect.min.set(0, y);
      rect.max.set(width, Math.min(height, y + 512));
      renderer.copyTextureToTexture(src, dst, rect, offset.set(0, y));
    }
    // Identical sampler settings share one GPU texture for a TextureSource.
    // Generate the final mip chain without uploading the full image again.
    map.dispose();
    map.source = dst.source;
    map.image = original;
    map.needsUpdate = true;
    renderer.initTexture(map);
    bitmap.close();
    return true;
  } finally {
    dst.source.dataReady = true;
    dst.dispose();
  }
}

function nextFrame() {
  return new Promise<boolean>(resolve => {
    const frame = requestAnimationFrame(() => { clearTimeout(timer); resolve(true); });
    const timer = setTimeout(() => { cancelAnimationFrame(frame); resolve(false); }, 1000);
  });
}
