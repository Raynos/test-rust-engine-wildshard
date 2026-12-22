/** The opening arena and the people watching it from the sheltered shoulder. */
export const IMRA_WRECK = { x: 1.12, z: 217.69, yaw: -1.38 };
export const IMRA_WRECK_APPROACH = { x: 2.72, z: 216.83 };
export const ORUN_WRECK = { x: -3.8, z: 216.3 };
export const ORUN_WRECK_PATH = { x: -5.6, z: 198.9 };
export const WRECK_WATER_CART = { x: 13, z: 208 };
export const WRECK_WATCH = { x: 9, z: 208 };

/** The three hulls stop the courier and the pack at the same pieces of timber. */
export const CHASSIS = { hx:.85, hy:.7, hz:1.4 };
export const WRECK_WAGON_LAYOUT = [
  { dx:1.6,dz:0,yaw:.5,lean:-.31,pitch:.116,seed:32410,load:'water',lost:1 },
  { dx:-7,dz:9,yaw:2.2,lean:.26,pitch:.087,seed:6704,load:'salt',lost:-1 },
  { dx:6,dz:14,yaw:-.6,lean:.36,pitch:.10,seed:527,load:'empty',lost:-1 },
] as const;
