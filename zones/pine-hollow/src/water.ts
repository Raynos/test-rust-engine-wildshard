// The room's river, pond and waterfall, trimmed to the zone's square.
import { BufferAttribute, Group, Mesh, PlaneGeometry, RepeatWrapping, type BufferGeometry, type Points } from 'three';
import type { Zone } from '@engine2/sdk';
import { fallMaterial, SPRAY, sprayMaterial } from '../shaders/water.ts';
import { waterMaterial } from '../shaders/river.ts';
import { pending, tex } from './cuts/gfx.ts';
import { SHORE_TORCH } from './room/game/stillwater.ts';
import { groundHeight, WATERFALL } from './room/world/layout.ts';
import { Terrain } from './room/world/terrain.ts';
import { Water } from './room/world/water.ts';

const EDGE = 250;
/** The river stops this far inside the square, or its surface would hang open over the bank there. */
const SHORT = 1;

/** Ends the water before the zone's edge, with a face from its surface down into its bed. */
function close(g: BufferGeometry): void {
  const p = g.getAttribute('position'), names = Object.keys(g.attributes), idx = [...g.index!.array], seen = new Map<number, number>(), more: { from: number; y: number }[] = [], out = (i: number, axis: 0 | 2): boolean => Math.abs(p.getComponent(i, axis)) > EDGE - 1e-3;
  for (const axis of [0, 2] as const) for (let i = 0; i < p.count; i++) if (out(i, axis)) p.setComponent(i, axis, Math.sign(p.getComponent(i, axis)) * (EDGE - SHORT));
  const on = (i: number, axis: 0 | 2): boolean => Math.abs(Math.abs(p.getComponent(i, axis)) - (EDGE - SHORT)) < 1e-3;
  const low = (i: number): number => { let k = seen.get(i); if (k === undefined) { seen.set(i, (k = p.count + more.length)); more.push({ from: i, y: Math.min(p.getY(i), groundHeight(p.getX(i), p.getZ(i))) - 0.3 }); } return k; };
  for (let t = 0, n = idx.length; t < n; t += 3) for (let k = 0; k < 3; k++) {
    const a = idx[t + k], b = idx[t + (k + 1) % 3]; if (!([0, 2] as const).some((axis) => on(a, axis) && on(b, axis))) continue;
    idx.push(b, a, low(a), b, low(a), low(b));
  }
  if (!more.length) return;
  const made: Record<string, BufferAttribute> = {};
  for (const name of names) {
    const a = g.getAttribute(name), size = a.itemSize, list = new Float32Array((p.count + more.length) * size);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < size; c++) list[i * size + c] = a.getComponent(i, c);
    more.forEach((m, k) => { for (let c = 0; c < size; c++) list[(a.count + k) * size + c] = name === 'position' && c === 1 ? m.y : a.getComponent(m.from, c); });
    made[name] = new BufferAttribute(list, size);
  }
  for (const name of names) g.setAttribute(name, made[name]);
  g.setIndex(idx);
}

export async function water(zone: Zone): Promise<void> {
  // The room's picture of the woods round its pond: once round across, and up to 34 degrees.
  const shore = tex('tex/stillwater.webp', true, false); shore.wrapS = RepeatWrapping; await Promise.all(pending);
  const [sheet, fall] = new Water().group.children as Mesh[], spray = fall.children[0] as Points, g = sheet.geometry, p = g.getAttribute('position'), idx = g.index!, kept: number[] = [];
  for (let t = 0; t < idx.count; t += 3) {
    const v = [0, 1, 2].map((k) => idx.getX(t + k));
    if (v.every((i) => Math.abs(p.getX(i)) <= EDGE && Math.abs(p.getZ(i)) <= EDGE)) kept.push(...v);
  }
  g.setIndex(kept); close(g);
  zone.part('water', (part) => {
    const river = new Mesh(g, waterMaterial({ x: WATERFALL.bottom[0], z: WATERFALL.bottom[1], wide: WATERFALL.width }, { shore, torch: [SHORE_TORCH.x, Terrain.heightAt(SHORE_TORCH.x, SHORE_TORCH.z) + 0.674, SHORE_TORCH.z] })), falls = new Mesh(fall.geometry, fallMaterial());
    river.name = 'river'; falls.name = 'waterfall';
    part.add(river, falls);
  });
  const at = spray.geometry.getAttribute('position'), puff = new Group(), look = sprayMaterial();
  for (const turn of [0, Math.PI / 2]) puff.add(new Mesh(new PlaneGeometry(SPRAY.wide, SPRAY.tall).translate(0, SPRAY.tall / 2 - 2, 0).rotateY(turn), look));
  zone.scatter('spray', puff, at.count, (spot, i) => { spot.position.set(at.getX(i), at.getY(i), at.getZ(i)); spot.rotation.y = i * 2.4; });
}
