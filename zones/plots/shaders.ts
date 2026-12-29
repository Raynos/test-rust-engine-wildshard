// The open plots' own shaders, as their shard writes them (its light graphs and ruled graphs), in our words. One file for all plots:
// what differs is a setting, so the engine makes each of them once, however many plots a world has.
// The shard has one large shader for all walls and floors, which asks for each pixel what it is. Here each kind of face has its own small one.
import { color, noise, normalWorld, param, pointColor, positionWorld, shader, texture, time, uv, vec2, vec3, viewDirection, zone, type Node } from '@engine2/shader';

type F = Node<'float'>;
const own = pointColor.xyz, x = positionWorld.x, y = positionWorld.y, z = positionWorld.z;
/** The shard's noise goes from -1 to 1. */
const wide = (p: Node<'vec2'>): F => noise(p).mul(2).sub(1);

/** Joints of half this width, in metres, sharp at any size of the picture. */
const line = (d: F, half: F | number): F => { const soft = d.fwidth().max(1e-4); return d.smoothstep(soft.negate().add(half as any), soft.add(half as any)).oneMinus(); };
const edge = (f: F, size: F | number): F => f.min(f.oneMinus()).mul(size as any);
const chance = (a: F, b: F): F => a.mul(12.9898).add(b.mul(78.233)).sin().mul(43758.5453).fract();

/** Slabs in rows over the ground, every other row half a slab along. */
function slabs(o: { flag: F; row: F; joint: F; spread: F }): { shade: F; joint: F } {
  const across = z.div(o.row), r = across.floor(), along = x.div(o.flag).add(r.mod(2).mul(0.5)), c = along.floor(), d = edge(along.fract(), o.flag).min(edge(across.fract(), o.row));
  const fades = o.joint.div(d.fwidth().max(1e-4)).saturate();
  return { shade: o.spread.mul(-0.5).add(1).add(chance(c, r).mul(o.spread)), joint: line(d, o.joint).mul(fades) };
}
const ruled = { flag: param('flag', 3.2), row: param('row', 2.4), joint: param('joint', 0.02), spread: param('spread', 0.14) }, jointShade = param('jointShade', 0.62), ground = slabs(ruled);

/** What one walks on. `wear` darkens it in broad patches, as on the plot's outer ring. */
export const floor = shader('plot_floor', {
  color: ground.joint.mix(own.mul(ground.shade.sub(wide(positionWorld.xz.mul(0.27)).saturate().mul(param('wear', 0)))), own.mul(jointShade)), roughness: 0.88,
});

const u = uv().x, v = uv().y;
/** Tiles of a roof: rounded, in rows down the slope, with a dark lip. */
export const roof = shader('plot_roof', (() => {
  const row = v.div(0.3), tile = u.div(0.24).add(row.floor().mod(2).mul(0.5)).fract();
  return { color: own.mul(tile.mul(Math.PI).sin().mul(0.34).add(0.7)).mul(line(row.fract().mul(0.3), 0.03).mix(1, 0.55)), roughness: 0.9 };
})());
export const timber = shader('plot_timber', { color: own.mul(wide(vec2(u.mul(0.7), v.mul(14))).saturate().mul(0.2).add(0.8)).mul(line(edge(v.div(0.2).fract(), 0.2), 0.01).mix(1, 0.5)), roughness: 0.9 });
export const awning = shader('plot_awning', { color: line(u.div(0.32).fract().sub(0.5).abs().mul(0.32), 0.08).mul(0.8).mix(own, color([0.93, 0.86, 0.72])), roughness: 0.9 });
export const stone = shader('plot_stone', (() => {
  const course = v.div(0.45), r = course.floor(), block = u.div(0.8).add(r.mod(2).mul(0.5));
  return { color: own.mul(chance(block.floor(), r).mul(0.14).add(0.86)).mul(line(edge(block.fract(), 0.8).min(edge(course.fract(), 0.45)), 0.02).mix(1, 0.55)), roughness: 0.9 };
})());
/** Cloth: every banner sways together. */
export const banner = shader('plot_banner', { color: own, roughness: 0.9, move: vec3(1, 0, 1).mul(time.sin().mul(param('sway', 0.03, { min: 0, max: 0.5 }))) });

