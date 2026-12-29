// What nobody can stand on or bump into, though it is drawn with the props: cloth and still water. The cook makes everything drawn solid
// but what its material's name calls water, so these parts get a material of their own (src/convert.ts).
type Box = [number, number, number, number, number, number];
const SOFT: Box[] = [];
/** Runs `build` and remembers the box round what it adds. */
export function soft(m: { pos: number[] }, build: () => void): void {
  const from = m.pos.length, b: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; build();
  for (let i = from; i < m.pos.length; i++) { const k = i % 3; b[k] = Math.min(b[k]!, m.pos[i]! - .02); b[k + 3] = Math.max(b[k + 3]!, m.pos[i]! + .02); }
  if (m.pos.length > from) SOFT.push(b);
}
const CORNERS = new Set<string>(), corner = (x: number, y: number, z: number): string => `${Math.fround(x)} ${Math.fround(y)} ${Math.fround(z)}`;
/** The same for what lies aslant or close to things that hold: remembers its corners and not the box round them. */
export function past(m: { pos: number[] }, build: () => void): void {
  const from = m.pos.length; build();
  for (let i = from; i < m.pos.length; i += 3) CORNERS.add(corner(m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!));
}
/** Does a triangle lie in one of those boxes, or is it one of those shapes' own, by its three corners? */
export const isSoft = (corners: readonly (readonly [number, number, number])[]): boolean => corners.every((c) => CORNERS.has(corner(...c))) || SOFT.some((b) => corners.every(([x, y, z]) => x >= b[0] && x <= b[3] && y >= b[1] && y <= b[4] && z >= b[2] && z <= b[5]));
