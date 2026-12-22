# Rapier on streamed ground

## Decision

Keep Touch in the crash release. To try Rapier afterward, replace the
client's Touch dependency with the line below. No feet.rs changes needed.

```toml
touch = { package = "physics", path = "../physics" }
```

Physics uses Rapier 0.36.1 and its Parry 0.31.1 queries. Touch is a
test dependency only. The page has not been switched or browser-tested.

## Is Touch faster?

Sometimes. The synthetic test in traversal section 7 charged only Rapier
for snap and step-up, on repeated floors and posts. Its ratio does not
transfer to streamed ground. These are measured native ARM times on a
shared machine, Rust 1.100.1, release, fat LTO, NEON, enhanced determinism.
Each cell is the median of 21 single-thread batches of 1,000 independent
capsules on identical loaded pages. Timing includes page lookup.

| Measured ms | Touch cast | Parry cast | Touch walk | Rapier walk |
|-------------|-----------:|-----------:|-----------:|------------:|
| village     |       4.09 |       2.35 |      19.77 |       20.99 |
| Pine Hollow |       3.53 |       4.69 |      18.42 |       20.92 |
| Cratefall   |       8.09 |       3.08 |      31.61 |       26.52 |

Casts start 35 mm above a vertical capsule drop. Half move horizontally
at 6 m/s and half at 40, all down at 3 m/s for 1/60 s. Both stop on first
hit. Measured travel agrees within 2 cm on all 3,000 casts. One exceeds
1 cm. One Pine Hollow hit flag differs. A miss counts as full travel.

Walk inputs use those places, 2 mm above the drop, at 5 or 10 m/s with
the same heading. Both get two 120 Hz ticks to acquire ground and walk,
a 50 degree slope limit, 50 cm step and 50 cm snap. The first tick starts
airborne. Tests include rocks, edges and unwalkable starts. Reusing one
scene for distant players charges Rapier for changing its local tree.

| Measured walk errors | p99 cm | max cm | over 2 cm | ground differs |
|----------------------|-------:|-------:|----------:|---------------:|
| village              |    2.5 |    7.0 |        15 |             17 |
| Pine Hollow          |    6.2 |   16.8 |        87 |             79 |
| Cratefall            |    8.3 |   24.5 |        96 |             43 |

Full movement misses the 2 cm tolerance in 198 cases. Ground selection,
step width and slope response differ. Faster casts do not guarantee faster
walking. The server still needs work for 1,000 players at 60 Hz.

## What saves time

- Keep cooked page trees. Each shared shape stays in its own page.
  Transform the query into model space and expand just the candidate
  triangles, including mirrored and non-uniformly scaled copies.
- Intersect masks for strips along X and Z before testing page bounds.
  Page arrival writes one slot. No mesh cooking or scene rebuild there.
- Reuse a player-relative Rapier scene until the move leaves its box,
  a page changes or the nearby cells change. Reuse collider storage.
  A clear Parry cast skips Rapier's extra ground contact manifolds.
  Rapier's character controller slides and steps on blocked moves.
- Parry tests the supporting plane first. Accept an interior witness,
  use Parry ray casts against rounded edges for balls and isolated caps,
  and use its general convex cast for the capsule side. A vertical sweep
  needs only the leading cap. This removed a false hit at a tall riser.
- A downward cast gets the material. At a lip, find the tread with Parry
  point queries. Check for penetration after snapping. Hold stationary
  results only while input, ground and pages stay valid.

## One player and streaming

Measured Node 24 worker, wasm SIMD128, seven timed runs after warm-up.
Each replay lasts 900 frames at 60 Hz. Every frame's feet, velocity,
eyes and standing kind matched native ARM bit for bit in all three zones.
No browser or GPU was used.

| Measured us/frame | median | p99  | mean | worst |
|-------------------|-------:|-----:|-----:|------:|
| village           |    5.8 |   46 | 11.6 |  6821 |
| Pine Hollow       |    6.3 |  804 |148.6 | 92712 |
| Cratefall         |    2.1 | 1516 | 56.6 | 42852 |

Wall jitter caused repeated solves. Caching stationary results cut an
earlier measured Cratefall native replay from 134 to 41 us/frame.
Dense contact still has spikes. These are wall times including scheduling.
An earlier run's worst Pine Hollow frame measured 2.48 ms.

