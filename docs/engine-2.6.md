# Engine 2.6: goal, objectives and plan

> Written by: Claude, 27 December 2026, the morning of release 49. The percentages are estimates, the numbers are measured
> unless it says otherwise. What is proven stands in [DONE.md](DONE.md), how to go on in [NEXT.md](../NEXT.md).

## The goal

**The same world on computers and on the iPhone 13, with Nine Dragon City V2 in it, on an engine that any zone can use.** Engine 2.5
runs well on new Macs. Engine 2.6 shall also run on an iPhone 13, on Windows and on the 16-inch Intel MacBook Pro of 2019, load
faster, need less memory, and hold V2's own city without being as heavy as the original.

It holds only what can be finished without Jake's hands (28 December). Android and the iPhone without its cable are out.

**How far, 30 December 2026, afternoon:** 47 of 54 rows are done, 87%. Only finished things count, and the count is made by a program. The work
was stopped here on purpose, at a good point. How to go on, in order: [NEXT.md](../NEXT.md).

## The seven rows that are open

| Row                         | State                                    |
|-----------------------------|------------------------------------------|
| The barrier                 | plan written, first three looks refused  |
| Less memory                 | goal 1,450 MB; online up to 3,502        |
| 120 FPS                     | the Night Market is at about 56          |
| The city on phones          | online; the better file isn't ready      |
| Solid railings              | done on computers, not on phones         |
| Nothing pops up in the city | better file written, not packed          |
| The code review             | 57 of 58; the last is the city on 8 GB   |

- **Less memory.** The lean page takes 2,407 MB in the Village where online takes 3,262, and 2,586 on the way to the market where online takes
  3,502 (highest moment, one flight each). It isn't online: it starts too slowly and is plainer in two places. The next big step is a store of our own
  for the triangles' corners: 145 MB less on average in two pairs of flights, for 1.5 ms more on the card. That
  misses its bar of 400 MB.
- **120 FPS.** Every small way at the market that keeps the picture was tried, and none brings more than 0.5 ms of about 18.
- **The phones' city and its railings** come in one file. The version cooked today is only for measuring: in 31 fronts one can look through the house.
- **Pop-in.** The city's new file was refused by our own check on 30 December: 16 far shapes stand 30 to 82 % outside the things they stand for.
- **The city on computers with less than 8 GB** gets the plainer version until the memory is there.

## The barrier: a zone is beamed into the world

Jake added this row on 30 December 2026: "This stuff is fundamentally core to the experience" and "it has to be appended to the 2.6 plan".

**Jake's words:**

> this is an MMO of splintered worlds. you show up at the village, a fractured zone of the original world. The rest are all zones made by mad gods,
> you can find more fractured zones of the original world. So when you walk or board or fly around, if a given zone has not fully downloaded or
> preloaded, it must be blocked by some kind of VR/AR barrier. Then I want the most amazing like "partially beaming the zone into the world" 0 to
> 100% download/preload animation you can do. based on some kind of cheap to download/load far view of the zone etc.

And before that, the same day: asked whether one may enter a zone that is only partly loaded, "Don't let me in yet"; "we must have a full barrier
and "loading" animation"; "I want there to be a magical experience".

**The look: the first three are refused.** On 30 December 2026 Jake saw pictures of a light model with a climbing front, of broken panes of glass and of a
curtain of light: "all three are bad", and "Everything you showed me is wrong". None of them gets built. What Jake wants instead, in Jake's words:

> the idea of a loading animation: it needs to be kind of like a building-the-zone animation. It needs to come from the four corners to the center. We
> need to have almost some holographic placeholder or some kind of loading animation in the center and then just start rendering the real zone.
>
> I don't know how you do it when you download the zone. I have no idea how you do this animation but we can try various ideas. Everything you showed me
> is wrong. We can try other ideas. You can have ChatGPT make mockups of other ideas. Try streaming in.
>
> A loading animation, brass cap, the canyon one with the train, brass cap, the cowboy one. Again we're not doing this now.

What we take from it, for whoever goes on:

- **The zone is built before one's eyes, from its four corners to its centre.** In the centre stands a hologram as a placeholder, or a loading animation,
  until the real zone has reached it. What is built is the real zone, drawn as it streams in.
