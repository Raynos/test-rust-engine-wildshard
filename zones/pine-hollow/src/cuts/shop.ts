// Cut: the shop. The trophy room only asks it which day it is.
export const DAY_SECONDS = 24 * 60, BUY_MARKUP = 1;
export const dayOf = (t: number): number => Math.floor(Math.max(0, t) / DAY_SECONDS);