Enhanced determinism is on by default. Measured native us/frame with
it off and on, medians of five alternating runs, were 5.39 and 5.85
in village, 40.83 and 41.23 in Pine Hollow, 29.51 and 27.40 in Cratefall.
That is about -7% to +9%, within the variation on this shared machine.

Streaming measures plan, ready and up to six decoded answers per frame.
It excludes transport and decompression. Each run uses 3,600 frames,
assigning fresh IDs to repeated zones in a row of three nearby cells.
The camera starts cold. A missing frame failed the 1 m readiness check.
No slot shortages occurred.

| Measured p99 us | 45 m/s | 100 m/s | 500 m/s | missing by speed |
|-----------------|-------:|--------:|--------:|------------------|
| village         |     10 |      12 |      45 | 7 / 7 / 9        |
| Pine Hollow     |      6 |       6 |       8 | 2 / 2 / 4        |
| Cratefall       |     20 |      35 |      25 | 19 / 19 / 14     |

Measured 15 of 32,400 calls over 1 ms, worst 7.29 ms. The request cap
limits work per call. A strict 1 ms deadline remains open. Prioritizing a
2 m corridor cut measured Cratefall misses at 500 m/s from 97 to 14.
Walking waits for missing ground. Flying can still miss.

## Space

Measured fixed storage 32,961,792 bytes including 31 MiB for tables and
pages, plus masks and slot records. Node linear memory grew 33,095,680 to
33,292,288 bytes after input staging, including the recording. These runs
fit 32 MiB. Rapier scratch grows with local triangle count, so there is
no hard 32 MiB guarantee. A long blocked flight can gather more geometry.

Measured wasm replay after stripping custom sections, including the
harness. The size difference estimates what the client may add.

| Bytes measured | stripped | gzip    |
|----------------|---------:|--------:|
| Touch          |   87,185 |  31,548 |
| Rapier         |  547,185 | 214,994 |

## Real checks

All 26 inherited tests passed plus a new test for leaving noclip partly
through a wall. If the centre is fully inside, feet.rs still elects to
fly freely until outside.

Measured 300 walks of 15 s in each zone. No falls, permanent traps,
waits or frames more than 1 cm into a surface. Two Pine Hollow pockets
needed jumps. The inside ray vote flagged one Pine Hollow and two
Cratefall finishes. That vote and local penetration measure different
things. Automatic backtracking fired 34 times. Check those in play.

Measured 599 of 600 steep paths up and 595 down. Cratefall passed 300
both ways. All 14 stair routes found in the final run passed both ways
after reducing Rapier's required tread width to 15 cm. Route discovery
is time limited. An earlier run found 18, of which 14 passed uphill.

Measured four minutes of village flight at each of 5, 50 and 500 m/s
against the drawn triangles. No solid crossings, shakes, missing pages
or inside finishes. One thin object crossed at 500 m/s. Mean flight
costs measured 2, 16 and 44 us/step. The largest outlier was 59 ms.
The final flight check used the committed cook plus this physics source
because an unrelated in-progress repack edit did not compile.

The platform example moves a Rapier kinematic box, updates one tree leaf
and checks the rider stays within 2 mm. Measured 2.22 us/tick over 30 m,
median of 21 rides. Streamed zones lack moving body IDs and velocities.
Moving floors are a benchmark only. Vehicles remain open.

## Repeat from the root

```sh
export CARGO_TARGET_DIR=target-rapier CARGO_BUILD_JOBS=4 RAYON_NUM_THREADS=4
cargo test --release -p physics
cargo run --release -p physics --example compare
cargo run --release -p physics --example platform
cargo run --release -p physics --example stroll -- out/play/village.wshard 300
cargo run --release -p physics --example climbs -- out/play/cratefall.wshard 20
cargo run --release -p physics --features flight-test --example push -- \
  out/village.travel.wspack 4
cargo run --release -p physics --example replay -- village
cargo build --release -p physics --example replay --target wasm32-unknown-unknown
node crates/physics/examples/replay.mjs
```

Repeat replay with pine-hollow and cratefall. The native example writes
the input pages and state for the Node check under target-rapier. Use
--no-default-features for the timing control or --features touch-baseline
for the old size. Use matching features for the recorder and worker.
