/**
 * The screen-door cut (bible §9.4): timbers, posts, trunks and fronds standing between the lens and the
 * hero dissolve on a screen dither instead of hiding him, and anything that brushes the lens goes. A
 * material opts in with `toonMaterial({ screenDoor: true })`; the camera rig writes the hero's chest
 * each frame. It runs in the colour pass only (shadow and depth passes use their own materials), and it
 * is meant for what the boom passes through: walls the boom stops at never stand on the line.
 *
 * The cut is a cone on the lens-to-chest line: 1.6 m round at the lens, narrowing to the Western room's
 * timber-only 0.6 m at the hero (gone inside 70% of that, back by the edge), so a tent wall the boom
 * swung in behind goes whole, and a post by the hero leaves a hero-sized window. The band starts just
 * past the lens and ends 0.9 to 0.45 m before the chest (playtest 1, #1: a camp stall swallowed the
 * fight camera). Anything within 1.2 m of the lens goes, and back by 2.2 m, wherever it stands in the
 * frame: a trunk the boom came to rest beside no longer fills half the screen (combat strip p1,
 * Mossback). Hero 2 to 15 m off. The bodies of folk take it too (addScreenDoor); a foe's and the
 * hero's never.
 *
 * A fight cuts toward its foes as well (playtest 2, #1 and #5: grass tufts swallowed whole crabs and a
 * rock hid half a jelly fight): up to four foes, the one in the target frame and any after the hero
 * within 6 m, each get a narrower cone from the lens that stops just short of the body's middle, so the
 * tufts, rocks and trunks in front of a foe open and the ground behind it stays.
 */
import * as THREE from 'three';
import { INK } from './ink.ts';

export const SCREEN_DOOR = {
  /** the hero's chest (xyz) and the cut's strength (w: 0 in first person, 1 in third) */
  uDoorHero: { value: new THREE.Vector4(0, -1e5, 0, 0) },
  /** foes to see through to: the body's middle (xyz) and its radius (w; 0 = none) */
  uDoorFoe: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, -1e5, 0, 0)) },
};

/** 1 while the lens is the player's own, behind the hero: a creature's body opens where it brushes the lens. 0 in a scene's shot (some
 *  stand close on purpose) and down a sight. */
export const DOOR_NEAR = { uDoorNear: { value: 0 } };
/** fragment: what of a creature is within a stride or two of the lens goes on the dither (a crab's claw took half a phone's screen in the
 *  middle of its own fight). `d` is how far the point is from the lens. */
export const DOOR_NEAR_CUT = (d: string): string => /* glsl */ `
  { float nc = uDoorNear * (1.0 - smoothstep(1.5, 3.4, ${d})); if (nc > fract(dot(gl_FragCoord.xy, vec2(0.7548777, 0.5698403)))) discard; }
`;

/** the foes the cut opens toward this frame (at most four; the rest are left off) */
export const DOOR_FOES = 4;
export function setDoorFoes(foes: readonly { x: number; y: number; z: number; r: number }[]): void {
  const u = SCREEN_DOOR.uDoorFoe.value;
  for (let i = 0; i < DOOR_FOES; i++) { const f = foes[i]; if (f) u[i].set(f.x, f.y, f.z, f.r); else u[i].set(0, -1e5, 0, 0); }
}

/** a cutscene shuts it: its lens is put where it sees, and a rail in dots is worse than a rail (shots/stage.ts) */
export const DOOR = { open: true };
export function setScreenDoor(x: number, y: number, z: number, strength: number): void {
  SCREEN_DOOR.uDoorHero.value.set(x, y, z, DOOR.open ? strength : 0);
}

/** fragment head: the uniform (vWPos and cameraPosition come with the toon shader) */
export const SCREEN_DOOR_PARS = /* glsl */ `
#define SCREEN_DOOR
uniform vec4 uDoorHero;
uniform vec4 uDoorFoe[4];
float doorCut = 0.0;
`;

