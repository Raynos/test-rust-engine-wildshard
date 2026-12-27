// Glowfen's own shaders, written straight in WGSL. What they do is in the room's src/main.js: shard-glowfen/cleanroom.
import * as THREE from 'three';
import { linear, wgsl } from '@engine2/sdk';

/** Where the moon sits: low in the north-west, over the shrine. */
export const MOON_DIRECTION = new THREE.Vector3(-0.4, 0.35, -1).normalize();
export const SKY = { top: '#050816', mid: '#1b2a4a', bottom: '#0a1220', moon: '#9fb8ff' };
/** The room's mist, `FogExp2`. */
export const MIST = { colour: '#14243a', density: 0.02 };

const v3 = (c: readonly number[]): string => `vec3f(${c.map((v) => v.toFixed(7)).join(', ')})`;

/**
 * Light that shines as wide as the room's. The room's bloom takes all of a light over 0.55, by its brightness before the exposure; the engine's
 * glow takes only what a colour has over white. So a light over 0.55 gets just that much more, and one below stays under white and has no glow,
 * as a cap in the mist from 24 m on (pink) or 50 m (cyan).
 */
const shining = (name: string): string => `
fn ${name}_shining(c: vec3f, exposure: f32) -> vec3f {
  let most = max(max(c.r, max(c.g, c.b)) * exposure, 1e-4);
  return c * mix(min(1.0, 1.0 / most), 1.0 + 1.0 / most, smoothstep(0.53, 0.58, dot(c, vec3f(0.2126, 0.7152, 0.0722))));
}`;

