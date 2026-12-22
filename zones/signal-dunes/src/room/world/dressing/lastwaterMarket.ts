import * as THREE from 'three';
import { G } from '../../core/g.ts';
import type { Rng } from '../../core/math.ts';
import { MarketPaving } from './marketPaving.ts';
import { MarketShade } from './marketShade.ts';
import { FENN_CUP, FENN_STALL } from '../townTrades.ts';
import { Batch, latheGeo, M, makePropMaterial, S, tubeGeo } from './kit.ts';
import type { Area } from './kit.ts';
import { loomPanel } from './shelter.ts';
import { earthenware } from './lastwaterCeramics.ts';
import { waterJars } from './marketJars.ts';
import type { WaterJar } from './marketJars.ts';
import { oilLantern } from './lastwaterFixtures.ts';
import { makeServingStream } from './fennWater.ts';

type Point = [number, number, number];

const plaster = { surf: S.PLASTER, ground: null };
const stone = { surf: S.STONE, ground: null };
const wood = { surf: S.WOOD, ground: null, color: 0x795033, color2: 0x9a7148, round: true };
const hemp = { surf: S.WOOD, ground: null, color: 0xc2975f, color2: 0xe4b37a, close: true };
const bronze = { surf: S.METAL, ground: null, color: 0x815337 };
const pi = Math.PI;

const FIRES = [0xb3653a, 0xb8764c, 0x9b5237, 0xae6546];

function vesselCluster(A: Area, b: Batch, r: Rng, jars: WaterJar[], detail: boolean) {
  for (const [i, jar] of jars.entries()) {
    const { x, z, kind, scale, yaw, tilt, seat, braid } = jar;
    // Keep the same seven draws for this firing. The glaze still varies
    // by the kiln roll and the town beyond keeps its previous seed.
    r(); r();
    const finish = Math.floor(r() * FIRES.length);
    r(); r(); r(); r();
    if (detail && braid) {
      const mat = new THREE.TorusGeometry(braid, .029 * scale, 6, 18);
      b.add(mat, M(x, seat - .016 * scale, z, yaw, Math.PI / 2), { ...hemp, color: 0x634125 });
      mat.dispose();
    }
    earthenware(b, x, seat, z, {
      kind, scale, base: FIRES[finish], tilt, yaw, detail, footing: A, seat,
      finish: finish === 0 && kind !== 2 ? 'glazed' : finish === 2 ? 'bare' : 'painted',
      water: i === 5 || i === 8,
    });
  }
}

function spar(b: Batch, a: Point, e: Point, r: number, seed: number, detail: boolean) {
  if (!detail) {
    b.beam(...a, ...e, r, { ...wood, t2: r * .892 });
    return;
  }
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...e);
  const ridge = (t: number) => from.clone().lerp(to, t).add(new THREE.Vector3(
    Math.sin(seed + t * 8.1) * .023 * Math.sin(pi * t),
    Math.sin(seed + t * 3.3) * .012 * Math.sin(pi * t),
    Math.cos(seed + t * 5.1) * .013 * Math.sin(pi * t),
  ));
  const trunk = Array.from({ length: 9 }, (_, i) => ridge(i / 8));
  const radius = (t: number) => r * (.99 - .15 * t + .052 * Math.cos(seed + t * 19));
  const shaft = tubeGeo(trunk, radius, 8, { caps: true });
  b.add(shaft, null, { ...wood, color: 0x70492d, color2: 0xb18559 });
  shaft.dispose();
  for (const t of [.117, .382, .751]) {
    const root = ridge(t), tip = ridge(t + .048);
    root.x += r * .54; root.z += r * .51;
    tip.x += r * .57; tip.z += r * .53;
    b.beam(root.x, root.y, root.z, tip.x, tip.y, tip.z, .011 + .008 * Math.cos(seed + t) ** 2, {
      ...wood, color: 0x392a21, color2: 0x87644c, close: true,
    });
  }
}

