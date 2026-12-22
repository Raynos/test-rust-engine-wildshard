// Everything solid: painted things, cloth, roofs, windowed walls, wet streets and signs.
import { fbm, hash, normalWorld, noise, param, shader, texture, time, uv, vec2, vec3, viewDirection, zone, attribute, type Node } from '@engine2/shader';
import { finish, flicker, fx, inkLine, lightOn, neonAt, paint, place, power, wash } from './common.ts';

type F = Node<'float'>; type V2 = Node<'vec2'>; type V3 = Node<'vec3'>;
const square = (v: V2 | V3): F => { const f = v.fwidth() as V2; return f.x.max(f.y) as F; };

// ---- painted things and neon tubes
const painted = (): V3 => {
  const tube = param('tube', 0, { min: 0, max: 1 });                                      // 1: a neon tube
  const rib = place.y.mul(2.2), soft = rib.fwidth(), slats = soft.smoothstep(0.3, 0.9).mix(rib.fract().sub(0.5).abs().smoothstep(0.06, soft.add(0.2)).mul(0.4).add(0.6), 0.86);
  const ribs = power.lessThan(-0.5).select(slats, 1) as F;
  const albedo = paint.mul(tube.mix(wash.mul(ribs), 0.08)) as V3;
  return finish({ body: albedo.mul(lightOn()) as V3, glow: paint.mul(power.max(0)).mul(flicker(fx.x, 5, 0.55)) as V3, ink: inkLine().mul(tube.max(power.step(0.5)).mix(1, 0.25)) as F });
};
export const ink = shader('ink', () => ({ light: painted(), fog: false }));
const phase = time.mul(1.3).add(place.x.mul(0.21)).add(place.z.mul(0.17));
/** The same, hanging in the draught of the wells. */
export const sway = shader('sway', () => ({ light: painted(), fog: false, move: vec3(phase.sin(), 0, phase.mul(0.8).add(1.3).cos().mul(0.7)).mul(fx.y.mul(0.12)) as V3 }));

// ---- roofs: ribs down the slope, courses across it
export const roof = shader('roof', () => {
  const n = normalWorld, along = n.x.abs().greaterThan(n.z.abs()), rx = along.select(place.z, place.x).div(0.42) as F, down = along.select(place.x, place.z) as F;
  const soft = rx.fwidth(), rib = rx.fract().sub(0.5).abs().smoothstep(0.06, soft.add(0.2)).mul(0.4).add(0.6);
  const tiles = soft.smoothstep(0.3, 0.9).mix(rib, 0.86).mul(down.div(0.55).fract().step(0.2).mul(0.1).add(0.9));
  const above = n.y.greaterThan(0).select(tiles, 0.3);                                    // dark timber under the eaves
  return { fog: false, light: finish({ body: paint.mul(wash).mul(above).mul(lightOn()) as V3, ink: inkLine() }) };
});

