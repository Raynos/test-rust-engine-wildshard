// Rides: mine carts, lifts, the river canoe and the crag zipline. A ride is usable from its `from`
// end once its `unlock` step ("questId:stepId") has been reached, in quest and free play alike.
// Reverse entries (`reverseOf`) run the forward ride's path backwards so the player can come back
// between the stacked realms; they never count for quest objectives.
import type { LocId } from '../../../cuts/types.ts';

export type RideKind = 'cart' | 'lift' | 'canoe' | 'zip';

export interface RideDef {
  id: string;
  kind: RideKind;
  name: string;
  verb: string;
  from: LocId;
  to: LocId;
  /** start / end points: metres along the horizontal from->to direction (from) and back from `to` (to) */
  fromAlong?: number;
  toBack?: number;
  /** extra start / end offsets [dx, dy, dz] */
  fromOff?: [number, number, number];
  toOff?: [number, number, number];
  /** "questId:stepId" after which the ride works (forever) */
  unlock: string;
  /** cruise speed m/s and the accelerate / brake time in seconds */
  speed: number;
  ease: number;
  /** runs the path of this ride backwards */
  reverseOf?: string;
  /** arriving here makes the end location the respawn point */
  safeEnd?: boolean;
}

export const RIDES: RideDef[] = [
  {
    id: 'cart_glimmer', kind: 'cart', name: 'Glimmerdeep Line', verb: 'Ride the cart to Glimmerdeep',
    from: 'cartstation', to: 'glimmer', fromAlong: 6, toBack: 10, unlock: 'mq5_seal:ride', speed: 14, ease: 1.5,
  },
  {
    id: 'cart_glimmer_back', kind: 'cart', name: 'Glimmerdeep Line', verb: 'Ride the cart to the station',
    from: 'glimmer', to: 'cartstation', unlock: 'mq5_seal:ride', speed: 14, ease: 1.5, reverseOf: 'cart_glimmer', safeEnd: true,
  },
  {
    id: 'whisper_lift', kind: 'lift', name: 'Whisper Lift', verb: 'Ride the lift up to Silverbough',
    from: 'liftbase', to: 'lifttop', fromAlong: 4, toBack: 8, unlock: 'mq7_silverbough:ascent', speed: 7, ease: 2.5, safeEnd: true,
  },
  {
    id: 'whisper_lift_down', kind: 'lift', name: 'Whisper Lift', verb: 'Ride the lift down to the forest',
    from: 'lifttop', to: 'liftbase', unlock: 'mq7_silverbough:ascent', speed: 7, ease: 2.5, reverseOf: 'whisper_lift', safeEnd: true,
  },
  {
    id: 'deep_lift', kind: 'lift', name: 'The Deep Lift', verb: 'Ride the deep lift down',
    from: 'deeplift', to: 'deep_l1', fromOff: [5, 0, 0], toOff: [5, 0, 0], unlock: 'mq8_seed:descend', speed: 7, ease: 2.5,
  },
  {
    id: 'deep_lift_up', kind: 'lift', name: 'The Deep Lift', verb: 'Ride the deep lift up',
    from: 'deep_l1', to: 'deeplift', unlock: 'mq8_seed:descend', speed: 7, ease: 2.5, reverseOf: 'deep_lift', safeEnd: true,
  },
  {
    id: 'canoe_run', kind: 'canoe', name: 'Alder Canoe', verb: 'Paddle down the river',
    // it comes in to the bank short of the old bridge: a giant stands in the river by the bridge
    from: 'mill', to: 'old_bridge', unlock: 'sq_canoe:canoe', speed: 7, ease: 2, toBack: 24,
  },
  {
    id: 'zip_crag', kind: 'zip', name: 'Fire-Line', verb: 'Ride the zipline down',
    from: 'lookout_top', to: 'sawmill', fromOff: [-1, 0, 5], toOff: [4, 0, -28], unlock: 'sq_zipline:ride', speed: 18, ease: 1,
  },
];

export const RIDE_BY_ID: Record<string, RideDef> = Object.fromEntries(RIDES.map((r) => [r.id, r]));
