import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import { G } from '../../core/g.ts';
import { Batch, M, S, curve, latheGeo, makePropMaterial, tubeGeo } from './kit.ts';
import type { Area } from './kit.ts';
import { oilLantern } from './lastwaterFixtures.ts';
import { earthenware } from './lastwaterCeramics.ts';
import { loomPanel } from './shelter.ts';

const wood = { surf: S.WOOD, color: 0x594738, color2: 0x957957, ground: null };
const blue = { surf: S.WOOD, color: 0x344956, color2: 0x53666a, ground: null };
const stone = { surf: S.RAMMED, color: 0xbb9c79, color2: 0xd1b896, ground: null };
const scoured = { ...stone, color: 0x9a7e61, color2: 0xbfa68a };
const bronze = { surf: S.METAL, color: 0x76503b, color2: 0xb38a56, ground: null };
const flax = { surf: S.WOOD, color: 0xad8c61, color2: 0xd8ba86, ground: null };
const canvas = { surf: S.CLOTH, color: 0x3b5367, ground: null, double: true };

const hall = { x: -1, z: -4.5, w: 9, depth: 7, rise: 4.4 };
type Point = [number, number, number];

function linenCord(b: Batch, points: Point[], thickness = .013, tint = flax.color): void {
  const path = tubeGeo(curve(points, 9), thickness, 4, { caps: true });
  b.add(path, null, { ...flax, color: tint, close: true });
  path.dispose();
}

/** Dark warp, sewn border, and a lighter face where a repaired strip
 * takes more sun. The original two poles keep their world positions. */
function watchBanner(A: Area, detail: Batch, x: number, yaw: number, alternate: boolean): void {
  const b = A.props, z = .2, y = A.h(x, z), h = 5.2;
  const at = (u: number, v: number): Point => [
    .064 + .747 * u + .066 * v * v * (alternate ? -1 : 1),
    h - .145 - 2.6 * v + .108 * v ** 7 * (1 - Math.abs(u - .46) * 1.28),
    .061 * Math.sin(Math.PI * u * 3.7) * v + .032 * Math.cos(v * 4.9 + u) * v,
  ];
  const edge = (u: number, v: number, sw: number, sh: number, color: number) => b.add(loomPanel(3, 8, (s, t) => {
    const [x, y, z] = at(u + sw * s, v + sh * t);
    return [x, y, z + .006];
  }), null, { ...canvas, color, sway });
  const sway = (_x: number, yy: number) => Math.max(0, Math.min(1, (h - .139 - yy) / 2.6)) ** 1.3 * .74;
  b.frame(x, y, z, yaw, () => {
    b.beam(0, -.26, -.023, .013, h + .012, 0, .083, { ...wood, round: true, t2: .054, ground: y });
    b.beam(-.117, h - .138, 0, .88, h - .123, -.009, .041, { ...wood, round: true });
    b.beam(-.024, h - .487, -.005, .259, h - .149, .006, .042, { ...wood, t2: .031 });
    b.cyl(.013, h + .01, .005, .022, .057, .144, { ...bronze, seg: 6 });
    b.add(loomPanel(6, 12, at), null, { ...canvas, color: alternate ? 0x4e606f : 0x375464, sway, shadowLevel: 1 });
    edge(.064, .022, .101, .929, 0xb99a60);
    edge(.831, .018, .102, .935, 0xc6a975);
    edge(.161, .809, .667, .073, alternate ? 0x8d7651 : 0xad955b);
    edge(.159, .916, .675, .023, 0x94744a);
    edge(.377, .162, .241, .32, 0x6e8390);
  });
  detail.frame(x, y, z, yaw, () => {
    for (const u of [.12, .42, .72]) {
      linenCord(detail, [[u,h-.073,-.017],[u+.018,h-.076,.021],[u+.014,h-.141,.045],
        [u-.006,h-.19,.023],[u-.017,h-.158,-.022]], .0125);
    }
  });
  A.post(x, y, z, h, .09);
}

