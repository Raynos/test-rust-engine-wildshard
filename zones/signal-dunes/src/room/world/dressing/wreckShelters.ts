import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Rng } from '../../core/math.ts';
import { M, S, tubeGeo } from './kit.ts';
import type { Area, Batch } from './kit.ts';
import { loomPanel } from './shelter.ts';

type Point = [number, number, number];
type Panel = (u: number, v: number) => Point;
const pi = Math.PI;
const timber = { surf: S.WOOD, color: 0x6d5033, color2: 0x9c7850, ground: null, round: true };
const cord = { surf: S.WOOD, color: 0xb49664, color2: 0xd6b581, ground: null, round: true };
const darkCord = { ...cord, color: 0x89623e, color2: 0xab8151 };
const cloth = { surf: S.CLOTH, double: true, ground: null };
const stone = { surf: S.STONE, ground: null };

/** A continuous cloth sheet with colours in the weave instead of applied paint. */
function canvas(b: Batch, at: Panel, nx: number, ny: number, reverse: boolean,
  dye: (u: number, v: number) => number, shade: (u: number, v: number) => number, sway = 0, border = false) {
  const mesh = loomPanel(nx, ny, at, reverse), uv = mesh.getAttribute('uv');
  const colors: number[] = [], c = new THREE.Color();
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    c.setHex(dye(u, v)).multiplyScalar(shade(u, v));
    colors.push(c.r, c.g, c.b);
  }
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  b.add(mesh,null,{ ...cloth, surf:border ? S.FLY : S.CLOTH, dye:0xb26d33, sway });
  mesh.dispose();
}

function ropeBetween(b: Batch, from: Point, to: Point, thick: number, sag: number) {
  const a = new THREE.Vector3(...from), z = new THREE.Vector3(...to);
  const route = Array.from({ length: 5 }, (_, i) => {
    const t = i / 4;
    const q = a.clone().lerp(z, t);
    q.y -= sag * Math.sin(pi * t);
    return q;
  });
  const mesh = tubeGeo(route, thick, 5, { caps: false });
  b.add(mesh, null, cord);
  mesh.dispose();
}

/** Coil around its load, parallel to the ridge or around a driven peg. */
function windLashing(b: Batch, a: Point, z: Point, radius: number, turns: number, seed: number) {
  const base = new THREE.Vector3(...a), tip = new THREE.Vector3(...z);
  const up = new THREE.Vector3().subVectors(tip, base).normalize();
  const right = new THREE.Vector3().crossVectors(up, new THREE.Vector3(1, 0, 0)).normalize();
  const side = new THREE.Vector3().crossVectors(up, right).normalize();
  const n = turns * 7;
  const strand = Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, angle = t * turns * pi * 2 + seed;
    const r = radius * (.97 + .06 * Math.sin(i * 3.48));
    return base.clone().lerp(tip, t).addScaledVector(right, r * Math.cos(angle)).addScaledVector(side, r * Math.sin(angle));
  });
  const mesh = tubeGeo(strand, .011, 5, { caps: false });
  b.add(mesh, null, { ...darkCord, close: true });
  mesh.dispose();
  const end = strand.at(-1)!;
  b.beam(end.x, end.y, end.z, end.x + .052, end.y - .071, end.z + .017, .009, cord);
}

