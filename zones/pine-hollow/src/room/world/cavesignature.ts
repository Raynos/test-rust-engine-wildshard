import type { SdfField } from './sdf.ts';
import type { Lamp } from './kit.ts';

/** Hash the actual mesher or bake inputs, including their ordering. */
function fingerprint(values: unknown): string {
  // Chrome and Node can differ in the final bits of trigonometric results.
  // Compare positions at a micrometre, below the precision of world vertices.
  const data = JSON.stringify(values, (_key, value) => typeof value === 'number'
    ? Math.round(value * 1e6) / 1e6 : value);
  let a = 2166136261, b = 5381;
  for (let i=0; i<data.length; i++) {
    const c=data.charCodeAt(i);
    a=Math.imul(a^c,16777619);
    b=Math.imul(b,33)^c;
  }
  return data.length+'-'+(a>>>0)+'-'+(b>>>0);
}
export function meshSignature(field: SdfField, cell: number): string {
  return fingerprint([field.toJSON(),cell,24,true]);
}
export function lightSignature(mesh: string, lights: readonly Pick<Lamp,'x'|'y'|'z'|'color'|'intensity'|'dist'>[], wrap: number): string {
  return fingerprint([mesh,wrap,lights.map(l=>[l.x,l.y,l.z,l.color,l.intensity,l.dist])]);
}
export function verifyCavePack(input: string, expected: string): void {
  if (input !== expected) throw new Error('Cave pack does not match the live mesh or lamp inputs');
}
