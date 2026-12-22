# Custom shaders for 6,561 different zones

**Ship zone-authored shader graphs compiled to WGSL by the CLI. Draw nearby
surfaces forward, grouping compatible programs into small pipelines. Give
every material a matching baked appearance that can always draw.** Run
custom code out to 240 m, prepare it out to 590 m, and keep each zone's
own light, sky and large-scale animation visible to the horizon.

This replaces the master plan's single sun, eight materials and promise
that no pipeline is created in flight. Keep the fixed page pools. Bound
live pipelines and verify the browser's actual memory separately. Neither
unrestricted GPU programs nor a browser-controlled compiler can guarantee
a frame deadline. Admit a zone only when its shaders and their substitutes
pass together.

**Evidence.** Measured figures below are from the cited local studies.
Sourced facts come from code, documentation or the revised plan. All
other numbers are proposed limits, estimates or arithmetic. I ran no
compiler or GPU benchmark. MB is decimal, MiB binary.

## 1. Let authors program surfaces. Keep the engine in charge of drawing.

**Yes, a portable graph beats raw per-zone WGSL here.** Its advantage is
what the build can prove, bake and simplify. Equally good WGSL should run
equally fast. TypeScript can generate arbitrary scenes, use three.js and
compose new shader functions from typed operations. Expose vertex offsets,
surface colour and coverage, normals, custom direct and ambient lighting,
emission, local fog and sky. Authors can implement their own shading law.
The engine owns depth, render targets, resource access and pass order.
Existing GLSL, three.js patches and node materials need adapters or ports.
Reject unsupported operations with the source location. Do not silently
substitute an engine material.

**Measured.** [Room census](rooms-export.md) counted 443 static-world
materials across eight donors, including 134 in Cratefall, 78 shader
materials in Sky Reach and 47 in Mossgate. A material instance, distinct
program and render pipeline are three different counts. Preserve all
instances. Fold constants and common expressions, move variation to
parameter rows, then count unique generated functions and final pipelines.
Test the worst case with **524,880 genuinely different functions**
(6,561 × 80). Changing filenames, tints or comments does not exercise it.

**Sourced from the existing engine.** Keep the typed validation, bounded
loops, safe arithmetic and staged lighting in `render/graph/glsl.ts` and
`glslProgram.ts`. Replace the GLSL emitter and three.js wrapper. Port
the tier rejection tests in `test/graph-budget.test.ts`. Keep separate
author, lowered-code and final wrapped shader identities as in
`test/fixtures/shipped-graph-costs.ts`. That fixture inventories code.
It does not measure pixel cost. Keep the loop, shared-expression and
conditional-cost cases in `glsl-execution-cost.test.ts`.

**Measured historical cost.** The singleplayer October 15
`progress/shard-platform/graph-draw-cost-2026-10-15/README.md` behind
`docs/reviews/graph-draw-cost.md` measured 2.2–2.8 µs per graph toon draw
versus 0.47–0.56 µs classic in Chrome 153. Skipping the per-draw hook
reduced it to 0.3–0.4 µs. That old adapter ran about 25 node updates and
rewrote uniform buffers. Give Rust a frame table, immutable material rows
and indexed instance data. No live graph traversal or per-object rebinding.

The CLI emits versioned shader chunks in the shard. Put program hashes,
pass state, texture dependencies, cost and displacement bounds in the
early directory. Store validated WGSL groups separately from material
parameters, baked charts, animation coefficients, environment and mover
tracks. No author TypeScript runs in the client. Accept only trusted build
output tied to the world manifest. Revalidate untrusted inputs through
the graph compiler before publication. A checksum alone cannot establish
that an arbitrary WGSL string came from that compiler.

## 2. Fewer than 100 draws without multi-draw

**Estimate.** Keep up to nine zones ready, with 90–720 distinct programs.
Only zones whose swept content bounds come within 240 m run them. For
content confined to its 500 m square, three columns cannot qualify at
once. The gap across the intervening column is 625 m, larger than
2 × 240 m. Thus at most four zones shade live, even looking straight down.
Validate this with displaced bounds and mover paths. Charge overhanging
objects to every affected neighbourhood or reject the layout.

