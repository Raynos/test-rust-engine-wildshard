import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, V, hemp, panel, stay } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import { brass, cedar, gold, jade, oxblood, steel } from './palette.ts';

function bedroll(b: MeshBuilder): void {
  b.box(1.37, 0.049, 1.773, {color: P.plum, finish: 16}, 0, 0.031, 0);
  b.box(1.219, 0.017, 1.643, {color: 0x336768, finish: 16}, 0, 0.059, 0);
  const thread = {color: P.sail, finish: 16};
  for (const s of SIDES) {
    b.box(0.034, 0.014, 1.632, thread, s*0.558, 0.063, 0);
    for (let i = -5; i <= 5; i++) {
      b.box(0.04, 0.011, 0.144, thread, 0.104*i, 0.062, s*0.819);
    }
  }
  b.push().translate(0.003, 0.188, 0.61).rotateZ(PI/2);
  b.cyl(0.156, 0.158, 1.244, 10, thread, 0, -0.622, 0);
  for (const s of SIDES) {
    b.cyl(0.173, 0.172, 0.069, 10, oxblood, 0, 0.378*s - 0.034, 0);
    b.cyl(0.09, 0.09, 0.08, 10, {color: P.plum, finish: 16}, 0, s*0.61 - 0.04, 0);
    b.ring(0.118, 0.014, 4, 9, {color: P.cedar, finish: 16}, 0, s*0.627, 0);
  }
  b.pop();
}

function flask(b: MeshBuilder): void {
  b.lathe([[0.093, 0], [0.121, 0.108], [0.093, 0.241], [0.047, 0.264], [0.041, 0.319]], 10, jade);
  b.ring(0.116, 0.019, 4, 10, gold, 0, 0.082, 0);
  b.cyl(0.043, 0.04, 0.084, 7, cedar, 0, 0.293, 0);
  b.torus(0.074, 0.018, 5, 9, brass, -0.103, 0.226, 0);
  b.cyl(0.084, 0.061, 0.085, 7, steel, 0.3, 0.015, 0.037);
  b.ring(0.092, 0.016, 4, 7, brass, 0.3, 0.101, 0.037);
}

/** A temporary storm shelter. Two ridge lines tie back to the broken
 * arch, and the front spar clears the worker's last step at (−2, 7). */
export function refuge(k: Kit, r: number): void {
  const b = k.b, c = k.cloth;
  const near = V(Math.cos(2.1)*(r-3.5) + Math.cos(0.9)*1.6, 2.936,
    Math.sin(2.1)*(r-3.5) - Math.sin(0.9)*1.6);
  const foot = V(-0.752, 0.091, r - 0.071);
  const mast = V(foot.x, 4.693, foot.z);
  b.pole(foot, mast, 0.163, 8, oxblood, 0.126);
  b.cyl(0.174, 0.19, 0.128, 8, gold, foot.x, 3.799, foot.z);
  b.pole(V(near.x, 1.923, near.z), near, 0.076, 7, oxblood);
  const edge = (s: number) => near.clone().add(V(4.091*s, 0.062*s + Math.sin(s*PI)*0.912, -0.563*s));
  const tie = (s: number) => V(foot.x + (s - 0.5)*3.661, 4.091, foot.z);
  b.pole(tie(0), tie(1), 0.067, 6, cedar);
  for (const t of [0, 0.5, 1]) {
    b.pole(edge(t), tie(t), 0.049, 6, oxblood);
    stay(b, edge(t), V(-2.656 + 6.44*t, 26.091, 6.12), 0.254, 0.026, hemp, 5);
    b.pole(tie(t), mast, 0.035, 6, hemp);
    b.cyl(0.079, 0.057, 0.127, 6, gold, edge(t).x, edge(t).y - 0.067, edge(t).z);
  }
  b.pole(edge(0), edge(0.5), 0.047, 6, cedar);
  b.pole(edge(1), edge(0.5), 0.047, 6, cedar);
  const seam = (u: number, t: number) => edge(u).lerp(tie(u), t)
    .add(V(0, -0.339*Math.sin(t*PI) - 0.056*Math.sin(u*PI*10), 0.057*Math.sin(u*PI*10)));
  const n = 12;
  const amber = [P.brick, P.red, P.sail, P.amber, P.amber, P.sail];
  for (let j = 0; j < n; j++) {
    const s = j/n, d = (j + 1)/n;
    for (let i = 0; i < 9; i++) {
      const t = i/9, e = (i + 1)/9;
      panel(c, seam(s, t), seam(s, e), seam(d, e), seam(d, t),
        i === 0 || i === 8 ? P.brick : amber[j % amber.length], 0.024*Math.sin(t*PI), 0.024*Math.sin(e*PI));
    }
    const hem = (u: number) => seam(u,0).add(V(0,-0.204,-0.022));
    panel(c, seam(s, 0), hem(s), hem(d), seam(d, 0), P.brick, 0, 0.056);
    panel(c, hem(s), hem(s+0.036).add(V(0,-0.124,0.037)), hem(d-0.036).add(V(0,-0.124,0.037)), hem(d), P.sail, 0.056, 0.081);
  }
  const edgeLamp = edge(0.939);
  b.pole(edgeLamp, edgeLamp.clone().add(V(0, -0.402, 0)), 0.022, 6, hemp);
  k.lantern(edgeLamp.x, edgeLamp.y - 0.611, edgeLamp.z, 1.317);
  const fine = detail(b, 'near');
  b.push().translate(-1.843, 0, 9.026).rotateY(0.114);
  bedroll(b);
  b.translate(0.933, 0.04, -0.06).rotateY(-0.391);
  flask(b);
  b.pop();
  b.push().translate(near.x + 0.016, 1.548, near.z - 0.724).rotateY(PI);
  b.box(0.264, 0.23, 0.438, steel, 0, 0, -0.223);
  b.box(0.952, 0.333, 0.097, oxblood);
  b.box(0.894, 0.267, 0.103, jade);
  b.translate(0, 0, 0.056);
  caption(b, 'SHELTER', 0.143, 0.786);
  b.pop();
  fine();
}
