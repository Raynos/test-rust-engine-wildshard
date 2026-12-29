import * as THREE from 'three';
import { clamp, fbm, smooth, vnoise } from '../../core/util.ts';
import type { Game } from '../../../cuts/types.ts';
import { GU, WorldMaterial } from '../../gfx/material.ts';
import { T } from '../../gfx/textures.ts';
import { HALF } from '../layout.ts';

/**
 * The far range: the alpine wall that closes the horizon on every side, as real ground.
 *
 * It stands behind the foothills of `beyond.ts`: its foot is hidden under their back slope 215 m
 * outside the playable square, its main summits are 400 to 510 m out, with a last divide 565 m out. Its back
 * falls away unseen. Because it is a mesh and not a picture, its ridges slide against the foothills
 * and against each other as the camera moves, the sun models it by the hour, and rain takes it away.
 *
 * One height function (`rangeH`), sampled on a grid that follows the square's outline and cut into
 * sectors so the view frustum drops most of it. The grid supplies aspect and shelter, the material
 * resolves the individual beds, gullies and snowfields. No shadows or collider.
 */

/** where the range's foot is, and where its mesh ends, in metres outside the square */
const D0 = 215, D1 = 610;
/** the camera has to see across the zone to the far side's summits */
const FAR = 1500;

// A few distinct skylines over the noise floor. Each summit has a long
// shoulder, a scarp and a ridge that runs towards the player. Signed run
// sets which way it leans. Keep the gap behind the north face and the
// southern crane jibs open. No repeated ring of peaks at a fixed distance.
const CRESTS = [
  // summit x,z, elevation, horizontal run to shoulder, depth of spur
  [702, -131, 342, 198, 159], [681, -85, 298, -94, 118],
  [748, 71, 198, -113, 125], [683, 208, 326, -196, 121],
  [565, 531, 404, 219, 142], [459, 624, 342, -188, 140],
  [-269, 712, 364, 155, 110], [-348, 667, 315, -143, 127],
  [-585, 494, 416, -224, 156], [-639, 391, 337, 162, 133],
  [-702, 128, 382, -211, 156], [-662, 69, 315, 135, 118],
  [-737, -89, 291, 115, 125], [-650, -400, 336, 164, 112],
  [-485, -632, 309, 115, 134], [-76, -721, 286, 160, 136],
  [188, -684, 378, -149, 144], [427, -656, 394, -216, 139],
  [515, -601, 339, 190, 119], [677, -345, 324, 188, 162],
].map(([x, z, h, run, spur]) => {
  const d = Math.hypot(x, z);
  const shoulder = .19 + .34 * vnoise(x, z, 87);
  return { x, z, h, run, spur, nx: x / d, nz: z / d, shoulder };
});

function summit(x: number, z: number, ground: number, crease: number) {
  let height = ground;
  for (const p of CRESTS) {
    const dx = x - p.x, dz = z - p.z;
    if (Math.abs(dx) > 280 || Math.abs(dz) > 280) continue;
    const v = -(dx * p.nx + dz * p.nz) / p.spur;
    const u = (dx * p.nz - dz * p.nx) / p.run - p.shoulder * v;
    // Intersect pitched planes. A hard edge along the keel catches sun on
    // one side while a second, smaller rib forks off below the snowline.
    const edge = Math.max(u, -(1.1 + 2 * p.shoulder) * u);
    const fall = Math.max(edge + .26 * Math.abs(v), .48 * edge + Math.max(v, -1.4 * v));
    if (fall > 1.3) continue;
    const rib = Math.abs(u - .5 * v - .13);
    // A secondary horn, split by a narrow col. The incisions fan down
    // the scarp rather than across it and die out on the lower slopes.
    const notch = Math.abs(u - p.shoulder + .16 * v);
    const tooth = 42 * smooth(.17, 0, notch) - 19 * smooth(.068, 0, Math.abs(notch - .13));
    const incision = Math.abs(u + .24 * v + .15 + .06 * Math.sin(7 * v));
    const peak = p.h * (1 - .62 * fall) + (crease - .55) * 110 + tooth * smooth(.6, 0, Math.abs(v))
      + (37 * smooth(.17, 0, rib) - 32 * smooth(.12, 0, incision)) * smooth(0, .45, v);
    height = Math.max(height, peak * smooth(1.3, 1, fall));
  }
  return height;
}