- **Next, when Jake wants to go on: interactive prototypes, no more pictures.** Six ideas were drawn as pictures in Brasscap on 30 December 2026, and Jake refused pictures as the way to
  judge this: "the images are slop btw, the only way to reason about this is interactive threejs protoyypes showing the loading animation based on some far view data etc. write that
  down, dont actually do it lol". So: small three.js pages, one for each idea, in which the loading animation really runs on far-view data of a zone. Our proposal: Brasscap first,
  the percent on a slider, a play button, and a camera one can move. Jake tries them and picks before anything goes into the engine. Not started, on purpose.
- **To find out:** whether a zone's file can come in the order corners first, centre last. Today it comes by nearness and by what the picture needs.

**What holds whatever the look is:**

- **Done when:** in all 27 kinds, on foot, by board, flying, by a jump and by a link, on a line made slow, nobody ever stands in a zone with a piece
  missing, and everybody gets in by themselves once it is here. The MB it shows are within 1 % of what came over the line, and the percent never goes back.
  Nobody is ever locked in, or out for good. A wall in the picture costs at most 0.3 ms on a Mac and 0.5 on an iPhone 13, and nothing when no zone is locked.
- **Loaded means:** all of the file that this device keeps is on the disk, the ground at the way in is solid, the shaders are made, and what stands within
  100 m is sharp. People, voices and music may come a moment later.
- **Now:** nothing but missing ground underfoot stops anybody. A journey by the map lets go after 10 s once the nearest 30 m stand. Nine Dragon City
  begins to load only 1.1 km before it. With the city stored, a jump there is sharp after 5.4 s on an iPhone 13. With nothing stored it isn't measured.
- **Then,** each online by itself: a jump to the city measured on a real iPhone with nothing stored; the true percent; nobody gets in; on computers the city and the others are
  loaded ahead, phones load nothing ahead; the zone is built from its corners; the opening; sound; shaders on phones.
- **Costs:** to be reckoned anew for the new look. The numbers in the plan belong to the refused one.

**Jake once more, 30 December 2026, 18:19, on what a prototype is:**

> the only way to review this is to acutally clean room prorotype the loading animation in three.js using some <1mb far view asset of a whole zone and then doing some kind of AR / VR / beaming it into
> existinance animation

So each prototype is a clean room: a small three.js page of its own, outside the engine, with **one far-view file of a whole zone under 1 MB**, and on it the animation that beams the zone into existence, with the
feel of AR or VR. Not started.

**Six new ideas, 30 December 2026, ours, nothing built, Jake hasn't picked. Raw material for the prototypes.** All go from the four corners to the centre. In all of them there is no wall of light: where the zone isn't
built yet there is no ground, only the open drop with clouds below, and one stands at its edge.

1. **Every zone has its own builders.** Brasscap: four trains come in from the four corners, lay their own track, and the canyon rises behind them; they meet at the station. Driftwood: four tides bring it in.
   Pine Hollow: it grows. The city: cranes.
2. **The pieces land.** The zone flies in as big square pieces of ground with all that stands on them. Each drops into its place and throws up dust; the last is the centre.
3. **The model on the table.** A small hologram of the whole zone turns in the centre. Four beams go from it to the corners, and what they pass over becomes real, until the model is swallowed by its own zone.
4. **The pop-up book.** Four corners of a huge map fold open towards the centre, and cliffs, houses and trees stand up from the paper.
5. **The storm runs backwards.** Four whirls of sand, leaves or rain walk in from the corners and leave the finished land behind them.
6. **The mad god's hands.** Huge hands of light set the zone down piece by piece, like a model railway.

Our proposal is 2 with 1 on top: the zone already comes in square pieces, so each landing piece is a true part of the download, and the builders make every zone its own. To find out: corners first, as above.

The whole plan, with an audit of everything that loads: [barrier-plan.md](barrier-plan.md). Its chapters on the look (B4, B5) are out of
date. **Jake has answered all five questions in its chapter B10 (30 December 2026):** none of
the three looks, "we need more ideas"; phones load no other zone by themselves, the city neither, so one waits at the barrier for all of it; and no "Go in as it is" button, the page keeps trying by itself
and says so. Only the Village is a fractured piece of the original world for now, until Jake names more. A jump by
the map lands on the road in front of the zone, where one watches it being built. **Nothing is built
into the engine before Jake has picked from the interactive prototypes.**

## The nine objectives

