# Engine 2 architecture and contracts

> Written by: Claude. The shared contract between everyone building Engine 2. The
> goal and the reasons are in the
> [master plan](plans-jake/2026-12-22-opus-engine2-master-PLAN.md). Where a research
> report and the plan differ, the plan wins. To change a contract here, tell the lead.

## 1. The path of a zone

```text
zones/<slug>/zone.ts -> Node -> out/<slug>.wspack -> cook -> out/<slug>.wshard
all .wshard + the layout ------------------------> cook -> out/world.wsworld
server (localhost) -> client worker (WASM) -> WebGPU
```

No TypeScript and no JSON reach the game. JSON is allowed in `.wspack` only.

## 2. Who owns what

| Folder | Holds |
| --- | --- |
| `crates/format` | `.wshard` and `.wsworld`: types, reader, checks, writer |
| `crates/cook` | `.wspack` to `.wshard`; world file; reports |
| `crates/stream` | Layout, cut selection, pools, priorities, replay |
| `crates/gpu` | WebGPU through web-sys: device, pipelines, passes |
| `crates/client` | The WASM page: worker, camera, input, overlay |
| `crates/net` | What people tell each other: messages, and smooth movement of others |
| `crates/server` | Static localhost server, throttling, and people who see each other: `docs/people.md` |
| `web` | `index.html` and the small worker loaders |
| `packages/sdk` | What a zone imports; writes `.wspack`; `wshard` CLI |
| `packages/shader` | Shader graphs, WGSL, grouping, cost, checks |
| `zones/<slug>` | One zone each |
| `tools/flight` | Drives Chrome, Safari and the Simulator; reports |

**Rules**

- `format` and `stream` have no browser code. They run natively and in WASM, and never
  allocate in per-frame calls.
- `packages/shader/prelude/helpers.wgsl` is the only home of shader code that both sides run:
  noise, hashes and `ws_sky(zenith, horizon, ground, dir)`. The shader lane owns it and
  `crates/gpu` includes it, with no copy. A name or signature changes only after both agree.
- `stream` decides; `gpu` obeys. `stream` never touches WebGPU.
- The SDK never imports the engine. The engine never imports three.js.
- Nothing in `crates/` names a zone. What is so in one zone alone is said in its `zone.ts`, and comes in a small file beside the
  `.wshard`: who lives there, its light, what its meadows need, what its ground wears, where the menu shows it, how long its music
  is (`name.traits`), what it is from above (`name.map`), and its winds, water, lifts and mounts. So a zone
  needn't be cooked or loaded again when such a word changes. `tables` joins them into `world.traits` and the like.
  Its pictures and whom it thanks lie in its folder, `menu/` and `credits.txt`, and `web/zones.sh` lays them out for the page. A zone
  may lie in a repository of its own: `node tools/sdk/pack.ts` packs the SDK for that (`packages/sdk/README.md`).
  `crates/format/tests/no_zone_names.rs` finds every name that is still there; its list only gets shorter.
- What a thing is, the zone says (`zone.underfoot`, `strands`, `undergrowth`, `solid`) and nobody guesses it by English words; `wshard check`
  only warns when a name sounds as if something was forgotten. One place still guesses, `crates/cook/src/solid.rs`: where the zone says
  nothing, a material's name tells what holds nobody up and what it is made of.
- **The world has the list of heroes,** at the head of `world.traits`, and a hero's number in a message is the place in it. The head
  is `tools/world/world.head`, which lies beside `world.wsworld` as `world.head` when `tables` runs. New ones go behind. Page, engine,
  `world.traits` and the people's server go out together: `tools/pages/together.ts` looks.
- Use `pnpm`, Node 24.18 or later, TypeScript run directly by Node, and three.js 0.187.
- Rust: `export PATH=/opt/homebrew/opt/rustup/bin:$PATH`. Set
  `CARGO_TARGET_DIR=target-<your lane>` so builds don't block each other.

## 3. Units and axes

- Metres, seconds, radians. Y is up, right-handed, the same as three.js.
- A zone's origin is the centre of its cell. **Y 0 is road level.**
- Cells are 562.5 m apart; a zone's own square is 500 m. Cell (0, 0) is the village; x
  grows east, z grows south; both run from -40 to 40.
- A world position is a cell (2 x i32) plus metres inside it (3 x f32).
- Colours in files are **linear**. The SDK converts from sRGB. Light is linear and
  unclamped; tone mapping is the last step in the renderer.
- Matrices for placements are 3 x 4, row major, 12 x f32: `[r00 r01 r02 tx  r10 ...]`.
- Everything binary is little-endian and aligned to 16 bytes.

## 4. The scene pack, `.wspack`

Written by `packages/sdk`, read by `crates/cook`. Never shipped.

```text
0   8  magic "WSPACK1\n"
8   4  u32 length of the JSON, in bytes
12  4  u32 zero
16  .  JSON (UTF-8), then zeros up to the next multiple of 16
.   .  data: raw arrays, each starting on a multiple of 16
```

An **array reference** in the JSON is `{"at": byteOffsetInData, "n": elementCount}`. The
element type is fixed by the field, as below. `n` counts whole elements: for `f32x3` it is
the number of points, for `f32x12` the number of placements. Unknown fields are an error in the cook,
so nothing is dropped quietly.

