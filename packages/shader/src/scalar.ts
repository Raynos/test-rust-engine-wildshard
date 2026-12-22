// The scalar operations every shader is made of in the end. One table defines what each one
// computes on the CPU, so constant folding, the evaluator and the exported tape can't disagree.
// Registers hold 32 bits: floats as f32, ints and bools as a signed 32-bit integer.

export type Reg = 'f' | 'i';

export interface ScalarOp { code: number; arity: number; in: Reg; out: Reg; js: (a: string, b: string, c: string) => string }

const F = (x: string) => `F(${x})`;
const rows: [string, number, Reg, Reg, ScalarOp['js']][] = [
  ['fadd', 2, 'f', 'f', (a, b) => F(`${a}+${b}`)],
  ['fsub', 2, 'f', 'f', (a, b) => F(`${a}-${b}`)],
  ['fmul', 2, 'f', 'f', (a, b) => F(`${a}*${b}`)],
  ['fdiv', 2, 'f', 'f', (a, b) => F(`${a}/${b}`)],
  ['fneg', 1, 'f', 'f', (a) => `(-${a})`],
  ['fabs', 1, 'f', 'f', (a) => `Math.abs(${a})`],
  ['ffloor', 1, 'f', 'f', (a) => `Math.floor(${a})`],
  ['fceil', 1, 'f', 'f', (a) => `Math.ceil(${a})`],
  ['ftrunc', 1, 'f', 'f', (a) => `Math.trunc(${a})`],
  ['fround', 1, 'f', 'f', (a) => `E(${a})`], // half to even, as WGSL's round
  ['fsqrt', 1, 'f', 'f', (a) => F(`Math.sqrt(${a})`)],
  ['fsin', 1, 'f', 'f', (a) => F(`Math.sin(${a})`)],
  ['fcos', 1, 'f', 'f', (a) => F(`Math.cos(${a})`)],
  ['ftan', 1, 'f', 'f', (a) => F(`Math.tan(${a})`)],
  ['fasin', 1, 'f', 'f', (a) => F(`Math.asin(${a})`)],
  ['facos', 1, 'f', 'f', (a) => F(`Math.acos(${a})`)],
  ['fatan', 1, 'f', 'f', (a) => F(`Math.atan(${a})`)],
  ['fatan2', 2, 'f', 'f', (a, b) => F(`Math.atan2(${a},${b})`)],
  ['fexp', 1, 'f', 'f', (a) => F(`Math.exp(${a})`)],
  ['flog', 1, 'f', 'f', (a) => F(`Math.log(${a})`)],
  ['fpow', 2, 'f', 'f', (a, b) => F(`Math.pow(${a},${b})`)],
  ['fmin', 2, 'f', 'f', (a, b) => `Math.min(${a},${b})`],
  ['fmax', 2, 'f', 'f', (a, b) => `Math.max(${a},${b})`],
  ['flt', 2, 'f', 'i', (a, b) => `(${a}<${b}?1:0)`],
  ['fle', 2, 'f', 'i', (a, b) => `(${a}<=${b}?1:0)`],
  ['feq', 2, 'f', 'i', (a, b) => `(${a}===${b}?1:0)`],
  ['iadd', 2, 'i', 'i', (a, b) => `(${a}+${b}|0)`],
  ['isub', 2, 'i', 'i', (a, b) => `(${a}-${b}|0)`],
  ['imul', 2, 'i', 'i', (a, b) => `Math.imul(${a},${b})`],
  ['idiv', 2, 'i', 'i', (a, b) => `(${b}===0?${a}:${a}/${b}|0)`],
  ['irem', 2, 'i', 'i', (a, b) => `(${b}===0?0:${a}%${b}|0)`],
  ['udiv', 2, 'i', 'i', (a, b) => `(${b}===0?${a}:(${a}>>>0)/(${b}>>>0)|0)`],
  ['urem', 2, 'i', 'i', (a, b) => `(${b}===0?0:(${a}>>>0)%(${b}>>>0)|0)`],
  ['iand', 2, 'i', 'i', (a, b) => `(${a}&${b})`],
  ['ior', 2, 'i', 'i', (a, b) => `(${a}|${b})`],
  ['ixor', 2, 'i', 'i', (a, b) => `(${a}^${b})`],
  ['ishl', 2, 'i', 'i', (a, b) => `(${a}<<${b})`],
  ['ishr', 2, 'i', 'i', (a, b) => `(${a}>>${b})`],
  ['ushr', 2, 'i', 'i', (a, b) => `(${a}>>>${b}|0)`],
  ['ilt', 2, 'i', 'i', (a, b) => `(${a}<${b}?1:0)`],
  ['ult', 2, 'i', 'i', (a, b) => `(${a}>>>0<${b}>>>0?1:0)`],
  ['ieq', 2, 'i', 'i', (a, b) => `(${a}===${b}?1:0)`],
  ['f2i', 1, 'f', 'i', (a) => `(Math.max(-2147483648,Math.min(2147483647,Math.trunc(${a})))|0)`],
  ['f2u', 1, 'f', 'i', (a) => `(Math.max(0,Math.min(4294967295,Math.trunc(${a})))|0)`],
  ['i2f', 1, 'i', 'f', (a) => F(a)],
  ['u2f', 1, 'i', 'f', (a) => F(`${a}>>>0`)],
  ['f2bits', 1, 'f', 'i', (a) => `B(${a})`],
  ['bits2f', 1, 'i', 'f', (a) => `R(${a})`],
];
export const SCALAR: Record<string, ScalarOp> = {};
rows.forEach(([name, arity, i, o, js], at) => { SCALAR[name] = { code: at + 16, arity, in: i, out: o, js }; });
// select(cond, yes, no): the condition is an int register, the arms are of the named kind.
SCALAR.fsel = { code: 100, arity: 3, in: 'f', out: 'f', js: (c, a, b) => `(${c}?${a}:${b})` };
SCALAR.isel = { code: 101, arity: 3, in: 'i', out: 'i', js: (c, a, b) => `(${c}?${a}:${b})` };

export const JS_PRELUDE = `const F=Math.fround,f_=new Float32Array(1),i_=new Int32Array(f_.buffer);
const E=x=>{const r=Math.round(x);return Math.abs(x-Math.trunc(x))===.5&&r%2!==0?r-1:r};const B=x=>{f_[0]=x;return i_[0]};const R=x=>{i_[0]=x;return f_[0]};`;
const f32 = new Float32Array(1), i32 = new Int32Array(f32.buffer);
export const bitsOf = (x: number): number => { f32[0] = x; return i32[0]; };
export const floatOf = (x: number): number => { i32[0] = x; return f32[0]; };

const imm: Record<string, (a: number, b: number, c: number) => number> = {};
/** Runs one scalar operation now. */
export function run(name: string, a: number, b = 0, c = 0): number {
  const f = imm[name] ??= new Function(`${JS_PRELUDE}return (a,b,c)=>${SCALAR[name].js('a', 'b', 'c')}`)();
  return f(a, b, c);
}
