# Why the empty canvas misses 120 Hz

**Keep worker rAF. Change how we judge and diagnose a miss before changing the renderer.** The apparent 20% failure on the empty page is largely a Chrome presentation timestamp error. There are also real repeats at the macOS compositor. I reproduced two ways they happen. Sometimes Chrome stops delivering animation frames. Sometimes the worker submits on time and macOS shows the old picture again, even after WebGPU has acknowledged the new one. A faster fragment shader cannot recover either lost opportunity.

All new measurements below used the M5 Max, Chrome 159.0.8154.113, the built-in 120 Hz display, a visible unobscured fullscreen window and a 2992 × 1700 canvas. The Mac was busy throughout. **Only the macOS corner counter decides what was shown.** A repeat means two consecutive samples 8.33 ms apart carried the same painted number. A missing sample is unknown. ScreenCaptureKit sees the compositor, one step short of the physical panel.

## Two clean comparisons with Chrome tracing switched off

I added a diary to a scratch copy of the flight tool's single-triangle worker. It stored rAF time, actual callback entry, submit time, completion callback and the painted ID. Two GPU timestamps bracketed each render pass. I read those queries once after the flight. The worker also logged a 4 ms timer. Neither flight compiled shaders during measurement or added a delay.

| Measured | Run A | Run B |
| --- | ---: | ---: |
| Seconds / refresh intervals | 24 / 2,880 | 20 / 2,400 |
| Load average at start → end, 18 cores | 45 → 36 | 35 → 36 |
| CPU busy / GPU busy before opening Chrome | 96% / 61% | 98% / 46% |
| Confirmed repeats / unsampled intervals | 6 / 3 | 14 / 4 |
| Median / p95 render pass, ms | 0.066 / 0.197 | 0.066 / 0.197 |
| Median / worst submit to completion callback, ms | 1.31 / 12.58 | 1.05 / 14.90 |
| Longest interval between GPU pass starts, ms | 20.77 | 17.50 |

CPU is the run average. GPU load is the preflight sample. All seven unsampled intervals occurred in gaps where the ID advanced by exactly the elapsed refresh count. They could all have been fine. Counting every gap as a failure gives 27 misses. The defensible lower bound is **20 of 5,280 (0.38%)**, already above 0.1% under this load.

For each repeated ID N I examined the work for N+1, including frames that never appeared. Twenty repeats involved 18 distinct successors. Their passes all took **at most 0.40 ms**. Only one successor had a worker callback gap over 12.5 ms. Ten of the 18 took over 4 ms from submit to the completion callback, versus 39 of 5,280 submissions overall. That callback includes queueing, browser messaging and time waiting for the worker to run. It is a useful warning, not a GPU execution timer.

Three examples locate the delay more precisely. I aligned the worker's time origin to the macOS monotonic clock and matched absolute painted IDs. For GPU times I bounded the clock offset by requiring each pass to start after encoding began and finish before its completion callback. The feasible offset ranges were 0.63 and 0.47 ms wide. Allow for timestamp quantization and clock alignment. The large differences below survive millisecond error.

* **Before GPU execution.** In A, frame 1953 took about 11 ms to start after submission and 0.07 ms to draw. The gap between GPU starts was 20.77 ms. macOS repeated 1952 and went to 1954.
* **After GPU completion.** In B, while macOS repeated 234, 267, 272, 330, 771 and 976, the worker had already received completion for each successor **17.7–18.4 ms earlier**. Five of those six jumped over that successor on the next sample. The loss lies downstream of the measured draw, somewhere between canvas publication and the captured window. The counters cannot separate Chrome, Core Animation and the capture path there.
* **The queue changes depth.** In A the median age of a fresh frame from submit to capture was 11.27 ms during seconds 8–12 and 19.60 ms during seconds 12–16. The difference is one refresh. In B all 14 repeats occurred in the first 6.7 s, followed by over 13 s with no confirmed repeats. One average frame time hides these changes.

## Long stalls have another cause

In a 20.1 s instrumented empty-page test with trace diagnostics, load 79, CPU 100%, GPU initially 33%, macOS saw 46 repeats and four unknown intervals. **32 repeats fell during six gaps of 32–59 ms in worker callbacks or within 20 ms afterward.** This run alternated 0 and 2 ms of deliberate work. The clearest stall occurred with zero delay. Frame 1484 submitted in 0.10 ms, reached Chrome's compositor in 0.29 ms and acknowledged completion at 1.18 ms. Seven display begin events occurred before the next callback at 58.10 ms. macOS captured 1484 seven times in succession. There was no new canvas frame to show.

A second, undelayed 21 s run with the worker timer (load 72 → 59, CPU 92%, GPU initially 72%) separated two other stalls.

