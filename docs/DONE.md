# What is left until Engine 2 is finished

One box for each thing. A box is ticked only when its proof has run, and then
it names the commit. "Quiet" means that nothing else heavy runs on the Mac.
The slowest corner is the place (34,35) on the grid, next to Pine Hollow.

Every proof says three things beside its result: how many places were looked
at, in how many of the ten zones, and for loading whether each visit really
was a first one. Four times in one night a yes came from too few looks.

## Speed

- [ ] **120 FPS in the slowest corner.** Proof: at most 7.0 ms on the graphics
      card, median of two quiet runs, same size and same detail as today.
      Now 9.7 ms, and 8.3 is the limit for 120.
- [ ] **120 FPS over the whole world.** Proof: a 10-minute flight through all
      ten zones in a visible Chrome window on the M5 Max, with at most 1 frame
      in 1,000 late. Needs Jake's yes for the window.
- [ ] **200 other players.** Proof: at most 1.0 ms on the card in Glowfen and
      in the village, quiet. No number now: the old ones were taken while
      the card's clock was low, so they said more about the clock.
- [ ] **No jumps between models.** Proof: the film of a half turn and of a fast
      flight in every zone, looked at frame by frame, shows no change.
      The first visit to every zone shows no step in the sky either; in
      Brasscap its clouds still come up to 5 seconds late (`64750a32`).
- [ ] **No holes in thin things.** Posts, ropes, masts, rails, roots and
      walkways may get coarser far away, but never lose a piece. Proof: the
      cook counts every thin part at every step against its source, in all
      ten zones, and finds none broken. Today Sky Reach and Cratefall have
      some.
- [ ] **No flicker in leaves, smoke and mist.** Proof: ten still seconds in
      each zone differ only where something moves.
- [ ] **Still good after 30 minutes.** Proof: one page open for 30 real minutes
      in each of the ten zones; the picture at second 1800 looks as good as at
      minute 1, no late frames, the music unchanged, and memory stops rising
      within two hours in Village and Sky Reach (after the browser has tidied
      up). Faults put in on purpose turn red. `63bc7c7f`, 10 places in 10
      zones: nothing builds up in the picture, no late frames, the music is
      the same. Still open: the page's memory rose from 686 to 716 MB on
      average, and it isn't known where that stops. At second 1800 the water
      is wrong at three places (`81cb582c`): Mossgate's mill race, Brasscap's
      river and Pine Hollow's waterfall. They are checked on the recooked
      files. A second source of sound put in on purpose wasn't counted.

## Size and loading

- [ ] **All ten zones under 240 MB.** Proof: the sum of the files online. Now
      388 MB. About 360 is possible without any change of the picture. The rest
      changes the zones, so Jake sees each pair of pictures first.
- [x] **"Fly early" within 6 seconds** at 50 Mbit/s, in Chrome and in Safari's
      engine at phone size. Proof: the first-visit timeline, quiet. `06a76f31`:
      5.4 seconds in Chrome and 5.0 in Safari's engine, the slowest of three
      each, with somebody living in the world every time. All six were first
      visits, with an empty cache and shaders new to this Mac, at a load of 11
      at most. 1 place in 1 of 10 zones: the start.
- [x] **Everything in view sharp within 25 seconds** on the same visits.
      `64750a32`: 20.6 seconds in Chrome and 22.8 in Safari's engine, the
      slowest of three each. All six were first visits, at a load of 11 at
      most. 1 place in 1 of 10 zones: the start.
      From the next release on the sky counts too.
- [x] **Private windows in Safari.** Proof: 10 minutes of flight, no piece
      loaded more than twice, and the page never pauses itself. `64750a32`:
      two flights of 10.4 minutes by two routes, in Safari's engine at phone
      size without a disk, both first visits, through 10 of 10 zones. No
      pause, no error. Counted by single bytes: 343.98 and 354.52 MB came
      once, 0.69 and 0.94 MB twice, nothing more often. At the end of the
      second one 5,771 pieces lay in the browser's cache.
- [ ] **32 kinds of zones.** Proof: a world with 32 different zone files flies
      with the same memory on the card, and downloads only what is around you.
- [ ] **100 kinds of zones.** Proof: the same with 100, and the numbers differ
      from the world with ten kinds by less than 5%.

## iPhone

- [ ] **60 FPS without dips at phone size** in Safari's engine, in all ten
      zones. Proof: a flight and a walk in each, no frame over 33 ms.
- [ ] **The land stays fine on a phone.** In the worst place of Sky Reach its
      detail falls to 7% today. Proof: no place in ten zones under 60%.
- [ ] **It fits a phone.** Proof: the smallest memory on the graphics card
      that turns without a coarse moment. Now about 760 MB; 298 was too few.
- [ ] **A real iPhone 17 Pro** opens the page, flies and walks for 10 minutes.
      Proof: Jake's phone, and no error report from it.

## On foot

- [ ] **All 28 ladders, up and down,** on and off at both ends, for the spirit
      and every hero. Proof: one table from the ladder test, no gap in it: each
      taken at its left edge, right edge and middle, standing and running, and
      a film from the page. Since release 37 all but one work from the middle.
      From an edge many stop just under the top.
- [ ] **Lifts keep you,** wherever you stand on them. Proof: ten rounds each in
      the real zones from places all over the deck, its edges too: standing,
      walking, running, on the board and jumping on late; no head in a beam;
      and a film from the page. Cratefall's course lift keeps 95 of 96 standing
      places in release 37; at x -78.90, z 97.86 a beam pushes the rider off.
      Brasscap's Powder Hoist leaves behind whoever stands in its middle.
      In release 38, played once: on at the bottom, up and down, off while it
      still rises. Who waits until it stands at the top can't get off.
