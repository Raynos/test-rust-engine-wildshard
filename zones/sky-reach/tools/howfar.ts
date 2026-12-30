// How far away is what a picture shows, and what is it? In the room's own world, nobody in it.
// node tools/howfar.ts X Y Z YAW PITCH FOV WxH x,y [x,y ...]   (eye in zone metres, as in the pictures' lists: the room lies 250 m higher; x, y in pixels; SUN=x,y,z also asks what stands towards the sun)
import { PerspectiveCamera, Raycaster, Vector2, Vector3, type Mesh, type Object3D } from 'three';
import { buildRoom } from '../src/build-room.ts';
const [x, y, z, yaw, pitch, fov, size, ...dots] = process.argv.slice(2), [w, h] = size!.split('x').map(Number) as [number, number];
const room = buildRoom();
const eye = new PerspectiveCamera(Number(fov), w / h, .1, 3000); eye.rotation.order = 'YXZ'; eye.position.set(Number(x), Number(y) + 250, Number(z)); eye.rotation.set(Number(pitch), Number(yaw), 0); eye.updateMatrixWorld(true);
const ray = new Raycaster(); ray.camera = eye;
for (const dot of dots) {
  const [px, py] = dot.split(',').map(Number) as [number, number]; ray.setFromCamera(new Vector2(px / w * 2 - 1, 1 - py / h * 2), eye);
  const hit = ray.intersectObject(room.scene, true).find((i) => (i.object as Mesh).isMesh && i.object.visible);
  let shade = '';
  if (hit && process.env.SUN) { const sun = new Vector3(...process.env.SUN.split(',').map(Number)).normalize(), up = new Raycaster(hit.point.clone().addScaledVector(sun, .3), sun); const by = up.intersectObject(room.scene, true).filter((i) => (i.object as Mesh).isMesh && i.object.visible); const path = (o: Object3D | null): string => o ? `${path(o.parent)}/${o.name || o.type}` : ''; shade = by.length ? `  | towards the sun ${by.slice(0, 3).map((b) => `${path(b.object)} ${b.distance.toFixed(0)} m`).join(', ')}` : '  | in the sun'; }
  console.log(dot, hit ? `${hit.distance.toFixed(1)} m  ${hit.object.name || hit.object.parent?.name || 'no name'}  at ${hit.point.toArray().map((n) => n.toFixed(0)).join(' ')}${shade}` : 'sky');
}