const place = x.mul(0.31).add(z.mul(0.23));
const flicker = (amount: number): F => time.mul(9).add(place).sin().mul(time.mul(5.3).add(place.mul(1.7)).sin()).mul(amount).add(1);
const BRIGHT = 2.4;
/** Lanterns and windows. */
export const glow = shader('plot_glow', { light: own.mul(BRIGHT).mul(flicker(0.12)) });
/** Fireflies and sky lanterns, which drift 2 m at most here and 3 m in their shard: more would be a mover. Red is a thing's own number, over half a sky lantern; blue is a mote's tint. */
export const motes = shader('plot_motes', (() => {
  const p = pointColor.x.mul(6.2832), lantern = pointColor.x.sub(0.5).mul(1000).saturate(), tint = pointColor.z, wave = (speed: number, turn: number): F => time.mul(speed).add(p.mul(turn)).sin(), other = (speed: number, turn: number): F => time.mul(speed).add(p.mul(turn)).cos();
  const fly = vec3(wave(0.7, 3).mul(0.8), wave(1.1, 5).mul(0.35), other(0.6, 7).mul(0.8)), rise = vec3(wave(0.12, 9).mul(1.15), wave(0.35, 4).mul(1.1), other(0.1, 5).mul(1.15));
  const blink = color([1, 1, 0.47]).mul(wave(2.3, 11).mul(1.6).sub(0.4).saturate()), lit = tint.mul(1000).saturate().mix(color([1, 0.55, 0.2]), tint.mix(color([0.3, 1, 0.5]), color([0.85, 0.93, 1]))).mul(flicker(0.12));
  return { light: lantern.mix(blink, lit).mul(BRIGHT), move: lantern.mix(fly, rise), maxOffset: 2 };
})());
/** Light that lies on the floor under a lantern, soft towards its rim. */
export const pool = shader('plot_pool', (() => {
  const t = own.dot([0.2126, 0.7152, 0.0722]).div(0.23).saturate();
  return { light: own.mul(t.smoothstep(0, 1).div(t.max(0.001))).mul(1.2).mul(flicker(0.08)), alpha: 'add', fog: false };
})());
export const steam = shader('plot_steam', (() => {
  const own1 = pointColor.y, up = time.mul(0.35).add(own1.mul(5.3)).fract();
  return {
    light: color([0.34, 0.32, 0.3]).mul(up.smoothstep(0, 0.2).mul(up.oneMinus())), alpha: 'add', fog: false, maxOffset: 2,
    move: vec3(time.mul(0.9).add(own1.mul(13)).sin().mul(0.3).mul(up), up.mul(1.9), time.mul(0.8).add(own1.mul(7)).cos().mul(0.3).mul(up)),
  };
})());

/** Molten rock, with dark plates of crust that drift over it. */
export const lava = shader('plot_lava', (() => {
  const at = positionWorld.xz, n2 = wide(at.mul(0.29).add(vec2(time.mul(-0.04), time.mul(0.05)))), heat = wide(at.mul(0.11).add(vec2(time.mul(0.06), time.mul(0.025)))).mul(0.65).add(n2.mul(0.35)).mul(0.5).add(0.5).saturate();
  const molten = heat.smoothstep(0.55, 0.72).mul(0.85).oneMinus(), hot = own.mul(1.2).mul(time.mul(1.7).add(n2.mul(3)).sin().mul(0.08).add(1));
  return { light: molten.mix(color([0.035, 0.018, 0.012]), hot).add(color([0.3, 0.08, 0]).mul(heat.smoothstep(0, 0.28).oneMinus())) };
})());
/** A shallow lagoon, with a bright web where two fields of noise cross. */
export const lagoon = shader('plot_lagoon', (() => {
  const at = positionWorld.xz, a = wide(at.mul(0.42).add(vec2(time.mul(0.11), time.mul(0.05)))), b = wide(at.mul(0.5).add(vec2(time.mul(-0.06), time.mul(0.1)))), near = a.sub(b).abs().oneMinus().saturate(), swell = wide(at.mul(0.07).add(vec2(time.mul(0.03), time.mul(0.03)))).mul(0.08).add(1);
  return { color: own.mul(0.86).mul(swell).add(vec3(near.pow(4).pow(2).smoothstep(0.3, 0.85).mul(0.55))), roughness: 0.18 };
})());
/** Still water in the canals: its colour, and the sky in it. */
export const water = shader('plot_water', { color: own, roughness: 0.12, metalness: 0.2, emissive: viewDirection.dot(normalWorld).saturate().oneMinus().pow(5).mul(0.9).add(0.05).mul(param('mirrors', 1)).mul(zone.skyHorizon as any) as any });

/** The plot's landmark has light of its own: a fill from above and below, the sun, gold that glows, and lamps at its foot. */
export const landmark = shader('plot_landmark', (() => {
  const c = texture('paint').rgb, lit = c.mul(normalWorld.y.mul(0.5).add(0.5).mix(param('ambient', [0.75, 0.54, 0.51]), param('skyFill', [2.77, 2.6, 3.61])).add(param('sunColour', [1.5, 1.23, 1.02]).mul(normalWorld.dot(param('sunDirection', [-0.913, 0.259, 0.314])).saturate()).mul(param('sunGain', 0.8))));
  const gold = c.r.min(c.g).sub(c.b).sub(0.12).mul(5).saturate(), foot = y.smoothstep(0, param('uplightHeight', 9)).oneMinus();
  const red = c.r.sub(c.g.max(c.b).mul(2.2)).mul(param('crimsonEdge', 0)).saturate();
  return { light: red.mix(lit, lit.mul(param('crimson', [1, 1, 1]))).add(c.mul(gold).mul(param('trim', 1.6))).add(param('uplight', [0.55, 0.22, 0.08]).mul(foot).mul(c)) };
})());
/** A board's picture, as it is. */
export const poster = shader('plot_poster', { light: texture('paint').rgb, fog: false });
/** From the horizon's colour to the one straight up, by the height of the look alone. */
export const sky = shader('plot_sky', { light: normalWorld.y.saturate().mix(zone.skyHorizon, zone.skyZenith) });
