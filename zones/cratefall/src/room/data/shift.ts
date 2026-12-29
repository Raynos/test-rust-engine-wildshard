import { CAST_MARK, DRIVE_MARK, SPAN } from './rescue.ts';
import { GAUNTLET } from '../world/layout.ts';

/** Main-road work sites. X and Z are the feet of the furniture. The blueprints
 * face +Z. Walkers target the clear apron in front, never a collider centre. */
export type Station = {
  flag: string;
  quest: string;
  x: number;
  z: number;
  yaw: number;
  /** The built deck's height, for a station on a raised floor. */
  floor?: number;
  action: string;
  result: string;
} & ({ apron: number; mark?: never } | { mark: { x: number; z: number; radius: number }; apron?: never });

/** Contact time for machinery that has to travel before its report is true. */
export const CONTACT_TIME: Partial<Record<string, number>> = {
  shift_props: .96, shift_splice: .52, shift_relay: .52,
};

/** Inside Court I, along the south wall beside the entrance. Hob stands on the same paving. */
export const CREW_ROLL = {
  x: GAUNTLET.courts[0].x + 5.8, z: GAUNTLET.z + GAUNTLET.size / 2 - 1.55,
  floor: GAUNTLET.y + .37, yaw: Math.PI, apron: 1.55,
};

export const STATIONS: readonly Station[] = [
  { flag: 'shift_stack', quest: 'q_411', x: 64, z: 34, yaw: Math.PI / 2, apron: 2.2,
    action: 'Check the case seals', result: 'Unopened. The top crate takes the weight of the roof.' },
  { flag: 'shift_hob', quest: 'q_bigpallet', x: SPAN.x, z: SPAN.z, yaw: 0, mark: CAST_MARK,
    action: 'Throw Hob the line', result: 'Hob is clear. Drive the yellow wedge.' },
  { flag: 'shift_wedge', quest: 'q_bigpallet', x: SPAN.shoe, z: SPAN.z, yaw: 0, mark: DRIVE_MARK,
    action: 'Drive in the wedge', result: 'The timbers stop moving. Hob keeps the spare.' },
  { flag: 'shift_lens', quest: 'q_prime', x: 179, z: 133.5, yaw: Math.PI / 2, apron: 1.4,
    action: 'Turn the survey sight', result: 'Bearing NW. A white line runs beyond yesterday’s pencil mark.' },
  { flag: 'shift_bypass', quest: 'q_slag', x: 185, z: -34, yaw: 0, apron: 1.6,
    action: 'Open the red bypass', result: 'Pressure steady. The jack will hold without Slag.' },
  { flag: 'shift_vault_log', quest: 'q_vault', x: 205, z: 13, yaw: 0, apron: 1.5,
    action: 'Read the duty log', result: 'HOLD UNTIL RELIEVED · signed Brask. All-clear filed the same day.' },
  { flag: 'shift_props', quest: 'q_reliable', x: 147, z: -156, yaw: 0, apron: 1.8,
    action: 'Wind up the roof jack', result: 'The load is on our props. Old Reliable can stand down.' },
  { flag: 'shift_splice', quest: 'q_arc', x: 96, z: -157, yaw: Math.PI, apron: 1.6,
    action: 'Splice the copper line', result: 'A pulse runs down the wire to the relay.' },
  { flag: 'shift_relay', quest: 'q_arc', x: 61, z: -137, yaw: Math.PI, apron: 1.6,
    action: 'Close the relay', result: 'Brask, over the wire — “The crew made it out.”' },
  { flag: 'shift_crew', quest: 'q_gauntlet', ...CREW_ROLL,
    action: 'Stamp the crew roll', result: 'Hob’s thumbprint seals the crew roll.' },
  { flag: 'shift_tag', quest: 'q_foreman', x: 70, z: -125, yaw: Math.PI / 2, apron: 1.4,
    action: 'Take the last tag', result: 'The last brass tag says BRASK.' },
];
