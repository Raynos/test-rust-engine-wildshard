// Functions written as WGSL text: the author's own (`wgslFn`) and the engine's helpers.
import { Build, ShaderError, type Fn } from './ir.ts';
import { Exec } from './lang/exec.ts';
import { parse } from './lang/parse.ts';
import { HELPERS, HELPERS_WGSL } from './prelude.ts';

/** Every function of a WGSL text, by name. Finished functions it may call go in `use`. */
export function readWgsl(source: string, where: string, use: readonly Fn[] = []): Map<string, Fn> {
  const unit = parse(source, 'wgsl', where), out = new Map<string, Fn>();
  if (!unit.fns.length) throw new ShaderError('there is no function here', where);
  const lent = new Map([...ENGINE(), ...use.map((f) => [f.name, f] as const)]);
  for (const f of unit.fns) {
    if (unit.fns.some((g) => g !== f && g.name === f.name)) throw new ShaderError(`"${f.name}" is written twice`, where);
    if (f.name.startsWith('ws_') && where !== 'prelude') throw new ShaderError(`"${f.name}": names starting with ws_ belong to the engine`, `${where}, line ${f.at}`);
  }
  const ex = new Exec({ glsl: false, B: new Build(), unit, where, global: () => undefined, lent });
  for (const f of unit.fns) {
    if (!ex.pure(f)) ex.fnOf(f); // running it names the very thing that isn't allowed
    if (!ex.pure(f)) throw new ShaderError(`"${f.name}" must take and return plain numbers and vectors, and read nothing else`, `${where}, line ${f.at}`);
    out.set(f.name, ex.fnOf(f));
  }
  return out;
}

let engine: Map<string, Fn> | undefined, sky: Fn | undefined, opening = false;
/** The engine's ws_ helpers as graph functions. */
export function ENGINE(): Map<string, Fn> {
  if (engine || opening) return engine ?? new Map();
  opening = true;
  const all = readWgsl(HELPERS_WGSL, 'prelude');
  engine = new Map(HELPERS.map((n) => [n, { ...all.get(n)!, engine: true, key: `engine ${n}` }]));
  sky = { ...all.get('ws_sky')!, name: 'sky' };
  opening = false;
  return engine;
}
/** The sky's plain gradient: (zenith, horizon, ground, direction). */
export const SKY = (): Fn => { ENGINE(); return sky!; };
