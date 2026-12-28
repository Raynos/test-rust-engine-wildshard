// What the shared GLSL of `all.json.gz` means in this engine: the settings a person writes once for a room. For
// `node packages/shader/tools/programs.ts --room docs/research/experiments/shader-programs/room.ts`.
import { live, origin, param, seed, sunVisibility, time, vec3, vec4, zone } from '../../../../packages/shader/src/index.ts';
import { noFog, type GlslOptions } from '../../../../packages/shader/src/port/index.ts';

const wind = () => param('wind', [0.86, 0.5, 1, 1], { min: -2, max: 2 });
const all: GlslOptions = {
  uniforms: {
    uTime: time, uSunDir: zone.sunDirection, uSunColor: zone.sunColor.div(Math.PI), uAmbSky: [.244, .263, .456], uAmbGround: [.296, .161, .239], uAmbSide: [.091, .052, .095],
    uFogSun: [1.05, .51, .275], uFogAway: [.382, .302, .57], uFogLow: [.93, .406, .418], uFogParams: [.0045, .0095, 12, .00086], uCloudY: 12, uPaint: 2, uTide: [0, -.18],
    get uWind() { return wind(); }, get uPlayerPos() { return vec3(live('player_x'), live('player_y'), live('player_z')); }, uShadowParams: [1 / 2048, .12, 80, 1],
    uTownLocal: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], uTownSun: [0, 0, 0, 0], uTownDye: [0, 0, 0, 0], uShadowMatrix: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, .5, .5, .5, 1],
    // lamps are the engine's work, and the fades that dither around the camera are for bodies and props beside the player
    uLampCount: 0, uNearFade: 0, uGhost: 0, uActorHeight: 0, uDissolve: 0, uFlash: 0, uTintMul: [1, 1, 1], uRingCount: 0,
  } as GlslOptions['uniforms'],
  replace: { ...noFog('applyFog'), getShadow: () => sunVisibility, shadowBilinear: () => sunVisibility, localLight: () => vec3(0, 0, 0) },
};
/** A tuft of grass is one placed copy. */
const tuft: GlslOptions['attributes'] = { aPos: vec4(origin, 1), aInfo: vec4(0, seed, 0, 0) };

export default (vertex: string): GlslOptions => ({ ...all, ...(/in(put)? vec4 aPos;|attribute vec4 aPos;/.test(vertex) ? { attributes: tuft } : {}) });
