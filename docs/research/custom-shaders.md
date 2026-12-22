# Can every zone bring its own shaders?

**Yes. Zones can ship their own shaders in their data files, and the engine
does not need a fixed list of materials.** The price is compile time, and we
pay it early, while the zone is still far away.

What I recommend:

- **Authors write surfaces in TypeScript, as a node graph with a TSL-like
  API.** They can drop in small WGSL functions where the graph runs out.
  Our build tool turns both into WGSL.
- **A zone ships at most 8 compiled groups of up to 8 surface functions.**
  Aim for 4 groups. There can be thousands of different zones.
- **Start compiling 1,000 m out and allow 16 compiles at once.** Always do
  the zone we could reach soonest first.
- **Live shaders draw within 240 m. A baked picture of the same surface draws
  beyond that.** The baked picture also stands in if a compile is late.
- **Never use the synchronous create call.** It delayed frames by about one
  second per pipeline.

**Astra's compile targets fail, but the overall design survives.** Chrome made
11 to 16 cold groups a second here, not 60. A cold batch of 108 took 6.8 to
7.8 s, not 2.5 s. A simulation using the measured speed suggests the player
never needs that whole batch at once. Section 1 lists every disagreement.

**Three things are unmeasured:** a phone, a slow PC, and whether the baked
picture matches closely enough at 240 m.

**How sure each number is.** "Measured" means I ran it here. "Read" means it
comes from a source or our code. "Inferred" is my arithmetic or judgement.

## 1. What Chrome can do

**Test conditions.** Chrome 159.0.8154.113, `--headless=new`, on an M5 Max.
Other agents kept the Mac very busy: the load average was 36 to 134 on 18
cores. My jobs also ran at low priority. So the wait times are pessimistic.
The GPU is much faster than an ordinary laptop's, so frame costs are optimistic.

**The shaders.** Every one was structurally different, because Chrome and macOS
both cache compiled code. One group is 8 functions of 150 operations each, about
39 KB of WGSL, with shared lighting and shadow code. Meanwhile a frame loop drew
48 other pipelines at 120 Hz, from the worker that owns the canvas.

### Astra's four questions (measured)

| Target                     | Result                       | Verdict      |
|----------------------------|------------------------------|--------------|
| 60 cold groups/s           | 4-5 at 4 jobs, 11-16 at 16   | Fails        |
| 108 fetched to warm, 2.5 s | 6.8-7.8 s at 16, 27.5 s at 4 | Fails        |
| Worker start p99 <0.10 ms  | 0.2-2.4 ms, one run 4.8      | Fails        |
| Worker finish p99 <0.10 ms | 0.01-0.1 ms, worst run 0.21  | Mostly passes|
| GPU memory levels off      | Yes, over 2,900 groups       | Passes       |

### Cold compile speed (measured)

| At once | Groups/s | Time each, p50 | Longest seen |
|--------:|---------:|---------------:|-------------:|
|       1 |      1.2 |         791 ms |       1.05 s |
|       4 |  3.9-5.1 |   757-1,012 ms |       1.23 s |
|      16 |    11-16 |   928-1,217 ms |       2.21 s |
|      32 |    11-13 | 2,077-2,325 ms |       3.82 s |

- **The CPU sets the limit.** One group costs about 2.1 billion processor
  cycles, or 650 to 1,000 ms of CPU time here. I infer about 0.5 s on an idle
  fast core. Sixty a second would need about 30 such cores.
- **An idle Mac would not rescue the target.** Perfect use of all 18 cores
  would still need about 3 s for 108 groups (inferred).
- **Longest queue wait** in the 108 batch was 5.9 to 6.8 s with 16 at once.
- **A steady 9 a second works.** With 16 at once, nothing queued. Between 4 and
  6 of about 1,800 frames were more than 12.5 ms apart.
- **A steady 12 a second also held for four minutes.** The longest queue wait
  was 0.31 s, and 181 of 29,092 frames were late.
