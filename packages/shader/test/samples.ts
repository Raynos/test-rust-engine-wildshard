// Shaders that use every part of the language, for the tests and as examples.
import {
  ambient, attribute, bumpNormal, cells, color, airDistance, eyeDistance, eyePosition, faceSign, fbm, float, fogAmount, fresnel, hash, live, loop, matteLight, noise, normalMap, normalWorld, origin, param, pointColor,
  positionWorld as P, ridged, screen, seed, shader, skyColor, sunFacing, sunHighlight, table, texture, time, toonBands, toonRamp, triplanar, uv, vec2, vec3, viewDirection, waves, wgslFn, windSway, zone, type Shader,
} from '../src/index.ts';

export const samples: Record<string, () => Shader> = {
  grass: () => shader('grass', { side: 'double', move: windSway({ amount: 0.2, height: 0.6 }), color: P.y.sub(origin.y).div(0.6).saturate().mix('#2f4a1c', param('tip', '#a8b860')).mul(noise(P.xz.mul(0.4)).mix(0.8, 1.2)), normal: vec3(0, 1, 0), roughness: 1 }),
  rock: () => shader('rock', () => { const h = fbm(P.mul(3), { octaves: 3 }); return { color: triplanar('stone', { scale: 0.5 }).rgb.mul(h), normal: bumpNormal(h.mul(0.05)), roughness: 0.8 }; }),
  water: () => shader('water', () => {
    const w = waves([{ height: 0.3, length: 12, direction: [1, 0.2] }, { height: 0.1, length: 4, direction: [0.3, 1] }]);
    const n = w.normal, sky = skyColor(viewDirection.negate().reflect(n)), deep = color('#0a3a44').mix(screen(n.xz.mul(0.05)), color('#0a3a44'));
    return { alpha: 'blend', screen: 'refract', move: w.offset, light: fresnel(5, n).mix(deep, sky).add(sunHighlight({ roughness: 0.15, normal: n })).add(w.crest.smoothstep(0.6, 1).mul(live('foam', { min: 0, max: 1 }))), opacity: 0.95 };
  }),
  toon: () => shader('toon', () => { const base = texture('paint').rgb.mul(pointColor.rgb); return { light: matteLight(base, { facing: toonRamp(sunFacing(), 3) }).add(fresnel(3).step(0.6).mul(0.1)) }; }),
  bands: () => shader('bands', { light: toonBands(sunFacing(), ['#221a30', '#6a4a60', '#e0b090', '#fff0d0']).mul(ambient().add(0.3)) }),
  leaves: () => shader('leaves', { alpha: 'mask', cutoff: 0.4, side: 'double', color: texture('leaf').rgb.mul(seed.mix(0.8, 1.1)), opacity: texture('leaf').a, normal: normalWorld.mul(faceSign), emissive: color('#203008').mul(viewDirection.dot(zone.sunDirection).negate().max(0).pow(4)) }),
  bricks: () => shader('bricks', () => { const p = uv().mul(vec2(2, 4)), rowNo = p.y.floor(), q = vec2(p.x.add(rowNo.mod(2).mul(0.5)), p.y), cell = q.fract(), edge = cell.x.min(cell.x.oneMinus()).min(cell.y.min(cell.y.oneMinus()).mul(0.5)); return { color: edge.smoothstep(0.02, 0.05).mix('#777', color('#8a3a26').mul(hash(vec2(q.x.floor(), rowNo)).mix(0.7, 1.1))), normal: normalMap('bump', uv().mul(2), 0.7) }; }),
  layered: () => shader('layered', { color: texture('cards', uv(), { layer: seed.mul(4).floor(), layers: 4 }).rgb.mul(table(['#ff0000', '#00ff00', '#0000ff'], seed.mul(3))), roughness: cells(P.xz.mul(0.7)).x }),
  swirl: () => {
    const swirl = wgslFn<'float'>(`
      fn turn(p: vec2f, a: f32) -> vec2f { return vec2f(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a)); }
      fn swirl(p: vec2f, t: f32) -> f32 {
        var q = p; var s = 0.0;
        for (var i = 0; i < 12; i++) {
          q = turn(q, 0.6) * 1.2;
          s += sin(q.x + t) * 0.5;
          if (s > 3.0) { break; }
        }
        return s;
      }`);
    return shader('swirl', { light: color('#4080ff').mul(swirl(P.xz.mul(0.1), time.mul(0.2)).mul(0.2).add(0.5).saturate()) });
  },
  spin: () => shader('spin', () => { const s = loop(8, { q: P.xz.mul(0.2), sum: float(0) }, (a, i) => ({ q: a.q.mul(1.4).add(a.q.yx.sin().mul(0.3)), sum: a.sum.add(noise(a.q).div(i.toFloat().add(1))) })); return { color: vec3(s.sum.mul(0.4)), move: vec3(0, s.sum.sub(1).mul(attribute('push', 'float', { min: 0, max: 1 })), 0) }; }),
  sprite: () => shader('sprite', () => { const to = eyePosition.sub(origin).normalize(), right = vec3(0, 1, 0).cross(to).normalize(); return { alpha: 'add', move: right.mul(uv().x.sub(0.5)).add(vec3(0, uv().y, 0)).mul(0.5), light: color('#ffaa55').mul(uv().sub(0.5).length().smoothstep(0.5, 0)), opacity: 1 }; }),
  mist: () => shader('mist', { fog: false, light: vec3(airDistance.mul(-0.012).exp().oneMinus(), airDistance.ddx().abs(), airDistance.max(0)) }),
  sky: () => shader('sky', { light: skyColor(normalWorld).add(ridged(normalWorld.xz.div(normalWorld.y.max(0.05)), 3).pow(4).mul(normalWorld.y.saturate())).mul(fogAmount(eyeDistance).oneMinus().mix(1, 1)) }),
};
