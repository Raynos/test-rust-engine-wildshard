// The cook lights a shape that stands once point by point, and gives a copy one light for all of it, measured over its top. That is right for a
// stone in the open and wrong for one with the edge of a shadow across it. Here every copy is lit both ways, and those that would show it are welded.
import { BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, Vector3, type HemisphereLight, type Light, type Material, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { marksOf, solid, throwsShade, kind, far, TINTS, type Marks, type Space } from './author.ts';
import { ZoneError } from './errors.ts';
import { leavesOf } from './leaves.ts';

export interface ShadeOptions {
  /** Which copies to look at. All that stay where they are, if left out. */
  only?: (mesh: InstancedMesh) => boolean;
  /** Copies whose points bring the shade of their own parts and of level ground, so only what other things throw on them counts. */
  carries?: (mesh: InstancedMesh) => boolean;
  /** Another material for the welded ones, such as one that leaves out the shade the points bring. The cook lights them afresh. */
  weldedAs?: (mesh: InstancedMesh) => Material;
  /** A copy is welded if more than this share of its surface looks brighter or darker than it should. */
  share?: number;
  /** What counts as brighter or darker: this much of the light on a face that looks at the sun in the open. */
  step?: number;
}
export interface ShadeReport { /** Copies looked at, and how many of them are welded now. */ copies: number; welded: number; /** The same for each name. */ of: Record<string, { copies: number; welded: number; /** For each copy, in order, the share of its surface that would be off. */ off: number[] }> }

/** Points on a copy, rays to the sky from each, metres off the surface, and how far shade reaches. The last three are the cook's own (crates/cook/src/light.rs). */
const SPOTS = 48, RAYS = 48, LIFT = .02, SKY_REACH = 250, SUN_REACH = 2000;

/** Looks at the copies in a space once everything stands in it. Call it last, before the build ends. */
export function keepShade(space: Space, { only, carries, weldedAs, share = .12, step = .15 }: ShadeOptions = {}): ShadeReport {
  const report: ShadeReport = { copies: 0, welded: 0, of: {} };
  const bright = (c: readonly number[]): number => .2126 * c[0] + .7152 * c[1] + .0722 * c[2], glow = { up: bright(space.ambientExtra?.up ?? [0, 0, 0]), down: bright(space.ambientExtra?.down ?? [0, 0, 0]) }, lamps: { dir: Vector3; power: number }[] = [];
  if (space.sunOptions) lamps.push({ dir: new Vector3().fromArray(space.sunOptions.dir).normalize(), power: bright(space.sunOptions.color) });
  const shades = new Shades(), many: { mesh: InstancedMesh; first: number; marks: Marks }[] = [], one = new Matrix4();
  space.scene.updateMatrixWorld(true);
  const walk = (o: Object3D, above: Marks): void => {
    const marks = { ...above, ...marksOf(o) }, mesh = o as Mesh & { isInstancedMesh?: boolean };
    if (!o.visible || marks.motion) return;
    if (mesh.isMesh) {
      const materials = [mesh.material].flat() as Material[], first = shades.casters.length, copies = mesh.isInstancedMesh ? (mesh as InstancedMesh) : null;
      if (marks.shade !== false && marks.kind !== 'plant' && !materials.every((m) => m.transparent)) {
        if (copies) for (let i = 0; i < copies.count; i++) { copies.getMatrixAt(i, one); shades.add(mesh.geometry, one.clone().premultiply(mesh.matrixWorld)); } else shades.add(mesh.geometry, mesh.matrixWorld);
      }
      if (copies && copies.count && marks.kind !== 'plant' && !leavesOf(copies.geometry) && (!only || only(copies))) many.push({ mesh: copies, first: shades.casters.length > first ? first : -1, marks });
    }
    const light = o as Light & Partial<Record<'isHemisphereLight' | 'isAmbientLight' | 'isDirectionalLight', boolean>>;
    if (light.isHemisphereLight || light.isAmbientLight) { glow.up += bright(light.color.toArray()) * light.intensity; glow.down += bright((light.isAmbientLight ? light.color : (o as HemisphereLight).groundColor).toArray()) * light.intensity; }
    if (light.isDirectionalLight && space.sunOptions === undefined) { const target = (o as unknown as { target: Object3D }).target; target.updateWorldMatrix(true, false); lamps.push({ dir: new Vector3().setFromMatrixPosition(o.matrixWorld).sub(new Vector3().setFromMatrixPosition(target.matrixWorld)).normalize(), power: bright(light.color.toArray()) * light.intensity }); }
    for (const c of o.children) walk(c, marks);
  };
  walk(space.scene, {}); shades.close();
  const brightest = lamps.sort((a, b) => b.power - a.power)[0], sun = brightest?.dir, power = brightest?.power ?? 0, ambient = (y: number): number => glow.down + (glow.up - glow.down) * (y * .5 + .5), full = power + ambient(sun ? sun.y : 1);
  if (!(full > 0)) return report;

  const sky = Array.from({ length: RAYS }, (_, i) => { const y = 1 - (i + .5) * 2 / RAYS, r = Math.sqrt(1 - y * y); return new Vector3(r * Math.cos(i * 2.399963), y, r * Math.sin(i * 2.399963)); });
  const open = (p: Vector3, n: Vector3, but: number, above = false): number => { let all = 0, seen = 0; for (const d of sky) { const w = d.dot(n); if (w > .05 && !(above && d.y < .1)) { all += w; if (!shades.blocked(p, d, SKY_REACH, but)) seen += w; } } return all ? seen / all : 1; };
  const p = new Vector3(), n = new Vector3(), up = new Vector3(0, 1, 0), turn = new Matrix4();
  for (const { mesh, first, marks } of many) {
    const name = mesh.name || mesh.geometry.name || 'copies', told = (report.of[name] ??= { copies: 0, welded: 0, off: [] }), all = spread(mesh.geometry), alone = !!carries?.(mesh), weld: number[] = [];
    mesh.geometry.computeBoundingBox(); const { min, max } = mesh.geometry.boundingBox!;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, one); one.premultiply(mesh.matrixWorld); turn.copy(one).invert().transpose(); if (Math.abs(one.determinant()) < 1e-12) continue;
      // What the cook will give the copy: five spots just over the top of its box (crates/cook/src/cook.rs, place()).
      let lit = 0, sees = 0;
      for (const [x, z] of [[0, 0], [.5, 0], [-.5, 0], [0, .5], [0, -.5]]) {
        p.set((min.x + max.x) / 2 + x * (max.x - min.x) / 2, max.y, (min.z + max.z) / 2 + z * (max.z - min.z) / 2).applyMatrix4(one); p.y += .1 + LIFT;
        if (sun && !shades.blocked(p, sun, SUN_REACH, -1)) lit += .2; sees += open(p, up, -1) / 5;
      }
      const but = alone && first >= 0 ? first + i : -1, own = first >= 0 ? first + i : -1; let off = 0;
      // What stands in the ground or in a wall is seen by nobody.
      const spots = all.filter((s) => { n.copy(s.n).transformDirection(turn); return !shades.inside(p.copy(s.p).applyMatrix4(one).addScaledVector(n, LIFT), own); });
      for (const s of spots) {
        n.copy(s.n).transformDirection(turn); p.copy(s.p).applyMatrix4(one).addScaledVector(n, LIFT);
        const faces = sun ? Math.max(0, n.dot(sun)) : 0, sunny = sun && faces > 0 && !shades.blocked(p, sun, SUN_REACH, but) ? 1 : 0;
        if (Math.abs((sunny - lit) * faces * power + (open(p, n, but, alone) - sees) * ambient(n.y)) > step * full) off++;
      }
      const part = spots.length ? off / spots.length : 0; report.copies++; told.copies++; told.off.push(part); if (part > share) weld.push(i);
    }
    if (weld.length) { apart(mesh, weld, marks, weldedAs?.(mesh) ?? mesh.material); report.welded += weld.length; told.welded += weld.length; }
  }
  return report;
}

