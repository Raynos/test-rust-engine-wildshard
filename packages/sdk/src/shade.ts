// The cook lights a shape that stands once point by point, and gives a copy one light for all of it, measured over its top. That is right for a
// stone in the open and wrong for one with the edge of a shadow across it. Here every copy is lit both ways, and those that would show it are welded.
import { BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, Vector3, type DirectionalLight, type HemisphereLight, type Light, type Material, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { castsShadow, marksOf, offsetOfLight, solid, takesShade, throwsShade, kind, far, TINTS, type Marks, type Space } from './author.ts';
import { ZoneError } from './errors.ts';
import { leavesOf } from './leaves.ts';
import type { SunOffset } from './pack.ts';
import { LIFT, passes, Shades, SKY as sky, SKY_REACH, skyAt, startOf, sunAt, sunRays, type Start } from './rays.ts';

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

/** Points looked at on a copy. */
const SPOTS = 48;

/** Everything in a space that throws shade, its sun, and how bright its lights are. `each` is told of every set of copies that stays where it is. */
function standing(space: Space, each?: (mesh: InstancedMesh, first: number, marks: Marks) => void): { shades: Shades; sun: Vector3 | undefined; start: Start; power: number; ambient: (y: number) => number; full: number } {
  const bright = (c: readonly number[]): number => .2126 * c[0] + .7152 * c[1] + .0722 * c[2], glow = { up: bright(space.ambientExtra?.up ?? [0, 0, 0]), down: bright(space.ambientExtra?.down ?? [0, 0, 0]) }, lamps: { dir: Vector3; power: number; offset?: SunOffset; reach?: number }[] = [];
  if (space.sunOptions) lamps.push({ dir: new Vector3().fromArray(space.sunOptions.dir).normalize(), power: bright(space.sunOptions.color), offset: space.sunOptions.offset, reach: space.sunOptions.reach });
  const shades = new Shades(), one = new Matrix4();
  space.scene.updateMatrixWorld(true);
  const walk = (o: Object3D, above: Marks): void => {
    const marks = { ...above, ...marksOf(o) }, mesh = o as Mesh & { isInstancedMesh?: boolean };
    if (!o.visible || marks.motion) return;
    if (mesh.isMesh) {
      const materials = [mesh.material].flat() as Material[], first = shades.casters.length, copies = mesh.isInstancedMesh ? (mesh as InstancedMesh) : null;
      if (marks.shade !== false && marks.kind !== 'plant' && !materials.every((m) => m.transparent)) {
        if (copies) for (let i = 0; i < copies.count; i++) { copies.getMatrixAt(i, one); shades.add(mesh.geometry, one.clone().premultiply(mesh.matrixWorld), marks.casts !== false); } else shades.add(mesh.geometry, mesh.matrixWorld, marks.casts !== false);
      }
      if (copies && copies.count && marks.kind !== 'plant' && !leavesOf(copies.geometry) && each) each(copies, shades.casters.length > first ? first : -1, marks);
    }
    const light = o as Light & Partial<Record<'isHemisphereLight' | 'isAmbientLight' | 'isDirectionalLight', boolean>>;
    if (light.isHemisphereLight || light.isAmbientLight) { glow.up += bright(light.color.toArray()) * light.intensity; glow.down += bright((light.isAmbientLight ? light.color : (o as HemisphereLight).groundColor).toArray()) * light.intensity; }
    if (light.isDirectionalLight && space.sunOptions === undefined) { const target = (o as unknown as { target: Object3D }).target; target.updateWorldMatrix(true, false); lamps.push({ dir: new Vector3().setFromMatrixPosition(o.matrixWorld).sub(new Vector3().setFromMatrixPosition(target.matrixWorld)).normalize(), power: bright(light.color.toArray()) * light.intensity, ...offsetOfLight(o.name || 'a sun', o as unknown as DirectionalLight) }); }
    for (const c of o.children) walk(c, marks);
  };
  walk(space.scene, {}); shades.close();
  const brightest = lamps.sort((a, b) => b.power - a.power)[0], sun = brightest?.dir, power = brightest?.power ?? 0, ambient = (y: number): number => glow.down + (glow.up - glow.down) * (y * .5 + .5), full = power + ambient(sun ? sun.y : 1);
  return { shades, sun, start: { ...startOf(sun, brightest?.offset), reach: brightest?.reach }, power, ambient, full };
}

/** The light at each point of a mesh, as shares of all that a face looking at the sun in the open gets. */
export interface PointLight { sun: Float32Array; sky: Float32Array }
/**
 * The light the cook will give each point of a mesh that stands in the space. Call it once everything stands there, and give it to thinLand: a shadow's
 * edge needs points just as a bend does. `across`: the points are a grid with so many in a row, and the sky's soft light is worked out at every second one.
 */
export function lightOn(space: Space, mesh: Mesh, across = 0): PointLight {
  const { shades, sun, start, power, ambient, full } = standing(space), P = mesh.geometry.getAttribute('position'), N = mesh.geometry.getAttribute('normal'), n = P.count, out: PointLight = { sun: new Float32Array(n), sky: new Float32Array(n) };
  if (!(full > 0)) return out;
  if (!N) throw new ZoneError(mesh.name || 'a mesh', 'its light is asked for, but it has no normals', 'make its normals first');
  const rays = sun ? sunRays(sun) : [], turn = mesh.matrixWorld.clone().invert().transpose(), p = new Vector3(), f = new Vector3(), q = new Vector3(), spots = [p], deep = across ? n / across : 0;
  let above: Object3D | null = mesh; while (above && marksOf(above).takes === undefined) above = above.parent;
  const whole = above !== null && marksOf(above).takes === false;
  const stand = (i: number): void => { p.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld); f.fromBufferAttribute(N, i).transformDirection(turn); };
  for (let i = 0; i < n; i++) {
    stand(i); const faces = sun ? Math.max(0, f.dot(sun)) : 0; if (faces > 0) out.sun[i] = (whole ? 1 : sunAt(shades, spots, f, rays, q, start)) * faces * power / full;
    const x = across ? i % across : 0, y = across ? (i - x) / across : 0; if (!across || ((x % 2 === 0 || x === across - 1) && (y % 2 === 0 || y === deep - 1))) out.sky[i] = skyAt(shades, spots, f, q) * ambient(f.y) / full; else out.sky[i] = NaN;
  }
  // Between those that were worked out: the middle of the neighbours on both sides, or of all four round it.
  if (across) for (let i = 0; i < n; i++) if (Number.isNaN(out.sky[i])) {
    const x = i % across, y = (i - x) / across, xs = x % 2 && x < across - 1 ? [x - 1, x + 1] : [x], ys = y % 2 && y < deep - 1 ? [y - 1, y + 1] : [y]; let all = 0;
    for (const v of ys) for (const u of xs) all += out.sky[v * across + u]; out.sky[i] = all / (xs.length * ys.length);
  }
  return out;
}

