// The things of the art catalogue (the room: src/look/catalogue/catalogue.ts): one picture for all of them, and on top of it the dirt of the market, rubbed edges and a wet film.
import { f, shader } from './common.ts';

/** how bright lit paper is: at its rim, and in the middle with the lamp behind it */
const RIM = 1.4, MIDDLE_ = 4.5;
export const prop = shader({
  name: 'prop', district: true, uses: ['air', 'lit', 'end'], textures: ['sheet', 'noise'], extra: ['aRough', 'aMetal', 'aEdge', 'aOpen'],
  code: /* wgsl */ `
fn surface_prop(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  // (what is a thin sheet is seen from behind too, src/things.ts: a fin, a leaf, a basket's inside)
  let n = select(-p.nrm, p.nrm, p.front);
  let P = p.pos;
  let rough = p.extra.x;
  let edge = p.extra.z;
  let open = p.extra.w;
  let own = ws_tex(m, $sheet, p.uv, p.ddx_uv, p.ddy_uv).rgb * p.col.rgb * p.col.rgb;
  let glows = 1.0 - step(.002, rough);
  let g1 = ws_tex(m, $noise, (P.xz + P.yy * .73) * .55 + .375, (p.ddx_pos.xz + p.ddx_pos.yy * .73) * .55, (p.ddy_pos.xz + p.ddy_pos.yy * .73) * .55);
  let g2 = ws_tex(m, $noise, (P.xy + P.zz * .61) * 2.3, (p.ddx_pos.xy + p.ddx_pos.zz * .61) * 2.3, (p.ddy_pos.xy + p.ddy_pos.zz * .61) * 2.3).r;
  // grime: thickest where little gets at it, in torn patches elsewhere; paint is off along edges
  let grime = min(.85, smoothstep(.35, .95, (1.0 - open) * 1.15 + g1.r * .62 + g2 * .18 - .08) * .65);
  let off = edge * smoothstep(.5, .72, g2 + (g1.g - .5) * .5) * 1.5 * (1.0 - rough * .5);
  let worn = mix(own, own * .45 + vec3f(.085, .078, .07), min(off, 1.0));
  let held = mix(worn, worn * .22 + vec3f(.012, .0095, .007), grime) * mix(.93, 1.07, g1.g);
  let metal = max(p.extra.y * (1.0 - grime), off * .35);
  let film = smoothstep(.6, .95, n.y) * smoothstep(.4, .7, g1.r) * open * .5;
  let dye = held * (1.0 - metal);
  // Corners hide from the light that comes from all sides, not from a lamp
  let shut = mix(.3, 1.0, open);
  @bare = mix(.04, 1.0, metal);
  @rough = max(mix(mix(rough, .86, grime * .8), .16, film), mix(.1, .92, glows));
  let got = @lit(m, P, n, P + p.view * p.dist, p.sun, false);
  let shines = @glossy(m, P, n, p.view, mix(vec3f(.04), held, metal), shut);
  var light = (dye * (got - @comes * ((1.0 - shut * @keeps) * ${f(1 / Math.PI)})) + @floor(dye, n) + shines) * (1.0 - glows);
  light += own * glows * mix(${f(RIM)}, ${f(MIDDLE_)}, pow(abs(dot(n, p.view)), 1.6));
  return @end(light, n);
}`,
});
