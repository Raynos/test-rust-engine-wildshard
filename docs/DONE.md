# What is left until Engine 2 is finished

One box for each thing. A box is ticked only when its proof has run, and then
it names the commit. "Quiet" means that nothing else heavy runs on the Mac.
The slowest corner is the place (34,35) on the grid, next to Pine Hollow.

Every proof says three things beside its result: how many places were looked
at, in how many of the ten zones, and for loading whether each visit really
was a first one. Four times in one night a yes came from too few looks.

"Missing" says what each open box still needs. All of them were gone through
on 25 December against release 40, the files online: page `f1eb4ca8`, engine
`dc057bc6`.

## Speed

- [ ] **120 FPS in the slowest corner.** Proof: at most 7.0 ms on the graphics
      card, median of two quiet runs, same size and same detail as today.
      8.3 is the limit for 120.
      Missing: 3 ms. Release 40 takes 9.96 ms there, from one pair only.
- [ ] **120 FPS over the whole world.** Proof: a 10-minute flight through all
      ten zones in a visible Chrome window on the M5 Max, with at most 1 frame
      in 1,000 late. Needs Jake's yes for the window.
      Missing: Jake's yes, and the flight. Release 40 is too slow for it at
      two places: 13.5 ms in Driftwood's camp, 13.1 in Pine Hollow's wood.
- [ ] **200 other players.** Proof: at most 1.0 ms on the card in Glowfen and
      in the village, quiet. No number now: the old ones were taken while
      the card's clock was low, so they said more about the clock.
      Missing: a quiet measurement in both places.
- [ ] **No jumps between models.** Proof: the film of a half turn and of a fast
      flight in every zone, looked at frame by frame, shows no change.
      The first visit to every zone shows no step in the sky either; in
      Brasscap its clouds still come up to 5 seconds late (`64750a32`).
      Missing: the film of the ten zones on release 40.
- [ ] **No holes in thin things.** Posts, ropes, masts, rails, roots and
      walkways may get coarser far away, but never lose a piece. Proof: the
      cook counts every thin part at every step against its source, in all
      ten zones, and finds none broken.
      Missing: 65,371 of 1,596,953 looks at a slim part, over 17 steps, find
      it broken. 61,610 of them lie in the four zones that are still those of
      39.1 (Cratefall 23,485, Sky Reach 16,400, Mossgate 16,343, Pine Hollow
      5,382), 3,761 in the six new ones, where Glowfen has 3.
- [ ] **No flicker in leaves, smoke and mist.** Proof: ten still seconds in
      each zone differ only where something moves.
      Missing: the cures for the order of leaves and for far things that move
      aren't in release 40. In Brasscap all 3 places differ, by 500 to 862
      pixels. The other nine zones aren't filmed on 40 yet.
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
      Missing: the two hours of memory on 40, the water at those three places,
      and a count that sees the second source of sound.

## Size and loading

- [ ] **All ten zones under 240 MB.** Proof: the sum of the files online. About
      360 is possible without any change of the picture. The rest changes the
      zones, so Jake sees each pair of pictures first.
      Missing: 144 MB. The ten zone files of release 40 have 384 MB, and
      everything online together has 432.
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
      Not measured on release 40 with the sky.
- [x] **Private windows in Safari.** Proof: 10 minutes of flight, no piece
      loaded more than twice, and the page never pauses itself. `64750a32`:
      two flights of 10.4 minutes by two routes, in Safari's engine at phone
      size without a disk, both first visits, through 10 of 10 zones. No
      pause, no error. Counted by single bytes: 343.98 and 354.52 MB came
      once, 0.69 and 0.94 MB twice, nothing more often. At the end of the
      second one 5,771 pieces lay in the browser's cache.
- [ ] **32 kinds of zones.** Proof: a world with 32 different zone files flies
      with the same memory on the card, and downloads only what is around you.
      Missing: the flight. The 32 files are made, nobody has flown over them.
- [ ] **100 kinds of zones.** Proof: the same with 100. Memory in the page and
      on the card and the detail differ from the world with ten kinds by less
      than 5%. The disk stays under one fixed limit, the same for 10 and 100.
      Downloads can't be the same: with ten kinds one zone stands around you
      several times and comes once. So there the rule is: only what is around
      you, and nothing twice.
      Missing: the world with 100 files, and the flight.

## iPhone

- [ ] **60 FPS without dips at phone size** in Safari's engine, in all ten
      zones. Proof: a flight and a walk in each, no frame over 33 ms.
      Missing: both, in all ten zones.
