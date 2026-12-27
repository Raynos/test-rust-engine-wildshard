# Engine 2.6: goal, objectives and plan

> Written by: Claude, 27 December 2026, the morning of release 49. The percentages are estimates, the numbers are measured
> unless it says otherwise. What is proven stands in [DONE.md](DONE.md), how to go on in [NEXT.md](../NEXT.md).

## The goal

**The same world, on every device, and with Nine Dragon City V2 in it.** Engine 2.5 runs well on new Macs. Engine 2.6 shall
also run on an iPhone 13, on Android phones, on Windows and on the 16-inch Intel MacBook Pro of 2019, download faster, need
less memory, and hold V2's own city without being as heavy as the original.

It is done when all nine objectives below have their proof. Now: **about 78%**, the plain average of the nine. It was 80 before the
memory goal grew on 27 December.

## The nine objectives

| # | Objective                       | Now   | Comes with      |
|---|---------------------------------|-------|-----------------|
| 1 | Release 49 online               | 100%  | 49              |
| 2 | Faster first download           | 100%  | 49              |
| 3 | 120 FPS                         | 70%   | 50              |
| 4 | Windows and the Intel Mac       | 100%  | 47              |
| 5 | Less memory, 5 GB to 2.5        | 40%   | 50 and on       |
| 6 | A real iPhone 13                | 90%   | 50              |
| 7 | Android, low graphics           | 85%   | 49, one try     |
| 8 | Nine Dragon City, from outside  | 65%   | after 50        |
| 9 | Nine Dragon City, from inside   | 55%   | after 50        |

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

- **Done when:** a computer needs 2.5 GB in all at the heaviest place, about 5 today, and the iPhone's page stays under 700 MB.
  Then nothing grows with time or with the number of zones, and a test keeps it so. Jake's 1.5 GB comes after that, with pairs.
- **The plan:** [from 5 GB to 1.5](memory-plan.md), seven pieces of work with a budget for each. What was measured: [memory.md](memory.md).
- **Now:** the alarm and the thin corners are online since 47, about 1 GB less in Pine Hollow's wood. 48 took off about 120 MB more. In
  50, opening a zone takes about half of what it did, and the pictures' buffer is 50 MB smaller.
- **Next:** weigh release 50 in full, cut the streamer's lists on the iPhone, and try the largest cut: corners of two numbers.

### 6. A real iPhone 13

- **Done when:** three minutes of flight at 60 FPS, page under 900 MB, no visit that ends by itself. The last
  proof runs without the cable.
- **Now, with low graphics:** release 50 flew three minutes at 60 FPS (59.5, 58.7, 61.8), page at most 857 MB, 33 visits without a
  crash. That is one flight on a rested phone with its cable in. An older build made 33 to 44 on a phone that had worked for hours. 48 ended in four visits of four.
  With 49, ten loads in one tab all lived. Custom at its heaviest: five visits, all fine, 23 to 25 FPS.