Group up to eight functions with identical fixed state into one WGSL
module and one pipeline with a flat material selector. Cap at **12 final
pipelines per zone**, counting all variants and special passes. Use a
real branch, order clusters by program within each group and test mixed
pixels at foliage edges. Compute common derivatives before divergent
branches. Use [explicit gradients](https://www.w3.org/TR/WGSL/#texturesamplegrad)
for transformed coordinates or a validated explicit mip. Reject code
that depends on unavailable derivatives. Pair expensive functions in
smaller groups if register pressure warrants it.

Compute culls swept clusters, counts by pipeline, prefix-sums and scatters
indices with a visible-instance reference into one bounded buffer. One
indexed indirect draw per eligible group, including zero counts, needs
no readback. Reserve 48 custom draws, 32 for distant geometry, roads,
repeated assets and effects, and 16 for sky, finish and warming. Total
96. Repeated objects use the same vertex-fetch contract. Order opaque,
masked, then transparent. Allow single-layer refractive water against
opaque colour and additive effects. General intersecting sorted glass
needs a separate tested budget. Never discard geometry on list overflow.

**Why forward first.** At an assumed 3,024 × 1,964, 5.94 million pixels
must finish in 4 ms. A minimal 32-bit visibility ID written then read
costs 47.5 MB/frame or 5.70 GB/s of logical traffic at 120 Hz before
binning, attribute reconstruction and colour. Physical traffic depends
on caching. A per-program resolve still needs pipeline switches and
indirect dispatches. Alpha testing, displacement and transparency still
need raster work. Reconsider visibility resolve only if profiling finds
expensive opaque overdraw dominates. [Platform §3](platform.md) measured
0.73 ms to completion for 1,000 tiny indirect draws, without this shader
mix. It establishes no timing for 48 program switches.

| Estimated GPU allocation at full resolution | ms |
|---|---:|
| Selection, mover transforms and list construction | 0.55 |
| Far geometry, baked surfaces and roads | 0.80 |
| Live opaque surfaces including the blend | 1.25 |
| Leaves, water, glow and other transparency | 0.75 |
| Sky, halo and final colour | 0.45 |
| Warm-up and margin | 0.20 |
| Total | 4.00 |

These are aggregate ceilings. A full-screen opaque shader gets at most
1.25 ms for 5.94M pixels, about 4.75 billion shaded pixels/s. Hundreds
of resident programs do not each get a full-screen pass. Measure a
single dominant program and many interleaved ones at equal coverage.

## 3. The compilation rate Chrome must sustain

At 100 m/s a pitch takes 5.625 s. A sliding 3 × 3 window adds three
cells per axial crossing. Staggered diagonal crossings approach
3 × √2 × 100 / 562.5 = 0.754 cells/s. Exactly simultaneous corner
crossings add five every 7.955 s. Reversals require retention.

| Programs/zone | Ready | Axial/s | Staggered/s | Corner burst |
|---:|---:|---:|---:|---:|
| 10 | 90 | 5.3 | 7.5 | 50 |
| 40 | 360 | 21.3 | 30.2 | 200 |
| 80 | 720 | 42.7 | 60.3 | 400 |

These are new functions, assuming no hits. At 12 pipelines/zone the
corresponding maximum is 6.4/s axial, 9.05/s staggered, 60 together
or 108 for nine cold cells. A separate depth, shadow and colour variant
per function would multiply the cost. Count final descriptors.

Start all-direction preparation at 590 m from the nearest swept zone
bound. Prioritise first possible entry into 240 m. At ground speed
that gives 3.50 s. With the plan's height-based speed, a direct dive
gives at least ln(590/333.33)/0.3 + (333.33 − 240)/100 = **2.84 s**
for stationary bounds. Predict moving bounds over that interval. Do
not compile everything under a 2 km/s high-altitude flyover. Fetch
only baked appearances until a live deadline approaches.

**Number requested from the Chrome measurement.** Sustain **60 cold
eight-function pipelines/s** with actual shaders while drawing, up to
four outstanding, with p99 initiate and completion handling each under
0.10 ms on the render worker. At that rate 108 take 1.80 s, leaving
1.04 s for fetch, queue tail and first use. Require a cold 108-pipeline
batch fetched, compiled and warm in ≤2.5 s and zero missed first uses.
Four in flight require mean service time ≤66.7 ms at 60/s. Report the
longest queue delay and first real draw, not just promise latency.
One-function microbenchmarks cannot establish this result.

**Sourced.** [WebGPU asynchronous creation](https://www.w3.org/TR/webgpu/#async-pipeline-creation)
finishes on the device timeline. Build-time WGSL still needs the browser
and driver. [Platform §3](platform.md) found no asynchronous creation in
wgpu 31.0.1. Use Rust web-sys on the worker owning the canvas and device,
including encoding if wgpu cannot wrap the resulting pipelines. Other
workers fetch and validate bytes. No second device for compilation.
Key pipelines by final code, layout, raster state, attachment formats,
sample count and device generation. Coalesce identical jobs. Cancel
obsolete queued work and discard stale completions without publishing
them into reused slots. Keep issued jobs charged until they settle.
Bound module creation too. Start at most one job per frame, average one
per two frames. Retire promises through a bounded queue. Warm each group
on a tiny target with matching formats and real bindings before publishing.
Do not wait for completion inside a frame. [Unreal §5](unreal.md) reports
20–30 ms spikes from finishing many pipelines together.

**Estimated memory.** Reserve 16 zone slots for nine ready, five incoming
and two retiring. At 12 groups each, cap the lifecycle at 192 handles
including outstanding jobs. Limit generated WGSL to 64 KiB/group, 12 MiB
maximum staged source, 6.75 MiB for nine cold zones. Drop sources after
creation. Fetch shader headers and source ahead of heavy geometry. A
full 6.75 MiB in the remaining 1.04 s needs 6.49 MiB/s even before
latency if transfers and compilation are serial. Overlap them by group.
At an illustrative 0.5 MiB per compiled pipeline, add 96 MiB
outside the plan's asset pools. Measure actual process deltas. Dropping
references cannot force driver cache eviction. Require a plateau under
continually novel code. If it grows, stop admitting native variants and
test a bounded graph interpreter for simple graphs or reduce the profile.
Never claim fixed browser memory from handle counts alone.

## 4. The appearance must be ready before the program

**Proposed contract.** Bake each graph with its own sun and sky. Store
filtered linear radiance, coverage, directional response and emission
separately where needed. Keep the minimum representation with its geometry.
Within 160 m use live shading. From 160 to 240 m smoothly reduce the
difference between live and baked radiance to zero on the same surface.
At 240 m the output is exactly the baked path. Use continuous surface
distance, padded charts and matched mip footprints. One geometry owner
and one coverage rule remain active throughout. At 100 m/s the blend
lasts 96 frames. Reverse it by distance without restarting a timer.

The common path must preserve visible animation. Store wave direction,
phase, amplitude and flow for water, shared bend weights and gust phase
for leaves, and emission masks with periodic intensity for glow. Evaluate
the same low frequencies at the same absolute tick on both sides. Fade
only high-frequency residuals. At 240 m even 0.5 m of lost motion is
3.54 px at focal length 1,701. Keep large motion in the common path.
Limit unmatched displacement at the handoff to 0.25 projected pixel
(3.5 cm on axis), reaching zero at the endpoint. Lock page edges.

If compilation fails or arrives late, keep animated baked shading on
the best geometry. Never reveal a new program on arrival. Latch the
fallback until the material leaves the blend region, then arm it for
the next approach. Count the first missed deadline as a failed test.
Boot directly on the ground only after the starting set is ready.

## 5. Refuse expensive or unsafe content before flight

**Estimated initial desktop limits.** Cap each zone at 80 distinct live
functions, 12 final pipelines and 16 equivalent 512² ASTC 4×4 layers
including local sky textures. Sixteen slots × 16 × 349,552 bytes =
85.34 MiB, leaving 10.66 MiB of a 96 MiB pool for shared textures and
scratch. Far colours and animation parameters must be charged to their
pages separately. At 6,561 unique cells an extra 4 KiB each costs
25.63 MiB, so rerun the residency model without template sharing.

Start with 160 graph nodes, 4 filtered texture reads and 128 weighted
scalar operations per fragment, 48 per vertex. Charge expanded fixed
loops, both sides where executed, lighting, texture taps and blend work.
Reject dynamic loops, recursion, arbitrary bindings, storage writes,
atomics, custom depth and unrestricted screen passes. Require a numeric
offset bound, initially ≤2 m for local deformation. Prove it by interval
analysis or insert a clamp and show the author. Expand every culling and
streaming bound. Larger travel goes into a track.

Validate generated WGSL and layouts, render worst-case views on the
target profile, then test neighbouring combinations, transition overdraw
and full-screen coverage. Refuse failed budgets with a graph-node and
pass breakdown. Static costs are estimates. Require measured pass times
too. Generate a cheaper phone profile from the same graph and requalify
on device. Do not assume desktop compile rates or memory limits there.

**Failure boundary.** A timeout cannot preempt a submitted GPU shader.
Run qualification in a disposable browser process on a test machine.
Keep a recent camera checkpoint and the active shader hashes outside
the render worker. On stalled progress stop submissions. On
[device loss](https://developer.mozilla.org/en-US/docs/Web/API/GPUDevice/lost)
invalidate all jobs, reacquire a device and rebuild baked coverage first.
Quarantine suspect groups, retry once in baked-only mode, then offer
reload if recovery fails. A driver reset or tab kill can interrupt play.
Prevention is the only credible no-hitch policy.

## 6. Zone light, sky and moving geometry

**Estimated.** Index a 128-byte environment row by owning cell, 0.80 MiB
for the world. Store sun direction and radiance, sky gradient, ambient
terms, fog, halo and phase. Each surface reads its owner's row even when
seen across a road. Bake local shadows. Keep the different exposures and
sun colours through one display transform. A lift keeps its owner across
a boundary. For a travelling object, sample the light field at its anchor
and interpolate only its lighting across the road. Give roads their own light and
blend only the verge if authored. Never switch the whole frame's sun.

Cook authored skies to directional maps nearby and gradient coefficients
at distance. Shade uncovered sky once using the local sky, blending up
to four nearby maps across road junctions. For the view from above, add
a coloured rim and shallow local haze by distance to the owning cell's
boundary in the surface shader. A depth-tested thin halo mesh can extend
into the air. Batch rims, filter them to pixel width and limit their
combined visible area to 10% of the frame. No enclosing opaque dome.
Four full-screen skies would shade 23.76M pixels. One background plus
10% rim coverage touches at most 6.53M at the assumed size, though the
four-way blend still costs four samples. Include it in the 0.45 ms test.

Keep movers out of static geometry and shadow bakes. Give each a 64-byte
record with stable ID, owner, model root, material, track offset, period,
phase and swept bounds. A 128-mover limit across each of 16 slots costs
128 KiB for records. Budget tracks and transforms separately. Evaluate
rigid transforms once per tick from absolute time. A conveyor can scroll
UVs without moving the deck. Cull by current bounds, prefetch by swept
bounds and emit the same instance ID at every detail. Pin a moving coarse
mesh while its silhouette matters. Keep large distant movers in world
pages with compact tracks. Never also bake a parked copy. Later physics
can sample the same track at the server tick.

## 7. Three cheap decisions before building the world

1. **Use the existing Chrome compile study.** Apply the 60/s, ≤2.5 s
   batch and 0.10 ms worker gates above. Include first draw and a rolling
   stream of distinct hashes. Reject sustained growth after warm-up or
   a compilation-induced double miss. If grouping fails, compare smaller
   groups at their recalculated arrival rate before freezing the format.
2. **One four-zone junction.** Replay 320 unique live functions in 48
   groups, 720 ready functions, two million triangles and 32 page uploads
   per frame. Include a full-screen ground material and alternating leaf
   programs. Require p99 GPU ≤4 ms and CPU ≤3 ms, ≥99.9% fresh
   presentations at 120 Hz, no consecutive misses and zero list overflow.
3. **One reversible crossing.** Join sunset rock to bright water with a
   moving deck, swaying canopy and pulsing glow. Sweep 160–240 m at
   100 m/s, dive, stop, reverse and delay one group. Compare identical
   poses and ticks. Require zero holes or duplicate movers, ≤0.25 px
   handoff displacement, and 99.9% of affected pixels within 2/255 per
   channel at the endpoint. Compare inside the band to live-only reference
   crops and reject visible brightness, phase or coverage waves. Forced
   lateness must stay continuous and register a failure. Normal replay
   must have zero late groups.
