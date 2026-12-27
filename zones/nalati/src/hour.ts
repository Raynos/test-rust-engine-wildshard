// Reads the light at shaders/common.ts HOUR anew from the room's own sky, and stops the build where the two part.
import { DAY, HOUR } from '../shaders/common.ts';
import { G } from './room/gfx/globals.ts';
import { Sky } from './room/world/sky.ts';

export function sameHour(): void {
  const sky = new Sky() as any; sky.hour = HOUR; sky.update(0);
  const u = sky.uniforms, of = (c: { value: { toArray(): number[] } }): number[] => c.value.toArray();
  const room: Record<Exclude<keyof typeof DAY, 'air' | 'words'>, number[]> = { sun: of(G.uSunColor), towards: of(G.uSunDir), up: of(G.uAmbSky), down: of(G.uAmbGround), fog: of(G.uFogColor), fogSun: of(G.uFogSun),
    zenith: of(u.uZenith), horizon: of(u.uHorizon), cloudLit: of(u.uCloudLit), cloudShade: of(u.uCloudShade), exposure: [sky.exposure] };
  for (const [k, theirs] of Object.entries(room)) { const ours = [DAY[k as keyof typeof room]].flat() as number[]; if (ours.some((v, i) => Math.abs(v - theirs[i]) > 2e-4)) throw new Error(`nalati: shaders/common.ts says ${k} is ${ours} at ${HOUR}, the room says ${theirs.map((v) => +v.toFixed(4))}`); }
  // Lamps and hearths outside are unlit here, as the room has them by day.
  if (u.uStars.value > .02) throw new Error(`nalati: at ${HOUR} the room has lit its lamps; the zone keeps them unlit`);
}
/** The hour for people: 8:42. */
export const clock = (): string => `${Math.floor(HOUR)}:${String(Math.round((HOUR % 1) * 60)).padStart(2, '0')}`;
