// What a clean room has past its zone's square: node ../../tools/rooms-edge.ts <zone> [metres], from the zone's folder.
//
// The zone ends at 250 m, where the roads begin. This builds the room and lists what stands out there by name: how many pieces, how large the largest,
// how far out and how high it reaches, and whether it stands wholly outside or only sticks out. Largest first, so that nothing large goes unnoticed.
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { InstancedMesh, Mesh, Object3D } from 'three';

const zone = process.argv[2]!, EDGE = Number(process.argv[3] ?? 250), folder = resolve(import.meta.dirname, '../zones', zone);
// (the zone's own three: another copy wouldn't know its objects)
const { Box3, Matrix4, Vector3 } = await import(pathToFileURL(join(folder, 'node_modules/three/build/three.module.js')).href) as typeof import('three');
await import(join(folder, 'src/cuts/browser.ts')).catch(() => {});
const { buildRoom } = await import(join(folder, 'src/build-room.ts')) as { buildRoom: () => unknown };
const room = await buildRoom() as Record<string, any>, root: Object3D = room.scene ?? room.world?.scene ?? room.zone?.group ?? room.group;
if (!root?.isObject3D) throw new Error(`no scene in ${Object.keys(room)}`);
interface Row { whole: number; part: number; size: number[]; far: number; low: number; high: number; area: number }
const rows = new Map<string, Row>(), to = new Matrix4(), box = new Box3(), v = new Vector3(); root.updateMatrixWorld(true);
const called = (o: Object3D): string => { const names: string[] = []; for (let p: Object3D | null = o; p && p !== root; p = p.parent) if (p.name) names.unshift(p.name); return names.join('/') || nameless(o as Mesh); };
/** A room that names nothing is told by the shapes: how many triangles, and how large one is in its own units. */
const nameless = (m: Mesh): string => { const g = m.geometry, b = g.boundingBox!, d = new Vector3().subVectors(b.max, b.min); return `a shape of ${((g.index?.count ?? g.attributes.position!.count) / 3).toFixed(0)} triangles, own size ${[d.x, d.y, d.z].map((q) => q.toFixed(1)).join(" x ")}`; };
root.traverse((o) => {
  const m = o as InstancedMesh; if (!m.isMesh || !m.geometry.attributes.position) return;
  const p = m.geometry.attributes.position, idx = m.geometry.index?.array, own = m.geometry.boundingBox ?? (m.geometry.computeBoundingBox(), m.geometry.boundingBox!), n = m.isInstancedMesh ? m.count : 1;
  for (let i = 0; i < n; i++) {
    if (m.isInstancedMesh) { m.getMatrixAt(i, to); to.premultiply(m.matrixWorld); } else to.copy(m.matrixWorld);
    box.copy(own).applyMatrix4(to); if (box.max.x <= EDGE && box.max.z <= EDGE && box.min.x >= -EDGE && box.min.z >= -EDGE) continue;
    const whole = box.min.x > EDGE || box.min.z > EDGE || box.max.x < -EDGE || box.max.z < -EDGE, at = new Float64Array(p.count * 3); let area = 0, low = Infinity, high = -Infinity, far = 0;
    for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k).applyMatrix4(to); at.set([v.x, v.y, v.z], k * 3); }
    const count = idx?.length ?? p.count, size = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let t = 0; t + 2 < count; t += 3) {
      const c = [0, 1, 2].map((k) => (idx ? idx[t + k]! : t + k) * 3), x = c.reduce((s, k) => s + at[k]!, 0) / 3, y = c.reduce((s, k) => s + at[k + 1]!, 0) / 3, z = c.reduce((s, k) => s + at[k + 2]!, 0) / 3, out = Math.max(Math.abs(x), Math.abs(z)); if (out <= EDGE) continue;
      const [a, b, d] = c as [number, number, number], ux = at[b]! - at[a]!, uy = at[b + 1]! - at[a + 1]!, uz = at[b + 2]! - at[a + 2]!, wx = at[d]! - at[a]!, wy = at[d + 1]! - at[a + 1]!, wz = at[d + 2]! - at[a + 2]!;
      area += Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2; low = Math.min(low, y); high = Math.max(high, y); far = Math.max(far, out);
      [x, y, z].forEach((q, k) => { size[k] = Math.min(size[k]!, q); size[k + 3] = Math.max(size[k + 3]!, q); });
    }
    if (area < .05) continue;
    const key = called(m), r = rows.get(key) ?? { whole: 0, part: 0, size: [0, 0, 0], far: 0, low: Infinity, high: -Infinity, area: 0 }, s = [0, 1, 2].map((k) => size[k + 3]! - size[k]!);
    if (whole) r.whole++; else r.part++;
    if (Math.hypot(...s) > Math.hypot(...r.size)) r.size = s;
    r.far = Math.max(r.far, far); r.low = Math.min(r.low, low); r.high = Math.max(r.high, high); r.area += area; rows.set(key, r);
  }
});
console.log(`${zone}: what the room has past ${EDGE} m, largest surface first`);
for (const [name, r] of [...rows].sort((a, b) => b[1].area - a[1].area)) console.log(`${r.area.toFixed(0).padStart(9)} m2  ${name}: ${r.whole} outside, ${r.part} across the line; the largest ${r.size.map((x) => x.toFixed(1)).join(' x ')} m out there, up to ${(r.far - EDGE).toFixed(1)} m past it, between ${r.low.toFixed(1)} and ${r.high.toFixed(1)} m high`);
