# Authoring zones as TypeScript: today's pipeline and the Engine 2 SDK

> Written by: Claude (Opus 5.6), 2026-12-22. Research only; no other file in
> any repo was changed.

How sure each claim is:

- **measured**: I ran it or counted it for this report.
- **recorded**: a journal or plan in the repos gives the number. I didn't rerun it.
- **read**: I read it in the code or a document.
- **inferred** or **proposed**: my reasoning or design. Nothing has tested it.

Short names for paths, all under `/Users/raynos/projects/games/`:

- `SD/` is `wildshard/sharddev/packages/`
- `META/` is `project-wildshard-meta/`
- `SP/` is `wildshard-singleplayer/`
- `SAGA/` is `wildshard/shard-showcase/docs/plans-jake/CLEANROOM-SAGA/`
- `shard-x/` is `wildshard/shard-x/`

Custom shaders are covered in [codex-custom-shaders.md](codex-custom-shaders.md).
Other agents have the WASM host and the question of whether each clean room's
generator runs without a browser. Those two reports were not in this folder when
I finished.

## 1. Short answer

**Jake's direction already exists and works.** Every live zone is a TypeScript
folder. `wildshard build` runs it in Node and writes a shard file. The newer
zones import three.js, build an ordinary `Scene`, and hand it to
`defineShard(identity, build)`. That path needs no browser.

**Engine 2 should copy that shape and replace what is behind it:**

1. A zone is a folder with a `zone.ts`. It imports three.js for shapes, maths
   and the scene graph. A small SDK adds what three.js has no word for: ground,
   realms, portals, movers, collision.
2. Node runs it and writes a plain binary **scene pack**.
3. The Rust `cook` tool turns the pack into `.wshard`: detail levels, pages,
   textures, compression.
4. `wshard watch` uses the same cook on only the part that changed.

**Five things to do differently from today's SDK:**

- Accept each zone's own shaders. Today's SDK takes only simple shader graphs,
  and most clean-room world materials go beyond that
  ([rooms-export.md](rooms-export.md)).
- Accept collision shapes other than boxes.
- Give authors words for realms, portals and detail levels.
- Use one back end for preview and build, not two that drift apart.
- Never let the engine into the build.

**The main risk is size, not approach.** The scene API is proven on small zones
(Brasscap, Glowfen, Mirror Salt, Mossgate). It has never carried one of the old
big zones, and today's clean rooms are far larger than the ones it did carry.

## 2. Today's pipeline

### 2.1 From folder to shard file (read)

1. `src/shard.config.ts` is 5 to 10 lines and exports `generate`
   (`shard-glowfen/src/shard.config.ts`, `shard-driftwood/src/shard.config.ts`).
2. `buildProject` starts the build (`SD/build/src/sharddev/project.ts:294`).
3. `authorModule` bundles the folder with rolldown and checks what it imports
   (`project.ts:88`, `SD/sdk/src/sharddev/bundle.ts:81`).
4. `executeBundle` writes the bundle to `tmp/sdk-execution/` and loads it with
   Node's own `import()` (`SD/sdk/src/sharddev/executeBundle.ts:37,57`).
5. `projectModule` calls `generate(ctx)` (`project.ts:120`). `ctx` offers a
   content-hashed cache, image reading and writing, texture encoders and script
   compilers (`SD/sdk/src/sharddev/projectGeneration.ts:106,182`).
6. The build checks the result, packs it and runs a proof.

It needs Node 24.18 or later (`SD/sdk/package.json:16`) and exactly three.js
0.186.0. The clean rooms ask for `^0.187.0` (measured).

**A browser is used in two places only:** a few bakes that draw pixels
(`SD/dev/src/sharddev/bake/nativeRaster.ts:31-32`), and the `prepare`, `hero`
and `upload` commands, which record shaders and take pictures.

### 2.2 Two ways to write a zone

**Hand-assembled (the six older zones).** Generators use three.js for shapes,
then write rows, tiles and files themselves. They also read large JSON files,
and four of the six use Blender Python.

