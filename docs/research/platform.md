# Platform: Rust + WebAssembly + wgpu in the browser at 120 FPS

Research date: 22 December 2026. Targets, in order:

1. Desktop Chrome on an Apple M5 Max laptop with a 120 Hz screen (first demo,
   a free-flying camera, no server).
2. Safari on an iPhone 17 Pro (second, but still required).

How to read the evidence labels:

| Label        | Meaning                                              |
|--------------|------------------------------------------------------|
| **source**   | Read in the browser's or library's own source code   |
| **notes**    | Official release notes or documentation              |
| **report**   | A bug report or forum post, one or a few people      |
| **blog**     | A blog or press claim, not independently checked     |
| **measured** | I ran it on the M5 Max laptop for this report        |
| **inferred** | My reasoning from the above, not a stated fact       |

Versions this report is about:

| Thing        | Version                    | Released   |
|--------------|----------------------------|------------|
| Safari / iOS | [27.3][s273]               | 2026-12-14 |
| Chrome       | 159 (on the laptop)        | installed  |
| wgpu         | [31.0.1][wgpucl]           | 2026-12-05 |
| Rust         | [1.100.1][rustrel]         | 2026-11-27 |
| wasm-bindgen | [0.2.130][wbgrel]          | 2026-10-30 |

One warning covers all "fixed after 27.3" statements below. Apple does not
publish the exact source of a Safari release. I compared fix numbers in the
release notes with the closest public tag,
[WebKit-7626.1.8][tag273], and concluded that 27.3 was cut from WebKit's main
line at about change 321067. Fixes numbered above that are treated as missing
from 27.3. Apple can copy single fixes across without saying so.


## 0. The short answer

**Desktop Chrome at 120 FPS: nothing found stops it.** WebGPU, compute,
indirect draws, timestamp queries and wgpu in a worker are all present. The
real risk is hitches from streaming and pipeline creation, not average speed.
I did not open a visible window, so 120 Hz on the actual screen is still to be
shown (experiment 1).

**iPhone Safari at 120 FPS: I found no proof, for WebGPU, on the glass.**

- A normal page is held to 60. Lifting that cap needs a setting that is
  buried deep in Safari's options.
- There is one trick that needs no settings change. It relies on behaviour
  Apple has not promised. In Safari 27.3 it also costs an extra copy of every
  WebGPU frame.
- Memory is the other threat. One report shows Safari's page process being
  killed at 2 GB on an iPhone 17 Pro. Another shows the separate graphics
  process being killed at 300 MB on an iPhone 13. The graphics figure for the
  17 Pro is unknown.

**Recommendations**

1. Use wgpu 31.0.1 with a small custom renderer behind a thin layer of our
   own. Not Bevy. Keep a way to call WebGPU directly.
2. Run the renderer in a worker on an OffscreenCanvas from day one, with a
   replaceable frame clock.
3. Allocate all GPU memory once, in fixed pools. Never resize them in flight.
4. Create every pipeline during loading.
5. Do not use WASM threads at first. Use several workers, each with its own
   WASM instance.
6. When a server arrives, start with WebSocket.
7. Run the experiments in section 8 before building content. If the iPhone
   trick fails there, the choices are 60 FPS in Safari or a native app shell.


## 1. 120 Hz on iPhone

### Every known route

| Route                  | Rate     | WebGPU?   | Evidence             |
|------------------------|----------|-----------|----------------------|
| Plain page             | 60       | yes       | source               |
| User turns flag off    | 120      | yes       | report               |
| Home-screen app        | 60       | likely    | report               |
| Home-screen, flag off  | 120      | likely    | report (iOS 26)      |
| Worker with rAF        | ~60      | yes       | source, report       |
| Worker, timer,         | up to    | runs, not | blog for WebGL,      |
| hidden scroller        | ~118     | proven    | ticks for WebGPU     |
| WKWebView shell        | 60       | yes       | report               |
| WKWebView, private API | 120      | likely    | report               |
| Native Metal/wgpu app  | 120      | native    | inferred             |

