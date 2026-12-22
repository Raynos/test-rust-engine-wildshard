// The room's river, pond and waterfall, trimmed to the zone's square.
import { Group, Mesh, PlaneGeometry, type Points } from 'three';
import type { Zone } from '@engine2/sdk';
import { fallMaterial, SPRAY, sprayMaterial, waterMaterial } from '../shaders/water.ts';
import { WATERFALL } from './room/world/layout.ts';
import { Water } from './room/world/water.ts';

const EDGE = 250;

export function water(zone: Zone): void {
  const [sheet, fall] = new Water().group.children as Mesh[], spray = fall.children[0] as Points, g = sheet.geometry, p = g.getAttribute('position'), idx = g.index!, kept: number[] = [];
  for (let t = 0; t < idx.count; t += 3) {
    const v = [0, 1, 2].map((k) => idx.getX(t + k));
    if (v.every((i) => Math.abs(p.getX(i)) <= EDGE && Math.abs(p.getZ(i)) <= EDGE)) kept.push(...v);
  }
  g.setIndex(kept);
  zone.part('water', (part) => {
    const river = new Mesh(g, waterMaterial({ x: WATERFALL.bottom[0], z: WATERFALL.bottom[1], wide: WATERFALL.width })), falls = new Mesh(fall.geometry, fallMaterial());
    river.name = 'river'; falls.name = 'waterfall';
    part.add(river, falls);
  });
  const at = spray.geometry.getAttribute('position'), puff = new Group(), look = sprayMaterial();
  for (const turn of [0, Math.PI / 2]) puff.add(new Mesh(new PlaneGeometry(SPRAY.wide, SPRAY.tall).translate(0, SPRAY.tall / 2 - 2, 0).rotateY(turn), look));
  zone.scatter('spray', puff, at.count, (spot, i) => { spot.position.set(at.getX(i), at.getY(i), at.getZ(i)); spot.rotation.y = i * 2.4; });
}
