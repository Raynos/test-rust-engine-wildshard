// The city's own signs: letters of glass tube on a dark board, a box with lamps behind its pane, or a painted board (the room: src/things/signs.ts). What each says and how it burns is the room's own pick, src/boards.ts.
import { SUN_AT } from './sun.ts';
import { CELLS, f, shader } from './common.ts';

/** a sign's length and height are told in whole numbers, so many to a metre: the tallest is 26 m, and the file keeps no more than 2,048 */
export const PER = 78;
/** the sheet of letters, assets/letters.png: so many across and down */
export const LETTERS = { across: 12, down: 12, cell: 84 } as const;

/** added to how a sign burns: this small face is a letter's ink, or the tube round the board, and wears just that where only corners have a colour (src/boards.ts) */
export const FAR = { ink: 128, rim: 256 } as const;
/** m: a sign this long has such faces. A shorter one has only its four corners from afar, and they say the mean of the whole: `INKED` of a board is letters */
export const LONG = 8;
const INKED = .28;

export const board = shader({
  name: 'board', uses: ['air', 'falls', 'end'], textures: ['suns', 'noise', 'letters'], extra: ['aWord', 'aHow', 'aLong', 'aTall'],
  // (each sign says its own word, and its steel sides are another kind than its face: joined from afar, the tall neon signs were dark slabs, and the lit ones blank)
  kinds: ['aWord', 'aHow', 'aLong', 'aTall'],
  code: /* wgsl */ `${SUN_AT}
fn surface_board(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let n = select(-p.nrm, p.nrm, p.front);
  let word = u32(p.extra.x + .5);
  let first = f32(word & 255u);
  let many = f32(word >> 8u) + 1.0;
  let how = u32(p.extra.y + .5);
  let style = how & 3u;
  let alive = f32((how >> 2u) & 1u);
  let gone = (how >> 3u) & 15u;
  let size = p.extra.zw * ${f(1 / PER)};
  let flags = u32(p.col.a * 63.75 + .5);
  let pick = flags % 6u;
  let dark = (flags / 6u) % 2u == 1u;
  let tired = (flags / 12u) % 2u == 1u;
  let aged = f32((flags / 24u) % 2u);
  let dye = p.col.rgb;
  let short = min(size.x, size.y);
  let long = max(size.x, size.y);
  let k = clamp(short / .9, .45, 1.5);
  let tall = size.x <= size.y;
  let x = p.uv.x;
  let y = p.uv.y;
  let neon = style == 0u;
  let boxed = style == 1u;
  let steel_ = style == 3u;
  let room = short - k * select(.11, .19, neon);
  let pitch = min((long - k * .16) / many, room * 1.28);
  let letter = min(room, pitch);
  let run = select(x, y, tall) / pitch + many * .5;
  let nth = clamp(floor(run), 0.0, many - 1.0);
  let along = (fract(run) - .5) * pitch / letter;
  let across = select(y, x, tall) / letter;
  let uv = select(vec2f(along, across), vec2f(across, along), tall) + .5;
  let on = step(0.0, min(uv.x, uv.y)) * step(max(uv.x, uv.y), 1.0) * step(0.0, run) * step(run, many - .001);
  let cell = first + nth;
  let row = floor((cell + .5) / ${f(LETTERS.across)});
  let place = (vec2f(cell - row * ${f(LETTERS.across)}, row) + clamp(uv, vec2f(.01), vec2f(.99))) * vec2f(${f(1 / LETTERS.across)}, ${f(1 / LETTERS.down)});
  let dot_ = max(length(p.ddx_pos) + length(p.ddy_pos), 1e-5);
  let soft_ = dot_ / letter * .55;
  // (past 240 m a shape has only what this says at its corners, and the cook asks that from 400 m: a small face is all ink or all tube there, src/boards.ts)
  let corner = p.dist > 239.0;
  let part = how >> 7u;
  let mean = select(select(0.0, ${f(INKED)}, long < ${f(LONG)}), f32(part & 1u) * select(1.0, .6, boxed), part != 0u);
  let says = select(ws_tex(m, $letters, place, vec2f(soft_ * ${f(1 / LETTERS.across)}, 0.0), vec2f(0.0, soft_ * ${f(1 / LETTERS.down)})).rgb * on, vec3f(0.0, 0.0, mean), corner);
  // (its rust and dirt: the room's noise at the room's own heights)
  let up = p.pos.y + 250.0;
  let g = dot_ * .7;
  let grime = ws_tex(m, $noise, vec2f((p.pos.x + p.pos.z) * .31, up * .11), vec2f(g * .31, 0.0), vec2f(0.0, g * .11)).r;
  let fine = ws_tex(m, $noise, vec2f((p.pos.x - p.pos.z) * 1.3, up * 1.1), vec2f(g * 1.3, 0.0), vec2f(0.0, g * 1.1)).g;
  let worn = smoothstep(.35, .75, grime * .65 + fine * .35);
  let edge = min(size.x * .5 - abs(x), size.y * .5 - abs(y)) / k;
  let off = abs(edge - .064);
  let soft = dot_ / k;
  let border = select(smoothstep(.012 + soft, .006, off) * min(.05 / soft, 1.0), f32(part >> 1u) * .8, corner && part != 0u);
  // (from afar a tube is thinner than a dot of the picture: there the whole letter shines)
  let away = select(smoothstep(.006, .03, dot_ / letter), 1.0, corner);
  let ink = select(select(select(vec3f(.08, .85, .62), vec3f(1.0, .09, .04), pick < 5u), vec3f(1.0, .68, .32), pick < 4u), dye, pick < 1u);
  let grey = mix(.3, .06, away);
  let hot_ink = mix(ink, vec3f((ink.r + ink.g + ink.b) * .33 + .35), grey);
  let hot_dye = mix(dye, vec3f((dye.r + dye.g + dye.b) * .33 + .35), grey);
  let lost = select(1.0, .05, ((gone >> u32(nth)) & 1u) == 1u);
  let tubes = (hot_ink * mix(says.g * 6.5, says.b * 5.2, away) + ink * says.r * .55) * lost + hot_dye * border * 4.875 + dye * exp(off * -17.0) * .33;
  // lamps behind a pane, seen as two brighter bands; three in ten have a dark pane and clear letters
  let bands = .83 - select(.17, 0.0, corner) * cos(select(y, x, tall) / short * 12.566);
  let warm = mix(vec3f(1.0, .62, .3), dye, select(.1, .72, pick > 2u));
  let pane = select(mix(warm, vec3f(.2, .012, .006), says.b), mix(dye * .16, vec3f(1.0, .76, .46), says.b), dark) * bands * select(smoothstep(.02, .16, edge), 1.0, corner) * (1.0 - worn * .45) * 1.25;
  // (a tired one flickers in the room; here it burns as brightly as that is in the mean)
  let shine = select(select(vec3f(0.0), pane, boxed), tubes, neon) * (alive * select(1.0, .775, tired) * .75);
  let steel = mix(vec3f(.075, .078, .082), vec3f(.14, .06, .03), worn * .8);
  let wood = mix(dye * dye * .3 + .012, vec3f(.055, .035, .025), aged * .4 + .08);
  let cream = select(vec3f(.52, .42, .25), vec3f(.42, .2, .05), pick > 1u);
  let painted = mix(wood, cream, says.b * (1.0 - worn * .7));
  let glass = mix(vec3f(.34, .31, .26), vec3f(.1, .02, .015), says.b);
  let tube = mix(vec3f(.014, .015, .018), vec3f(.2), min(says.g + border, 1.0));
  let face = select(select(painted, glass, boxed), tube, neon) * (1.0 - worn * .5);
  let q = select(face, steel, steel_);
  return @end(q * @falls(@air(m, p.pos, n, ${f(CELLS.off)}), n, @shade(m, p, n)) + select(shine, vec3f(0.0), steel_), n);
}`,
});
