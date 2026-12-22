/**
 * Grapple hook rings out in the zone (world/west/grapple-hooks.ts): one ring each, hung on something that
 * already stands tall. Once the Grapple Course is finished the grapple fires at any of them in range, and
 * the course's own line swings the hero from it.
 *
 * Each ring is placed so the swing under it ends on open ground in the same place it started: the same
 * band (never over a dividing ridge or a sealed band gate), the same side of the Blast Wall, never on a
 * roof and never in a sealed court. Each was fired and swung from in the running game. `x, y, z` is the
 * ring itself (world metres); `on` is the thing it hangs on; `area` is where that is.
 */
export interface HookPoint { x: number; y: number; z: number; on: string; area: string }

export const HOOKS: HookPoint[] = [
  // Climb Yard
  { x: -204, y: 15, z: -60, on: 'Climb Yard tower', area: 'Climb Yard' },
  // The Rock
  { x: -168, y: 38.4, z: -196, on: 'the Rock, east cliff lip', area: 'The Rock' },
  { x: -196, y: 38.5, z: -172, on: 'the Rock, north cliff lip', area: 'The Rock' },
  // Riding Course
  { x: -150, y: 12.8, z: 31, on: 'windmill', area: 'Riding Course' },
  // Lakeshore
  { x: -136, y: 10.8, z: 147, on: 'Lakeshore Beacon', area: 'Lakeshore' },
  // Hoverboard Park
  { x: -117, y: 13.6, z: 179, on: 'bottle kiln chimney', area: 'Hoverboard Park' },
  // North Road
  { x: -13.5, y: 11.4, z: -138, on: 'North Road Beacon', area: 'North Road' },
  // South Road
  { x: -13.5, y: 11.7, z: 146, on: 'South Road Beacon', area: 'South Road' },
  // Brasswick
  { x: -66.5, y: 13, z: 1, on: 'clock tower, east face', area: 'Brasswick' },
  { x: -79, y: 13, z: 1, on: 'clock tower, west face', area: 'Brasswick' },
  { x: -108, y: 11, z: 0, on: 'West Gate arch', area: 'Brasswick' },
  { x: -22, y: 11.1, z: -46, on: 'North Gate arch', area: 'Brasswick' },
  { x: -22, y: 11.1, z: 46, on: 'South Gate arch', area: 'Brasswick' },
  { x: -34, y: 12, z: -12, on: 'zipline landing gantry', area: 'Brasswick' },
  { x: -108, y: 11, z: -46, on: 'north-west bastion', area: 'Brasswick' },
  { x: -108, y: 11.2, z: 46, on: 'south-west bastion', area: 'Brasswick' },
  { x: -83, y: 11.2, z: 46.5, on: 'Stable Gate arch', area: 'Brasswick' },
  // North Road
  { x: -16.5, y: 16, z: -69, on: 'wagon repair hall, west gable', area: 'North Road' },
  // Crate Fields
  { x: 99, y: 12.5, z: -12, on: 'Great Stack jib', area: 'Crate Fields' },
  { x: 85, y: 9.6, z: -11, on: 'Great Stack, west face', area: 'Crate Fields' },
  { x: 61.5, y: 9.2, z: -16.8, on: 'Tallyline Post signal mast', area: 'Crate Fields' },
  // Pallet Docks
  { x: 49, y: 14.5, z: 152, on: 'dock crane tower', area: 'Pallet Docks' },
  { x: 78.8, y: 13.5, z: 99, on: 'Berth Nine signal mast', area: 'Pallet Docks' },
  { x: 102, y: 10.7, z: 125, on: 'dock shed gable', area: 'Pallet Docks' },
  { x: 71, y: 10.3, z: 197, on: 'slip crane', area: 'Pallet Docks' },
  // Plumb Heights
  { x: 206, y: 25.6, z: 165, on: 'the Great Plumb, south leg', area: 'Plumb Heights' },
  { x: 169.2, y: 18.6, z: 138.5, on: 'Benchmark Camp signal mast', area: 'Plumb Heights' },
  { x: 183.6, y: 23.8, z: 182.5, on: 'survey mast', area: 'Plumb Heights' },
  { x: 152.2, y: 18, z: 197, on: 'survey mast', area: 'Plumb Heights' },
  { x: 204.9, y: 19.3, z: 133, on: 'survey mast', area: 'Plumb Heights' },
  { x: 189.6, y: 17.4, z: 199, on: 'survey mast', area: 'Plumb Heights' },
  { x: 218, y: 16, z: 143.5, on: 'survey mast', area: 'Plumb Heights' },
  // The Slagworks
  { x: 168, y: 14.5, z: 17, on: 'tall furnace stack', area: 'The Slagworks' },
  { x: 157.8, y: 12.6, z: 21, on: 'short furnace stack', area: 'The Slagworks' },
  { x: 193.8, y: 11.3, z: -17.5, on: 'Cinder Gate signal mast', area: 'The Slagworks' },
  { x: 176, y: 11.9, z: -58, on: 'Slagworks Beacon', area: 'The Slagworks' },
  // Rivet Row
  { x: 205, y: 15.3, z: -120, on: 'slipway hammerhead crane', area: 'Rivet Row' },
  { x: 194, y: 14.4, z: -110, on: 'slipway gantry', area: 'Rivet Row' },
  { x: 188.8, y: 11.7, z: -167.8, on: 'Lineman\'s Rest signal mast', area: 'Rivet Row' },
  { x: 150, y: 14.3, z: -147, on: 'rib yard crane', area: 'Rivet Row' },
  // Arc Field
  { x: 56, y: 15, z: -150, on: 'the Great Coil', area: 'Arc Field' },
  { x: 98.7, y: 11.3, z: -104.5, on: 'lightning arrestor', area: 'Arc Field' },
  { x: 67.8, y: 11.4, z: -131.5, on: 'lightning arrestor', area: 'Arc Field' },
  { x: 91, y: 11.7, z: -147.5, on: 'lightning arrestor', area: 'Arc Field' },
];