/** Takes some copies out of a mesh and stands them beside it as one shape, tints and all. */
function apart(mesh: InstancedMesh, gone: readonly number[], marks: Marks, material: Material | Material[]): void {
  const who = mesh.name || 'copies', own = TINTS.get(mesh), tint = new Color(), one = new Matrix4(), out = new Set(gone);
  const shapes = gone.map((i) => {
    mesh.getMatrixAt(i, one); const g = mesh.geometry.clone(), n = g.getAttribute('position').count; g.morphAttributes = {};
    const plain = new BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) { const v = new Float32Array(n * a.itemSize); for (let j = 0; j < n; j++) for (let c = 0; c < a.itemSize; c++) v[j * a.itemSize + c] = a.getComponent(j, c); plain.setAttribute(k, new BufferAttribute(v, a.itemSize)); }
    plain.setIndex(g.index ? [...g.index.array] : [...Array(n).keys()]); plain.applyMatrix4(one);
    if (one.determinant() < 0) { const I = plain.index!; for (let t = 0; t < I.count; t += 3) { const b = I.getX(t + 1); I.setX(t + 1, I.getX(t + 2)); I.setX(t + 2, b); } }
    if (own || mesh.instanceColor) {
      if (own) tint.setRGB(own[i * 4], own[i * 4 + 1], own[i * 4 + 2]); else mesh.getColorAt(i, tint);
      const a = own ? own[i * 4 + 3] : 1, was = plain.getAttribute('color'), v = new Float32Array(n * 4);
      for (let j = 0; j < n; j++) v.set([(was ? was.getX(j) : 1) * tint.r, (was ? was.getY(j) : 1) * tint.g, (was ? was.getZ(j) : 1) * tint.b, (was && was.itemSize === 4 ? was.getW(j) : 1) * a], j * 4);
      plain.setAttribute('color', new BufferAttribute(v, 4));
    }
    return plain;
  });
  const whole = mergeGeometries(shapes); if (!whole) throw new ZoneError(who, 'its copies could not be joined into one shape', 'keep them as copies: leave them out with `only`');
  whole.name = `${mesh.geometry.name || who} welded`; const welded = new Mesh(whole, material); welded.name = `${who} welded`; welded.matrix.copy(mesh.matrix); welded.matrix.decompose(welded.position, welded.quaternion, welded.scale);
  if (marks.kind) kind(welded, marks.kind); if (marks.far) far(welded, marks.far, marks.leaving); if (marks.solid) solid(welded, marks.solid); if (marks.shade === false) throwsShade(welded, false);
  mesh.parent!.add(welded);
  let k = 0; for (let i = 0; i < mesh.count; i++) { if (out.has(i)) continue; if (k !== i) { mesh.getMatrixAt(i, one); mesh.setMatrixAt(k, one); if (mesh.instanceColor) { mesh.getColorAt(i, tint); mesh.setColorAt(k, tint); } own?.copyWithin(k * 4, i * 4, i * 4 + 4); } k++; }
  mesh.count = k; if (!k) mesh.removeFromParent();
}