```ts
interface Pack {
  zone: { slug: string; name: string; seed: number; source: string;   // source = git commit or hash
          bounds: [number, number, number, number, number, number];   // min xyz, max xyz, everything solid
          ground: number;                                             // height of the main ground
          budget?: { groups: number; steps: number; why: string };    // more room for shaders; left out: 8 and 1,200
          open?: { side; from: number; to: number; why: string }[] }; // meant to be open at 250 m; left out: shut all round
  meshes: Mesh[]; materials: Material[]; textures: Texture[]; shaders: ShaderModule[];
  instances: Instances[]; spaces: Space[]; openings: Opening[]; movers: Mover[];
  lights: Light[]; live: Live[]; colliders: Collider[]; spawns: Spawn[];
  fields: Field[];                        // grass, crops, flowers: too many to list one by one
  rides: Ride[]; routes: Route[];         // may be empty
  losses: string[];                       // anything the author's scene had that the pack can't hold
}
interface Mesh { name: string; pos: Ref /*f32x3*/; idx: Ref /*u32*/;
  nrm?: Ref /*f32x3*/; uv?: Ref /*f32x2*/; col?: Ref /*f32x4 linear rgba*/;
  extra?: { name: string; size: 1 | 2 | 3 | 4; data: Ref /*f32 x size*/ }[];
  leaves?: { each: number; steps: [keep: number, scale: number][] } }
interface Instances { mesh: number; material: number; space: number; xf: Ref /*f32x12*/;
  tint?: Ref /*f32x4*/;
  kind: "static" | "plant" | "tree" | "rock";   // plants and trees thin out from a fixed list
  far?: "auto" | "none" | "card";
  gone?: number; thin?: number;                 // with far "none": metres by which it is gone, and where it
                                                // starts to thin out (0.8 of gone at most)
  loads?: number;                               // metres up to which it is loaded at full detail, if further
  starts?: number;                              // of what stands in for such a thing: nearer than this it isn't drawn
  shade?: false;                                // throws no shade on its space; it is still lit
  casts?: false;                                // throws no shadow: the sun shines through it
  solid?: false;                                // people go through it; without it the cook decides
  mover?: number }                              // moves with this mover; xf is relative to it
interface Material { name: string; side: "front" | "double"; alpha: "opaque" | "mask" | "blend" | "add";
  cutoff?: number;
  screen?: "refract" | "mirror";           // reads the picture behind it, or a flat mirror
  fog?: false;                             // the shader does its own fog, so the engine adds none
  painted?: false;                         // wears its shader in Low graphics too, where solid things are painted
  takesShade?: false;                      // gets the whole sun, whatever stands before it
  ownLight?: true;                         // its shader has its own light and returns it finished: none is stored for it
  standard?: { color: Vec3; rough: number; metal: number; emissive: Vec3; map?: number; normal?: number; vertexColor: boolean };
  surface?: { shader: number; params: number[] /* up to 32 */; textures: number[] } }
interface ShaderModule { name: string; wgsl: string;          // the functions of section 5
  hash: string; nodes: number; textures: number; maxOffset: number;
  usesExtra: string[]; animated: boolean }
interface Texture { name: string; w: number; h: number; layers: number; srgb: boolean;
  wrap: "repeat" | "clamp"; rgba: Ref /*u8x4*/;
  exact?: true }                           // numbers, not colours: one channel, stored without loss
interface Space { name: string; sun: { dir: Vec3 /*towards the sun*/; color: Vec3;
         offset?: { normal: number; along: number } /*metres off a surface, 0 to 5 each, where the test for its shade
           starts: out along the normal, at least 0.02, and on towards the sun; default 0.02 and 0*/ } | null;
  sky: { zenith: Vec3; horizon: Vec3; ground: Vec3; material?: number /*its surface is a sky shader*/ };
  ambient: { up: Vec3; down: Vec3 }; fog: { color: Vec3; density: number; start: number; low?: { density: number; height: number };
         most?: number /*fog never hides more than this share, 0 to 1; default 1*/;
         sun?: { color: Vec3; power: number } /*its colour towards the sun; needs a sun*/;
         veil?: { color: Vec3; density: number } /*over what is painted, 1 - exp(-density x metres); not with sun*/;
         height?: number /*metres over y 0 to which it stands; default: as high as the zone's things*/;
         beyond?: number /*the share of it that lies on what stands past the border, seen from inside; default 0*/ };
  halo: Vec3; exposure: number; glow?: number /*bloom strength, 0 to 1; default 0*/;
  grade?: Ref /*u8x4, 32 x 32 x 32: this space's final colours; default ACES as in three.js*/;
  mist?: [number, number] /*what the zone's own mist hides: metres, share; only quiets the cook's warning*/;
  faceLight?: true /*corners get the light that suits the faces around them, not that at the corner alone; default off*/;
  box: [number, number, number, number, number, number] }
interface Opening { from: number; to: number; quad: Vec3[] /*4*/ }
interface Mover { name: string; kind: "track" | "switch" | "craft"; parent: number /*-1*/;
  period: number; phase: number;
  keys: Ref /*f32x8: time 0..1, xyz, quaternion xyzw*/; ease: "linear" | "smooth";
  spin?: { axis: Vec3; turnsPerPeriod: number };
  wave?: { axis: Vec3; metres: number; times: number } }
interface Light { space: number; pos: Vec3; color: Vec3; range: number; cone?: { dir: Vec3; inner: number; outer: number }; pulse?: { period: number; min: number };
  mover?: number; live?: number /*multiplies the colour*/ }
interface Live { name: string; value: number }
interface Collider { mesh: number; instances?: number; mover?: number; surface: string }
interface Spawn { pos: Vec3; facing: number }
interface Field { name: string; meshes: number[] /*1 to 4 shapes of one plant*/; material: number; space: number;
  origin: [number, number] /*x, z of the first sample*/; step: number /*metres a sample*/; w: number; h: number;
  height: Ref /*f32, w x h, the ground under the plants*/; density: Ref /*u8, 255 = perM2*/;
  tint?: Ref /*u8x4 linear*/; tall?: Ref /*u8, 0 to 255 between size[0] and size[1]*/;
  perM2: number; size: [number, number]; upright: number /*1 straight up, 0 along the slope*/;
  reach: number /*metres at which the last plant is gone*/;
  casts?: false /*as for instances*/ }
interface Ride { name: string; kind: "board" | "animal" | "boat" | "flyer" | "swimmer";
  pos: Vec3; facing: number; mover: number /*its parked craft, or -1*/; cruise: number; boost: number }
interface Route { name: string; pts: Ref /*f32x3, centre line*/; width: number;
  from: "north" | "south" | "east" | "west" | "middle"; to: "north" | "south" | "east" | "west" | "middle" }
```

`Vec3` is `[number, number, number]`.

The author's words for three of these are `takesShade(object, false)`, `zone.sun({ ..., offset })` and
`zone.faceLight()`. The offset has the numbers of a three.js light: `normalBias`, and `-bias * (far - near)`.
It changes only the sun's rays, not the sky's. In a space without a sun, `takesShade` changes nothing.
`faceLight` keeps a corner that lies in a post or under a rib from darkening its whole face. On large
open ground it blurs the edges of shadows a little more, so a zone is held against its room, with and
without, before it asks for it.

A copy whose top lies inside something, where no light comes, gets the mean light of its faces: always,
not only when a zone asks. So a pack without the new values isn't the same byte for byte as with the
cook before; only light differs.