- [ ] **Nobody gets stuck.** Proof: 600 random walks in each zone end free, and
      no open passage is closed. Release 39, on the files online, all ten zones:
      7 of 6,000 end inside something (38: 6), none stays stuck for good (38:
      1, in Driftwood). The ones counted in Sky Reach before had fallen off at
      the start. There 478 of 600 run off the islands: there is no floor
      below. No passage is closed (`3ba5dcb9`).
- [ ] **The pond in Mossgate** ends at its bank. Proof: no water over open
      ground in any zone, and pictures from below. Mossgate's pond and
      Cratefall's lake are right in release 37. Nalati's brook and Mossgate's
      mill wheel come with the next files.

## Rides

- [ ] **The elk** in Pine Hollow. Proof: tests, and a film of riding it.
      In release 38. Played once: H calls it, and it carries. No film yet.
- [ ] **The flying ship** in Sky Reach. Proof: it lands at three islands, and
      never flies through one. In release 38. Played once: H calls it in the
      air, it flies, and it stops at a rock. Landing isn't proven.

## Other people

- [ ] **Shared crates.** Proof: two tabs, one pushes, the other sees it, and
      somebody who comes later finds it in the same place. In the engine since
      release 38, tested with a server on this Mac, not yet in two real tabs.
- [ ] **Others look right:** boats follow the waves, riders lean, and nobody
      starts as a pale figure. Proof: pictures from two tabs.
- [ ] **Names over heads.** Proof: two tabs, readable at 40 m, hidden behind
      a wall, and still at most 1.0 ms for 200 players.
      Not yet. For the cost see "200 other players" above.
- [ ] **Waving.** Proof: two tabs, on foot and from a mount, on a computer and
      with the button at phone size. In the engine since release 38, not yet
      seen in two real tabs. The inhabitants wave.
- [ ] **20 bots walk around with you.** Proof: one hour, none stuck for more
      than 10 seconds, at most half a core together. In the page since release
      38, without a server: 20 of them, 6 on a phone. The first hour, on a test
      server on this Mac: 14 % of a core and 123 MB, 16.6 of 20 moving; but 8
      got stuck for 10 s and were taken away, and 128 stood longer than 10 s,
      most of them waiting for a way. The cure is being tested.
- [ ] **Online for everyone.** Proof: two people on two networks meet on the
      public page. Needs Jake's yes for the server.

## Mac app

- [ ] **An app with an icon** that starts with a double click, with the world
      inside. Proof: it starts on this Mac with the network off. For other
      Macs it needs a signing key, which only Jake can give.
- [ ] **It remembers** where you stood, as whom, the window and the settings.
      Proof: closed and opened again at five places, once by a crash.
- [ ] **Heroes, rides, water, lifts, gliding, crates and board.** Proof: the
      page's own film, taken in the app, next to the page's.
- [ ] **Other people, names and waving.** Proof: the app and a tab meet.
- [ ] **Menu, map with travel, settings, hints, hero sheet, "Fly by itself" and
      credits.** Proof: one picture of each, and each does what it says.
- [ ] **Music.** Proof: every zone's piece plays, checked without sound.
- [ ] **It says what went wrong** and starts again after the graphics card is
      lost. Proof: both faults made on purpose.
- [ ] **Smooth:** 120 pictures a second without a late one for 10 minutes over
      all ten zones. Proof: the app's own log, on a quiet Mac.
- [ ] **At least as fast as Chrome** in the slowest corner. Proof: both
      measured in the same quiet slot.

## Zones

- [ ] **Every zone matches its original.** Proof: the whole-zone check, and
      Jake's yes to one pair of pictures for each.
- [ ] **Nine Dragon** is light enough and online as the eleventh zone. Proof:
      under 25 MB, and the slowest corner stays under 7.0 ms.

## The end

- [ ] **No unknown error report** for 48 hours after the last release.
- [ ] **All tests green** on this Mac on the last commit, and the README says
      how to build a zone. Proof: somebody new follows it once.

## Online, but not proven

These four were ticked until 24 December. They are online and played, but too
few places were looked at.

- [ ] **Ten zones in one world of 81 × 81, at full detail.** The seven test
      flights went over 2 of the 10 zones, and trees and props fell to 60% in
      them. Films of four zones show sky only in Sky Reach, and sky between
      and under Sky Reach's islands doesn't count. What counts there: the
      wall under its roads ends in a straight edge, and is open under the
      north gate. Proof: a flight over all ten zones without a hole, and
      land, trees and props at full detail in each.
- [ ] **Gliding, climbing, map, music, the spirit and eight heroes.** Only the
      music was counted: 11 pieces, tested on a stand-in page. Proof: glides
      and climbs in all ten zones, the map and the music in each on the real
      page, and every hero walking, jumping, climbing and gliding.
- [ ] **Swimming, diving, ferries, horse, camel, boar and sailboat.** Each was
      filmed in one zone, one ferry was ridden for 79 m, and only the spirit
      was filmed diving. Proof: swims in every zone with deep water, rides on
      each animal and the boat from many places, every ferry for a whole
      round, and every hero diving.
- [ ] **Two tabs in one world on one computer.** One run in 3 of the 10 zones,
      and on Cratefall's lift it came out wrong. Proof: two tabs see each
      other in all ten zones, on foot, on a mount, in the water and on a lift.

## Done

- [x] Pine Hollow's mines and Cratefall's four halls (`5a6e9da`; 18 places in
      2 zones, 64 walks, on the files of the morning release)
- [x] The Undercroft below Signal Dunes (`5a6e9da`; 9 places in 1 zone,
      14 walks, on the files of the morning release)