- **Going flat out disturbs frames.** In the two 108 batches, 48 of 934 and 70
  of 802 frames were late.

### First draw and worker time (measured)

| Per group            |        p50 |        p99 |
|----------------------|-----------:|-----------:|
| Start the job        | 0.1-0.2 ms | 0.2-2.4 ms |
| Finish the job       |   0.005 ms | 0.01-0.2 ms|
| Encode a hidden draw |    0.02 ms | 0.03-0.3 ms|

The first draw of a new pipeline takes this long to complete:

| Load                     |      p50 |      p95 |  Worst |
|--------------------------|---------:|---------:|-------:|
| Steady 3 to 12 a second  | 1.5-3.3 ms | 5-20 ms |  64 ms |
| Flat out                 |  8-24 ms | 15-72 ms |  82 ms |

So the first draw must be a tiny hidden one, before the surface appears.

### Group size and function size (measured, 16 at once)

| Group             | Groups/s | CPU per group | Functions/s |
|-------------------|---------:|--------------:|------------:|
| 1 x 60 operations |       42 |        236 ms |          42 |
| 1 x 150           |    20-32 |        402 ms |       20-32 |
| 2 x 150           |       24 |        477 ms |          48 |
| 4 x 150           |       20 |        524 ms |          80 |
| 8 x 60            |       22 |        483 ms |         174 |
| 8 x 150           |    11-16 |  660-1,040 ms |      88-128 |
| 8 x 600 (148 KB)  |      3.9 |      1,980 ms |          31 |

**Grouping by eight works.** It compiles about four times as many functions for
the same CPU. Each pipeline has a fixed cost of about 230 ms for the shared
code, and a group pays it once. Big functions are the danger. The 8 x 600 group
took 3.5 to 4.0 s.

### Synchronous against asynchronous (measured)

| Call                      | Effect on frames                      |
|---------------------------|---------------------------------------|
| Sync, in a worker         | Frames finish about 940 ms late       |
| Sync, on the main thread  | Frames finish about 880 ms late       |
| Async, main thread, 6/s   | 12 of 1,088 late, longest gap 78 ms   |
| Async, in a worker, 6/s   | 18 of 1,774 late, longest gap 50 ms   |