**Scene source (the newer zones).** `defineShard`
(`SD/sdk/src/sharddev/scene/shard.ts:36`) runs a function that receives a
`world`. `world.scene` is a plain three.js `Scene`. `world.part()`,
`world.ground()`, `world.sky()` and helpers such as `solid(mesh)`
(`scene/author.ts:449`) and `animate()` (`:482`) add the rest. `scene/lower.ts`
then walks the scene and turns it into data.

Generator source, measured with `wc`:

| Zone | Style | Lines | Files | Import three |
|---|---|---|---|---|
| Driftwood | hand | 18,894 | 285 | 92 |
| Nalati | hand | 22,803 | 220 | 71 |
| Pine Hollow | hand | 23,309 | 253 | 78 |
| Sky Reach | hand | 9,122 | 181 | 39 |
| Dunes | hand | 5,974 | 124 | 20 |
| Nine Dragon | hand | 21,553 | 189 | 94 |
| Brasscap | scene | 1,604 | 10 | 8 |
| Glowfen | scene | 457 | 5 | 2 |
| Mirror Salt | scene | 2,983 | 28 | 14 |

Brasscap mixes both: the scene supplies the world, and 29 imported JSON files
supply the gameplay (`shard-brasscap/src/generators/shard.ts`).

### 2.3 How long it takes (recorded)

| Zone | Full build | Journal, in `project/journal/` |
|---|---|---|
| Nalati | 109.3 s | `2026-11-10-installed-store-runtime.md` |
| Driftwood | 66.0 s | same |
| Pine Hollow | 62.5 s | same |
| Nine Dragon | 43.5 s | same |
| Sky Reach | 34.0 s | same |
| Dunes | 33.5 s | `2026-11-10-store-map-runtime.md` |

- **Preview after a save:** 136 to 219 ms on Mirror Salt and 253 to 384 ms on
  Glowfen, without a page reload (their `2026-11-17-*-scene.md` journals).
- **Running the author's code is cheap.** The first Mossgate clean room's whole
  `buildWorld()` took 513 ms in plain Node for 1.05 million triangles
  (`META/project/archive/AUTHORING-PARITY-PLAN.md:69`). Most build time must
  therefore go into later steps such as textures, detail levels, packing and
  proofs (inferred).

### 2.4 What the scene API can't express (read)

| Limit | Where |
|---|---|
| `ShaderMaterial` refused as "raw GLSL" | `scene/lower.ts:127` |
| `onBeforeCompile` patches refused | `lower.ts:129` |
| Shader graphs: 5 slots, no vertex movement | `lower.ts:102-106` |
| Several materials on a mesh refused | `lower.ts:249` |
| `SpotLight` refused | `lower.ts:283` |
| `solid()` makes boxes only | `lower.ts:176` |
| Mover: at most 128 solids | `lower.ts:328` |
| Zone: at most 32 movers | `lower.ts:507` |
| Textures need their pixels in Node | `lower.ts:88` |
| No author words for detail levels | whole folder |
| No words for realms or portals | whole folder |

The boxes-only rule already hurt. Brasscap's tilted stair had to be written by
hand beside the scene, because `solid()` flattens a tilted box to an upright one
(`shard-brasscap/src/generators/shard.ts`, `stairCollider`).

## 3. What worked and what hurt

**Worked:**

- **Real three.js in Node.** Agents already know it. Clean-room code moved over
  "section by section" (Glowfen and Mirror Salt journals).
- **One fact, one place.** `solid(mesh)` derives the collision from the drawn
  object, so nobody types it twice.
- **Refusals that help.** An error names the object, the reason and the fix.
- **The generation cache**, keyed by content and shared safely between processes.
- **Fixed maths.** One zone once built to different bytes on ARM and x86,
  because `Math.sin` and others differ in the last bit. The SDK now installs
  its own versions (`SD/sdk/src/sharddev/deterministicMath.ts`).
- **Watch mode** that streams one changed part.

**Hurt:**

