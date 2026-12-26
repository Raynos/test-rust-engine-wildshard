# Nine playable characters: the spirit and the eight heroes

> Written by: Claude, 2026-12-22. Research only. Covers bodies, clips, looks and
> the shapeshift. Movement rules and collision are another report's job.
> Attacks, enemies and quests are left out on purpose.

**How to read the numbers.** "Measured" means I ran the room and counted the live
meshes, or decoded the file. "Read" means it is in the source. "Estimate" means
it is my judgement and nothing has tested it.

**Short names for paths**

- `T/` is `wildshard/shard-showcase/src/scripts/mmo-trailer/`
- `J/` is `wildshard/shard-showcase/project/journal/`
- `pine/`, `cratefall/`, `dunes/`, `brasscap/`, `sky/`, `driftwood/`, `nalati/`
  and `mossgate/` are the clean rooms in `/Users/raynos/projects/game-demos/`
  (`cratefall/` is `showcase-zone-clean-room`, `dunes/` is `signal-dunes-...`)

## The short version

1. **All eight heroes are already true skinned meshes.** Each is one main body on
   one skeleton of 19 to 66 bones. None is a pile of loose parts. One export
   format can hold all of them.
2. **None of them has ordinary animation clips to copy.** Their games work out
   most poses in code each frame. The exporter must run each game's own animator
   and record the bones.
3. **The spirit is the least ready.** It has about 530,000 triangles, is drawn in
   many see-through passes, and has only a walk, a simple crowd run and some
   standing acts. It has no jump, climb, swim or board motion.
4. **The finished film does not show what the brief describes.** It has no tall
   wall, no limb-by-limb change, no sparks at the change and no slowed time.
   Those are in an older shot, `border-1`, which was cut. The film's change is
   simpler and much better for us: a wipe from the feet up, 0.8 s long.
5. **A very good hoverboard already exists**, in Sky Reach. So does the trick
   that lets one set of riding motions fit all nine bodies.
6. **Start with Rook from Cratefall**, then the spirit wearing Rook's motions.
   The two horse riders and the spirit's look are the hardest.

## 1. The spirit

