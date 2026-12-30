// Everything people made or that grew on the islands. The room has one 1,300-line shader for all of
// it and picks by a code in the points; here each family has its own.
import { shader } from './common.ts';

// In all of these uv = metres across the face (the room reads its detail plate at .37 of that) and
// col = albedo, with how open the place is to the sky in col.a. What a thing is made of is a setting,
// so only things that sway in the wind carry a number more: `sway`, in metres.

// Timber, plain paint, linen and cut quarry stone.
const WOOD = /* wgsl */ `
fn surface_@me(raw: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let p = @across(raw);
  let finish = $finish;
  let ao = p.col.a;
  let sss = $through;
  var albedo = p.col.rgb * (.93 + .14 * ws_noise2(p.uv * 2.2));
  let n = p.nrm;
  let near = 1.0 - smoothstep(16.0, 54.0, p.dist);
  var rough = .79;
  var gloss = .17;
  if (near > 0.0) {
    if (finish >= 4.0 && finish < 16.0) {
      let shift = .52 * dot(sqrt(p.col.rgb), vec3f(.18, .35, .52));
      let k = vec2f(.30, .68);
      let cut = p.uv * k + shift;
      let grain = ws_tex(m, $plate, cut, p.ddx_uv * k, p.ddy_uv * k);
      let split = ws_tex(m, $plate, cut * vec2f(.71, 2.38) + .19, p.ddx_uv * vec2f(.213, 1.618), p.ddy_uv * vec2f(.213, 1.618));
      let streak = (grain.a - .53) * .85 + (split.a - .53) * .51 + .22 * (grain.r - .5);
      let polish = smoothstep(.61, .82, grain.r + .2 * grain.g);
      albedo *= 1.0 + streak * near;
      albedo = mix(albedo, albedo * vec3f(1.09, 1.04, .91) + vec3f(.021, .014, .005), polish * near);
      rough = mix(.68, .40, polish);
      gloss = .57;
    } else {
      let d = ws_tex(m, $plate, p.uv * .37, p.ddx_uv * .37, p.ddy_uv * .37);
      if (finish >= 27.0) {
        let chips = ws_tex(m, $plate, p.uv * 1.92 + d.a * .036, p.ddx_uv * 1.92, p.ddy_uv * 1.92);
        let vein = abs(fract((p.uv.y - .12 * p.uv.x) * 9.3 + d.a * .61 + chips.r * .24) - .5);
        let quartz = smoothstep(.76, .947, chips.a + .19 * d.r);
        albedo *= 1.0 + near * ((chips.a - .43) * .57 + .22 * quartz - .23 * (1.0 - smoothstep(.003, .039, vein)));
        rough = .85 - .39 * quartz;
        gloss = .26 + .46 * quartz;
      } else if (finish >= 16.0) {
        let g = p.uv * 246.0;
        let keep = 1.0 - smoothstep(vec2f(.2), vec2f(.49), (abs(p.ddx_uv) + abs(p.ddy_uv)) * 246.0);
        let weave = sin(6.283185 * (g + d.r * .24)) * keep;
        albedo *= 1.0 + near * ((d.g * .48 + d.a * .52 - .5) * .36 + .055 * weave.x + .045 * weave.y);
        rough = .81;
        gloss = .26;
      } else {
        albedo *= 1.0 + near * ((d.r - .54) * .28 + (d.g - .5) * .36);
      }
    }
  }
  var col = @toon(albedo, n, ao, sss, p.sun, p, z);
  if (near > 0.0) {
    col += @gloss(n, albedo, p.sun, ao, 0.0, rough, p, z) * (gloss * near);
    if (sss > .25) {
      let e = 1.0 - max(0.0, dot(n, p.view));
      col += sqrt(albedo) * (sss * e * e * e) * (.24 * @amb(n, z) + z.sun_col.rgb * (.01528 * p.sun));
    }
  }
  return @end(col, 1.0, n, p, z);
}`;
export const wood = shader({ name: 'wood', uses: ['across', 'air', 'toon', 'gloss'], textures: ['plate'], params: { finish: 0, through: 0 }, code: WOOD });
/** The same, where it moves: washing, banners, hanging roots. */
export const cloth = shader({
  name: 'cloth', uses: ['across', 'air', 'toon', 'gloss', 'sway'], textures: ['plate'], params: { finish: 0, through: 0 }, extra: ['sway'], maxOffset: 1.5,
  code: `fn move_cloth(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return @sway(v.pos, v.extra.x, v.time); }${WOOD}`,
});

