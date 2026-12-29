import * as THREE from 'three';
import { clamp, lerp, smooth, vnoise } from '../core/util.ts';
import type { Game } from '../../cuts/types.ts';
import { Geo } from '../gfx/geo.ts';
import { WorldMaterial } from '../gfx/material.ts';
import { T } from '../gfx/textures.ts';
import { Raw } from './props.ts';

type Point = [number, number, number];

// Shared by the survey glass, atlas and falling dust in the Gatecrasher cut.
export const NORTH_FACE = { x: -190, y: 120, z: -319 };

// From Odell the upper joint must clear the armoury gable as the player
// turns towards North Wire. The dogleg below it shows left of the fountain
// from the south walk. Keep the lower trace through the surveyed point.
// Height, joint, depth, half-width when open, width of the pale scarp.
const BEDS = [
  [-12, 11, 28, 0, 6], [38, 8, 21, 0, 5], [62, 12, 13, 0, 6],
  [76, 4, 11, 4, 5], [82, 6, 6, 6, 6], [89, -2, 7, 8, 5],
  [98, -8, 4, 7, 8], [102, -4, 2, 9, 6], [112, -7, 3, 10, 6],
  [117, -4, -1, 9, 9], [121, 1, -1, 10, 6], [126, 5, -5, 11, 6],
  [132, 2, -5, 10, 3], [139, -6, -7, 13, 7], [145, -4, -10, 11, 10],
  [151, 6, -10, 12, 5], [156, 16, -14, 14, 11], [162, 16, -16, 12, 6],
  [169, 26, -15, 14, 9], [176, 39, -20, 14, 4], [180, 49, -25, 15, 9],
  [185, 48, -24, 14, 7], [193, 58, -27, 17, 13], [199, 63, -30, 19, 6],
] as const;

// Distance from the joint, relief, west and east crown drops, stone.
// The west shoulder runs up in a long tilted slab. The east one steps
// down in ledges, with a last tooth of hard stone above North Wire.
const RIBS = [
  [0, 0, 0, 0, 0x76695f], [9, 2, -1, 0, 0x826e61],
  [22, 0, 0, 0, 0x6b605b], [42, -6, 13, 9, 0x514945],
  [57, -10, 24, 22, 0x78685d], [66, 4, 29, 38, 0x9d8873],
  [74, 10, 33, 34, 0xa3907c], [82, 6, 38, 41, 0x736859], [89, -3, 23, 53, 0x554d46],
  [96, -13, 42, 61, 0x716458], [110, 1, 32, 56, 0x978574],
  [125, 5, 60, 83, 0x7e6957], [145, -7, 78, 94, 0x77675a],
  [164, -27, 108, 121, 0x898579],
] as const;