**Pictures of numbers.** A picture may hold numbers instead of colours, such as a height or a distance. A
zone says so with `exact(texture)`: one channel, 8 bits, no sRGB, one layer. The zone file then stores it
without loss (`Texture.form` 1, packing 7), and `ws_tex` gives the number in r, g and b. On the card such
tiles have a pool of their own (r8unorm, binding 17 of the world's group), made when the first one comes; a
world without one takes nothing for it. It grows as they come, by 256 tiles or 4 MiB at a time, up to 2,048.
What finds no place then is counted in the report as `numbers_lost`, and any above 0 is an error. The cook refuses a zone with more than 1,024 such tiles. For
`ws_tex` a smaller mip stands in for a missing tile, which is a wrong number; `ws_sure` says that it is missing. A reader refuses a form or a packing it doesn't know.

**Whole pictures.** `whole(texture)` is for numbers that are read many times in every point, such as lists of
lamps: `Texture.form` 2, one channel, 8 bits, one size, its width a multiple of 120 and at most 8,160. A zone may have one. Its tiles
are in the file as for `exact`, but on the card all of it is one plain picture (rgba8unorm, binding 22 of the
world's group), in which four texels side by side are one, so a read looks up no tile and four numbers come at
once. It is made when the zone comes near and let go with the zone, and neighbours may each have one: every
draw list belongs to one zone, so the second picture lies at the same binding in a second group, set only where that
zone's lists are drawn. Shaders, layouts and the number of bindings know nothing of it, and a world with one or none
takes no more memory and sets no group more. A world without one takes a single texel. Each takes a byte a number,
10.8 MB for the largest so far, so `tables --kinds` says how much there is where two are near. Its tiles are never
spares. While not all of them are there `ws_whole` is false.

**No shadow.** What throws no shadow in its room is marked with `castsShadow(object, false)`, or
`casts: false` for a field of plants. The sun shines through it in the baked light, the sky's light
doesn't, and bit 15 of each of its clusters' flags (`NO_SHADOW`) tells the page to leave it out of the
picture of what the sun sees. Without the mark a thing throws a shadow. `throwsShade(object, false)` is
about the bake alone, for stand-ins.

**Not solid.** What people go through though it looks whole, such as the lower end of a sea, is marked
with `solid(object, false)`. The cook still leaves out what has water, river, waterfall or foam in its
material's name, and warns of it; that ends once every zone has the mark.

### Loose leaves

Simplifying a crown by sliding points makes far trees go thin. So a mesh may say it is loose
leaves of `each` triangles, stored in a fixed random order, and give its own detail steps:

- Step `k` draws the first `keep` leaves, each scaled by `scale` about its own middle. Step 0
  is every leaf at scale 1. `keep` only falls and `scale` only grows.
- Between steps, a dropped leaf shrinks to its middle while the kept ones grow. The error of a
  step in metres is the furthest any point moves, so the cook picks where each step belongs.
- `keep` x `scale`² should stay near the full count. The cook warns when the leaf area of a step
  is more than 15% off.
- Trunks and branches are separate meshes with ordinary detail. Past the last step the crown
  becomes part of the zone's coarse shape, with the same area and colour.

### Fields of plants

A field is a map, not a list. The engine grows the plants near the camera from it, always
the same ones:

- The land is cut into 8 m tiles in zone metres. Plant `i` of a tile gets its place, turn,
  size and shape from zone seed, field, tile and `i`. Nothing depends on the camera.
- A plant's **rank** (0 to 1) is its number in the tile. The numbers follow a well-spread
  sequence: the first tenth of them, or any other first part, is an even, thin field.
- `size` is the smallest and biggest scale of the plant mesh. Without `tall`, a hash picks
  between them.
- A plant exists if a hash of it is under the density at its place. Off the map there are none.
- It thins by rank: past a distance set by `reach`, higher ranks shrink away first while the
  rest widen to cover for them, without leaning further over. Up to `reach` / 8 everything stands.
- The cook tints the ground under a field with the field's own average colour, by the same
  rule, so thinning never brightens or darkens the land.
- It has three steps of detail: whole, about a third of the triangles, and up to four that
  stand for all in the baked look. Wind in a shader stops at the last one.
- Its colour is the shader's times `tint`, and it stands in the shadow the cook measured on
  the ground there.
- The graphics card grows them each frame into the same lists as copies of models. The rule
  lives in `crates/format/src/field.rs`, and a test compares the shader's version with it.

### Plain shapes that stand in from afar

A tree that leaves with distance has a plain shape at its place, which stays and hides inside it near by. With `starts` that shape
isn't drawn at all while the tree is there. In the file it is the `thin_from` of a run without `gone_at` (`format::batch::starts`).

- `cut_copies.wgsl` draws it from `min(starts * View::copies_to, View::whole_to)` on. Over the last 5 m before that it grows out of
  its axis, so it is whole where the tree begins to thin out: there is never a place with neither.
- `whole_to` is one number for each picture, from `Brain::whole_to` in `crates/stream/src/fulls.rs`: no tree in view that has such a
  shape is missing, or only partly there, nearer than this. It falls at once and rises by 10 m a second. That file lists all
  that can leave out a tree, also what only the client knows: no room for its model, or room that came only just now.
- The sun's shadow picture gets 0 and so draws all such shapes, whatever is loaded.
- Nobody writes down which tree belongs to which shape. The cook refuses a `starts` that isn't where the things at its place begin
  to thin out, or up to a tenth before. So the streamer finds them by their distance and place (`Costs::mark`).
- Where copies have become part of the land's shape, from some distance on, `starts` can't hold. The cook refuses it there.

### What the numbers mean

- **Light** uses three.js units. `sun.color` and `ambient` are colour times intensity. A
  finished matte surface is `albedo * (sun * max(N.L, 0) + ambient) / PI`. A lamp's colour
  is colour times candela: it falls off as 1/d² and fades to 0 at `range`.
- **A zone's fog fills its own zone's box and nothing else.** `dist` below is the length of the
  view line inside the box round the whole zone, not just the surface's space: looking up
  through stacked levels, the air in between still counts. With the camera in the same zone
  that is the whole distance. From outside, the air of other zones doesn't count, so a night zone seen
  from a day zone isn't a black slab. It changes smoothly as the camera crosses the border.
  A zone always keeps its own light: its look never bends towards the viewer's zone, but for `beyond` below.
- **Fog** amount is `1 - exp(-(density * max(0, dist - start))^2)`. The SDK fits linear fog
  to that. `low` adds haze that lies in the valleys: density `low.density * exp(-y / low.height)`
  summed along the line of sight, with y in zone metres, multiplied onto the same result.
  `most` limits the total, so a bright city still shows from the next zone.
  With `sun` the fog's colour is `mix(color, sun.color, max(0, dot(look, sun.dir))^power)`, where
  `look` goes from the eye to the surface. How much fog there is stays the same. A zone's shaders
  don't get these four numbers: `ZoneRow` below is unchanged.
  A `veil` stands in the same four numbers, its colour and minus its density, so a space has one or the
  other. It lies over what is painted (Low graphics, `painted`), `1 - exp(-density * air)`, before the fog,
  and it is for water: under it a zone's own shaders tint by depth, and what is painted has lost that. It
  costs nothing in a space without one, and no byte in the file.
  The zone's box ends with its highest thing. With `height` it goes up to so many metres over y 0, so that
  whoever flies above the trees still sees through all the haze. A shader finds that in `air`.
- **`beyond`** lets a zone's fog also lie on what isn't its own, for whoever is inside. Of a pixel of anything else
  `left = max(exp(-(density * max(0, m - start))^2 - low), 1 - most)` still shows, as of the zone's own things: `ws_left`.
  m is the metres of the view line inside the zone's square, up to `height`: whole ones in the lower half, thinning to none
  at the top. `low` is added up along the same metres, without that thinning. On the border both are 0, and a zone's part
  counts by `beyond` and by its share of the sky, so there is no step.
  The rest turns into the fog's colour, that towards the sun included, so the neighbour's first tree looks as hazy as the
  zone's last. Only what is all but gone goes on into the sky behind it: from `left` 0.015 on, wholly at 0.002. Until then
  that sky is never brighter than twice the fog's colour, and from there on `left` lets go of it, or a sun's disc would
  shine through whatever stands in front. `ws_beyond` in shade.wgsl does it, inside `ws_fog`. Where no zone in view says
  `beyond`, that is one comparison, and the picture stays the same to the bit. Low graphics have a cheap one with the same `left`
  (cheap_haze.wgsl, `wgsl::with_cheap_haze`): what is all but gone keeps the fog's colour there. Only a zone whose haze leaves less than
  0.002 along its own width gives the sky back, and only for such a one a picture of the sky is painted (`FrameRow::gives_sky`).
- **Textures:** row 0 is v = 0. The SDK flips pictures as three.js would. UV repeat and
  offset are baked into the points. In low graphics `ws_tex` reads only the mip that is nearer, where
  high ones mix two (`wgsl::with_one_mip`; `mips=2` in the address takes it back): the page changes the text as it makes the shader, so no zone is cooked anew.
- **Placements** never mirror: every `xf` has a positive determinant, and mirrored copies get
  a mirrored mesh. Front faces are counter-clockwise.
- **`tint`** multiplies the point colour, and `tint.a` is opacity. A shader sees
  `col` = point colour x tint.
- **A mover's keys** give its pose in its parent's frame, or in zone metres. Whatever it
  carries (instances, colliders, lights) is relative to that pose.
- **A collider without `instances`** is already in its mover's frame or zone metres, and is
  never drawn.
- **A mover's `phase`** is a part of its loop, 0 to 1. **`seed`** in shader inputs is 0 to 1 and the
  same in `move_` and `surface_`.
- **A mover's `wave`** adds `axis * metres * sin(2 pi * times * u)`, where `u` is the share of the
  period after `phase` is added.
- **Angles:** `cone.dir` is the way the lamp shines; `inner` and `outer` are half angles.
  `facing` 0 looks north (-z) and grows anti-clockwise from above, like `rotation.y`.

## 5. A zone's shader functions, in WGSL

A module supplies `surface_<name>`, and `move_<name>` if it moves points. The engine
supplies everything around them and packs up to eight into a group. A zone has 8 groups, and a shader or a group 1,200 steps. A zone that
needs more says so in `defineZone`: `budget: { groups: 10, steps: 1200, why: '…' }`, at most 12 and
1,600. The cook prints the reason in its report; the client only sees how many groups a file has.

```wgsl
struct ZoneRow {            // one for each space
  sun_dir: vec4f, sun_col: vec4f, sky_zenith: vec4f, sky_horizon: vec4f,
  sky_ground: vec4f, amb_up: vec4f, amb_down: vec4f, fog: vec4f,   // fog: rgb, density
}                           // sun_dir.w = fog start, sun_col.w = exposure,
                            // sky_zenith.w and sky_horizon.w = low fog density and height,
                            // sky_ground.w = glow, amb_up.w = 1 - fog.most (0 = no limit),
                            // amb_down.w = 0
struct MaterialRow { p: array<vec4f, 8>, tex: array<u32, 16> }     // params, texture ids
struct VertexIn { pos: vec3f, nrm: vec3f, uv: vec2f, col: vec4f, extra: vec4f,
                  origin: vec3f, seed: f32, time: f32, eye: vec3f }  // pos, eye: zone metres
struct PixelIn  { pos: vec3f, nrm: vec3f, uv: vec2f, col: vec4f, extra: vec4f,
                  view: vec3f, dist: f32, sun: f32, sky: f32, time: f32, seed: f32,
                  ddx_uv: vec2f, ddy_uv: vec2f, ddx_pos: vec3f, ddy_pos: vec3f,
                  origin: vec3f, front: bool, px: vec2f, air: f32 }
struct Surface { color: vec3f, alpha: f32, nrm: vec3f, rough: f32, glow: vec3f, metal: f32, lit: f32 }

fn move_NAME(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f      // offset in metres
fn surface_NAME(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface

struct Far { bend: vec3f, tone: vec3f, sun: f32 }
fn far_NAME(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far          // only with the mark `far`

fn haze_NAME(light: vec3f, p: PixelIn, m: MaterialRow, z: ZoneRow) -> vec3f   // only in the shader of the sky
```

- **`far_NAME`** is for a material that keeps its picture far away: the cracks and beds of a mesa. Far shapes know
  only the colours at their points, metres apart, and this says what the picture does to them. `bend` is taken off
  the normal, `tone` multiplies the colour and has to have a mean of 1 over the picture, and `sun` is the part of the
  light a point keeps as glow that turns with the normal. It has to lay its picture at the same places as
  `surface_NAME`, or things move where the one takes over from the other. It comes as the own shader goes, so nothing
  is without its picture in between, however large and flat it is, and it fades out from 700 to 1,100 m.
  The mark is `surface(shader, settings, { far: { look, turns } })`, for two looks a zone at most. A far look costs
  one shader and one draw list for a zone, and 1 byte a far point at most.
- **`haze_NAME`**, in the shader of the zone's first sky, is the air of the zone: it gets finished light and gives what of
  it arrives, and stands wherever the zone draws with its own shaders in place of `ws_fog`, near and far. `m` is the
  row of the sky, so it reads the sky's settings and pictures, which are all there while the zone is. A thing has the
  haze of the zone it belongs to, whatever it is seen through, as with `ws_fog`. A zone gives `fog` as well, for what
  has none of its shaders: a zone whose seat is taken, people, and far shapes with two sides or holes. Let it start at
  nothing and rise. It takes 150 steps at most, counted by themselves, for every shader of the zone carries them.


- `lit` 0 means the engine lights `color`. `lit` 1 means `color` is finished light.
- `sun` and `sky` are baked sun and sky visibility, 0 to 1.
- `view` always points from the surface to the eye.
- In `PixelIn`, `pos` is the place **after** movement. `ddx_pos` and `ddy_pos` are how far
  `pos` moves across one pixel. `origin` is where the placed copy stands.
- `air` is the part of `dist` that lies inside the zone's own box. A shader that does its own
  fog must use `air`, not `dist`, or its zone looks like a slab from next door. In the far
  bake the two are equal.
- `extra` holds the values named in `usesExtra`, packed one after another in list order into
  `xyzw`: four numbers at most in total.
- `px` is the pixel's place on screen, for dither patterns. In the far bake it is 0, so a
  shader must look right on average without it.
- Movement may depend on `eye`, for things that turn to face you, but never past `maxOffset`.
- A move ends with the zone's own look, and the painted one shows the thing where it stood. For what a move hides with
  distance, such as window fronts that sink into their wall, say `ends: 'own look'`: past that nothing of it is drawn.
  `ws_own_look()` is where that begins, in metres from the eye, and the move must be done at nine tenths of it.
- A live value reaches a shader as a parameter holding its index: `ws_live(u32(param))`.
- **Less in low graphics:** `/*ws_high*/ this /*ws_low or that*/`, which the kit's `high(this, that)` writes. The page
  cuts one of the two out before the card gets the text, with the marks (`wgsl::for_graphics`). So high graphics have the
  text of before, to the byte, and low ones never see the dear part. Everybody else, the cook too, reads comments
  and the high text. The cook has naga read both, and refuses half a mark and a table that is cut in two.
- **One sky for the world.** Outdoors everybody sees the same sky, in every zone: the same blue, the same clouds in the same
  places, one sun (heaven.wgsl; the clouds are the village's, marched once into a picture by tools/shaders/heaven.ts). A zone only
  tints it, a quarter of the way to its own `zenith`, `horizon` and sunlight as the eye sees them, softly from its middle to its
  neighbour's. Its haze lies along the horizon, so its land goes over into the sky without an edge, and the sun goes to where its
  light comes from. crates/client/src/heaven.rs works the colours out, through the zone's own exposure and table and back through
  the engine's curve, in which the sky is always drawn. Nothing of a zone's stands in the sky: no hills, no towers.
  A zone that is lit for the evening says `evening` in `zone.look`: so much of its light the sky has over it, the same clouds in it,
  and it dims slowly from a whole zone's width before the border on.
- **A smaller picture** where a zone is too much for the card: `least` in `zone.look`. On computers the picture gives way down to 0.70 of
  the screen's width and height everywhere, and in such a zone further, in small steps, as far as about 93 pictures a second need
  (`fit::Pace::may_go_to`). Whoever leaves it has 0.70 back within two seconds. Phones have a floor of their own.
- **A sky shader** is an ordinary `surface_NAME`, and is seen in two places only: below the horizon in a zone that says `below`
  in `zone.look`, as Sky Reach does for its sea of cloud, and in a space that has the same one as the zone's first, as the sea has.
  `nrm` is the direction you look, so `view` is `-nrm`. It returns finished light with `lit` 1. It belongs to a material like any
  other, so it has params and textures. Fog and exposure: exposure only.
  Its `ddx_pos` and `ddy_pos` are how the look direction changes across a pixel.
  Of a sky that nobody sees no pipeline is made and no picture loaded, but for what a `haze_NAME` reads.
- **Grade.** Each space may bring its own last colour step, as a 32 x 32 x 32 table the SDK fills
  by running the author's function. Red varies fastest, then green, then blue. Entry `i` stands
  for light `exp2(i / 31 * 16 - 10) - exp2(-10)`, after exposure and glow, and holds finished
  sRGB. The picture remembers which space each pixel came from, so a neighbour keeps its own
  colours. The nearest 16 spaces have their tables loaded. Beyond that the engine uses its
  default curve, and the cook adjusts the far colours so the result looks the same.
  Vignette, grain and anything else that depends on the place on screen is not part of it.
- **Glow** is one pass over the finished picture, and only light brighter than white glows.
- **Lens.** A zone's picture may open in the dark and close in the light, by the logarithm of how bright 160 places of it
  are, those in the middle more than the others. The zone switches it on with `lens` in `zone.look`, by
  the original's own numbers. What it measures stays on the card. It multiplies light and glow before the grade, all over
  the picture, and at a border it goes by the share of the sky. A still settles at once. All other zones pay nothing.
  `outside` beside it says how much of the zone's light an eye in another zone sees, since there its lens is off.
- **Sunbeams.** `beams` in `zone.look`: the air between the eye and what stands there shines where the live shadow picture says
  that the sun gets to it. 8 steps a pixel of a quarter-size picture, begun at nine places in turn and never moving, then
  laid on the glow's half-size picture along the edges of things. It goes with the share of the sky at a border, in halls, and where the
  shadow picture is read less far than the beams reach. No second picture of the crowns and nothing in the files.
  `crates/gpu/src/beams.rs`, `wgsl/beams.wgsl`. None on phones and in Low so far; `?beams=1` and `?beams=0` say it for one page.
- **Eye.** Another rule for the same, `eye` in `zone.look`: it closes above one brightness, opens below another, and leaves the
  picture alone between them. A second pair holds in the zone's halls. It measures every eighth picture and follows in each, so the
  light never makes a step, and its limits grow from nothing at the zone's own border to whole 60 m inside: a neighbour that says
  nothing keeps its picture to the bit, but for 4 s after somebody flew out faster than the eye follows. Pictures to compare are
  measured each by itself before they are shown. An eye and a neighbour's lens never count both; the one goes on from where the
  other was. `crates/gpu/src/eye.rs`, `wgsl/eye.wgsl`. None on phones and in Low so far; `?eye=1` and `?eye=0` say it for one page.
- Helpers the engine supplies: `ws_noise2(vec2f)`, `ws_noise3(vec3f)`, `ws_hash2(vec2f)`,
  `ws_hash3(vec3f)`, `ws_fbm2(vec2f, i32)` (all return 0 to 1), and
  `ws_tex(m, slot, uv, ddx, ddy) -> vec4f`, `ws_live(index: u32) -> f32`. `ws_sure(m, slot, uv) -> vec4f` is for
  pictures of numbers: only the full size, and below 0 while its tile isn't on the card.
- `ws_whole(m, slot) -> bool`, `ws_whole_at(m, slot, at: vec2f) -> vec4f` and `ws_whole_between(m, slot, at)`: is a whole
  picture there; one of its texels, with four numbers; the same between texels. Only shaders that ask for them get their text.
- For a shader that reads one picture many times for a dot, `ws_tex` in parts, so that the picture's place on the card is looked
  up once: `ws_once(m, slot, mip) -> WsOnce`, `ws_other(o, mip)` for another of its mips, `ws_size(o) -> vec2f`,
  `ws_spot(o, uv) -> WsSpot` for the tile round a place (0 to 1, so `fract` it first where the picture repeats) and
  `ws_near(spot, uv) -> vec4f` for a texel up to 3.5 texels from there: as wide is a tile's rim. `ws_wide(o, uv, size) -> vec4f` is `ws_tex` for a dot that covers `size` of the picture both ways,
  and `ws_long(o, uv, way, lod, reads)` for one that covers much of it one way and little the other. `ws_spot_sure` is for pictures
  of numbers, as `ws_sure` is. Only shaders with `ws_once` in them get this text. In the Inner City's streets it took a third
  off the picture's time.
- `ws_screen(p: PixelIn, bend: vec2f) -> vec3f`, only for materials that declare `screen`.
  `"refract"` returns the solid picture behind the surface, `"mirror"` the reflected one.
  `bend` shifts the lookup, in parts of the screen height; positive y is up. Where no picture exists (far away,
  in the bake, or when one mirror is already in use) it returns the sky in that
  direction (the world's under the open sky, else the space's gradient), so a shader must look right
  with only that.
- A module may define its own private helpers, prefixed with its name. No bindings, buffer
  writes, `discard`, derivatives, recursion or loops over 16 steps.

## 6. The shard file, `.wshard`

Start from [shard-format.md](research/shard-format.md) section 5, with the plan's
changes: a `SHDR` chunk (grouped WGSL), textures in 128 x 128 ASTC tiles of 16 KiB
(a card that reads only BC7 gets that, made by the page), light
per space, `MOVR`/`CLIP` for movers, extra near attributes in separate pages, and real
bounds that may pass 250 m. `crates/format` owns the exact layout and writes it down in
`docs/format.md`. It isn't frozen until step 4 of the plan.

## 7. Numbers everyone shares

| Name | Value |
| --- | ---: |
| Page | 16,384 bytes |
| Page pool, laptop | 45,504 slots, 62,000 near a kind that needs them |
| Pages needed at once, laptop | at most 92 % |
| Texture tile pool, laptop | 16,384 slots; fail above 15,073 |
| Always-loaded records | 40 MiB |
| Cluster | up to 64 points, 96 triangles |
| Detail tiers | T0 to T9; error doubles from 1/64 m |
| Screen error limit | 1.7 physical pixels at 1,964 rows, 60 degrees |
| Page uploads per frame | 32 |
| Shader blend | 240 m to 160 m |
| Shader fetch | from 1,000 m; 5.35 s ahead in a dive |
| Compile jobs at once | 16; one start and one warm draw a frame |
| Shader groups kept | 192 |
| Camera speed | 0.3 x height a second, 100 to 2,000 m/s |

### The last 16,496 pages come when somebody needs them

They take 270 MB, and one kind of zone needs them. So a visit that never comes near such a kind doesn't have them.

- **Two buffers from the start.** The pages 16,496 to 61,999 are there at once. For those before them stands a buffer of one page.
  Every layout and shader knows both (`wgsl::in_two`, as for a card that binds only 128 MiB), so nothing is
  compiled later and no page moves. Each word of a page costs a comparison for that.
- **Who asks:** a kind with more than 32,768 shapes of models, once it stands in the 5 x 5 cells round the camera. The world file
  says so before the kind's own file is open.
- **How it comes** (`gpu::late`, `Pools::grow_on`): the card says whether it has room, clears 8 MiB in each picture, and once it is
  done, every group with the pages in it is made anew. Then the streamer gets the slots and may need 92 % of all, and what detail is still given away goes evenly (`far_first` 0), not first from the far parts.
  Whoever makes such a group goes through `Pools::ground`: nobody else gets the buffer.
- **Without room** all stays as it is, for the rest of the visit, and the kind is drawn in less detail. It is no error.
- **Never** in low graphics, on phones, or on a card with fewer than nine buffers a stage or that binds under 768 MiB.
- `?late=0` has all pages in one buffer before anything else, 2 the late ones in any case, 3 a card without room.

### One seat for each kind of zone

> Kept on the card. Main memory still holds all facts. Audits: [Opus](research/fixed-size-audit-opus.md), [Astra](research/fixed-size-audit-astra.md).

A world of 9, 32, 100 or 1,000 kinds takes the same memory, disk and time. So:

1. **What a kind holds hangs on its seat.** When the seat goes, all of it goes, once the card has
   finished the last frame that drew it. No list or buffer in the page is as long as the world
   has kinds. A message carries the seat's turn, so that no late answer lands in another's seat.
2. **Each table has a budget too,** and is written only through a seat. A twelfth of the seats and
   budgets stays free for coming and going. A table has half as many rows again as its budget,
   and field maps lie in blocks of 16,384 words, or the free rows fall into useless pieces.
3. **One rule for who sits.** Kinds stand in line by how near they come in the next 2 s; who sits
   counts as a tenth nearer. Go down the line and add up the needs, which stand in the world
   file. The first that would break a budget has no seat, nor has anybody behind it. Nobody
   jumps the line: the place where it ends then moves no faster than the camera, so things can
   thin out towards it unseen.
4. **Seven rungs, each with a line of its own, but for the last three:**
   - *0, the file,* 640 kinds: its coarse groups (over 1 m wrong), its light, its ground's picture.
   - *1, the seat,* 24 kinds: all that isn't named elsewhere, own skies, and own looks from afar. So every zone near
     enough has its look from afar before any has its near shaders. On phones the look from afar comes with those.
   - *2, round the camera,* the 3 x 3 cells at any speed: plants.
   - *3, copies,* 96 kinds: rows of models and parts, for forests seen from afar.
   - *4, own shaders that draw at any distance,* within 1,000 m if one stays (under 150 m/s, or 3 s): what is cut out by a
     picture, what has two sides in a zone with a haze of its own, and the look that is never painted.
   - *5, those for what one sees through,* which draw only in the 3 x 3 cells round the camera.
   - *6, plain ones,* the solid rest, which past 240 m wears the painted look anyway. 4 to 6 have one budget and one line. First
     comes what draws something from here, the nearest first, and then what soon would. So nobody's leaves go without
     for the shaders of a zone that draws nothing with them.
5. **Without a seat a zone is never a hole.** On rung 0 its land streams in the shared look, which
   already draws all land past 240 m. Farther out its far record stands in, with its light and
   its picture of the ground: the nearest, three to a page, on a 24th of the page pool. Then
   come the blocks of zones, up to 810 pages. The coarse stays until what replaces it is there.
6. **No loop goes over the world.** Work goes over seats, or over cells in reach: a window of
   81 x 81 round the camera, 3 x 3 for plants and solid shapes. The list of kinds and cells (128
   and 64 bytes each) may stay whole for now, but no frame walks it. Far records come in pieces.
7. **Main memory drops what the card has.** After a lost device the loaders send it again and all
   seats start empty. A seat being filled counts as on its way before one may fly.
8. **`stream` says who sits, `client` fetches and frees, `gpu` keeps the tables.** The draw
   worker sends a loader `open(turn, kind, rung)` and `close(kind, rung)`, and gets
   `tables(turn, kind, rung, bytes)`. Tiles without rung 1 are ignored, but for the ground's.
   Far records come from the first loader: `records(turn, kinds)`, then `record(turn, kind, bytes)`
   for each. An answer without bytes means broken for good; none yet means a slow line.
9. **`tables` refuses a world whose neighbours need more of a budget than there is:** 3 x 3 zones
   always sit, and 2 x 2 on rung 2 and on 4 to 6 together, where four meet at a corner. It also counts zones, blocks,
   parts and movers against their rows. Then `name.kinds` is missing, and no page is packed without
   it. The cook only warns of a zone over a ninth of a budget, or a quarter on rung 2 and on 4 to 6: such a
   zone is fine while its neighbours take less. A sky is one pipeline.
10. **Known gaps:** a zone without `.tables` that fit opens late: its pages come first, and the loader
    works the tables out from them. Until the new files, rung 0 reads whole fronts and links, again
    and again from disk if many kinds are asked about. With the disk refused, a front may be
    downloaded twice. WebGPU can only let go of a pipeline.

**Which kinds open, and when** (`openings.rs`; it needs `name.kinds` beside the world file):

- *At the start:* the kind that the player stands in, with any within 150 m, and with it the picture begins. It has
  the line for itself at first. Then come the kinds whose far shape is wrong by more than 7.5% of the picture's
  height where the camera looks, however far off they are, the largest first. For this a kind counts as wide as its
  cell, and as wrong as its far record says. Nothing gets finer until they are there. They open without their fields of plants (`FELD`), which
  nobody sees from there; if those can't be had, they are asked for again every 10 s. One can fly once these are in the picture. Then the plants follow, and the others in the
  5 x 5 cells, one for each loader, the nearest first. All of these come whole and at full line speed. PLAY waits
  for them all.
- *In flight:* also those that will stand in the 5 x 5 one cell further. They get the line first, for at
  most 10 s.
- *When the line is idle:* the others, the nearest first, two at a time, up to 300 MB of openings
  together, and 80 MB without a disk. An opening is a kind's front, its tables and its coarse look, step 7 and up. No
  detail comes for a kind that hasn't been in the 5 x 5, unless the files of the whole world fit on the
  disk. When the disk is full, these openings go before anything of the 5 x 5, the farthest first.
- *Until then* the kind's far record from the world file stands there, in the kind's own light and haze, and `Brain::shut` keeps the
  streamer from asking for anything.

**When loaders end, and start again** (`rest.rs`, `hands.rs`; in Chrome's engine on computers in
high graphics, `rests_of`; `rests=0` in the address turns it off, `rests=10` on elsewhere). A worker's
memory only grows, so what the zones took while they opened stays taken for the whole visit.

- *They end:* all but the first, once nothing was asked for so many seconds and the first one says that nothing is on its
  way, nothing opens and all pieces are on disk. Without a disk, without a world file and in the app nobody ends.
- *Meanwhile* the first one has their kinds, and opens those that somebody asks about. So walking wakes nobody.
- *They start:* when somebody is faster than 20 m/s, when the line brings what the picture needs, with 32 open
  questions, or when one is open for 0.5 s. One after another, 0.1 s apart, and the first one goes on until they are there.
- *A kind changes hands* while questions about it are open. Then the page asks the loader that is back all of them anew,
  and drops the second answer. That loader tells the fetcher itself that it is there, on the way on which it then asks for
  pieces, and the fetcher tells the first loader on the way on which it sends them. In any other order pieces can go to
  the wrong one, and a question stays open: `hands` has a test that plays both.
- *Before its zones are open* a loader that starts already helps with the work on the board, and answers questions. Only the
  message that names all zones says that its own are open. Until then what it says goes to whoever hears the others. On
  27 December 2026 the first answer was taken for that message, so jumps left 33 to 55 groups missing for good.
- *A lost answer* is asked for again: every 5 s the page asks a loader whether it still has what has been open for so long,
  and what it hasn't goes out anew. The page's own limit, `timeout_s`, is endless, as a download can take any time.
- *Their script* is kept from the start of the visit, as the server may have the next release by then. If the browser
  refuses it, one try counts for all that failed together, and the next comes a minute later from the server, but only
  if the script there is still the same. After three tries the first loader stays alone.

**Decided on 2026-12-22: a kind opens when it comes near and closes when it's far.**
It fills in points 1, 7 and 8 for main memory, and is about memory only: everything within 5 x 5 is
still downloaded ahead at full speed, seen or not.

- *Who decides:* the streamer, by the seats it gives anyway. The draw worker sends `open` when a seat
  is given. `close`, when it goes, means "may go": the loader sends nothing more for that rung.
- *What a loader drops* is its own affair, and the page isn't told. The one unused longest goes first,
  even if it has a seat: up to 640 kinds have one on rung 0. What the seat has on the card stays. A
  question or an `open` for a dropped kind opens it again.
- *How much stays open* in all loaders is fixed by the page's size: 40 MB on phones, 60 MB on
  computers. All loaders share that room and see on the board what the others have. None of the 3 x 3
  round the camera is dropped, even over the limit, and none that was asked about in the last 2 s
  until half as much again is open. Our ten zones have 25 MB, and a whole city 8. As long as each
  loader had a fixed share, three zones of one loader kept dropping each other, and a phone's picture
  never got sharp (2026-12-23).
- *How long opening takes:* a whole zone 47 to 86 ms from disk with its tables, in Safari's engine
  (nine zones, one run), and 4.5 MB on average. No frame waits for it: the far record stands in.
  Without a disk, front and tables come from the 64 MB that the first loader keeps in memory, or are
  downloaded again, and the loading screen says so.
- *The disk, now:* never over 1 GB, whatever the number of cells or kinds, and less if the browser
  gives less. Below that it takes 108% of the files that the 5 x 5 cells round the player need. With
  more kinds than fit, the one left longest ago goes, and is downloaded again when it comes near.
  Nothing that the player stands in or beside is dropped. Fronts and tables follow the same rule;
  until the loader does so, it keeps those of all kinds to the last (1.4 MB of tables a kind).
- *The disk, as soon as the ten zones together are under 240 MB* (688 MB today): never over 250 MB,
  Jake's number. That holds about ten kinds. With 25 different kinds round the player, all of them
  still come ahead, but some are downloaded again when they are needed again. That is the price.
- *The gate* checks the disk's ceiling only.
- *What stays* for a kind seen only from afar: under 400 bytes in the page (box, coarsest group,
  needs, name, hash).
- *Three answers:* the bytes, "broken for good", and "late", after which the seat is given back. Each
  carries the page's turn and the seat's, since a lost card starts the seats' turns at 0 again.
- *Facts by rung:* 0 `head`, `spaces`. 1 `skies`, `materials`, `looks`, `jobs`, `lamps`,
  `lamp_movers`, `movers`, `keys`, `live`, `textures`, `mips`, `grades`, the text of the
  skies. 2 `fields`, `plant_shapes`, `plant_pages`, `field_tiles`, `field_blocks`, the maps. 3 `models`, `parts`,
  `costs`. 4 the text of the other shaders.
- *Order:* no copies on the way between workers; plants' maps at the seat; the other rungs; the world
  file on disk; `open` and `close`.
- *Gate:* 10, 100 and 1,000 kinds within 5% of each other in the page's memory, for each size. A kind
  that opens more than twice in 30 s is a failure.

| Hangs on the seat (*rung*, if not 1) | Budget | Most in a kind today |
| --- | ---: | ---: |
| Facts and shader text, without what the card has | 40 MB | 2.6 MB |
| Materials, live values; spaces *(0)* | 8,192, 680; 4,096 | 136, 1; 4 |
| Models *(3)*, lamps | 65,536, 8,192 | 3,523, 550 |
| Words about textures; final colours | 131,072; 16 tables | 9,148; 1 |
| Shapes of models' parts *(3)*, phones | 196,608, 98,304 | 9,334; a city 86,000 |
| Movers' poses; which parts are on | by cell in reach: `rooms.rs` | |
| *2:* plants' fields, shapes, pages | 128, 2,048, 128 | 9, 108, 10 |
| *2:* blocks of field maps | 832 | **304, over 208**; fullest corner: 713 |
| *4:* own pipelines with a draw list | 80 | 20 |
| Skies; looks from afar, with a draw list | 24; 24 | 1; 1 |
| *0 and 1:* what stays of fronts, links; all loaders | 40 MB, 60 on computers | 3.8 MB |

**What grows today, who cures it, and the check that fails when it grows again.** "Same" is
between 9 and 1,000 kinds, or between 33 x 33 and 81 x 81 cells.

| Item | Owner | Check |
| --- | --- | --- |
| Tables, facts, text, costs in the page | page | allocated bytes: same |
| Pipelines, lists, skies thrown out | page | 2,000 in and out; all back |
| Pinned records and plants' pages | page, streamer | free page slots: same |
| Loops over kinds, cells, movers, lamps | page | rows visited a frame: same |
| Rows of cells, places in 14 bits | page, streamer | 101 x 101 cells start |
| Errors, warnings, waiting calls | page | 10,000 in: 8 kept |
| Lists by kind, costs, sweeps of cells | streamer | deep bytes, visits: same |
| Who sits | streamer | sharp turn at 500 m/s; four heavy at a corner |
| Whole files, disk, cache, Blobs | loaders | never over 1 GB, or if refused |
| Fronts, links, handles, scratch, segments | loaders | two tours: same bytes |
| Late answers without a limit | loaders | under way: 8 MB a loader |
| World file read five times and kept | loaders | one request; bytes kept |
| All files first; rows, requests meanwhile | loaders | bytes, requests: same |
| Cards, pictures, the tour's kinds | menu | elements, requests: same |
| All of it together | gate | `flight kinds`, start and disk too |

**Where the audits differ.** The world file is 9.8 MB with 4 kinds, but 39 MB with 6,561: Astra's
number holds. Their 3,537 and 4,210 pinned pages are both right, for 33 x 33 and 81 x 81 cells.
"Fails at 14 kinds" is for our real zones and counts, "31" is for test zones.

## 8. Working together

- Several agents share this working tree. **Edit only your own folders.**
- **Commit early and often, straight on `main`** (Jake, 2026-12-22). Commit only the folders you
  own, by path: `git add -- <yours>`, then `git commit -m "..." -- <yours>`. Never `git add -A`,
  `stash`, `checkout`, `reset`, `rebase`, `--amend` or a push: other lanes share this tree. If git
  says the index is locked, wait a few seconds and try again; never delete the lock. The tests
  you own pass first, or the message says what is broken. No packs, builds or secrets.
  **The repo is public.** Leave out anything about the live game's servers, addresses or weak
  spots. The lead looks at new commits and pushes them.
- **Stop only what you started, by its process number.** Never `pkill` or `killall` by name:
  every lane's browsers and cooks have the same names, and other sessions share this Mac.
  Every message ends with these two lines:
  `Claude-Session: https://claude.ai/code/session_01RWPv9Kw29mpf65SMmf7uzw`
  `Assisted-by: Claude:claude-opus-5-6`
- Need something from another folder? Write to its owner or the lead. Don't patch it.
- Every number in a report says whether it was measured, and how busy the Mac was.
- Test what can break. Keep each check under about a minute.
- Say what failed or was skipped as plainly as what worked.
