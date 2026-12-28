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

/** The zone's two looks that go on in the far shapes: what the moon lights, and what shines by itself. */
export const FROM_OUTSIDE = { fen: { look: 'fen', turns: {} }, lights: { look: 'lights', turns: {} } };
/** The share of a thing that the mist leaves at least to an eye far outside, and how many times brighter land and water are for it: a night fen between zones in the sun. */
const KEPT = '0.45', MOONLIT = '16.0';
/** The room's mist over so many metres. */
const mist = (name: string): string => `fn ${name}_mist(dist: f32) -> f32 { let deep = dist * ${MIST.density}; return 1.0 - exp(-deep * deep); }`;
/**
 * What an eye outside the fen sees of it. The mist is 120 m high, and an eye above it or next door would find nothing but its one colour, a hole in the
 * day all round. So the further an eye is outside, the more of a thing comes out of the mist again: from the border on over 80 m, and from 70 m up.
 * Inside, `_open` is 0 and nothing changes. The haze itself comes from the engine, `ws_fog`, and `_out` says how many times brighter a thing has to be
 * under it: `lift` times by itself, and by what the mist takes more than KEPT. The same numbers go for the far shapes, by `far_`.
 */
const outside = (name: string, lift: string): string => `
fn ${name}_open(p: PixelIn) -> f32 {
  let eye = p.pos + p.view * p.dist;
  return smoothstep(0.0, 80.0, max(length(max(abs(eye.xz) - 250.0, vec2f(0.0))), eye.y - 70.0));
}
fn ${name}_left(p: PixelIn, z: ZoneRow) -> f32 { let deep = z.fog.w * p.air; return max(exp(-deep * deep), 1e-34); }
fn ${name}_out(p: PixelIn, z: ZoneRow, open: f32) -> f32 {
  let left = ${name}_left(p, z);
  // (a flat look through the whole fen ends in mist, before the numbers get too small to divide by)
  let kept = ${KEPT} * (1.0 - smoothstep(260.0, 420.0, p.air));
  return mix(1.0, ${lift}, open) * mix(left, max(left, kept), open) / left;
}
fn far_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far { return Far(vec3f(0.0), vec3f(${name}_out(p, z, ${name}_open(p))), 0.0); }`;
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
  code: `${mist('fen_water')}${inWater('fen_water')}${outside('fen_water', MOONLIT)}
fn surface_fen_water(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let clear = fen_water_in_water(${v3(linear(MIST.colour))} * 0.5, 0.0);
  var c = clear;
  // (from 300 m on only the bake asks, and the far shapes get the engine's mist)
  if (p.dist < 300.0) {
    let seen = ${v3(linear(MIST.colour))} * smoothstep(-15.0, 15.0, p.pos.z + p.view.z * p.dist);
    let left = fen_water_left(p, z);
    let open = fen_water_open(p);
    // less what the engine's mist will add, since only the film lies in it
    c = mix((fen_water_in_water(seen, p.dist) - z.fog.rgb * (1.0 - left)) / left, clear * fen_water_out(p, z, open), open);
  }
  return Surface(c, 1.0, vec3f(0.0, 1.0, 0.0), 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

/** The land, and the verges of the roads round it: matt, in their points' colours. */
export const floor = wgsl({
  name: 'fen_floor',
  params: { rough: 0.95 },
  code: `${outside('fen_floor', MOONLIT)}
fn surface_fen_floor(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var out = 1.0;
  if (p.dist < 300.0) { out = fen_floor_out(p, z, fen_floor_open(p)); }
  return Surface(p.col.rgb * out, 1.0, p.nrm, $rough, vec3f(0.0), 0.0, 0.0);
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
  code: `${shining(name)}${moves}${outside(name, '1.0')}
fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let own = $light * $power + $paint * mix(z.amb_down.rgb, z.amb_up.rgb, 0.5 + 0.5 * p.nrm.y) / 3.14159265;
  let deep = z.fog.w * p.air;
  let mist = 1.0 - exp(-deep * deep);
  let seen = ${name}_shining(mix(own, z.fog.rgb, mist), z.sun_col.w);
  var light = select(max(seen - z.fog.rgb * mist, vec3f(0.0)) / max(1.0 - mist, 0.01), own, mist > 0.99);
  if (p.dist < 300.0) { let open = ${name}_open(p); light = mix(light, own * ${name}_out(p, z, open), open); }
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
