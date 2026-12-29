# Comparing native work on a busy Mac

Use the same release compiler, build flags, world, seats, network, seed, time steps and draw feedback in both copies. Change just the code under test. For the streamer, `replay --ride … --counters` measures only the update callback. The host delivers replies and draws outside it. The ordinary replay still settles first. The counter log omits the two seconds of lead-in.

## Collect three pairs

Build the two copies of `cargo build --release -p stream --bin replay` with separate target directories. Use the same counter module in both. Point `A` and `B` at their respective binaries and `WORLD` at the same local layout. Run sequentially from the repository root. Choose a fresh output directory and keep any machine reservation around the whole sequence.

```bash
set -eu
: "${A:?reference binary}" "${B:?candidate binary}" "${WORLD:?world.json}"
out=$(mktemp -d)
echo "$out"
run_replay() {
  /usr/bin/time -l "$1" --counters --layout "$WORLD" \
    --ride tools/flight/scenarios/corner-dive.json --fps 120 --count 4 \
    --rows 2234 --aspect 1.547 --picture 1.547 --seats 640,24,16,96,24,24,24 \
    --slots 49152 --pages 41779 --view-tris 33973862 --seen-tris 12200000 \
    --entries 172032 --tex-chunks 131072 --back 0.8
}
run_replay "$A" > "$out/A1" 2>&1
run_replay "$B" > "$out/B1" 2>&1
run_replay "$B" > "$out/B2" 2>&1
run_replay "$A" > "$out/A2" 2>&1
run_replay "$A" > "$out/A3" 2>&1
run_replay "$B" > "$out/B3" 2>&1
node tools/flight/native/pairs.mjs "$out"/{A1,B1,B2,A2,A3,B3}
node tools/flight/native/pairs.mjs --range 28 40 "$out"/{A1,B1,B2,A2,A3,B3}
```

The second pair reverses order. Repeat a broken pair in its original order. Keep all six logs, their commit IDs and the exact arguments. Always replay the lead-up to the interval. Starting from rest at second 28 selects a different state. The reader checks the complete timeline and the four work counts before selecting the half-open interval. Compare cuts and requests independently when claiming identical decisions. Matching counts alone cannot establish that.

## Read the result

* Compare mean retired instructions per update first. This counts executed machine instructions, including the counter bracket. It is less sensitive to scheduling than elapsed time. Check the sign in each pair and the size of the differences between repeated controls. Empty brackets give a scale for the cost of measurement. No subtraction is applied.
* User CPU time excludes time descheduled and time in the kernel. Frequency, switching between cores and contention can still change it. The reader reports mean, nearest-rank p99 and maximum over individual frames. The pooled percentile uses all three runs together. It never adds phase percentiles.
* The kernel counters cover all threads of the current process. Use a single-threaded replay. Framework threads, other run-time activity and very short samples can distort deltas. The outer `/usr/bin/time -l` includes loading, simulation, checks and printing. Keep it for diagnosis only.
* For a different single-threaded test, reuse `Meter` in [counters.rs](../../../crates/stream/src/bin/replay/counters.rs). Initialize once, calibrate outside the loop, and call `meter.measure(|| work())`. Store samples in a preallocated vector. Print after the run. Use the same bracket on both sides and keep work observable to the optimizer.
* The output lines are `EMPTY total_instructions total_user_ns samples`, `COUNT ride time_s instructions user_ns cycles cut_checks want_checks changed asks`, then `COUNTERS_END ride frames failed_checks`. Use one ride per log. The macOS v4 rusage record supplies instructions and cycles. The user counter is in Mach ticks. Convert the delta with the host timebase, without assuming one tick per nanosecond.
* Require a quiet, uninstrumented browser run for a frame-rate claim. These CPU measurements omit Safari, GPU submission and presentation.
