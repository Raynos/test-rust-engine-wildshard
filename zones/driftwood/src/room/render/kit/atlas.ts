/**
 * The kit's baked atlas (lane K): hero pieces (a town house, the tavern) are unwrapped in Blender and their
 * occlusion baked into a square image per piece (tools/blender/lib/bake.py: R occlusion, G the inside
 * occlusion of a thin shell, so 1 - G lights convex edges, B broad occlusion). Every set's cells go into one
 * texture array here; a kit vertex carries `aKit` = (u, v, layer + 1), 0 where the piece has no atlas, and
 * the site material shades it per pixel (KIT_ATLAS_MAT, spread into toonMaterial's own splice options), so
 * a broad plaster wall carries its shading across it instead of only at its corners. No new draw: the
 * site's one material samples the one array.
 */
import { fetch } from '../../../cuts/files.ts';
import * as THREE from 'three';
import { KIT_BAKE } from './bakeLook.ts';

const placeholder = (): THREE.DataArrayTexture => {
  const t = new THREE.DataArrayTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, 1);
  t.needsUpdate = true;
  return t;
};

/** the uniform every site material shares; its texture is swapped once the sets have loaded */
const U = { uKitAtlas: { value: placeholder() as THREE.DataArrayTexture } };

interface Cells { data: Uint8ClampedArray; size: number; cells: number; first: number }
const sets: Cells[] = [];
let layers = 0;

/** Read one set's atlas (cells stacked, cell 0 at the bottom); returns the layer of its cell 0. */
export async function addAtlas(url: string, cells: number): Promise<number> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const size = bmp.width;
  const cv = document.createElement('canvas');
  cv.width = bmp.width; cv.height = bmp.height;
  const cx = cv.getContext('2d', { willReadFrequently: true })!;
  cx.drawImage(bmp, 0, 0);
  const data = cx.getImageData(0, 0, bmp.width, bmp.height).data;
  bmp.close();
  const first = layers;
  sets.push({ data, size, cells, first });
  layers += cells;
  return first;
}

/** Build the texture array from every set read so far (call once the sets have loaded). */
export function buildAtlas(): void {
  if (!sets.length) return;
  const S = Math.max(...sets.map((s) => s.size));
  const out = new Uint8Array(S * S * 4 * layers).fill(255);
  for (const s of sets) {
    const H = s.size * s.cells;
    for (let c = 0; c < s.cells; c++) for (let j = 0; j < s.size; j++) {
      // texel row j (v = 0 at j = 0) of cell c is image row H - 1 - (c * size + j), counted from the top
      const src = (H - 1 - (c * s.size + j)) * s.size * 4, dst = ((s.first + c) * S * S + j * S) * 4;
      if (s.size === S) out.set(s.data.subarray(src, src + S * 4), dst);
      else for (let i = 0; i < S; i++) { const k = src + Math.floor((i * s.size) / S) * 4; out.set(s.data.subarray(k, k + 4), dst + i * 4); }
    }
  }
  const tex = new THREE.DataArrayTexture(out, S, S, layers);
  tex.format = THREE.RGBAFormat;
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  U.uKitAtlas.value = tex;
  sets.length = 0;
}

const f = (x: number) => x.toFixed(4);

/** toonMaterial options that shade kit atlas pixels (spread them into the site material's options). */
export const KIT_ATLAS_MAT = {
  uniforms: U,
  vertexPars: 'attribute vec3 aKit;\nvarying vec3 vKit;\n',
  vertexExtra: 'vKit = aKit;\n',
  fragPars: 'uniform highp sampler2DArray uKitAtlas;\nvarying vec3 vKit;\n',
  // the same look as the vertex bake (kit/pieces.ts finish): occlusion toward a cool shade, edges lighter
  fragColor: /* glsl */ `
    if (vKit.z > 0.5) {
      vec3 kb = texture(uKitAtlas, vec3(vKit.xy, floor(vKit.z - 0.5))).rgb;
      float kao = kb.r * (0.72 + 0.28 * kb.b), kc = 1.0 - kao;
      diffuseColor.rgb *= (${f(KIT_BAKE.aoFloor)} + ${f(1 - KIT_BAKE.aoFloor)} * kao) * (1.0 - kc * (1.0 - vec3(${KIT_BAKE.aoCool.map(f).join(', ')})));
      float ke = smoothstep(0.15, 0.85, 1.0 - kb.g);
      diffuseColor.rgb = diffuseColor.rgb * (1.0 + ke * ${f(KIT_BAKE.edge)}) + ke * ${f(KIT_BAKE.edgeAdd)};
    }
  `,
};
