// Cut: the map screen. The canopy town paints a faint copy of the forest map on its own map, which is never drawn in the world.
export const baseMap = (): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = c.height = 16; return c; };