function headwall(stage: number) {
  // Shallow upper beds keep the incoming mail silhouetted against sky.
  // Measure all the broken edges and their shores from the same datum.
  const elevation = (y: number) => y - .39 * Math.max(0, y - NORTH_FACE.y);
  const g = new Geo(), raw = new Raw(g);
  const base = BEDS[0][0], summit = BEDS[BEDS.length - 1][0];
  // Move only the inner ribs. Once open, the same torn faces persist
  // through both repairs.
  const row = BEDS.map(([y, x, z, width, lip], i) => {
    const crown = smooth(158, summit, y);
    const gap = stage === 0 ? 0 : stage === 1 ? (2.2 + 1.6 * crown) * smooth(121, 139, y)
      : stage === 2 ? (4.2 + 6 * crown) * smooth(89, 112, y) : width;
    // Let the western ribs climb independently of the split. Following
    // its sharp turn with the whole slope would fold the rock over.
    const shoulder = .53 * Math.max(y - 139, 0) - 14;
    const flank = (s: number) => RIBS.map(([d, relief, west, east], j): Point => {
      const outer = smooth(0, 86, d);
      const drop = s < 0 ? west : east;
      const rough = vnoise(s * j * .8, i * .7, 73) - .5;
      const edge = x + s * gap;
      const lipWidth = s < 0 ? lip : 4 + 2 * Math.sin(i * 1.9);
      const spread = s > 0 ? gap * (j === 2 ? .65 : j === 3 ? .2 : 0) : 0;
      const ridge = j === 0 ? edge : j === 1 ? edge + s * lipWidth
        : lerp(s < 0 ? shoulder : x, .115 * y, outer) + s * (d + spread);
      const step = 6 * Math.sin(j * 2.7 + s) + 3 * Math.sin(i * .6 + j) + 7 * rough;
      return [
        ridge + outer * (2 * Math.sin(j * 4 + s) + 2 * rough),
        elevation(y - drop * (y - base) / (summit - base) + outer * rough),
        z + relief + (j === 1 ? 2 * Math.sin(i * 1.7 + s) : 0) + outer * step,
      ];
    });
    // Cut back into the crown as well as down. Sky appears in the slot
    // even when looking up from below the roofs.
    const notch = gap * crown;
    const throat: Point = [x - .34 * notch, elevation(y - .57 * notch), z - gap - 1.68 * notch];
    return { left: flank(-1), right: flank(1), gap, throat };
  });

  const last = row.length - 1;
  for (const side of ['left', 'right'] as const) {
    const west = side === 'left';
    const tri = (a: Point, b: Point, c: Point, k = 1) => {
      if (west) raw.flatTri(a, c, b, .038, k);
      else raw.flatTri(a, b, c, .038, k);
    };
    const face = (a: Point, b: Point, c: Point, d: Point, k = 1) => {
      if (!west) raw.flatQuad(a, b, c, d, .038, k);
      else raw.flatQuad(b, a, d, c, .038, k);
    };
    const back = ([x, y]: Point): Point => [x, y * .72, -89];
    for (let i = 1; i <= last; i++) {
      const a = row[i - 1], b = row[i], lo = a[side], hi = b[side];
      if (b.gap > 0) {
        raw.mat(west ? 0x37323a : 0x605045, T.ROCK);
        if (a.gap > 0) face(a.throat, lo[0], hi[0], b.throat, .8 + .32 * Math.cos(i * 2.2));
        else tri(lo[0], hi[0], b.throat);
      }
      for (let j = 1; j < hi.length; j++) {
        const shade = .93 + .14 * Math.sin(i * 1.7) + .08 * Math.sin(j * i + (west ? 0 : 1));
        const stone = RIBS[j - 1][4];
        if (j === 1 && b.gap > 0) {
          // Cleave down to chalk on the west. Leave fragments of the
          // weathered skin on the beds and taper to a point at the tip.
          const chalk = west ? 0xfff8ea : 0xc49f78;
          const light = west ? 2.54 : .76;
          raw.mat(chalk, T.ROCK);
          tri(lo[0], hi[1], hi[0], light * shade);
          if (a.gap && i % 3 === (west ? 2 : 1)) {
            // A spall breaks up the outer edge of the chalk.
            const cut: Point = [
              .5 * lo[0][0] + .3 * lo[1][0] + .2 * hi[1][0],
              .5 * lo[0][1] + .3 * lo[1][1] + .2 * hi[1][1],
              .5 * lo[0][2] + .3 * lo[1][2] + .2 * hi[1][2] + 1.2,
            ];
            tri(lo[0], cut, hi[1], light * .72);
            raw.mat(0xb2a089, T.ROCK);
            tri(lo[0], lo[1], cut);
            raw.mat(stone, T.ROCK);
            tri(lo[1], hi[1], cut);
          } else {
            if (!a.gap) raw.mat(stone, T.ROCK);
            tri(lo[0], lo[1], hi[1], a.gap ? light * .78 : shade);
          }
        } else {
          raw.mat(stone, T.ROCK);
          face(lo[j - 1], lo[j], hi[j], hi[j - 1], shade);
        }
      }
      const end = hi.length - 1;
      raw.mat(0x78766b, T.ROCK);
      face(lo[end], back(lo[end]), back(hi[end]), hi[end]);
    }
    // Close the crown, heel and underside. The back is buried in the
    // existing catchment even when viewed from the top of the Rock.
    const ring = (i: number) => row[i].gap ? [row[i].throat, ...row[i][side]] : row[i][side];
    const roof = ring(last), foot = ring(0);
    raw.mat(0x91916d, T.ROCK);
    for (let j = 1; j < roof.length; j++) {
      const p = roof[j - 1], q = roof[j];
      face(p, q, back(q), back(p));
    }
    raw.mat(0x817d71, T.ROCK);
    for (let j = 1; j < foot.length; j++) {
      const p = foot[j - 1], q = foot[j];
      face(back(p), back(q), q, p);
    }
    // The steeper east ledge needs a lower fan centre to avoid a fold.
    const outline = [...roof, ...row.slice(1, last).reverse().map(r => r[side].at(-1)!), ...foot.slice().reverse()];
    const hub: Point = west ? [-32, 35, -89] : [58, 13, -89];
    for (let j = 0; j < outline.length; j++) {
      const p = back(outline[j]), q = back(outline[(j + 1) % outline.length]);
      if (side === 'right') raw.flatTri(p, q, hub);
      else raw.flatTri(q, p, hub);
    }
  }

  // The first pair of oak shores gets one tie. After relief the timber
  // trestle climbs to the crown, with brass shoes keyed into both cheeks.
  const timber = { layer: T.TIMBER, color: 0xffad53, emit: .105, uvScale: .042, grad: .44 };
  const iron = { layer: T.METAL, color: 0x302729 };
  const brass = { layer: T.BRASS, color: 0xffbd68, emit: .29 };
  const tie = (y: number, x: number, z: number, span: number): Point[] => {
    g.box(span * 2 + 6, 7, 7, { ...timber, at: [x, y, z] });
    return [-1, 1].map((s): Point => {
      const u = x + s * span;
      g.box(2, 8, 8, { ...iron, at: [u - s * 7, y, z] });
      g.box(10, 15, 16, { ...iron, at: [u, y, z - 3] });
      g.box(4, 7, 20, { ...iron, at: [u, y, z - 13] });
      g.box(7, 11, 1.4, { ...brass, at: [u, y, z + 5.5] });
      g.box(8, 3, 2, { ...iron, at: [u, y, z + 6.4] });
      return [u, y, z];
    });
  };
  if (stage >= 4) {
    const jack = tie(elevation(149), 4, -2, 25);
    if (stage === 5) {
      const foot = tie(116, -4, 10, 21), top = tie(elevation(172), 30, -8, 28);
      for (const i of [0, 1]) {
        // Seat the diagonals on opposite sides of each shoe.
        g.push().translate(0, 0, i ? 2.3 : -2.3);
        g.beam(foot[i], jack[1 - i], 4.5, 4, timber);
        g.beam(jack[i], top[1 - i], 4.5, 4, timber);
        g.pop();
      }
    }
  }
  return g.build();
}

