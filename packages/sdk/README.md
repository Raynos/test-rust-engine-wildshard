# @engine2/sdk

> Written by: Claude. How to write a zone: ordinary three.js in TypeScript goes in, a scene
> pack (`.wspack`) comes out. No browser is involved. What the numbers in the pack mean is in
> [docs/architecture.md](../../docs/architecture.md), section 4.

## Commands

Run from the repo root as `node packages/sdk/src/cli.ts ...`, or as `pnpm wshard ...` inside
a zone that depends on the SDK. `<zone>` is a folder or a slug.

| Command | Does |
| --- | --- |
| `wshard new <slug>` | Makes a small working zone |
| `wshard build <zone>` | Writes `out/<slug>.wspack`, then cooks it |
| `wshard check <zone>` | Builds twice in fresh processes, compares |
| `wshard inspect <pack>` | Lists what a pack holds |

- `--variant travel` builds the easy-to-cross version into `out/<slug>.travel.wspack`. With
  `check` it also tests the travel rules.
- `--rough` draws shaders that aren't ported yet in grey and lists them as losses.
- `inspect --png look.png --from 6,4,82 --to 2,1,40` draws a picture, and `--glb look.glb`
  writes a file for Blender. Neither runs your shaders, so those show a stand-in colour. Add
  `--exposure 4` for dark zones.
- `build` cooks only if `WSHARD_COOK`, `target-cook/release/cook` or `target/release/cook`
  exists. `watch` isn't built yet.

## A zone

`zones/<slug>/zone.ts`, with `"@engine2/sdk": "workspace:*"` and `"three": "0.187.0"`:

```ts
import * as THREE from 'three';
import { defineZone, solid } from '@engine2/sdk';

export default defineZone({ slug: 'pine-watch', name: 'Pine Watch', seed: 7 }, (zone) => {
  zone.sun({ azimuth: 215, elevation: 24, colour: '#ffd9a0', intensity: 3 });
  zone.part('tower', (part) => {
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(6, 7, 30), new THREE.MeshStandardMaterial({ color: '#8d8778' }));
    part.add(solid(wall, { surface: 'stone' }));
  });
  zone.spawn([0, 0, 20]);
});
```

`zone.scene` is a plain `THREE.Scene`. Anything you add to it is carried or reported.

## The calls

| Call | What it does |
| --- | --- |
| `zone.part(name, (group) => ...)` | A named piece of the zone |
| `zone.ground(height, { material, ... })` | Solid ground from `(x, z) => y` |
| `zone.scatter(name, thing, n, place)` | Copies; return `false` to skip one |
| `zone.sun / sky / ambient / fog` | The light and air |
| `zone.exposure / halo` | Brightness, and the glow seen from afar |
| `zone.light({ at, range, ... })` | A lamp; may pulse, or follow a live value |
| `zone.space(name, options, build)` | An interior or level with its own light |
| `zone.opening({ from, to, at, size })` | A hole from one space to another |
| `zone.mover(name, object, motion)` | Something that moves |
| `zone.live(name, value)` | A number the game can change |
| `zone.spawn(at, facing)` | Where people start |
| `zone.ride(name, { kind, at, craft })` | Something to ride |
| `zone.route(name, { from, to, ... })` | A road's centre line |
| `zone.random(name)`, `zone.noise(name)` | Seeded chance |
| `zone.swapMaterials((m, object) => ...)` | Replace materials in one place |
| `zone.loss(text)` | Record something the port left out |
| `zone.travel` | True when building the travel version |

A space has the same calls as the zone, from `part` to `mover`.

**Marks on objects:** `solid(object, { shape, surface })`, `kind(object, 'tree')` and
`far(object, 'none')`. On a group they cover everything inside. `solid` works on hidden
objects too, so you can give a complex thing a simple shape. `shape` is `'mesh'`, `'box'`
or `'none'`.

**Movers.** The motion sets the object's position and rotation, inside its own group. A mover
inside a mover rides on it.

```ts
zone.mover('lift', lift, { seconds: 24, path: [[9, 0, 0], [9, 22, 0]], wait: 3, back: true });
zone.mover('whale', whale, { seconds: 300, samples: 256, pose: (t, o) => { o.position.set(...lap(t)); } });
zone.mover('mill', sails, { seconds: 11, spin: { axis: [0, 0, 1], turns: 1 } });
zone.mover('gate', gate, { kind: 'switch', seconds: 3, stops: [{ position: [0, 0, 0] }, { position: [0, 5, 0] }] });
zone.mover('skiff', skiff, { kind: 'craft' });
```

`phase` is a fraction of the loop, 0 to 1. A loop has to end where it starts, unless you say
`jump: true`.

**Textures:** `image('textures/bark.png')`, `paint(w, h, (u, v) => [r, g, b, a])`,
`pixels(bytes, w, h)` or a `DataTexture`. Say `srgb: false` for normal maps and masks. For
canvas painting, add `@napi-rs/canvas` to the zone and use `canvasTexture` from
`@engine2/sdk/canvas`.

## The zone's own shaders

Until `packages/shader` is ready, write WGSL (architecture.md, section 5):

```ts
const moss = wgsl({
  name: 'moss', params: { colour: '#3c5a34', scale: 0.4 }, textures: ['grain'], extra: ['wet'],
  code: `fn surface_moss(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
    let g = ws_tex(m, $grain, p.uv * $scale, p.ddx_uv, p.ddy_uv);
    return Surface($colour * g.rgb, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 0.0);
  }`,
});
const material = surface(moss, { scale: 0.6, grain: image('grain.png') }, { side: 'double' });
```

- `$name` becomes the place of that setting or texture. Colours arrive linear.
- `extra` names geometry attributes, four numbers in all. They reach the shader as `p.extra`.
- `move_<name>` moves points; set `maxOffset`, at most 2 m.
- Water and glass say `screen: 'mirror'` or `'refract'` in the last argument of `surface()`, and
  read that picture with `ws_screen(p, bend)`.
- Data that differs for each copy goes in the copy's tint, which arrives as `p.col`.
- A graph compiler only has to return the `Shader` type, and `surface()` takes it. It also
  takes a bare `ShaderModule`, with `{ params: [...], textures: [...] }`.

## What happens to your scene

- Meshes with the same shape and material become copies of one. `InstancedMesh` stays copies.
  Nothing is merged.
- Mirrored copies get a mirrored mesh. Flat shading, `BackSide` and texture repeat are baked
  into the points.
- A mesh with several materials is split.
- `MeshBasicMaterial` becomes glow. `opacity` goes into the tint.
- Hidden objects aren't drawn, and copies scaled to nothing are dropped.
- **Losses are printed and kept in the pack:** lines, points, sprites, extra maps, extra suns,
  frozen bones.
- **The build stops** for unported shaders, NaN, missing pixels, broken geometry and loops
  that jump. The message names the object, the reason and the fix.

**The same input gives the same bytes.** Maths functions are replaced by fixed ones.
`Math.random`, the current date and the network throw. `performance.now()` returns 0.

## Tests

`pnpm --filter @engine2/sdk test` and `pnpm --filter @engine2/sdk typecheck`.