function wrappedSpar(b: Batch, x: number, y: number, z: number, seed: number) {
  const turns: THREE.Vector3[] = [];
  for (let i = 0; i <= 30; i++) {
    const t = i / 30, a = t * 10 * pi + seed;
    const radius = .085 + .008 * Math.sin(t * 17 + seed);
    turns.push(new THREE.Vector3(x + radius * Math.sin(a), y + .157 * t, z + radius * Math.cos(a)));
  }
  b.add(tubeGeo(turns, .0135, 5, { caps: false }), null, hemp);
  b.beam(x + .087, y + .104, z, x + .129, y - .09, z + .056, .011,
    { ...hemp, round: true });
  b.beam(x + .026, y + .14, z - .089, x + .10, y + .086, z - .056, .025,
    { ...hemp, color: 0x976a43, round: true });
}

function fennLantern(b: Batch, x: number, roof: number, z: number, length: number, detail: boolean) {
  const y = roof - length;
  b.beam(x, roof, z, x + .021, y + .308, z, .006, { ...hemp, round: true });
  oilLantern(b, x + .021, y, z, .9, detail);
}

function counter(b: Batch, detail: boolean) {
  b.box(0, -.08, .75, 2.7, .92, .70, {
    ...plaster, color: 0x8c5136, color2: 0xab643e, tint: .1, ao: .28,
  });
  b.box(STALL_X - FENN_CUP.x, .853, .222, .94, .061, .331,
    { ...wood, color: 0x997b53, color2: 0xc3a376, ry: -.008 });
  if (!detail) {
    b.box(0, .85, .75, 2.90, .061, .817, { ...wood, color: 0xb49162 });
    return;
  }
  const courses = [[-.035, .17, .72, 0xa78661], [.132, .085, .73, 0xad8057],
    [.717, .091, .74, 0xbda279]] as const;
  for (const [y, h, d, color] of courses) {
    b.box(0, y, .75, 2.72, h, d, { ...stone, color, taper: .013 });
  }
  for (let i = 0; i < 4; i++) {
    b.box(0, .848 + .001 * i, .432 + i * .208, 2.90 - (i % 3) * .016, .062, .193,
      { ...wood, color: [0x967550, 0xb59569, 0xa0835a, 0xc0a174][i], color2: 0xbc9e73, ry: .002 * (i - 2) });
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * .441;
      const upper = .042 * Math.sin(i * 9);
      b.box(x, .22 + upper, .75 + side * .351, .429 - .018 * (i % 3), .503 - upper, .033, {
        ...plaster, color: [0x9c603e, 0x965840, 0xa06343, 0x9f613c][i % 4],
        color2: 0xaa7450, taper: .007, ry: .012 * Math.cos(i), rz: .012 * Math.sin(i * 17),
      });
    }
    const binding = (u: number, v: number): Point => [
      2.86 * (u - .5), .846 - v * (.158 + .019 * Math.cos(29 * u)),
      .75 + side * (.407 + .008 * Math.sin(u * 34) + v * .008),
    ];
    b.add(loomPanel(12, 4, binding), null,
      { surf: S.RUG, color: 0x604b36, dye: 0x43625d, ground: null, double: true });
  }
  b.add(loomPanel(6, 4, (u, v) => [1.381 + .009 * Math.sin(13 * u), .843 - v * .167, .339 + .819 * u]), null,
    { surf: S.RUG, color: 0x69543a, dye: 0x4a6b62, ground: null, double: true });
  const run = (u: number, v: number): Point => {
    const x = -.72 + .44 * (u - .5) + .012 * v;
    if (v < .26) return [x, .917 - .574 * (.26 - v), .319 - .027 * Math.cos(8 * u) * (.26 - v)];
    if (v > .78) return [x, .922 - .51 * (v - .78), 1.180 + .017 * Math.sin(12 * u) + .008 * v];
    return [x, .917 + .012 * Math.sin(14 * u), .319 + 1.658 * (v - .26)];
  };
  b.add(loomPanel(8, 12, run), null, { surf: S.RUG, color: 0xab8a5d, dye: 0x547876, ground: null, double: true });
  for (let i = 0; i < 11; i++) {
    for (const side of [0, 1]) {
      const [x, y, z] = run((i + .5) / 11, side);
      b.beam(x, y, z, x + .007 * Math.sin(i), y - .046 - .013 * Math.cos(i * 6), z + side * .005, .007, hemp);
    }
  }
}