- **Next for 50:** a fresh process at each load (peak 826 MB in ten loads, 1,235 with 49's way), sharp skies in time, and High
  again with half as many shaders. The cause of a rare growth (once in 166 visits) is still unknown. Pictures that wait to be shown aren't it: 392 of them piled up in a test, and the page didn't grow.
- **Jake said no on 27 December** to the trick that moves every second frame from the last one. Every frame is really drawn, so a hot
  phone has to get there by drawing less.

### 7. Android, low graphics

- **Done when:** a plain Galaxy S24 plays smoothly. A phone of 2019 comes second.
- **Now:** the menu has Low, High and Custom since 49, and phones start with Low. **No Android phone has tried it.**

### 8. Nine Dragon City, from outside

- **Done when:** all 24 districts stand as in V2, the download is under 150 MB, and the pictures beside V2 agree to 99%.
- **Now:** the whole city stands. It is about 215 MB with everything in. Walls and bars as rectangles take about 10 MB in place
  of 44, tried on a quarter of the city.
- **Next:** the fine stains of the plaster, folds in the curtains, some lit rooms, then the first whole build with its true size.

### 9. Nine Dragon City, from inside

- **Done when:** the Night Market looks like V2 from the street and a frame takes less than 8.3 ms.
- **Now:** 17 to 25 ms in the first clean run with the faster lamps. The light agrees with V2 by the numbers, without pictures yet.
- **Next:** see what costs the time (shapes, surfaces, lamps, sun), and try objective 3's trick there: a dense city hides a lot.

## The order

1. **Release 49:** online since 27 December, 09:05.
2. **Release 50:** online since 27 December, 11:15. [What is in it](release-50.md). The hidden trees and High on iPhones aren't in it.
3. **Release 51, the original zones:** the travel versions of 22 December, with roads and thinner land, are deleted. Every zone is its
   clean room again, in one version, at the room's newest commit. Five of eight rooms had not changed since 22 December. Brasscap,
   Driftwood and Pine Hollow are at V3.1 now and follow one by one. Cratefall stays at V3 until its V4 is done.
   51 takes the zones that are ready, the rest and Driftwood come with 52. Beyond each room, 274 to 281 m from its middle, runs the
   world's own ring road, so that neighbours fit. No road of ours leads into a room.
4. **Under water in Driftwood:** a camera that stays, the Deep open to explore, the manta. The mount button never brings a stand-in:
   the zone's own mount that fits the place, or nothing.
5. **Friendly people** of the clean rooms, and E to talk: one system, with each room's own look. No enemies, quests or shops. [The plan](npc-plan.md).
6. **No zone in the engine.** Two reviews of 27 December gave the engine 6 of 10: it streams real zone files, but mounts, heroes, some
   light, one meadow, the menu, the map and the music are lists by zone name. All of it moves into the zones, and a test fails on any
   name in `crates/` and `web/`. Done when a made-up zone in a git repo of its own gets hero, mount, light, map and music without a
   change here, and when renaming one of ours changes nothing. Then one checked upload per zone, with all its side files.
7. **The ten zones smaller:** 392 MB now, the goal is 240. The city's new packing (rectangles, repeated shapes, plants as numbers,
   tighter places) is measured on all ten, Sky Reach, Cratefall and Brasscap first. What changes no picture goes in. For the rest
   Jake sees pairs and decides. He set this aside on 26 December and asked for it again on the 27th.
8. **The Night Market quarter beside V2:** Jake sees the pairs first. No other district is polished before that yes.
9. **The city goes online** when size, speed and pictures hold.
10. **Real devices:** the iPhone without its cable, an Android phone.

**Beside all of these runs [the memory plan](memory-plan.md).** Its steps ride with whichever release they are ready for.

## After 2.6: all that is still open from Engine 2 and 2.5

Jake, 27 December: first this plan to its end, then everything else that was asked for and isn't there yet. The strict list with
every proof is [DONE.md](DONE.md): 22 of its 48 boxes are ticked. These are the open ones, in the order they come:

1. **Speed over the whole world:** the slowest corner, then all 6,561 cells, still good after 30 minutes. The Mac app without a
   late frame for ten minutes, and at least as fast as Chrome.
2. **What one can see:** no jumps between models, no holes in thin things, no flicker in leaves, smoke and mist. Reflections in
   Glowfen's water, cracks in Signal Dunes' far cliffs, light in Pine Hollow's pit, shadows in Brasscap and Driftwood. Two far
   states of the same place at rest (Sky Reach, Village).
3. **Every zone beside its original,** the Village's far meadow and Pine Hollow's hero among them.
4. **On foot:** all 28 ladders, lifts that keep everybody, nobody gets stuck (three places in Pine Hollow are known), the bank of
   Mossgate's pond, the elk as a mount.
5. **The Mac app:** heroes, rides, water, lifts, gliding, crates and board, each tried in it.
6. **More kinds of zones:** 32, then 100, with the same memory as ten.
7. **Phones:** fine land in Sky Reach at a phone's size, and ten minutes on a real iPhone 17 Pro.
8. **Others:** two people in two homes, and flying players one can see.
9. **The end:** no unknown error report for 48 hours after the last release.

## Rules that hold for all of it

- V2's own city stays: streets, squares, stairs, landmarks. Only the way it is drawn may change.
- Nothing visible is cut without a picture beside the old one, and Jake's yes.
- A thing may get coarser, it never gets holes. Nothing jumps.
- Memory stays the same whatever the number of zones.
- Rather no number than a wrong one.

## Not asked for

Quests, shops, enemies and levels. A signed Mac app for others.