/** The night sky: an ink top, a blue band at the horizon, and the moon with its halo. The room paints it on a ball of 1,500 m round the fen's middle, not round the eye. */
export const sky = wgsl({
  name: 'fen_sky',
  code: `${shining('fen_sky')}
fn fen_sky_night(d: vec3f) -> vec3f {
  let above = mix(${v3(linear(SKY.mid))}, ${v3(linear(SKY.top))}, pow(smoothstep(0.0, 1.0, max(d.y, 0.0)), 0.45));
  let below = mix(${v3(linear(SKY.mid))}, ${v3(linear(SKY.bottom))}, 1.0 - smoothstep(-0.2, 0.0, d.y));
  let md = max(dot(d, ${v3(MOON_DIRECTION.toArray())}), 0.0);
  let moon = ${v3(linear(SKY.moon))};
  return mix(below, above, smoothstep(-0.001, 0.001, d.y)) + moon * pow(md, 80.0) * 0.25 + moon * smoothstep(0.9993, 0.9995, md) * 1.6;
}
fn surface_fen_sky(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let look = normalize(p.nrm);
  let eye = clamp(p.pos, vec3f(-250.0), vec3f(250.0));
  let along = dot(eye, look);
  let spot = eye + look * (sqrt(along * along + 2250000.0 - dot(eye, eye)) - along);
  return Surface(fen_sky_shining(fen_sky_night(normalize(spot)), z.sun_col.w), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

/** The mist on land and water, which stay in it from next door too: by the zone's own fog the land would be a black slab from there. Both say `fog: false`. */
const mist = (name: string): string => `fn ${name}_mist(dist: f32) -> f32 { let deep = dist * ${MIST.density}; return 1.0 - exp(-deep * deep); }`;
/**
 * What the room does with its mirror's picture: three's Reflector lays its colour over it, #2a5f66, in the way of "overlay", and above the mirror lies
 * a film, #03141a at 0.45, which the mist reaches. No Fresnel.
 */
const inWater = (name: string): string => `
fn ${name}_in_water(seen: vec3f, dist: f32) -> vec3f {
  let over = ${v3(linear('#2a5f66'))};
  let laid = select(1.0 - 2.0 * (1.0 - seen) * (1.0 - over), 2.0 * seen * over, seen < vec3f(0.5));
  return mix(laid, mix(${v3(linear('#03141a'))}, ${v3(linear(MIST.colour))}, ${name}_mist(dist)), 0.45);
}`;

/**
 * Still, dark water without a picture in it: neither sky, moon nor caps. The room turns the points of its mirror's disc and not the disc, so
 * the mirror stands upright in the fen's middle and looks south. An eye south of it finds the mist's one colour there, and for one north of it
 * the mirror is never drawn. The room steps from one to the other at z = 0, this over 30 m.
 */
export const water = wgsl({
  name: 'fen_water',
  code: `${mist('fen_water')}${inWater('fen_water')}
fn surface_fen_water(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let seen = ${v3(linear(MIST.colour))} * smoothstep(-15.0, 15.0, p.pos.z + p.view.z * p.dist);
  return Surface(fen_water_in_water(seen, p.dist), 1.0, vec3f(0.0, 1.0, 0.0), 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

/** The land, and the verges of the roads round it: matt, in their points' colours, in the room's mist. */
export const floor = wgsl({
  name: 'fen_floor',
  params: { rough: 0.95 },
  code: `${mist('fen_floor')}
fn surface_fen_floor(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let mist = fen_floor_mist(p.dist);
  return Surface(p.col.rgb * (1.0 - mist), 1.0, p.nrm, $rough, ${v3(linear(MIST.colour))} * mist, 0.0, 0.0);
}`,
});

/**
 * Bark and leaves: matt, with a trace of the light of the caps below, which `parts/fen.ts` puts into the points' colours. The room has no such
 * light; without it a tree before a bright neighbour is black. It never lies deeper than 0.6 in the mist, and in a little more of it far away.
 */
export const tree = wgsl({
  name: 'fen_tree',
  params: { colour: '#1f3d2a', rough: 0.85, below: 0.15 },
  code: `${mist('fen_tree')}
fn surface_fen_tree(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let thin = 0.003 * min(p.air, 200.0);
  let far = exp(-thin * thin);
  let left = (1.0 - min(fen_tree_mist(p.dist), 0.6)) * far;
  return Surface($colour * left, 1.0, p.nrm, $rough, p.col.rgb * $below * far + ${v3(linear(MIST.colour))} * (1.0 - left), 0.0, 0.0);
}`,
});

/** The lanterns bob on their floats, as in the room: 5 cm, twice a radian a second, each in its own time. */
const bob = (name: string): string => `
fn move_${name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return vec3f(0.0, 0.05 * sin(v.time * 2.0 + v.origin.x), 0.0); }`;
/**
 * What glows by itself. `light` is its glow, `paint` its colour, which only the night's light falls on. The mist comes from the engine, as on all
 * other things; here it is only asked how much of the light is left at the eye, for `shining`. Where nothing is left, and in the far look, it stays plain.
 */
const glowing = (name: string, moves = ''): ReturnType<typeof wgsl> => wgsl({
  name,
  params: { light: '#ffffff', power: 1, paint: '#ffffff' },
  ...(moves ? { maxOffset: 0.06 } : {}),
  code: `${shining(name)}${moves}
fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let own = $light * $power + $paint * mix(z.amb_down.rgb, z.amb_up.rgb, 0.5 + 0.5 * p.nrm.y) / 3.14159265;
  let deep = z.fog.w * p.air;
  let mist = 1.0 - exp(-deep * deep);
  let seen = ${name}_shining(mix(own, z.fog.rgb, mist), z.sun_col.w);
  let light = select(max(seen - z.fog.rgb * mist, vec3f(0.0)) / max(1.0 - mist, 0.01), own, mist > 0.99);
  return Surface(light, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
/** Caps, water flowers and runes. */
export const shine = glowing('fen_shine');
/** The lanterns' globes. */
export const globe = glowing('fen_globe', bob('fen_globe'));
/** The lanterns' cages and floats. */
export const cage = wgsl({
  name: 'fen_cage',
  params: { colour: '#4a3826', rough: 0.85 },
  maxOffset: 0.06,
  code: `${bob('fen_cage')}
fn surface_fen_cage(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface($colour, 1.0, p.nrm, $rough, vec3f(0.0), 0.0, 0.0); }`,
});

/**
 * Fireflies and spores: a square that turns to the eye, with the room's soft round dot on it: white in the middle, 0.6 at a third of the way out,
 * nothing at the rim. Each cloud sways as one, up and down and from side to side; `phase` is its number.
 */
export const mote = wgsl({
  name: 'fen_mote',
  params: { colour: '#c6ff6a', opacity: 0.9, size: 0.0635, phase: 0 },
  maxOffset: 1.1,
  code: `
fn move_fen_mote(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let at = vec3f(0.8 * sin(v.time * 0.13 + $phase * 2.0), 0.3 * sin(v.time * 0.4 + $phase), 0.0);
  let to = normalize(v.eye - v.origin - at);
  let side = normalize(vec3f(to.z, 0.0, -to.x) + vec3f(1e-5, 0.0, 0.0));
  let q = v.uv * 2.0 - 1.0;
  return v.origin + at + (side * q.x + cross(to, side) * q.y) * $size - v.pos;
}
fn surface_fen_mote(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let r = min(length(p.uv * 2.0 - 1.0), 1.0);
  let soft = select(0.6 * (1.0 - r) / 0.7, 1.0 - r * 0.4 / 0.3, r < 0.3);
  return Surface($colour, $opacity * soft, p.view, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
