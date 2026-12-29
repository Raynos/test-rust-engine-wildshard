// What stands about the room's contests while nobody is at one: the start of the races with its flags, its line and its lane, the
// shooting booth and its tins, the bottles on their fence, the kegs in their rings, and the lantern post where each begins. The room
// sets it up in its game and not in its world (game/extras/activities.ts), and it is there from the first minute on.
import { Group, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Physics } from './cuts/solids.ts';
import { MeshBuilder } from './room/chars/build.ts';
import { ACTIVITIES, postOf } from './room/game/data/activities.ts';
import { bottleModel, kegModel, postModel, startPostModel, tinModel } from './room/game/extras/art.ts';
import { boothWall, standFor } from './room/game/extras/stands.ts';
import { makeLit } from './room/render/lit.ts';
import { LAYER_SHADOW_NEAR } from './room/render/shadows.ts';
import { fence } from './room/world/props/town.ts';

const UP = new Vector3(0, 1, 0), ONE = new Vector3(1, 1, 1);
/** Metres by which flags, poles and lines are gone, and by which bottles, tins, kegs and lantern posts are. A small phone loads them about a third as far, so there they cost nothing until one comes near. */
const STAND = 180, SMALL = 100;
/** In the room nobody bumps into any of it, posts, flags and kegs alike, but for the booth's painted wall. The cook makes solid what is drawn, so each shape says of a triangle, by its corners in the room's metres, whether one goes through. */
type Through = (corners: readonly (readonly [number, number, number])[]) => boolean;
export function contests(heightAt: (x: number, z: number) => number, physics: Physics): Group {
  const all = new Group(), lit = makeLit({ rim: .45 }) as unknown as Material; all.name = 'contests';
  const add = (name: string, gone: number, parts: BufferGeometry[], through: Through = () => true): void => {
    if (!parts.length) return; const mesh = new Mesh(parts.length > 1 ? mergeGeometries(parts, false)! : parts[0], lit); mesh.name = name; mesh.layers.enable(LAYER_SHADOW_NEAR); mesh.userData.through = through; mesh.userData.near = 0; mesh.userData.gone = gone; all.add(mesh);
  };
  const put = (g: BufferGeometry, x: number, y: number, z: number, yaw = 0): BufferGeometry => g.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, yaw), ONE));
  for (const def of ACTIVITIES) {
    const post = postOf(def), stand = standFor(def, heightAt), small: BufferGeometry[] = [], at = def.targets ?? [];
    if (stand) {
      const w = def.kind === 'gallery' ? boothWall(def) : null, n = w && [Math.sin(w.yaw), Math.cos(w.yaw)];
      // (its planks lie within 15 cm of the wall's own plane, or are its back)
      add(`contest ${def.id}`, STAND, [stand], w ? (corners) => corners.some(([x, , z]) => { const off = (x - w.x) * n![0] + (z - w.z) * n![1]; return off > .05 || off < -.15; }) : undefined);
    }
    small.push(put(startPostModel(), post.x, def.start.y ?? heightAt(post.x, post.z), post.z, def.start.yaw + Math.PI));
    if (def.kind === 'gallery') {
      // (nobody walks through the painted wall)
      const w = boothWall(def); physics.addBox(new Vector3(w.x, heightAt(w.x, w.z) + 1.6, w.z), new Vector3(w.half, 2.4, .12), new Quaternion().setFromAxisAngle(UP, w.yaw));
      for (const t of at) small.push(put(tinModel('duck'), t.x, heightAt(t.x, t.z) + t.h - 1.22, t.z, Math.atan2(def.start.x - t.x, def.start.z - t.z)));
    } else if (def.kind === 'bottles') {
      // the fence they stand on, its posts on the ground, and each bottle on the rail between them
      const x0 = Math.min(...at.map((t) => t.x)) - 1.2, x1 = Math.max(...at.map((t) => t.x)) + 1.2, z = at[0].z, m = new MeshBuilder(), posts = Math.max(1, Math.round((x1 - x0) / 2.4)), top = (i: number): number => heightAt(x0 + (x1 - x0) * i / posts, z);
      fence(m, x0, z, x1, z, heightAt, 0); add(`contest fence ${def.id}`, STAND, [m.geometry()]);
      at.forEach((t, k) => { const u = (t.x - x0) / (x1 - x0) * posts, i = Math.min(posts - 1, Math.max(0, Math.floor(u))); small.push(put(bottleModel(), t.x, top(i) + (top(i + 1) - top(i)) * (u - i) + 1, t.z, k * 2.4)); });
    } else if (def.kind === 'train_bottles') for (const t of at) { const y = t.y ?? heightAt(t.x, t.z); small.push(put(postModel(1.2), t.x, y, t.z), put(bottleModel(), t.x, y + 1.2, t.z)); }
    else if (def.kind === 'dynamite') at.forEach((t, k) => small.push(put(kegModel(), t.x, t.y ?? heightAt(t.x, t.z), t.z, k * 2.4)));
    add(`contest things ${def.id}`, SMALL, small);
  }
  return all;
}
