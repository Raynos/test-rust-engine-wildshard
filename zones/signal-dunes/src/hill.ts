// The shadow that dunes and mesas throw, without what stands on them: the room keeps it in a map of its own (src/world/terrainMesh.ts, SHADOW_FRAG, and
// terrainShadow in src/render/atmosphere.ts) and asks only it for the sun that shines through leaves and cloth. An awning's own shadow would shut that out.
import { SUN_DIR } from '../shaders/common.ts';

const flat = Math.hypot(SUN_DIR[0], SUN_DIR[2]), DX = SUN_DIR[0] / flat, DZ = SUN_DIR[2] / flat, RISE = SUN_DIR[1] / flat;
/** How much of the sun the land lets through to `over` metres above the ground at x, z: 1 lit, 0 in shadow. Asked once for each half metre. */
export function terrainLight(height: (x: number, z: number) => number): (x: number, z: number, over: number) => number {
  const known = new Map<string, readonly [clear: number, soft: number]>();
  const at = (x: number, z: number): readonly [number, number] => {
    const key = `${x} ${z}`; let r = known.get(key); if (r) return r;
    const h0 = height(x, z); let best = -60, far = 0;
    for (let i = 0, t = 5; i < 220; i++, t += 0.6 + t * 0.013) { const px = x + DX * t, pz = z + DZ * t; if (Math.abs(px) > 250 || Math.abs(pz) > 250) break; const v = height(px, pz) - t * RISE - h0 - 0.45; if (v > best) { best = v; far = t; } }
    known.set(key, (r = [best, 0.55 + far * 0.025])); return r;
  };
  return (x, z, over) => {
    const [clear, w] = at(Math.round(x * 2) / 2, Math.round(z * 2) / 2), t = Math.min(1, Math.max(0, (over - clear + w) / (2 * w))); return t * t * (3 - 2 * t);
  };
}