function frontShade(A: Area, detail: Batch, y: number) {
  // Two original roll positions set the sag and strength of the cloth.
  const sag = .16 + A.rng() * .1;
  const fold = .066 + A.rng() * .036;
  const b = A.props;
  const at = (u: number, v: number): Point => [
    -1.7 + 3.4 * u, 2.51 - .44 * v - sag * Math.sin(v * Math.PI)
      + fold * Math.cos(u * Math.PI * 6.8) * Math.sin(v * Math.PI),
    3.56 + (2.09 - .06 * Math.abs(u - .5)) * v,
  ];
  b.frame(hall.x, y, hall.z, 0, () => {
    b.add(loomPanel(12, 7, at), null, { ...canvas, surf: S.FLY, dye: 0xada486, shadowLevel: 1 });
    b.add(loomPanel(12, 2, (u,v) => {
      const [x, y, z] = at(u, 1);
      return [x, y - v * (.098 + .018 * Math.sin(u * 17.8)), z + .015 * v];
    }), null, { ...canvas, color: 0x4a5f69, sway: .062 });
    b.beam(-1.78, 2.028, 5.6, 1.76, 2.05, 5.61, .041, { ...wood, round: true });
    b.beam(-1.78, 2.489, 3.55, 1.79, 2.497, 3.556, .043, wood);
    for (const side of [-1, 1]) {
      const x = side * 1.647;
      const footY = A.h(hall.x + x, hall.z + 5.55) - y;
      b.beam(x, footY - .153, 5.55, x + .031 * side, 2.067, 5.601, .047,
        { ...wood, round: true, t2: .036 });
      b.box(x, .329, 3.485, .17, .209, .166, { ...scoured, taper: .12 });
      b.beam(x, 2.08, 5.57, x * .759, 2.462, 3.62, .034, wood);
    }
    b.beam(1.026, 2.66, 3.484, 1.028, 2.717, 3.803, .034, { ...bronze, round: true });
    oilLantern(b, 1.028, 2.365, 3.811, .98, true);
  });
  detail.frame(hall.x, y, hall.z, 0, () => {
    for (const side of [-1, 1]) for (const x of [side * 1.65, side * 1.21]) {
      linenCord(detail, [[x,2.10,5.563],[x+.017,2.094,5.624],[x+.022,2.026,5.659],
        [x+.039,2.006,5.582],[x+.056,2.052,5.547]], .011);
    }
  });
}

