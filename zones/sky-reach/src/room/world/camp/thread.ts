/** Shared sewing kit for the travelling camps. All points are in the
 * current tent's frame, metres, doorway on the positive Z side. */
import type { Vector3 } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { vertex } from '../growth.ts';
import { brass, PI, V } from '../kitewick/craft.ts';

export const oak: Paint = { color: [0x3a2223, 0x93512d], grain: true };
export const hide: Paint = { color: [0x512028, 0x823726], finish: 20 };
export const cord: Paint = { color: [0xb37b51, 0xf6d599], ao: [.79, 1] };
export const iron: Paint = { color: [0x382435, 0x795766], kind: KIND.metal };
export const bone = 0xffe5ae;
export const ink = 0x243348;
export const honey = 0xf9b338;
export const wine = 0x78263b;
export const plain = (color: number, sway = .012): Paint => ({ color, finish: 16, sss: .32, sway });

type Surface = (u: number, v: number) => Vector3;

/** Smooth the lighting across each piece, but keep a crease where one
 * bolt meets the next. Looser areas have more give in the same wind. */
export function sew(b: MeshBuilder, cols: number, rows: number, at: Surface, dye: number,
  sway = .04, bottom = .78, openHem = false): void {
  const stride = cols + 1;
  const start = b.vertexCount;
  const points: Vector3[] = [];
  const n = V(0, 0, 0), tangent = V(0, 0, 0);
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) points.push(at(i / cols, j / rows).applyMatrix4(b.m));
  }
  for (let j = 0, t = 0; j <= rows; j++) {
    const v = j / rows;
    for (let i = 0; i <= cols; i++, t++) {
      n.subVectors(points[i < cols ? t + 1 : t], points[i ? t - 1 : t]);
      tangent.subVectors(points[j < rows ? t + stride : t], points[j ? t - stride : t]);
      n.cross(tangent).normalize();
      const wind = openHem ? v * v : Math.sin(v * PI) * Math.sin(i / cols * PI);
      const shade = (1 - (1 - bottom) * v) * (i === 0 ? .89 : i === cols ? .94 : 1);
      const p = vertex(b, points[t], n, dye, shade, KIND.plain, 1, wind * sway, 0, .42, 16);
      if (p > start + stride && i) {
        b.rawTri(p - stride - 1, p - stride, p);
        b.rawTri(p - stride - 1, p, p - 1);
      }
    }
  }
}

export function peg(b: MeshBuilder, foot: Vector3, tie: Vector3): void {
  const top = foot.clone().lerp(tie, -.057);
  top.y = .103;
  const heel = foot.clone().lerp(tie, .075);
  heel.y = -.47;
  b.pole(heel, top, .034, 5, oak, .047);
  const loop = top.clone().lerp(heel, .111);
  const mid = tie.clone().lerp(loop, .54);
  mid.y -= .041;
  b.pole(tie, mid, .015, 4, cord);
  b.pole(mid, loop, .015, 4, cord);
  const close = detail(b, 'near');
  b.pole(top, loop, .053, 6, iron);
  b.ring(.048, .014, 3, 6, cord, loop.x, loop.y, loop.z);
  b.pole(loop.clone().lerp(mid, .18), loop.clone().lerp(mid, .269), .036, 5, brass);
  close();
}

/** Two pleats are drawn back by the cord, leaving the lower ends free.
 * Both panels can meet at the ridge or hang on a hoop. */
export function curtain(b: MeshBuilder, c: MeshBuilder, side: number, dye: number,
  width: number, top: number, z: number, tie: number, left = .012): void {
  const at = (u: number, v: number) => {
    const drape = Math.sin(Math.min(1, v * .914) * PI);
    const bunch = Math.sin(Math.min(1, v * .811) * PI) ** 2;
    const taper = left + (.41 * width - left) * v + width * .467 * bunch;
    const fold = Math.sin(PI * u * 7 + .26 * v) * (.021 + .063 * (1 - bunch));
    const x = taper + (width + .082 * v - taper) * u;
    const drop = .19 * Math.sin(PI * u) * v - .061 * Math.cos(PI * u * 4) * v;
    return V(x * side, top * (1 - v) + .043 * v - drop, z + .13 * drape + fold + .02 * u);
  };
  sew(c, 18, 9, at, dye, .038, .67);
  const mid = detail(c, 'throughMid');
  for (const [u, depth, tint] of [[0, .089, bone], [.089, .11, tie]]) {
    sew(c, 2, 9, (a, v) => {
      const p = at(u + a * (depth - u), v);
      p.z += .018;
      return p;
    }, tint, .008);
  }
  mid();
  const loop = at(.29, .608);
  b.push().translate(loop.x, loop.y, loop.z + .087).rotateZ(.14 * side);
  b.box(.432, .077, .051, hide, side * .067, 0, 0);
  const close = detail(b, 'near');
  b.torus(.073, .014, 4, 10, brass, -.094 * side, .007, .025);
  b.pole(V(-.094 * side, -.068, .026), V(-.135 * side, -.198, .097), .015, 4, cord);
  b.cyl(.029, .073, .17, 8, plain(tie), -.135 * side, -.364, .097);
  b.blob(.049, .053, .048, 0, brass, -.135 * side, -.197, .097);
  close();
  b.pop();
}
