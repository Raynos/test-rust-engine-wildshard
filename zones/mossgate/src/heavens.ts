// What stands beyond the zone at half past seven, in two pictures: the blue with the room's cloud banks, read by direction alone, and its far ranges,
// which stand 600 to 1,300 m off and so move against the zone as one walks. The arithmetic is the room's (render/sky.ts, render/cloud-bank.ts and
// the far country in world/terrainMesh.ts).
import { around, pixels, type Around, type Space } from '@engine2/sdk';
import { BufferAttribute, BufferGeometry, Mesh, MeshLambertMaterial, type Texture } from 'three';
import { AIR, DAY, UP } from '../shaders/common.ts';
import { HIGH, LOW } from '../shaders/sky.ts';
import { asIs, blend, mix, reader, screen, smooth, times, type C } from './maps.ts';
import { fbm, ridged } from './room/core/math.ts';
import { G } from './room/render/globals.ts';

const fract = (v: number): number => v - Math.floor(v), clamp = (v: number): number => Math.min(1, Math.max(0, v)), TURN = Math.PI * 2;
const hash = (x: number, y: number, z: number): number => { let p = [fract(x * .1031), fract(y * .1031), fract(z * .1031)]; const d = p[0] * (p[2] + 31.32) + p[1] * (p[1] + 31.32) + p[2] * (p[0] + 31.32); p = p.map((v) => v + d); return fract((p[0] + p[1]) * p[2]); };

export function heavens(width = 4096, height = 1024): Texture {
  const N = reader(G.uNoiseTex.value as Texture, true), sun = DAY.towards, out = new Uint8Array(width * height * 4);
  const puff = times(DAY.cloudShade, [.83, .9, 1.1]), half = blend(puff, DAY.cloudLit, .37);
  /** One row of billows that share a level foot (cloud-bank.ts). */
  const bank = (behind: C, d: readonly number[], count: number, base: number, seed: number): C => {
    const u = (Math.atan2(d[2], d[0]) / TURN + .5) * count; let h = (d[1] - base) * count / TURN;
    if (h < -.15 || h > 1.4) return behind;
    const ux = d[0] * count / TURN, uz = d[2] * count / TURN, g = N(ux * .44 + d[1] * .8, uz * .44 + seed), g0 = g[0] - .5, g1 = g[1] - .5; h += g0 * .1;
    let field = -2, top = 0; const lean = sun[0] * -d[2] + sun[2] * d[0];
    for (let i = -1; i <= 1; i++) {
      const cell = Math.floor(u) + i, k = ((cell % count) + count) % count, size = hash(k, seed, .27), off = hash(k + 3.4, seed + 3.4, .27 + 3.4), r = .13 + .39 * size, level = h - .13 * Math.sin(k * 1.7 + seed), x = u - cell - .22 - .54 * off - level * (.26 + .42 * off);
      const bulb = r - Math.hypot(x * (.79 + .18 * off), level - r * .43), shoulder = r * .66 - Math.hypot((x + r * .83) * .77, level - r * .23), tail = r * .5 - Math.hypot((x - r * 1.03) * .61, level - r * .16);
      const lift = r * .3 - Math.hypot((x + r * .31) * .86, level - r * (1.08 + .36 * off)), cap = Math.max(r * .48 - Math.hypot(x - r * .14, level - r * (.83 + .24 * off)), lift - 1);
      const shape = Math.max(bulb, shoulder, cap, tail) - (1 - smooth(.16, .66, DAY.cover + size * .67)) * .43;
      field = Math.max(field, Math.min(shape, h * 1.4 + r * .17)); top = Math.max(top, smooth(r * .3, r * 1.45, level + x * lean * .5) * smooth(-.05, .06, shape));
    }
    const line = N(ux * .93 + d[1] * 2.3, uz * .93 + seed)[2] - .5, a = smooth(-.007, .012, field + line * .096), billow = top + g1 * .47 + line * .11;
    return blend(behind, blend(blend(DAY.cloudShade, half, smooth(.12, .26, billow)), DAY.cloudLit, smooth(.42, .53, billow)), a);
  };
  const blue = (d: readonly number[]): C => {
    const h = d[1], s = d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2], sd = clamp(s);
    let c = blend(blend(DAY.horizon, DAY.horizonSun, clamp(s * .5 + .5) ** 3), DAY.zenith, Math.sqrt(clamp(h * 1.05 + .02)));
    const glow = sd ** 48 * .32 + sd ** 7 * .12; c = c.map((v, i) => v + DAY.disk[i] * glow) as C;
    c = blend(c, times(DAY.zenith, [.78, .93, 1.05]), smooth(.01, .23, h) * .72); c = times(c, blend([1, 1, 1], [.85, .91, 1.01], smooth(.01, .56, h)));
    if (h > -.02) { c = bank(c, d, 39, .046, 12.6); c = bank(c, d, 46, .107, 34.8); c = bank(c, d, 33, .151, 5.8); c = bank(c, d, 29, .264, 18.4); }
    return blend(blend(c, DAY.fog, 1 - smooth(-.1, .03, h)), blend(DAY.fog, AIR, .45), 1 - smooth(-.09, .015, h));
  };

  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const a = ((x + .5) / width - .5) * TURN, up = HIGH - (y + .5) / height * (HIGH - LOW), flat = Math.sqrt(1 - up * up), c = blue([Math.cos(a) * flat, up, Math.sin(a) * flat]);
    out.set([screen(c[0]), screen(c[1]), screen(c[2]), 255], (y * width + x) * 4);
  }
  return asIs(pixels(out, width, height, { srgb: true, wrap: 'repeat', name: 'heavens' }));
}