| # | Objective                       | State, 30 December                 |
|---|---------------------------------|------------------------------------|
| 1 | Release 49 online               | done                               |
| 2 | Faster first download           | done                               |
| 3 | 120 FPS                         | open                               |
| 4 | Windows and the Intel Mac       | done                               |
| 5 | Less memory: 1 GB + 1.45 GB     | open                               |
| 6 | A real iPhone 13                | done, at 30 FPS                    |
| 7 | Everything from the code review | 57 of 58                           |
| 8 | Nine Dragon City, from outside  | done, pop-in open                  |
| 9 | Nine Dragon City, from inside   | done, speed and phones open        |

The parts below were written on 27 and 28 December, and their numbers are of that day.

### 1. Release 49

- **Done when:** page, people's page and server are online with every check, and the way back to 48 is there.
- [What is in it](release-49.md)

### 2. Faster first download

- **Done when:** a first visit is sharp clearly sooner than with 48, and nothing is loaded for nothing.
- **Now:** 23.8 s in place of 27.7 until everything is sharp, on a simulated line of 66 Mbit/s. iPhones keep 48's way for now.
- The size itself, 392 MB for the ten zones, comes after release 50: see "The order".

### 3. 120 FPS

- **Done when:** the card needs less than 8.3 ms in every place, and then a ten-minute flight in a visible Chrome window.
- **Now:** Pine Hollow's wood is the slowest zone. Leaving out what stands hidden behind trees takes the card from 12.82 to
  10.25 million clocks in flight (12.4 are 8.3 ms). 15 views show no holes.
- **Next:** the fast turn, the other zones (none may get more than 0.1 million dearer), its memory, then into 50.

### 4. Windows and the 16-inch Intel MacBook Pro of 2019

- **Done** since release 47: they can come in. Jake closed it on 27 December, as there is no such machine here to try.
- Tested on a Mac held to the limits of such cards, never on a real one. Whoever has one: [the try, step by step](try-on-a-pc.md)

### 5. Less memory

- **Done when:** on a computer the page never takes more than 1 GB of RAM and 1.45 GB of graphics memory, at any moment: loading, arriving, a far jump,
  fast flight, the market, an hour of play. (Jake on 30 December 2026: "ok well 1.3 to 1.45gb on paper is fine". Before that it was 1 GB.) And the picture looks better than on 29 December 2026, not plainer (Jake). The iPhone's page stays under 700 MB.
- **The plan:** [the 1 GB plan](memory-1gb-plan.md), fourteen pieces with files, tests, the order of commits, who owns which file, and when to stop. What was
  measured: [memory.md](memory.md). The plan before, [from 5 GB to 1.5](memory-plan.md), is replaced.
- **Measured on 29 December** at the highest moment, on the flight into Nine Dragon: up to 1,256 MB of RAM and 5,111 MB of graphics memory.
- **Now:** waves 1 and 2, which change no picture. The road from 30 December on is one trial with everything together, in Nine Dragon City first: a fixed budget,
  and the content made for it.

### 6. A real iPhone 13

- **Done when:** three minutes of flight at 60 FPS, page under 900 MB, no visit that ends by itself. Measured on a real iPhone 13 on
  its cable.
- **Now, with low graphics:** release 50 flew three minutes at 60 FPS (59.5, 58.7, 61.8), page at most 857 MB, 33 visits without a
  crash. That is one flight on a rested phone with its cable in. An older build made 33 to 44 on a phone that had worked for hours. 48 ended in four visits of four.
  With 49, ten loads in one tab all lived. Custom at its heaviest: five visits, all fine, 23 to 25 FPS.