- **The look lived in JSON**, with shader graphs written by hand. The Template
  zone built that way took "three lanes and still lost on 11 of 12 subjects"
  against the clean rooms (`AUTHORING-PARITY-PLAN.md:26`).
- **Frozen data nobody could regenerate.** Some bakes photographed the running
  game. Jake banned this on 2026-10-10 (G320 in `SP/docs/plans/decisions.md`):
  "that is completely non-reproducible". Today's objection to exporting from
  headless Chrome is in the same spirit (inferred).
- **Zone code hidden in shared code.** In 30 hours, 22,043 lines that only one
  zone used landed in the game, SDK and engine, and no zone truly shrank
  (`SP/docs/reviews/shardfile-architecture-audit-2026-10-10.md`).
- **Two back ends.** Watch and build turn the scene into data separately. They
  drifted, and now need a four-camera picture comparison to stay close.
- **The build imported the engine**, in 38 files. Splitting it out took a whole
  plan (`META/docs/audits/2026-11-15-sdk-split-audit.md`).
- **Hand-typed limits and budgets**, instead of a compiler that works them out.

### Clean rooms turned into zones before (recorded)

| Room | What was lost or changed |
|---|---|
| Brasscap | baked shade and lamp light, dust, colour jitter |
| Brasscap | far mesas 320 m to 195 m, clouds 900 m to 200 m |
| Mossgate | port needed extra light; 7.65 MB became 9.64 MB |
| Mirror Salt | 2,600 instances merged into one mesh |
| Glowfen | road edges needed two tries |

- **Brasscap took about 5 days and 80 commits.** It was ported by hand first,
  then again by copying its code almost word for word into generators. The copy
  is what shipped (`SAGA/support/prototype-to-mmo/evidence/`).
- **Mirror Salt's merge was a tool bug.** The bake couldn't read instanced
  meshes. The download was 14.45 MB, against 5.25 MB with instancing.
- **Pale colours were a units mistake.** Clean-room colours are sRGB and the
  shard file's are linear (`shard-format/project/journal/2026-11-13-brasscap-cleanroom-port.md`).
  The SDK should convert them, not the author.
- **Those rooms were small.** Brasscap's was about 1,550 lines. Today's nine
  hold 51,000 to 112,000 lines of source each, game code included (measured).

## 4. Every scene-graph plan found

| Date | Plan | Status |
|---|---|---|
| 09-30 | SHARD-PLATFORM: code builds, data ships | built, then replaced |
| 09-30 | engine-fit v2: whole-game entity system | "skip"; ideas only |
| 10-10 | G301: SDK "feels like three.js" | decided |
| 10-10 | G311: generators use real three.js in Node | decided |
| 10-10 | Design system: `synth` writes `scene.json` | built; older form |
| 10-23 | G663: neighbours are detail levels only | decided |
| 10-24 | Roblox comparison: runtime object tree | advised against |
| 11-13 | AUTHORING-PARITY: compile three.js scenes | folded into next |
| 11-19 | SHARD-SOURCE: the scene API and watch | done, 262 of 262 |
| 11-22 | PROTOTYPE-TO-MMO: entities with parents | parked draft |
| 12-19 | Codex Rust grid: three.js only offline | in review |

All dates are 2026. Sources: `SP/docs/design/mmo/`, `SP/docs/plans/decisions.md`
(lines 17, 27, 379), `SP/docs/audits/shardfile-vs-roblox.md`,
`SP/project/archive/2026-11-04-shard-platform/design-system.md`,
`META/project/archive/` and `SAGA/`.

What they add up to:

- **Two different things are called "scene graph".** One is the author's
  three.js tree at build time. It was built and works. The other is a live tree
  of objects in the running game. It was advised against because it breaks fixed
  budgets, and the later version that answers that is parked. Engine 2's zone
  authoring needs only the first.
- **G301 is Jake's clearest wording:** the SDK must feel like three.js "so that
  all that knowledge about building beautiful worlds for the browser … can be
  ported over".
- **SHARD-SOURCE left a gap.** Porting an old big zone (Sky Reach) was ruled out
  of scope, so the API was never tested at that size.