function yardSector(x: number, z: number) { return z <= HALF ? 0 : smooth(-84, -44, x) * smooth(158, 122, x); }
function mesaSector(x: number, z: number) { return smooth(60, 190, x) * smooth(20, 170, z); }

/** Ridged noise with a hard crease along each crest (the shared `ridged` rounds its crests off). */
function arete(x: number, z: number, oct: number, seed: number) {
  let amp = 0.5, f = 1, sum = 0, norm = 0, prev = 1;
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(vnoise(x * f, z * f, seed + i * 31) * 2 - 1);
    // detail gathers on the ridges and leaves the valley floors smooth
    sum += amp * n * prev; norm += amp;
    prev = 0.35 + 0.65 * n; amp *= 0.5; f *= 2.13;
  }
  return sum / norm;
}

/** Height of the far range at a point outside the square. */
export function rangeH(x: number, z: number): number {
  const cx = clamp(x, -HALF, HALF), cz = clamp(z, -HALF, HALF), d = Math.hypot(x - cx, z - cz);
  // warp the ground the noise is read from, so ridges bend instead of running on a grid
  const wx = x + 70 * (fbm(x * 0.0035, z * 0.0035, 2, 211) - 0.5), wz = z + 70 * (fbm(x * 0.0035 + 7.3, z * 0.0035 - 2.1, 2, 223) - 0.5);
  // broad mountains with saddles between them, then the ridges and arêtes that make each one
  const massif = smooth(0.28, 0.72, fbm(wx * 0.0019, wz * 0.0019, 2, 401));
  const crest = arete(wx * 0.0046, wz * 0.0046, 5, 433);
  // the front ridges are at full height 150 m in, so three or four ridgelines stand one behind another
  const rise = smooth(D0, D0 + 150, d), back = 1 - 0.7 * smooth(D0 + 270, D1, d);
  // the four roads leave through passes, and the range stays low behind the freight yard
  const lat = Math.abs(x) > HALF && Math.abs(z) <= HALF ? Math.abs(z) : Math.abs(z) > HALF && Math.abs(x) <= HALF ? Math.abs(x) : 1e9;
  const pass = 1 - 0.42 * smooth(170, 30, lat);
  const tall = (255 + 150 * massif) * pass * (1 - 0.5 * yardSector(x, z));
  const stone = tall * (0.35 + 0.61 * Math.pow(crest, 1.2));
  // Split the big planes along a family of faults. Their strike turns with the valley
  // and they run much further down the slope than across it.
  const strike = (69 + d * .017) / Math.max(1, Math.hypot(x, z));
  const ribs = arete(wx * strike, wz * strike, 3, 593);
  const high = summit(x + .52 * (wx - x), z + .52 * (wz - z), stone, crest);
  const cut = (ribs - .48) * 52 + (fbm(x * .036, z * .036, 2, 457) - .5) * 18;
  // Keep sky behind the story headwall. To its west, a long split
  // buttress slopes to the pass and ends in an abrupt north scarp.
  const saddle = smooth(208, 76, Math.abs(x - .58 * z)) * smooth(-454, -578, z);
  const shelf = 352 - .36 * (z + 443) - Math.max(0, -z - 447) * 6.8
    - Math.max(0, z + 330) * 2.2 - Math.abs(x + 634 - .23 * (z + 428)) * 1.8;
  const summitH = Math.max(high, shelf + 85 * (crest - .5)) * (1 - .29 * saddle);
  // An independent, lower line of spurs. Cut a trough behind it so a blue
  // saddle can show through between spurs even under a very tall summit.
  const spur = (101 + 87 * massif + 65 * crest) * pass * (1 - .57 * yardSector(x, z));
  const spine = 305 + (vnoise(x * .009, z * .009, 763) - .5) * 54;
  const front = spur * smooth(97, 0, Math.abs(d - spine)) + 12 * ribs;
  // A more distant ice divide appears only in the notches. Keep its
  // lowest points over the road passes and the gap behind North Face.
  const divide = (108 + 101 * massif + 134 * crest + 1.15 * cut
    + 86 * vnoise(x * .007, z * .007, 321))
    * (pass * .49 + .51) * (1 - .58 * saddle) * (1 - .56 * yardSector(x, z));
  return -14 + Math.max(smooth(D0, D0 + 62, d) * front,
    rise * back * (summitH + cut) * (.78 + .22 * smooth(360, 414, d)),
    smooth(509, 563, d) * smooth(D1, 579, d) * divide);
}