/**
 * The room's middle hills and its high divide, on a wall 1,000 m from the middle: there the skyline is right to half a degree wherever one stands in
 * the zone (calculated from this land; by direction alone it was 2 degrees off). Its foothills are left out, for other zones stand there.
 */
export function ranges(space: Space): Around {
  const N = reader(G.uNoiseTex.value as Texture, true), sun = DAY.towards;
  const land = (x: number, z: number): number => {
    const o = Math.hypot(Math.max(Math.abs(x) - 250, 0), Math.max(Math.abs(z) - 250, 0)), a = Math.atan2(z, x), crest = (at: number, w: number): number => Math.max(0, 1 - Math.abs(o - at) / w);
    const middle = crest(386 + 78 * Math.sin(5 * a + .8), 170), range = crest(765 + 145 * Math.sin(3 * a - .6), 305), fold = ridged(x * .0022, z * .0022, 4, 611);
    const spill = a * 13 + .98 * Math.sin(a * 7 - .5) + .62 * Math.sin(a * 4 + 1.6), ph = (spill + o * .0029 + .43 * Math.sin(spill * 2 + o * .0041)) / Math.PI, across = ph - Math.floor(ph), cut = (Math.min(across / .36, (1 - across) / .64) - .92) * (18 * middle + 42 * range);
    const erosion = (cut - smooth(.38, .94, Math.sin(a + .12)) * (18 * middle + 26 * range)) * smooth(245, 465, o);
    return mix(140, 182 + erosion + fbm(x * .003, z * .003, 4, 601) * 59 + middle * (52 + fold * 111) + range * (146 + fold * 178), smooth(120, 330, o));
  };
  const COLS = 1440, dist: number[] = []; for (let o = 130; o < 1300; o += o < 700 ? 9 : 14) dist.push(o);
  const P = new Float32Array(dist.length * COLS * 3), I: number[] = [], at = (r: number, k: number): number => r * COLS + k % COLS;
  dist.forEach((o, r) => { for (let k = 0; k < COLS; k++) {
    const a = k / COLS * TURN, c = Math.cos(a), s = Math.sin(a), R = 250 / Math.max(Math.abs(c), Math.abs(s)) + o; P.set([c * R, land(c * R, s * R) - UP, s * R], at(r, k) * 3);
    if (r) I.push(at(r - 1, k), at(r - 1, k + 1), at(r, k), at(r, k), at(r - 1, k + 1), at(r, k + 1));
  } });
  const low = blend(DAY.fog, AIR, .45), haze = blend(DAY.fog, AIR, .9);
  const paint = (x: number, y: number, z: number, n: readonly number[]): C => {
    const o = Math.max(Math.abs(x), Math.abs(z)) - 250, far = smooth(130, 690, o), wash = N((.8 * x + .6 * z) * .009, (-.6 * x + .8 * z) * .021)[1], r3 = N((x + y * .58) * .063, (z + y * .81) * .063)[1];
    const l = Math.hypot(sun[0], .34, sun[2]), face = (n[0] * sun[0] + n[1] * .34 + n[2] * sun[2]) / l;
    let wood = blend([.026, .08, .077], [.067, .164, .112], smooth(-.24, .13, face)); wood = blend(wood, [.217, .29, .108], smooth(.05, .41, face + (wash - .5) * .16));
    let off = blend([.067, .128, .258], [.125, .204, .368], smooth(-.22, -.04, face)); off = blend(off, [.205, .282, .398], smooth(.18, .38, face + (wash - .5) * .05));
    const cx = x * .0013 + n[0] * .052, cz = z * .0013 + n[2] * .052, grove = N(cx, cz)[0] * .64 + N(cx * 3.4, cz * 3.4)[1] * .26 + r3 * .1, belt = smooth(.46, .55, grove - .14 * n[1] + .095);
    wood = times(wood, blend([1.3, 1.24, .93], [.57, .78, .92], belt)); off = times(off, blend([1.13, 1.12, 1.01], [.78, .89, 1], belt));
    const sx = .82 * x - .57 * z, sz = .57 * x + .82 * z, br = N(x * .0053, z * .0053)[1], st = N(sx * .0034 + .14 * br, y * .016 + sx * .0038 - sz * .0025 + .22 * br)[0];
    off = times(off, 1 + smooth(140, 455, o) * (.12 - .3 * smooth(.44, .56, st + .28 * (br - .5) - .12 * n[1]) + .13 * smooth(.56, .69, st) * (1 - smooth(.73, .82, st))));
    return blend(times(blend(wood, off, far), DAY.sky.map((v, i) => v * .76 + DAY.sun[i] * .43)), haze, .035 + .13 * far);
  };
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  return around(space, [Object.assign(new Mesh(g, new MeshLambertMaterial()), { name: 'ranges' })], {
    name: 'the ranges', from: [0, 12, 0], radius: 1000, low: -90, high: 340, width: 4096, height: 320, smooth: 3, near: 100, reach: 2400, outline: true, land: () => true,
    // The room's own colours for this land. (From high up you see past the zone's edge, where other zones or only air stand.)
    air: (_, { at: p, way, normal: n }) => blend(low, paint(p.x, p.y + UP, p.z, [n.x, n.y, n.z]), smooth(-.09, .015, way.y)),
  });
}
