import { TAU } from '../core/util.ts';
import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { Raw } from './props.ts';
import { ARCADE_X, ARCADE_ROWS } from './vault-fittings.ts';

/** Turn a radial section into flush inlay. The raised, burnished arris catches
 * the light without the submerged underside of a torus. */
export function inlay(g: Geo, radius: number, width: number, y: number, color: number, count = 64) {
  const r = new Raw(g).mat(color, T.BRASS);
  const section = [[-1, 0, -.65, .52], [-.69, .017, -.2, 1], [.69, .017, .2, 1], [1, 0, .65, .58]];
  const first = g.pos.length / 3;
  for (let i = 0; i <= count; i++) {
    const a = TAU * i / count, x = Math.sin(a), z = Math.cos(a);
    for (const [offset, h, tilt, shade] of section) {
      const d = radius + offset * width / 2;
      r.v(x*d, y+h, z*d, x*tilt, 1, z*tilt, i*radius/count, offset*.24, shade);
    }
    if (i) for (let k = 0; k < 3; k++) {
      const v = first + (i-1)*4 + k;
      r.quad(v, v+1, v+5, v+4);
    }
  }
}

/** Packed centre, loose ochre at the rake line, then a broken lip kicked
 * across the flags. One continuous surface keeps overlapping patches from
 * flickering under a low camera. */
export function drillSand(g: Geo) {
  const r = new Raw(g).mat(0xac8f69, T.SAND);
  const centre = r.v(0, .064, 0, 0, 1, 0, 0, 0, .79);
  const n = 88;
  for (let i = 0; i <= n; i++) {
    const a = i * TAU / n, x = Math.sin(a), z = Math.cos(a);
    const scuff = Math.sin(7*a) * Math.cos(5*a) + .32*Math.sin(23*a);
    const edge = 4.71 + .43*scuff + .6*Math.max(0, z)**8;
    const point = (d: number, h: number, k: number) =>
      r.v(d*x, h, d*z, 0, 1, 0, d*x*.44, d*z*.44, k);
    const v = point(3.05 + .2*scuff, .065, .91 + scuff*.12);
    point(4.12, .077, 1.12);
    point(4.4, .07, .81);
    point(Math.max(4.41, edge), .012, .69);
    if (i) {
      r.tri(centre, v-4, v);
      for (let k = v-4; k < v-1; k++) r.quad(k, k+1, k+5, k+4);
    }
  }
  inlay(g, 4.52, .19, .076, 0xc49049);
  inlay(g, 5.24, .065, .045, 0x8d6440);
}

/** Darken the flag edges at the walls and piers, and lay a broad band of
 * slate under the examination rings. This is baked once into the stones. */
export function shadeFlags(g: Geo, first: number, cx: number, z0: number, z1: number, half: number, shading?: 'exam' | 'arcade') {
  for (let i = first; i < g.pos.length; i += 3) {
    const x = Math.abs(g.pos[i]-cx), z = g.pos[i+2];
    const edge = Math.min(half-x, z-z0, z1-z);
    let shade = .43 + .57 * Math.min(1, edge / 3.3);
    if (shading === 'exam') {
      const radius = Math.hypot(x, z+65);
      const band = Math.min(1, Math.max(0, 2-Math.abs(radius-9.5)/2.5));
      g.col[i] *= 1-.64*band;
      g.col[i+1] *= 1-.44*band;
      g.col[i+2] *= 1-.21*band;
    } else if (shading === 'arcade') {
      const pier = Math.max(Math.abs(x-ARCADE_X), Math.min(Math.abs(z-ARCADE_ROWS[0]),Math.abs(z-ARCADE_ROWS[1])));
      shade *= .42 + .58*Math.min(1, Math.max(0, (pier-1)/1.55));
    }
    g.col[i] *= shade;
    g.col[i+1] *= shade;
    g.col[i+2] *= shade;
  }
}

/** Strips of madder canvas under the receiving arch, worn through to a
 * lighter warp at the centre. The runner ends at the lift apron. */
export function runner(g: Geo) {
  const raw = new Raw(g);
  const stripes = [0, .8, 1.27, 1.31, 1.39, 1.53, 1.57, 1.63];
  for (const s of [-1, 1]) {
    for (let i = 0; i < stripes.length-1; i++) {
      raw.mat([0xad4930,0x942f22,0xc98948,0x502421,0x84271e,0xdca65b,0x4b2d29][i], T.CANVAS);
      const v = (j: number, z: number) => raw.v(s*stripes[j], .042, z, 0, 1, 0, s*stripes[j], z*.72, j === 0 ? 1.25 : .9);
      const left = s > 0 ? i : i+1, right = s > 0 ? i+1 : i;
      raw.quad(v(left,62), v(left,70.8), v(right,70.8), v(right,62));
    }
    for (let i = 0; i < 12; i++) {
      g.box(.102, .008, .102, { at: [s*1.46, .048, 62.35+i*.73], rot: [0, Math.PI/4, 0], color: 0xe3b66f, layer: T.CANVAS });
    }
  }
}

/** Flush bronze sight lines and a series of engraved index marks. */
export function examFloor(g: Geo) {
  for (const r of [6, 13]) {
    inlay(g,r,.23,.045,0xe2b36a,r===6 ? 64 : 96);
    inlay(g,r+.29,.054,.045,0xbf8e50,r===6 ? 64 : 96);
  }
  for (let i=0; i<48; i++) {
    const long = i%6 === 0;
    g.at(0,0,0,TAU*i/48,()=>{
      g.box(long ? .21 : .095,.016,long ? .7 : .28,{
        at:[0,.049,long ? 12.37 : 12.59], color:long ? 0xe6ba78 : 0xbc905c, layer:T.BRASS,
      });
      if (long) g.box(.33,.016,.33,{at:[0,.049,11.65],rot:[0,Math.PI/4,0],color:0xd6ad70,layer:T.BRASS});
    });
  }
}
