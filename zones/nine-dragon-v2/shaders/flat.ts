// Windows and shop fronts with a room behind the glass that shifts as one walks past (the room: src/look/parts/panes.ts), and whatever wears words or a picture (boards.ts, street/signs.ts).
import { CELLS, DISTRICT, f, HOUR, OWN, shader, v3 } from './common.ts';

/** what an upright face gets from the open air */
const half = (o: { sky: readonly number[]; ground: readonly number[] }): number[] => o.sky.map((v, i) => (v + o.ground[i]!) / 2 / Math.PI);
/** With `city` 1 a window of the plain city; without, one in a district's own walls. (Its dust and curtains take the lamps' light from the cells: one by one they'd cost more than dust is worth.) */
export const pane = shader({
  name: 'pane', uses: ['air', 'falls', 'end'], textures: ['rooms', 'shops', 'noise', 'ours', 'back', 'far'], extra: ['aWide', 'aTall', 'aRoom', 'aLit'], params: { homes: 5.5, open: 6.5 },
  code: /* wgsl */ `
fn surface_pane(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let W = p.extra.x;
  let H = p.extra.y;
  let code = u32(p.extra.z + .5);
  let bars = (code / 32u) % 2u == 1u;
  let netted = (code / 16u) % 2u == 1u;
  let which = f32(code % 16u);
  let shop = step(7.5, which);
  let home = 1.0 - shop;
  let n = p.nrm;
  let across = normalize(vec3f(n.z, 0.0, -n.x) + 1e-5);
  let eye = -p.view;
  let facing = max(dot(p.view, n), .03);
  // (the room's own dice, thrown in src/flat.ts)
  let dice = u32(p.col.a * 255.0 + .5);
  let h1 = (f32(dice / 16u) + .5) / 16.0;
  let h2 = (f32(dice % 16u) + .5) / 16.0;
  let dir = vec3f(dot(eye, across), eye.y, facing);
  let start = vec3f(p.uv.x * W, p.uv.y * H, 0.0);
  let spare = mix(h1 * .5 + .35, .12, shop);
  let deep = mix(h2 * 1.2 + 2.2, 2.4, shop);
  let lo = vec3f(-spare, -mix(.75, .1, shop), 0.0);
  let hi = vec3f(W + spare, H + mix(.45, .25, shop), deep);
  let wall = select(hi, lo, dir < vec3f(0.0));
  let long = (wall - start) / select(max(dir, vec3f(1e-4)), min(dir, vec3f(-1e-4)), dir < vec3f(0.0));
  let next = min(long.y, long.z);
  let t = min(long.x, next);
  let hit = start + dir * t;
  let inward = clamp(hit.z / deep, 0.0, 1.0);
  let outward = 1.0 - inward;
  let back = (hit.xy - lo.xy) / (hi.xy - lo.xy);
  let fold = outward * .16;
  let flank = outward * .6;
  let side = step(long.x, next);
  let lid = step(long.y, min(long.x, long.z));
  let flat_ = vec2f(mix(back.x, select(flank, 1.0 - flank, back.x > .5), side), mix(back.y, select(fold, 1.0 - fold, back.y > .5), lid));
  let turned = f32((code / 64u) % 2u);
  let inset = clamp(vec2f(mix(flat_.x, 1.0 - flat_.x, turned), flat_.y), vec2f(.012), vec2f(.988));
  let cell = mix(vec2f(4.0, 2.0), vec2f(2.0, 3.0), shop);
  let id = which - shop * 8.0;
  let row = floor((id + .5) / cell.x);
  let place = vec2f((inset.x + id - row * cell.x) / cell.x, (inset.y + cell.y - 1.0 - row) / cell.y);
  let dx = p.ddx_uv * .4 / cell;
  let dy = p.ddy_uv * .4 / cell;
  let painted = mix(ws_tex(m, $rooms, place, dx, dy).rgb, ws_tex(m, $shops, place, dx, dy).rgb, shop);
  let behind = painted * (painted * 1.6 + 1.0) * mix(1.0, .42 + inward * .5, max(side, lid));
  // curtains in some flats, drawn part of the way, or a blind
  let near = 1.0 - smoothstep(18.0, 50.0, p.dist);
  let x = select(p.uv.x, 1.0 - p.uv.x, h2 > .5);
  let edge = h1 * .75 + .2;
  let cloth = f32((code / 128u) % 2u) * (1.0 - smoothstep(edge, edge + .03, x));
  let folds = sin(x * W * 41.0 + sin(p.uv.y * 4.0) * 1.4) * .25 * near + .72;
  let dye = select(select(vec3f(.28, .4, .36), vec3f(.5, .16, .1), code < 1024u), vec3f(.62, .4, .2), code < 512u);
  let blind = f32((code / 256u) % 2u) * step(h1 * .7 + .1, p.uv.y);
  let slat = mix(.72, smoothstep(.12, .3, fract(p.uv.y * H * 16.0)), near);
  var seen = mix(behind, dye * folds * .5, cloth);
  seen = mix(seen, vec3f(.5, .4, .26) * slat * .5, blind);
  let net = select(0.0, 1.0 - smoothstep(9.0, 13.0, p.dist), netted) * (1.0 - max(cloth, blind));
  seen = mix(seen, vec3f(.62, .43, .24) * (sin(p.uv.x * W * 29.0 + sin(p.uv.y * 3.0) * 1.1) * .16 + .84) * (1.0 - p.uv.y * .35) * .42, net * .86);
  let dust = ws_tex(m, $noise, vec2f(p.uv.x * W * .7, p.uv.y * H * .2) + h1 * 7.3 + h2, p.ddx_uv * W * .7, p.ddy_uv * W * .7).r;
  let film = clamp(dust * .5 + (1.0 - smoothstep(0.0, .3, p.uv.y)) * .35, 0.0, .8) * mix(1.0, .3, shop);
  let q = abs(p.uv - vec2f(.5, .55));
  let soft = max(length(p.ddx_uv), length(p.ddy_uv));
  let frame = select(0.0, max(1.0 - smoothstep(.03, .03 + soft, q.x), 1.0 - smoothstep(.02, .02 + soft, q.y)), bars) * near;
  var light = seen * p.col.rgb * (p.extra.w * (1.0 - film * .6) * mix($homes, $open, shop) * (1.0 - frame));
  // dark glass gives back a little of the sky
  let e = 1.0 - facing;
  if ($city > .5) {
    let r = reflect(-p.view, n);
    let air = @air(m, p.pos, n, ${f(CELLS.off)});
    light += (mix(${v3(HOUR.under)}, ${v3(HOUR.skyline)}, clamp(r.y * 1.5 + .5, 0.0, 1.0)) * air.a + air.rgb * ${f(HOUR.thrown * .06)}) * ((e * e * e * e * .85 + .06) * (1.0 - film) * home);
    return @end(light + mix(vec3f(.012, .014, .016), vec3f(.05, .047, .04), film) * home * @falls(air, n, 0.0), n);
  }
  // (and the dirt on it takes some light, and so does what hangs right behind it)
  let skin = mix(mix(vec3f(.012, .014, .016), vec3f(.05, .047, .04), film), mix(dye, vec3f(.5, .4, .26) * slat, blind), max(cloth, blind) * .5) * home;
  @take(m);
  let r = @spot(m, $high, p.pos + n * 1.1);
  let a = @two(@kept[1], r);
  let l = @two(@kept[2], r).rgb;
  let lamps = l * l;
  let walls = a.rgb * a.rgb;
  let given = ${v3(half(DISTRICT))} * (a.a + ${f(DISTRICT.least)}) + lamps * ${f(OWN.far * OWN.gain * .8 / Math.PI)} + walls * ${f(OWN.back * DISTRICT.thrown * 1.3 / Math.PI)}
    + ${v3(DISTRICT.shade.map((v) => v * .8 / Math.PI))} * (1.0 / (skin.g + .03)); // (in a district nothing is ever darker than this)
  light += (mix(${v3(HOUR.under)}, ${v3(HOUR.skyline)}, saturate((facing * n.y * 2.0 - p.view.y) * 1.5 + .5)) * a.a + lamps * ${f(OWN.far * DISTRICT.shine / Math.PI)}) * ((pow(e, 4.0) * .85 + .06) * (1.0 - film) * home);
  return @end(light + skin * given, n);
}`,
});
export const print = shader({
  name: 'print', district: true, uses: ['air', 'lit', 'end'], textures: ['sheet', 'noise'], extra: ['aGlow', 'aOld'],
  code: /* wgsl */ `
fn surface_print(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let word = ws_tex(m, $sheet, p.uv, p.ddx_uv, p.ddy_uv) * vec4f(p.col.rgb, 1.0);
  let g = max(length(p.ddx_pos), length(p.ddy_pos));
  let on = vec2f(p.pos.x + p.pos.z, p.pos.y);
  let run = ws_tex(m, $noise, on * vec2f(.9, .11), vec2f(g * .9, 0.0), vec2f(0.0, g * .9)).b;
  let spot = ws_tex(m, $noise, on * .8, vec2f(g * .8, 0.0), vec2f(0.0, g * .8)).r;
  let dirt = mix(1.0, .32, smoothstep(.35, .85, run * .7 + spot * .5) * max(p.extra.y, 0.0));
  var dye = word.rgb * p.col.rgb * dirt * .8;
  // (a pasted bill, aOld 1, is paper: matt, and rain has washed and torn it. Some of it is gone, the rest is grey)
  let paper = p.extra.y > .9;
  var there = word.a;
  if (paper) {
    let wash = ws_tex(m, $noise, on * vec2f(1.7, .21), vec2f(g * 1.7, 0.0), vec2f(0.0, g * .21)).b;
    let torn = ws_tex(m, $noise, on * .43, vec2f(g * .43, 0.0), vec2f(0.0, g * .43)).rg;
    dye = word.rgb * p.col.rgb * mix(.85, .3, smoothstep(.45, .95, wash * .6 + torn.r * .5));
    there *= smoothstep(.2, .3, torn.g + wash * .35);
  }
  // (glass tubes glow alone and in their own colour: aGlow is below 0, and the sheet's alpha says where they are, tools/signs.ts)
  let shine = select(word.rgb * (word.rgb * .6 + .4) * ((dirt * .6 + .4) * p.extra.x), word.rgb * (clamp((1.0 - word.a) / .45, 0.0, 1.0) * -p.extra.x), p.extra.x < 0.0);
  // (a painted sign is as dull all over as its aOld says, below 0: only boards of words are lacquered)
  @rough = select(select(mix(.22, .6, spot), -p.extra.y, p.extra.y < 0.0), .62, paper);
  let got = @lit(m, p.pos, p.nrm, p.pos + p.view * p.dist, p.sun, false);
  // (in the room only the few lamps next to him mirror in a board's lacquer. Here all do, and with all of it the theatre's golden words were lost in the glare, and on the prints, which say how dull they are, the great sign over its door)
  let shines = @glossy(m, p.pos, p.nrm, p.view, vec3f(.04), 1.0) * select(.33, 1.0, paper);
  let out = @end(dye * (got - @comes * ((1.0 - @keeps) * ${f(1 / Math.PI)})) + @floor(dye, p.nrm) + shine + shines, p.nrm);
  return Surface(out.color, step(.5, there), out.nrm, out.rough, out.glow, out.metal, out.lit);
}`,
});
