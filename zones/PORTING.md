# Porting a clean room to an Engine 2 zone

Written from the pilot, Sky Reach (`zones/sky-reach`). It says what to do, in order, what went wrong,
and what a tool should do so the next person doesn't have to. Read `docs/architecture.md` sections 4
and 8 first, and `packages/sdk/README.md`.

The idea in one line: **run the room's own world code in Node, unchanged, then translate the finished
three.js scene once, in one file.** Don't rewrite the room piece by piece.

## The parts of a zone

| File                    | What it does                                      |
|-------------------------|---------------------------------------------------|
| `room.json`             | Which room, which commit, what to keep and cut    |
| `source.json`           | The full commit and every file copied             |
| `src/room/`             | The room's own world code, copied by a tool       |
| `src/cuts/`             | Tiny stand-ins for the parts of the game left out |
| `src/build-room.ts`     | Builds the room and returns its scene             |
| `src/still-life.ts`     | Runs the room's loop with nobody home             |
| `src/motion.json`       | Every loop that was recorded from it              |
| `src/convert.ts`        | Room materials and meshes to the contract's       |
| `shaders/`              | The room's programs, rewritten in WGSL            |
| `zone.ts`               | Puts it together: movers, solids, lamps, light    |
| `viewer/`, `tools/`     | Pictures beside the room's, and the checks        |

`convert.ts` and `shaders/` are where the work is. `zone.ts` is 70 lines.

## The recipe

1. **Pin the room.** Write its commit into `room.json`. Start from the entry that builds the world
   (`docs/research/experiments/rooms-in-node` shows it for all eight rooms).
2. **Copy the world code** with `tools/import-room.ts`. It follows the imports from the entry, copies
   only what the world needs, and points cut modules (audio, quests, physics, people, particles) at
   the stand-ins. It changes four things only: `.ts` on imports, `type` on type-only imports,
   `constructor(private x)` written out, and the cuts.
3. **Prove the copy** before touching anything. `tools/room-manifest.ts` lists every mesh of the
   original (shape, place, a hash of its numbers) and `tools/compare-room.ts` compares. Do it now:
   once you slim or edit, this check can't find a copying mistake any more.
4. **Take the room's pictures.** `tools/shoot-room.ts` builds the room, hides the player and saves
   the views in `cameras.json`, with the room's clock for each in `times.json`. Clouds, movers and
   wind only line up if both sides use the same time. Pick 12 views: each gate, the middle, the air,
   from below, one towards the sun, one straight down, one indoors.
5. **List the programs.** `tools/programs.ts` and `tools/census.ts` print every shader program, how
   many triangles use it and which settings differ. Write shaders in that order.
6. **Write the converter and the shaders together,** the biggest first. A clean room usually has one
   "prop" program that hides six materials behind a number on each point (wood, stone, cloth, metal,
   lamp, leaf). Split the mesh by that number and give each kind its own short shader.
7. **Record the movement** with `tools/record-motion.ts`. It runs the room's loop for six minutes of
   room time (about 11 s of CPU), finds each object's period, and keeps as few poses as stay within
   1 to 3 cm. `record-motion.ts check` runs it all again and compares 400 times in each first round.
8. **Take the solids from the room's own physics.** The stand-in for its physics keeps every shape
   the room registers. They become hidden meshes, one for each surface and one for each moving deck.
9. **Match the colour,** then slim, then write the travel version. In that order: colour hides
   behind geometry changes, and the travel version changes everything.
10. **Check:** `wshard check`, `compare-room` with `SKY_REACH_SLIM=0`, `record-motion check`, and all
    12 pictures by eye, at full size.

## How long it took

One Opus 5.6 agent, from the timestamps of its own log on 22 December 2026. The Mac was shared, with
a load between 14 and 160, so builds that take 20 to 35 s alone sometimes took three minutes.

| Part                                      | Minutes |
|-------------------------------------------|--------:|
| Reading the contract, research and room   |       2 |
| Import tool, copy, proof that it matches  |       4 |
| Finding what is over-dense                |       5 |
| Room pictures                             |       5 |
| Reading the programs, first 19 shaders    |      13 |
| Viewer, first WebGPU pictures             |      14 |
| Matching colours                          |       8 |
| Movers: recorder, bugs, check             |       6 |

The importer, recorder, viewer, picture tools and checks are done now, and only their names say Sky
Reach. A second room pays mostly for shaders and colour.

## Traps

**Getting the room to run**

- Node strips types but doesn't rewrite code: parameter properties and imports without `.ts` fail.
- Things the *game* places aren't in the world builder. In Sky Reach that was quest props, particles
  and festival lights. List what is missing from the pictures, not from the code.