- [ ] **The land stays fine on a phone.** In the worst place of Sky Reach its
      detail falls to 7% today. Proof: no place in ten zones under 60%.
      Missing: the count in ten zones with release 40's new rule for phones.
- [ ] **It fits a phone.** Proof: the smallest memory on the graphics card
      that turns without a coarse moment. Now about 760 MB; 298 was too few.
      Missing: 1 of 80 rests on release 40 still lacks something, in Sky Reach.
      That was counted without a browser. In the page the land at Sky Reach's
      start stands at 78 and 80 % ten seconds after quick turns, in 2 visits.
- [ ] **A real iPhone 17 Pro** opens the page, flies and walks for 10 minutes.
      Proof: Jake's phone, and no error report from it.
      Missing: Jake's ten minutes.

## On foot

- [ ] **All 28 ladders, up and down,** on and off at both ends, for the spirit
      and every hero. Proof: one table from the ladder test, no gap in it: each
      taken at its left edge, right edge and middle, standing and running, and
      a film from the page.
      On release 42's files (`eb985ad1`) 28 of 28 are right in everything, in 3
      of 3 zones that have any: Brasscap 12, Cratefall 10, Nalati 6. All 393
      starts at the edges, between them and in the middle are right, standing,
      walking and running. Cratefall's hw_scramble, the one that was wrong on
      40, has a foot 0.6 m lower: its last step down is 0.25 m instead of
      0.83. With release 40's list the same check still calls it wrong.
      27 more starts, on six ladders, have no room to stand. So people came to
      those six from the ground round them, round corners and with a jump where
      one is needed, and climbed up and down: 658 at a run, 700 at a walk.
      1,270 came out right. 54 never got to the ladder. 34 got stuck on the
      way down, on three climbing walls: 26 on hw_scramble in Cratefall, 8 on
      eyrie-2 and eyrie-3 in Nalati. They hang there as long as they press S;
      a jump or going back up helps, and nobody is lost. The places are on
      release 44's list. A drop of up to 1 m at the foot counts as a step in
      this count, not 0.7 m as in the table: 48 runners stepped down 0.7 to
      1 m at the two eyries. Broken on purpose, with nothing marked to climb,
      none come out right.
      All heroes have one body: nothing in the walker or in what moves it
      knows who one is.
      The film from the page, on release 42, has 6 of the 28 so far, all in
      Brasscap, right up and down with the spirit, Rook and the Rider; 36
      pictures looked at. A hero who goes back over the head on purpose turns
      it red.
      Missing: the cure for the three walls, and the film of the other 22 with
      the other six heroes.
- [ ] **Lifts keep you,** wherever you stand on them. Proof: ten rounds each in
      the real zones from places all over the deck, its edges too: standing,
      walking, running, on the board and jumping on late; no head in a beam;
      and a film from the page.
      What is no fault, set before the count: (1) somebody walks or runs off
      by their own will within half a metre of a stop, onto a landing where a
      way leads on; whoever only stands never may. (2) Somebody who stands is
      moved aside by at most half a metre because a beam or a ledge really
      comes through their place, and is on the deck at the end. (3) A board
      starts where its middle is over the deck. The count names beside it how
      many of the same rides would be wrong without these three.
      Counted without these three, with the walker that is online: 41 of 704
      rides wrong on release 40's files, from places all over the floor of
      the 11 lifts, ten rounds each: root-lift 16, Hollis Shaft 9,
      Consolidated 6, Powder Hoist 4, whisper-lift 3, course-lift 2,
      gallery-lift 1; Long Drop, deep-lift, Winze 2 and express-lift none.
      Release 41's files have a new root-lift: 4 of its 64, three on the board
      and one running, all from the deck's rim and lost at the upper stop. The
      other lifts are as in 40. Jumping on late: 1,246 got on at 10 lifts,
      none was lost. At the express-lift there is nowhere to jump from.
      Missing:
      - The cure in the walker. It is written and green in the lift tests, but
        not online: nobody hangs on a ledge that a lift goes down past, or
        walks onto one. It comes with release 44.
      - The 704 rides again with that cure, and the root-lift's 64 before and
        after, by the three rules.
      - Why two runners ended on the roof of the whisper-lift's cage.
      - Two boards that slide off the root-lift's rim while it rests.
      - The film from the page, all 11 lifts, on release 44.