(rAF is `requestAnimationFrame`, the browser's "draw the next frame" call.)

**The flag.** "Prefer Page Rendering Updates near 60fps" is on by default
everywhere except visionOS, both in the [27.3-era tag][prefs273] and on
[WebKit's main line on 21 December 2026][prefsmain] (source). With it off,
iPhone Pro models have reached 120 since iOS 18: a WebKit engineer confirmed
an iPhone 14 Pro in [bug 280183][b280183] (report, 2024). The user must change
it by hand in Settings > Apps > Safari > Advanced > Feature Flags. The request
for 120 Hz by default, [bug 173434][b173434], is still open, as is a request
for a [permission prompt][b274372].

**Home-screen web app.** It does not lift the cap by itself. A tester in
[bug 272226][b272226] (report, 2025-06-17) found that on iOS 26 a home-screen
app follows the Safari flag and runs at 120 when the flag is off.

**WKWebView app shell.** Capped at 60, with no public switch:
[bug 294338][b294338], still open, last changed 2026-11-25. Developers there
get 120 by changing the preference through a private API, which risks App
Store rejection. Setting `CADisableMinimumFrameDurationOnPhone` alone did not
help (report, 2025-06-19). The dependable app route is a native shell that
draws with Metal through wgpu, with no web view for the game (inferred). The
same Rust renderer could be reused.

**Worker, timer and scroller.** This is the only route in a browser that asks
nothing of the player.

- It works because a worker's canvas frame is
  [handed to the layer from the worker][asyncdel] and goes to the browser's
  main process, bypassing the page's 60 Hz update (source).
- A worker's own `requestAnimationFrame` does not help. Its interval is a
  [fixed constant near 60 Hz][workeraf] (source). So the loop must use a timer.
- The screen itself must also be persuaded to run at 120. A small animation
  or scroller that the system runs by itself does that.
- The [rida.dev post][rida] (blog, 2026-11-20) filmed an iPhone 18 Pro at
  240 FPS and counted 118 FPS over three seconds. That was **WebGL**. Without
  the scroller the screen sat at 90 Hz.
- [voidmesh PR 130][void] (2026-11-22, draft) does use **WebGPU** canvases
  this way, so the earlier note that neither source uses WebGPU needs
  correcting. It counted 117 timer ticks a second and says plainly that it has
  not verified frames on the glass.
- It fails in Low Power Mode, or with the Accessibility setting Limit Frame
  Rate on (blog). The rida.dev author would not build a whole app on it, and
  warns that Apple could close it.

### Four problems with that route in Safari 27.3

1. **An extra copy of every frame.** In the 27.3-era source, a worker's WebGPU
   frame is [copied into a second image][gpuctx273] before it is shown
   (source). The direct hand-off landed on 2026-10-15 as
   [change 323834][c323834] ([bug 326828][b326828]), and a flicker it caused
   was fixed on 2026-11-12 ([change 326465][c326465]). Both are after the
   27.3 cut. At full iPhone resolution one frame is about 12.6 MB, so the copy
   alone writes about 1.5 GB/s at 120 FPS (arithmetic).
2. **The timer is not tied to the screen.** WebKit's own
   [change note][cbbef] says nothing paces a worker to the display. Expect
   some repeated and some skipped frames even at 120 ticks a second.
3. **Coarse clocks.** iOS rounds `performance.now()` to 1 ms (blog). Safari
   27.0 gives finer `requestAnimationFrame` times only to
   [cross-origin isolated pages][s270].
4. **GPU stalls block the worker.** Presenting waits for an earlier frame when
   too many are [in flight][present273] (source). One slow frame delays the
   next.

There is a separate trap for the main-thread routes. Safari 27 slows a page
whose GPU work misses the frame budget, stepping down to whole fractions of
the refresh rate ([change 318799][c318799], 2026-08-07). In the
[27.3-era code][pacer273] four overloaded samples are enough to step down, and
thirty good ones are needed to step up. A bug where it
[stayed down for good][b325095] was fixed on 2026-10-01
([change 322439][c322439]), after the 27.3 cut. Worker canvases skip this
pacer (source).

Another open bug affects the flag route. With the flag off, using timestamp
queries can make later render passes [drop out intermittently][b334001]
(report, iPad Pro, 2026-12-02; not reproduced on an iPhone 15 Pro). Touches
can also [disturb frame timing][b273336].

### Is WebGPU in a worker supported on iOS?

Yes, since **Safari 26.0** (2025-09-15), on `OffscreenCanvas` inside a
dedicated worker: [MDN's compatibility data][bcd] and
[WebKit source][offsc].

### Proving frames reach the glass

Submitted frames, timer ticks and `onSubmittedWorkDone` prove nothing about
the screen. I found no web API in Safari that reports when a frame was shown.
Use a camera:

1. Draw a frame counter as black and white blocks (binary), plus a bar that
   moves one step per frame.
2. Film the phone at 240 FPS, so each 120 Hz frame covers two camera frames.
3. Count distinct counter values per second, and list repeats and skips.
4. Do the same with a plain 60 Hz page as a control.

Do not accept a screen recording as proof: it captures its own copy
(inferred). Apple's Metal overlay on iOS appears only for
[apps you build yourself][hud] (notes), so do not count on it for Safari.


## 2. Memory

### What kills a tab

A web page on iPhone uses at least two processes: the page (JavaScript, WASM)
and a shared graphics process. **Each has its own limit.** Crossing a hard
limit kills it even when the phone has free memory.

| Process  | Device, system          | Limit seen| Source            |
|----------|-------------------------|-----------|-------------------|
| Page     | iPhone 17 Pro, 26.3-26.4| 2,048 MB  | [forum][f823061]  |
| Page     | iPad Pro, iPadOS 16.7   | 3,072 MB  | [bug][b331757]    |
| Page     | iPhone, iPad (arrays)   | ~1,880 MB | [bug][b324370]    |
| Graphics | iPhone 13, iOS 27.2.1   | 300 MB    | [bug][b335444]    |
| Graphics | iPhone 17 Pro           | unknown   | experiment 6      |

- The 2,048 MB case is a user's log from April 2026 on two phones with 12 GB.
  In the same thread an Apple engineer confirmed that iPhones have stricter
  limits than iPads, without giving numbers. The app entitlement for more
  memory does not reach the web page's process (report).
- WebKit staff also reproduced a [memory-limit kill][b312727] on an iPhone 17
  Pro (2026-04-19), caused by large page layers. Keep the page around the
  canvas nearly empty.
- The 300 MB case is the most worrying. The graphics process grew by about
  70 MB with no change in the scene, in 12 of 15 runs. Capping at 20 FPS or
  drawing at 0.75 scale avoided it. The page saw `device.lost`.

### How WebGPU memory counts

- WebKit marks buffers so they are [charged to the page][buffermm], while the
  graphics process has its own limit as well (source). Treat every GPU
  resource as counting against both until measured (inferred).
- In 27.3, asking for too much memory can **kill the tab with no error**. The
  bug was reproduced on an iPhone 17 Pro ([bug 333438][b333438]). The fix
  landed on 2026-12-12 as [change 329965][c329965], so it is not in 27.3.
- After that fix, [buffers are limited][buffermm] to three quarters of the
  smaller of the graphics process's available memory and a
  [1,536 MB guess][availmem]. That is **at most 1,152 MB** in total, and less
  if the graphics limit is lower (source).
- One buffer can be at most [256 MB to 1 GB][hwcaps], depending on the device
  (source).

### WASM memory never shrinks

WASM memory [can grow but never shrink][memctl] (notes). The proposal to hand
pages back, `memory.discard`, is still at [phase 1][wasmprop]. One load spike
therefore costs that memory until the page closes.

### Known growth bugs to design around

| Trigger                        | Effect           | Fixed in         |
|--------------------------------|------------------|------------------|
| Reusing texture views forever  | [leak][b329399]  | after 27.3       |
| Changing render resolution     | [reload][b312563]| open             |
| Destroyed texture still bound  | [kept][c323838]  | after 27.3       |
| Many shader modules (140)      | [109 MB][b329781]| after 27.3       |
| Web Audio buffer sources       | [growth][b336894]| open, new in 27.3|

The first one matters most. The report estimates that 100 reused views at
60 FPS leak about 400 MB an hour. The workaround is to re-create views now and
then, or pass the texture itself.

### Patterns that avoid the crash

1. **Fixed pools.** At start-up, allocate all vertex, index, instance and
   texture-array memory. Zones borrow slots and give them back.
2. **Never hold old zone + new zone + loading copies.** Load in small pieces,
   and free a slot before filling it.
3. **Keep decoded assets out of WASM memory.** Fetch and decode in a worker,
   upload, then drop the array.
4. **Set a hard maximum** on WASM memory, so a mistake fails in testing.
5. **Do not resize render targets.** Allocate once at the largest size and
   draw into a smaller viewport.
6. **Compressed textures only** (section 3).
7. **Survive a kill.** Save position often. On 27.3, plan to reload the page
   after losing the device, because the adapter may not come back until a fix
   in [Technology Preview 259][stp259].

Suggested starting budget on iPhone, all to be corrected by experiment 6: page
process under 1,000 MB, all GPU resources together under 256 MB, WASM memory
under 256 MB. These are my cautious choices, not published limits.


## 3. wgpu on the web

### Does it run in a worker?

Yes. wgpu accepts an [`OffscreenCanvas` as a surface][wgpusurf] (source). I ran
wgpu 31.0.1 in a module worker in Chrome 159 and it cost about the same as on
the main thread (measured).

### Cost of draw calls

Measured on the M5 Max, headless Chrome 159, wgpu 31.0.1. Time to encode and
submit in our own process, median milliseconds per frame:

| Method                          | 2,000 draws | 10,000 draws |
|---------------------------------|-------------|--------------|
| wgpu, one call per draw         | 0.26        | 1.04         |
| web-sys, one call per draw      | 0.20        | 1.01         |
| Plain JavaScript loop           | 0.165       | 0.81         |
| Rust writes list, JS replays it | 0.115       | 0.595        |
| wgpu, indirect draws            | 0.085       | 0.25         |
| wgpu, render bundle             | 0.035       | 0.06         |

So crossing from WASM to JavaScript is **not** the main problem. The larger
cost comes after submitting. Time from encoding until the GPU reported
finished (measured, plain JavaScript, tiny triangles, milliseconds):

| Method            | 1,000 | 5,000 | 10,000 |
|-------------------|-------|-------|--------|
| One call per draw | 0.93  | 2.63  | 4.78   |
| Indirect draws    | 0.73  | 1.51  | 2.50   |
| Render bundle     | 0.64  | 1.25  | 2.16   |
| One instanced draw| 0.49  | 0.53  | 0.52   |

**Instancing wins by a wide margin.** Aim for a few hundred draws per frame,
each covering many instances. These are laptop figures; I have not measured
the phone.

### Render bundles in Safari

A bundle that is reused as recorded is a real gain. On an M3 Max with 1,000
draws, time fell from 2.70 to 0.43 ms. A bundle recorded afresh each frame was
far worse, at 15.04 ms ([bug 334346][b334346], report, 2026-12-12). So: one
bundle per zone chunk, recorded once, never per frame.

Bundles that contain indirect draws were disastrous (2 FPS against 120 in
Chrome, [bug 320490][b320490]). That was fixed in [Safari 27.2][s272].

### Indirect draws

Plain `drawIndirect` works in both browsers. **Multi-draw does not.** wgpu's
`multi_draw_indirect` on the web is a [loop of single calls][wgpuweb], and the
version that reads its count from the GPU panics (source). Chrome's real
multi-draw is still [experimental, behind a flag][cr131]; it was absent from
Chrome 159 by default (measured). A fully GPU-driven renderer is therefore not
available. Use compute culling that writes instance counts into a fixed set of
indirect draws.

### Timestamp queries

- Chrome: available, in steps of about 0.066 ms (measured).
- Safari: offered when the [hardware supports it][hwcaps] (source). WebKit
  advice in [bug 311598][b311598] warns of an expensive wait.
- WebKit's main line now rounds timestamps to [1 ms][tsq] (source). I did not
  find that constant in the 27.3-era tag. Expect coarse numbers later, so
  average many frames.
- Put them behind a debug switch, given the flicker bug in section 1.

### Limits and features

| Item                    | Chrome 159, M5 Max | Safari, recent iPhone |
|-------------------------|--------------------|-----------------------|
| Largest 2D texture      | 16,384             | 16,384                |
| Texture array layers    | 2,048              | 2,048                 |
| Bind groups             | 4                  | 11                    |
| Vertex buffers          | 8                  | 12                    |
| Storage buffers / stage | 10                 | 44                    |
| Largest buffer          | 4 GB               | 256 MB to 1 GB        |
| Compute group size      | 1,024              | 1,024                 |
| Workgroup memory        | 32 KB              | 32 KB                 |
| ASTC textures           | yes                | yes                   |
| ETC2 textures           | yes                | yes                   |
| BC textures             | yes                | ask at run time       |
| Subgroups, 16-bit float | yes                | yes, by GPU family    |
| Multi-draw indirect     | no                 | not found             |

Chrome figures are measured. Safari figures come from
[WebKit's capability table][hwcaps] (source) and were not read on an iPhone 17
Pro. **Design to the lower number in each row.**

**Textures: ship ASTC.** It works on both targets, so one asset set is enough
for now. Add BC later for Windows machines.

### Pipeline creation hitches

**wgpu 31.0.1 cannot create pipelines asynchronously.** The request,
[issue 3794][w3794], has been open since 2023; the current attempt,
[PR 10438][w10438], was still open on 2026-12-07. WebGPU itself has
`createRenderPipelineAsync`, and web-sys can call it.

Asynchronous creation is no cure in Safari anyway. A burst of 24 heavy
pipelines took about 1.5 s on an M3 Max, and the first finished almost as late
as the last ([bug 334345][b334345], report). Safari 27.3 also fixed async
creation [stalling rendering][s273].

Rule: a small, closed set of pipelines (aim for under 30), all created and
drawn once behind the loading screen. No new pipeline while flying.

### Safari WebGPU bugs that affect design

| Problem                              | Status                      |
|--------------------------------------|-----------------------------|
| Dynamic offsets lost, reused bundle  | [after 27.3][c322002]       |
| GPU hang, repeated indirect draws    | [fixed 27.3][s273]          |
| Slow canvas upload to texture        | [fixed 27.3][s273]          |
| Worker + many writes: device lost    | [fixed, in 27.3][b321676]   |
| Many command buffers in flight       | [open][b311598]             |
| Device lost after ~3 s queued work   | [preview 259][stp259]       |
| wgpu panics when device is lost      | [open][w11200], wgpu        |
| wgpu `StagingBelt` rejected          | [open][w10460], wgpu        |

Practical rules: one command buffer per frame, few `writeBuffer` calls, no
`StagingBelt`, and no dynamic offsets inside bundles.

### wgpu, web-sys or Bevy?

| Question               | wgpu 31    | web-sys     | Bevy 0.20     |
|------------------------|------------|-------------|---------------|
| WASM size (measured)   | 95 KB      | 18 KB       | not measured  |
| 10,000 draws, CPU      | 1.04 ms    | 1.01 ms     | not measured  |
| Async pipelines        | no         | yes         | not checked   |
| Survives device loss   | poor       | ours to do  | not checked   |
| Native iOS app later   | yes        | no          | yes           |
| Native tests, tools    | yes        | no          | yes           |
| Runs in a worker       | yes        | yes         | unfinished    |
| Control of frame loop  | full       | full        | engine's      |

Sizes are for a minimal renderer after `wasm-opt -Oz`. wgpu's is 32 KB with
Brotli, plus 40 KB of JavaScript glue before compression.

**Recommendation: wgpu, thin and custom.** The speed difference is tiny, and
wgpu is the only choice that keeps both a small custom renderer and the native
iPhone app open as a fallback. Its weak points (async pipelines, device loss)
may be handled by using the raw WebGPU objects, which
[wgpu exposes][wgpucl] since version 30. I have not tried that.

**Not Bevy.** The effort to run it in a worker was
[closed unfinished][bevy8278] on 2026-05-21, and the worker is our only iPhone
route that needs no settings change. Bevy also takes over the frame loop and
memory, the two things this project must control.

**Switch to web-sys if** experiment 9 or 11 fails and raw access cannot fix it.
Keep all GPU calls in one module so that the switch stays affordable.


## 4. WebAssembly

**SIMD: yes.** Build with `-C target-feature=+simd128`, which works on
[stable Rust][rustwasm]. Avoid relaxed SIMD: Safari gained it only in
[27.3][s273].

**Threads: possible, but not at first.**

- The browser needs two headers on the page: `Cross-Origin-Opener-Policy:
  same-origin` and `Cross-Origin-Embedder-Policy: require-corp`
  ([web.dev][coop], 2022).
- Rust still needs **nightly**: the standard library must be rebuilt with
  atomics turned on ([wasm-bindgen guide][wbgthreads]).
- The main thread may not block, which rules out ordinary locks there.
- Instead, use separate workers with their own WASM instances, and pass
  `ArrayBuffer`s by transfer, which does not copy. That is stable Rust and
  suits streaming well (inferred).
- Send the two headers from the start anyway. They give better clocks in
  Safari and memory measurement in Chrome.

**Binary size** is not a concern at this scale (table above). Settings: fat
LTO, one codegen unit, `panic = "abort"`, then `wasm-opt` **after**
wasm-bindgen. Do not set `strip = true`: it made wasm-bindgen warn about a
missing section (measured).

**Toolchain.** Homebrew's Rust has no `wasm32` standard library, so it cannot
build this. Install rustup beside it with `brew install rustup`, and put
`$(brew --prefix rustup)/bin` first on the PATH. Then pin:

```toml
# rust-toolchain.toml
[toolchain]
channel = "1.100.1"
targets = ["wasm32-unknown-unknown"]
```

```toml
# Cargo.toml
[dependencies]
wasm-bindgen = "=0.2.130"

[dependencies.wgpu]
version = "=31.0.1"
default-features = false
features = ["webgpu", "wgsl"]
```

The `wasm-bindgen` command-line tool must be the same version, 0.2.130. Pin
[Binaryen][binaryen] 133 for `wasm-opt`. I built and ran these versions in a
scratch folder (measured); nothing was installed on the system. wgpu 31 asks
for [Rust 1.95 or later][wgpucargo].


## 5. Drawing within 8.3 ms on a phone

Apple GPUs draw in small tiles held in fast on-chip memory. Moving data in and
out of that memory is a main cost. From Apple's
[WWDC 2020 talk][wwdc] (notes):

1. **Draw order:** solid objects first, then alpha-tested ones (leaves,
   grass), then see-through ones.
2. **Hidden solid surfaces cost no shading.** The GPU removes them itself, so
   a separate depth pre-pass gains nothing.
3. **Alpha test weakens that**, as does writing depth in the shader. Foliage
   is the danger. Prefer real leaf geometry up close and solid cards far away
   (inferred; experiment 10 checks it).
4. **Few passes.** Loading and storing targets takes most of the bandwidth.
   Clear at the start, and discard depth at the end.
5. **Use transient attachments** for depth and anti-aliasing. wgpu has had
   them since [version 30][wgpucl].
6. **All vertices in a pass run before its pixels**, so vertex work can add
   directly to the frame.

I found **no published vertex limit** from Apple. Measure it (experiment 3 on
the laptop, experiment 8 on the phone).

**Resolution.** The screen is [2622 x 1206][ip17], or 3.16 million pixels.

| Scale | Pixels  | One colour target | Shading work |
|-------|---------|-------------------|--------------|
| 1.0   | 3.16 M  | 12.6 MB           | 100%         |
| 0.75  | 1.78 M  | 7.1 MB            | 56%          |
| 0.67  | 1.42 M  | 5.7 MB            | 45%          |

Start at 0.67 to 0.75. Changing scale must not re-create textures (section 2).

**Heat.** The phone cannot hold its opening speed.

| Test (iPhone 17 Pro)          | Result       | Source               |
|-------------------------------|--------------|----------------------|
| 3DMark Wild Life Extreme      | ~32 FPS      | [UL][ul]             |
| Same, stress stability        | 64%          | [GSMArena][gsm], blog|
| Solar Bay Extreme, ~20 min    | 61.4%        | [Notebookcheck][nbc] |
| Same, best and worst loop     | 2,116, 1,298 | [Notebookcheck][nbc] |

The last three are press figures; I saw the GSMArena one only as a search
excerpt. They are for a GPU at full load, so a lighter game should drop less
(inferred).

**Working rule:** if heat takes 40% of the speed, a frame must cost no more
than about **5 ms of GPU time when the phone is cold** to stay under 8.3 ms
when hot (inferred). Leave room inside that for Safari's frame copy.


## 6. Desktop Chrome, the first target

### 120 Hz on the MacBook

- Chrome has no 60 FPS cap like Safari's; people commenting on
  [bug 173434][b173434] report it running at full rate (report).
- Low Power Mode drops the screen to 60 (report). Test plugged in.
- Chrome's newer display-timing path is
  [switched off by default][crdisp], so it uses the older one (source). There
  is a [forum thread][f840214] about uneven 120/60 timing on a macOS 27 beta.
  The laptop has 26.7.1. Re-run experiment 1 after any system upgrade.
- 120 Hz on this screen was **not** checked. My tests ran without a window.

### What is available

All measured in Chrome 159 on the M5 Max: WebGPU on the main thread and in
workers, `requestAnimationFrame` in workers, compute, indirect draws with first
instance, timestamp queries, subgroups, 16-bit floats, and ASTC, BC and ETC2
textures. Limits are in section 3. Chrome's changes are listed in
[What's new in WebGPU][crnews].

The laptop will hide phone problems. It has far more GPU power and memory. Keep
a "phone budget" mode in the first demo with the phone's draw, memory and
resolution limits, and run the long flight in both modes.

### Measuring dropped frames automatically

Start Chrome with a debugging port and drive it with a script. I tried this
end to end on a test page without a window, stalling it on purpose once every
60 frames (measured):

1. **Trace frames.** `Tracing.start` with the categories
   `disabled-by-default-devtools.timeline.frame`, `cc` and `viz`. The trace
   contained `DrawFrame`, `DroppedFrame` and `Display::FrameDisplayed`. The
   last is the closest to the glass. Chromium explains its frame trackers
   [here][janks].
2. **Check the ruler.** Insert known stalls and confirm the count. Mine logged
   10 `DroppedFrame` events in five seconds with a 50 ms stall about once a
   second. I did not check how these events treat a canvas drawn in a worker;
   do so first.
3. **Trace in windows** of about a minute, since traces grow large.
4. **In the page,** log every frame's time gap, CPU time and GPU time into a
   fixed ring, with the zone and the loading work done in that frame. That
   ties each hitch to a cause.

### Measuring memory automatically

- `SystemInfo.getProcessInfo` lists Chrome's processes. Then run macOS's
  `footprint -p <pid>` on the page and GPU processes every ten seconds. Both
  worked in my test (measured).
- `performance.measureUserAgentSpecificMemory()` reports page memory if the two
  headers are set ([web.dev][coop]). It was present in Chrome 159 (measured).
- Keep our own counters: bytes and slots in use per pool, WASM memory size, and
  objects created. These work on the phone too.
- Fly a fixed, repeating path. Compare memory at the same point on each lap.


## 7. Networking, for later

| Question              | WebSocket           | WebTransport          |
|-----------------------|---------------------|-----------------------|
| iPhone Safari         | long supported      | [since 26.4][s264]    |
| Cloudflare's proxy    | [yes][cfws]         | no origin path found  |
| Lost packet           | delays all after it | datagrams unaffected  |
| Known Safari fault    | none looked for     | [stalls][b319818]     |
| Rust server           | mature              | young                 |

- **Cloudflare.** WebSockets are proxied on every plan. Idle connections are
  closed and releases can cut live ones, so send a heartbeat and reconnect
  ([docs][cfws], 2026-08-14). Cloudflare's HTTP/3 is only between the player
  and Cloudflare; [HTTP/3 to our server is not supported][cfh3]. WebTransport
  therefore needs UDP open straight to our server (inferred).
- **Safari's WebTransport stalls.** [Bug 319818][b319818] (open, updated
  2026-11-17) reports that a session stops after 16 MB, or about 7,500
  streams. At 30 updates of 2 KB a second that is about four and a half
  minutes. Datagrams keep working.
- **Rust crates.** WebSocket: [tokio-tungstenite][tung] 0.30.0 (2026-07-11) and
  [axum][axum] 0.8.9 (2026-04-14). WebTransport: [wtransport][wtr] 0.7.2
  (2026-08-11), whose own README says it is not completely production-ready;
  [web-transport-quinn][wtq] 0.14.0 (2026-11-23); and
  [h3-webtransport][h3wt] 0.1.3 (2026-12-10).

**Start with WebSocket.** Twenty to thirty small updates a second is a light
load. The weakness is a pause after packet loss on a mobile network. Hide it by
drawing other players slightly in the past and predicting our own movement.
Keep messages independent of each other, behind a small transport interface,
so that datagrams can be added later.


## 8. Experiments, before anything else is built

Use a bare test page: a moving instanced scene plus the binary frame counter.
Pass marks are my proposals. **Run 1 to 3 for the first demo, and 4 to 6
alongside them**, because 4 to 6 can change the architecture.

### Desktop Chrome

**1. Real 120 Hz.** Visible window, trivial scene, worker canvas, 10 minutes,
plugged in.
*Pass:* at least 99.5% of refreshes show a new frame, by trace, and a 240 FPS
film agrees for 10 seconds.
*Fail means:* try the main thread; compare Chrome versions.

**2. Long flight.** Dummy zones streamed through fixed pools for 60 minutes on
a looped path, at top camera speed.
*Pass:* 99.9% of frames shown on time, none over 16.7 ms, and page plus GPU
process memory within 5% between lap 2 and the last lap.
*Fail means:* fix the streaming design before making content.

**3. Draw budget.** Raise instances, draws and triangles until the frame
breaks, in normal and phone-budget modes.
*Pass:* the planned worst view uses under 4 ms GPU and 3 ms CPU.

### iPhone 17 Pro, Safari 27.3

**4. The 120 FPS question.** Film five cases at 240 FPS: plain page, flag off,
home-screen app, worker with timer, and worker with timer and scroller. All
use WebGPU.
*Pass:* the last case shows at least 118 distinct frames a second for 60
seconds, with no gap over 16.7 ms, including while touching the screen.
*Fail means:* 120 in Safari is dead for ordinary visitors. Choose 60 FPS or a
native shell.

**5. Cost of the frame copy.** The last case above at scales 1.0, 0.75 and
0.67, on 27.3 and on the newest beta.
*Pass:* the copy costs under 1 ms at 0.75 on 27.3.

**6. Memory ladder.** Allocate buffers, then textures, then WASM memory, in
16 MB steps until something dies. Watch both processes in Instruments.
*Pass:* the kill points repeat within 10% over five runs, and our budget is at
most half of each.
*Fail means:* cut texture sizes and view distance.

**7. Phone long flight.** Experiment 2 with phone budgets, for 30 minutes.
*Pass:* no reload, no lost device, and memory flat within 5% after lap 2.

**8. Heat.** The planned worst view for 20 minutes, unplugged, in a room of
about 25 C, at normal brightness. Repeat with more triangles to find the
vertex budget.
*Pass:* GPU time at most 5 ms at the start and at most 7.5 ms at the end, with
at least 118 distinct frames a second in the last minute.

**9. Pipelines.** Create all 30 pipelines through wgpu while loading, then
create one in flight.
*Pass:* loading them takes under 3 seconds, and first use of a preloaded one
in flight adds no late frame. The one created in flight shows the cost of
breaking the rule.
*Fail means:* use the raw WebGPU call for creation.

**10. Foliage.** Fill the screen with alpha-tested grass, then with solid leaf
geometry.
*Pass:* one of the two stays under 3 ms at 0.75 scale.

**11. Device loss.** Force a loss and a page kill.
*Pass:* the player is back at the same place within 5 seconds, unaided.

**12. Network, later.** A WebSocket through Cloudflare at 30 updates a second
on a mobile connection for 20 minutes, moving about.
*Pass:* 99% of gaps between updates under 150 ms, and automatic reconnection
within 2 seconds.

### Decision after the experiments

| Result                      | Decision                              |
|-----------------------------|---------------------------------------|
| 4 passes, 8 passes          | Web on both targets at 120            |
| 4 passes, 8 fails           | Cut scene cost or scale, run 8 again  |
| 4 fails                     | iPhone web at 60, or a native shell   |
| 6 shows a very low GPU limit| Redesign textures before any content  |


## 9. What I could not verify

- **Nothing was run on an iPhone.** Every phone statement is from source,
  notes or other people's reports.
- **120 WebGPU frames a second on the glass in iPhone Safari.** I found no
  source that shows it. The only filmed proof found is WebGL on an iPhone 18
  Pro.
- **120 Hz in a visible Chrome window** on the laptop.
- **The graphics process's memory limit on an iPhone 17 Pro.**
- **The page limit of 2,048 MB** beyond one user's logs, and whether iOS 27
  changed it.
- **The exact contents of Safari 27.3.** Its cut point is my deduction.
- **How much Safari's extra frame copy costs** in milliseconds.
- **Safari's WebGPU limits and BC support** as reported by an iPhone 17 Pro.
- **Whether App Review rejects** the private 120 Hz switch in practice.
- **Vertex budget** for this phone: no published figure found.
- **Heat over exactly ten minutes** in a browser game: only benchmark apps.
- **GSMArena's page** redirected to a paywall, so I have only an excerpt.
- **Bevy's current web size and speed.** Not measured.
- **Cloudflare and WebTransport.** I found no statement that it is proxied to
  an origin, and no explicit statement that it is not.
- **The clock rounding of 1 ms on iOS** comes from a blog.
- **My draw timings** are from a headless browser with tiny triangles, on one
  laptop. Use them to compare methods, not to predict the game.


[s273]: https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes
[s272]: https://developer.apple.com/documentation/safari-release-notes/safari-27_2-release-notes
[s270]: https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes
[s264]: https://developer.apple.com/documentation/safari-release-notes/safari-26_4-release-notes
[stp259]: https://developer.apple.com/documentation/safari-technology-preview-release-notes/stp-release-259
[tag273]: https://github.com/WebKit/WebKit/tree/WebKit-7626.1.8
[prefs273]: https://github.com/WebKit/WebKit/blob/WebKit-7626.1.8/Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml
[prefsmain]: https://github.com/WebKit/WebKit/blob/main/Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml
[asyncdel]: https://github.com/WebKit/WebKit/blob/WebKit-7626.1.8/Source/WebCore/html/canvas/PlaceholderRenderingContext.cpp
[workeraf]: https://github.com/WebKit/WebKit/blob/WebKit-7626.1.8/Source/WebCore/workers/WorkerAnimationController.cpp
[gpuctx273]: https://github.com/WebKit/WebKit/blob/WebKit-7626.1.8/Source/WebCore/html/canvas/GPUCanvasContextCocoa.mm
[present273]: https://github.com/WebKit/WebKit/blob/WebKit-7626.1.8/Source/WebGPU/WebGPU/PresentationContextIOSurface.mm
[pacer273]: https://github.com/WebKit/WebKit/blob/WebKit-7626.1.8/Source/WebCore/platform/graphics/WebGPUFramePacer.cpp
[offsc]: https://github.com/WebKit/WebKit/blob/WebKit-7626.1.8/Source/WebCore/html/OffscreenCanvas.cpp
[buffermm]: https://github.com/WebKit/WebKit/blob/main/Source/WebGPU/WebGPU/Buffer.mm
[hwcaps]: https://github.com/WebKit/WebKit/blob/main/Source/WebGPU/WebGPU/HardwareCapabilities.mm
[tsq]: https://github.com/WebKit/WebKit/blob/main/Source/WebGPU/WebGPU/Device.h
[availmem]: https://github.com/WebKit/WebKit/blob/main/Source/WTF/wtf/AvailableMemory.h
[cbbef]: https://github.com/WebKit/WebKit/commit/bbef9add9
[c318799]: https://commits.webkit.org/318799@main
[c322002]: https://commits.webkit.org/322002@main
[c322439]: https://commits.webkit.org/322439@main
[c323834]: https://commits.webkit.org/323834@main
[c323838]: https://commits.webkit.org/323838@main
[c326465]: https://commits.webkit.org/326465@main
[c329965]: https://commits.webkit.org/329965@main
[b173434]: https://bugs.webkit.org/show_bug.cgi?id=173434
[b272226]: https://bugs.webkit.org/show_bug.cgi?id=272226
[b273336]: https://bugs.webkit.org/show_bug.cgi?id=273336
[b274372]: https://bugs.webkit.org/show_bug.cgi?id=274372
[b280183]: https://bugs.webkit.org/show_bug.cgi?id=280183
[b294338]: https://bugs.webkit.org/show_bug.cgi?id=294338
[b311598]: https://bugs.webkit.org/show_bug.cgi?id=311598
[b312563]: https://bugs.webkit.org/show_bug.cgi?id=312563
[b312727]: https://bugs.webkit.org/show_bug.cgi?id=312727
[b319818]: https://bugs.webkit.org/show_bug.cgi?id=319818
[b320490]: https://bugs.webkit.org/show_bug.cgi?id=320490
[b321676]: https://bugs.webkit.org/show_bug.cgi?id=321676
[b324370]: https://bugs.webkit.org/show_bug.cgi?id=324370
[b325095]: https://bugs.webkit.org/show_bug.cgi?id=325095
[b326828]: https://bugs.webkit.org/show_bug.cgi?id=326828
[b329399]: https://bugs.webkit.org/show_bug.cgi?id=329399
[b329781]: https://bugs.webkit.org/show_bug.cgi?id=329781
[b331757]: https://bugs.webkit.org/show_bug.cgi?id=331757
[b333438]: https://bugs.webkit.org/show_bug.cgi?id=333438
[b334001]: https://bugs.webkit.org/show_bug.cgi?id=334001
[b334345]: https://bugs.webkit.org/show_bug.cgi?id=334345
[b334346]: https://bugs.webkit.org/show_bug.cgi?id=334346
[b335444]: https://bugs.webkit.org/show_bug.cgi?id=335444
[b336894]: https://bugs.webkit.org/show_bug.cgi?id=336894
[f823061]: https://developer.apple.com/forums/thread/823061
[f840214]: https://developer.apple.com/forums/thread/840214
[hud]: https://developer.apple.com/documentation/xcode/monitoring-your-metal-apps-graphics-performance
[wwdc]: https://developer.apple.com/videos/play/wwdc2020/10632
[ip17]: https://support.apple.com/en-us/125090
[ul]: https://benchmarks.ul.com/hardware/phone/Apple+iPhone+17+Pro+review
[gsm]: https://m.gsmarena.com/apple_iphone_17_pro-review-2887p4.php
[nbc]: https://www.notebookcheck.net/Apple-iPhone-17-Pro-shows-lower-stability-than-iPhone-17-in-GPU-ray-tracing-stress-test.1117338.0.html
[rida]: https://rida.dev/blog/bypassing-ios-safari-60-fps-limit
[void]: https://github.com/ogdakke/voidmesh/pull/130
[bcd]: https://github.com/mdn/browser-compat-data/blob/main/api/OffscreenCanvas.json
[memctl]: https://github.com/WebAssembly/memory-control/blob/main/proposals/memory-control/Overview.md
[wasmprop]: https://github.com/WebAssembly/proposals
[wgpucl]: https://github.com/gfx-rs/wgpu/blob/v31.0.1/CHANGELOG.md
[wgpucargo]: https://github.com/gfx-rs/wgpu/blob/v31.0.1/Cargo.toml
[wgpusurf]: https://github.com/gfx-rs/wgpu/blob/v31.0.1/wgpu/src/api/surface.rs
[wgpuweb]: https://github.com/gfx-rs/wgpu/blob/v31.0.1/wgpu/src/backend/webgpu.rs
[w3794]: https://github.com/gfx-rs/wgpu/issues/3794
[w10438]: https://github.com/gfx-rs/wgpu/pull/10438
[w10460]: https://github.com/gfx-rs/wgpu/issues/10460
[w11200]: https://github.com/gfx-rs/wgpu/issues/11200
[bevy8278]: https://github.com/bevyengine/bevy/pull/8278
[rustrel]: https://github.com/rust-lang/rust/releases
[rustwasm]: https://doc.rust-lang.org/rustc/platform-support/wasm32-unknown-unknown.html
[wbgrel]: https://github.com/wasm-bindgen/wasm-bindgen/releases
[wbgthreads]: https://github.com/wasm-bindgen/wasm-bindgen/blob/main/guide/src/examples/raytrace.md
[binaryen]: https://github.com/WebAssembly/binaryen/releases
[coop]: https://web.dev/articles/coop-coep
[cr131]: https://developer.chrome.com/blog/new-in-webgpu-131
[crnews]: https://developer.chrome.com/docs/web-platform/webgpu/news
[crdisp]: https://chromium.googlesource.com/chromium/src/+/main/ui/display/display_features.cc
[janks]: https://chromium.googlesource.com/chromium/src/+/main/docs/speed/debug-janks.md
[cfws]: https://developers.cloudflare.com/network/websockets/
[cfh3]: https://developers.cloudflare.com/speed/optimization/protocol/http3/
[tung]: https://crates.io/crates/tokio-tungstenite
[axum]: https://crates.io/crates/axum
[wtr]: https://github.com/BiagioFesta/wtransport
[wtq]: https://crates.io/crates/web-transport-quinn
[h3wt]: https://crates.io/crates/h3-webtransport
