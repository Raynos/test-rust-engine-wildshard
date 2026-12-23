/** What a zone's shaders hide by distance, which the painted look shows again. `hides`, an example of crates/cook, runs the shaders. */

/** Metres at which a mesh is wrong on one screen, first and last, or null where all is well. */
type Span = [number, number] | null;
/** `back`: it shows where its shader hides it. `lost`: it is gone where its shader shows it. */
export interface Hidden { mesh: string; material: string; copies: number; kind: 'back' | 'lost'; from: Record<string, Span> }

/** The tool looks as far as this. */
const FURTHEST = 940;
const SCREENS = ['720 rows', '1330 rows', '1964 rows'];

export function readHidden(text: string): Hidden[] {
  const list = JSON.parse(text) as Hidden[];
  if (!Array.isArray(list) || list.some((h) => typeof h.mesh !== 'string' || typeof h.from !== 'object')) throw new Error('not a list of hidden meshes');
  return list;
}

/** One line for each mesh: its name, from where it goes wrong, and what to do. */
export function hiddenFaults(list: Hidden[]): string[] {
  const metres = ([a, b]: [number, number]): string => b >= FURTHEST ? `from ${Math.round(a)} m` : `from ${Math.round(a)} to ${Math.round(b)} m`;
  return list.map((h) => {
    const bad = SCREENS.flatMap((s) => { const span = h.from[s]; return span ? [`${metres(span)} on ${s.replace(/^1(?=\d{3})/, '1,')}`] : []; });
    const least = h.from['least detail'], where = bad.length ? bad.join(', ') : least ? `${metres(least)}, but only with the least detail` : 'at some distances';
    if (h.kind === 'lost') return `"${h.mesh}" (material "${h.material}") should show, but is gone ${where}. The engine doesn't run zones' shaders that far out, and the cook paints what the shader gives at 400 m. ` +
      `Don't fade it by p.dist: use far(object, 'none', { gone: ... })`;
    return `"${h.mesh}" (material "${h.material}") is hidden by its shader but shows ${where}. The engine doesn't run zones' shaders that far out. ` +
      `If it should leave with distance, use far(object, 'none', { gone: ... }). If it stands in for something far away, leave it out: the cook makes coarser shapes itself`;
  });
}
