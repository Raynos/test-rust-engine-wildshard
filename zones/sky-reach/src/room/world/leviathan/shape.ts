/** Old Mossback in local space, with +Z towards his bow. The axes of the
 * wake and the playable garden never move with the flex in the flukes. */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../../util/noise.ts';

const PI = Math.PI;
const run = [0, .03, .1, .22, .4, .58, .74, .88, 1];
const width = [.08, 11.2, 19.55, 24.05, 25.6, 22.2, 14.1, 7.35, 3.24];
const deck = [.07, 6.5, 10.55, 13.14, 14, 12.1, 8.08, 4.64, 2.42];
const keel = [.07, 7.53, 12.66, 15, 16.1, 13.1, 8.2, 4.19, 2.24];
const spine = [-17, -17, -17.49, -18, -18.5, -18.04, -16.51, -15, -14.5];

/** C1 joins matter on a skin with such long glints. */
function section(table: number[], s: number): number {
  if (s <= .03 && table !== spine) return lerp(table[0], table[1], Math.sqrt(s / .03));
  let i = 0;
  while (i < run.length - 2 && s > run[i + 1]) i++;
  const slope = (k: number) => {
    if (k === 1 && table !== spine) return (table[1] - table[0]) / .06;
    const a = Math.max(0, k - 1), b = Math.min(k + 1, run.length - 1);
    return (table[b] - table[a]) / (run[b] - run[a]);
  };
  const h = run[i + 1] - run[i];
  const t = clamp((s - run[i]) / h, 0, 1);
  return lerp(table[i], table[i + 1], t * t * (3 - 2 * t))
    + h * t * (1 - t) * ((1 - t) * slope(i) - t * slope(i + 1));
}

function bell(x: number) { return Math.exp(-x * x); }

export function lip(s: number) {
  const front = .13 * Math.exp(-s * 30);
  return -.411 - front + .132 * Math.sin(Math.min(1, s / .205) * PI) + .058 * smoothstep(.13, .2, s);
}

/** Latitude is the signed angle from the lateral line. */
export function skinPoint(s: number, a: number, side: number) {
  const ct = Math.cos(a), st = Math.sin(a);
  const p = lip(s);
  const crease = (a - p) * 16;
  const face = smoothstep(.0002, .013, s) * (1 - smoothstep(.18, .212, s));
  const bevel = (.53 * bell((crease - .87) * 1.42) + .67 * bell((crease + 1.4) * .76)
    - .54 * bell(crease * 2.6)) * face;
  const folds = smoothstep(-.54, -.81, a) * smoothstep(.005, .046, s) * (1 - smoothstep(.36, .61, s));
  const furrow = Math.pow(.5 + .5 * Math.cos((a + PI / 2) * 47.5), 2);
  const cheek = bell((s - .127) / .051) * bell((a - .16) * 3.86);
  const offset = bevel - folds * furrow * .354 + .51 * cheek;
  const x = ct * (section(width, s) + offset);
  const y = section(spine, s) + st * (section(st > 0 ? deck : keel, s) + offset);
  return new Vector3(x * side, y, 72 - 166 * s);
}

class Hide {
  private xyz: number[] = [];
  private tags: number[] = [];
  private indices: number[] = [];

  rings(id: number, slices: number, sides: number, flip: boolean,
    point: (t: number, a: number, into: Vector3) => void) {
    const index = this.xyz.length / 3;
    const p = new Vector3();
    for (let i = 0; i <= slices; i++) {
      const t = i / slices;
      for (let j = 0; j < sides; j++) {
        const a = PI * 2 * j / sides;
        point(t, a, p);
        this.xyz.push(p.x, p.y, p.z);
        // The latitude stays continuous on both flanks and across the belly.
        this.tags.push(id, t, Math.asin(Math.sin(a)), Math.cos(a));
        if (i === slices) continue;
        const u = index + i * sides + j;
        const w = index + i * sides + (j + 1) % sides;
        if (flip) this.indices.push(u, w, u + sides, w, w + sides, u + sides);
        else this.indices.push(u, u + sides, w, w, u + sides, w + sides);
      }
    }
    // Close off both ends, even at the hair-fine ends of the veil.
    for (let j = 1; j < sides - 1; j++) {
      const end = index + slices * sides;
      if (!flip) this.indices.push(index, index + j, index + j + 1, end, end + j + 1, end + j);
      else this.indices.push(index, index + j + 1, index + j, end, end + j, end + j + 1);
    }
  }

  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.xyz), 3));
    g.setAttribute('aBody', new BufferAttribute(new Float32Array(this.tags), 4));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.boundingSphere!.radius += 14;
    return g;
  }
}