/** Points spread over a shape by its area, the same ones each time, with the way their faces look. */
function spread(g: BufferGeometry): { p: Vector3; n: Vector3 }[] {
  const P = g.getAttribute('position'), I = g.index?.array, m = I ? I.length : P.count, at = (i: number): Vector3 => new Vector3().fromBufferAttribute(P, I ? I[i] : i), sums = new Float64Array(m / 3); let all = 0;
  for (let t = 0; t < m; t += 3) { const a = at(t); sums[t / 3] = all += at(t + 1).sub(a).cross(at(t + 2).sub(a)).length() / 2; }
  const out: { p: Vector3; n: Vector3 }[] = []; if (!(all > 0)) return out;
  for (let k = 0, t = 0; k < SPOTS; k++) {
    while (t < sums.length - 1 && sums[t] < (k + .5) / SPOTS * all) t++;
    const a = at(t * 3), b = at(t * 3 + 1).sub(a), c = at(t * 3 + 2).sub(a); let u = (k * .754877666) % 1, v = (k * .569840291) % 1; if (u + v > 1) { u = 1 - u; v = 1 - v; }
    out.push({ n: b.clone().cross(c).normalize(), p: a.addScaledVector(b, u).addScaledVector(c, v) });
  }
  return out;
}

// ---- What throws shade: a tree of boxes over the things, and one over the triangles of each shape. ----

