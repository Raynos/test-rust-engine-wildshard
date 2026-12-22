// Which code makes the triangles, and how small are they? Wraps MeshBuilder.add and charges each part to the file that asked for it.
import { Matrix4 } from 'three';
import { MeshBuilder } from '../src/room/util/meshBuilder.ts';

Error.stackTraceLimit = 14;
interface Row { tris: number; parts: number; small: number; area: number }
type Table = Map<string, Row>;
const by: Table = new Map(), prims: Table = new Map();
const edges = [0.03, 0.06, 0.12, 0.25, 0.5, 1, 2, Infinity], bySize = edges.map(() => 0);
const row = (m: Table, k: string): Row => { let r = m.get(k); if (!r) { r = { tris: 0, parts: 0, small: 0, area: 0 }; m.set(k, r); } return r; };
const add = MeshBuilder.prototype.add, t = new Matrix4();
const charge = (r: Row, n: number, area: number, big: number) => { r.tris += n; r.parts++; r.area += area; if (big < 0.12) r.small += n; };

MeshBuilder.prototype.add = function (this: MeshBuilder, g: any, paint: any, local?: Matrix4) {
  const n = (g.index?.count ?? g.attributes.position.count) / 3;
  g.computeBoundingBox();
  t.copy(this.m); if (local) t.multiply(local);
  const e = t.elements, s = g.boundingBox.max.clone().sub(g.boundingBox.min);
  const L = [0, 1, 2].map((i) => Math.hypot(e[i * 4], e[i * 4 + 1], e[i * 4 + 2]) * s.getComponent(i)).sort((x, y) => y - x);
  const area = 2 * (L[0] * L[1] + L[1] * L[2] + L[0] * L[2]);
  let who = '?';
  for (const l of new Error().stack!.split('\n').slice(2)) {
    const m = l.match(/src\/room\/([^:]+):(\d+)/);
    if (m && !/util\/meshBuilder|skyline/.test(m[1])) { who = `${m[1]} ${l.trim().split(' ')[1]}`; break; }
  }
  const p = g.parameters ?? {};
  const segs = [p.radialSegments, p.tubularSegments, p.widthSegments, p.heightSegments, p.detail, p.segments].filter((v) => v !== undefined).join('x');
  charge(row(by, who), n, area, L[0]);
  charge(row(prims, `${g.type} ${segs}`), n, area, L[0]);
  bySize[edges.findIndex((x) => L[0] < x)] += n;
  return add.call(this, g, paint, local);
};

// Shapes written point by point: one call in 16 is charged for all 16.
const rawTri = MeshBuilder.prototype.rawTri, raw: Table = new Map(); let tick = 0, rawAll = 0;
MeshBuilder.prototype.rawTri = function (this: MeshBuilder, a: number, b: number, c: number) {
  rawAll++;
  if ((tick++ & 15) === 0) {
    let who = '?';
    for (const l of new Error().stack!.split('\n').slice(2)) { const m = l.match(/src\/room\/([^:]+):(\d+)/); if (m && !/util\/meshBuilder|skyline|people\/shape/.test(m[1])) { who = `${m[1]} ${l.trim().split(' ')[1]}`; break; } }
    charge(row(raw, who), 16, 0, 1);
  }
  return rawTri.call(this, a, b, c);
};

const { buildRoom } = await import('../src/build-room.ts');
buildRoom(0.01);
function show(m: Table, k: number): void {
  for (const [n, r] of [...m].sort((x, y) => y[1].tris - x[1].tris).slice(0, k)) {
    console.log(`${String(Math.round(r.tris)).padStart(8)} tris ${String(r.parts).padStart(7)} parts ${(r.tris / r.parts).toFixed(0).padStart(6)}/part ${((100 * r.small) / r.tris).toFixed(0).padStart(4)}% under 12 cm ${(r.tris / r.area).toFixed(0).padStart(7)}/m2  ${n}`);
  }
}
console.log('point by point:', rawAll); show(raw, 60); console.log(''); show(by, 70); console.log(''); show(prims, 32);
console.log('triangles by longest side of the part (under 3, 6, 12, 25, 50 cm, 1 m, 2 m, more):', bySize.map(Math.round).join(' '));