// The wall is one range nearer than the snowy peaks. The low beds sit in
// the town's mist, with air above the roofline clearing towards the crest.
function rockMaterial() {
  const mat = new WorldMaterial({ envIntensity: .55 });
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    base.call(mat, sh, r);
    sh.fragmentShader = ('#define YARD_NO_LAMP\n' + sh.fragmentShader)
      // Carry the dipping strata across ribs in world space.
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
      if (abs(vLayer - ${T.ROCK}.0) < .5) {
        vec3 p = vFogWorld;
        float strike = dot(p.xz, vec2(.9,-.44));
        vec2 warp = texture2D(uNoise, vec2(.009 * strike, .006 * p.y)).rg - .5;
        float dip = p.y + .28 * strike + 8. * warp.x;
        vec2 joint = texture2D(uNoise, vec2(.003 * strike, .018 * dip)).rg;
        float beds = smoothstep(.28,.68,joint.r + .36 * warp.y);
        float seam = smoothstep(.57,.74,joint.g + .4 * warp.x);
        diffuseColor.rgb *= (.57 + .78 * beds) * (1. - .6 * seam);
      }`)
      .replace('#include <fog_fragment>', /* glsl */ `{
        vec4 low = yardFog(vFogWorld);
        float height = smoothstep(45., 154., vFogWorld.y);
        float air = 1. - exp(-uFogX[2].z * length(vFogWorld - cameraPosition) * .68);
        vec3 sky = mix(low.rgb, uFogX[3].rgb, .7);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, sky, mix(low.a, air, height));
      }`);
  };
  mat.customProgramCacheKey = () => 'north-face';
  return mat;
}

export function buildNorthFace(game: Game, group: THREE.Group) {
  const read = () => clamp(Math.floor(game.state.flag('shift_crack')), 0, 5);
  let stage = read();
  const mesh = new THREE.Mesh(headwall(stage), rockMaterial());
  mesh.name = 'North face';
  mesh.position.set(NORTH_FACE.x, 0, NORTH_FACE.z);
  mesh.rotation.y = .46;
  group.add(mesh);
  game.addSystem({
    update() {
      const next = read();
      if (next === stage) return;
      const old = mesh.geometry;
      mesh.geometry = headwall(next);
      old.dispose();
      stage = next;
    },
  });
}
