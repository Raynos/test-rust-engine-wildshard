// Clip the exposed corners of a large rock, then cut a narrow discoloured
// bed into its faces. Work in world space so the bed traverses the chips too.
import { Vector3 } from 'three';
import { MeshBuilder, mixCol } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { Rng } from '../../core/noise.ts';

type Vertex = { p: Vector3; c: Col };
type Face = Vertex[];

function split(face: Face, axis: Vector3, level: number): [Face, Face] {
  const below: Face = [], above: Face = [];
  let a = face[face.length - 1]!;
  let da = axis.dot(a.p) - level;
  for (const b of face) {
    const db = axis.dot(b.p) - level;
    if ((da > 0) !== (db > 0)) {
      const t = da / (da - db);
      const edge = { p: a.p.clone().lerp(b.p, t), c: mixCol(a.c, b.c, t) };
      below.push(edge);
      above.push(edge);
    }
    (db > 0 ? above : below).push(b);
    a = b;
    da = db;
  }
  return [below, above];
}

export function fracture(src: MeshBuilder, seed: number, size: number, tone: Col): MeshBuilder {
  const rng = new Rng(seed);
  const faces: Face[] = [];
  for (let i = 0; i < src.idx.length; i += 3) {
    faces.push(src.idx.slice(i, i + 3).map(k => ({
      p: new Vector3().fromArray(src.pos, k * 3),
      c: src.col.slice(k * 4, k * 4 + 3) as Col,
    })));
  }
  // World leaves the buried soles of its blocks open. A diagonal chip
  // can reach that edge, so close it before clipping the exposed corners.
  const outer = new Map<string, [Vertex, Vertex]>();
  for (const f of faces) {
    let a = f[2]!;
    for (const b of f) {
      const key = [a.p.toArray().join(','), b.p.toArray().join(',')].sort().join('/');
      if (!outer.delete(key)) outer.set(key, [a, b]);
      a = b;
    }
  }
  if (outer.size) {
    const foot = new Vector3();
    for (const [a, b] of outer.values()) foot.add(a.p).add(b.p);
    foot.divideScalar(outer.size * 2);
    for (const [a, b] of outer.values()) faces.push([b, a, { p: foot, c: a.c }]);
  }
  const limit = (axis: Vector3) => Math.max(...faces.flatMap(f => f.map(v => axis.dot(v.p))));
  const cuts = rng.int(2, 3);
  const angle = rng.range(0, 6.28);
  for (let i = 0; i < cuts; i++) {
    const turn = angle + i * (Math.PI * 2 / cuts) + rng.range(-0.36, 0.36);
    const axis = new Vector3(Math.sin(turn), rng.range(0.65, 1.2), Math.cos(turn)).normalize();
    const level = limit(axis) - size * rng.range(0.13, 0.23);
    const rim: Face = [];
    for (const [j, f] of faces.entries()) {
      if (!f.length) continue;
      const [kept, off] = split(f, axis, level);
      faces[j] = kept;
      if (off.length) rim.push(...kept.filter(pt => off.includes(pt)));
    }
    // Join the centre to each cut segment in turn. The step between
    // beds can fold inwards, so an angular sort would cross some edges.
    if (rim.length < 6) continue;
    const centre = rim.reduce((p, v) => p.add(v.p), new Vector3()).divideScalar(rim.length);
    const fresh = mixCol(tone, 0xc08962, rng.range(0.17, 0.33));
    for (let j = 0; j < rim.length; j += 2) {
      const a = rim[j]!.p, b = rim[j + 1]!.p;
      const flip = a.clone().sub(centre).cross(b.clone().sub(centre)).dot(axis) < 0;
      faces.push((flip ? [centre, b, a] : [centre, a, b]).map(p => ({ p, c: fresh })));
    }
  }
  const dst = new MeshBuilder();
  function write(f: Face, seam = false) {
    if (f.length < 3) return;
    const first = dst.count;
    for (const { p, c } of f) dst.vert(p.x, p.y, p.z, seam ? mixCol(c, 0xd9a16d, 0.47) : c, 0);
    for (let j = 2; j < f.length; j++) dst.tri(first, first + j - 1, first + j);
  }
  const axis = new Vector3(rng.range(-0.18, 0.18), 1, rng.range(-0.24, 0.24));
  const level = limit(axis) - size * rng.range(0.29, 0.53);
  for (const f of faces) {
    if (!f.length) continue;
    const [low, rest] = split(f, axis, level);
    write(low);
    if (rest.length) {
      const [bed, high] = split(rest, axis, level + size * 0.029);
      write(bed, true);
      write(high);
    }
  }
  return dst;
}