*(The spirit waking, running, and in the crowd: the picture showed an original and isn't in this repo any more.)*

*From the finished film: about 16 s, 39 s and 82 s.*

### What is in the file

`T/hub/modules/spirit/spirit.bin` is 14.3 MB zipped and 43.9 MB unzipped
(measured). It was built offline by `make/spirit.py` from MakeHuman bodies, whose
licence the project records as CC0. The layout, as `figure.js` reads it:

1. gzip around everything;
2. a 4-byte header length, then a JSON header: names, bones, sizes, offsets;
3. plain arrays, one after another. Each is stored as differences between
   neighbours, with the high and low bytes kept apart so it zips better.

Positions are 16-bit, normals 8-bit, and each vertex has four bones and four
weights, 8 bits each. Four more bytes per vertex feed the look: which part it is,
how thin the body is there, how far it is from the heart, and head or cloth-edge
weight.

There are **13 people** in the file. "You" is the hero. The other twelve are for
the crowd. All share one **53-bone** skeleton: 23 body bones and 30 finger bones.

| Part of "you" | Triangles | Note |
|---|---|---|
| Skin | 333,332 | also under the clothes |
| Clothes | 109,504 | shirt and trousers |
| Hair | 81,600 | 3,400 strands, 12 pieces each |
| Eyes and brows | about 5,000 | |
| **Total** | **about 530,000** | before drawing it several times |

"You" is 1.70 m tall and takes 12.1 MB unzipped. A crowd person has about
115,000 to 135,000 triangles and takes 2.6 to 2.8 MB.

### How the look is made

The recipe is `recipe.glsl`, with its numbers in `recipe.json`:

- **First take light away.** The body lays a deep blue over what is behind it,
  56% to 97% solid. That is why it reads against a bright sky.
- **Then add its own light.** Blue at the hands and feet, then rose, then amber,
  with gold at the heart. The colour comes from distance to the heart.
- **Then the edges.** A pale rim, a sun rim, and thin moving threads that run out
  from the heart. The face is nearly solid, so you can read it.
- **A travelling front** can form or dissolve the body, outward from the heart.

### What we cannot use in real time

- **The mesh.** It is roughly 20 times too heavy.
- **The draw order.** Trunk, clothes and arms are each drawn twice, back to
  front, plus eyes, brows and hair: ten or more draws for one person.
- **The hair.** 3,400 see-through strands.
- **The springs.** `motion.js` works them out over the whole shot in advance, so
  they know the future. Live play needs an ordinary step-by-step spring.
- **The face.** Seven face shapes are blended on the CPU, over a huge mesh.
- **The poses.** `T/hub/modules/people/body.js` is JavaScript, on the CPU.

### Which motions exist

| Motion | Is it there? | Where |
|---|---|---|
| Idle | Partly | stands and breathes; no game loop |
| Walk | Yes, 1.9 m/s | `spirit/acts/walk-in.js` |
| Run | Partly | simple crowd run, `people/villagers.js` |
| Close-up run | Borrowed | `runner/` copies the zone hero's joints |
| Get up | Yes | `spirit/acts/waking.js` |
| Talk, wave, laugh | Yes | `spirit/crowd.js` |
| Jump, double jump | **No** | |
| Fall, land, stop, turn | **No** | |
| Climb, swim, board | **No** | |

The close-up run is the useful surprise. In the film, the spirit is posed by
putting its joints where the hero's joints were (`T/world/bodies.mjs`,
`T/hub/modules/runner/index.js`). So **moving a hero's motion onto the spirit has
already been done once and looks right on film.** That is how to fill the gaps.

### What to build

- A new body of 25,000 to 30,000 triangles (estimate). Delete the skin hidden
  under the clothes, and simplify the rest.
- Hair as 150 to 250 flat cards with three spring bones (estimate).
- **Two draws**: one that writes only depth, then one with the light. That gives
  the see-through look with nothing showing through itself. The recipe's heart
  colours, rim and dark layer all carry over. The threads become one scrolling
  noise texture.
- Far away: one solid draw with the same colours and no blending.
- Keep blink and smile as an option for the close-up only.

## 2. The eight heroes