/** fragment, first thing in main(): discard on the dither where the cut wants a hole */
export const SCREEN_DOOR_CUT = /* glsl */ `
#ifdef SCREEN_DOOR
{
  vec3 toH = uDoorHero.xyz - cameraPosition;
  float hl = length(toH);
  if (uDoorHero.w > 0.0 && hl > 2.0 && hl < 15.0) {
    vec3 hd = toH / hl, rel = vWPos - cameraPosition;
    float along = dot(rel, hd), off = length(rel - hd * along);
    float band = smoothstep(0.0, 0.3, along) * (1.0 - smoothstep(hl - 0.9, hl - 0.45, along));
    float r = mix(1.6, 0.6, clamp(along / hl, 0.0, 1.0));
    float cut = band * (1.0 - smoothstep(r * 0.7, r, off));
    // (never as far in as the one the lens is on: a face close to, in a talk, stood in dots)
    cut = max(cut, 1.0 - smoothstep(min(1.2, hl - 1.6), min(2.2, hl - 0.8), length(rel)));
    for (int i = 0; i < 4; i++) {
      vec4 fo = uDoorFoe[i];
      if (fo.w <= 0.0) continue;
      vec3 toF = fo.xyz - cameraPosition;
      float fl = length(toF);
      if (fl < 1.5 || fl > 18.0) continue;
      vec3 fd = toF / fl;
      float fa = dot(rel, fd), fo2 = length(rel - fd * fa);
      float fb = smoothstep(0.0, 0.3, fa) * (1.0 - smoothstep(fl - fo.w * 0.9, fl - fo.w * 0.4, fa));
      float fr = mix(1.2, max(0.7, fo.w * 1.3), clamp(fa / fl, 0.0, 1.0));
      cut = max(cut, fb * (1.0 - smoothstep(fr * 0.7, fr, fo2)));
    }
    doorCut = cut * uDoorHero.w;
    if (doorCut > fract(dot(gl_FragCoord.xy, vec2(0.7548777, 0.5698403)))) discard;
  }
}
#endif
`;

/** fragment, after the colour is written: what is left of a surface the door has opened is loose dots, and the
 *  world's ink line (ink.ts) would join them into a dark patch; alpha 2 veils them from it (bloom reads alpha clamped) */
export const SCREEN_DOOR_VEIL = INK ? /* glsl */ `
#ifdef SCREEN_DOOR
  if (doorCut > 0.002 && gl_FragColor.a > 0.999) gl_FragColor.a = 2.0;
#endif
` : '';

/**
 * Give a built toon material (a character's: charMaterial wraps toonMaterial) the cut after the fact: its
 * own compile runs first, then the uniform, the head and the discard go in at the same points toon.ts
 * uses. For the bodies of folk, who stand in the lens's way like props; never a foe's or the hero's.
 */
export function addScreenDoor(m: THREE.Material): void {
  if (m.userData.doorAdded) return;
  m.userData.doorAdded = m.userData.screenDoor = true;
  // userData.screenDoor = false (then needsUpdate) takes the cut off again
  const base = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => key() + (m.userData.screenDoor ? ':door' : '');
  m.onBeforeCompile = (sh, r) => {
    base(sh, r);
    if (!m.userData.screenDoor) return;
    Object.assign(sh.uniforms, SCREEN_DOOR);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${SCREEN_DOOR_PARS}`)
      .replace('#include <clipping_planes_fragment>', SCREEN_DOOR_CUT + '#include <clipping_planes_fragment>')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>' + SCREEN_DOOR_VEIL);
  };
  m.needsUpdate = true;
}

const _h = new THREE.Vector3(), _r = new THREE.Vector3();
/**
 * How much of the cut falls on a point (0..1), the shader's sums on the CPU: for what the shader cannot
 * cut, such as a body's ink hull, which is hidden while its body is mostly gone.
 */
export function doorCutAt(p: THREE.Vector3, lens: THREE.Vector3): number {
  const u = SCREEN_DOOR.uDoorHero.value;
  _h.set(u.x, u.y, u.z).sub(lens);
  const hl = _h.length();
  if (!(u.w > 0) || hl <= 2 || hl >= 15) return 0;
  _h.divideScalar(hl);
  _r.copy(p).sub(lens);
  const along = _r.dot(_h), off = Math.sqrt(Math.max(0, _r.lengthSq() - along * along));
  const band = sstep(0, 0.3, along) * (1 - sstep(hl - 0.9, hl - 0.45, along));
  const rad = 1.6 + (0.6 - 1.6) * Math.min(1, Math.max(0, along / hl));
  let cut = Math.max(band * (1 - sstep(rad * 0.7, rad, off)), 1 - sstep(Math.min(1.2, hl - 1.6), Math.min(2.2, hl - 0.8), _r.length()));
  for (const fo of SCREEN_DOOR.uDoorFoe.value) {
    if (fo.w <= 0) continue;
    _h.set(fo.x, fo.y, fo.z).sub(lens);
    const fl = _h.length();
    if (fl < 1.5 || fl > 18) continue;
    _h.divideScalar(fl);
    const fa = _r.dot(_h), fo2 = Math.sqrt(Math.max(0, _r.lengthSq() - fa * fa));
    const fb = sstep(0, 0.3, fa) * (1 - sstep(fl - fo.w * 0.9, fl - fo.w * 0.4, fa));
    const fr = 1.2 + (Math.max(0.7, fo.w * 1.3) - 1.2) * Math.min(1, Math.max(0, fa / fl));
    cut = Math.max(cut, fb * (1 - sstep(fr * 0.7, fr, fo2)));
  }
  return cut * u.w;
}
const sstep = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
