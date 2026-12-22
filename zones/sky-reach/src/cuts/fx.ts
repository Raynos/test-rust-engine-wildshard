// Cut: particles and flashes. World modules only read these names, inside per-frame code the zone never runs.
export const COL: Record<string, [number, number, number]> = { warm: [3, 2.3, 1.4], white: [2.6, 2.5, 2.3], cyan: [0.55, 2.5, 3], cyanSoft: [0.35, 1.3, 1.6], ember: [3.2, 1.25, 0.3], danger: [3, 0.55, 0.22], gold: [3, 2, 0.5], violet: [1.9, 1, 2.8], leaf: [0.26, 0.46, 0.13], petal: [0.9, 0.5, 0.56], dust: [0.8, 0.72, 0.66], cloud: [1, 0.93, 0.86], blood: [2.6, 0.7, 0.4] };
export const P = { dot: 0, streak: 1, puff: 2, ring: 3, leaf: 4, star: 5 } as const;
