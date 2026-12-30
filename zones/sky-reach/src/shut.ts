// Six places under the roads where a rock or a ledge of the room goes on to the zone's border and ends there, 1 to 3 m wide: whoever climbed down to one walked out
// between it and the ring's cliff. `node tools/world/world.ts below PACK` finds them. Each gets a hidden solid plate just behind the border; nothing is drawn.
import { BoxGeometry, Mesh, type Object3D } from 'three';
import { solid } from '@engine2/sdk';

/** Metres. The side, the stretch along it, and the height of the floor that ends there. */
const ENDS = [['north', 6, 7, -4.5], ['east', -12, -8, -11.5], ['south', -156, -155, -138.6], ['south', -3, 0, -6.3], ['west', 193, 194, -56]] as const;
/** Just behind the border; a metre more on either side, from under the floor to over somebody's head. */
const AT = 250.15, THICK = .1, MORE = 1, UNDER = 1.5, OVER = 3;

/** `road`: metres of the room under the zone's ground. */
export function shutBelow(world: Object3D, road: number): void {
  for (const [side, from, to, floor] of ENDS) {
    const long = to - from + 2 * MORE, across = side === 'north' || side === 'south', sign = side === 'south' || side === 'east' ? 1 : -1, middle = (from + to) / 2;
    const plate = solid(new Mesh(new BoxGeometry(across ? long : THICK, UNDER + OVER, across ? THICK : long)), { surface: 'stone', always: true });
    plate.position.set(across ? middle : sign * AT, floor + (OVER - UNDER) / 2 + road, across ? sign * AT : middle); plate.name = `solid end, ${side}`; plate.visible = false; world.add(plate);
  }
}