// ---- windowed walls, in cells of 2.4 by 3 metres
export const facade = shader('facade', () => {
  const e4 = attribute('fx', 'vec4'), seed = e4.z, g = uv().div(vec2(2.4, 3)) as V2, ci = g.floor() as V2, cf = g.fract() as V2;
  const fw = square(g), near = fw.smoothstep(0.2, 0.6).oneMinus(), wall = normalWorld.y.abs().step(0.5).oneMinus() as F;
  const h1 = hash(ci.add(seed) as V2), h2 = hash(ci.mul(1.7).add(seed).add(9.1) as V2), h3 = hash(ci.mul(3.1).add(seed).add(4.7) as V2), h4 = hash(ci.add(seed.mul(5)) as V2), colH = hash(vec2(ci.x, seed));
  // every building has its own window proportions; some columns are enclosed balconies painted another wash
  const style = hash(vec2(seed, 1.37)), closed = colH.step(0.78).mul(wall) as F;
  let albedo = closed.mul(near).mix(paint, paint.mul(hash(vec2(colH.mul(9), seed)).mul(0.6).add(0.7))) as V3;
  const lo = vec2(closed.mix(style.mix(0.14, 0.26), 0.08), 0.3), hi = vec2(closed.mix(style.mix(0.86, 0.74), 0.92), hash(vec2(seed, 2.1)).mix(0.8, 0.88));
  const e = cf.smoothstep(lo.sub(fw), lo.add(fw)).mul(cf.smoothstep(hi.sub(fw), hi.add(fw)).oneMinus()), win = e.x.mul(e.y).mul(h2.step(0.1)).mul(wall) as F;
  const lit = h1.step(e4.w.oneMinus()) as F;
  const wc = h2.greaterThan(0.82).select(vec3(0.4, 0.75, 1), h2.greaterThan(0.72).select(vec3(1, 0.3, 0.5), h2.greaterThan(0.66).select(vec3(0.3, 1, 0.7), vec3(1, 0.62, 0.26))));
  // a few televisions flicker
  const tv = h1.step(0.9).mul(h3.step(0.5)).mul(time.mul(h2.mul(9).add(7)).add(h2.mul(40)).sin().mul(0.4).add(0.6));
  const blind = h3.step(0.35).mix(1, cf.y.smoothstep(h3.mul(0.35).add(0.4), 0.86).oneMinus()) as F;
  const mullX = cf.x.sub(style.step(0.5).mix(0.5, 0.36)).abs().sub(0.012).smoothstep(0, fw.add(0.004)).oneMinus();
  const mull = mullX.max(cf.y.sub(0.66).abs().sub(0.01).smoothstep(0, fw.add(0.004)).oneMinus().mul(h3.step(0.5))) as F;
  // the Kowloon balcony cage, drawn in ink
  const cg = cf.mul(vec2(9, 7)).fract(), cage = h4.fract().step(0.62).mul(wall);
  const bars = cg.x.min(cg.y).smoothstep(0.08, fw.mul(9).add(0.16)).oneMinus().mul(cage).mul(fw.smoothstep(0.03, 0.12).oneMinus()) as F;
  albedo = win.mul(near).mix(albedo, vec3(0.03, 0.045, 0.07)) as V3;
  // most lit rooms are dim; a few blaze
  const bright = h3.mul(0.5).add(0.12).add(h3.step(0.86).mul(1.6)).mul(blind).mul(mull.mul(-0.75).add(1)).mul(bars.mul(-0.6).add(1)).mul(tv.add(1));
  const glow = wc.mul(lit).mul(win.mul(bright).mul(near).add(near.oneMinus().mul(0.11).mul(h2.step(0.1)).mul(wall))) as V3;
  albedo = albedo.mul(bars.mul(win).mul(lit.oneMinus()).mul(-0.55).add(1)) as V3;
  // air conditioner under some windows
  const ac = cf.sub(vec2(0.62, 0.1)).div(vec2(0.26, 0.15)), off = ac.sub(0.5).abs(), box = off.x.max(off.y).step(0.5).oneMinus().mul(h4.step(0.7)).mul(wall).mul(near) as F;
  albedo = box.mix(albedo, vec3(0.5, 0.53, 0.56).mul(ac.y.mul(0.4).add(0.6)).mul(off.x.max(off.y).step(0.41).mul(-0.5).add(1))) as V3;
  // ruled floor line, sill shadow, drips under sills, and grime running down the wall
  const ledge = cf.y.smoothstep(0.035, fw.add(0.04)).oneMinus(), sill = cf.y.smoothstep(0.25, 0.3).oneMinus().mul(cf.y.smoothstep(0.2, 0.24)).mul(e.x);
  const drip = cf.y.smoothstep(0, 0.3).oneMinus().mul(e.x).mul(noise(vec2(uv().x.mul(9), seed)).mul(0.5).add(0.5)).mul(h2.step(0.4)), k = near.mul(wall);
  albedo = albedo.mul(ledge.mul(k).mul(-0.42).add(1)).mul(sill.mul(k).mul(-0.38).add(1)).mul(drip.mul(k).mul(-0.22).add(1)) as V3;
  albedo = albedo.mul(noise(vec2(uv().x.mul(1.1).add(seed), uv().y.mul(0.07))).mul(0.34).add(0.78)).mul(wash) as V3;
  return { fog: false, light: finish({ body: albedo.mul(lightOn()) as V3, glow, ink: inkLine(e4.xy) }) };
});