- **Next for 50:** a fresh process at each load (peak 826 MB in ten loads, 1,235 with 49's way), sharp skies in time, and High
  again with half as many shaders. The cause of a rare growth (once in 166 visits) is still unknown. Pictures that wait to be shown aren't it: 392 of them piled up in a test, and the page didn't grow.
- **From Jake's own iPhone 17 Pro, 27 December, release 50:** 62 to 63 FPS in Low once it was loaded. But its first visit stood for over
  three minutes, as the graphics code was made for the first time (1.5 to 4.6 s a piece). The iPhone 13 here had all of it stored and never
  showed that. Next: the first picture with the plain look, the rest behind it, and a test with an empty store before each release.
- **Two looks from the same zone files:** Low, 60 FPS on an iPhone 13. High for phones, an even 30 FPS on an iPhone 17 Pro, with the village
  as close to the computer's picture as that allows: more pixels, smooth edges, the zones' own ground and water, shadows.
- **Calm controls:** at most three buttons beside the stick, for what one is doing. A small FPS line, and no zoom or magnifying glass.
- **Jake said no on 27 December** to the trick that moves every second frame from the last one. Every frame is really drawn, so a hot
  phone has to get there by drawing less.

### 7. Everything from the code review

- **Done when:** all 58 findings of 28 December are cured, or named as not needed with the reason, and the tests are green.
- **Now:** no zone is hardcoded by name in what players run. Two reviewers gave the engine 7 of 10 for generic and 6 of 10 for clean.
  What is missing: a zone can't bring a mount or its people of its own, wind and flying height hold for every zone alike, and what is
  solid is guessed from English words.
- **Next:** the small harmful ones, then the ten big cures, then the rest.

### 8. Nine Dragon City, from outside

- **Done when:** all 24 districts stand as in V2, the download is under 150 MB, and the pictures beside V2 agree to 99%.
- **Now:** the whole city is online with release 53, 225 MB. Low along its east side one sees the undersides of its neighbours.
- **Next:** five gaps at the riverside, the east side, then the other streets, each beside V2. Then the download.

### 9. Nine Dragon City, from inside

- **Done when:** the Night Market looks like V2 from the street and a frame takes less than 8.3 ms.
- **Now:** 690 people, five cooks and 62 shopkeepers are in the Night Market. Phones get a plainer city with six people.
- **Next:** its speed at rest and in flight in a quiet run, and a phone city that looks good. It stays rare on phones until then.

## The order

1. **Release 49:** online since 27 December, 09:05.
2. **Release 50:** online since 27 December, 11:15. [What is in it](release-50.md). The hidden trees and High on iPhones aren't in it.
3. **Release 51:** online since 27 December, 15:55. PLAY gets ready on phones with the first view. Each zone names its own mounts, and
   the manta carries people in Driftwood. Light, heroes and Mossgate's meadow come from the zones' files. A file is only loaded again
   if it changed. [What is in it](release-51.md).
   **Release 51.1:** online since 27 December, 17:34. [One cure](release-51.1.md), for the still picture on iPhones after a break. On an
   iPhone 13, 51 froze on 3 of 6 returns after 19 s away, 51.1 on none of 14, two of them after 120 s. Nothing of the world loads again.
   **Release 51.2, next, for phones:** new touch controls, a small FPS line, the map that moves, no zoom by accident, the real progress
   of the download, and words for each fault of the network. If the graphics card is lost for good, the page loads again at the same spot.
4. **Release 52, the original zones:** the travel versions of 22 December are deleted, every zone is its clean room again, at the room's
   newest commit (Cratefall at V3 until its V4 is done). Each one is laid beside its room first, same eyes, at 3456 x 2234 and at
   1920 x 1080. That held Cratefall and Signal Dunes back from 51: far rock turns smooth, water is murky or pale, the mountains behind
   are missing. The rock is a fault of the engine: a surface that asks to keep its picture far away loses it between 150 and 500 m.
   Beyond each room, 274 to 281 m from its middle, runs the world's own ring road. No road of ours leads into a room.
   With it: Driftwood's real water on phones, the dive into the Deep, and the cure for iPhones: Safari deletes what a site has stored
   when nobody touches the page in its first seconds. From 52 on, the second visit after a release loads nothing of the world again.
   A loader that iOS doesn't wake gets a successor, which opens the store anew. Today it only counts as dead after 30 s, with a button.
   **Online since 28 December, 01:43,** with nine zones. Sky Reach stayed as in 51, with the same file: its original asked for more than an
   iPhone 13 holds. A lighter one comes with 53, if it is as sharp as the one online.
5. **Friendly people** of the clean rooms, and E to talk: one system, with each room's own look. No enemies, quests or shops. [The plan](npc-plan.md).
   Brasscap first. Its 103 people take 3.3 MB, a made-up zone got people without new Rust. Open: their price, pictures, voices on a phone.
   **Online with 52** in seven zones, on phones too, in a lighter form.
6. **No zone in the engine.** Two reviews of 27 December gave the engine 6 of 10: it streams real zone files, but mounts, heroes, some
   light, one meadow, the menu, the map and the music are lists by zone name. A test counts the names in `crates/` and `web/`: 325 at the
   start, 275 with 51, 6 in the branch for 52, whose tests are running. After that:
   - a made-up zone in a git repo of its own gets hero, mount, light, map and music without a change here, and renaming one of ours
     changes nothing. That repo builds already, the engine hasn't drawn it yet.
   - one checked upload per zone with all its side files, by one command, with our two tools ready built in the kit
   - the cook stops guessing from names what a thing is made of; the zone says it
   - not planned: a world without end. It stays a grid of 81 x 81.
7. **The ten zones smaller:** 392 MB in 49. By count, all that changes no picture comes to about 360, softer surfaces close by to 285 to
   295. 240 needs fewer triangles in every zone, and one would see that. The original zones add to it: Cratefall about 5 MB, Mossgate 20.
   What changes no picture goes into each zone when it changes anyway. For the rest Jake sees pairs of Cratefall and Pine Hollow.
8. **The Night Market quarter beside V2:** Jake sees the pairs first. No other district is polished before that yes.
9. **The city goes online** when size, speed and pictures hold.
10. **A clean engine:** everything from the code review, objective 7.

11. **Release 61.2:** online since 30 December. Sky Reach's original, the last of the nine zones. [What is in it](release-61.2.md)
12. **Release 61.3:** online since 30 December. A loading screen that tells the truth, and a stuck hoverboard frees itself. [What is in it](release-61.3.md)
13. **Release 62:** online since 31 December. All large zones and the city cooked anew from `main`. [What is in it](release-62.md)
14. **Release 62.1:** online since 31 December. The city's railings on phones, drawn and solid. [What is in it](release-62.1.md)

**Beside all of these runs [the 1 GB plan](memory-1gb-plan.md).** Its steps ride with whichever release they are ready for.

## Jake's wishes after playing release 53 (28 December)

They go before everything else in the order above, and as much of them as is ready goes into 53.1.

1. **One sky for the whole world.** The engine draws it. A zone may tint it a little, slowly over its border. No land, towers or
   mountains in any sky. Zones keep their own light and haze. Sky Reach's sea of clouds below stays.
2. **Nobody goes in early.** PLAY waits until all of the world is here and the first view is sharp, on every device.
3. **Keys and details at the top left** on computers, as the panel was before release 51, with what each key does just now.
4. **Nine Dragon City:** no pop-in; arrival on the main street, which is level with the neighbours, and never over the roofs; a hero
   of its own instead of the spirit.
5. **Collisions:** stair railings, fences and thin walls are solid, in the city first. Then a walk through the city and three other
   zones lists what else is wrong, and the engine's own faults are cured before single places.

## After 2.6: all that is still open from Engine 2 and 2.5

**Since the evening of 27 December all of this has a plan of its own: [Engine 2.7](engine-2.7.md),** with the friendly people (step 5), the
zones by others (the rest of step 6) and what the zones still lack beside their rooms. The nine objectives above stay here.

Jake, 27 December: first this plan to its end, then everything else that was asked for and isn't there yet. The strict list with
every proof is [DONE.md](DONE.md): 22 of its 48 boxes are ticked. These are the open ones, in the order they come:

1. **Speed over the whole world:** the slowest corner, then all 6,561 cells, still good after 30 minutes. The Mac app without a
   late frame for ten minutes, and at least as fast as Chrome.
2. **What one can see:** no jumps between models, no holes in thin things, no flicker in leaves, smoke and mist. Cracks in Signal Dunes' far cliffs, light in Pine Hollow's pit, shadows in Brasscap and Driftwood. Two far
   states of the same place at rest (Sky Reach, Village).
3. **Every zone beside its original,** the Village's far meadow and Pine Hollow's hero among them.
   Sunbeams through the air, which Pine Hollow's room has: a pass of the engine that any zone can ask for, not on phones. Meant for 53.
4. **On foot:** all 28 ladders, lifts that keep everybody, nobody gets stuck (three places in Pine Hollow are known), the bank of
   Mossgate's pond, the elk as a mount.
5. **The Mac app:** heroes, rides, water, lifts, gliding, crates and board, each tried in it.
6. **Phones:** fine land in Sky Reach at a phone's size.
7. **Others:** two people in two homes, and flying players one can see.
8. **The end:** no unknown error report for 48 hours after the last release.

## Rules that hold for all of it

- V2's own city stays: streets, squares, stairs, landmarks. Only the way it is drawn may change.
- Nothing visible is cut without a picture beside the old one, and Jake's yes.
- A thing may get coarser, it never gets holes. Nothing jumps.
- Memory stays the same whatever the number of zones.
- Rather no number than a wrong one.

## Not asked for

Quests, shops, enemies and levels. A signed Mac app for others. Android. More kinds of zones for their own sake.
