// The rails of the scaffolds beside the stepped crates. Each is a pole of 5 cm: the cook makes solid what is drawn to within 8 cm, so at three of them people walked off the planks through all their rails.
// Here each long side of a deck gets a thin body as high as its rail, for whoever is on foot. The ends stay open, there one comes up over the crates (the room: world/dressing/kit.ts, `scaffold`).
import { BoxGeometry, BufferGeometry, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { solid } from '@engine2/sdk';
import { RAPIER, type Physics } from './room/core/physics.ts';

/** m: half a deck's thickness, and what its planks stop short of the poles on each side. m: how high the rail's top lies over the deck's middle, and half the body's thickness */
const DECK = .035, SHORT = .05, TOP = .975, HALF = .04;
/** half a deck's depth: the room has scaffolds 1.6 and 1.4 m deep */
const DEEP = [.75, .65];

/** The decks of all scaffolds: where they lie, how they are turned, and half their length and depth */
export function decks(physics: Physics): { at: Vector3; turn: Quaternion; long: number; deep: number }[] {
  const out: ReturnType<typeof decks> = [];
  physics.world.forEachCollider((c) => {
    if (c.isSensor() || physics.toggles.has(c.handle) || c.shape.type !== RAPIER.ShapeType.Cuboid) return;
    const { x, y, z } = (c.shape as { halfExtents: Vector3 } & typeof c.shape).halfExtents; if (Math.abs(y - DECK) > .001 || !DEEP.some((d) => Math.abs(z - d) < .001) || x < 1.5) return;
    const p = c.translation(), r = c.rotation(); out.push({ at: new Vector3(p.x, p.y, p.z), turn: new Quaternion(r.x, r.y, r.z, r.w), long: x, deep: z });
  });
  return out;
}
/** The platforms of the survey towers (the room: world/dressing/kit.ts, `surveyTower`): four rails of 6 cm round each, people ran off through those too. How high a tower is, its own round body tells by its width; that body is 3 m high. */
export function platforms(physics: Physics): { at: Vector3; turn: Quaternion }[] {
  const out: ReturnType<typeof platforms> = [];
  physics.world.forEachCollider((c) => {
    if (c.isSensor() || physics.toggles.has(c.handle) || c.shape.type !== RAPIER.ShapeType.Cylinder) return;
    const { radius, halfHeight } = c.shape as { radius: number; halfHeight: number } & typeof c.shape, high = (radius / .75 - .6) / .17; if (Math.abs(halfHeight - 1.5) > .001 || high < 8.99 || high > 14.01) return;
    const p = c.translation(), r = c.rotation(); out.push({ at: new Vector3(p.x, p.y - halfHeight + high, p.z), turn: new Quaternion(r.x, r.y, r.z, r.w) });
  });
  return out;
}
/** m, over the middle of a platform: its floor, and its rails' upper edge. m: how far out the rails stand, and how long they are */
const FLOOR = .07, EDGE = .83, OUT = 1.07, SIDE = 2.2;

/** Both rails of each deck and the four of each tower as one unseen shape */
export function scaffoldRails(physics: Physics): Mesh | null {
  const one = new Vector3(1, 1, 1), parts: BufferGeometry[] = decks(physics).flatMap((d) => [-1, 1].map((side) => new BoxGeometry(d.long * 2 - .2, TOP, HALF * 2).translate(0, TOP / 2, side * (d.deep + SHORT)).applyMatrix4(new Matrix4().compose(d.at, d.turn, one))));
  for (const t of platforms(physics)) for (let i = 0; i < 4; i++) parts.push(new BoxGeometry(SIDE, EDGE - FLOOR, HALF * 2).translate(0, (EDGE + FLOOR) / 2, OUT).rotateY(i * Math.PI / 2).applyMatrix4(new Matrix4().compose(t.at, t.turn, one)));
  if (!parts.length) return null;
  const m = solid(new Mesh(mergeGeometries(parts)), { surface: 'metal', onFoot: true }); m.name = 'scaffold rails'; m.visible = false; return m;
}