function patchCloth(b: Batch, at: Panel, side: number, u0: number, v0: number, width: number, length: number, color: number, seed: number) {
  const point = (u: number, v: number): Point => {
    const uu = u0 + width * u + .011 * Math.sin(v * 10 + seed) * Math.sin(pi * v);
    const vv = v0 + length * v + .013 * Math.cos(u * 13 + seed) * Math.sin(pi * u);
    const [x, y, z] = at(uu, vv);
    return [x + side * (.014 + .007 * Math.sin(seed + 22 * u + v * 9)), y + .018, z];
  };
  canvas(b, point, 8, 6, side > 0, () => color,
    (u, v) => .89 + .13 * Math.sin(u * 11 + v * 3 + seed) ** 2 + .13 * (1 - v), .014);
  const thread = { surf: S.CLOTH, color: 0xc5aa7c, ground: null, close: true };
  for (const edge of [0, 1]) for (let i = 0; i < 8; i++) {
    const f = (i + .46) / 8;
    const a = point(f, edge), z = point(f + .042, edge === 0 ? .052 : .948);
    b.beam(a[0] + side * .005, a[1] + .005, a[2], z[0] + side * .005, z[1] + .005, z[2], .006, thread);
    const c = point(edge, f), d = point(edge === 0 ? .055 : .945, f + .047);
    b.beam(c[0] + side * .005, c[1] + .005, c[2], d[0] + side * .005, d[1] + .005, d[2], .006, thread);
  }
}

