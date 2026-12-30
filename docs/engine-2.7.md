# Engine 2.7: people, living zones, and zones by anyone

> Written by: Claude, 27 December 2026, in the evening. A first plan, made of what was already planned for after release 52, what
> the teams found on the way, and what was still open from Engine 2 and 2.5. What is proven stands in [DONE.md](DONE.md).

## The goal

**The world gets its people, every zone gets the last of its room's look, and somebody else can build a zone without us.**

[Engine 2.6](engine-2.6.md) keeps its nine objectives to the end: 120 FPS, 2.5 GB, the iPhone 13, the code review, Nine Dragon City and
the releases. What moves here is what 2.6 only listed as "after that". After it comes Engine 2.8: every zone's character moves as in its
clean room, with its ladders, lifts, ziplines, gliders, mounts and Driftwood's diving bell.

**How far, 30 December 2026, afternoon:** 27 of 44 rows are done, 61%. Only finished things count. Engine 2.6 goes first: [NEXT.md](../NEXT.md).

## The rows that are open

| Row                                   | State                          |
|---------------------------------------|--------------------------------|
| All the voices                        | 442 lines to record, Jake: yes |
| What the people cost                  | four times the limit, measure  |
| Every zone beside its clean room      | compared, not all cured        |
| Sunbeams for any zone                 | written, never looked at       |
| An eye for dark and bright            | written, never looked at       |
| Dark lines at the ground              | dropped, 124 MB                |
| Other faults one can see              | some cured, some left          |
| Smaller downloads                     | 41 of 454 MB, not proven       |
| The own look of all ten zones at once | not started                    |
| Memory                                | see Engine 2.6                 |
| No jumps, no holes, no flicker        | fast flight still pops in      |
| 120 FPS over the whole world          | after 2.6                      |
| Lifts that keep everybody             | two shuttles still don't       |
| A phone start one second shorter      | built, takes too much memory   |
| The Mac app                           | doesn't start at the moment    |
| Two people in two homes               | not started                    |
| 48 hours without a new error          | after the last release         |

The tables further down are of 27 and 28 December.

## The milestones, in this order

| # | Milestone                | Done when                                 |
|---|--------------------------|-------------------------------------------|
| 1 | People in all nine zones | on the iPhone 13 too, with all voices     |
| 2 | Zones like their rooms   | nine zones pass beside their rooms        |
| 3 | Nobody gets stuck        | ladders, lifts, rides, 600 walks a zone   |
| 4 | Anyone can build a zone  | own repo, online by one command           |
| 5 | The final map            | 9 zones often, the 17 small ones rarely   |
| 6 | Finished                 | two homes, Mac app, 48 h without an error |

A release carries whatever is ready of any milestone. None waits for the whole one.

## The work, by theme

"Built" means written and not yet proven in the game. "Found" means known, with a cause, and not begun.

### People

The plan with its rules and budgets: [npc-plan.md](npc-plan.md). Friendly people of the clean rooms only. No enemies, quests or shops.

| What                                             | State             |
|--------------------------------------------------|-------------------|
| Seven zones, on computers and phones             | online since 52   |
| Nine Dragon City: 690 people, 67 of them talk    | online with 53    |
| Sky Reach: 26 people                             | online since 53.4 |
| The city's people on the iPhone 13               | 6 of 690          |
| Voices: Brasscap 35, Driftwood 74                | online since 52   |
| Voices: Pine Hollow 62 and more, the city        | in work           |
| Price: 0.3 ms on a computer, 1 ms on a phone     | 1.3 at the fullest |

- **Done when:** people stand, walk and talk in all nine zones, on computers and on the iPhone 13, with every recording the clean rooms
  have for them. The other five rooms have no recordings, so their people speak in text. Lines of quests stay out.

### Zones

| What                                             | State             |
|--------------------------------------------------|-------------------|
| Sky Reach's original                             | online, 61.2      |
| Sunbeams through the air, for any zone           | built, in 53.1    |
| An eye that gets used to dark and bright         | planned           |
| Dark lines where things meet the ground          | dropped: 124 MB   |
| Clouds and pale haze in Driftwood, a bit too dark | found            |
| Lamps on Sky Reach's ground                      | found             |
| Far mountains in Cratefall's corners             | found             |
| The Village's far meadow                         | started           |
| Smaller downloads: zones 454 to 240 MB, city 225 to 150 | in work    |

- **Done when:** every zone passes beside its room at the same eyes, near and far, in the light of a new player's arrival.

### Engine

| What                                             | State             |
|--------------------------------------------------|-------------------|
| Far trees keep their cut-out leaves on arrival   | built             |
| Room for the own look of all ten zones at once   | planned           |
| The nearest lamps count, not a zone's first 255  | built             |
| Memory from 2.5 GB to 1.5, with pairs            | planned           |
| Three of four loaders close when all is there    | in Chrome, 53     |
| Memory that doesn't creep in the first minutes   | started           |
| No jumps between models, no holes, no flicker    | started           |
| 120 FPS over all 6,561 squares, after 30 minutes | started           |
| The city opens in parts, within 32 MB            | online since 60.1 |