*(The eight heroes: the picture showed an original and isn't in this repo any more.)*

*From the running rooms. Top: Pine Hollow, Cratefall, Signal Dunes, Brasscap.
Bottom: Sky Reach, Driftwood (under its manta, so hidden), Nalati, Mossgate.*

"Code" means the mesh is built by code when the game loads. Triangles and bones
are measured, for the main body only. Extras are in the third table.

| Hero | Made by | Triangles | Bones | Vertices on 2+ bones |
|---|---|---|---|---|
| Pine Hollow hunter | Code | 7,830 | 44 | 28% |
| Cratefall, Rook | GLB | 52,082 | 63 | 13% |
| Dunes courier | Code | 46,084 | 37 | 32% |
| Brasscap drifter | Code | 5,031 | 27 | 9% |
| Sky Reach windrider | Code | 94,748 | 32 | 25% |
| Driftwood castaway | Code | 3,398 | 19 | 11% |
| Nalati rider | GLB | 27,914 | 66 | 31% |
| Mossgate lamplighter | Code | 14,960 | 21 | 10% |

All are true skinned meshes. The low figures in the last column mean most of the
body moves stiffly with one bone and only the joints bend. That is fine, and
cheap. Neither GLB holds any clips.

| Hero | Height | Run | Sprint | Double jump |
|---|---|---|---|---|
| Pine Hollow | 1.81 m | 5.4 | 7.6 | No |
| Cratefall | 1.80 m | 6.6 | 9.8 | Yes |
| Dunes | 1.82 m | 6.4 | 9.4 | No |
| Brasscap | 1.94 m, hat | 5.4 | 7.9 | No |
| Sky Reach | 1.82 m | 6.3 | 8.8 | Yes |
| Driftwood | 1.88 m, hair | 6.5 | 9.5 | Yes |
| Nalati | 2.03 m, feather | 5.9 | 7.8 | No |
| Mossgate | 1.79 m, hat | 5.7 | 7.9 | No |

Speeds are m/s, read from each game's player file. Heights are measured in the
rest pose, to the top of whatever is on the head, so hats and hair count.

| Hero | Cloth and extras | Mount or vehicle |
|---|---|---|
| Pine Hollow | Cloak on the CPU, 1,664 tris | Horse, elk, ram |
| Cratefall | Scarf ribbon, 672 tris | Horse; hoverboard |
| Dunes | Cloak, two scarves, straps | The "singer" |
| Brasscap | Coat tails, scarf: bones | Horse, 2,308 tris |
| Sky Reach | Scarf 3 bones, cape 2 | Hoverboard, skiff |
| Driftwood | Tail bone; drawn-on face | Manta, boat |
| Nalati | Braid and skirt: bones | Horse, 13,747 tris |
| Mossgate | Cape, hat; ink outline | Boar, 2,660 tris |

**How they move.** All eight work out their poses in code: stride from ground
speed, then lean, breathing and springs. Several also plant the feet by inverse
kinematics (solving the leg from the foot). The main files are:

- `pine/src/chars/motion.ts`, `cratefall/src/entities/humanoid/anim.ts`
- `dunes/src/entities/humanoidAnim.ts`, `brasscap/src/chars/humanAnim.ts`
- `sky/src/entities/humanoid.ts`, `driftwood/src/render/models/humanoid.ts`
- `nalati/src/actors/animator.ts`, `mossgate/src/art/human.ts`

Dunes, Brasscap, Nalati and Mossgate also have short key-pose clips written in
code. Nalati's horse is the exception: its walk, trot, canter and gallop are
already data, 32 samples a stride (`nalati/public/horse/gallop.json`).

**Mount speeds (m/s, read).** Brasscap's horse gallops at 13, Nalati's at 14.8.
Mossgate's boar trots at 12.5 and charges at 16.5. The singer cruises at 16 and
surges at 24.

**The hidden cost is the surface, not the bones.** The six code-built heroes have
almost no picture textures. Their shaders paint leather, cloth and ink from code
and a few numbers per vertex. The exporter must bake that into vertex colours or
a texture, and each zone's style (painted, inked, realistic) needs a matching
look in the new engine.

## 3. One export for all nine

### The recommendation

One binary file per character, holding:

1. **Mesh** in four levels of detail, four bone weights a vertex.
2. **Skeleton**, at most 72 bones, plus a table naming the 17 joints every body
   shares: hips, spine, chest, neck, head, upper arms, forearms, hands, thighs,
   shins and feet. Mossgate has no hand or foot bones, so its exporter must add
   them.
3. **Clips**, as each bone's own rotation, plus the movement of the hips.
4. **Crowd clips**: the same motion as finished bone matrices, for a simplified
   24-bone skeleton.
5. **Look**: which shared shader, plus its numbers and textures.
6. **Extras as data**: spring bones, attachment points, foot sizes, which mount.

This is a bone-matrix texture for the crowd, but **not** for the close-up body.

- **Far bodies** read finished matrices straight from GPU memory. The CPU sends
  one 64-byte record each: place, facing, clip, time, tint.
- **Near bodies** are posed in Rust each frame. That allows smooth blends, feet
  on slopes, leaning, looking and swinging cloth. Baked matrices cannot do these.

In WebGPU the crowd data can be a storage buffer. A texture was the way to do it
in WebGL and should gain us nothing here.

### Turning code animation into clips

The exporter runs offline. It may use JavaScript; the client never does.

1. Open the room in a headless browser. The trailer's recorder already does this
   for all eight (`T/layers/record.mjs`).
2. Drive the game's **own** animator with a fixed input, such as "7.6 m/s,
   straight, flat ground", at a fixed time step.
3. Wait for springs to settle, about 2 s.
4. Read every bone, relative to the character's feet.
5. For strides, record by **stride phase**, not by time: 32 samples a stride.
   Average a few strides and join the ends so the loop is clean.
6. For one-off moves (jump, land, mount), record at 30 a second.
7. Save the stride length and when each foot is down. The client sets playback
   speed from ground speed, so feet do not slide.
8. Remove lean, look and foot-on-slope from the recording. Rust adds them live.
9. Cloth that is simulated becomes 2 to 6 spring bones. Far bodies get it baked.

I tried the risky step: I recorded 90 frames of every bone of all eight heroes
and the skinned mounts this way, and it worked. That also gave a check on 30
samples a second, by dropping every other frame and filling the gap with a
straight line:

| Body, in motion | 99% of samples within | Worst |
|---|---|---|
| Sky Reach, 6.5 m/s | 2.4 cm | 4.0 cm |
| Pine Hollow, 7.6 m/s | 3.8 cm | 8.3 cm |
| Nalati's horse, 14.8 m/s | 12.7 cm | 17.7 cm |

So 30 a second is a little loose for a sprinting person and **too coarse for a
galloping horse**. That is why strides use 32 samples each: roughly 50 to 70 a
second at those speeds (estimate).

### Budgets (all estimates)

For 200 characters on screen:

| Level | Distance | Bodies | Triangles each | Total |
|---|---|---|---|---|
| Close-up | to 6 m | 4 | 30,000 | 120,000 |
| Near | to 20 m | 20 | 8,000 | 160,000 |
| Middle | to 60 m | 60 | 2,000 | 120,000 |
| Far | beyond | 116 | 400 | 46,400 |
| **Sum** | | **200** | | **about 446,000** |

Shadows use one level lower and add about 100,000. The counts must be **hard
caps**: if 50 people crowd round you, only the nearest four get the full body.
A rider and horse count as one body, sharing its budget.

| Per character | Size |
|---|---|
| All four meshes, 28 bytes a vertex | about 0.8 MB |
| Clips, 64 bones, about 600 samples | about 0.3 MB |
| Crowd matrices, 24 bones | about 0.35 MB |
| Two 1024 textures, compressed, with mips | about 2.8 MB |
| **In memory** | **about 4.3 MB** |
| **Download** | **1 to 2 MB** |

- All nine in memory: about 38 MB, before mounts.
- The two far levels and crowd matrices of all nine: about 4 MB. **Keep these
  loaded always**, so any stranger can change into anything without a wait.
- Sent to the GPU each frame: about 75 KB of near bones and 13 KB of records.
- Time target: 2 ms of the 8.3 ms frame for all characters. Nobody has tested
  this on the phone.

To fit, Sky Reach must drop from 95,000 to 30,000 triangles, Rook from 52,000
and the courier from 46,000. The other five heroes are already under.

### Which movement clips each body needs

**H** = that game already has it, so record it. **P** = only part of it exists.
**N** = new, moved over from another hero. **-** = not needed.

| Clip | Spi | Pin | Cra | Dun | Bra | Sky | Dri | Nal | Mos |
|---|---|---|---|---|---|---|---|---|---|
| Idle | P | H | H | H | H | H | H | H | H |
| Walk, run, sprint | P | H | H | H | H | H | H | H | H |
| Jump, fall, land | N | H | H | H | H | H | H | H | H |
| Double jump | N | N | H | N | N | H | H | N | N |
| Climb a wall | N | N | H | N | N | N | N | P | N |
| Over a ledge | N | H | N | P | N | N | N | P | N |
| Ladder | N | N | H | N | H | N | N | N | N |
| Swim | N | H | N | N | N | N | H | H | H |
| Dive under water | - | - | - | - | - | - | H | - | - |
| Zipline or hang | - | H | H | - | H | - | H | - | H |
| Grapple | - | - | H | H | - | - | H | - | - |
| Glide or skydive | - | - | - | - | - | H | H | - | H |
| Sand slide | - | - | - | H | - | - | - | - | - |
| Hoverboard set | N | N | H | N | N | H | N | N | N |
| Ride the mount | - | H | H | H | H | - | H | H | H |
| Boat or skiff | - | P | - | - | - | H | H | - | - |

Notes on the table:

- Nalati's wall climb is a stand-in by its own account: arms up, legs hanging
  (`nalati/src/play/climbing.ts`).
- Pine Hollow only vaults logs and low walls. Dunes only pulls over a lip at the
  end of a grapple. Pine Hollow's boat entry is a paddling pose.
- Mossgate's second jump press opens a thistledown glider, if you carry one. It
  is not a double jump, so the movement rules must decide which wins.
- **Three donors cover nearly every gap:** Rook (climb, ladder, zipline, double
  jump), Pine Hollow (vault) and Driftwood (swim).
- Do the move offline, in the exporter, using the shared joint table. Then the
  client just plays each body's own clips.

## 4. The shapeshift

### What the finished film shows

There are four crossings, from 35 s to 61 s. The code is `T/world/` and
`T/hub/modules/world/` (`wipe.js`, `layers.js`, `border.js`). The history is in
`J/2026-12-19-mmo-four-crossings.md`.

*(Spirit to hunter: the picture showed an original and isn't in this repo any more.)*

*Film frames 1169, 1172, 1175, 1177, 1180, 1183, at 30 a second.*

**The border is a line, not a wall.** A thin cyan-white line of light runs along
the yellow line in the middle of the road. A faint, clear sheet stands on it. As
the runner crosses, the line flares and the brightness runs away along it.

**The body changes from the ground up.** At any height there is only ever one
body. That is the whole trick, and it is a few lines in `wipe.js`. Counting
frames from the change:

| Frame | What happens |
|---|---|
| -9 to -5 | The old hero fades to a white-lilac shape of light |
| -4 to -1 | The spirit replaces it, feet first, 0.55 m a frame |
| 0 to 4 | Only the spirit, still running |
| 5 to 8 | The new hero, as a shape of light, rises 0.6 m a frame |
| 8 to 15 | The new hero's own colours rise, boots first |

That is 24 frames, or **0.8 s**. Coming from the village you are the spirit
already, so only the second half plays: 10 frames, a third of a second.

*(Courier to Brasscap rider, and Nalati rider to Mossgate: the picture showed an original and isn't in this repo any more.)*

**Mounts use the same wipe.** Going into Brasscap, the horse's legs rise first
and the spirit is lifted about 0.7 m into the saddle as the horse forms under it.
Leaving Nalati, the horse vanishes from the hooves up and the spirit runs on.
At Sky Reach's edge the board disappears first, then the hero.

Dust puffs behind the runner. I saw no burst of sparks at the change. The clock
does not slow.

### The older version, which has the wall

*(The unused wall version: the picture showed an original and isn't in this repo any more.)*

*From `shard-showcase/tmp/mmo-trailer/mt2/border-1.mp4`. Not in the film.*

This matches the brief, and the journal for it is `J/2026-12-18-mmo-mt2.md`:

- a teal curtain 15 m high;
- the change goes limb by limb over about 26 frames: hands, arms, chest, head,
  hood, cloak, thighs, shins, toes, with up to 60 sparks a limb;
- the spirit becomes the hunter's shape **in light**, then turns real as it
  passes through the wall;
- the clock drops to a fifth of normal speed at the touch, then comes back.

It was replaced by the four road crossings.

### The real-time version

**Which body you are is worked out from where you are.** Every client has the
same map and already receives the position of every player near it. So:

- `body = body of the zone at this position`. Village and road give the spirit.
- When that answer changes for a player, start a 0.8 s local timer for them.
- Finish one change before starting another, and ignore moves of less than 1 m
  back over the line. That stops flicker when someone stands on it.
- Someone who logs in later just sees the right body. There is nothing to miss.

No message is needed. Two clients may start the change a few hundredths of a
second apart, and nobody will notice. The server uses the same rule for speed and
size. What **does** have to travel is already movement state: on foot, on the
board, on a mount, climbing and so on.

**Drawing it:**

1. Both bodies play the same stride phase, so the legs match at the join.
2. Two numbers per body say between which heights it is visible. The shader drops
   the rest. Use a separate shader version for this, only while changing, since
   dropping pixels can slow phone GPUs.
3. One "shape of light" look works for every hero: blue at the feet, lilac above,
   gold at the heart, bright edges.
4. The line on the road is one flat strip plus one faint standing sheet. Its
   flare is a single number: distance from the last crossing point.
5. Sparks are optional: about 60 GPU particles at the wipe height (estimate).
6. Far away, skip the wipe and do a quick flash of light between bodies.

**Cost (estimate):** one extra body for 0.8 s. Cap it at eight full changes at
once. The rest use the flash.

**Slowed time cannot be shared** in a multiplayer world. If wanted, fake it for
your own view only: a small camera push and a sound. Never slow the movement.

**At board speed the change covers ground.** At 24 m/s, 0.8 s is 19 m. That is
fine; it ends well inside the zone.

### Two choices for Jake

- **Line or wall?** I recommend the film's line and wipe, since the README says
  "exactly like the trailer". The old wall could return later as a landmark.
- **Where is the line?** In the film it is the middle of the road, so you are the
  spirit for a moment only. The rule here says the whole road is spirit country.
  That puts a line at **each zone's edge**, and the change happens in two halves
  with the road between. That gap is 62.5 m wide
  (`J/2026-12-19-mmo-alpha-road.md`): about 8 s at a run, under 3 s on a board.

## 5. The hoverboard

*(Sky Reach's hero catching the board in the film: the picture showed an original and isn't in this repo any more.)*

*About 51 s: falls, catches the board, rides.*

### What we can borrow

| Board | Size | Speed (m/s) | Verdict |
|---|---|---|---|
| Sky Reach | 18,898 tris, 1.85 m | 14.5, boost 24 | **Use this** |
| Cratefall | 2,912 tris, 1.3 m, GLB | 13, up to 19 | Backup, far version |
| `lap/page/skimmer.js` | - | - | Not a board: a manta ray |

Sky Reach's is the one in the film. The code is in `sky/src/entities/board/`
(deck, keel, fins, stance), with the handling in `sky/src/player/`. It has four
hull shapes and a spinning turbine. It needs cutting to about 3,000 triangles
(estimate).

### The riding motions

| Motion | How | Source |
|---|---|---|
| Mount | Hop and twist, 0.3 s; board forms in light | Sky Reach |
| Catch | Land on it out of a fall | Sky Reach |
| Ride | One sideways pose, knees bent, small bob | Sky Reach |
| Go faster | Blend to a lower crouch | Sky Reach |
| Lean left, right | Blend two poses by turn rate | Sky Reach |
| Brake | Weight back, board nose up | New pose |
| Jump, double jump | Crouch, push, knees up, land | Cratefall |
| Dismount | Step off into a run | New, 0.3 s |

Most of these are **poses to blend, not clips**: about eight poses and four short
clips. The mount time is read; the dismount time is an estimate.

### One set for all nine bodies

Sky Reach already solves this. `plantBoots()` in
`sky/src/entities/board/stance.ts` puts each foot on its pad on the deck and
bends the knee to suit, scaled to the body. So:

1. Write the set once: hip height as a share of leg length, plus the angles of
   the back, arms and head.
2. Each character file gives leg lengths, foot size and stance width.
3. Rust sets the hips, then plants both feet on the board.
4. A per-body arm offset stops hands going through a cloak, pack or wide hat.

The board itself must stay one size, so players can compare speed by eye. Only
the stance changes. Mossgate's hero is the test: the thigh bone is 0.27 m,
against 0.40 m for Sky Reach. Capes and scarves need no riding clips, since
spring bones react to the wind.

### Riders who arrive on a board

I recommend: **the hero changes, the board stays, and no horse appears.** You see
Brasscap's drifter or Nalati's rider standing on the board, on their foot body.

- **On foot at a run**, crossing into those zones can form the horse under you,
  as in the film.
- **Pressing mount** while on the board steps off and forms the horse, with the
  same feet-up wipe. Pressing board does the reverse. You keep your speed.
- **You never have both.** One "what am I on" value covers it: none, board or
  mount. It travels with your movement anyway.
- **Riding a horse out of a zone**, the horse vanishes from the hooves up and the
  spirit lands running.

Nalati's rider wears a different body in the saddle than on foot
(`T/layers/README.md`). Use the foot body everywhere, to save a second mesh.

## 6. Order of work

| Step | What | Why here |
|---|---|---|
| 1 | Rook, Cratefall | Real GLB, most motions, little cloth |
| 2 | Spirit body, with Rook's motions | You start as it |
| 3 | Board, on those two | Proves one set fits two bodies |
| 4 | The change, spirit to Rook | Proves the rule and the wipe |
| 5 | 200 on screen, on the phone | Before making seven more |
| 6 | Driftwood | Small; gives swimming; first ink look |
| 7 | Mossgate | Small; odd proportions; first mount |
| 8 | Pine Hollow | Light body; cloak becomes spring bones |
| 9 | Sky Reach | Needs a big cut in triangles |
| 10 | Signal Dunes | Loose cloth, sand slide, the singer |
| 11 | Brasscap | Horse and rider; simple meshes |
| 12 | Nalati | Horse and rider at full quality |

**Hardest, in order:**

1. **The spirit's look.** It is see-through, on screen all the time, and worn by
   every player on the roads. It is also the one body needing a new mesh.
2. **Nalati.** Two skeletons, 124 bones together, that must stay locked in the
   saddle through four gaits. Its painted look is a large shader of its own.
3. **Brasscap.** The same problem, with far simpler meshes.
4. **Signal Dunes.** A CPU-simulated cloak and two scarves, and a mount that
   swims through sand.
5. **The surface look of the six code-built bodies.** Not hard once, but it has to
   be done six times.

**Do step 5 before going further.** If 200 bodies do not fit on the phone, only
the budgets change, and seven characters do not have to be redone.

## 7. What I could not verify

- **Speed on an iPhone 17 Pro.** Every budget, size and time marked as an estimate
  is untested. Nothing here was built in Rust.
- **The brief's version of the shapeshift.** The wall, limbs, sparks and slow time
  are only in `border-1`. I assumed the finished film wins.
- **Two bone recordings are odd.** Driftwood's feet jump between frames while its
  boy rides the manta, and the courier flips by half a metre in one frame. I left
  them out of the 30-a-second check. Look at both before trusting those exports.
- **The recordings were of whatever each trailer take plays**, not of every
  motion. I have not recorded a clean loop, or moved a clip between bodies.
- **"H" in the clip table** means I found the motion's code. I did not watch every
  one play. "No double jump" and "no swim" mean I found none in the source.
- **Bodies under hats and hair.** I measured to the top of the headgear.
- **Sky Reach's second mesh** (27,302 triangles, about 0.8 m, worn or carried) has
  no name, so I am not sure what it is.
- **Licences.** The spirit's is recorded as CC0 by the trailer. I did not check
  where the hero models or their textures come from.