// Laid stone, boulders and paving. Beds are counted along uv.y, which is height on any wall.
export const stone = shader({
  name: 'stone', uses: ['across', 'air', 'toon', 'gloss', 'facet'], textures: ['plate'], params: { paved: 0 },
  code: /* wgsl */ `
fn surface_stone(raw: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let p = @across(raw);
  let ao = p.col.a;
  let n = normalize(mix(p.nrm, @facet(p), .38));
  var albedo = p.col.rgb;
  let near = 1.0 - smoothstep(16.0, 54.0, p.dist);
  if (near > 0.0) {
    let d = ws_tex(m, $plate, p.uv * .37, p.ddx_uv * .37, p.ddy_uv * .37);
    albedo *= 1.0 + near * ((d.r - .48) * .29 + (d.g - .5) * .56);
  }
  if ($paved < .5) {
    let run = p.uv.y * 1.45 + ws_noise2(p.uv * .7) * .45;
    let bed = floor(run);
    albedo *= (.86 + .28 * ws_noise2(p.uv * 1.3 + 4.0)) * (.93 + .14 * ws_hash2(vec2f(bed, 5.2)));
    albedo *= 1.0 - .16 * (1.0 - smoothstep(0.0, .07, run - bed)) * step(abs(n.y), .7);
  } else {
    albedo *= .93 + .14 * ws_noise2(p.uv * 2.2);
    if (n.y > .7) {
      let q = p.uv * .62;
      let c = floor(q);
      var d1 = 8.0;
      var d2 = 8.0;
      var cell = 0.0;
      for (var i = 0; i < 9; i++) {
        let g = c + vec2f(f32(i % 3) - 1.0, f32(i / 3) - 1.0);
        let r = abs(g + vec2f(ws_hash2(g), ws_hash2(g + 17.3)) * .8 + .1 - q);
        let far = max(r.x, r.y);
        if (far < d1) { d2 = d1; d1 = far; cell = ws_hash2(g + 5.1); } else if (far < d2) { d2 = far; }
      }
      albedo *= (.82 + .34 * cell) * mix(.6, 1.0, smoothstep(0.0, .08, d2 - d1));
    }
  }
  var col = @toon(albedo, n, ao, 0.0, p.sun, p, z);
  col += @gloss(n, albedo, p.sun, ao, 0.0, .79, p, z) * (.17 * near);
  return @end(col, 1.0, n, p, z);
}`,
});

// Bushes, moss, vines and hedges made of solid leaves.
export const foliage = shader({
  name: 'foliage', uses: ['across', 'air', 'toon', 'sway'], params: { through: 0 }, extra: ['sway'], maxOffset: 1.5,
  code: /* wgsl */ `
fn move_foliage(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return @sway(v.pos, v.extra.x, v.time); }
fn surface_foliage(raw: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let p = @across(raw);
  var albedo = p.col.rgb * (.82 + .36 * ws_noise2(p.uv * 1.9));
  albedo = mix(albedo, albedo * vec3f(1.22, 1.1, .72), smoothstep(.55, .85, ws_noise2(p.uv * .6 + 7.0)) * .45);
  return @end(@toon(albedo, p.nrm, p.col.a, $through, p.sun, p, z), 1.0, p.nrm, p, z);
}`,
});

// Metal: bronze, brass and iron.
export const metal = shader({
  name: 'metal', uses: ['across', 'air', 'toon', 'gloss'], textures: ['plate'],
  code: /* wgsl */ `
fn surface_metal(raw: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let p = @across(raw);
  let near = 1.0 - smoothstep(16.0, 54.0, p.dist);
  let d = ws_tex(m, $plate, p.uv * .37, p.ddx_uv * .37, p.ddy_uv * .37);
  let worn = smoothstep(.45, .82, d.g + d.r * .21) * near;
  let albedo = p.col.rgb * (1.0 - .22 * worn);
  let col = @toon(albedo, p.nrm, p.col.a, 0.0, p.sun, p, z) * .47 + @gloss(p.nrm, albedo, p.sun, p.col.a, 1.0, .25 + .36 * worn, p, z) * 1.04;
  return @end(col, 1.0, p.nrm, p, z);
}`,
});

