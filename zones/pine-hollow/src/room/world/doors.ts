// Doors join places that are not joined by walkable ground: the gate into the mines, the root door,
// sap lifts inside the Heartpine. Sites register them; main.ts shows the prompt and runs the fade.
export interface Door {
  id: string;
  x: number; y: number; z: number;
  /** facing of someone who has just come out of this door (CameraRig yaw) */
  yaw: number;
  /** prompt reach */
  r: number;
  label: string;
  /** id of the door you come out of */
  to: string;
  /** interact-target ref that must be spent before the door opens, and what to say until then */
  lock?: string; lockedLabel?: string;
}

export const DOORS: Door[] = [];
export function addDoor(d: Door): void { const i = DOORS.findIndex((o) => o.id === d.id); if (i >= 0) DOORS[i] = d; else DOORS.push(d); }
export function door(id: string): Door | undefined { return DOORS.find((d) => d.id === id); }

/** Ride paths (feet positions) authored by the sites; applied to the director at boot. */
export const RIDE_PATHS: Record<string, [number, number, number][]> = {};