const { x: STALL_X, z: STALL_Z } = FENN_STALL;
const DETAIL_DISTANCE = 12.4;
const VIEW_DISTANCE = 142;

function marketView(A: Area, b: Batch, r: Rng, detail: boolean, jars: WaterJar[], shade?: MarketShade) {
  const y = A.h(STALL_X, STALL_Z);
  const roofY = (u: number, v: number) =>
    2.758 - .238 * v - Math.sin(pi * v) * (.256 + .087 * Math.sin(pi * u) -
      .017 * Math.cos(u * 23 + v * 3)) - .091 * Math.sin(pi * u) * (.27 + .73 * v);
  b.frame(STALL_X, y, STALL_Z, pi, () => {
    for (const zz of [-1, 1]) {
      const top = zz < 0 ? 2.683 : 2.445;
      for (const xx of [-1, 1]) {
        const px = xx * 1.49, pz = zz * 1.19;
        spar(b, [px + xx * .05, -.22, pz], [px, top + .154, pz - zz * .04], .081,
          px * 8 + zz, detail);
        if (detail) {
          wrappedSpar(b, px, top - .051, pz - zz * .037, xx + zz * 2);
          wrappedSpar(b, px + xx * .039, .425, pz - zz * .01, -xx + zz);
        }
      }
      spar(b, [-1.83, top, zz * 1.245], [1.83, top + .004, zz * 1.245], .083, zz * 17, detail);
      if (detail) for (const sign of [-1, 1]) {
        const x = sign * 1.487, z = zz * 1.25;
        for (let i = 0; i < 3; i++) {
          const tie = x - .063 + .062 * i;
          const knot = new THREE.TorusGeometry(.093, .012, 5, 12);
          b.add(knot, M(tie, top, z, pi / 2, .034 * Math.sin(i)), hemp);
          knot.dispose();
        }
        b.beam(x + .031, top - .019, z + .071, x + .105, top - .118, z + .098, .013, hemp);
      }
    }
    for (const sign of [-1, 1]) {
      const x = sign * 1.48;
      spar(b, [x, 1.94, -1.17], [x, 2.54, -.62], .034, sign * 7, false);
      spar(b, [x, 1.84, 1.17], [x, 2.36, .67], .032, sign * -7, false);
      b.beam(x, 2.55, -1.23, x * 1.079, 2.31, -.93, .009, hemp);
      b.beam(x, 2.33, 1.23, x * 1.079, 2.13, .91, .009, hemp);
    }
    const canopy = (u: number, v: number): Point => [3.68 * (u - .5), roofY(u, v), -1.31 + 2.625 * v];
    b.add(loomPanel(detail ? 24 : 8, detail ? 16 : 4, canopy), null, {
      surf: S.FLY, color: 0x315c57, dye: 0x9d9c74, double: true, ground: null,
      sway: (px, _py, pz) => .025 + .044 * Math.abs(px) * Math.max(0, pz),
    });
    if (detail) for (const end of [0, 1]) {
      const fringe = loomPanel(24, 2, (u, v) => {
        const [px, cy, pz] = canopy(u, end);
        return [px, cy - (.078 + .016 * Math.cos(37 * u)) * v, pz + .017 * (end ? 1 : -1)];
      });
      b.add(fringe, null, { surf: S.FLY, color: 0x28584e, dye: 0xbd9d62, double: true, ground: null });
    }
    if (detail) for (let i = 0; i < 36; i++) {
      const [px, py, pz] = canopy((i + .4) / 36, 1);
      const ay = py - .069 - .014 * Math.cos(i * 1.7);
      for (const s of [-1, 1]) b.beam(px + s * .004, ay, pz + .014, px + .022 * Math.cos(i) + s * .011,
        ay - .044 - .017 * Math.sin(i + s), pz + .033 + s * .006, .0065,
        { surf: S.CLOTH, color: i % 6 > 3 ? 0xcaa56f : 0x315e54, ground: null, close: true });
    }
    for (const [px, pz, top, len] of [[-1.16, 1.26, 2.451, .44], [.94, 1.26, 2.45, .49]]) {
      fennLantern(b, px, top, pz, len, detail);
    }
    counter(b, detail);
    // The six counter pieces take the old five placement rolls per piece.
    // Keep the drinking bowl at the centre where Fenn can set her cup.
    for (let i = 0; i < 6; i++) {
      const px = -1.05 + .42 * i + (r() - .5) * .1, pz = .75 + (r() - .5) * .24;
      const kind = Math.floor(r() * 3), scale = .41 + r() * .17, angle = r() * 6;
      const serving = i === 2;
      const x = serving ? STALL_X - FENN_CUP.x : px, z = serving ? STALL_Z - FENN_CUP.z : pz;
      const form = serving || i === 3 ? 2 : kind, size = serving ? .52 : scale;
      shade?.counter(STALL_X - x, STALL_Z - z, form, size, serving);
      earthenware(b, x, FENN_CUP.surface, z, {
        kind: form, scale: size, base: FIRES[(i + 1) % FIRES.length],
        seat: serving ? FENN_CUP.surface - .001 : i === 1 ? .916 : .910,
        yaw: angle, detail, finish: i % 2 === 0 ? 'painted' : 'bare', water: serving,
      });
    }
    for (const hx of [-.48, .52]) {
      const twist = r() * .08;
      b.add(latheGeo([[0, 0], [.068, 0], [.092, .024], [.094, .056], [.082, .061], [.067, .033], [0, .02]], 10),
        M(hx, 2.085, 1.237, 0, twist), { ...bronze, tint: .14 });
      b.beam(hx, 2.45, 1.26, hx, 2.11, 1.237, .006, { ...hemp, round: true });
    }
  });
  vesselCluster(A, b, r, jars, detail);
}

