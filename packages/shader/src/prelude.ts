// The engine's WGSL, read from the engine: what a shader is checked and drawn with here is what it
// runs with there.
import { readFileSync } from 'node:fs';
import { ShaderError } from './ir.ts';

/** The noise helpers and the plain sky. crates/gpu includes this file, so it exists once. */
export const HELPERS_WGSL: string = readFileSync(new URL('../prelude/helpers.wgsl', import.meta.url), 'utf8');
/** The helpers a zone may call by name. */
export const HELPERS = ['ws_hash2', 'ws_hash3', 'ws_noise2', 'ws_noise3', 'ws_fbm2'];

const texts = new Map<string, string>();
/** One of the engine's own files in crates/gpu/src/wgsl. */
export function engineText(name: string): string {
  let t = texts.get(name);
  if (t === undefined) {
    try { t = readFileSync(new URL(`../../../crates/gpu/src/wgsl/${name}.wgsl`, import.meta.url), 'utf8'); } catch { throw new ShaderError(`the engine's ${name}.wgsl is missing: it should be in crates/gpu/src/wgsl`); }
    texts.set(name, t);
  }
  return t;
}