// Distance alone pales the range toward the sky's deep blue. The yard's ground mist lies only
// over its foot, so the summits stand clear above a hazed base. Rain thickens both.
const RANGE_HAZE = /* glsl */ `{
  vec4 yf = yardFog(vFogWorld);
  float air = 1.0 - exp(-uFogX[2].z * 1.55 * vFogDepth);
  float above = smoothstep(100., 330., vFogWorld.y);
  float fa = mix(air, max(air, yf.a), 0.3) * (1. - .25 * above);
  vec3 deep = mix(yf.rgb, uFogX[3].rgb, 0.7);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, deep, min(fa, 0.94));
}`;

export class RangeMaterial extends WorldMaterial {
  constructor() {
    super();
    const base = this.onBeforeCompile;
    this.onBeforeCompile = (sh, r) => {
      base.call(this, sh, r);
      sh.fragmentShader = ('#define YARD_NO_LAMP\n' + sh.fragmentShader).replace('#include <fog_fragment>', RANGE_HAZE);
    };
  }
  override customProgramCacheKey() { return super.customProgramCacheKey() + '|range'; }
}

/** The story headwall keeps its world material. The distant ring only needs
 * diffuse light, the existing limestone and noise textures, and its own masks. */
class AlpineMaterial extends THREE.MeshLambertMaterial {
  constructor() {
    super({ vertexColors: true });
    this.onBeforeCompile = sh => {
      sh.uniforms.uTexA = GU.uTexA; sh.uniforms.uNoise = GU.uNoise; sh.uniforms.uWet = GU.uWet;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aHorizon; varying vec4 vHorizon; varying vec2 vWUv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHorizon = aHorizon; vWUv = uv;');
      sh.fragmentShader = ('#define YARD_NO_LAMP\n' + sh.fragmentShader)
        .replace('#include <fog_fragment>', RANGE_HAZE)
        .replace('#include <common>', /* glsl */ `#include <common>
precision highp sampler2DArray;
uniform sampler2DArray uTexA; uniform sampler2D uNoise; uniform float uWet;
varying vec4 vHorizon; varying vec2 vWUv;`)
        .replace('#include <color_fragment>', /* glsl */ `
vec3 alpineTilt;
{
  vec3 wp = vFogWorld;
  vec3 n = inverseTransformDirection(vNormal, viewMatrix);
  float openSky = vColor.r;
  // Across strike in tiles and up the face in metres. Dip beds through the
  // spurs and shear the drainage channels in the opposite direction.
  vec2 wall = vec2(vWUv.x, wp.y);
  vec2 warp = texture2D(uNoise, wall * vec2(.25, .0018)).rg - .5;
  vec2 cut = texture2D(uNoise, vec2(wall.x + .23 * warp.x, wp.y * .0024)).rg;
  vec2 chips = texture2D(uNoise, vWUv * 2. + warp * .3).rg;
  float run = cut.x * .62 + cut.y * .38;
  float bed = vWUv.y + warp.y * .41 + .15 * (chips.x - .5);
  vec2 layer = texture2D(uNoise, vec2(wall.x * .25, bed)).rg;
  float ledge = smoothstep(.32, .63, layer.x * .7 + layer.y * .3);
  float crack = smoothstep(.42, .67, run + .22 * (chips.y - .5));
  float limestone = texture(uTexA, vec3(vWUv + warp * .12, ${T.ROCK}.0)).g;
  float grain = smoothstep(.38, .82, limestone * .73 + chips.y * .27);

  vec3 rock = mix(vec3(.145,.134,.131), vec3(.39,.215,.125), vColor.b);
  rock *= (.64 + .69 * ledge) * (1.45 - 1.05 * crack) * (.31 + 1.22 * grain);
  float turf = smoothstep(.32,.78,n.y + warp.x + .6 * (chips.y - .5));
  vec3 spur = mix(vec3(.016,.033,.039),vec3(.081,.096,.048),turf);
  float lower = 1. - smoothstep(128.,211.,wp.y + 58. * warp.y + 29. * (chips.x - .5));
  rock = mix(rock, spur * (.48 + grain), lower * (.56 + .44 * turf));

  // Snow stays on shelves and spills down shaded chutes in long fingers.
  float shelf = n.y + .17 * (ledge - .5) + .58 * (chips.x - .5) + .39 * (grain - .5);
  shelf += .37 * warp.y + .52 * (cut.y - .5);
  float drift = (wp.y - vColor.g * 300.) * .0038 + (run - .5) * 1.72;
  float snow = smoothstep(.65, .82, shelf + drift) * smoothstep(170., 250., wp.y + 78. * (run - .5));
  vec3 ice = mix(vec3(.33,.43,.59), vec3(.95,.975,1.), smoothstep(.25,.86,shelf));
  float depth = length(wp.xz - clamp(wp.xz, -${HALF}.0, ${HALF}.0));
  vec3 face = mix(rock, ice * (.78 + .4 * grain), snow) * openSky;
  vec3 glacier = mix(vec3(.115,.16,.24), vec3(.54,.62,.75), .42 * snow + .28 * ledge);
  face = mix(face, glacier, .74 * smoothstep(518., 554., depth));
  diffuseColor.rgb = face * mix(1.,.78,uWet);
  vec2 split = vec2((cut.x - .5) * .61 + (chips.x - .5) * .35, (layer.x - .5) * .34);
  alpineTilt = vec3(n.z * split.x, split.y, -n.x * split.x) * (1. - snow * .68);
}`)
        .replace('#include <normal_fragment_begin>', /* glsl */ `#include <normal_fragment_begin>
normal = normalize(normal + mat3(viewMatrix) * alpineTilt);`)
        .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
{
  // Large rock faces cast shade across the gullies. The four slopes are
  // measured locally along and across the ring, including sector edges.
  vec2 outDir = normalize(vFogWorld.xz - clamp(vFogWorld.xz, -${HALF}.0, ${HALF}.0));
  vec3 sun = uFogX[0].xyz;
  vec2 bearing = vec2(dot(sun.xz, vec2(outDir.y,-outDir.x)), dot(sun.xz,outDir));
  vec4 w = max(vec4(bearing,-bearing),vec4(0.));
  float slope = dot(w * w, vHorizon);
  float lit = smoothstep(slope - .12, slope + .12, sun.y * max(length(bearing),.18));
  reflectedLight.directDiffuse *= mix(.09,1.,lit);
  reflectedLight.indirectDiffuse *= 1. - .13 * dot(min(vHorizon,vec4(1.)), vec4(1.));
}`);
    };
  }
  override customProgramCacheKey() { return 'far-alpine'; }
}

export function buildRanges(game: Game): THREE.Group {
  const group = new THREE.Group();
  group.name = 'far range';
  // one column of the grid: a point on the square's outline and the way out from it
  const cols: Array<[number, number, number, number]> = [];
  const N_SIDE = 84, N_ARC = 124;
  const sides = [[-HALF, HALF, 1, 0, 0, 1], [HALF, HALF, 0, -1, 1, 0], [HALF, -HALF, -1, 0, 0, -1], [-HALF, -HALF, 0, 1, -1, 0]];
  sides.forEach(([x, z, dx, dz, nx, nz], i) => {
    for (let j = 0; j < N_SIDE; j++) { const t = j / N_SIDE * HALF * 2; cols.push([x + dx * t, z + dz * t, nx, nz]); }
    const [, , , , nx2, nz2] = sides[(i + 1) % 4], ex = x + dx * HALF * 2, ez = z + dz * HALF * 2;
    for (let k = 0; k < N_ARC; k++) { const a = k / N_ARC * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); cols.push([ex, ez, nx * c + nx2 * s, nz * c + nz2 * s]); }
  });
  // Spend samples on the silhouette. The foot is below the foothills,
  // and the back slope is only visible through saddles.
  const rows = [D0, 262, 286, 306, 326, 352, 372, 392, 407, 420,
    433, 446, 459, 472, 485, 502, 526, 565, D1];

  // Sample once, including the neighbours across sector boundaries. Using
  // this grid for normals and shelter keeps both in register with the ridges.
  const R = rows.length, count = cols.length;
  const heights = new Float32Array(count * R);
  cols.forEach(([bx, bz, nx, nz], i) => {
    rows.forEach((d, r) => { heights[i * R + r] = rangeH(bx + nx * d, bz + nz * d); });
  });
  // Break the grid's single-vertex needles into narrow shoulders.
  const raw = heights.slice();
  for (let i = 0; i < count; i++) for (let r = 1; r < R - 1; r++) {
    const k = i * R + r;
    heights[k] = .6 * raw[k] + .2 * (raw[((i + count - 1) % count) * R + r] + raw[((i + 1) % count) * R + r]);
  }
  const mat = new AlpineMaterial();
  const SECTORS = 8, per = count / SECTORS;
  let tris = 0;
  for (let s = 0; s < SECTORS; s++) {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
    const horizon: number[] = [];
    for (let j = 0; j <= per; j++) {
      const colIndex = s * per + j, i = colIndex % count;
      const [bx, bz, nx, nz] = cols[i];
      const next = (i + 1) % count, prev = (i + count - 1) % count;
      const left = cols[prev], right = cols[next];
      for (let r = 0; r < R; r++) {
        const d = rows[r], x = bx + nx * d, z = bz + nz * d, k = i * R + r, y = heights[k];
        // The last row is the hidden back slope. Keep it out of the summit normal.
        const width = Math.hypot(right[0] - left[0] + d * (right[2] - left[2]), right[1] - left[1] + d * (right[3] - left[3]));
        const lo = Math.max(0, r - 1), hi = r >= R - 2 ? r : r + 1;
        const du = (heights[next * R + r] - heights[prev * R + r]) / width;
        const dv = (heights[i * R + hi] - heights[i * R + lo]) / (rows[hi] - rows[lo]);
        const l = Math.hypot(du, 1, dv), az = (nx * du - nz * dv) / l;
        pos.push(x, y, z); nor.push((-nz * du - nx * dv) / l, 1 / l, az);
        // 64 tiles meet exactly at the last column, including the lower-frequency warp.
        uv.push(colIndex / count * 64 + .002 * d - .0027 * y, .017 * (y + .14 * x - .18 * z));
        const around = (heights[((i + count - 4) % count) * R + r] + heights[((i + 4) % count) * R + r]
          + heights[i * R + Math.max(0, r - 2)] + heights[i * R + Math.min(R - 1, r + 2)]) * .25;
        // Peak obstruction in four directions at roughly 12, 24, 48 and 96 metres.
        let forward = 0, reverse = 0, outer = 0, inner = 0;
        for (let step = 1; step <= 8; step *= 2) {
          const span = step * 2;
          forward = Math.max(forward, (heights[((i + span) % count) * R + r] - y) / (step * width));
          reverse = Math.max(reverse, (heights[((i + count - span) % count) * R + r] - y) / (step * width));
          if (r + step < R) outer = Math.max(outer, (heights[k + step] - y) / (rows[r + step] - d));
          if (r >= step) inner = Math.max(inner, (heights[k - step] - y) / (d - rows[r - step]));
        }
        horizon.push(forward, outer, reverse, inner);
        const line = 221 + 48 * fbm(x * .004, z * .004, 2, 91) + 27 * az;
        col.push(clamp(.91 + (y - around) * .025, .32, 1.42), line / 300, mesaSector(x, z));
      }
    }
    for (let j = 0; j < per; j++) for (let r = 0; r < R - 1; r++) {
      const a = j * R + r, b = a + R;
      // Follow the high edge of a spur instead of cutting it off on a fixed diagonal.
      if (pos[3 * a + 1] + pos[3 * b + 4] > pos[3 * a + 4] + pos[3 * b + 1]) idx.push(a, a + 1, b + 1, a, b + 1, b);
      else idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    tris += idx.length / 3;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aHorizon', new THREE.Float32BufferAttribute(horizon, 4));
    g.setIndex(idx);
    g.computeBoundingSphere(); g.computeBoundingBox();
    const m = new THREE.Mesh(g, mat);
    m.matrixAutoUpdate = false;
    m.intersectsFrustum = f => (f as THREE.Frustum).intersectsBox(g.boundingBox!);
    group.add(m);
  }
  group.userData.tris = tris;
  game.scene.add(group);
  if (game.camera.far < FAR) { game.camera.far = FAR; game.camera.updateProjectionMatrix(); }
  game.addSystem({ update() { group.visible = !game.interior; } });
  return group;
}