- [ ] **Nobody gets stuck.** Proof: 600 random walks in each zone end free, and
      no open passage is closed.
      Release 40, the files online, 600 walks in each of the ten zones, among
      their real neighbours. Stuck means not 3 m away after 10 s of trying.
      Walks of 60 s (`5d61ed40`): 17 of 6,000 walkers, by the zone they began
      in Pine Hollow 8, Nalati, Signal Dunes and Driftwood 2 each, Village,
      Brasscap and Sky Reach 1 each; Glowfen, Mossgate and Cratefall none. 11
      end inside something. Walks of 15 s: 4 stuck. F frees every one of them.
      Missing: none instead of these. The limits: 107 starts in closed places
      weren't walked, though somebody did stand in 10 of them on a walk (Sky
      Reach 8, Driftwood 2). That no passage is closed was shown on
      `3ba5dcb9`, not on 40.
- [ ] **The pond in Mossgate** ends at its bank. Proof: no water over open
      ground in any zone, and pictures from below. One place is left out,
      because it is drawn open on purpose: the Maelstrom's throat in Driftwood,
      one circle of 32 m that the zone's own file names. The check says how
      many places it left out there, and where. Mossgate's pond and
      Cratefall's lake are right in release 37.
      Missing: water ends in open air at 19 places on release 40's files:
      Mossgate 17 at the steps of its brook, Pine Hollow 2 (168, 6.6, -172).
      Driftwood has none outside the circle and 126 left out in it, on its list
      of water made anew; the one online doesn't name the circle yet. With the
      circle moved by 50 m the check finds 102. The water of the other seven is
      only drawn and isn't counted. And the pictures from below.

## Rides

- [ ] **The elk** in Pine Hollow. Proof: tests, and a film of riding it.
      In release 38. Played once: H calls it, and it carries.
      Missing: the film, and clean rides. Of 538 without a page, on the file
      online, none passed a wall or fell out, but 3 end inside something and 4
      are trapped, at open cliffs of the zone. Waits for a new file of Pine
      Hollow: 41 keeps 40's, and so does 42 (`eb985ad1`), because the new
      pack, where those cliffs are closed, broke beams that are whole today
      (docs/next-cook.md, 36).
- [x] **The flying ship** in Sky Reach. Proof: it lands at three islands, and
      never flies through one. In release 38. Played once: H calls it in the
      air, it flies, and it stops at a rock.
      `dc057bc6`, the file online, flown without a page: it lands on 33 of
      38 islands, at 84 of 91 places. In 200 flights of a minute, 176 km, no
      step of it was inside anything. Before `9f1a17a6` 4,168 of 720,000 were.

## Other people

- [x] **Shared crates.** Proof: two tabs, one pushes, the other sees it, and
      somebody who comes later finds it in the same place. `073f550f`, on
      release 40's page and files, one push in each of the two zones that have
      loose crates. Compared one by one: Brasscap 1 crate, Driftwood 2. In the
      other tab they are 1 to 4 mm off, for who comes later 0. All that was
      pushed belongs to these three (a first run left 0.33 m unexplained in
      Driftwood; one with `586262cd` leaves 0). Films: two-tabs-<zone>.jpg. With
      crates not told by the server every line about them goes red; that fault
      also kept them from the second tab, not only from who came later.
- [ ] **Others look right:** boats follow the waves, riders lean, and nobody
      starts as a pale figure. Proof: pictures from two tabs.
- [ ] **Names over heads.** Proof: two tabs, readable at 40 m, hidden behind
      a wall, and still at most 1.0 ms for 200 players.
      Over the inhabitants since release 38.
      Missing: two tabs, 40 m, a wall, and the cost of 200.
- [x] **Waving.** Proof: two tabs, on foot and from a mount, on a computer and
      with the button at phone size. `b6ac299b`, on release 40's page and files:
      11 of 11 waves seen in the other tab, the arm up in the picture, in 4 of
      the ten zones: on foot and with the button in Village, Nalati, Driftwood
      and Cratefall, from a horse in all but Driftwood. Films:
      two-tabs-<zone>.jpg. With waves dropped by the server the check goes
      red, on foot and from the horse; the button wasn't tried that way.
      Left over: from Driftwood's boat the wave arrives too, but in the two
      pictures no arm goes up.
- [x] **20 bots walk around with you.** Proof: one hour, none stuck for more
      than 10 seconds, at most half a core together. In the page since release
      38, without a server: 20 of them, 6 on a phone. `dc057bc6`, on the files
      online, three hours by a clock of its own: none stuck, 6.8 s at most,
      and nobody stood longer than 9.0 s. In the hour counted by place they
      were in 9 of the 10 zones, not in Glowfen. The program needed at most
      331 s for an hour, with the server's part. About 30 times an hour one
      who finds no way leaves and comes in anew. The hour before the cure, on
      a server, came out wrong: 8 stuck for 10 s.