/** Looks at the copies in a space once everything stands in it. Call it last, before the build ends. */
export function keepShade(space: Space, { only, carries, weldedAs, share = .12, step = .15 }: ShadeOptions = {}): ShadeReport {
  const report: ShadeReport = { copies: 0, welded: 0, of: {} };
  const many: { mesh: InstancedMesh; first: number; marks: Marks }[] = [], one = new Matrix4();
  const { shades, sun, start, power, ambient, full } = standing(space, (mesh, first, marks) => { if (!only || only(mesh)) many.push({ mesh, first, marks }); });
  if (!(full > 0)) return report;
  const open = (p: Vector3, n: Vector3, but: number, above = false): number => { let all = 0, seen = 0; for (const d of sky) { const w = d.dot(n); if (w > .05 && !(above && d.y < .1)) { all += w; if (!shades.blocked(p, d, SKY_REACH, but)) seen += w; } } return all ? seen / all : 1; };
  const p = new Vector3(), q = new Vector3(), n = new Vector3(), up = new Vector3(0, 1, 0), turn = new Matrix4();
  for (const { mesh, first, marks } of many) {
    const name = mesh.name || mesh.geometry.name || 'copies', told = (report.of[name] ??= { copies: 0, welded: 0, off: [] }), all = spread(mesh.geometry), alone = !!carries?.(mesh), weld: number[] = [];
    mesh.geometry.computeBoundingBox(); const { min, max } = mesh.geometry.boundingBox!;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, one); one.premultiply(mesh.matrixWorld); turn.copy(one).invert().transpose(); if (Math.abs(one.determinant()) < 1e-12) continue;
      // What the cook will give the copy: five spots just over the top of its box (crates/cook/src/cook.rs, place()).
      let lit = 0, sees = 0;
      for (const [x, z] of [[0, 0], [.5, 0], [-.5, 0], [0, .5], [0, -.5]]) {
        p.set((min.x + max.x) / 2 + x * (max.x - min.x) / 2, max.y, (min.z + max.z) / 2 + z * (max.z - min.z) / 2).applyMatrix4(one); p.y += .1 + LIFT;
        if (sun) lit += .2 * (marks.takes === false ? 1 : passes(shades, q.copy(p).addScaledVector(up, start.lift - LIFT).add(start.on), sun, start.reach)); sees += open(p, up, -1) / 5;
      }
      const but = alone && first >= 0 ? first + i : -1, own = first >= 0 ? first + i : -1; let off = 0;
      // What stands in the ground or in a wall is seen by nobody.
      const spots = all.filter((s) => { n.copy(s.n).transformDirection(turn); return !shades.inside(p.copy(s.p).applyMatrix4(one).addScaledVector(n, LIFT), own); });
      for (const s of spots) {
        n.copy(s.n).transformDirection(turn); p.copy(s.p).applyMatrix4(one).addScaledVector(n, LIFT);
        const faces = sun ? Math.max(0, n.dot(sun)) : 0, sunny = !sun || !(faces > 0) ? 0 : marks.takes === false ? 1 : passes(shades, q.copy(p).addScaledVector(n, start.lift - LIFT).add(start.on), sun, start.reach, but);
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
  if (marks.kind) kind(welded, marks.kind); if (marks.far) far(welded, marks.far, marks.leaving); if (marks.solid) solid(welded, marks.solid); if (marks.shade === false) throwsShade(welded, false); if (marks.takes === false) takesShade(welded, false); if (marks.casts === false) castsShadow(welded, false);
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