// Anything that glows: lanterns, runes, embers, gills. extra = sway, light given off.
export const lamp = shader({
  name: 'lamp', uses: ['across', 'air', 'toon', 'sway'], params: { fire: 0 }, extra: ['aLamp'], maxOffset: 1.5,
  code: /* wgsl */ `
fn move_lamp(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return @sway(v.pos, v.extra.x, v.time); }
fn surface_lamp(raw: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let p = @across(raw);
  let q = dot(p.uv, vec2f(2.14, 4.65));
  let flicker = mix(1.0, .98 + .18 * sin(q + p.time * 12.7) + .24 * sin(q * 2.11 - p.time * 17.35), $fire);
  let near = 1.0 - smoothstep(16.0, 54.0, p.dist);
  let glow = p.extra.y * flicker * mix(1.0, .74 + .5 * ws_noise2(p.uv * 3.0), near);
  return @end(@toon(p.col.rgb, p.nrm, p.col.a, 0.0, p.sun, p, z) + p.col.rgb * glow, 1.0, p.nrm, p, z);
}`,
});

// Coats, feathers, skin and nacre: the animals, the storm dragon and the carved beasts.
export const hide = shader({
  name: 'hide', uses: ['across', 'air', 'toon', 'gloss'], textures: ['plate'], params: { finish: 0, through: 0 },
  code: /* wgsl */ `
fn surface_hide(raw: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let p = @across(raw);
  let f = $finish;
  let ao = p.col.a;
  let near = 1.0 - smoothstep(16.0, 54.0, p.dist);
  var albedo = p.col.rgb * (.93 + .14 * ws_noise2(p.uv * 2.2));
  let n = p.nrm;
  let d = ws_tex(m, $plate, p.uv * vec2f(1.63, 2.18), p.ddx_uv * 1.9, p.ddy_uv * 1.9);
  let s = ws_tex(m, $plate, vec2f(p.uv.x * .91, p.uv.y * 5.6 + d.r * .13), p.ddx_uv * 2.2, p.ddy_uv * 2.2);
  var h = (d.r - .5) * .36 + (s.a - .52) * .84;
  var rough = .84;
  var gloss = .23;
  if (f >= 28.0) { h = h * .3 + .1 * sin(21.6 * p.uv.x + 9.4 * p.uv.y + 5.4 * d.g); rough = .35; gloss = .81; }
  else if (f >= 26.0) { h = .24 * h; rough = .38; gloss = .65; }
  else if (f >= 25.0) { rough = .49; gloss = .46; }
  else if (f < 24.0) { h = h * .25; rough = select(.5, .19, f == 19.0 || f == 22.0 || f == 23.0); gloss = .5; }
  albedo *= 1.0 + near * h;
  var col = @toon(albedo, n, ao, $through, p.sun, p, z) + @gloss(n, albedo, p.sun, ao, 0.0, rough, p, z) * (gloss * near);
  let edge = 1.0 - clamp(dot(n, p.view), 0.0, 1.0);
  let silk = pow(edge, 2.84) * near;
  let up = pow(max(0.0, dot(n, normalize(p.view + vec3f(-.147, .941, .12)))), 10.0) * near;
  if (f >= 28.0) { col += mix(vec3f(.39, .16, .66), vec3f(.054, .76, .76), .5 + .5 * cos(7.12 * edge + p.uv.x * .871)) * ((edge * edge * .28 * near + .18 * up) * (.38 + .62 * ao)); }
  else if (f >= 26.0) { col += vec3f(.157, .269, .314) * silk; }
  else if (f >= 25.0) { col += mix(vec3f(.48, .21, .58), vec3f(.08, .49, .81), edge) * (.18 * up + .31 * silk); }
  else { col += sqrt(albedo) * (silk * (.17 * @amb(n, z) + z.sun_col.rgb * .0446) + .076 * up); }
  return @end(col, 1.0, n, p, z);
}`,
});