- **Checked, not about authoring:** FRANKENTHREED (approved, blocked on a
  licence), HUNDREDX (speed), NEXT-BIG-BUILDS (draft), UNSTUCK, and KITCHEN-SINK
  (gameplay content, draft).

## 5. The shard format over time

### 5.1 Main decisions and why

| Date | Decision | Why |
|---|---|---|
| 09-30 | Ship data, not JavaScript | safe to run others' zones |
| 10-10 | Every output can be rebuilt | browser bakes were dead ends |
| 10-10 | No raw GLSL in public zones | GPU hangs, compile stalls |
| 10-17 | Scripts ship as compiled WASM | same bytes everywhere |
| 10-22 | Zero custom TypeScript per zone | one format for all |
| 11-04 | Raw file, then cook per engine | file isn't tied to an engine |
| 11-15 | Split SDK, build, dev, upload | engine was in the build |
| 11-24 | Counts that may only fall | sections kept multiplying |

Two lessons matter most for Engine 2:

- **"Zero custom code" was reached partly by moving code into the engine.** It
  ended with 250 named engine features, and about 4,570 lines that served one
  zone each (`SAGA/support/prototype-to-mmo/evidence/history-multi-repo-saga.md:128`).
  The shard files also held 387 custom sections on 24 October (G698), which
  then had to be removed.
- **The meaning lived in the engine, not the format.** The native-client audit
  (`SP/docs/audits/native-client-engines.md:18`) found that about 230,000 lines
  of TypeScript defined what the bytes meant. That, not reading the bytes, is
  what makes a second client expensive. Engine 2 is that second client.

### 5.2 Take

- Code runs at build time; only data ships.
- Raw description first, engine-specific cook second.
- Everything named by the hash of its content.
- Costs worked out by the compiler and reported per part.
- Instances kept as instances from start to end.
- One written spec with test files, owned by the Rust `format` crate.
- A few fixed scenes with approved pictures, checked on every change.
- "A shared feature needs two real users."

### 5.3 Avoid

- A new section or engine feature for each game mechanic.
- A second JSON language for the look.
- Hand-typed budgets, and frozen data without a recipe.
- Version numbers with upgrade chains. Engine 2 can rebuild from source.
- Shader lists recorded in a browser, which go stale (`cook.json`).
- Silent drops. If something can't be carried, the build says so.

## 6. Proposal: the Engine 2 SDK

Everything here is proposed unless marked otherwise.

### 6.1 Folder

```
zones/pine-watch/
  zone.ts            the entry: export default defineZone(...)
  parts/*.ts         plain TypeScript modules
  shaders/*.ts       this zone's own shaders
  textures/ models/  optional source files
out/pine-watch.wshard
out/pine-watch.report.json   size, triangles and time per part
```

There is no JSON to write and no budget to type in.

### 6.2 An example zone

