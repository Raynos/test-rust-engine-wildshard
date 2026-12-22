# Rapier on streamed ground

## First comparison

Measured on native ARM, one thread, Rust 1.100.1, release, fat LTO,
NEON and enhanced determinism. Median of 21 batches on a shared machine.
Run `cargo run --release -p physics --example compare` from the root.
Each batch casts 1,000 identical upright capsules from above real ground.
Half move horizontally at 6 m/s and half at 40 m/s, all down at 3 m/s
for 1/60 s. Both include page search. Neither slides, steps, snaps or
classifies slopes in this first test. No loader or spawn time is charged.

| Measured ms per batch | Touch | Parry | p99 travel error | max |
|-----------------------|------:|------:|-----------------:|----:|
| village               |  5.15 |  8.56 |           3.2 mm |  11 mm |
| Pine Hollow           |  4.89 |  8.84 |           3.1 mm |   9 mm |
| Cratefall             | 15.09 | 11.16 |           2.8 mm |  18 mm |

Measured travel along the move agrees within 2 cm in all 3,000 casts.
Three differ by over 1 cm. One Pine Hollow hit flag differs. A miss
counts as full travel. These are separate moves, not cumulative error.

The synthetic result in traversal section 7 charged only Rapier for
step-up and snap. It does not predict the winner on real pages. Parry
can cast against a supporting plane and accept its witness if inside
the triangle. Only uncertain cases need its general convex cast.

## Page storage

Use the cooked page trees, including shared model pages and affine
copy transforms. Two sets of strip masks narrow page lookup before
testing exact bounds. Feed nearby triangles to Rapier, in coordinates
relative to the player. No second mesh is built when pages arrive.
The fixed page and table data take 31 MiB by construction. The index,
slot records and Rapier query scratch are extra.

In progress: full controller tests, streaming, Node replay and memory.

The first KCC port passed all nine movement tests after using Parry ray
casts on rounded edges for balls and isolated capsule ends. Fourteen of
17 walk tests passed. Steps, clearance and jumping by walls need work.

## Worker replay

Run the native replay example with a zone stem, then build that example
for wasm32-unknown-unknown. Run `node crates/physics/examples/replay.mjs`.
Use CARGO_TARGET_DIR=target-rapier. The recorder writes pages and state
in that ignored directory. A Node worker compares every byte of feet,
velocity, eyes and standing kind on every frame. No browser or GPU.

First measured village run: 900 frames identical. Node median 18 us,
p99 172 us. Linear memory grew 33,095,680 bytes after staging the input.
Streaming replays 3,600 frames per speed with new cell IDs, six requests
per frame and decoded pages in memory. First p99 below 30 us at all
three speeds, but individual calls exceeded 1 ms. Timing will be
repeated after the last controller changes.

Update: all 26 inherited movement and walk tests now pass in release,
plus a new partial-overlap test for the flying ball. Vertical movement
sweeps the leading cap. This stops a noisy side normal from blocking
the step-up cast on a 48 cm riser. Clear paths skip ground manifolds.

Flight check with the optional flight-test feature: four minutes per
speed over village, using the travel pack and drawn-triangle oracle.
Measured zero crossings, zero inside and zero missing at 5, 50 and
500 m/s. The first dense replay spent most time repeating blocked
moves. Holding sub-0.1 mm stationary results brought the native mean on
Cratefall from 134 to 41 us per frame. Follow-up run in progress.

The separate platform example uses Rapier kinematic friction. It moves
a box with a rigid body, updates one leaf and checks the rider stays
within 2 mm. Measured 2.22 us/tick over 30 m, median of 21 rides. There
is no moving-floor ID or velocity in the current static zone format.

Measured after reducing the tread width from 33 to 15 cm: 14 of 14
Cratefall stair routes both ways. Steep paths: 599 of 600 up and 595
down. On 900 walks of 15 seconds, zero falls, zero permanent traps
and zero frames over 1 cm in a surface. Three finishes marked inside,
two temporary traps in Pine Hollow. The inside vote uses ray directions
and can disagree with local penetration tests.