export function fennMarket(A: Area, parent: THREE.Object3D) {
  const y = A.h(STALL_X, STALL_Z);
  A.solid(STALL_X, y + .45, STALL_Z - .75, 1.35, .45, .38, pi);

  // The legacy town streams continue after the same placement and tint rolls.
  // Reuse those rolls at both distances so jars never shuffle during the cut.
  const floor = new Batch();
  const jars = waterJars(new MarketPaving(A, floor));
  const shade = new MarketShade(y, jars);
  const layout: number[] = [], tints: number[] = [];
  const local = new Batch();
  local.rng = () => {
    const roll = A.props.rng();
    tints.push(roll);
    return roll;
  };
  marketView(A, local, () => {
    const roll = A.rng();
    layout.push(roll);
    return roll;
  }, true, jars, shade);

  const broad = new Batch();
  let li = 0, ti = 0;
  broad.rng = () => tints[ti++];
  marketView(A, broad, () => layout[li++], false, jars);

  const material = makePropMaterial(A.dust, shade);
  const paving = floor.build(material, 'lastwater:market-flagstones');
  paving.castShadow = false;
  const craft = local.build(material, 'lastwater:fenn-craft');
  const distant = broad.build(material, 'lastwater:fenn-distant');
  craft.userData.sunCaster = distant.userData.sunCaster = true;
  const serve = G.stage ? makeServingStream(A, parent, shade.ripple.value) : null;
  parent.add(craft, distant, paving);
  G.stage?.late.push((dt: number) => {
    const p = G.camera.position;
    const limit = DETAIL_DISTANCE + (craft.visible ? 1.2 : -1.2);
    const distance = (p.x - STALL_X) ** 2 + (p.y - y) ** 2 + (p.z - STALL_Z) ** 2;
    paving.visible = craft.visible = distance < limit ** 2;
    distant.visible = !craft.visible && distance < VIEW_DISTANCE ** 2;
    serve?.(craft.visible, dt);
  });
  distant.visible = false;
  return distant;
}