```ts
import * as THREE from 'three';
import { defineZone, surface, solid } from '@engine2/sdk';
import { ridge } from './parts/ridge.ts';
import { dusk, moss, needles } from './shaders/index.ts'; // this zone's own shaders

export default defineZone({ slug: 'pine-watch', seed: 7 }, (zone) => {
  zone.sun({ azimuth: 215, elevation: 24, colour: '#ffd9a0', lux: 60_000 });
  zone.sky(surface(dusk, { haze: 0.35 }));
  zone.fog({ colour: '#c7b9a4', start: 120, end: 900 });

  const height = ridge(zone.noise('ridge'));            // plain function (x, z) => metres
  zone.ground(height, { step: 1, material: surface(moss, { scale: 0.4 }) });

  const bark = new THREE.MeshStandardMaterial({ color: '#4c3a2b', roughness: 0.9 });
  const leaf = surface(needles, { sway: 0.15 });
  const tree = new THREE.Group();
  tree.add(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.3, 4, 7).translate(0, 2, 0), bark));
  tree.add(new THREE.Mesh(new THREE.ConeGeometry(1.8, 6, 9, 4).translate(0, 6, 0), leaf));
  const random = zone.random('pines');
  zone.scatter('pines', tree, 4000, (at) => {           // stored once + 4,000 placements
    const x = random.range(-240, 240), z = random.range(-240, 240);
    if (Math.hypot(x, z) < 30) return false;            // keep the clearing open
    at.position.set(x, height(x, z), z);
    at.rotation.y = random.range(0, Math.PI * 2);
  });

  zone.part('tower', (part) => {
    const stone = new THREE.MeshStandardMaterial({ color: '#8d8778', roughness: 1 });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(6, 7, 30, 24, 8, true), stone);
    wall.position.y = height(0, 0) + 15;
    part.add(solid(wall, { shape: 'mesh', surface: 'stone' }));
  });

  const lift = new THREE.Mesh(new THREE.BoxGeometry(3, 0.3, 3), bark);
  zone.mover('lift', solid(lift), { path: [[9, 1, 0], [9, 30, 0]], seconds: 12, wait: 3 });

  const crypt = zone.realm('crypt', { sun: false, ambient: '#1b2233' });
  const hall = new THREE.Mesh(new THREE.BoxGeometry(20, 6, 40), bark);
  crypt.part('hall', (part) => part.add(solid(hall, { shape: 'mesh' })));
  zone.portal({ from: 'outside', to: 'crypt', at: [0, 1.5, 7], size: [2, 3], plug: '#0a0c10' });
  zone.spawn([0, height(0, 20), 20], { facing: 180 });
});
```

**Measured:** I ran this example against a throwaway stand-in for the SDK that
only walks the scene and hashes it. The shaders were empty stubs, and `ridge`
was a five-line function. Building the scene took 26 to 115 ms in Node 24.18 and
Bun 1.4, for 500,508 triangles and 3,955 placed trees, with no browser. It shows that
three.js code of this shape runs in both. It shows nothing about the cook, the
shaders or the finished look.

### 6.3 What the API needs

| Need | Proposed call | Rule |
|---|---|---|
| Meshes | `zone.part(name, build)` | any three.js `Mesh` |
| Instancing | `zone.scatter`, `InstancedMesh` | never merged |
| Ground | `zone.ground(height)` | flat at the road edge |
| Plain look | `MeshStandardMaterial` | colours converted |
| Custom look | `surface(shader, params)` | must bake for distance |
| Light, sky | `zone.sun`, `sky`, `fog` | one set per zone |
| Lamps | `PointLight`, `SpotLight` | baked if they never move |
| Movers | `zone.mover(name, object, path)` | formula of server time |
| Collision | `solid(mesh, { shape })` | box, hull or mesh |
| Interiors | `zone.realm(name)` | own light, hidden outside |
| Portals | `zone.portal({ from, to, at })` | flat plug when far off |
| Detail | automatic; `far:` to override | cook makes the levels |
| Chance | `zone.random(name)` | seeded by zone and name |
| Traversal | `zone.zipline`, `zone.water` … | rows in the GAME chunk |

Notes on the harder ones:

- **Shaders are typed graphs written in TypeScript**, as
  [codex-custom-shaders.md](codex-custom-shaders.md) recommends, not raw WGSL
  strings. The build must draw every shader's distant look in advance, and it
  can only do that reliably with code it can read. That report also proposes
  the limits: 80 functions and 12 pipelines per zone.
- **Every clean-room GLSL shader then needs porting.** That is likely the
  largest single cost of moving the rooms over (inferred).
- **three.js materials and lights become data.** The engine doesn't run
  three.js. It reads their colour, roughness and maps.
- **Detail is automatic**, because hand-made levels don't scale to large rooms.
  An author can supply a `far` version when the automatic one looks wrong.
- **Budgets are reported per part**, with the name of the part that costs too
  much. A build stops only at the format's own limits and the shader limits.

### 6.4 What runs where

```
zone.ts + three.js ──Node──> scene pack ──Rust cook──> .wshard
                              (binary)                 + report
```

- **Support Node, not Bun.** Today's SDK is proven there. I compared 11 maths
  functions on this Mac, and 9 gave different last bits in Bun (measured). Only
  `pow` and `sqrt` matched. The example still hashed the same, because rounding
  to 32 bits hid it. A large zone may not be so lucky.
