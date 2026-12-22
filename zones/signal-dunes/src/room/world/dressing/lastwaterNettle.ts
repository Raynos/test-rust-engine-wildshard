import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import { oilLantern } from './lastwaterFixtures.ts';
import { M, S, curve, latheGeo, panelGrid, tubeGeo } from './kit.ts';
import type { Area, Batch } from './kit.ts';

const cedar = { surf: S.WOOD, color: 0x6b4837, color2: 0x997653, ground: null };
const binding = { surf: S.WOOD, color: 0xb99462, color2: 0xd1af7a, ground: null };
const thread = { ...binding, close: true };
const copper = { surf: S.METAL, color: 0x81503b, color2: 0xc08c53, ground: null };
const cloth = { surf: S.CLOTH, ground: null };
const hide = 0xa9734b;
const madder = 0x875341;

type Point = [number, number, number];

function cord(b: Batch, points: Point[], steps: number, radius: number, color: number, taper = .45) {
  const mesh = tubeGeo(curve(points, steps), t => radius * (1 - taper * t), 4, { caps: true });
  b.add(mesh, null, { ...thread, color, color2: undefined });
  mesh.dispose();
}

/** Soft grain, missing corners and knife nicks come from the cut itself. The
 * far and sun silhouettes share the same edge positions as the full pelt. */
