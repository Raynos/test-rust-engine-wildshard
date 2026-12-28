# @engine2/shader

Write a zone's shaders as typed graphs in TypeScript. You get back a checked, priced WGSL
function pair that fits [the contract](../../docs/architecture.md), section 5. The style is
three.js's TSL: nodes chain, and every mistake names your own line.

```ts
import { shader, positionWorld, origin, param, windSway, noise } from '@engine2/shader';

export const grass = shader('grass', {
  side: 'double',
  move: windSway({ amount: 0.2, height: 0.6 }),                       // metres, 2 at most
  color: positionWorld.y.sub(origin.y).div(0.6).saturate()
    .mix('#2f4a1c', param('tip', '#a8b860'))                          // t.mix(a, b)
    .mul(noise(positionWorld.xz.mul(0.4)).mix(0.8, 1.2)),
  roughness: 1,
});
```

The result is the SDK's `Shader`, so hand it to `surface()` with its fixed state:

```ts
import { surface } from '@engine2/sdk';
const mat = surface(grass, { tip: '#c0c870' }, grass.look);
```

`grass.module` is the contract's ShaderModule. `grass.info` has the cost, notes and the CPU form.

## The parts of a shader

| Part | Meaning |
|---|---|
| `color` | Albedo; the engine lights it |
| `light` | Or this: finished light from your own lighting |
| `normal` `roughness` `metalness` | World space; default 0.9 rough, 0 metal |
| `emissive` | Light it gives off |
| `opacity` | Needs `alpha: 'mask'`, `'blend'` or `'add'` |
| `move` | How far each point moves, in metres |
| `side` `alpha` `cutoff` | Fixed state |
| `screen` | `'refract'` or `'mirror'`, needed by `screen()` |
| `fog: false` | The shader does its own fog |
| `maxOffset` | Movement limit when it can't be proved |
| `ground: true` | The zone's one large shader |

Give `color` or `light`, never both. The engine adds fog and exposure to both; `fog: false` leaves
only the exposure.

## What a shader can read

| Node | Meaning |
|---|---|
| `positionWorld` | Zone metres, after movement in a surface |
| `normalWorld` `uv()` | Normal faces you on double-sided surfaces |
| `pointColor` | Point colour x tint; `w` is the tint's opacity |
| `viewDirection` `eyeDistance` `eyePosition` | Surface to eye |
| `airDistance` | The part of `eyeDistance` inside the zone's box: for your own fog |
| `sunVisibility` `skyVisibility` | Baked, 0 to 1 |
| `time` `seed` `origin` `frontFacing` | Seconds; 0 to 1 a copy; its place |
| `pixelPosition` | Pixel on screen, for dither; 0 in the far bake |
| `zone.sunDirection`, `.sunColor`, `.skyZenith` ... | The space's light |
| `param(name, value, { min, max })` | A setting; number, list or colour |
| `live(name)` | A number the running game changes |
| `attribute(name, type)` | Point data; four numbers in all |
| `texture(name, uv?, options?)` | A picture, blurred to fit the pixel |
| `screen(bend?)` | The picture behind it, or the mirror's |

Movement can't read textures, `sunVisibility`, `skyVisibility`, `viewDirection`,
`eyeDistance` or `airDistance`.
A live value is set by name in the material: `surface(sea, { tide: zone.live('tide', 0) })`.
A texture with `{ layer, layers: 4 }` takes slots `name.0` to `name.3`.

## Chaining

`a.add(b)`, `sub mul div mod pow min max`, `x.smoothstep(lo, hi)`, `x.step(edge)`, `x.clamp(lo, hi)`,
`saturate oneMinus negate abs floor fract sin cos exp log sqrt`, `dot cross length distance
normalize reflect`, `a.lessThan(b).select(yes, no)`, `and or not`, `.xz`, `.rgb`, `.ddx() .ddy()`.
Numbers spread over vectors. `'#rrggbb'` works wherever a vec3 does. Dividing by zero, powers of
negative numbers and normalizing nothing are all made safe.

## Ready-made pieces

`noise hash fbm ridged cells` · `triplanar bumpNormal normalMap fresnel` · `gust windSway waves` ·
`toonRamp toonBands` · `sunFacing ambient matteLight sunHighlight skyColor fogAmount faceSign`