function tallyStroke(b: Batch, x: number, y: number, z: number, lean: number, fresh: boolean): void {
  const nicks = [[-.013,.008],[-.019,.113],[-.011,.216],[.004,.229],[.012,.167],[.016,.079],[.012,0]];
  const colors: number[] = [];
  const col = new THREE.Color();
  const points = nicks.flatMap(([u, v], i) => {
    col.setHex(fresh ? 0xd2b286 : 0xbba884).multiplyScalar(i < 4 ? 1 : .83);
    colors.push(col.r, col.g, col.b);
    return [x + u + lean * v, y + v, z + (i < 4 ? .005 : -.001)];
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex([0,6,5, 0,5,1, 1,5,4, 1,4,2, 2,4,3]);
  g.computeVertexNormals();
  b.add(g, null, { surf: S.WOOD, ground: null, double: true, close: !fresh });
  g.dispose();
}

/** The public board hangs from four bolts, up against the closed portion
 * of the entry wall. The lower shelf is set away from the central lane. */
function tallyBoard(b: Batch, detail: Batch, y: number) {
  const x = -2.494, z = 3.505;
  b.frame(hall.x, y, hall.z, 0, () => {
    for (const px of [x - .628, x + .631]) b.box(px, .56, z -.028, .068, 1.029, .079, wood);
    for (let i = 0; i < 4; i++) {
      b.box(x + .007 * i, .871 + .151 * i, z + .033, 1.479 - i * .023, .147, .085, {
        ...wood, color: [0x7a6553, 0x716050, 0x896f58, 0x86694f][i], taper: .025, rz: .008 * (i - 1),
      });
    }
    b.box(x, .782, z + .092, 1.617, .082, .269, { ...wood, ry: -.016 });
    b.box(x - .019, 1.478, z + .075, 1.548, .066, .189, { ...blue, rz: .009, taper: .037 });
    b.box(x - .086, .96, z + .093, .957, .425, .056, { ...blue, taper: .025 });
  });
  detail.frame(hall.x, y, hall.z, 0, () => {
    const surface = z + .127;
    for (const [i, px] of [-.48, -.32, -.16].entries()) {
      tallyStroke(detail, x + px + .055, 1.018 + .009 * Math.sin(i * 1.7), surface, -.13 + i * .071, false);
    }
    for (const [px, h] of [[-.71,1.44],[.69,1.43],[.695,.86],[-.725,.87]]) {
      detail.cyl(x + px, h, z + .104, .025, .03, .030, { ...bronze, seg: 6, rx: Math.PI / 2 });
    }
    for (let i = 0; i < 3; i++) {
      detail.add(loomPanel(2, 3, (u, v) => [
        x + .205 + .083 * i + u * .094 + .013 * v * (i - 1),
        1.018 + .048 * i - v * (.126 + .012 * Math.sin(u + i)),
        z + .154 - i * .016 + .051 * v * v + .016 * Math.sin(u * Math.PI * 1.5) * v,
      ]), null, { ...canvas, color: [0xc9af82,0xad9172,0xc6af91][i], sway: .02, close: true });
    }
    detail.beam(x + .353, .876, z + .169, x + .563, .917, z + .16, .017,
      { ...bronze, round: true, t2: .006 });
  });
}

function masonryEdges(b: Batch, detail: Batch, y: number) {
  const r = mulberry32(0x7c50a3);
  b.frame(hall.x, y, hall.z, 0, () => {
    // Pilasters are bedded through the plinth and disappear into the
    // existing under-eave course. Nothing is set in the forecourt lane.
    for (const sign of [-1, 1]) {
      b.box(sign * 4.023, -.091, 3.358, .48, .314, .36, { ...stone, taper: .064 });
      b.box(sign * 4.031, .182, 3.32, .393, 3.311, .349, { ...stone, taper: .109, ao: .15 });
      b.box(sign * 4.016, 3.367, 3.294, .514, .247, .364, { ...stone, taper: .081 });
      for (let j = 0; j < 3; j++) {
        const z = 2.395 - j * 2.37;
        b.box(sign * 4.353, -.088, z, .361, .357, .495 + .061 * r(), { ...scoured, taper: .084 });
        b.box(sign * 4.329, .231, z, .273, 2.76 + .29 * (j % 2), .364,
          { ...stone, color: j === 2 ? 0xb3987d : 0xc2a483, taper: .172, ao: .16 });
      }
    }
    for (let i = 0; i < 8; i++) {
      const x = -3.78 + i * 1.067;
      b.box(x, 3.765 + .018 * r(), 3.267, .893 + .092 * r(), .137, .351, {
        ...scoured, color2: i % 3 === 1 ? 0xddc39d : 0xc2a683, taper: .047,
      });
    }
    // Closed screens stand slightly proud of the upper room's two dark openings.
    const upperX = (9 * .955 * .5) * .5 - .3;
    const upperY = 4.4;
    const uWidth = 9 * .955 * .5;
    const depth = 7 * .955, uDepth = depth * .62;
    const front = -.5 * (depth - uDepth) + .3 + uDepth / 2;
    for (const [cx, rise, w, h] of [[upperX - uWidth * .20, .95, .443, .581], [upperX + uWidth *.20, .1, .903, 1.831]]) {
      b.box(cx, upperY + rise, front + .002, w, h, .073, { ...blue, taper: .035 });
      for (const side of [-1,1]) b.box(cx + side * w * .476, upperY + rise - .017, front + .049,
        .044, h + .01, .051, wood);
      for (const [i, hh] of [.14,.37,.61,.88].entries()) {
        b.beam(cx - w * .47, upperY + rise + h * hh, front + .048, cx + w * .48, upperY + rise + h * hh + .016 * (i % 2), front + .047,
          .038, { ...wood, color: i % 2 ? 0x8b755b : 0x7d674f });
      }
    }
  });
  detail.frame(hall.x, y, hall.z, 0, () => {
    for (let i = 0; i < Math.ceil(4.4 / .3); i++) {
      const x = hall.w / 2 + .963, z = 3.1 - i * .42;
      const top = (i + 1) * (4.4 / Math.ceil(4.4 / .3));
      detail.box(x, top - .108, z + .061, .176, .102, .394, {
        ...scoured, taper: .071, rz: .023 * Math.cos(i * 1.67),
      });
    }
  });
}

/** Worn threshold slabs fade into packed sand within the shade. The
 * corresponding walk is the original ground through both awning posts. */
function entranceStone(A: Area, b: Batch) {
  const r = mulberry32(0x7b904);
  const pieces = [
    [-1.49, -.341, .83, .73], [-.55, -.354, .911, .74],
    [-1.59, .382, .64, .641], [-.867, .366, .627, .633], [-.248, .33, .602, .566],
    [-1.275, .996, .812, .625], [-.45, .957, .778, .575],
    [-1.531, 1.499, .256, .301], [-.94, 1.432, .498, .317], [-.362, 1.612, .389, .28],
  ];
  for (const [i, [x, z, w, l]] of pieces.entries()) {
    const vertices: number[] = [], indices: number[] = [];
    const rim = [[-.454,-.5],[-.5,.411],[-.341,.5],[.371,.498],[.5,.281],[.494,-.329],[.328,-.493]];
    for (const t of [0, 1]) for (const [u, v] of rim) {
      const dx = x + w * (u + .036 * r()) * (t ? .96 : 1);
      const dz = z + l * (v + .042 * r()) * (t ? .96 : 1);
      vertices.push(dx, A.h(dx, dz) + (t ? .022 - .01 * (i % 3) : -.049), dz);
    }
    const n = rim.length;
    for (let j = 0; j < n; j++) {
      const end = (j + 1) % n;
      if (j > 0 && j < n - 1) indices.push(n, n + j, n + j + 1);
      indices.push(j, end, j + n, end, end + n, j + n);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    b.add(g, null, { surf: S.STONE, ground: null, color: [0xa58d71,0x988068,0xa58b72,0x937a61][i % 4] });
    g.dispose();
  }
}

export function wardenVessels(A: Area) {
  const b = A.props;
  for (const [kind, scale, x, z, yaw, color] of [
    [3, 1.24, -5.09, -.529, 1.12, 0xa37a59],
    [1, .84, -4.478, -.382, -.565, 0xa78866],
    [0, .526, -4.08, -.491, .86, 0x907059],
    [2, .443, -3.839, -.443, -.16, 0xbc9a72],
    [2, .325, -4.268, -.151, .42, 0x92765d],
  ]) {
    for (let oldRoll = 0; oldRoll < 7; oldRoll++) A.rng();
    earthenware(b, x, A.h(x, z), z, {
      kind, scale, yaw, base: color, detail: kind === 3 || kind === 1, footing: A,
      finish: kind === 3 ? 'painted' : 'bare',
    });
  }
}

function roofSignal(b: Batch, detail: Batch, y: number): void {
  b.frame(1.2, y + 7, -6.2, .15, () => {
    const tray = latheGeo([[0,0],[.27,0],[.343,.049],[.373,.159],[.341,.208],[.284,.222],[.271,.142],[0,.128]], 12);
    b.add(tray, null, { ...bronze, color: 0x8b5f42, ao: .22 });
    tray.dispose();
    b.cyl(0, .151, 0, .264, .237, .034, { surf: S.STONE, color: 0xd76b38, glow: 2.1, seg: 10, ground: null });
    for (const x of [-.49,.48]) b.beam(x, -.07, -.136, x, .861, -.09, .062, { ...wood, round: true });
    b.beam(-.54, .839, -.102, .529, .858, -.112, .059, { ...wood, round: true });
    const horn = latheGeo([[.077,0],[.083,.113],[.091,.287],[.114,.478],[.174,.66],[.214,.757],
      [.199,.781],[.169,.736],[.133,.637],[.081,.476],[.049,.282],[.042,0]], 12);
    b.add(horn, M(-.237, .631, -.242, .214, 1.38, -.19), { ...bronze, color: 0x94764c, color2: 0xbfa170 });
    horn.dispose();
  });
  detail.frame(1.2, y + 7, -6.2, .15, () => {
    for (const x of [-.48,.474]) linenCord(detail, [[x-.071,.809,-.051],[x-.062,.865,-.139],
      [x+.013,.92,-.134],[x+.056,.883,-.065],[x+.067,.824,-.056]], .016);
  });
}

/** The fourth crew is entered after the live count at the handover. */
function fourthEntry(A: Area, parent: THREE.Object3D, y: number): void {
  const b = new Batch(0x4e5);
  const x = hall.x - 2.494, z = hall.z + 3.633;
  tallyStroke(b, x + .055, y + 1.013, z, -.043, true);
  const mark = b.build(makePropMaterial(A.dust), 'Warden’s fourth recorded crew');
  mark.castShadow = false;
  mark.visible = false;
  parent.add(mark);
  G.stage?.late.push(() => {
    const eye = G.camera.position;
    mark.visible = !!G.story?.has('warden_met') && !G.life?.opening.counting &&
      (eye.x - x) ** 2 + (eye.z - z) ** 2 < 17 ** 2;
  });
}

export function dressWardenHall(A: Area, detail: Batch, parent: THREE.Object3D, y: number): void {
  frontShade(A, detail, y);
  watchBanner(A, detail, -4.6, 0, false);
  watchBanner(A, detail, 2.6, Math.PI, true);
  masonryEdges(A.props, detail, y);
  tallyBoard(A.props, detail, y);
  entranceStone(A, A.props);
  fourthEntry(A, parent, y);
  roofSignal(A.props, detail, y);
}