- **Done when:** the whole world flies at 120 FPS without a jump one can see, and a computer holds 1.5 GB in all.
- The city's own exception for a loader's memory is gone since release 60.1: 32 MB is the most for every zone, and the city takes 29.3.
- 2.5 GB is Engine 2.6's goal. Only the last step to 1.5 is here, and it costs detail one can see, so Jake decides by pairs.

### The final map

| What                                             | State             |
|--------------------------------------------------|-------------------|
| The MMO's 17 small zones                         | online            |
| The new grid                                     | online            |

- The village stands once, in the middle. Each of the nine zones comes three times as often as each of the 17 small ones: about 447
  cells and 149. None beside a copy of itself. Glowfen leaves the map with 53.1. The test zone never goes on it.

### Zones by others

| What                                             | State             |
|--------------------------------------------------|-------------------|
| No zone's name in the engine                     | done              |
| Hero, mount, light, map, music from the zone     | mounts missing    |
| A made-up zone in its own repo, drawn            | started           |
| One checked upload for a zone, by one command    | started           |
| Building a zone in minutes                       | built             |
| Each zone says how steep one can walk there      | built             |

- **Done when:** a zone made in another repo gets all of that without a change in this one.

### On foot and riding

| What                                             | State             |
|--------------------------------------------------|-------------------|
| A way out for whoever is stuck                   | online with 53.4  |
| All 28 ladders, up and down                      | in work, 53.1     |
| Lifts that keep everybody                        | in work, 53.1     |
| The elk as a mount in Pine Hollow                | started           |
| The bank of Mossgate's pond                      | built, in 53.1    |

### What else is open in the engine (28 December)

In work since the evening of 28 December: the whale, ladders and lifts, and walks through the city and three other zones with the alley and the
rocks. Nobody has taken up the others yet. A commit named here is neither on `main` nor at GitHub: it lies in the owner's
own copy of this repository, under `refs/kept/<name>`, so `git log refs/kept/<name>` shows it.

**In the picture**

- [ ] **Sky Reach's whale doesn't jump.** 63 of the 66 shapes that still change after PLAY are Mossback, the rest Cratefall's freighter.
      Its counted distance (`boxes_along` in `crates/stream/src/nearest.rs`) goes on in steps, such as 213, 238, 269 m, every 4 s, and each step
      swaps its shapes, by about 2 pixels. To try: let the distance glide between two steps.
      *Done when* no shape of it changes by itself for 60 s after PLAY.
- [ ] **The Night Market's lamps come first after a jump:** `paving-534`, two commits. A zone's lamps lie in one picture that no shader reads before
      its last tile is there, and it waited behind all fine detail. In the simulator they are there after 0.2 s and not 6.0.
      Never seen on a page. 53.4 lights the paving after about 8 s by another cure. *Done when* the pair beside the page
      without it, 0 to 8 s after a jump, shows a gain and it goes in, or shows none and it is dropped.
- [ ] **Near things first at the loaders after a jump:** `near-first-531`. Four tests of the streamer are red. *Done when* they are green and
      a jump is sharp sooner, or it is dropped.
- [ ] **PLAY came 3 to 4 s later in 53.1 than in 53** on a computer (24.6 to 25.9 s, and 21.5), though what it waits for was there after 1.8 s of
      waiting. *Done when* the cause is known and measured on the page of the day (`stands` in `fetcher.rs`, `enough` in `web/loading.js`).
- [ ] **The city's far windows on phones:** `far-looks-531` costs 7 and 9 ms on an iPhone 13 at two places. *Done when* it is cheap enough or dropped.

- [ ] **Flying: things pop in badly.** `flying` and `flying-nearest`, not finished: what holds up a fast flight, picture by picture, and the nearest
      first. *Done when* a fast flight over all zones shows no jump beside today's film.
- [ ] **A wrong shade on the ground at Signal Dunes' arrival:** `own-sun`. A neighbour's towers throw their shadow into a picture made for another sun.
      Tests are green, nobody has seen it. *Done when* the shade goes without the neighbour's shadow lines, and a gate or tree at a border still has its
      shadow from both sides. Team zones has it.
- [ ] **Thin parts from afar:** `slim-parts`. Cratefall's mast stands with it, but the file gets 7.1 MB larger and phones need 24 % more pages. *Done when*
      the mast stands within 1 MB (first try: the mast as a thing of its own), and a zone without the word comes out byte for byte the same.