// ---- streets: flagstones, puddles full of neon, and the black water below
export const ground = shader('ground', () => {
  const big = param('paving', 0, { min: 0, max: 1 }), water = param('water', 0, { min: 0, max: 1 }), hot = param('glow', 0, { min: 0, max: 4 });
  const gp = place.xz, n = normalWorld, wide = big.step(0.5) as F;
  const s0 = gp.div(wide.mix(vec2(1.9, 0.95), vec2(2.6, 1.3))) as V2, row = s0.y.floor() as F, rowH = hash(vec2(row, 3)) as F;
  const sg = vec2(s0.x.mul(wide.mix(1, rowH.mul(0.5).add(0.75))).add(row.mul(rowH.add(0.37))), s0.y), sf = sg.fract(), sv = hash(sg.floor() as V2);
  const soft = s0.fwidth().x.add(s0.fwidth().y) as F, jd = sf.x.min(sf.x.oneMinus()).mul(2).min(sf.y.min(sf.y.oneMinus())) as F;
  const joint = jd.smoothstep(0.006, soft.add(0.02)).oneMinus().mul(soft.smoothstep(0.2, 0.7).oneMinus()) as F;
  const flow = fbm(gp.mul(0.22).add(vec2(time.mul(0.05), time.mul(0.02)).mul(water)) as V2, { octaves: 3 }) as F;
  const stone = paint.mul(sv.mul(0.36).add(0.78)).mul(flow.mul(0.375).add(0.8)).mul(joint.mul(-0.45).add(1)).mul(jd.smoothstep(0.02, 0.06).oneMinus().mul(joint.oneMinus()).mul(soft.step(0.2).oneMinus()).mul(0.1).add(1));
  const pool = fbm(gp.mul(0.09).add(3) as V2, { octaves: 3 }).mul(0.9375).add(sv.sub(0.5).mul(0.06)).smoothstep(0.52, 0.57).max(water) as F;
  const wet = pool.add(0.3).saturate().max(water).mul(n.y.step(0.5)) as F;
  const albedo = water.mix(stone.mul(wet.mix(1, 0.36)), paint.mul(flow.mul(0.85).add(0.55))) as V3;
  // reflections: the neon a few steps along the mirrored view, smeared as wet stone does
  const V = viewDirection, run = V.xz.negate().div(V.y.max(0.12)) as V2;
  const seen = neonAt(gp.add(run.mul(3)) as V2).add(neonAt(gp.add(run.mul(7.5)) as V2)).mul(0.5) as V3, graze = V.y.max(0).oneMinus().pow(2.5) as F;
  // rain rings in the puddles
  const rc = gp.mul(3.1), ri = rc.floor() as V2, beat = time.mul(0.9).add(hash(ri).mul(7)).fract() as F, r = rc.fract().sub(0.5).sub(vec2(hash(ri.add(0.5) as V2), hash(ri.add(7.5) as V2)).sub(0.5).mul(0.5)).length();
  const ring = r.sub(beat.mul(0.4)).abs().smoothstep(0, 0.035).oneMinus().mul(beat.oneMinus().pow(2)).mul(pool).mul(soft.smoothstep(0.1, 0.6).oneMinus()).mul(0.11);
  const glint = noise(gp.mul(vec2(0.8, 2.1)).add(vec2(time.mul(0.22), time.mul(0.07))) as V2).smoothstep(0.6, 0.85).mul(water).mul(graze.add(0.25));
  const shine = seen.mul(graze.mul(1.9).add(0.2)).mul(wet).add(vec3(0.5, 0.65, 0.9).mul(ring)).add(zone.ambientUp.mul(graze.mul(wet).mul(0.16))).add(zone.ambientUp.mul(0.35).add(seen.mul(1.5)).mul(glint)) as V3;
  return { ground: true, fog: false, light: finish({ body: albedo.mul(lightOn()).add(shine) as V3, glow: paint.mul(hot).mul(flow.mul(0.56).add(0.7)) as V3 }) };
});

// ---- signs: red holds the main tubes, green the second ones, blue the lit plate
export const sign = shader('sign', () => {
  const t = texture('letters').rgb, second = vec3(paint.z, paint.x, paint.y).mul(0.65).add(0.35);
  const tubes = paint.mul(t.r.add(t.b.mul(0.6))).add(t.r.smoothstep(0.7, 1).mul(0.5)).add(second.mul(t.g.mul(0.8))) as V3;
  return { fog: false, light: finish({ body: vec3(0.02, 0.025, 0.04).mul(lightOn()) as V3, glow: tubes.mul(power).mul(flicker(fx.x, 4, 0.35)) as V3 }) };
});