function fringe(b: Batch, at: Panel, r: Rng, side: number, n: number) {
  const pos: number[] = [], indices: number[] = [], colors: number[] = [];
  for (let i = 0; i < n; i++) {
    const [x, y, z] = at((i + .51) / n, 1);
    const w = .009 + .014 * r(), length = .032 + .078 * r(), cross = (.8 - r() * 1.34) * .051;
    const a = pos.length / 3;
    pos.push(x, y + .009, z - w, x, y + .01, z + w,
      x + side * (.016 + .039 * r()), y - length * .79, z + cross + w * .31,
      x + side * .031, y - length, z + cross - w * .31);
    indices.push(a, a + 1, a + 2, a, a + 2, a + 3);
    const c = new THREE.Color(i % 7 < 3 ? 0xbca373 : 0x90815d).multiplyScalar(.78 + .33 * r());
    for (let j = 0; j < 4; j++) colors.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  b.add(g, null, { ...cloth, sway: .11, close: true });
  g.dispose();
}

/** Opening shelters reuse the documented ground footprint, with sewn repairs and staked ropes. */
export function wreckShelter(A: Area, x: number, z: number, yaw: number, w: number, l: number, h: number, seed: number) {
  const b = A.props, y = A.h(x, z), r = mulberry32(seed);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const ground = (u: number, v: number) => A.h(x + u * c + v * s, z + v * c - u * s) - y;
  const end = l * .5, wide = w * .5;
  const ridge = (z: number) => h - .052 * (1 - (z / (end + .18)) ** 2) + .018 * Math.cos(2.3 * z + seed);
  const green = seed % 2 ? 0x6d6d4d : 0x626950;
  const canvasTone = 0xac956c;
  const panelDye = (u: number, v: number) => {
    const z = u + .011 * Math.sin(v * 5.2);
    if (z < .054 || z > .947) return 0x9a815e;
    if ((z > .18 && z < .32) || (z > .56 && z < .712)) return green;
    return canvasTone;
  };
  b.frame(x, y, z, yaw, () => {
    const shaft = Array.from({ length: 9 }, (_, i) => {
      const v = (i / 8 - .5) * (l + .56);
      return new THREE.Vector3(.017 * Math.sin(v * 2.16), ridge(v) + .024, v);
    });
    const ridgePole = tubeGeo(shaft, t => .054 - .012 * t, 7, { caps: true });
    b.add(ridgePole, null, timber);
    ridgePole.dispose();
    for (const s of [-1, 1]) {
      const z = s * (end + .08), rise = ridge(z);
      for (const side of [-1, 1]) {
        const x = wide * side * .71;
        const base = ground(x, z);
        const stalk = [new THREE.Vector3(x, base - .112, z + s * .027),
          new THREE.Vector3(.51 * x + .02 * side, (base + rise) * .48, z - .028 * side),
          new THREE.Vector3(-side * .065, rise + .11, z + s * .035)];
        const pole = tubeGeo(stalk, t => .053 - .015 * t, 6, { caps: true });
        b.add(pole, null, timber);
        pole.dispose();
      }
      windLashing(b, [0, rise + .035, z - s * .12], [.008, rise + .031, z + s * .078], .071, 5, r() * 6.28);
      const anchor: Point = [-.25 * s, ground(-.25 * s, z + s * .89) + .055, z + s * .89];
      b.beam(anchor[0], anchor[1] - .17, anchor[2], anchor[0] + .046, anchor[1] + .079, anchor[2] - .031 * s, .039, timber);
      ropeBetween(b, [0, rise + .044, z + s * .093], anchor, .009, .027);
    }

    for (const side of [-1, 1]) {
      const fly: Panel = (u, v) => {
        const g = (2 * u - 1) * (end + .087 + .029 * v);
        const bay = Math.sin(pi * v);
        const fold = .046 * Math.sin(u * 25 + v * 7 + seed) + .036 * Math.sin(3.2 * u - v * 10);
        const lx = side * (wide * v + bay * (.054 + fold) + .023 * v * Math.cos(u * 21));
        const lz = g + .045 * Math.sin(v * pi) * Math.cos(u * 8 + side);
        const bed = ground(lx, lz) + .089 + .039 * Math.cos(u * 23 + side);
        const y = ridge(lz) + .045;
        return [lx, y + (bed - y) * v - .183 * bay * (.75 + .25 * Math.sin(pi * u)) + .047 * bay * Math.cos(u * 20 + v * 8), lz];
      };
      canvas(b, fly, 28, 10, side > 0, panelDye, (u, v) => {
        const fine = Math.sin(u * 61 - v * 12 + seed) * Math.sin(u * 12 + v * 32 + side);
        const foot = Math.max(0, (v - .68) / .32);
        const dirt = foot * (.14 + .19 * Math.sin(u * 14 + .83) ** 2);
        return 1.02 - .13 * v - dirt + .095 * fine + .071 * Math.sin(u * 25 + v * 6 + side);
      }, .03);
      for (const seam of [.064, .19, .324, .56, .717, .946]) {
        canvas(b, (u, v) => {
          const [x, y, z] = fly(seam + (u - .5) * .009, v);
          return [x + side * .008, y + .009, z];
        }, 1, 10, side > 0, () => seam < .1 || seam > .9 ? 0xa38a63 : 0xd1b78b,
        (_, v) => .85 + .15 * Math.cos(v * 23 + side) ** 2, .014);
      }
      patchCloth(b, fly, side, side < 0 ? .145 : .60, .43, .226, .282, 0x907253, seed * .012 + side);
      patchCloth(b, fly, side, side < 0 ? .658 : .151, .67, .208, .271, 0x9f8864, seed * .017 - side);
      fringe(b, fly, r, side, 43);
      for (const u of [.045, .50, .945]) {
        const from = fly(u, .976);
        const px = from[0] + side * (.43 + r() * .21), pz = from[2] + .34 * (u - .5);
        const py = ground(px, pz);
        const to: Point = [px, py + .052, pz];
        b.beam(px - side * .05, py - .171, pz, px + side * .031, py + .104, pz, .035, timber);
        ropeBetween(b, from, to, .012, .034);
        windLashing(b, [px - side * .012, py + .017, pz], [px + side * .027, py + .069, pz], .031, 3, r() * 6);
      }
      const flap: Panel = (u, v) => {
        const [x, y, z] = fly(1, v);
        const tuck = 1 - .69 * Math.exp(-(((v - .60) * 6.2) ** 2));
        return [x - side * (.026 + v * wide * .42) * u * tuck,
          y - .081 * Math.sin(pi * v) * u, z + .049 + u * .061 * Math.sin(v * 5)];
      };
      canvas(b, flap, 10, 10, side < 0, () => green, (u, v) => .82 + .13 * v + .11 * Math.cos(11 * u) ** 2, .019);
      const [cx, cy, cz] = flap(.47, .62);
      b.beam(cx - side * .086, cy, cz - .021, cx + side * .139, cy + .037, cz + .014, .024, darkCord);
      b.beam(cx, cy, cz + .027, cx + side * .03, cy - .227, cz + .077, .011, cord);
    }
    const rear: Panel = (u, v) => {
      const x = wide * (2 * u - 1) * v;
      const z = -end - .10 - .11 * Math.sin(pi * u) * Math.sin(pi * v);
      const peak = ridge(z), bed = ground(x, z) + .06;
      return [x, peak + (bed - peak) * v, z];
    };
    canvas(b, rear, 14, 8, true, panelDye, (u, v) => .87 + .11 * Math.cos(u * 27 + v * 4) ** 2, .02);
    canvas(b, (u, v) => {
      const x = .998 * wide * (u - .5), z = l * .72 * (v - .51);
      const underneath = ground(x, z);
      return [x, underneath + .025 + .033 * Math.sin(pi * u) * Math.sin(pi * v), z];
    }, 10, 10, false, u => u < .15 || u > .86 ? 0x735643 : 0x936549, (u, v) => .85 + .12 * Math.cos(7 * u + 23 * v) ** 2);
    const bed = ground(0, -end * .56) + .168;
    b.beam(-wide * .46, bed, -end * .56, wide * .41, bed + .022, -end * .515, .147,
      { ...cloth, double: false, color: 0x82604e, color2: 0xb49473, round: true });
    for (const x of [-.31, .22]) b.beam(x - .042, bed, -end * .545, x + .029, bed + .012, -end * .539, .157,
      { ...darkCord, color: 0x554234 });
  });
}

/** Flattened beds and chamfered rim, with each piece retaining its own irregular strata. */
export function wreckStone(b: Batch, x: number, y: number, z: number, radius: number, high: number, scaleZ: number, seed: number,
  finish?: { color: number; ground: number; slate?: boolean }) {
  const r = mulberry32(seed), n = 9;
  const rings = [[.69, 0], [.94, .14], [1, .44], [.91, .71], [.64, 1]];
  const points: number[] = [], index: number[] = [], colors: number[] = [];
  const radial = Array.from({ length: n }, () => .80 + .31 * r());
  const lifts = Array.from({ length: n }, () => (r() - .5) * .165);
  for (const [scale, t] of rings) for (let i = 0; i < n; i++) {
    const a = i * 2 * pi / n;
    const reach = scale * radial[i] * (.95 + .10 * r()) * radius;
    points.push(reach * Math.cos(a) + t * radius * .09, (t + t * lifts[i]) * high, reach * Math.sin(a) * scaleZ);
    const color = new THREE.Color(finish?.color ?? 0xbda184).multiplyScalar(.78 + .24 * t + .12 * r());
    colors.push(color.r, color.g, color.b);
  }
  for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < n; i++) {
    const a = j * n + i, q = j * n + (i + 1) % n;
    index.push(a, a + n, q, q, a + n, q + n);
  }
  const roof = (rings.length - 1) * n;
  for (let i = 1; i + 1 < n; i++) {
    index.push(roof, roof + i + 1, roof + i);
    if (finish?.slate) index.push(0,i,i+1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const f = g.toNonIndexed(), smooth = f.getAttribute('normal').clone();
  f.computeVertexNormals();
  const edges = f.getAttribute('normal');
  const dir = new THREE.Vector3(), soft = new THREE.Vector3();
  for (let i = 0; i < edges.count; i++) {
    dir.fromBufferAttribute(edges, i);
    soft.fromBufferAttribute(smooth, i);
    dir.lerp(soft, Math.abs(dir.y) > .66 ? .57 : .34).normalize();
    edges.setXYZ(i, dir.x, dir.y, dir.z);
  }
  b.add(f, M(x, y, z, r() * 6, .135 * (r() - .5), .14 * (r() - .5)), finish ?
    { surf:finish.slate ? S.CHERT : S.STONE, ground:finish.ground, ao:finish.slate ? .41 : .25 } : stone);
  f.dispose();
  g.dispose();
}

export function wreckPennant(A: Area, x: number, z: number, foot: number, top: number, width: number, drop: number, color: number, yaw: number, border = false) {
  const b = A.props, y = A.h(x, z);
  b.frame(x, y, z, yaw, () => {
    b.beam(-.025, foot, -.020, .064, top + .13, .014, top - foot > 3 ? .055 : .022, timber);
    for (const yy of [top - .021, top - drop + .09]) {
      b.beam(.018, yy, .012, .098, yy + .009, .014, .024, darkCord);
    }
    canvas(b, (u, v) => [
      .066 + width * u * (1 - (.047 + .14 * Math.sin(pi * 3.1 * v + .23) ** 8) * u * u),
      top - drop * v + .07 * Math.sin(u * 4.4) * (1 - .27 * v) + .067 * u * Math.sin(v * 21) - .10 * u * v,
      .012 + u * .12 * Math.sin(7.7 * u + 2 * v),
    ], border ? 12 : 20, border ? 6 : 11, false, () => color, (u, v) => .77 + .18 * Math.cos(12 * v + 6 * u) ** 2
      + .12 * Math.sin(21 * v + 9 * u) * Math.sin(35 * u + v * 3) + .07 * (1 - u), .18, border);
  });
}

export function wreckFirstCairn(A: Area, x: number, z: number) {
  const b = A.props, bed = A.h(x, z);
  let height = bed - .09;
  const sizes = [[.557,.386], [.453,.285], [.358,.237], [.290,.201], [.216,.178], [.162,.139]];
  for (let i = 0; i < sizes.length; i++) {
    const [rad, high] = sizes[i];
    const dx = Math.sin(i * 6.3) * .074 + Math.cos(i * 7) * .068;
    const dz = .078 * Math.sin(i * 4.2 + 3.3);
    wreckStone(b, x + dx, height, z + dz, rad, high, .81 + i * .041, 94301 + i * 418);
    height += .947 * high;
  }
  const r = mulberry32(0x2cad71);
  for (let i = 0; i < 10; i++) {
    const a = r() * 2 * pi, d = .42 + .94 * r();
    const sx = x + Math.sin(a) * d, sz = z + Math.cos(a) * d;
    const radius = .037 + .094 * r();
    wreckStone(b, sx, A.h(sx, sz) - radius * .19, sz, radius, radius * .52, .73 + .38 * r(), 71387 + i * 33);
  }
  wreckPennant(A, x - .083, z + .029, height - bed - .23, height - bed + .903, .80, .43, 0xc7953d, -.11);
}

/** A narrow furl of road cloth keeps the saddle's skyline clear. */
export function firstSightPennant(A: Area, x: number, z: number) {
  const b = A.props, y = A.h(x,z);
  b.frame(x,y,z,-.48,() => {
    b.cyl(0,-.40,0,.074,.08,2.8,{ ...timber, seg:7, ground:y, tint:.11 });
    for (const height of [1.55,2.23]) {
      b.cyl(0,height,0,.085,.088,.052,{ ...darkCord, seg:7 });
      b.beam(-.08,height+.025,.032,.11,height+.043,.035,.024,cord);
    }
    // Both tails are stitched under the same lashing. The fork has
    // open air between its tapes instead of a board across the view.
    for (const side of [-1,1]) {
      canvas(b,(u,v) => [
        side * (.16+.058*v) + (u-.5)*(.21-.078*v),
        2.235 - (.89 - side * .11) * v + .068 * u * v ** 5,
        .04+.05*Math.sin(v*8 + u*2+side) * v + .087*v*v,
      ],8,10,false,(u,v) => {
        if (u < .12 || u > .88) return 0x533725;
        if (v > .78) return side === 1 ? 0x8f4f2b : 0xbe9c58;
        return side === 1 ? 0xccaa65 : 0xb88b46;
      },(u,v) => .84+.13*Math.sin(u*.8+v*7.8)**2,.13);
    }
  });
  A.post(x,y,z,2.4,.09);
}