A worker does not save the sync call, because it blocks the browser's GPU
process. The [WebGPU specification](https://www.w3.org/TR/webgpu/) prefers
async for this reason. `platform.md` found that wgpu 31.0.1 has no async call,
so we must call the browser API directly from Rust.

### Memory after pipelines are dropped (measured)

I created 2,900 different groups at 12 a second and kept the newest 96.

- The GPU process started at 515 MB, with 48 pipelines already loaded.
- It held 540 to 580 MB for most of the run and peaked at 608 MB.
- After I dropped the kept groups it returned to 516 MB, where it began.
- One live group costs about 0.4 to 0.5 MB (inferred).
- During the run it crept up by about 20 MB. It came back at the end, so I
  read this as delayed clean-up, not a leak.

**A pipeline has no `destroy()`**, which I confirmed in the specification. We
drop the reference and the browser frees it later. A count limit is therefore a
strong guide to memory, not a guarantee.

### Coming back to a zone (measured)

| Run of the same shaders       | Groups/s | Compile CPU each |
|-------------------------------|---------:|-----------------:|
| First ever                    |       15 |           751 ms |
| Second, same Chrome profile   |      102 |             0 ms |
| New profile, macOS cache kept |       93 |            95 ms |

Revisits are nearly free. After the 2,900-group run Chrome's shader cache held
341 MB on disk. I did not find its limit, so expect old zones to go cold.

### Real room shaders (measured)

I converted 418 real room programs, and 361 made a working pipeline unchanged.
They cost about 220 ms of CPU each (inferred from two runs). Those over 30 KB
took about 480 ms at the median and 1.4 s at worst. So my generated shaders are
in the realistic range.

### Is headless Chrome representative?

- **For compile time and memory, yes** (inferred). It uses the same GPU process,
  shader compiler and Metal driver path as a normal window.
- **For dropped frames, only partly.** There is no real display, so I measured
  timer gaps and GPU completion. A windowed test is unmeasured.

### Where I disagree with codex-custom-shaders.md

1. **60 a second is out of reach, and unnecessary.** It assumes nine zones are
   needed together. Only four can be within 240 m, and the queue can put those
   first.
2. **Four compiles at once is too few.** Use up to 16.
3. **Twelve groups per zone is too many.** Cap it at 8.
4. **590 m leaves too little room.** Use 1,000 m.
5. **A 0.10 ms worker start is not realistic.** Allow 1 ms and start at most
   one job per frame. A few starts will still go over.
6. **160 nodes, 4 textures and 128 operations is too tight.** Nine Dragon's
   median graph has 269 nodes, and 128 room programs use more than 8 textures.
   Those limits would bring Jake's complaint back.
7. **Do not ban WGSL.** Allow it as a checked node (section 4).

**We agree on** grouping by eight, live shading to 240 m, a blend from 160 m,
four live zones, 192 pipeline slots, and never swapping a late shader in view.
Astra's guess of 0.5 MiB per pipeline is also about right.

## 2. The shaders we really have

### The eight clean rooms

**Measured.** I ran each room on its phone settings and captured every shader
program that linked. The total is 638, of which 626 are different.

| Room         | Programs | World | Median pixel shader |
|--------------|---------:|------:|--------------------:|
| Pine Hollow  |      111 |    48 |                83 K |
| Cratefall    |      145 |    39 |                66 K |
| Signal Dunes |       81 |    34 |                41 K |
| Brasscap     |       43 |     - |                 9 K |
| Sky Reach    |       61 |    25 |                 5 K |
| Driftwood    |       76 |    22 |                14 K |
| Nalati       |       57 |    19 |                16 K |
| Mossgate     |       64 |    41 |                47 K |

"World" counts programs used by scenery, movers or grass. Sizes are raw source
characters, including three.js code that is switched off. After preprocessing,
the median of the shaders I could convert is 4.8 K and the largest is 110 K.
Brasscap uses node materials, so I could not tie its programs to objects.

**How they were made** (measured, materials rather than programs):

| Room         | Own shader | Patched | Node | Stock |
|--------------|-----------:|--------:|-----:|------:|
| Pine Hollow  |         20 |     110 |    0 |    30 |
| Cratefall    |         31 |      85 |    0 |   121 |
| Signal Dunes |         98 |     105 |    0 |    16 |
| Brasscap     |         43 |       0 |   27 |     1 |
| Sky Reach    |        209 |       0 |    0 |     0 |
| Driftwood    |         58 |      59 |    0 |    15 |
| Nalati       |        167 |       0 |    0 |     4 |
| Mossgate     |        127 |       0 |    0 |     0 |

"Patched" means a stock three.js material edited through `onBeforeCompile`.
Sky Reach, Nalati, Mossgate and Brasscap have almost no stock materials.

**What they do.** This is a text search over the preprocessed programs, so
treat it as a guide. "Noise" and "loop" count too high, because shadow code can
match both.

| Feature                          | Programs of 638 |
|----------------------------------|----------------:|
| Loop                             |             383 |
| Procedural noise or hash         |             341 |
| Animated in the pixel shader     |             330 |
| Uses derivatives                 |             314 |
| Cut-out (discard)                |             240 |
| Moves vertices over time         |             209 |
| More than 8 textures             |             128 |
| Blended                          |             127 |
| Instanced                        |             117 |
| Reads the screen or a reflection |              13 |
| Reads a texture to move vertices |              13 |
| Writes its own depth             |               1 |

**The families, and whether a fixed set would do** (inferred from the code):

| Family          | Needs                    | Fixed set enough? |
|-----------------|--------------------------|-------------------|
| Ground blend    | maps, noise, story state | No                |
| Water           | time, depth, reflection  | No                |
| Leaves, grass   | wind, instance data      | Mostly            |
| Sky, clouds     | time, sun, noise         | No                |
| Own light, toon | sun, shadow, ramps       | No                |
| Glow, signs     | time, mask               | Mostly            |
| Effects         | time, instance, blending | Partly            |
| Plain props     | maps, colour             | Yes               |

Examples a fixed set would lose:

- Mossgate's 700-line ground, which turns from grey to green as story fires are
  lit.
- Sky Reach's own lighting, fog and clouds in every pixel.
- Driftwood's toon light and tidal sea.
- Signal Dunes' sand, shaped in the shader by rings that follow the camera.
- Nalati's water, which reflects the height map.

**This supports Jake's objection.** Eight kinds could cover props and many
leaves. They could not cover the parts that make each room look like itself.

### Today's format

**Read.** Today's Wildshard format does allow custom materials, as data. A
material can be `{family: "graph"}` and point to a JSON node graph. It cannot
contain shader source. The live zones have almost no hand-written shaders left.

Engine 2's draft format is stricter. It says "no code in the file" and has
64-byte rows for about eight kinds. That rule should go.

## 3. How others do it

This section is read from the linked sources unless marked.

| Engine      | Custom shaders?      | While one compiles          |
|-------------|----------------------|-----------------------------|
| Unreal      | Yes, graphs and HLSL | Skip it, or default look    |
| Fortnite    | Graphs, no HLSL node | As Unreal (inferred)        |
| Unity       | Yes                  | Warm up beforehand          |
| Godot 4.4+  | Yes                  | Slower general shader       |
| VRChat      | PC yes, phone limits | Built-in stand-in if blocked|
| Roblox      | No                   | Not needed                  |
| Second Life | Standard materials   | Not needed                  |

- **Unreal** compiles pipelines ahead when an object loads. Until one is ready
  it either
  [skips the object or draws a default material](https://dev.epicgames.com/documentation/en-us/unreal-engine/pso-precaching-for-unreal-engine).
  The driver's disk cache makes later loads take a few milliseconds. Our
  `unreal.md` notes spikes of 20 to 30 ms when many finished together.
- **Fortnite's creator tool** has no custom HLSL node, according to
  [a forum thread](https://forums.unrealengine.com/t/custom-node-missing-in-uefn-material-editor/2349701).
- **Unity** can
  [record the pipelines used and warm them, all at once or in steps](https://docs.unity3d.com/6000.0/Documentation/Manual/shader-prewarm.html).
- **Godot** draws with a
  [general "ubershader" and swaps in fast versions](https://docs.godotengine.org/en/stable/tutorials/performance/pipeline_compilations.html)
  as they finish. An engine's general shader cannot stand in for one an author
  invented (inferred).
- **VRChat** replaces a blocked avatar shader with
  [a built-in one that keeps the standard settings](https://creators.vrchat.com/avatars/shader-fallback-system),
  such as the main texture and colour.
  [Quest avatars](https://creators.vrchat.com/platforms/android/quest-content-limitations/)
  may only use its own mobile shaders.
- **Roblox** creators have
  [asked for custom shaders](https://devforum.roblox.com/t/we-want-shaders/3985196).
  This is forum evidence.
- **Second Life** uses [standard glTF materials](https://wiki.secondlife.com/wiki/PBR).
  I found no source on custom shaders there.

**The lesson.** Each engine limits what authors write, warms shaders early, or
accepts a stand-in. Our edge is that zones are built offline, so the stand-in
can be a baked picture of the real surface.

### Languages

| Language  | For us                      | Against                    |
|-----------|-----------------------------|----------------------------|
| TSL       | Authors know it, TypeScript | Tied to three.js internals |
| WGSL      | What the browser takes      | No imports, new to authors |
| Slang     | Modules, many targets       | New language, extra tool   |
| GLSL      | The rooms already use it    | WebGPU does not accept it  |
| Own graph | Can cost, bake and simplify | We must maintain it        |

**naga** is a checker and translator, not an authoring language. Its README
lists [WGSL input as fully validated, and GLSL as 440+ Vulkan style
only](https://github.com/gfx-rs/wgpu/blob/trunk/naga/README.md). Three.js GLSL
is a different dialect, so it needs a step in between (section 6).

## 4. Our own shader graphs

### How they work

**Read**, mainly from `shard-format/src/format/materialGraph.ts`:

- A graph is plain JSON. Nodes have an operation and inputs. There are 127
  operations plus 2 style operations.
- A graph has stages: vertex movement, shadow movement, surface, lighting,
  outline, fog and full-screen finish.
- Parameters are typed, have ranges, and can follow the time of day or shard
  state. Changing one never recompiles anything.
- Each operation has a price. Add costs 1, a texture read 4, noise 40, a wave
  120. The checker adds these up without running three.js.
- Loops are at most 16 steps. The default budget is 160 nodes, 4 textures and
  480 cost. The hard limit is 4,096 nodes, 16 textures and 8,192 cost.
- Authors write TSL in TypeScript. The build turns it into JSON, removes
  duplicates and names files by their content.
- The engine turns the JSON into GLSL at run time with its own emitter.

### What live zones ship

**Measured** from the zone sources. All of them pass the checker.

| Zone         |   Graphs | Nodes, median/max | Cost, median/max |
|--------------|---------:|------------------:|-----------------:|
| Nine Dragon  |       55 |       269 / 4,052 |      386 / 6,112 |
| Sky Reach    |       39 |          84 / 455 |        192 / 708 |
| Driftwood    |       34 |          31 / 709 |       34 / 1,542 |
| Nalati       |       29 |         116 / 989 |      198 / 2,047 |
| Pine Hollow  |       27 |       141 / 1,098 |      246 / 1,923 |
| Sunscar      |        9 |         123 / 157 |        240 / 275 |
| 18 plots     | 6-7 each |      57-104 / 160 |    106-146 / 262 |

The remaining small zones ship one graph each.

### What it cost

**Read** from our own earlier measurements:

- A graph toon draw took 2.2 to 2.8 µs of CPU, against about 0.5 µs for the
  classic one. On the phone it was about 45 against 8 µs. A per-draw JavaScript
  hook caused 85% of it. The shader itself did not.
- Building node materials at run time took 4.0 to 7.7 s at phone CPU speed.
- A new program took about 250 ms. One seen before took 25 to 45 ms.

### What authors could not say, and what hurt

- **The vocabulary kept running out.** Operations grew from about 55 to 127 in
  ten weeks (approximate, from git). A missing operation needs an engine change.
- **Material graphs cannot read the screen.** Sun shafts and screen reflections
  had to be engine passes.
- **Before graphs, the four built-in families could not make** Nalati, Nine
  Dragon, Dunes or Sky Reach. Each needed engine code used by that shard alone.
- **The TSL converter refuses** custom functions, code nodes and loops written
  in TSL.
- **The runtime glue broke things.** Colour was converted twice, shadows
  ignored vertex movement, and trees vanished when programs shared the wrong
  instance data.
- **Cost limits do not prevent a GPU hang.** Our own design note says so.

### What to take and what to leave

**Take:** the JSON graph, the typed checker, prices, stages, parameters, the
content-named files, and refusing with a reason instead of quietly swapping.

**Leave:** building nodes or shader text at run time, per-draw hooks, and
engine layers that serve one zone.

### Which authoring route

| Question              | (a) Graph | (b) WGSL | (c) Both |
|-----------------------|:---------:|:--------:|:--------:|
| Any look possible     |  Nearly   |   Yes    |   Yes    |
| Cost known at build   |    Yes    |  Partly  |  Mostly  |
| Simpler phone version |    Yes    |    No    |  Mostly  |
| Familiar to authors   |    Yes    |    No    |   Yes    |
| Old GLSL ports easily |    No     |  Mostly  |  Mostly  |
| Waits on engine work  |    Yes    |    No    |    No    |

**I recommend (c).** The graph is the normal route. A WGSL function is one kind
of node in it, with typed inputs and outputs.

**The case against (c)** is that our earlier study found no idea that strictly
needed raw code. But the vocabulary has more than doubled since, and Jake's
target is thousands of zones. One missing operation should not wait for an
engine release.

**Rules for a WGSL node:**

- It is a pure function. It declares no bindings and writes to no buffers.
- It reads textures only through the inputs we pass in.
- Loops have a constant limit of 16 steps. No recursion.
- naga checks it at build, and we walk its parsed form to price it.
- The author supplies a cheaper phone version, or accepts the baked look there.

## 5. The design

Everything in this section is a proposal unless marked.

### What a material is

An author supplies two functions. The engine owns everything around them.

```wgsl
fn vertex_move(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f
fn surface(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface
```

- `PixelIn` has position, normal, texture coordinates, vertex colour, view
  direction, shadow, time and distance.
- `ZoneRow` has that zone's own sun, sky, fog, wind and story values.
- `Surface` returns colour, normal, roughness, glow and coverage. An author can
  instead return final light, for toon or Sky Reach styles.
- `MaterialRow` holds the numbers. A hundred tints share one function.

### At build time

1. Turn each graph into WGSL and remove duplicates.
2. Sort functions by fixed state: solid, cut-out, blended.
3. Pack them into groups of up to 8 behind a flat material number.
4. Check them with naga and price them.
5. Compile and draw every group in Chrome, and record the time.
6. Bake the far look, then compare it with the live look at 240 m.
7. Refuse the zone, naming the graph and node, if any step fails.

The zone file carries only the zone's functions. The engine adds its shared
code when it creates the module.

### Limits per zone on desktop

The compile times behind these are measured. The GPU time needs a test on the
target laptop.

| Limit                     | Value                               |
|---------------------------|-------------------------------------|
| Groups (pipelines)        | 8 maximum, 4 as the target          |
| Functions per group       | 8                                   |
| Nodes per group           | 1,200                               |
| Nodes per function        | 600, or 1,200 for one ground shader |
| WGSL per group            | 64 KiB                              |
| Textures per function     | 8, or 16 for the ground             |
| Loops                     | Constant, 16 steps                  |
| Vertex movement           | 2 m, declared and clamped           |
| Compile time in the build | 1.5 s per group                     |

The eight groups include cut-out, blended and moving-shadow versions. Nine
Dragon's largest graphs, near 4,000 nodes, would need splitting.

### On the way in

- **Within 1,000 m:** fetch the shader part of the file first and queue it.
- **Queue order:** the time until the player could be 240 m away. Re-sort it as
  the player turns.
- **At once:** 8 normally, 16 when a deadline is near. Start one per frame.
- **When one finishes:** draw it once to a tiny hidden target, at most one per
  frame. Only then mark it ready.
- **When a zone drops far behind:** keep its pipelines until 192 are held, then
  drop the least recently used.

**Simulated**, with 1.1 s per compile and 16 at once, or 14.5 groups a second.
That is within the measured range. "Late" is the number of zones not ready at
240 m, at 100 m/s and in a straight dive:

| Start at | Groups per zone | Late on ground | Late in dive |
|---------:|----------------:|---------------:|-------------:|
|    590 m |               8 |              0 |            0 |
|    590 m |              12 |              0 | 2, by 0.9 s  |
|    800 m |              12 |              0 |            0 |
|  1,000 m |               8 |              0 |            0 |

The same simulation for a machine that compiles more slowly, from 1,000 m:

| Machine           | 4 groups per zone  | 8 groups per zone      |
|-------------------|--------------------|------------------------|
| Half as fast      | Never late         | Dive late by 0.2 s     |
| A quarter as fast | Dive late by 0.2 s | Falls behind on ground |

**That is why 4 groups is the target.** On a slow machine the engine should cut
the number of live zones, and the rest stay baked.

### How the hand-over stays invisible

- Below 160 m the live shader draws. From 160 to 240 m we mix towards the baked
  look. At 240 m the picture is exactly the baked one.
- The mix follows distance, not a timer. Nothing changes when a compile ends.
- If a shader is late, that surface stays baked until it leaves the mixing
  range. The player sees less detail, not a pop or a stall.
- Both looks share large movement: wave phase, tree sway and glow rhythm. Only
  fine detail fades.

**The weak spot is change over time.** Cratefall and Nalati have changing light,
and Mossgate's ground changes with the story. One baked picture cannot match
all of that. Bake surface colour and light separately, plus two end states
where the story changes the land. This match is unmeasured, and it needs a test
before we freeze the format.

### Drawing it

1. A compute pass finds the visible clusters.
2. It counts them per group and writes one list per group.
3. The CPU issues one indirect draw per group, even if its list is empty.

**Near a border with nine zones around:**

| Item                              |    Count | Basis     |
|-----------------------------------|---------:|-----------|
| Zones ready within 1,000 m        |       21 | Simulated |
| Zone pipelines ready, 8 per zone  |      168 | Inferred  |
| Of those, in the nearest 9 zones  |       72 | Inferred  |
| Zone pipelines kept at most       |      192 | Proposed  |
| Memory for 192                    | 77-96 MB | Inferred  |
| Zones drawing live, at most       |        4 | Simulated |
| Custom draws per frame, at most   |       32 | Inferred  |

**What a frame costs (measured, but noisy).** I filled a 3,024 x 1,964 screen
once, with the shading split over 1, 16 or 64 pipelines. Median GPU time was
0.7 to 1.7 ms at 60 operations and 1.2 to 1.6 ms at 150. More pipelines showed
no extra cost. Encoding took about 0.1 ms of CPU.

An ordinary laptop will be slower. Overlapping leaves are unmeasured, and they
are the likeliest thing to break the 4 ms budget.

**Shadows.** Still scenery bakes its shadows. For moving leaves, one extra
depth-only group per zone reuses the zone's vertex functions. It counts towards
the 8. Far shadows use the baked shape.

### Safety

- **No web page can stop a shader that is already running.** We can only keep
  bad ones out.
- The build refuses open loops, recursion, buffer writes and unpriced nodes.
- It test-draws each group full screen in a throwaway browser.
- If the GPU device is lost, rebuild with baked looks first. Then block the
  groups that were new, by content hash.
- Accept only files our build tool signed. A checksum alone does not prove that.

### What breaks, and how a zone declares it

| Wish                 | Answer                                  |
|----------------------|-----------------------------------------|
| See through water    | Declare it. One shared copy per frame   |
| Screen reflections   | Engine feature, zone sets the values    |
| Flat mirror          | One at a time, 512 px, baked scenery    |
| Full-screen look     | Only inside the zone, fades at the edge |
| Own depth            | Refused. One room program does this     |
| Own render passes    | Refused in version 1                    |
| Own simulation       | Refused in version 1. Bake it as a track|
| Camera-shaped ground | Becomes normal pages (Signal Dunes)     |

**This is the real limit on freedom.** Surfaces, light, sky and movement are
open. The order of drawing is not. Only 13 of the 638 room programs read the
screen or a reflection, but they include the main water in three rooms.

A copy of the screen also splits the main pass. That is costly on phones, so
phones should use the baked reflection.

### iPhone Safari (unmeasured here)

**Read** from the bug reports and `platform.md`:

- Safari finished 24 heavy pipelines all together after about 1.5 s on an M3
  Max ([bug 334345](https://bugs.webkit.org/show_bug.cgi?id=334345)).
- On an iPhone 11 Pro, 140 shader modules added 109 MB, mostly returned on
  release ([bug 329781](https://bugs.webkit.org/show_bug.cgi?id=329781)).

**Starting point for phones:** 4 groups per zone, 2 compiles at once, live
shading to 120 m, and only the nearest zone or two live. If a real phone cannot
keep up, it shows the baked look everywhere. The zone file does not change.

## 6. What authors write, and moving the old rooms

**Authors keep writing TypeScript.** A surface looks much like TSL:

```ts
surface('wet-sand', ({ uv, time, zone }) => {
  const wet = wgsl('fn wet(p: vec2f, t: f32) -> f32 { ... }')(uv, time);
  return { colour: mix(dry, dark, wet), roughness: mix(0.9, 0.2, wet) };
});
```

Our own small library should provide these calls. It should not import the
three.js classes, because the current converter depends on their class names.

**Moving GLSL over.** I tested an automatic route: glslang to SPIR-V, then
spirv-opt, then naga to WGSL.

| Room         | Converted | Room      | Converted |
|--------------|----------:|-----------|----------:|
| Pine Hollow  |  53 / 111 | Sky Reach |   61 / 61 |
| Cratefall    |  63 / 145 | Driftwood |   44 / 76 |
| Signal Dunes |   35 / 81 | Nalati    |   57 / 57 |
| Brasscap     |   42 / 43 | Mossgate  |   63 / 64 |

**Measured: 418 of 638 (66%) converted, and 361 of those ran in Chrome.** Most
failures were mechanical. The largest groups were arrays of shadow textures
(124) and matrix or array inputs (75). Another 126 needed a WGSL check turned
off, because they read a texture inside a branch. Those need fixing by hand or
explicit gradients.

**Converting a whole program is not the goal.** It brings three.js lighting with
it. The practical steps for a room are:

1. Take only the author's own code: the patch, or the body of the shader.
2. Convert its helper functions to WGSL nodes with the route above.
3. Connect inputs such as time, sun and shadow to the engine's names.
4. Join the pieces in a graph, so it can be priced and baked.
5. Compare against screenshots of the room.

Rooms that use their own shaders throughout (Sky Reach, Nalati, Mossgate)
convert best. Rooms that patch three.js (Pine Hollow, Cratefall, Signal Dunes)
need more work.

## 7. What to test next

1. **Match at 240 m.** Bake Mossgate's ground and Nalati's water, then compare
   at two times of day. This decides whether the idea looks right.
2. **A real phone.** Compile speed, memory and frame time in Safari.
3. **A slow Windows laptop.** I have no figures for Chrome's Windows compiler.
4. **An idle Mac in a visible window**, to replace my pessimistic frame gaps.
5. **Four zones meeting**, with overlapping leaves, against the 4 ms budget.

## 8. Plan changes this needs

- Replace "eight material kinds" and "no code in the file" with a shader
  section in the zone file.
- Replace "under 30 pipelines, all made while loading" with "engine pipelines
  while loading, zone pipelines on approach".
- Create pipelines through the browser API from Rust, not through wgpu.
- Add about 100 MB for pipelines to the memory budget.

## Sources and files

- Local research: `platform.md`, `shard-format.md`, `unreal.md`,
  `rooms-export.md`, `engine-failures.md`, `codex-custom-shaders.md`.
- Graph code, under `/Users/raynos/projects/games/wildshard/`:
  `shard-format/src/format/materialGraph.ts` and
  `engine/src/client/engine/render/graph/glsl.ts`.
- Graph history, under `/Users/raynos/projects/games/wildshard-singleplayer/`:
  `docs/design/mmo/research/sf59-tsl-spike.md`,
  `docs/design/mmo/research/art-style-expressiveness.md` and
  `progress/shard-platform/graph-draw-cost-2026-10-15/README.md`.
- Experiments:
  `/private/tmp/claude-501/s/418837297372/scratchpad/custom-shaders/`. The runs
  are in `out/results.jsonl`, the test is `bench/run.mjs`, and the simulations
  are `tools/sim.py` and `tools/sim2.py`. This folder is temporary.
- To repeat the main test, from that folder:
  `node bench/run.mjs test n=108 count=8 ops=150 out=16 batch=1`.