- **The scene pack replaces GLB as the handover.** It holds raw arrays plus a
  small table: meshes, placements, materials, shader graphs, colliders, realms
  and movers. GLB would need private extensions for several of those, and GLB
  instancing already failed once (Mirror Salt). `wshard inspect --glb` can still
  write one for viewing in Blender. This changes
  [shard-format.md](shard-format.md) §9.
- **No page, canvas or WebGL in zone code.** Textures come from files or plain
  arrays of pixels. If a bake needs a GPU, the Rust tool uses native `wgpu`, not
  Chrome.
- **The SDK never imports the engine**, and the engine never imports three.js.

### 6.5 Same input, same bytes

- Install fixed maths functions before zone code runs, by porting today's file.
  Supporting Bun later would mean adding `cbrt` and `hypot` to it.
- `Math.random`, `Date` and network calls throw during a build.
- Pin one exact three.js version for all zones.
- Record the tool versions and source hash in the file.
- `wshard check` builds twice and compares.

### 6.6 Caching

- **Per part, in Rust.** The key is the hash of the part's arrays plus the cook
  settings and version. If those are the same, the pages are reused.
- **The author's code just reruns.** Slow steps, such as carving rock, can use
  `zone.cached(name, inputs, make)`.
- **Any setting that changes output belongs in the key.** One missed environment
  variable once served the wrong files (`projectGeneration.ts:142`).

### 6.7 Time targets

| Step | Target | Today, recorded |
|---|---|---|
| Rerun the zone's code | under 2 s | 0.5 s (Mossgate) |
| Save to seeing one part | under 1 s | 0.14 to 0.38 s |
| Full cook, nothing cached | under 60 s | 34 to 109 s |
| Full cook, one part changed | under 5 s | no figure found |

These are goals to test, not promises. Rock carving could break the first two:
Sky Reach's clean room took 40 s to bake in a browser
([rooms-export.md](rooms-export.md)).

### 6.8 Commands and the preview loop

| Command | Does |
|---|---|
| `wshard new <slug>` | makes a small working zone |
| `wshard watch <dir>` | live preview in the real engine |
| `wshard build <dir>` | writes `.wshard` and the report |
| `wshard check <dir>` | edges, build twice, pictures |
| `wshard inspect <file>` | lists contents; can write GLB |

On each save, `watch` reruns the zone, finds which parts changed, cooks only
those, and sends the new pages to the running engine. A full build follows in
the background when the author pauses.

It must use **the same cook as `build`**, making the fine levels first. That
removes the drift that needs policing today. Two habits to copy: keep one Node
process alive with three.js loaded, and check files by polling, since
file-change events did not arrive on this Mac (recorded).

### 6.9 Moving the rooms over

1. **Prove one big room first.** Sky Reach or Pine Hollow would answer the
   question SHARD-SOURCE left open. Do it before fixing the API.
2. **Copy generator modules, not the game.** That is what worked for Brasscap.
3. **Compare pictures from fixed cameras** in the clean room and in Engine 2.
4. **List every loss in the report**, so nothing disappears quietly.
5. **Older live zones** can reuse their generators, but their hand-written rows
   need replacing with SDK calls.

## 7. What I could not verify

- **No build was run.** All full-build and watch times come from journals, on
  versions that have since changed.
- **Whether the clean rooms' generators run in Node.** Another agent has this.
  The 513 ms result is for the older, much smaller Mossgate room.
- **Cook speed.** The Rust cook doesn't exist.
- **Whether baked distant looks match the live shaders.** Nothing is built.
- **Bytes matching across ARM and x86.** I had one ARM Mac.
- **Gameplay.** The example covers the world only. Enemies, quests and scripts
  are outside the first demo and are not designed here.
- **Coverage.** I sampled the older zones' generators, and searched Jake's asks
  for authoring terms, rather than reading all of them. A plan that uses other
  words for "scene graph" could be missing from section 4.
