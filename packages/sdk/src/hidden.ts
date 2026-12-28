/** What a zone's shaders hide by distance, which the painted look shows again. `hides`, an example of crates/cook, runs the shaders. */

/** Metres at which a mesh is wrong on one screen, first and last, or null where all is well. */
type Span = [number, number] | null;
/** `back`: it shows where its shader hides it. `lost`: it is gone where its shader shows it. */
export interface Hidden { mesh: string; material: string; copies: number; kind: 'back' | 'lost'; from: Record<string, Span> }

/** A material whose colour goes on changing with the distance alone. `shift`: by how much of 255, at the metres where shaders may end, against where the cook paints. */
export interface Haze { material: string; shader: string; kind: 'haze'; shift: Record<string, number>; lines: string[] }

/** The tool looks as far as this. */
const FURTHEST = 940;
const SCREENS = ['phones and low graphics', '720 rows', '1080 rows'];

export function readHidden(text: string): (Hidden | Haze)[] {
  const list = JSON.parse(text) as (Hidden | Haze)[];
  const known = (h: Hidden | Haze): boolean => h.kind === 'haze' ? typeof h.material === 'string' && !!h.shift && typeof h.shift === 'object' && Array.isArray(h.lines) : typeof h.mesh === 'string' && !!h.from && typeof h.from === 'object';
  if (!Array.isArray(list) || !list.every(known)) throw new Error('not a list of what shaders do by distance');
  return list;
}

function hazeFault(h: Haze): string {
  const by = Object.entries(h.shift).sort(([a], [b]) => +a - +b).map(([metres, v]) => `${Math.round(v)} at ${metres} m`).join(', ');
  return `The colour of material "${h.material}" (shader "${h.shader}") goes on changing with the distance alone, by ${by} (of 255). The cook paints things as they look from 400 m, so they jump where the shader ends. ` +
    `Leave haze to zone.fog({ ... }), and let fine detail fade before 60 m.${h.lines.length ? ` These lines use the distance:${h.lines.map((l) => `\n    ${l}`).join('')}` : ''}`;
}

/** For each mesh or material: its name, where it goes wrong, and what to do. */
export function hiddenFaults(list: (Hidden | Haze)[]): string[] {
  const metres = ([a, b]: [number, number]): string => b >= FURTHEST ? `from ${Math.round(a)} m` : `from ${Math.round(a)} to ${Math.round(b)} m`;
  return list.map((h) => {
    if (h.kind === 'haze') return hazeFault(h);
    const bad = SCREENS.flatMap((s) => { const span = h.from[s]; return span ? [`${metres(span)} on ${s.replace(/^1(?=\d{3})/, '1,')}`] : []; });
    const least = h.from['least detail'], where = bad.length ? bad.join(', ') : least ? `${metres(least)}, but only with the least detail` : 'at some distances';
    if (h.kind === 'lost') return `"${h.mesh}" (material "${h.material}") should show, but is gone ${where}. The engine doesn't run zones' shaders that far out, and the cook paints what the shader gives at 400 m. ` +
      `Don't fade it by p.dist: use far(object, 'none', { gone: ... })`;
    return `"${h.mesh}" (material "${h.material}") is hidden by its shader but shows ${where}. The engine doesn't run zones' shaders that far out. ` +
      `If it should leave with distance, use far(object, 'none', { gone: ... }). If it stands in for something far away, leave it out: the cook makes coarser shapes itself`;
  });
}
