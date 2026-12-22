// Render tiers (bible §1.2, law 10): one plain config every system reads, chosen once,
// before the world is built. `?tier=phone|desktop` forces it (a headless browser has a mouse
// and would pick desktop even at 402x874); otherwise a touch device is a phone.
// `?res=1` pins the resolution scale to 1 (the settings' quality slider can't lower it).

export type TierName = 'phone' | 'desktop';

export interface Tier {
  name: TierName;
  /** cap on devicePixelRatio */
  maxDpr: number;
  /** sun shadow map size (square) */
  shadow: number;
  /** redraw the sun shadow map every n-th frame (1 = every frame) */
  shadowEvery: number;
  /** MSAA samples on the HDR scene target (0 = off) */
  msaa: number;
  /** FXAA in display tones after the grade: the hook for the phone (bible §10.1); not built yet */
  fxaa: boolean;
  /** resolution scale pinned to 1 (`?res=1`) */
  pinRes: boolean;
}

export const TIERS: Record<TierName, Omit<Tier, 'pinRes'>> = {
  // today's settings: the desktop picture must not change
  desktop: { name: 'desktop', maxDpr: 2, shadow: 2048, shadowEvery: 1, msaa: 4, fxaa: false },
  phone: { name: 'phone', maxDpr: 2, shadow: 1024, shadowEvery: 2, msaa: 0, fxaa: false },
};

/** Pure: the tier for a query string and a device. */
export function pickTier(search: string, touch: boolean): Tier {
  const q = new URLSearchParams(search);
  const asked = q.get('tier');
  const name: TierName = asked === 'phone' || asked === 'desktop' ? asked : touch || q.has('touch') ? 'phone' : 'desktop';
  return { ...TIERS[name], pinRes: q.get('res') === '1' };
}

/** The tier for this page, published on <html data-tier>. */
export function pageTier(): Tier {
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const t = pickTier(typeof location !== 'undefined' ? location.search : '', touch);
  if (typeof document !== 'undefined') document.documentElement.dataset.tier = t.name;
  return t;
}