- The room at time 0 isn't the room you see. Objects settle, hide and appear in the first seconds.
  Run its loop first, then read the scene. 31 objects had moved and 25 had changed visibility.
- Quests lock things. Choose a state on purpose ("everything open, nothing running") and write it
  down. It makes a few pictures differ from the room's for a good reason.

**Movers**

- A short shift always looks like a repeat. The first period finder gave kites a 0.5 s loop. Start
  the search only after the thing has once been far from where it began.
- Judge loops with fixed limits (10 cm, 2 degrees). A limit based on the loop's own error let a kite
  that was 2.1 m off pass.
- Round quaternions and they stop being whole: normalise each key.
- A mover can't change size. A rope that stretches has to be frozen or made of sliding parts.
- Objects are found by their place in the scene, so record again after any change in what is built.
  The travel version needs its own recording.

**Light and colour**

- three.js r155+ and most rooms leave out 1/pi in different places. Fix it once, in `zone.ts`: a room
  whose shaders multiply colour by light directly needs its sun and ambient times pi.
- Rooms grade the picture at the end; the engine has its own tone curve. Fit one curve on 1,500 or
  so pixels of the *same* view from both sides. A curve for each channel turned the sky yellow
  and the rock red. One curve on the brightest channel, which keeps the hue, was right (error 5.1 of
  255, from 8.1).
- Pass real `Color` objects. An array for a colour was silently read as white.

**Shaders**

- Point data costs more than triangles. Four extra numbers on every point were 151 MB of the pack.
  If a number only feeds a fixed colour, work the colour out in the converter and drop the number.
  Sky Reach went from 688 to 565 MB that way.
- Past 240 m the engine draws the *point colour*, not your shader. Make `color` the look from afar.
- A material with `fog: false` gets no fog from afar either. Use it only for things that glow.
- A shader may move a point 2 m. Anything bigger has to be a mover or a gentler movement.
- 600 steps is the limit for one shader (1,200 for one ground shader). Count as you write.
- The room's noise isn't the engine's. The pattern differs; match its size and contrast instead.

**Slimming**

- Ask which *code* makes the triangles, not which mesh: scenery is merged, so meshes tell you nothing.
  `tools/density.ts` charges every part to the line that asked for it.
- The waste was in small round things: 9-sided stems 2 cm thick. Fix it in the two or three helper
  functions that every prop uses (`src/slim.ts` answers "how many sides for this radius?").
- Most parts are under 50 cm. Those are what to thin out, not the land.

**Working on this Mac**

- The command guard reads `${...}` and `Set<string>()` inside a heredoc as shell and blocks it. Write
  scripts to a file, then run the file.
- Keep test builds quick: a tenth of the grass (`SKY_REACH_GRASS=0.1`) and `--no-cook`.

## What a tool should do instead of a person

Most wanted first.

1. **Room pictures and side-by-sides** as `wshard compare <zone>`: build the room, hide the player,
   same cameras, same clock, both pictures in one file. Now copied into each zone.
2. **The motion recorder** in the SDK: `zone.record(scene, step)`. Nothing in it knows Sky Reach.
3. **The importer and the "is it still the room?" check** in the SDK, driven by `room.json`.
4. **A colour fit**: given two sets of pictures, print the curve. And a grade for each zone in the
   contract, so it isn't repeated in all of a zone's shaders.
5. **A first draft of each shader**: `packages/shader` can turn GLSL into WGSL. A person still
   merges look-alikes and chooses what to bake.
6. **A point-data report** at build time: for each material, megabytes of extra data and whether the
   shader's result could be baked.
7. **Finding repeats in merged scenery.** In Sky Reach 22% of prop triangles are exact copies that
   the room merged. A build step could turn them back into copies by itself.
8. **A shader step counter** in `wshard build`, with the limit beside it.
9. **A road finder** for travel versions. `road-map.ts` draws what blocks the way at road height and
   `road-find.ts` finds a line through it. Both only need a scene and a height.

## The travel version

It is a setting in the same code (`zone.travel`), never a copy. In Sky Reach it is `src/travel.ts`
(where the roads run, what steps aside, what is thinned out) and `src/sky-roads.ts` (what the roads
are built of). The room's own code asks `travel.on` in a few marked places.

1. Draw the map at road height (`tools/road-map.ts`), then find lines (`tools/road-find.ts`). Trees
   don't count as obstacles: reserve the road before the green grows and none will stand on it.
2. Bend the road round what people built. Where a gate island has no room, the things on it step to
   the side by one rule, so they keep their order and nobody places them again by hand.
3. Small bridges that would cut across a road at its height are left out: the road replaces them.
4. Record the movement again, build with `--variant travel`, run `wshard check --variant travel`.
5. Look from each gate and from the air. One glance has to say where to go.