- [ ] **Holes in the other zones:** Pine Hollow, the city and Sky Reach are counted, the others aren't. *Done when* each is, against the file before.
- [ ] **The cook joins small things into blocks** and so parts a fine form from its stand-in. *Done when* a thing with a stand-in stays out of blocks.
- [ ] **Light and air, written and never seen:** `eye-halls` (the eye in halls), `beams-small-depth` (sunbeams without more memory), `small-pictures`,
      `no-stand-in`, `smoke-look`, `near-shade`; and `soft-rim` (shadows over a border), green on 57. *Done when* each has its pair, or is dropped.

**Memory: 1.5 GB is not in sight** (29 December; the start in the Village, 59, one visit: 3,129 MB). If every idea known today holds, about 2,240 to
2,340 MB are left. A floor of about 350 is Chrome and the driver.

- [ ] **Music in parts on computers:** `music-parts`, ready for the page release after 60, 19 to 26 MB less by reckoning. *Done when* it is online and heard
      at the start and after a border.
- [ ] **The store of shapes in steps:** `shapes-in-steps`. It grows without an error and without a jump, but the arrival or the first second of a
      flight already makes it grow, and twice as many pictures came late. *Done when* it stays small for somebody who walks, or it is dropped.
- [ ] **Small stores by need, lists by use:** `small-stores`, `lists-by-use`, about 60 MB by reckoning, never compiled. *Done when* measured, or dropped.
- [ ] **What falls by 350 to 470 MB** in the graphics process half a minute after the start? *Done when* it has a name and doesn't come at all.
- [ ] **The two passes of 59.1 take about 900 MB more in the city,** not 400 (one or two visits). *Done when* measured by turns and only near where they pay.

**On foot**

- [ ] **Railings on phones and in the other zones.** Phones draw 232 of the city's 9,601 rails, so they have to be drawn before they are solid.
      Nobody has looked at the other zones' rails. *Done when* nobody walks through a rail that is drawn, on either.
- [ ] **The alley and the rocks:** `physics-531`. A narrow askew alley is taken for a pit; near (-177, 90, -94) the cure alone holds 106 of 400
      walks. Among rocks in the Village 26 of 400 stick, and 0 with the cure. *Done when* the rocks' cure is in without the alley's, or both hold nobody.
- [ ] **Balconies and coolers of the city's fronts are solid:** `counters-531`, not finished, nothing calls it. *Done when* ten of its 12,618 boxes lie
      where the page draws them, and all 162 main ways are still open.
- [ ] **Horse, camel and elk stop before stairs of 31 degrees and more.** Cause not known. *Done when* they climb what a walker climbs.
- [ ] **Driftwood: 134 of 314 walks along its own ways don't get to the end.** Cause not known. *Done when* it is, and they do.
- [ ] **Ladders on which one hangs:** `ladders-60`, ready for the page release after 60. With it 6 of 72,424 tries on 28 ladders and walls hang, all
      at Brasscap's `front_roof`, behind solid washing. Proven with the same starts: the rail at `walk_5` (2 of 2,196, now 0) and Nalati's `eyrie-3`
      on the way down (5 of 55, now 0). Not proven: that one hung at `eyrie-3` in the air without it. *Done when* it is online, and `front_roof`
      and the tower are counted on Brasscap's new file with none hanging.
- [ ] **Lifts:** 10 wrong rides in Cratefall and 3 in Mossgate. `ladders-60` brings the program that counts them. *Done when* the count has none.
- [ ] **A corner under the city's quay** at (-63.9, -240, 80.2): 2 of 9 starts there didn't walk out before the way out was in. *Done when* they do.

**Checks that were put off until 2.7 is done,** by the rule that a release gets five minutes of them

- [ ] The stairs and the way out: all tests of `physics`, `hero`, `touch`, `net`, `life` and `bots` on what is on `main`, the price of a step, the 19
      places that held people, and 600 walks in each zone. So far on the way out: `physics`' own tests, the city's 162 main ways and 150 chance walks, all good.
- [ ] The whole Rust round, `cargo clippy --workspace --all-targets` and `cargo test --workspace`, on `main`. With warnings as errors clippy
      stops at three unused values in the client's tests in 53.4.

### Devices and playing together

| What                                             | State             |
|--------------------------------------------------|-------------------|
| Finer land in Sky Reach on phones                | open              |
| A start on phones that is about a second shorter | built             |
| Mac app: every ride and move tried, no late frame | started, see below |
| Two people in two homes                          | open              |

The Mac app: started; the app hasn't started since 53.1.

## Rules

Those of [Engine 2.6](engine-2.6.md) hold here too: nothing visible goes without a picture beside the old one and Jake's yes, a thing
may get coarser but never gets holes, and rather no number than a wrong one.

## Not asked for

Quests, shops, enemies and levels. A signed Mac app for others. A world without end. Android, Firefox, tests on Jake's own phone,
and 32 or 100 kinds of zones.
