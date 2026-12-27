// The light of each place, read from the room's own environment code at this zone's one hour, in three.js units.
import { Color, PerspectiveCamera, Vector3 } from 'three';
import { FOGX, GU } from './room/gfx/material.ts';
import { YARD } from './room/gfx/lighting.ts';
import { GRADE } from './room/world/environment.ts';

type V3 = [number, number, number];
export interface Look {
  sun: V3; towards: V3; up: V3; down: V3; fog: V3; fogDensity: number; fogFall: number; fogEven: number; fogSun: V3; deep: V3; exposure: number;
  lift: [number, number, number, number]; vibrance: number; saturation: number; contrast: number; shadowTint: V3; highTint: V3;
  /** Baked lamps, how much more of them the slag yard has by day, and things that glow. */ lamps: number; slag: number; glow: number;
  /** The sky a shiny thing mirrors, already dimmed as the room dims it. */ zenith: V3; horizon: V3; ground: V3;
}
export interface SkyLook { sunDir: V3; zenith: V3; horizon: V3; haze: V3; sunColor: V3; sunGlow: number; sunset: number; cover: number; cloudLit: V3; cloudDark: V3; ridge: V3; key: V3; cirrus: number; under: V3 }

const rgb = (c: Color): V3 => [c.r, c.g, c.b], xyz = (v: Vector3): V3 => [v.x, v.y, v.z], times = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k], add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], clamp = (v: number): number => Math.min(1, Math.max(0, v)), smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Light on matt things from above and below in the halls the room took pictures of, which light them in place of the sky (tools/hall-light.ts). */
const HALLS: Record<string, { up: V3; down: V3 }> = { vault: { up: [.124, .099, .075], down: [.424, .346, .253] }, arena: { up: [.298, .382, .452], down: [.35, .299, .217] } };

export function lightOf(game: Record<string, any>, looks: Record<string, any>): { spaces: Record<string, Look>; sky: SkyLook } {
  const env = game.env, camera = new PerspectiveCamera(60, 16 / 9, .3, 840), at = new Vector3(-30, 1, 6), spaces: Record<string, Look> = {};
  camera.position.set(-30, 3, 6);
  env.updateEnvMap = () => {}; env.forcedWeather = 'clear'; env.clockRunning = false;
  let sky!: SkyLook;
  for (const place of ['outside', ...Object.keys(looks).sort()]) {
    const post: any = { eye: {}, sunColor: new Color(), shadowTint: new Color(), highTint: new Color(), lift: { set(...v: number[]) { post.floor = v; } }, sunScreen: new Vector3() };
    env.interior = looks[place] ?? null;
    for (let i = 0; i < 400; i++) env.update(.1, camera, at, { quality: { shadowFarEvery: 1, shadowDist: 120, shadowSize: 2048 }, post, gl: null });
    if (!sky) { const u = env.sky.u, c = (n: string): V3 => rgb(u[n].value); sky = { sunDir: xyz(u.uSunDir.value), zenith: c('uZenith'), horizon: c('uHorizon'), haze: c('uHaze'), sunColor: c('uSunColor'), sunGlow: u.uSunGlow.value, sunset: u.uSunset.value, cover: u.uCover.value, cloudLit: c('uCloudLit'), cloudDark: c('uCloudDark'), ridge: c('uRidge'), key: xyz(u.uKey.value), cirrus: u.uCirrus.value, under: c('uUnder') }; }
    // What the room's sky probe adds: its light on matt things, worked out from the sky itself; indoors the room uses a picture of the hall.
    const hall = HALLS[place], seen = place === 'outside' ? .42 : hall ? .9 : .36, probe = hall ?? irradiance(sky), f = env.fog;
    const up = add(times(rgb(env.hemi.color), env.hemi.intensity), times(probe.up, seen)), down = add(times(rgb(env.hemi.groundColor), env.hemi.intensity), times(probe.down, seen));
    spaces[place] = {
      // (through the arena's windows the room lets in 2.35 times the sun: gfx/lighting.ts, hallDaylight)
      sun: times(rgb(env.sun.color), env.sun.intensity * (place === 'arena' ? 2.35 : 1)), towards: xyz(env.lightDir), up, down,
      fog: rgb(f.color), fogDensity: f.density, fogFall: FOGX[0].w, fogEven: FOGX[2].z, fogSun: [FOGX[1].x, FOGX[1].y, FOGX[1].z], deep: [FOGX[3].x, FOGX[3].y, FOGX[3].z], exposure: post.exposure,
      lift: post.floor, vibrance: post.vibrance, saturation: post.saturation, contrast: post.contrast, shadowTint: rgb(post.shadowTint), highTint: rgb(post.highTint),
      // (the room gives the lamps this strength while the player is in the slag yard; here the yard has it)
      lamps: YARD[8], slag: place === 'outside' ? GRADE.lampSlag + (GRADE.lampNight - GRADE.lampSlag) * sky.sunset * .7 - YARD[8] : 0, glow: GU.uEmitBoost.value, ...(hall ? { zenith: times(hall.up, seen / Math.PI), horizon: times(add(hall.up, hall.down), seen / 2 / Math.PI), ground: times(hall.down, seen / Math.PI) } : { zenith: times(sky.zenith, seen), horizon: times(sky.horizon, seen), ground: times(sky.haze, seen) }),
    };
  }
  env.interior = null;
  return { spaces, sky };
}

/** The room's sky in a direction, without clouds or its painted far ranges (gfx/sky.ts), its sun dimmed to a quarter as its probe does. */
export function skyAt(s: SkyLook, d: V3): V3 {
  const h = d[1], sd = Math.max(0, d[0] * s.sunDir[0] + h * s.sunDir[1] + d[2] * s.sunDir[2]), hz = mix(mix(s.horizon, s.zenith, .5), s.horizon, (sd * .5 + .5) ** 2);
  let c = mix(hz, s.zenith, smooth(-.02, .62, h) ** .38);
  const warm = clamp((s.horizon[0] - s.horizon[2]) * 2.2), l = s.horizon[0] * .3 + s.horizon[1] * .5 + s.horizon[2] * .2, mid = mix(s.zenith, [l * .86, l * .95, l * 1.12], .5);
  c = mix(c, mix(mix(hz, mid, smooth(0, .2, h)), s.zenith, smooth(.12, .7, h)), warm);
  c = mix(c, times(mix(hz, s.horizon, .6), 1.06), Math.exp(-Math.max(h, 0) * 16) * .55);
  c = add(c, times(s.sunColor, s.sunset * smooth(.42, 0, Math.abs(h)) * (.25 + .75 * sd ** 1.5) * .55 + s.sunGlow * .25 * (sd ** 6 * .07 + sd ** 48 * .28 + sd ** 500 * 1.6)));
  return mix(c, s.haze, smooth(0, -.22, h));
}
/** Light on a flat matt thing facing up and one facing down, pi times the sky's average as each sees it. */
function irradiance(s: SkyLook): { up: V3; down: V3 } {
  let up: V3 = [0, 0, 0], down: V3 = [0, 0, 0]; const N = 48;
  for (let i = 0; i < N; i++) for (let j = 0; j < N * 2; j++) {
    const y = Math.sqrt((i + .5) / N), r = Math.sqrt(1 - y * y), a = (j + .5) / (N * 2) * Math.PI * 2, k = Math.PI / (N * N * 2);
    up = add(up, times(skyAt(s, [r * Math.cos(a), y, r * Math.sin(a)]), k)); down = add(down, times(skyAt(s, [r * Math.cos(a), -y, r * Math.sin(a)]), k));
  }
  return { up, down };
}
