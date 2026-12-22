// The real shader for every material name the city's builder uses.
import type { Material, Texture } from 'three';
import { surface, type SurfaceMaterial } from '@engine2/sdk';
import { facade, ground, ink, roof, sign, sway } from '../shaders/city.ts';
import { screen, sky } from '../shaders/sky.ts';
import { THEMES } from './room/world/theme.ts';

const colour = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;
/** What each of the original's sky styles shows. */
const STYLES: Record<number, Record<string, number | number[]>> = {
  0: { moon: [1.25, 1.3, 1.45] },
  1: { moon: [1.25, 1.3, 1.45], stars: 1 },
  2: { clouds: 0.25, dead: 0.55 },
  3: { clouds: 0.25, dead: 0.9, veins: 1 },
  4: { clouds: 0.25, dead: 0.9 },
  5: { moon: [1.6, 1.1, 0.75] },
  6: { ticker: 1 },
  7: { moon: [1.25, 1.3, 1.45], stars: 1 },
  8: {},
};
const heaven = (level: number) => { const t = THEMES[level]; return { top: colour(t.skyTop), rim: colour(t.skyHorizon), glow: colour(t.skyGlow) }; };
export const openSky = (): SurfaceMaterial => surface(sky, heaven(9), sky.look);

export function looks(neon: Texture, letters: Texture): (m: Material) => Material | undefined {
  const made = new Map<string, SurfaceMaterial>();
  const make = (name: string): SurfaceMaterial | undefined => {
    const [kind, rest = ''] = name.split('#'), look = { name };
    switch (kind) {
      case 'solid': return surface(ink, { neon }, { ...ink.look, ...look });
      case 'neon': return surface(ink, { neon, tube: 1 }, { ...ink.look, ...look });
      case 'solid_sway': return surface(sway, { neon }, { ...sway.look, ...look });
      case 'roof': return surface(roof, { neon }, { ...roof.look, ...look });
      case 'facade': return surface(facade, { neon }, { ...facade.look, ...look });
      case 'sign': return surface(sign, { neon, letters }, { ...sign.look, ...look });
      case 'ground': { const [paving, water, glow] = rest.split(',').map(Number); return surface(ground, { neon, paving, water, glow }, { ...ground.look, ...look }); }
      case 'screen': return surface(screen, { neon, ...heaven(Number(rest)), ...STYLES[THEMES[Number(rest)].skyStyle] }, { ...screen.look, ...look });
      default: return undefined;
    }
  };
  return (m) => {
    if (!made.has(m.name)) { const look = make(m.name); if (!look) return undefined; made.set(m.name, look); }
    return made.get(m.name);
  };
}