```ts
// toon light: the engine's own formula with a stepped sun
shader('toon', { light: matteLight(texture('paint').rgb, { facing: toonRamp(sunFacing(), 3) }) });

// water: waves move it, the picture behind it bends, the sky reflects
const w = waves([{ height: 0.3, length: 12, direction: [1, 0.2] }]);
shader('water', {
  alpha: 'blend', screen: 'refract', move: w.offset,
  light: fresnel(5, w.normal).mix(screen(w.normal.xz.mul(0.05)), '#8fb8c8'),
});
```

A sky shader is an ordinary `shader()` with `light`: `normalWorld` is the way you look. It belongs
to a material like any other, so it can have params, textures and live values.

## Loops and raw WGSL

```ts
const s = loop(8, { p: positionWorld.xz, sum: float(0) }, (a, i) => ({
  p: a.p.mul(1.7), sum: a.sum.add(noise(a.p).div(i.toFloat().add(1))),
}));

const swirl = wgslFn<'float'>(`fn swirl(p: vec2f, t: f32) -> f32 {
  var s = 0.0;
  for (var i = 0; i < 6; i++) { s += sin(p.x * f32(i) + t); }
  return s;
}`);
swirl(positionWorld.xz, time)
```

Loops run a fixed 1 to 16 times. A `wgslFn` takes and returns numbers and vectors, and may use
helpers written above it and the engine's `ws_` noise. It can't touch bindings, buffers, pointers,
derivatives or `discard`. It is read into the same graph, so it is priced and runs on the CPU too.

## Limits

| | Aim | One `ground` shader | A group |
|---|---|---|---|
| Steps | 600 | 1,200 | 1,200 |
| Textures | 8 | 16 | |
| WGSL | | | 64 KiB, 8 shaders |

A zone has 8 groups at most and should aim for 4. Only shaders with the same `alpha`, `side` and
use of `screen` can share a group. `groupShaders(list)` packs them and says what is over and why.
Movement is proved from the graph where it can be; give params and attributes a `min` and `max`
to help. Otherwise it is held to `maxOffset`, and `info.notes` says so.

## Checking

```ts
import { checkGroups, compareWithGpu, Chrome } from '@engine2/shader/check';
const chrome = await Chrome.start();
const report = await checkGroups([grass, water], chrome);   // naga, then compiled and drawn, timed
const drift = await compareWithGpu([grass, water], chrome); // CPU evaluator against the GPU
await chrome.stop();
```

## Porting GLSL

```ts
import { fromGlsl, fromPatch, glslFn, glslToWgsl, noFog } from '@engine2/shader/port';

const r = fromGlsl('ribbon', vertexText, fragmentText, {
  alpha: 'blend',
  uniforms: { uTime: time, uSunDir: zone.sunDirection, uGhost: 0 },   // nodes or constants
  attributes: { aRoot: origin },
  replace: { ...noFog('applyFog'), getShadow: () => sunVisibility },
});
r.shader;   // there only if nothing is left to do
r.todo;     // [{ stage, line, what }]: what a person must finish
r.changes;  // what works a little differently, and where the mesh must store its data
r.fill;     // params that start at 0 because GLSL doesn't say their value
```

| Call | Takes |
|---|---|
| `fromGlsl(name, vertex, fragment, options)` | A whole ShaderMaterial |
| `fromPatch(name, onBeforeCompile, options)` | A patched standard material |
| `glslFn(code)` | GLSL functions; the last is the node |
| `glslToWgsl(code, { prefix })` | The same, as WGSL text to paste |
| `fromOldGraph(name, graph)` | A graph of the old engine |

- Give constants for uniforms that never change. Code behind a constant `if` disappears.
- One GLSL program often draws many kinds of thing, picked by a number in the points. Fix that number
  to get a small shader for each kind: `attributes: { aMat: vec4(27 / 255, attribute('mat', 'vec3')) }`.
- GLSL's own finished light stays finished, so look at the result next to the original.
- `tools/programs.ts` runs a whole capture. `--room settings.ts` gives it a room's settings, written
  once, as `docs/research/experiments/shader-programs/room.ts`.
- Avoid `fract(x * y * z * (x + y + z))` and `fract(sin(x) * 43758.5)`: they differ from one graphics
  chip to the next, and in the bake. Use `hash()`; the second kind is swapped for you when porting.

## The tape

`info.surface` and `info.move` are the shader as one straight list of scalar steps, four u32 each:
code, a, b, c. A step's result is register number = its place in the list. There are no branches,
loops or calls. `evaluator(tape)` runs it in JavaScript; a Rust cook can run it with one `match`.
Codes are in [src/tape.ts](src/tape.ts) and [src/scalar.ts](src/scalar.ts).
`prelude/helpers.wgsl` is the only home of the noise and sky code; crates/gpu includes it.
