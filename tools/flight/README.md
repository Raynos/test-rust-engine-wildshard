# flight: does Engine 2 really hold 120 FPS?

Drives the real Google Chrome, finds out which canvas frames were really shown, and
judges the run against
[the plan's marks](../../docs/plans-jake/2026-12-22-opus-engine2-master-PLAN.md).
Nothing to install: Node 24.18 or later, macOS, and Xcode's compilers for three small
helpers in `native/`.

```sh
cd tools/flight
node flight.ts help
node flight.ts prove --headed --jake-agreed            # are the rulers true? 15 seconds
node flight.ts run http://127.0.0.1:8200/ --headed --jake-agreed --fullscreen --holes \
  --scenario long-flight
node flight.ts run http://127.0.0.1:8200/ --headed --jake-agreed --seconds 130 --checks frames,memory
node flight.ts phone http://127.0.0.1:8200/ --scenario corner-dive
node --test 'test/*.test.ts'
```

Reports go to `out/flight/<time>/`: `report.md` to read, `report.json` for programs. Only the newest ten
runs stay there, and as many in `out/pair` and `out/start`: each new one clears the older ones away, unless another run is active.
To keep one, give its folder another name. Each says how sharp the page drew while it flew (land, copies, size of the picture, every 2 s):
120 FPS at 60% detail isn't a pass.

A script with a page of its own: `const { url } = await ownServer({ build, data, worlds: ["world"] })` from
`src/own.ts`, then `takeTurn` as ever. It gets a free port, and throws if build or world aren't ours, before the
line and again at your turn. Never take a fixed port: another agent's server may hold it. An address given
by hand isn't checked, so give flight the build's folder instead: `flight help`. With `?zone=village` it opens
that zone alone, and the `--data` folder needs no world.

## Old against new: only in turns

How long something takes depends on what else the Mac does. So no script here says a time
that one visit alone has measured: it says right or wrong, and "in turns" where the time would
stand. Times come from old and new taking turns in one run (old, new, new, old, ...):

```sh
node pair.ts prove                                                  # one minute, no card
node ../pages/waterfall.ts <old page> <its data> <new page> <its data>       # the start
node pair.ts bench <old page> <its data> <new page> <its data>      # web/benchmark.js
node pair.ts script --old "<command>" --new "<command>"             # any script with hand()
```

- Four pairs, never fewer than three, each visit at an address where nobody has been.
- Load, line, window and browser of each visit are written down. A pair whose loads differ by
  more than 20 % is flown again, unless both are below half the cores.
- A difference counts only if all new visits lie on one side of all old ones, and the medians are
  further apart than either side is wide. With four pairs chance gets there in 1 of 100 numbers,
  with three in 1 of 22 (simulated). Otherwise it says "no difference", and how small a
  difference could have been missed.
- If a side is missing or too few pairs fit: `NO NUMBER`, why, and exit code 3.

A script of your own calls `hand({ address, browser, size, mbit, delay, wrong, numbers })` from
`src/pair.ts` at the end of its visit, and prints its lines through `timeless()`.

## The Village beside the trailer's

`trailer.ts` draws the trailer's own village and ours from the same six places (`trailer.json`; f0, f300 and
f435 stand on the trailer's footpath) and lays them side by side, with light, colour and the share of brown
pixels in eight boxes. The trailer's code isn't in this repo: `docs/research/village.md` says where its `hub/` is.

```sh
O=../../out/village-trailer                       # git ignores out/; the tool refuses other folders in the repo
node trailer.ts film HUB $O                       # once: film-f0.png ...
node trailer.ts page BUILD DATA 46 $O             # 46-f0.png ...; what web/build.sh wrote, and a whole world
node trailer.ts sheet $O film 45 46               # sheet.png and the numbers
node trailer.ts flicker BUILD DATA 46 $O [way]    # which pixels go up and down again, standing or walking
```

All but `sheet` take one turn at the card, 280 s at most, without a window. `DRY=1` checks everything up to the
browser. For a picture without card or cook there is `zones/village/tools/compare.ts`: coarser, drawn in software.

## Several pages in one quiet moment

```sh
node flight.ts series <url> <url> --headed --jake-agreed --fullscreen --seconds 60
```

One window: control, first page, control, second page, control. Each control counts for the page
before it and the page after it. Only frames are judged unless `--checks` says more. Each page has
its own folder with a report. If the first control was measured and is too slow, no page is flown (`--anyway` flies them). A
control that breaks off is flown once more, and the pages fly even if it never works.

Every report folder also holds `evidence.json.gz`: macOS's samples and the page's diary as they
came, so a finished run can be looked at again.

Each page can fly a path of its own, named after a `#`. This is the whole test of the full grid:

```sh
W="http://127.0.0.1:8200/?world=81"; F="$W-four"
node flight.ts series "$W#long-flight" "$W#dive-16km" "$W#corner-dive" "$W#diagonal" \
  "$W#skim-dive" "$W#reversals" "$F#long-flight" "$F#dive-16km" "$F#corner-dive" \
  "$F#diagonal" "$F#skim-dive" "$F#reversals" --headed --jake-agreed --fullscreen --seconds 60
```

These are six of the seven flights that `crates/stream` simulates. The seventh, between nine
floors, needs a zone with floors in the world. Paths shorter than `--seconds` end by themselves.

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

**macOS's screen compositor is the only judge.** The page paints a frame number in a corner
of the canvas. `native/glass.swift` asks macOS what that corner of our one window showed at
each refresh, 120 times a second. It needs the Screen Recording permission, and it sees
nothing else on the screen. It was tested by stalling a page on purpose.

**Seen, or not seen.** Each refresh is one of three things, and they are never mixed:

| At a refresh                         | Counts as           |
| ------------------------------------ | ------------------- |
| A new number                         | On time             |
| The old number again, or macOS says  | Missed, for certain |
| nothing changed ("idle")             |                     |
| No sample                            | Not known           |

So misses have a least and a most. The numbers narrow it: up by one in two refreshes means
one of them showed nothing new, sampled or not. **A mark is passed only if it holds with every
unknown one missed, and failed only if it is broken with none of them missed.** In between, the
run is INCOMPLETE.

**Why a frame was missed.** After the flight the tool reads the page's own diary of every
frame, and joins it to macOS's record by the painted number. It then looks at what became of
the frame that should have come next. The diary explains misses; it never changes the count.

**Chrome's trace** (`--trace`) is only for looking into causes. Its times are often wrong:
in 25 seconds on a very busy Mac it called 388 frames lost that macOS had shown, and 18 shown
that macOS had lost. It can't pass or fail a run. In
[one test](../../docs/research/codex-frame-pacing.md) switching it off, on and off again gave 7,
1 and 0 repeats, so it isn't what costs the frames. A trace of half a second runs before and
after each flight, to join the page's clock to the Mac's.

**The control.** Before and after the page, `run --headed` flies our own almost empty page
for 20 seconds, in the same window and with the same judge. If it misses the marks, the
run is UNFIT: the Mac is at fault, not the engine. Its misses are never taken off the
page's. It adds about a minute. When only frames are judged, a failed control ends the run
at once, unless `--anyway` is given.

What does **not** work for a canvas drawn in a worker, in Chrome 159:

- `DroppedFrame` and `DrawFrame` events. Ten stalls on purpose gave none at all.
- Counting `Display::FrameDisplayed`. Text over the canvas makes those too, and two can
  carry the same time.
- The frame ids in the trace. Chrome writes 64-bit ids as rounded numbers, so dozens of
  frames share one.
- `requestAnimationFrame` times. They miss frames that were drawn and then replaced.

**macOS doesn't see the glass itself.** If the panel skipped a refresh, only a 240 FPS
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
- `node sight.mjs <pack with its roads> --cell 0,-2 --at 245,-20,-1100` says whether lines of sight through a hole's place
  meet anything in the zone's own pack; with `--eye x,y,z` what the film's own line meets. Open there: the zone has the
  hole. Shut there but open in the film: the cook made it, or something that leaves far away. It counts water as open.
- `run --holes` flies a second time and looks at every picture macOS showed. On a busy Mac
  it can't keep up; if it saw under 95% of the frames, holes count as not checked.

## Pops

```sh
node flight.ts pops "http://127.0.0.1:8200/?world=81&ms=0&bloom=0" --scenario approach
node flight.ts pops-prove "http://127.0.0.1:8200/?world=81&ms=0&bloom=0"
```

A pop is a patch of the picture that changes from one frame to the next by more than the camera's
own movement explains. This runs without a window and needs no quiet Mac.

- **Fixed steps.** The tool takes over the clock of the page's drawing worker, over DevTools. The
  engine sees 1/60 s pass for each picture, however long the Mac takes. The picture is copied in the
  same task that drew it, so it can't be another frame's.
- **Movement.** For each patch of 16 x 16 pixels it tries all distances the thing there could have
  (as a wall, and as a floor) and works out where the known camera movement brings it from. What
  still differs is change that no movement makes. Pictures are smoothed over 3 x 3 pixels first.
- **Wind, water and light stand still** (`testMode({still: true})`), unless `--moving` is given.
- **Hiding** is no pop. A lamp post that sweeps past covers land and uncovers it. So a patch may be put
  together from three distances, each found in most of the four pictures before that could show it;
  and what was there before must be in the four pictures after in the same way. Only what is left
  then, 6 of 255 or more, counts. At 30 pictures a second things near the road still slip through;
  flying again in quarter steps sorts those out.
- **A pop** differs by 4 of 255 or more, and by 2.5 times what the same thing shows in the five
  frames before and after. `step` stays, `flash` goes back in the next frame, `unsteady` changes
  several times within those frames.
- **The cause** is tried, not guessed. The page goes back 0.4 s, loads everything there, and flies
  the same steps again: once as before, once in quarter steps (a jump stays as strong, a slide gets
  weaker), and once each without plants, the zones' own shapes, and the copies of models.
- **Use `bloom=0` to look for changes of detail.** With bloom the glow of a lamp appears at once when
  the lamp enters the picture. Such changes touch the edge and are only counted.

**Loading.** `--delivery 40` holds back each piece of a zone until a line of 40 MB/s, and then the
unpacking (300 MB/s, or `--unpack`), would be done with it, one after the other and by the engine's
clock. The sizes are the real ones; the share that goes over the line (0.41 for pages, 0.6 for
tiles) and the 4 ms of latency are those of `crates/stream`'s simulation. The report names the
pieces that came in just before each pop. Without `--delivery` files are there at once. Today's page
loads whole files before it starts, so a delivery is stricter than what it does now.

**A film of detail coming back.** `flight film <url> --scenario return` flies low and fast until detail has to give
way, and then stands still, or goes on at 10 m/s and at 60 m/s. The parts where people look (`look` in
`scenarios/legs/return.json`) come one after the other in `return.mp4`, at the flight's own speed however long the Mac
took, and at a whole screen of 3024 x 1964: a small picture needs fewer pages, and nothing gives way. The pictures are
copied at half size, as copying a whole one takes a second; `--whole` films every pixel.
`--parts "eye, 10 m/s"` films only the parts with these names (`;` between two) and ends after the last.
The engine draws 120 frames a second (`--frames`), of which one in four is filmed: at 30 it brought in far less a second,
and land fell to 14% where the rides had 42 to 60%. The end of each part is also
taken without the zones' own shapes and without copies, to tell which of them a pop lies in. `return-line` is short, for
files that come slowly. `return` only flies forwards; `away` flies backwards from the same pines, with the same view; `forest` looks down on Pine Hollow from 60 m, at 10 and at 50 m/s. `nalati` goes from the start in the village over the
border to Nalati. `trees-leave` (`--size 1476x830`) flies backwards from Pine Hollow's trees, 250 to 1,250 m, and from
Driftwood's palms, 900 to 3,000 m, to show at what distance trees go. `look-around` stands where four heavy zones meet, at two corners of the ten-zone world, and turns: a circle at 30 degrees a second and back, then 20 degrees to and fro within a second. `half-turn` turns round at once at three such corners and then stands still. Give both `--delivery 2000 --unpack 300`, or what was given away is back at once.
A film also looks for holes, and says "no hole" only if one made on purpose showed up.
It also names slits and pinholes thinner than a pixel, which only tint the picture; the page shows them as fine lines or dots.
`film-look` also counts pieces that float: small dark islands in front of the sky that touch nothing and stay longer
than a tenth of a second. It looks only above the horizon and only before a bright, bluish or white sky; with less than
5% of that in the picture it says that nobody checked. `flight film-floats <new> <old>` lists
those that an older film of the same flight does not show on the same path: towers and drones stand in the sky, too. A piece in front of land, or under 4 pixels of the half picture, is missed. Then the card is free. `flight film-look <folder>` searches those parts for pops without a browser and
deletes the pictures (`--keep` doesn't): 313 pictures took 98 s on a busy Mac. It doesn't fly anything again, so it can't
tell the cause of a pop; compare with a film of the build before, over the same path.

**Colours beside an older film.** `flight film-beside <new> <old>` holds every picture against the same moment of the
older film and finds places whose mean colour over 32 pixels of the half picture is 8 of 255 or more off in two pictures
one after another or more. The search for jumps can't see a look that comes on slowly or is always wrong: release 29's
first page drew Driftwood's volcano hazier than 28 from 11 s on, and no picture had a step. Until 23 December 2026 a
place had to last half a second, and a cliff 39 of 255 too dark, which a turn swept past in 5 pictures, went unseen.
Run it before `film-look`, which deletes the pictures. A part that only one film has fails.
What it finds isn't always a fault: a fir that has its full shape earlier hides more sky, and that counts as another
colour too. So look at each place. It says nothing of parts where both films are wrong alike, nor of what a turn shows in one
picture only.

**The list of jumps.** `ten-zones` passes every zone of the ten-zone world (seed 81), two at a time, at 10 m/s at eye
height and at 60 m/s at 60 m, each time after 8 s low and fast. Film it with `--size 2992x1504`, search it, and
`flight film-list <folder>` holds its jumps against `lists/ten-zones.json` and fails for each new one. `--save` makes
them the list for later releases. A jump is over 24 pixels of the screen and over 25 of 255.

- Lamp posts that pass count as jumps too, but in both lists alike.
- Pictures of which over a tenth changed at once aren't judged, and that fails.
- Builds that count their own jumps (`jump_*` in `results().stream`) have them named beside each. Any count above zero
  fails `film-look` and `pops`, unless `--jumps-ok`.

**What it can't see:** changes smaller than a patch can show at 1152 x 745 (`--size` makes it
larger); detail that comes late for want of processor time, or because
a shader was still being compiled; many small steps in a row at one place, which
it counts as unsteady and not as pops; and a thin thing that changes right among others that sweep
past close by.

**Room.** Every flight fails when the engine leaves something out because a list is full: `run`,
`series`, `pops` and `twin` all read `results(true).stream.lists_full`, which only goes up, and
`left_out`. A page that doesn't count them can't pass. `pops` also tells how many groups of
triangles came on late, and by how many pixels the worst was off if the page has `late_px`.

## No windows

Everything runs in headless Chrome. `--headed`, and the Simulator in `phone`, refuse to start
without `--jake-agreed`: the word of this Mac's owner for that very run. Only the 120 FPS test needs
a window. Headless can't tell how frames reach a screen, and Chrome draws 60 a second there.

## Does detail keep still?

```sh
node flight.ts ride 'http://127.0.0.1:8200/?world=81-four' 'http://127.0.0.1:8200/?world=81'
```

`ride` is the fixed test for the steering of detail. It opens each page as anybody gets it, with a
picture of 2992 x 1504, and flies `by-hand` in real time: at eye height, 60 m and 400 m, each at 10,
50 and 200 m/s and then 5 s at rest. It notes detail at every frame and passes only if

- neither land nor models fall below half detail,
- when detail comes back, the error of what is drawn goes down by at most 0.8 px a second (it is 1.7 px / detail; one
  step of detail, 0.05 px, is allowed on top),
- once back, it doesn't fall by over 3 points again within 10 s, unless the camera got 200 m away,
- neither gets coarser while the camera is at rest (from 2 s after it stops); it may come back,
- and nothing is left out because a list is full.

A table names what holds detail down in each part of the way: page slots, nodes, clusters in view or the triangle
list. Only these make shapes coarser. Frames that take too long make the picture smaller, which has its own table.

The largest share that changes in a second is told and not judged. The ride can't see how
long one group slides. By the streamer's code that follows distance, over the last quarter of the group's reach: at least
0.8 s when detail comes back at 0.8 px a second. Only a group that arrives late slides in 0.4 s (`Config::ease_s`), so make
the film twice: `film --scenario return`, and the same with `--delivery 40`, where groups do come late.

`ride.md` has the verdict and a table for each leg, `detail.svg` the graph, `--movie` a film. Load on
the Mac makes `ms` give way sooner, so compare builds at a like load, or add `&ms=0`.

`swaps` shows what a change of detail looks like. The camera stands still, and only the point that
detail is picked from (`testMode({detailFrom})`) moves past it. Two pictures after each other then
differ by detail alone. It lists the strongest changes with their pictures and how far away they
are, and films each view.

## Hiding, and even light

`flight twin <url> --scenario jumps,house-corner,woods` flies each path four times in fixed steps:
once to load it, then with the skipping of hidden things, without it (`testMode({showHidden: true})`),
and with it again. It lists every picture where the flight without hiding differs from both flights
with it, by 12 of 255 or more in a pixel. The control is how far these two differ from each other:
pieces that arrive in another picture show up there and say nothing about hiding. `bridge` needs
`?world=81-four`. A planted fault (`--fault "0.4915:{hide:2}" --fault "0.5085:{}"` on `jumps`) goes
into both flights with hiding, and must be found in picture 30.

`flight light <url> --scenario sky-10,sky-50,sky-200,sky-stop,sky-jump` takes the mean brightness
of each picture and tells the greatest change in one picture, how long the change takes, and how
much goes one way and back again. Use `--moving` too: with `still` the engine doesn't wait 0.3 s.

`flight pops ... --edges` looks at the edge of the picture only, where the glow of a lamp could go
out at once; use `bloom=1` with `lamps-out` and `moon-out`.

## Scenarios

`scenarios/*.json`, written by `node src/make-scenarios.ts`: `long-flight` (469 s a lap),
`corner-dive` (65 s), `diagonal` (197 s), `reversals` (155 s), `dive-16km` and `skim-dive`. They
keep to the contract's camera speed. The pop finder has short ones: `approach`, `road`, `fly-by`,
`high-dive`, `climb` and `turn`. Any other file of the same shape works: `--scenario my.json`;
`film` and `ride` then read its parts from `my.legs.json` beside it.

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

A page that also has `results()` with a `series` (as [web/README.md](../../web/README.md)
describes) gets its misses explained. One entry a frame, all lists equally long, times from the
worker's `performance.now()` moved to the page's time origin:

```ts
interface Diary {
  number: number[];      // the number painted in that frame
  raf_ms: number[];      // the time Chrome gave to requestAnimationFrame
  start_ms: number[];    // when our code really began
  submit_ms?: number[];  // when the frame was handed to the graphics card
  done_ms?: number[];    // when the card's "work done" came back; 0 if it never did
  cpu_ms?: number[]; gpu_ms?: number[];
  flags?: number[];      // 16: not drawn, the card was behind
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
- One canvas pixel is one physical pixel, unless `w` and `h` in the address fix the drawing
  size; then the picture is stretched over the whole window. `--fullscreen` asks for
  3456 x 2234, whatever the window. Below 3456 x 1964 a run is "smaller than planned" and can't
  pass. `play()` has to answer with the real size in `picture`.
- **Counter mode** (`testMode({counter: true})`): paint the number of the canvas frame in
  the picture's top left corner, after everything else. Count up by one for each frame
  sent, and paint the lowest 16 bits as 16 blocks in a row, each 16 x 16 CSS pixels
  (times `devicePixelRatio` in canvas pixels), lowest bit first: pure white for 1, pure
  black for 0. Nothing may cover those 256 x 16 CSS pixels, so hide or move any text
  there. macOS's screen compositor is then asked which numbers it showed. This is
  the only judge; without it frames can't pass or fail. `testpage/engine.js` shows how, in WGSL.
- **Holes mode** (`testMode({holes: true})`): clear the picture to pure magenta,
  `#ff00ff` in the finished picture, with no haze or tone mapping over it. Leave the
  sky out wherever the view ray points down and meets y = 0 inside the world. Then any
  magenta pixel is a hole. Nothing the engine draws may be exactly magenta.

## Does it load without hanging Chrome?

    node flight.ts load 'http://127.0.0.1:8200/?world=all' --wait
    node flight.ts load-prove

Chrome kills its graphics process, and the picture in every tab with it, when that process's main
thread doesn't get past one task for 25 s (on macOS). `load` opens the page five times, the first time
with an empty cache, and stays 5 s after each. A second small page in a window of its own asks the same
process something every 50 ms: an error scope (its main thread alone) and a tiny piece of work (the card
too). It fails if

- the page didn't come up each time, or gave an error or lost its card within those 5 s;
- the graphics process is another one than before;
- an answer took more than 1 s (a good build has stayed under 0.25 s);
- the watchdog wasn't on, or the probe itself fell silent for half a second.

It also prints how long each load took until ready, and **warns** above 20 s for the first and 10 s for a
reload. That doesn't fail yet. If the page has `engine2.results(true).phases`, a list of
`{ name, from_ms, to_ms }` in milliseconds since it was opened, the warning names them, longest first.

Headless Chrome runs **without** that watchdog: it is off in any process with `--headless` on its command
line, and `--gpu-watchdog-timeout-seconds` alone doesn't change that. `src/gpu-launcher.sh` takes the word
off the graphics process, and `load` looks for the watchdog's thread to be sure. `load-prove` shows that it
kills, and that a stall of known length is measured right.

**What it can't tell**: how a visitor's Chrome fares with other heavy tabs, or with a window.

### An ordinary Mac: bytes, time and memory

`load` also prints the numbers of the performance plan (docs/plans-jake/2026-12-22-opus-engine2-performance-PLAN.md)
with their goals: bytes downloaded, time until you fly, and **the memory of the whole page**, which is every
process of that Chrome, twice a second, less what it took before the page was opened. The goals don't fail
a build yet. One limit does: 6,500 MB at any time, what the page took on 2026-12-22 at 3456 x 2234.

    node flight.ts load <url> --flight bench       a minute of flight after the last load, then memory again
    node flight.ts load <url> --small              50 Mbit/s, page and graphics process 4 times slower
    node flight.ts load <url> --poor --times 1 --seconds 1800
                                                   4 Mbit/s, 2 s until the first byte, every 5th file 503
    node flight.ts weigh <url>                     what that memory consists of

- The slow line is a server of our own on this Mac in front of the real one (`src/line.ts`); nothing goes
  over the internet. A 503 comes once for a file, never for the page itself. `--line`, `--first`, `--busy`
  and `--slower` set each by itself.
- `--slower` stops the page's and the graphics process for part of every 4 ms. The card, and Apple's own
  shader compiler, which is another process, stay as fast as they are. `pools=small` belongs in the address.
- When the graphics process is silent for half a second, `load` takes a stack sample of it (`hang-1.txt`).
- `weigh` lists each thread's heap, WebAssembly and buffers, every buffer and texture made with WebGPU, and
  Chrome's own list. What the first number has and none of those has is the driver's.

**What it can't tell**: what a Mac with 16 GB does when memory runs out, since this one has plenty.

`web/benchmark.js` is the same minute inside the page, for a Mac without any tools; `scenarios/bench.json`
is the same path, and a test keeps the two alike.

## The card's line

Everything that uses the graphics card, not only this tool, asks `takeTurn(out/flight/running, undefined, kind)` in
`src/steps.ts` for a turn, again every second or two. `src/card.ts` decides, and there are two kinds:

- **picture**: comes out the same whatever runs beside it (films, stills, does it start). Up to three run side by side.
- **timing**: tells milliseconds, clocks, memory or late frames, or gives something a few seconds. It has the card alone.
  Who says nothing is a timing. `CARD_KIND=picture` or `timing` in the environment says it for a program that doesn't, and
  timing wins where the two differ.

There is one card, so there is one line. A copy of the repo has none of its own: `oneLine` leads `out/flight/running` of a worktree
to its main folder, and of a clone to its origin, as long as that is a folder on this computer. Any other place stays what it is.

Who goes first:

- In the order of asking inside a kind. After 20 s without asking one is out of the line.
- Pictures may join running pictures past a waiting timing, until that timing has been first in the line for 3 minutes.
- After a timing up to three pictures go, if any wait, before the next timing.
- A small number (3, 4, 6, 7) as the asking time is the chief's word: it goes before all others, of either kind.

For any command, with a time limit:

    node tools/flight/turn.ts picture --limit 300 -- node my-pictures.mjs old new
    node tools/flight/turn.ts timing --wait 45 -- bash my-prices.sh

A picture gets 300 s at most, because every timing waits until all running pictures have ended. `--long "why"` allows more, with
the chief's word only.

A tool started by that command directly (`exec` in a script) flies in its turn, because `FLIGHT_TURN` names the holder and
`takeTurn` looks for it. A timing refuses to fly in a picture's turn. Whatever the command started and stands in the line all the
same, behind a script or with an old copy of this code, waits for its own parent: after a few seconds `turn.ts` ends it, exit 70.

`out/flight/running` has the process number and command of a timing. While pictures run it says `1 keeps the place for pictures
side by side: ...`, and `running.pictures/` has one file for each, which the kernel keeps locked until that picture's process ends. Copies
of this code from before 27 December 2026 take the place when it isn't there or names a dead process. Process 1 never dies, so they
never come in beside a picture, whichever of the three is killed. The last picture removes it; if that one is killed, a
small process that waits for its lock does. If even that one is killed, the next new copy that asks does it, and an old one alone would
wait: then remove `running` by hand, once nothing draws. An old film with `--share` still pairs with
another old one, in `running.2`, and nobody new joins them. A program that only looks at the file jumps the line.

## Does a world of more different zones cost more?

    node tools/zonegen/kinds.ts --kinds 9,32,100     # makes the worlds, once; 600,1000 take about 17 GB
    node tools/zonegen/kinds.ts --set heavy          # 32 zones as heavy as the heaviest real one, 2 GB
    node flight.ts kinds <build folder or url> [--data ../../out/honest/kinds] [--set heavy] [--only 9,32]

The rule: "a fixed amount of memory / ram / disk whether its 9 32 100 or 1000". The same flight
over the same land, made of 9, 32, 100, 600 and 1,000 different zones. In every world a cell comes from
the same source, so only the number of kinds differs. Each world gets a fresh Chrome. Every rule is
a line of its own for every world:

| Line               | Fails when                                              |
|--------------------|---------------------------------------------------------|
| starts             | the page refuses the world, or isn't ready after 120 s; |
|                    | or the .tables are missing or of another build          |
| time until you fly | over 5% and 2 s more than with 9 kinds                  |
| memory             | the whole browser takes over 5% more than with 9 kinds, |
|                    | at rest or in flight (median of the last 30 s)          |
| graphics memory    | the graphics process at its highest, loading included,  |
|                    | takes over 5% more                                      |
| processor time a   | the drawing worker's middle frame of the last 30 s      |
| frame              | takes over 0.5 ms more: 32 kinds against 9, and more    |
|                    | kinds against 32; by the page's own clock               |
| draws a frame      | over 5% more, counted in the worker from outside        |
| free page slots    | over 5% fewer at the fewest, by the page's own report   |
| rows visited       | over 5% more for the zones that show something, by the  |
|                    | page's own report, or a page that doesn't say. A row    |
|                    | for each open file and each kind with plants is told    |
|                    | but not judged: those have their seats                  |
| seats              | more than 640 open files, 24 tables, 16 kinds with      |
|                    | plants, 96 with models or 24 with shaders; in every     |
|                    | world, the first too                                    |
| the picture        | over 5% fewer triangles or coarser detail, anything     |
|                    | left out, or errors of the card                         |
| disk               | over 1 GB is kept; below that it may differ from world  |
|                    | to world                                                |
| download until you | more came than the whole files, with their .tables, of  |
| fly                | the zones that the start needs; detail of a zone it     |
|                    | doesn't need; one that came twice; or over 5% more than |
|                    | in a smaller world                                      |
| download in all    | the same for the zones that the start and the way need, |
|                    | without the openings of others                          |
| openings of other  | over 6.5 MB of a zone that isn't needed, or over 400 MB |
| zones              | of all of them; or over 10% more with 1,000 kinds than  |
|                    | with 600, which both have more than may come            |

- **What is needed.** Every cell at most 2 from the player's in x and at most 2 in z, corners included: 5 x 5
  round the start, which is cell (0, 0), and round every cell that the flight passes through. A kind is needed
  if one such cell has it, and then its whole file may come, once. The usual way needs 80 cells.
- **Openings.** Of any other zone the front, the .tables and the coarse look (segments of tier 8 and above) may
  come, so that the land far away isn't empty. A request that begins behind them asks for detail, and fails;
  so does one that isn't broken off within 2 MB of their end.
- **Larger worlds.** `--cells 33,81 --only 32` flies the same 32 zones in 33 x 33 and in 81 x 81 cells, under the
  same rules. The world comes from `kinds.ts --kinds 32 --size 81`, and the way meets the same zones in both.
- **Two sets of zones.** The usual ones are 16 MB each. `--set heavy` flies 9 and 32 zones made from
  Nalati, each with as many materials (136), lamps (550), shaders (8) and words of plant maps (4.0
  million) as the most that a real zone has. What was added is listed and compiled, but no ground
  wears it. Their models (81) and textures (15) are Nalati's own: Brasscap has 3,523 models.
- **Shaders the page refuses** are told in the line of the picture, but not judged: what wears them is drawn
  with the shared look.
- **The .tables have to be of the page's build**, or the page works them out itself, which visitors
  never see. Give `kinds.ts --tables` the `tables` program that was built with the page.
- **A world that isn't there, isn't ready after 120 s or breaks off fails all its lines**, with the
  reason and with what had come and was kept by then.
- **The 9-kind world is flown twice.** A measure in which it differs from itself by over 5% can't be
  judged, and that isn't a pass.
- **The disk** is what the profile's folders hold for a page: its own files (OPFS), databases, the
  browser's cache and the service worker's; or `navigator.storage.estimate()` if that is more. What the
  page keeps and what the browser's cache keeps are told apart. The limit goes back to 250 MB as soon
  as the ten zones together are under 240 MB.
- **Our server forbids the browser to keep files.** GitHub Pages allows it for ten minutes, so the
  tool's line says the same, or the browser's cache would never show.
- **The download may depend on the way.** From 100 kinds on, another zone lies in each cell of it, so
  1,000 kinds are compared with 100. Fewer kinds repeat on the way and may take less.
- **Not counted:** what a page loads from another address than its own.

It can't tell whether the picture is right, only how much was drawn. `--only` is for trials.

    node flight.ts tours <url> --only 32 [--most 100]

asks whether the page gives back what it took. One Chrome opens the world of 9 kinds, then the one
asked for, looks at the home view, visits a zone of every kind (up to 100, spread evenly), comes home,
and does it all again. It fails if

- the whole browser takes over 5% more after the second tour than after the first,
- the disk ever holds over 1 GB, with both worlds on it, or
- the home view, half of it sky, differs after a tour: the worst of 24 x 24 patches may change by 4 of
  255 more than it does between two pictures of one visit.
