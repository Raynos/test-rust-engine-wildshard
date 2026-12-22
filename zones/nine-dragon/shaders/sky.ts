// The screens under every slab, each showing its own level's sky, and the real sky over the Crown.
// Both paint by direction, so the moon and the horizon stand still however far you walk.
import { fbm, hash, noise, normalWorld, param, shader, time, vec2, vec3, viewDirection, zone, type Node } from '@engine2/shader';
import { finish, grade, place } from './common.ts';

type F = Node<'float'>; type V2 = Node<'vec2'>; type V3 = Node<'vec3'>;
const MOON = [-0.32, 0.62, -0.72].map((v) => v / Math.hypot(-0.32, 0.62, -0.72));

function heaven(V: V3): V3 {
  const top = param('top', '#0a1634'), rim = param('rim', '#3a568a'), glow = param('glow', '#e0a888');
  /** Each feature is a strength, so one shader makes all nine skies. */
  const clouds = param('clouds', 0.75, { min: 0, max: 1 }), moon = param('moon', [0, 0, 0]), stars = param('stars', 0, { min: 0, max: 1 });
  const el = V.y.saturate() as F, dir = V.xz.div(V.y.max(0.08)) as V2, hz = el.smoothstep(0, 0.55).oneMinus().pow(2) as F;
  let col = hz.mix(top, rim).add(glow.mul(el.smoothstep(0, 0.22).oneMinus().pow(3).mul(0.4))) as V3;
  const at = dir.mul(0.55).add(vec2(time.mul(0.006), time.mul(0.003))) as V2;
  const cl = fbm(at.mul(1.3) as V2, { octaves: 3 }).mul(0.5625).add(fbm(at.mul(3.1).add(5) as V2, { octaves: 3 }).mul(0.375)) as F, cloud = cl.smoothstep(0.42, 0.74) as F, edge = cl.smoothstep(0.42, 0.5).sub(cl.smoothstep(0.5, 0.74));
  col = cloud.mul(clouds).mul(hz.oneMinus().mul(0.65).add(0.35)).mix(col, hz.mul(0.6).mix(rim.mul(0.55), glow.mul(0.6))) as V3;
  col = col.add(glow.mul(edge.mul(0.12))) as V3;
  const m = V.dot(vec3(MOON[0], MOON[1], MOON[2])).max(0) as F;
  const disc = m.smoothstep(0.9965, 0.9972).mul(noise(V.xz.mul(60) as V2).mul(0.18).add(0.82)).mul(cloud.mul(-0.7).add(1));
  col = col.add(moon.mul(disc.add(m.pow(90).mul(0.5)).add(m.pow(14).mul(0.12)))) as V3;
  const su = dir.mul(26) as V2, sh = hash(su.floor() as V2) as F, star = sh.step(0.985).mul(su.fract().sub(0.5).length().smoothstep(0, 0.35).oneMinus()).mul(time.mul(2).add(sh.mul(90)).sin().mul(0.4).add(0.6));
  const ribbon = dir.x.mul(1.4).add(noise(dir.mul(0.7).add(time.mul(0.02)) as V2).mul(5)).sin().smoothstep(0.75, 1).mul(hz.oneMinus()).mul(0.25);
  return col.add(vec3(1.26, 1.33, 1.68).mul(star).mul(cloud.oneMinus()).add(glow.mul(ribbon)).mul(stars)) as V3;
}

/** The underside of a slab: a city-sized display, with seams, dead panels and whatever else ails it. */
export const screen = shader('screen', () => {
  const top = param('top', '#0a1634'), glow = param('glow', '#e0a888');
  const dead = param('dead', 0, { min: 0, max: 1 }), veins = param('veins', 0, { min: 0, max: 1 }), ticker = param('ticker', 0, { min: 0, max: 1 });
  let col = heaven(viewDirection.negate() as V3);
  const pg = place.xz.div(25) as V2, pi = pg.floor() as V2, pf = pg.fract() as V2, soft = pg.fwidth().x.max(pg.fwidth().y) as F, ph = hash(pi) as F;
  const seam = pf.x.min(pf.x.oneMinus()).min(pf.y.min(pf.y.oneMinus())).smoothstep(0, soft.add(0.004)).oneMinus().mul(soft.smoothstep(0.01, 0.06).oneMinus()).mul(0.14);
  col = col.mul(seam.oneMinus()) as V3;
  const gone = ph.add(dead).step(1) as F, tired = hash(pi.mul(7.7) as V2).step(0.6).mul(time.mul(3).add(ph.mul(50)).sin().mul(0.5).add(0.5)).mul(0.05);
  col = gone.mix(col, top.mul(0.25).add(glow.mul(tired))) as V3;
  const vein = fbm(place.xz.mul(0.05) as V2, { octaves: 3 }).mul(0.9375).sub(0.5).abs().smoothstep(0, 0.03).oneMinus().mul(time.mul(1.5).add(place.x.mul(0.1)).sin().mul(0.4).add(0.6));
  const band = place.z.mul(0.05).add(time.mul(0.25)).sin().smoothstep(0.96, 1).mul(place.x.mul(0.11).sub(time.mul(0.6)).fract().step(0.5)).mul(0.35);
  col = col.add(vec3(1.6, 0.45, 0.08).mul(vein.mul(veins))).add(glow.mul(band.mul(ticker))) as V3;
  // A screen shines through more of the mist than a wall does.
  return { light: finish({ body: col.mul(0.35) as V3, glow: col.mul(0.65) as V3 }) };
});

/** The open sky, seen from the Crown and from outside. The engine gives it no fog, so it sinks into the mist by itself. */
export const sky = shader('sky', () => ({ light: grade(normalWorld.y.smoothstep(-0.02, 0.3).mix(zone.skyGround, heaven(normalWorld)) as V3) }));
