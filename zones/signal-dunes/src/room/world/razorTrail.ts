/** Windward stone and packed sand on the existing northeast slope of the Razor. */
export const RAZOR_TRAIL = [[-156, 78], [-154, 76], [-152, 78], [-152, 96], [-154, 98], [-154, 124], [-160, 130]] as const;
export const RAZOR_TRAIL_HALF_WIDTH = 2.4;

/** Lower turning line from Lastwater, past Bone Road Camp to the level step-off. */
export const RAZOR_RIDE_STOP = { x: -157.08, z: 75.1 };
export const RAZOR_WAYMARKS = [
  { x: -47, z: 12, out: 'Leave town along the Bone Road', back: 'Enter Lastwater by the Bone Road' },
  { x: -58.5, z: 13, out: 'Stay on the packed Bone Road', back: 'Stay on the packed Bone Road' },
  { x: -108, z: 20, out: 'Turn at the Bone Road pennant', back: 'Return past Bone Road Camp' },
  { x: -145, z: 40, out: 'Follow the pennants across the low sand', back: 'Follow the pennants back to camp' },
  { x: -164, z: 49, out: 'Curve around the dune’s nose', back: 'Follow the low side of the dune' },
  { x: -163, z: 64, out: 'Follow the pale stakes', back: 'Leave the Razor by the pale stakes' },
  { ...RAZOR_RIDE_STOP, out: 'Ride to the windward shoulder', back: 'Leave by the windward shoulder' },
] as const;

/** The low contour from the Threadneedle runout to the bank above the Erg Spire. */
export const ERG_RUNOUT = [[-128, 116], [-126, 125], [-128, 133], [-130.7, 141.9], [-138, 150], [-149.4, 160.2], [-164, 179]] as const;

/** Stone showing through the lower bank where the Arch foot meets the old track. */
export const THREADNEEDLE_TRAVERSE = [[-107.9,117.6],[-112.2,119.1],[-118.4,120.0],[-125.4,121.4]] as const;

/** The shoulder beyond the eye. Keep clear of the tall east pier before turning north. */
export const THREADNEEDLE_EAST_ARC = [[-98.5,117.1],[-99,120.8],[-104.5,122.6],[-107.25,120.25]] as const;

export function razorTrailDistance(x: number, z: number): number {
  return x < -165 || x > -146 || z < 69 || z > 137 ? Infinity : trailDistance(x,z,RAZOR_TRAIL);
}

export function threadneedleTraverseDistance(x: number, z: number): number {
  return x < -129 || x > -104 || z < 114 || z > 125 ? Infinity : trailDistance(x,z,THREADNEEDLE_TRAVERSE);
}

function trailDistance(x: number, z: number, trail: ReadonlyArray<readonly [number,number]>): number {
  let best = Infinity;
  for (let i = 1; i < trail.length; i++) {
    const [ax, az] = trail[i - 1], [bx, bz] = trail[i];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const qx = x - ax - t * dx, qz = z - az - t * dz;
    best = Math.min(best, qx * qx + qz * qz);
  }
  return Math.sqrt(best);
}