- [ ] **Online for everyone.** Proof: two people on two networks meet on the
      public page.
      Missing: the server's public address, then the meeting.
      The server has to be built from the same source as each release: it
      doesn't let in a page with other messages or other rules of movement.

## Mac app

Missing for all nine: the app isn't on main and in no release. It stands on
branches of its own.

- [ ] **An app with an icon** that starts with a double click, with the world
      inside. Proof: it starts on this Mac with the network off. For other
      Macs it needs a signing key, which only Jake can give.
      The start with the network off is right on `97ebdc73`, without a window
      and with the world of release 42: with the network blocked for the app
      alone it starts from its own world, and all ten zones are there, one
      place in each, 150 m flown, no error. The block was checked too: with it
      a try at this Mac and one outside fail, without it both succeed.
      Missing: the double click with its real window, the release, and for
      other Macs the signing key.
- [ ] **It remembers** where you stood, as whom, the window and the settings.
      Proof: closed and opened again at five places, once by a crash.
      Missing: the five places.
- [ ] **Heroes, rides, water, lifts, gliding, crates and board.** Proof: the
      page's own film, taken in the app, next to the page's.
      Missing: the film.
- [ ] **Other people, names and waving.** Proof: the app and a tab meet.
      Missing: the meeting.
- [ ] **Menu, map with travel, settings, hints, hero sheet, "Fly by itself" and
      credits.** Proof: one picture of each, and each does what it says.
      Missing: the pictures.
- [ ] **Music.** Proof: every zone's piece plays, checked without sound.
      Missing: the check.
- [ ] **It says what went wrong** and starts again after the graphics card is
      lost. Proof: both faults made on purpose.
      Missing: both faults.
- [ ] **Smooth:** 120 pictures a second without a late one for 10 minutes over
      all ten zones. Proof: the app's own log, on a quiet Mac.
      Missing: the ten minutes.
- [ ] **At least as fast as Chrome** in the slowest corner. Proof: both
      measured in the same quiet slot.
      Missing: the measurement.

## Zones

- [ ] **Every zone matches its original.** Proof: the whole-zone check, and
      Jake's yes to one pair of pictures for each.
      Missing: the check on release 40's files, and Jake's ten yeses.
- [ ] **Nine Dragon** is light enough and online as the eleventh zone. Proof:
      under 25 MB, and the slowest corner stays under 7.0 ms.
      Missing: a small enough file. The last cook had 267 MB.

## The end

- [ ] **No unknown error report** for 48 hours after the last release.
      Missing: the 48 hours. Release 40 went online on 25 December at 00:24.
- [ ] **All tests green** on this Mac on the last commit, and the README says
      how to build a zone. Proof: somebody new follows it once.
      Missing: somebody new. On `dc057bc6` 846 tests are green, 0 red, and
      8 left out.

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
      Missing: that flight on release 40.
- [ ] **Gliding, climbing, map, music, the spirit and eight heroes.** Only the
      music was counted: 11 pieces, tested on a stand-in page. Proof: glides
      and climbs in all ten zones, the map and the music in each on the real
      page, and every hero walking, jumping, climbing and gliding.
      Missing: all four counts.
- [ ] **Swimming, diving, ferries, horse, camel, boar and sailboat.** Each was
      filmed in one zone, one ferry was ridden for 79 m, and only the spirit
      was filmed diving. Proof: swims in every zone with deep water, rides on
      each animal and the boat from many places, every ferry for a whole
      round, and every hero diving.
      Missing: the swims, the rides and the dives.
- [x] **Two tabs in one world on one computer.** Proof: two tabs see each
      other in all ten zones, on foot, on a mount, in the water and on a lift.
      `586262cd`, on release 40's page and files, each tab against the other's
      own place. On foot in ten zones: at most 6 mm off. On a mount in ten: at
      most 6 mm, in Sky Reach one way 15 cm. In the water in Pine Hollow,
      Mossgate and Driftwood: at most 6 mm; in the other seven no water deep
      enough to swim was found. On one moving lift, raft or ship in each of
      seven zones, 7 to 12 s: at most 2 cm off on the deck; Village, Nalati
      and Signal Dunes: none here. Films: two-tabs-<zone>.jpg. With places
      told 2 m wrong by the server every line on foot and on a mount goes red
      (tried in Cratefall; not tried on a lift or in the water).

## Done

- [x] Pine Hollow's mines and Cratefall's four halls (`5a6e9da`; 18 places in
      2 zones, 64 walks, on the files of the morning release)
- [x] The Undercroft below Signal Dunes (`5a6e9da`; 9 places in 1 zone,
      14 walks, on the files of the morning release)
