// The one hour it always is here: the one at which the room begins, half past seven. shaders/common.ts holds its light as plain numbers; this reads them anew from the room's own sky.
import { DAY } from '../shaders/common.ts';
import { G } from './room/render/globals.ts';
import { Sky } from './room/render/sky.ts';

/** The light at `tod` (the room's own first hour if none is given), clear and awake, with the eye in the Hollow, whose air the zone has everywhere. */
export function light(tod?: number): Record<keyof typeof DAY, number | number[]> {
  const sky = new Sky() as any, eye = G.uCamPos.value.clone(), u = sky.u; sky.running = false; if (tod !== undefined) sky.tod = tod;
  G.uCamPos.value.set(0, 252, 4); for (let i = 0; i < 20; i++) sky.update(10); G.uCamPos.value.copy(eye);     // (the air of a country eases in)
  const of = (c: { value: { toArray(): number[] } }): number[] => c.value.toArray();
  return { sun: of(G.uSunColor), towards: of(G.uSunDir), sky: of(G.uSkyColor), ground: of(G.uGroundColor), fog: of(G.uFogColor), fogSun: of(G.uFogSun), haze: G.uFog.value.x,
    zenith: of(u.uZenith), horizon: of(u.uHorizon), horizonSun: of(u.uHorizonSun), disk: of(u.uSunDisk), cloudLit: of(u.uCloudLit), cloudShade: of(u.uCloudShade), cover: u.uCover.value };
}

/** Stops the build where shaders/common.ts and the room part. */
export function sameHour(): void {
  const room = light();
  for (const [k, ours] of Object.entries(DAY)) { const theirs = [room[k as keyof typeof DAY]].flat(); if ([ours].flat().some((v, i) => Math.abs((v as number) - theirs[i]) > 2e-4)) throw new Error(`mossgate: shaders/common.ts says ${k} is ${ours}, the room as it begins says ${theirs.map((v) => +v.toFixed(4))}`); }
}