interface Tree { box: Float32Array; next: Int32Array; from: Int32Array; many: Int32Array; order: Uint32Array }
function tree(n: number, low: Float32Array, high: Float32Array): Tree {
  const order = Uint32Array.from({ length: n }, (_, i) => i), box: number[] = [], next: number[] = [], from: number[] = [], many: number[] = [];
  const build = (a: number, b: number): void => {
    const id = next.push(-1) - 1, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], cl = [Infinity, Infinity, Infinity], ch = [-Infinity, -Infinity, -Infinity]; from.push(a); many.push(b - a);
    for (let i = a; i < b; i++) for (let k = 0; k < 3; k++) { const l = low[order[i] * 3 + k], h = high[order[i] * 3 + k], c = l + h; if (l < lo[k]) lo[k] = l; if (h > hi[k]) hi[k] = h; if (c < cl[k]) cl[k] = c; if (c > ch[k]) ch[k] = c; }
    box.push(...lo, ...hi); if (b - a <= 4) return;
    const wide = [0, 1, 2].map((k) => ch[k] - cl[k]), k = wide.indexOf(Math.max(...wide)), cut = (cl[k] + ch[k]) / 2; let i = a, j = b - 1;
    while (i <= j) { const o = order[i]; if (low[o * 3 + k] + high[o * 3 + k] < cut) i++; else { order[i] = order[j]; order[j--] = o; } }
    if (i === a || i === b) i = (a + b) >> 1;
    build(a, i); next[id] = next.length; build(i, b);
  };
  if (n) build(0, n);
  return { box: Float32Array.from(box), next: Int32Array.from(next), from: Int32Array.from(from), many: Int32Array.from(many), order };
}
/** Asks `hit` about everything whose box the ray meets, until one says yes. */
function meets(t: Tree, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, reach: number, stack: Int32Array, hit: (i: number) => boolean): boolean {
  if (!t.next.length) return false;
  const B = t.box, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let top = 0; stack[top++] = 0;
  while (top) {
    const q = stack[--top], b = q * 6, x0 = (B[b] - ox) * ix, x1 = (B[b + 3] - ox) * ix, y0 = (B[b + 1] - oy) * iy, y1 = (B[b + 4] - oy) * iy, z0 = (B[b + 2] - oz) * iz, z1 = (B[b + 5] - oz) * iz;
    if (Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0) > Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), reach)) continue;
    if (t.next[q] >= 0) { stack[top++] = t.next[q]; stack[top++] = q + 1; continue; }
    for (let i = t.from[q], e = i + t.many[q]; i < e; i++) if (hit(t.order[i])) return true;
  }
  return false;
}
/** Where a ray meets a triangle, and whether it is the back that it meets. */
function cross(T: Float32Array, v: number, x: number, y: number, z: number, dx: number, dy: number, dz: number): { far: number; back: boolean } | null {
  const ax = T[v + 3] - T[v], ay = T[v + 4] - T[v + 1], az = T[v + 5] - T[v + 2], bx = T[v + 6] - T[v], by = T[v + 7] - T[v + 1], bz = T[v + 8] - T[v + 2];
  const px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz; if (Math.abs(det) < 1e-14) return null;
  const sx = x - T[v], sy = y - T[v + 1], sz = z - T[v + 2], u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) return null;
  const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax, w = (dx * qx + dy * qy + dz * qz) / det; if (w < 0 || u + w > 1) return null;
  const far = (bx * qx + by * qy + bz * qz) / det; return far > 1e-4 ? { far, back: det < 0 } : null;
}
interface Shape { at: Float32Array; tree: Tree; low: number[]; high: number[] }
class Shades {
  readonly casters: { shape: Shape; back: number[] }[] = [];
  private readonly shapes = new Map<BufferGeometry, Shape>(); private readonly low: number[] = []; private readonly high: number[] = [];
  private top!: Tree; private readonly outer = new Int32Array(128); private readonly inner = new Int32Array(128);
  add(g: BufferGeometry, m: Matrix4): void {
    let s = this.shapes.get(g);
    if (!s) {
      const P = g.getAttribute('position'), I = g.index?.array, n = I ? I.length : P.count, at = new Float32Array(n * 3), lo = new Float32Array(n), hi = new Float32Array(n), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < n; i++) { const v = I ? I[i] : i; at[i * 3] = P.getX(v); at[i * 3 + 1] = P.getY(v); at[i * 3 + 2] = P.getZ(v); }
      for (let t = 0; t < n; t += 3) for (let k = 0; k < 3; k++) { const q = [at[t * 3 + k], at[t * 3 + 3 + k], at[t * 3 + 6 + k]]; lo[t + k] = Math.min(...q); hi[t + k] = Math.max(...q); low[k] = Math.min(low[k], lo[t + k]); high[k] = Math.max(high[k], hi[t + k]); }
      this.shapes.set(g, (s = { at, tree: tree(n / 3, lo, hi), low, high }));
    }
    const c = new Vector3(), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < 8; k++) { c.set(k & 1 ? s.high[0] : s.low[0], k & 2 ? s.high[1] : s.low[1], k & 4 ? s.high[2] : s.low[2]).applyMatrix4(m); for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], c.getComponent(j)); hi[j] = Math.max(hi[j], c.getComponent(j)); } }
    // A thing scaled to nothing is hidden: it keeps its number, and no ray finds it.
    const flat = Math.abs(m.determinant()) < 1e-12; this.casters.push({ shape: s, back: flat ? [] : [...m.clone().invert().elements] }); this.low.push(...(flat ? [1e9, 1e9, 1e9] : lo)); this.high.push(...(flat ? [1e9, 1e9, 1e9] : hi));
  }
  close(): void { this.top = tree(this.casters.length, Float32Array.from(this.low), Float32Array.from(this.high)); }
  /** Whether a point is under the ground or inside something: the first face over it, within 1.5 m, shows it its back. */
  inside(p: Vector3, but: number): boolean {
    let near = 1.5, back = false;
    meets(this.top, p.x, p.y, p.z, 0, 1, 0, near, this.outer, (i) => {
      const { shape, back: m } = this.casters[i]; if (i === but || !m.length) return false;
      const x = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12], y = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13], z = m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14], mirrored = new Matrix4().fromArray(m).determinant() < 0;
      return meets(shape.tree, x, y, z, m[4], m[5], m[6], near, this.inner, (t) => { const h = cross(shape.at, t * 9, x, y, z, m[4], m[5], m[6]); if (h && h.far < near) { near = h.far; back = h.back !== mirrored; } return false; });
    });
    return back;
  }
  /** Whether anything stands in the way from `p` along `d`, leaving out one caster by its number. */
  blocked(p: Vector3, d: Vector3, reach: number, but: number): boolean {
    return meets(this.top, p.x, p.y, p.z, d.x, d.y, d.z, reach, this.outer, (i) => {
      const { shape, back: m } = this.casters[i]; if (i === but || !m.length) return false;
      const x = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12], y = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13], z = m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14];
      const dx = m[0] * d.x + m[4] * d.y + m[8] * d.z, dy = m[1] * d.x + m[5] * d.y + m[9] * d.z, dz = m[2] * d.x + m[6] * d.y + m[10] * d.z, T = shape.at;
      return meets(shape.tree, x, y, z, dx, dy, dz, reach, this.inner, (t) => { const h = cross(T, t * 9, x, y, z, dx, dy, dz); return !!h && h.far < reach; });
    });
  }
}
