# flight: does Engine 2 really hold 120 FPS?

Drives the real Google Chrome, finds out which canvas frames were really shown, and
judges the run against
[the plan's marks](../../docs/plans-jake/2026-12-22-opus-engine2-master-PLAN.md).
Nothing to install: Node 24.18 or later, macOS, and Xcode's compilers for three small
helpers in `native/`.

```sh
cd tools/flight
node flight.ts help
node flight.ts prove --headed            # are the rulers true? 15 seconds
node flight.ts run http://127.0.0.1:8200/ --headed --fullscreen --holes \
  --scenario long-flight
node flight.ts run http://127.0.0.1:8200/ --headed --seconds 130 --checks frames,memory
node flight.ts phone http://127.0.0.1:8200/ --scenario corner-dive
node --test 'test/*.test.ts'
```

Reports go to `out/flight/<time>/`: `report.md` to read, `report.json` for programs.

## The verdict

| Verdict    | Exit | Meaning                                                  |
| ---------- | ---: | -------------------------------------------------------- |
| PASS       |    0 | Every check was made, and passed                         |
| FAIL       |    1 | A mark was missed                                        |
| UNFIT      |    2 | Hidden window, wrong display speed, battery, lost record |
| INCOMPLETE |    3 | Nothing failed, but something was not checked            |
| UNRELIABLE |    4 | The Mac was too busy to trust frame rates, good or bad   |
| BROKE OFF  |    5 | The page or Chrome stopped answering, or never started   |

Every wait has a time limit, and a line every ten seconds says what is being waited for. A
run that breaks off still writes a report: why, how far it got, and how busy the Mac was.
Only one flight runs at a time; a second one refuses to start.

**A check that could not be made is never a pass.** `--checks frames` judges only frames,
and says so beside the verdict. Leaks and holes are FAIL even on a busy Mac.

The marks:

- **Frames:** 99.9% of refreshes show a new frame, and never two in a row without one. A
  run under 60 seconds can fail but not pass. Every miss is listed with its time.
- **Memory:** the last lap within 5% of lap 2, and not climbing lap after lap. Needs four
  whole laps. Changes under 5 MB are noise, or 30 MB for the page's process, which grew
  25 MB in four minutes on a page that leaks nothing. A page that flies itself has no
  laps, so a run of 120 seconds or more is cut into six parts instead.
- **Busy:** processor over 60%, load average over one for each core, or the graphics chip
  already over 25% busy before Chrome starts.

## How frames are counted

There are two rulers. Both were tested by stalling a page on purpose.

1. **macOS's screen compositor (the judge).** The page paints a frame number in a corner of
   the canvas. `native/glass.swift` asks macOS what that corner of our one window showed at
   each refresh, 120 times a second. It needs the Screen Recording permission, and it sees
   nothing else on the screen.
2. **Chrome's trace (the cross-check, and the fallback).** It follows each canvas frame
   from the worker to the swap. Chrome only *guesses* when a swap reaches the display. If
   the swap comes more than about 1.8 ms after a refresh, Chrome guesses one refresh too
   late. In 25 seconds on a very busy Mac it called 388 frames lost that macOS had shown,
   and 18 shown that macOS had lost. **So the trace alone can never pass a run.** It can
   fail one: of n missed in a row, at least n - 1 are real.

**The control.** Before and after the page, `run --headed` flies our own almost empty page
for 20 seconds, in the same window and with the same rulers. If even that misses the marks,
the run is UNFIT: the Mac or the ruler is at fault, not the engine. It adds about a minute.
When only frames are judged, a failed control ends the run at once, unless `--anyway` is
given.

What does **not** work for a canvas drawn in a worker, in Chrome 159:

- `DroppedFrame` and `DrawFrame` events. Ten stalls on purpose gave none at all.
- Counting `Display::FrameDisplayed`. Text over the canvas makes those too, and two can
  carry the same time.
- The frame ids in the trace. Chrome writes 64-bit ids as rounded numbers, so dozens of
  frames share one.
- `requestAnimationFrame` times. They miss frames that were drawn and then replaced.

**Neither ruler sees the glass itself.** If the panel skipped a refresh, only a 240 FPS
camera would show it.

## Text over the canvas

Page text that changes ties the canvas to the page. In the one run with text changing
every frame, blocking the page's main thread for 80 ms cost the canvas a frame; in the
runs without text it cost none. Measure with the overlay off.

## Memory

macOS charges WebGPU memory to Chrome's GPU process, in the kernel's own count
(`phys_footprint`, what Activity Monitor shows). `native/ru.c` reads it every two seconds
and costs the page nothing. `footprint` walks the whole process, so it only runs before and
after, for the breakdown. The page's
process is found by a mark in the trace, since Chrome runs several and doesn't name them.

## Phone checks

`flight phone` puts a small server in front of the page, which adds one script that flies
and reports. The page needs no change.

- **Simulator** (`sim`): starts only through this Mac's `sim-lane.sh`, which mutes the Mac
  first. That script allows an iPhone 17 Pro, and no iPhone 18 Pro.
  **Safari in the Simulator has no WebGPU adapter** (iOS 26.5 and 27.0, measured), so no
  WebGPU page can draw there. It can only show that the page loads and fails politely.
- **WebKit** (`webkit`): Playwright's newest build, without a window. WebGPU works there.
- **Slow Chrome** (`slow`): stops the page's process for half of every 4 ms, so every
  thread runs at about half speed. Chrome's own CPU throttling slows only the page's main
  thread, not workers: at 4x, a worker ran at full speed.

The Simulator uses the Mac's graphics chip. None of this can prove a phone's frame rate.

## Pictures

- `flight shoot <url> --scenario corner-dive --at 0,20,40` takes pictures at poses.
- `flight compare a.png b.png` gives the greatest and mean difference, and a picture of it.
- `flight holes a.png`, or `shoot --holes`, counts pure magenta pixels.
- `run --holes` flies a second time and looks at every picture macOS showed. On a busy Mac
  it can't keep up; if it saw under 95% of the frames, holes count as not checked.

## Scenarios

`scenarios/*.json`, written by `node src/make-scenarios.ts`: `long-flight` (469 s a lap),
`corner-dive` (65 s), `diagonal` (197 s) and `reversals` (155 s). They keep to the
contract's camera speed. Any other file of the same shape works: `--scenario my.json`.

## The hook: what the page gives us

The page's side is in [web/README.md](../../web/README.md), and it offers all of this. A
page with only `state()` and `results()` can still be watched while it flies itself, but
its frames are judged by the trace, and there are no holes or laps.

**For whoever builds `web/` and `crates/client`.** The page sets `window.engine2` on the
main thread as early as it can. Everything is plain JSON data.

```ts
interface Engine2 {
  version: 1;
  /** Resolves when the first real picture is drawn; rejects with the reason if it can't. */
  ready: Promise<void>;
  /** Flies a scenario from now on. Resolves at the end, or soon after stop(). */
  play(scenario: Scenario): Promise<Results>;
  stop(): void;
  /** Goes to a pose, waits until everything wanted there is loaded and drawn. */
  pose(pose: Pose): Promise<void>;
  /** Test modes. Resolves once a frame has been drawn that way. */
  testMode(mode: { holes?: boolean; counter?: boolean }): Promise<void>;
  /** Cheap and immediate: asked about once in two seconds during a run. */
  progress(): Progress;
}

/** seconds, cell x, cell z, metres x, y, z inside the cell, yaw, pitch */
type Pose = [t: number, cx: number, cz: number, x: number, y: number, z: number,
             yaw: number, pitch: number];

interface Scenario {
  name: string;
  about: string;
  laps: number;          // fly the poses this many times
  lapSeconds: number;    // = t of the last pose, which is also the first pose again
  loop: boolean;         // false: starts and ends in different places, so laps is 1
  poses: Pose[];         // t rises, starting at 0
}

interface Progress {
  playing: boolean;
  t: number;             // seconds since play() began
  lap: number;           // from 1
  frames: number;        // canvas frames submitted since the page opened
  wasmBytes: number;     // memory.buffer.byteLength
}

interface Results {
  scenario: string;
  finished: boolean;     // false after stop()
  seconds: number;
  frames: number;        // canvas frames submitted during play
  picture: { width: number; height: number; fovDegrees: number };  // physical pixels
  adapter: string;       // the graphics chip, from GPUAdapter.info
  late: { shaders: number; pages: number; textures: number };   // drawn before ready
  detailLoosened: number;    // frames where the error limit was above 1.7 pixels
  pools: { name: string; peak: number; failAbove: number }[];      // in slots
  streamed: { pages: number; bytes: number };                      // loaded during play
  errors: string[];      // anything that went wrong, device loss included
}
```

Rules for the page:

- **Between two poses, move in a straight line** and turn evenly: position, yaw and pitch
  are all linear in time. Files have a pose every 0.1 s, so no curve is needed. The cell
  may change between two poses; add 562.5 m for each cell before mixing.
- **Yaw** 0 looks along -Z (north), and turning left is positive. **Pitch** 0 is level
  and up is positive. Both in radians. This is three.js `rotation.y` and `rotation.x` in
  `YXZ` order. Yaw is never wrapped, so don't take the short way round.
- Time follows the clock, not the frame count. After a stall the camera is where it should
  be at that time.
- **One canvas, drawn by one worker, drawn every frame,** even when nothing moves. A
  second canvas that also draws makes a run invalid, since Chrome's trace can't tell them
  apart. Text over the canvas is allowed, but see "Text over the canvas" above.
- One canvas pixel is one physical pixel: no CSS scaling.
- **Counter mode** (`testMode({counter: true})`): paint the number of the canvas frame in
  the picture's top left corner, after everything else. Count up by one for each frame
  sent, and paint the lowest 16 bits as 16 blocks in a row, each 16 x 16 CSS pixels
  (times `devicePixelRatio` in canvas pixels), lowest bit first: pure white for 1, pure
  black for 0. Nothing may cover those 256 x 16 CSS pixels, so hide or move any text
  there. macOS's screen compositor is then asked which numbers it showed. This is
  the best ruler we have; without it `flight` falls back on Chrome's trace, which counts
  some misses that never happened. `testpage/engine.js` shows how, in WGSL.
- **Holes mode** (`testMode({holes: true})`): clear the picture to pure magenta,
  `#ff00ff` in the finished picture, with no haze or tone mapping over it. Leave the
  sky out wherever the view ray points down and meets y = 0 inside the world. Then any
  magenta pixel is a hole. Nothing the engine draws may be exactly magenta.

