// What a zone's shader does in high graphics alone.
import { ZoneError } from './errors.ts';

const HIGH = '/*ws_high*/', LOW = '/*ws_low ', END = '*/';
/**
 * WGSL that only runs in high graphics, for `wgsl({ code })`. `low` stands there in low ones, on phones: nothing if left out.
 *
 *     s.glow = col * light ${high(`+ leaf_sheen(p, n)`)};
 *
 * In high graphics the shader is to the byte what it would be without this, and in low ones the card never sees what is left
 * out. Both have to be whole for themselves, and a table of numbers stays in one piece. How a point moves and where a leaf
 * has holes must not differ: distances, shadows and far shapes are worked out once, by the high text.
 */
export function high(code: string, low = ''): string {
  const fail = (reason: string, fix: string): never => { throw new ZoneError('high()', reason, fix); };
  for (const text of [code, low]) if (/\/\*|\*\/|\*$/.test(text)) fail('its text has a /* or a */, or ends with a *', 'write comments with //, each on a line of its own, and use high() once and not inside itself');
  if (/\/\/[^\n]*$/.test(low)) fail('what stands there in low graphics ends with a comment', 'end that line, or what comes after it is a comment too');
  return `${HIGH}${code}${LOW}${low}${END}`;
}
/** A shader's text as the card gets it in high or in low graphics: `for_graphics` in crates/gpu/src/wgsl.rs. */
export const forGraphics = (code: string, low: boolean): string => code.replace(/\/\*ws_high\*\/([^]*?)\/\*ws_low ([^]*?)\*\//g, (_all, dear: string, cheap: string) => (low ? cheap : dear));