function cutHide(seed: number, width: number, height: number, fold: number): THREE.BufferGeometry {
  const r = mulberry32(seed);
  const left = [.11, .043, .013, .047, .026, .115, .148, .104, .178];
  const right = [.132, .071, .079, .019, .06, .093, .131, .082, .152];
  const bottom = [.055, .017, .041, .088, .045, .027, .067];
  const cols = [0, 1, 2, 3, 4, 5, 6], rows = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const pos: number[] = [], uv: number[] = [], colors: number[] = [];
  for (const j of rows) for (const i of cols) {
    const u = i / 6, v = j / 8;
    const x = (-.5 + left[j] + u * (1 - left[j] - right[j])) * width;
    const top = .035 * Math.cos(i * 2.3) + .045 * Math.abs(u - .42);
    const y = -height * (v + top * (1 - v) - bottom[i] * v * v);
    const z = fold * (.57 * Math.sin(u * Math.PI * 4.35 + v * 1.15) * Math.sin(v * Math.PI) +
      .34 * Math.sin(v * Math.PI) + .14 * v * Math.cos(i * 1.81));
    const t = .87 + .11 * r() + .091 * Math.sin(v * 3.6 + .76 * u);
    pos.push(x, y, z);
    uv.push(x * 1.35, y * 1.35);
    colors.push(t, t, t);
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  mesh.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  mesh.setIndex(panelGrid(7, cols, rows));
  mesh.computeVertexNormals();
  mesh.userData.panelLevels = [
    panelGrid(7, [0, 2, 4, 6], [0, 2, 4, 6, 8]),
    panelGrid(7, [0, 3, 6], [0, 4, 8]),
  ];
  return mesh;
}

function stretchedHide(b: Batch, detail: Batch, y: number, width: number, height: number, color: number, seed: number) {
  const skin = cutHide(seed, width, height, .081);
  b.add(skin, M(0, y, .065), {
    ...cloth, color, color2: 0xbc9168, double: true, shadowLevel: 1,
    sway: (_x, ly) => Math.sin(Math.PI * Math.min(1, -ly / height)) * .036,
  });
  const edge = skin.getAttribute('position');
  for (const [i, j, px, py, pz] of [
    [1, 0, -.66, y + .08, -.004], [3, 0, -.02, y + .08, -.009], [5, 0, .62, y + .08, .008],
    [0, 3, -.875, y - height * .37, .009], [6, 4, .872, y - height * .47, .012],
    [0, 7, -.867, y - height * .82, .017], [6, 6, .878, y - height * .74, .011],
  ]) {
    const k = j * 7 + i;
    const sx = edge.getX(k), sy = edge.getY(k) + y, sz = edge.getZ(k) + .065;
    detail.beam(px, py, pz, sx, sy, sz + .007, .014, { ...thread, round: true });
    detail.beam(px, py - .019, pz - .009, sx, sy, sz, .007, { ...thread, round: true, color: 0xa8784e });
    detail.cyl(sx, sy, sz - .009, .019, .023, .021, { ...copper, seg: 6, rx: Math.PI / 2, close: true });
  }
  skin.dispose();
}

function frame(b: Batch, height: number, foot: number, crossbar: number) {
  for (const side of [-1, 1]) {
    b.beam(side * (foot + .09), -.18, -.07, side * foot, height, .01, .082,
      { ...cedar, round: true, t2: .061, ground: undefined });
    b.beam(side * (foot + .08), -.18, -.31, side * (foot + .067), .58, -.022, .039,
      { ...cedar, round: true, t2: .032 });
    for (let j = 0; j < 3; j++) {
      b.cyl(side * foot, height - .141 + j * .023, .004, .055, .055, .015,
        { ...binding, seg: 6, rz: side * .063 });
    }
    b.cyl(side * foot, crossbar, .045, .021, .027, .032,
      { ...copper, seg: 7, rx: Math.PI / 2 });
  }
  b.beam(-foot - .079, height - .088, -.011, foot + .085, height - .101, .005, .059,
    { ...cedar, round: true, t2: .05 });
  b.beam(-foot, crossbar - .037, -.027, foot, crossbar + .011, .008, .044, cedar);
}

function whipSample(b: Batch, x: number, y: number, z: number, scale: number, color: number, tanger: boolean) {
  const points = Array.from({ length: 23 }, (_, i) => {
    const t = i / 22, a = .8 + t * Math.PI * 4.1;
    const radius = scale * (.221 - .074 * t + .014 * Math.sin(a * 1.35));
    return new THREE.Vector3(x + Math.sin(a) * radius, y + Math.cos(a) * radius * 1.24,
      z + t * .067 + .025 * Math.cos(a + .46));
  });
  const coil = tubeGeo(points, t => scale * (.026 - .011 * t), 5, { caps: true });
  b.add(coil, null, { ...binding, color, color2: tanger ? 0xb98264 : 0x8b6a52 });
  coil.dispose();
  const tip = points.at(-1)!;
  cord(b, [[tip.x, tip.y, tip.z], [x + .127 * scale, y - .255 * scale, z + .077],
    [x + .243 * scale, y - .43 * scale, z + .057], [x + .176 * scale, y - .49 * scale, z + .02]],
    7, .018 * scale, color, .78);
  const base = points[0];
  b.beam(base.x, base.y, base.z, base.x + scale * .164, base.y - .203 * scale, base.z + .093,
    .049 * scale, { ...cedar, color: tanger ? 0x554037 : 0x412d25, round: true });
  b.beam(base.x + scale * .146, base.y - .181 * scale, base.z + .082,
    base.x + scale * .171, base.y - .213 * scale, base.z + .098, .052 * scale, { ...copper, round: true });
}

function alley(A: Area, b: Batch, detail: Batch, y: number): void {
  const r = mulberry32(0xc49745);
  // The side of the existing six-metre tapered storehouse. Each painted
  // swatch lies on the wall; the actual sample rail sits on metal pins.
  const wall = (h: number) => 3 * (1 - .045 * ((h + .6) / 3.7));
  b.frame(-19.5, y, 1, 0, () => {
    const scrape = (base: number, height: number, color: number, shade: number) => {
      const verts: number[] = [], tint: number[] = [], ix: number[] = [];
      const pigment = new THREE.Color(color);
      const count = 18;
      for (let i = 0; i <= count; i++) {
        const x = -2.177 + i * .237;
        const bottom = base + .064 * r() - .024 * Math.cos(i * .64);
        const top = bottom + height * (.76 + .22 * r());
        for (const dy of [bottom, top]) {
          const mix = .875 + shade * r();
          verts.push(x, dy, wall(dy) + .007);
          tint.push(pigment.r * mix, pigment.g * mix, pigment.b * mix);
        }
        if (i) {
          const j = i * 2;
          ix.push(j - 2, j, j - 1, j - 1, j, j + 1);
        }
      }
      const patch = new THREE.BufferGeometry();
      patch.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      patch.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
      patch.setIndex(ix);
      patch.computeVertexNormals();
      b.add(patch, null, { surf: S.RAMMED, ground: null });
      patch.dispose();
    };
    scrape(.461, .44, 0xb89876, .27);
    scrape(.902, .085, 0xa37156, .36);
    scrape(2.44, .178, 0xcbb591, .24);
    const tiles: [number, number, number, number][] = [
      [-2.214, .745, .09, .271], [2.174, .601, .053, .419],
      [-1.513, 2.311, .138, .38], [.68, 2.337, .093, .58],
      [1.693, 2.298, .079, .32], [-.318, .43, .061, .498],
    ];
    for (const [cx, cy, h, w] of tiles) {
      const mesh = new THREE.BufferGeometry();
      const color = new THREE.Color(r() < .35 ? 0xb89571 : 0xc6ab8a);
      const positions: number[] = [], colors: number[] = [];
      for (const [u, v] of [[-.6,.09],[-.34,-.4],[.23,-.39],[.49,.03],[.26,.48],[-.41,.408],[0,.034]]) {
        const dy = cy + h * v;
        positions.push(cx + w * u, dy, wall(dy) + .009);
        const tint = .91 + r() * .15;
        colors.push(color.r * tint, color.g * tint, color.b * tint);
      }
      mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      mesh.setIndex([6,0,1, 6,1,2, 6,2,3, 6,3,4, 6,4,5, 6,5,0]);
      mesh.computeVertexNormals();
      b.add(mesh, null, { surf: S.RAMMED, ground: null });
      mesh.dispose();
    }
    const railZ = wall(1.79);
    b.box(-.43, 1.65, railZ + .03, 2.02, .18, .072, { ...cedar, color: 0x614737, rz: .016 });
    b.box(-.48, 1.825, railZ + .045, 2.24, .037, .09, { ...cedar, rz: .012 });
    for (const x of [-1.42, .532]) {
      b.cyl(x, 1.737, railZ + .061, .024, .031, .026, { ...copper, seg: 6, rx: Math.PI / 2 });
    }
  });
  detail.frame(-19.5, y, 1, 0, () => {
    const z = wall(1.79) + .091;
    const sign = wall(2.13) + .035;
    detail.box(-1.443, 1.947, sign, .548, .391, .034, {
      ...cedar, color: 0x644336, color2: 0x997057, rz: -.042, taper: .033,
    });
    cord(detail, [[-1.524,2.181,sign+.024],[-1.637,2.093,sign+.021],
      [-1.544,2.024,sign+.024],[-1.427,2.102,sign+.022],[-1.487,2.181,sign+.028],
      [-1.547,2.127,sign+.027],[-1.37,2.010,sign+.027],[-1.225,2.183,sign+.025]],
      15, .019, 0xd2b489, .32);
    const samples = [
      { x: -1.04, y: 1.61, w: .18, l: .328, c: 0x986447, roll: -.031 },
      { x: -.635, y: 1.61, w: .21, l: .416, c: 0x743d35, roll: .046 },
      { x: -.276, y: 1.62, w: .14, l: .311, c: 0xb69364, roll: .18 },
    ];
    for (const [i, sample] of samples.entries()) {
      const pelt = cutHide(0xdd54 + i, sample.w, sample.l, .024);
      detail.add(pelt, M(sample.x, sample.y, z - .014, 0, 0, sample.roll),
        { ...cloth, color: sample.c, color2: sample.c, double: true, shadowLevel: 1 });
      pelt.dispose();
      detail.beam(sample.x - .018, sample.y - .039, z - .002, sample.x + .014, 1.757, z + .011, .014,
        { ...thread, round: true });
    }
    cord(detail, [[.123,1.753,z+.016],[.058,1.574,z+.028],[.192,1.447,z+.031],
      [.386,1.522,z+.034],[.369,1.695,z+.008],[.227,1.689,z+.012],
      [.198,1.551,z+.026],[.371,1.355,z+.013],[.303,1.142,z+.035]], 23, .026, 0xd4b479, .41);
  });
}

function finishShade(A: Area, detail: Batch, y: number) {
  const x = -19.5, z = 1, yaw = -Math.PI / 2;
  A.props.frame(x, y, z, yaw, () => {
    // The hanging eye reuses the original lamp's reach from the wall.
    const b = A.props;
    b.box(1, 2.458, 2.228, .102, .171, .044, { ...copper, taper: .17 });
    b.beam(1, 2.551, 2.23, 1, 2.647, 2.507, .033, { ...copper, round: true, t2: .019 });
    oilLantern(b, 1, 2.314, 2.535, .98, true);
  });
  detail.frame(x, y, z, yaw, () => {
    for (const x0 of [-2.543, 2.588]) for (let i = 0; i < 3; i++) {
      const x = x0 + (i - 1) * .026;
      cord(detail, [[x,2.336,5.535],[x+.014,2.355,5.495],[x+.026,2.317,5.428],
        [x+.029,2.264,5.45],[x+.039,2.253,5.522],[x+.056,2.292,5.557]], 7, .011, 0xc6a776, 0);
    }
    for (let i = 0; i < 9; i++) {
      const x = -2.41 + i * .551 + .027 * Math.cos(i * 2.3);
      detail.beam(x, 2.277, 5.556, x + .026, 2.331, 5.559, .009,
        { ...thread, color: i % 3 ? 0xc9a373 : 0x9b684d, round: true });
    }
  });
}

/** The previous two racks own these exact solids and ten town RNG rolls.
 * The dry frame on the trail side remains free-standing scenery. */
export function nettleWorkshop(A: Area, detail: Batch, houseGround: number): void {
  alley(A, A.props, detail, houseGround - .15);
  finishShade(A, detail, houseGround);
  for (let i = 0; i < 10; i++) A.rng();
  const yaw = -Math.PI / 2;
  let x = -23.4, z = -2.6, y = A.h(x, z);
  A.props.frame(x, y, z, yaw, () => frame(A.props, 1.79, .882, .61));
  detail.frame(x, y, z, yaw, () => {
    whipSample(detail, -.562, 1.436, .079, .98, 0xc19768, false);
    whipSample(detail, .099, 1.388, .046, 1.04, 0x4e362d, false);
    whipSample(detail, .633, 1.437, .069, .76, madder, true);
    for (const [px, py] of [[-.55, 1.61], [.097, 1.6], [.644, 1.59]]) {
      cord(detail, [[px,1.731,-.008],[px-.04,1.695,.029],[px-.034,py+.025,.091],
        [px+.026,py+.003,.092],[px+.03,1.671,.01]], 7, .014, 0xcbaa73, 0);
    }
  });
  A.solid(x, y + .9, z, 1.0, .9, .15, yaw);
  x = -23.6; z = 4.9; y = A.h(x, z);
  A.props.frame(x, y, z, yaw + .25, () => {
    const b=A.props;
    frame(b, 1.79, .882, .522);
    // Hang the task light on the working side of the rack. The house
    // lantern reaches the bench, but not the knot brought here at dusk.
    b.beam(-.882,1.694,.009,-.882,2.044,.035,.041,{...cedar,round:true});
    b.beam(-.882,1.992,.007,-.861,2.041,.439,.031,{...copper,round:true});
    b.beam(-.882,1.83,.029,-.869,2.018,.249,.025,copper);
    for (let i=0;i<3;i++) b.cyl(-.882,1.753+i*.026,.015,.046,.045,.016,{...binding,seg:7});
    oilLantern(b,-.863,1.761,.385,.79,true);
  });
  const stretch = (x: number, z: number, angle: number, ty: number, h: number, w: number, c: number, seed: number) => {
    const y = A.h(x, z);
    A.props.frame(x, y, z, angle, () => {
      // Detail has the same frame only while writing its ties.
      detail.frame(x, y, z, angle, () => stretchedHide(A.props, detail, ty, w, h, c, seed));
    });
  };
  stretch(x, z, yaw + .25, 1.61, 1.22, 1.48, hide, 0x7612);
  A.solid(x, y + .9, z, 1.0, .9, .15, yaw + .25);
  x = -26.4; z = -3.5; y = A.h(x, z);
  A.props.frame(x, y, z, .5, () => frame(A.props, 2.24, .882, .492));
  stretch(x, z, .5, 2.062, 1.64, 1.53, 0x7a573d, 0xf49d);
}

export function nettleBench(A: Area, detail: Batch) {
  const x = -22.6, z = .2, y = A.h(x,z), yaw = -Math.PI / 2;
  const b = A.props;
  b.frame(x, y, z, yaw, () => {
    for (const ax of [-.712, .708]) for (const az of [-.218, .229]) {
      b.beam(ax + Math.sign(ax) * .05, -.171, az * 1.14, ax, .735, az, .105,
        { ...cedar, color: 0x5a3c2b, color2: 0x8d633e, t2: .109 });
    }
    b.box(0, .278, 0, 1.726, .087, .313, { ...cedar, color: 0x5f412f });
    b.box(0, .691, 0, 1.77, .122, .542, { ...cedar, color: 0x503728, taper: .024 });
    for (let i = 0; i < 4; i++) b.box(.008 * (i - 2), .798 + .003 * Math.sin(i),
      -.267 + i * .169, 1.92 - i * .011, .056, .157,
      { ...cedar, color: [0x8f6b46, 0x96734c, 0x855d3b, 0x8b643f][i], ry: -.008 * Math.cos(i) });
  });
  detail.frame(x, y, z, yaw, () => {
    // A hide pinned to the lacing board, scored at the near edge, keeps the
    // unfinished braid separate from the plain cord used for the rack.
    detail.box(.231, .853, .007, .875, .036, .577, {
      ...cedar, color: 0x856650, color2: 0xa9875e, ry: -.027, taper: .025,
    });
    const mat = cutHide(0x44c921, .91, .637, .012);
    detail.add(mat, M(.163, .89, -.302, -.5 * Math.PI, -.013), {
      ...cloth, color: 0xc18f60, color2: 0xa56742, double: true,
    });
    mat.dispose();
    for (const [px, pz] of [[-.167,-.198],[-.2,.146],[.532,-.176],[.57,.197]]) {
      detail.cyl(px, .885, pz, .018, .025, .025, { ...copper, seg: 6 });
    }
    for (const [i, color] of [0xa4634b, 0x6d4433, 0xc1915c].entries()) {
      const ax = -.132 + i * .097;
      cord(detail, [[ax,.919,-.19],[ax+.058,.921,-.03],[ax+.037,.923,.108],
        [ax+.095,.911,.281],[ax+.068,.806,.367],[ax+.087,.664-.041*i,.389]],
        8, .014, color, .43);
    }
    const cordLoop = Array.from({ length: 26 }, (_, i) => {
      const t = i / 25, a = t * Math.PI * 5;
      const d = .17 - .068 * t + .008 * Math.cos(a * 2.3);
      return new THREE.Vector3(-.663 + d * Math.sin(a), .882 + .016 * t,
        .011 + d * Math.cos(a));
    });
    const rope = tubeGeo(cordLoop, t => .022 - t * .006, 5, { caps: true });
    detail.add(rope, null, { ...binding, color: 0x7c5439, color2: 0xb48e62 });
    rope.dispose();
    // Burnishing bone, split-handled awl and their shallow peg tray.
    detail.box(.766, .855, -.095, .207, .047, .251, { ...cedar, color: 0x73513b, ry: .113 });
    detail.beam(.806, .923, -.176, .698, .923, -.034, .035,
      { ...binding, color: 0xcbb390, color2: 0xe1cfa8, round: true, t2: .017 });
    detail.beam(.824, .924, .147, .708, .925, .005, .038,
      { ...cedar, color: 0x624534, round: true, t2: .026 });
    detail.beam(.708, .925, .005, .62, .923, -.092, .013,
      { ...copper, color: 0x69615a, round: true, t2: .003 });
  });
  A.solid(x, y + .4, z, .35, .4, .95);
}

/** The eye and the brace keep their original coordinates. Re-driving the
 * taller pegged post repairs the frame without moving the practice load. */
export function nettlePracticeFrame(b: Batch, x: number, y: number, z: number) {
  b.frame(x, y, z, 0, () => {
    for (const side of [-1, 1]) {
      const foot = 1.35 * side, top = 1.19 * side;
      b.beam(foot, -.21, -.28, top, 3.53 + side * .044, -.022, .143,
        { ...cedar, round: true, t2: .109 });
      b.beam(foot - .727 * side, -.141, -.75, foot - .024 * side, 1.5, -.231, .084,
        { ...cedar, color: side < 0 ? 0x805f44 : 0x9a724c, round: true, t2: .069 });
      b.beam(foot + .065 * side, 2.27, -.173, .724 * side, 3.333, -.024, .064,
        { ...cedar, t2: .058 });
      b.box((foot + top) / 2, .012, -.245, .288, .153, .317,
        { surf: S.STONE, color: 0x998165, color2: 0xc0a98a, taper: .139, ground: null });
      b.cyl(top, 3.397, .041, .041, .046, .069, { ...cedar, color: 0x462e25, seg: 6, rx: Math.PI / 2 });
      for (let i = 0; i < 4; i++) {
        const h = 3.195 + i * .061;
        cord(b, [[top-.073,h,.03],[top-.082,h+.014,-.079],[top-.021,h+.029,-.111],
          [top+.067,h+.037,-.076],[top+.072,h+.043,.033],[top+.043,h+.047,.078]],
          8, .017, i > 1 ? 0xb38b5a : 0x9c7346, 0);
      }
    }
    b.beam(-1.52, 3.368, -.018, 1.46, 3.403, .002, .122,
      { ...cedar, color: 0x886345, t2: .109 });
    b.beam(-.096, 3.369, -.054, .079, 3.387, .053, .054,
      { ...copper, color: 0x5a4134, round: true });
    b.cyl(0, 3.375, .003, .038, .047, .102, { ...copper, seg: 7, rx: Math.PI / 2 });
    // Discoloured grip and narrow white height ticks used to set the weight.
    b.box(1.28, .926, -.167, .088, .699, .028, { ...cedar, color: 0x50392c, rz: .042 });
    for (let i = 0; i < 6; i++) {
      const ty = 1.037 + .089 * i;
      b.beam(1.242, ty, -.142, 1.282 + .012 * (i % 2), ty - .009, -.141, .011,
        { ...binding, color: 0xd5b78c });
    }
  });
}

export function nettlePracticeWeight(b: Batch) {
  const body = latheGeo([
    [0,-.401], [.123,-.381], [.208,-.339], [.257,-.22], [.241,-.009],
    [.21,.136], [.173,.22], [.122,.252], [.075,.272], [0,.278],
  ], 18);
  b.add(body, M(0, 0, .014, 0, 0, -.034, [1, 1, .90]),
    { ...cloth, color: 0x71513b, color2: 0xa5784f, ao: .21 });
  body.dispose();
  for (const y of [-.272, .025]) {
    const band = new THREE.TorusGeometry(y < 0 ? .229 : .235, .022, 5, 17);
    b.add(band, M(0, y, .016, Math.PI / 2 + .064, -.149, 0, [1, .91, 1]),
      { ...cedar, color: 0x53402f, color2: 0x74563d });
    band.dispose();
  }
  for (const x of [-.072,.066]) {
    cord(b, [[x,-.333,.12],[x*1.35,-.197,.205],[x*1.29,.031,.19],
      [x*.84,.187,.14],[x*.33,.324,.011]], 10, .023, 0xc3a16a, .15);
  }
  for (let i = 0; i < 7; i++) {
    const y = -.28 + i * .063, z = .211 - Math.max(0, y + .035) * .24;
    b.beam(-.016, y, z, .019, y + .021, z, .011, { ...binding, color: 0xb08b61 });
  }
  const eye = new THREE.TorusGeometry(.17, .031, 7, 19);
  b.add(eye, M(0, .36, .015), { ...copper, color: 0xac8650, color2: 0xe2b676 });
  eye.dispose();
}