export function whaleSurface(far: boolean, fit?:(p:Vector3,latitude:number)=>void) {
  const b = new Hide();
  b.rings(0, far ? 52 : 124, far ? 36 : 128, false, (t, a, out) => {
    const s = Math.pow(t, 1.56);
    const latitude=Math.asin(Math.sin(a));
    out.copy(skinPoint(s, latitude, Math.cos(a) >= 0 ? 1 : -1));
    fit?.(out,latitude);
  });
  for (const side of [-1, 1]) {
    // A long, load-bearing leading arm. The scalloped trailing edge follows
    // a second arc and flexes more freely than the knuckles at the front.
    b.rings(1, far ? 26 : 74, far ? 12 : 32, side < 0, (t, a, p) => {
      const front = Math.cos(a);
      const trim = Math.pow(1 - t, .53);
      const rays = Math.pow(.5 + .5 * Math.cos(12 * PI * t + 1.5 * t * t), 1.5);
      const arc = Math.sin(PI * t);
      const trailing = (1 - front) * .5;
      const leadingZ = 31 - 8.8 * t + 5.7 * arc - 25 * t * t;
      const chord = (.04 + trim * (15 + 15 * arc)) * (1 + .129 * rays * trailing);
      const x = 17.2 + 43.5 * t + 2.4 * arc;
      const y = -23.9 - 5.4 * arc + 3.6 * t * t + 2.4 * arc * (1 - front * front)
        + Math.sin(a) * (.048 + trim * (3.25 - 1.39 * t) * (.88 + .12 * rays))
        - trailing * arc * (1.7 + rays * .42);
      p.set(side * x, y, leadingZ - trailing * chord);
    });
    // Smaller balancing vanes break the silhouette behind the pectorals.
    b.rings(4, far ? 14 : 33, far ? 8 : 20, side < 0, (t, a, p) => {
      const arc = Math.sin(PI * t);
      const x = 15.1 + 23.7 * t;
      const z = -17 - 24 * t + arc * 4 + Math.cos(a) * (.058 + 8.9 * (1 - t) ** .67);
      const y = -23.4 - 3.8 * arc - 1.3 * t + (1.9 * (1 - t) + .065) * Math.sin(a);
      p.set(side * x, y, z);
    });
    // Broad horizontal crescent with a small notch in the middle.
    b.rings(2, far ? 23 : 54, far ? 12 : 20, side < 0, (t, a, p) => {
      const f = Math.cos(a);
      const z = -94.3 - 8.5 * t - 10.8 * t * t + Math.sin(t * PI) * 4.5;
      const scute = Math.cos(t * PI * 11.2);
      const chord = .05 + (1 - t) ** .68 * (9.4 + 6.1 * Math.sin(PI * t));
      const tip = Math.pow(t, 2.6) * 6.5;
      const crown = (Math.sin(a) * (.04 + (1 - t) ** .66 * (2.73 - t * 1.4)));
      p.set(side * (34.4 * t - .08), -14.4 - 2.6 * Math.sin(t * PI) + tip + crown,
        z + f * chord + .69 * (1 - f) * scute * Math.sin(PI * t));
    });
    // Ribbed ears rise in the wind above the eyes, recalling the reef fans.
    for (let j = 0; j < 3; j++) {
      b.rings(5, far ? 10 : 27, far ? 6 : 12, side < 0, (t, a, p) => {
        const fold = Math.sin(t * PI);
        const height = 10 - 2.4 * j;
        p.set(side * (15.4 + 4.2 * t + 2.1 * fold + j * 1.52),
          -10 + height * t + 3.9 * fold - j * 2.35 + Math.sin(a) * (2.2 * (1 - t) + .03),
          45 + j * 1.4 - t * (17 + j * 1.6) + Math.cos(a) * (4.2 * (1 - t) + .03));
      });
    }
    // Three soft feelers stream backwards from each cheek.
    for (let j = 0; j < 3; j++) {
      const root = skinPoint(.036 + .021 * j, -.44 - .086 * j, side);
      const r = .57 - .099 * j;
      b.rings(3, far ? 14 : 48, far ? 5 : 9, side < 0, (t, a, p) => {
        const rad = r * (1 - t) ** .52 + .026 + .53 * bell((t - .939) / .045);
        const x = 2.2 * t + (31 - 4 * j) * (1 - (1 - t) ** 2.8);
        const z = -(43 + 5 * j) * t * t + (6 - j) * Math.sin(PI * t);
        const y = -(.9 + 3 * j) * t - (6.2 + j) * Math.sin(t * PI * 1.21);
        p.set(root.x + side * (x + Math.cos(a) * rad * t), root.y + y + rad * Math.sin(a),
          root.z + z + rad * Math.cos(a) * (1 - t));
      });
    }
  }
  return b.geometry();
}