* At 0.85 s, Chrome's external begin events and worker rAF both paused for about 81 ms. The same worker ran 20 timer callbacks during that interval. The animation signal stopped while the worker remained runnable. Capture also had a 100 ms hole, so I cannot score the missing refreshes.
* At 13.24 s, macOS showed 3102 five times, then 3107. Chrome received 3103–3106 individually, each within 0.5 ms of submit. Completion for 3103 came back after 40.31 ms. Producing another frame sooner would have added to the queue.

These observations identify the failing stages. They do not identify a particular competing process, GPU clock state or driver fault. I did not stop other jobs. The historical 08-13-31 engine run has no per-frame submission and completion diary, so its 379 reported misses cannot be assigned these proportions.

## Before and after in one window

I wrapped the existing drawing worker's rAF in a scratch copy of the compiled engine. Same static camera, scene mode, overlay off, opaque WebGPU, no streaming compiles. I inserted a diagnostic spin before entering Rust, then removed it. Each phase lasted four seconds with 100 ms trimmed at entry and 50 ms at exit. Load was 65 → 63, CPU 100%, GPU initially 74%. Every interval had a macOS sample.

| Delay | Confirmed repeats | Median submit-to-capture age of fresh frames | Median GPU time |
| --- | ---: | ---: | ---: |
| 0 ms | 52 / 463 | 11.60 ms | 1.18 ms |
| 2 ms | 8 / 462 | 17.34 ms | 1.25 ms |
| 0 ms again | 18 / 461 | 19.38 ms | 5.37 ms |

The first change traded latency for steadier delivery. Removing the delay did not restore the original queue depth. In a second alternating run (load 66 → 116, GPU initially 98%) one 2 ms block still had 19 repeats and five unknown intervals. **Do not ship a spin or a fixed delay.** The comparison demonstrates sensitivity to timing, not an optimum. The worker can finish a cheap frame near a presentation boundary. Sometimes that frame makes the earlier refresh, sometimes it waits another tick.

I also switched tracing off, on, off for eight seconds each on the same empty page. macOS measured 7, 1, 0 repeats respectively and 2, 3, 0 unknowns (load 66 → 63, CPU 99%, GPU initially 72%). Tracing is not necessary for these failures. The independent flight run in `out/flight/paired.md` found 28 macOS misses against 399 trace misses over the same 2,999 intervals. A trace-only score cannot choose a pacing change.

## Changes to make

1. **Keep the draw path short.** In `crates/client/src/draw.rs`, keep `ask_for_frame()` before `App::frame`. In `crates/gpu/src/renderer.rs`, keep `Renderer::draw` submitting before `start_one`. Keep opaque output, the existing backlog guard and overlay off for acceptance. These experiments give no reason to move rendering to the main thread, change alpha or reduce resolution.
2. **Record the actual handoff.** At `submit_array` store the painted number, submit time and in-flight count in a preallocated ring. Stamp the matching serial in the existing `work_done` callback. In `App::frame` record callback entry, rAF time and skip reason alongside the same ID. Export via `crates/client/src/report.rs` and `page.rs` after the run. Preserve one worker clock origin. An rAF row index drifts from the painted number after a skipped draw.
3. **Keep missing evidence separate.** In `tools/flight/native/glass.swift` preserve sample status and time, including non-complete callbacks. In `src/glass.ts::analyseGlass` retain raw IDs and distinguish consecutive repeated IDs, skipped IDs and missing sample slots. Report lower and upper miss bounds. If uncertainty changes either acceptance mark, return incomplete. A jump from N to N+2 in 16.67 ms cannot establish what happened midway. Remove causal labels inferred solely from an ID jump.
4. **Use screen-only scoring for both controls and flight.** In `tools/flight/src/run.ts` capture the full engine diary after stopping even for the full hook. Join it by painted ID to the screen samples. Keep the new fullscreen window selection and before/after controls in `control.ts`. In `judge.ts` make trace-only cadence diagnostic. In `frames.ts` and `rulers.ts` retain arrival, aggregation and swap timing for investigation. Avoid assuming every trace error is bounded by one tick. A busy or failing control invalidates an engine verdict. Never subtract its misses.

The next acceptance run needs quiet controls and the same fixed picture. If actual repeats persist with timely callbacks and completed successor frames, test presenting a previously completed texture against direct rendering, alternating order and measuring input age and extra copy cost. The current evidence does not justify adding that frame of latency.

**Reproduction notes.** Temporary scratch folder `astra-frame-tests` holds the isolated copies and raw counter logs. With Node 24.18.1, `REPO` set to the engine root, no other flight and the existing native helper built, run `node t-flight.ts timed1 24 off` then `node t-flight.ts timed2 20 off`. Here `off` disables Chrome tracing. Read with `python3 real.py timed1 timed2`, `gpu.py` and `bounds.py`. The timing intervention was `node i-flight.ts fixed scene 4 0,2,0 full` followed by `python3 cause.py fixed`. These are short diagnostics. No quiet 60-second pass, optical panel measurement or controlled isolation of another app was performed.
