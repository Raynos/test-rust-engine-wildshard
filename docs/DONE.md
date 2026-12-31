# What is left until Engine 2 is finished

One box for each thing. A box is ticked only when its proof has run, and then
it names the commit. "Quiet" means that nothing else heavy runs on the Mac.
The slowest corner is the place (34,35) on the grid, next to Pine Hollow.

Every proof says three things beside its result: how many places were looked
at, in how many of the ten zones, and for loading whether each visit really
was a first one. Four times in one night a yes came from too few looks.

Under the title of each open box stands who has it, when its proof will be in
this file, and the one thing it still needs. An hour is a plan, not a promise.
"Missing" says more, where there is more to say.

Online is release 62.1 since 31 December, 12:48, page `8ce9d28b`. Release 62 came on 31 December at 08:20, page `57286481`. Release 61.3 came on 30 December at 16:02, page `6a6c0c0d`. Release 61.2 came on 30 December at 15:06, page `8e8ee68f`. Release 61.1 came on 30 December at 08:37, page `529e4363`. Release 61 came on 30 December at 05:16, page `80885d68`. Release 60.9 came on 30 December at 04:15, page `172e5328`. Release 60.8 came on 29 December at 22:30, page `3f7b886a`. Release 60.7 came on 29 December at 22:05, page `3f7b886a`. Release 60.6 came on 29 December at 20:31, page `9c7a89cd`. Release 60.5 came on 29 December at 18:37, page `93e06b01`. Release 60.4 came on 29 December at 16:49, page `4d0ebc95`. Release 60.3 came on 29 December at 14:29, page `c6b02595`. Release 60.2 came on 29 December at 13:23, page `462b53ce`. Release 60.1 came on 29 December at 13:01, page `462b53ce`. Release 60 came on 29 December at 11:35, page `0b0469f0`. Release 59.1 came on 29 December at 09:51, page `cdb7dc2e`. Release 59 came on 29 December at 08:46, page `75b63655`. Release 58.1 came on 29 December at 07:32, page `47980f63`. Release 58 came on 29 December at 05:40, page `2c56cf99`. Release 57 came on 29 December at 03:24, page `eb7e264d`. Release 56.1 came on 29 December at 00:40, page `bf3f2669`. Release 56 came on 28 December at 22:30, page `b281349e`. Release 55 came on 28 December at 21:28, page `31be1f93`. Release 54 came on 28 December at 19:15, page `f3896bf5`. Release 53.5 came on 28 December at 18:34, page `ae97ba81`. Release 53.4 came on 28 December at 17:48, page `4f3808ec`. Release 53.3 came on 28 December at 17:04, page `6e3759c4`. Release 53.2 came on 28 December at 16:46, page `a7d9ae34`. Release 53.1 came on 28 December at 15:46, page `0279bfb6`. Release 53 came on 28 December at 09:50, page `9d06d7b6`. Release 52.1 came on 28 December at 02:07, page `ce81c77e`. Release 52 came on 28 December at 01:43, page `688cc2cb`. Release 51.3 came on 27 December at 21:31, page `2f2e1f88`. Release 51.2 came on 27 December at 18:53, page `a29a9bac`. Release 51.1 came on 27 December at 17:34, page `1874895c`. Release 51 came the same day at 15:55, page `dad473ff`. Release 50 came the same day at 11:15, page `194668ba`, with 49's zone
files. Release 49 came the same day at 09:05, page `06da2cd4`, with a new file
for Pine Hollow: 1,800 walks in it, no worse than before, and nobody is held in
the cleft at the pond any more. The other nine zones are 48's. Release 48 came the
same day at 01:13, with new files for Brasscap and Pine Hollow.
Release 47 came on 26 December at 21:25, release 46 at 18:53, and
release 45 at 07:09, with engine and page `2e485a4f`. In 45 the Village and Signal Dunes were cooked
anew, so there only the walks count that were done again: 1,800 in each of the
ten zones, and no zone is worse beyond chance. In Glowfen only
shader texts changed since release 42. The other five have release 44.1's files,
byte for byte, and those are release 42's but for the texts of five shaders in
Driftwood. So in these six zones what was counted about climbs, rides, water
and holes still counts. A number from an older release says so.

## Speed

- [ ] **120 FPS in the slowest corner.**\
      Who: Prices. When: 26 December, 18:00; not today, because the 4 ms have
      to be found first. Needs: 3 ms less, then two quiet runs.\
      Proof: at most 7.0 ms on the graphics card, median of two quiet runs,
      same size and same detail as today.
      8.3 is the limit for 120.
      Missing: 3 ms. Release 40 took 9.96 ms there, from one pair only. Nobody
      has measured this corner since.
- [ ] **120 FPS over the whole world.**\
      Who: Prices, then Jake. When: no hour yet; Pine Hollow's wood comes
      first. Needs: the wood under 8.3 ms; then it waits for Jake: the yes to a
      window.\
      Proof: a 10-minute flight through all ten zones in a visible Chrome
      window on the M5 Max, with at most 1 frame in 1,000 late. Needs Jake's
      yes for the window.
      Missing: Jake's yes, and the flight. Pine Hollow's wood is too slow for
      it: 11.5 ms when last measured. Driftwood's camp has come down from 12.6
      to about 6.9 ms with release 44.1.
- [x] **200 other players.**\
      Proof: at most 1.0 ms on the card in Glowfen and in the village, quiet.
      On release 44's page (`8880352b`), 1280 x 720, reckoned at the card's
      full clock of 1620 MHz, nobody else at the card, all our own jobs
      resting. In 2 of the ten zones, one place in each.
      Glowfen, 26 December, 00:11, load 5: 0.95 ms, three runs with the 200 and
      three with nobody, in turns.
      The Village, twice: 0.98 ms on 25 December at 19:15 (three runs with the
      200, load 7) and 0.99 ms on 26 December at 00:12 (two runs, load 4 to 5).
      The worst single run was 0.997 ms. That is under 1.0, but not by much.
      Everybody drawn twice on purpose, in the Village at 19:15: 1.20 ms, and
      the check turned red. The fault was not tried in Glowfen.
      Glowfen's number is reckoned, not read off: its night is so light that
      the card ran at only about 640 MHz with nobody and 1475 with the 200.
      Clocks were compared, not times. Over all our runs they hardly change
      with the speed: 0.71 to 0.75 million with nobody, 2.21 to 2.27 with the
      200. The worst pair of these makes 0.97 ms. Nobody's scene was never
      measured at full speed there.
      The 200 stand around the player, half of them ride, and only a part is in
      the picture; the zone was drawn alone, without its neighbours.
- [ ] **No jumps between models.**\
      Who: Films. When: 26 December, 12:00. Needs: the first visits to ten
      zones, for the sky; the flight is in line for tonight.\
      Proof: the film of a half turn and of a fast flight in every zone, looked
      at frame by frame, shows no change.
      The first visit to every zone shows no step in the sky either; in
      Brasscap its clouds still come up to 5 seconds late (`64750a32`).
      Missing: the film of the ten zones on release 44, and the sky on first
      visits.
- [ ] **No holes in thin things.**\
      Who: Zones. When: not today, because the zones have to be cooked
      anew. Needs: steps of a model that open no holes.\
      Posts, ropes, masts, rails, roots and walkways may get coarser far away,
      but never lose a piece. Proof: the cook counts every thin part at every
      step against its source, in all
      ten zones, and finds none broken.
      Missing: counted on release 40's files, 65,371 of 1,596,953 looks at a
      slim part, over 17 steps, find it broken. 61,610 of them lie in the four
      zones that were still those of 39.1 (Cratefall 23,485, Sky Reach 16,400,
      Mossgate 16,343, Pine Hollow 5,382), 3,761 in the six new ones, where
      Glowfen has 3.
- [ ] **No flicker in leaves, smoke and mist.**\
      Who: Prices. When: no hour yet; not today, because the 4 ms come first.
      Needs: the cause of what still flickers in Pine Hollow and Signal Dunes.\
      Proof: ten still seconds in each zone differ only where something moves.
      In leaves alone, by a rule of its own (at most 2.4 pixels a moment that
      change without moving), two places in each of ten zones, before release
      42 went out: seven zones hold it (`417d100a`). Driftwood's ember has 2.5.
      On release 42's page (`eb985ad1`) Pine Hollow has 123 in its stand and 15
      under its boughs, Signal Dunes 19 at its pool.
      Missing: a cure for these, then ten still seconds in all ten zones where
      nothing differs but what moves, smoke and mist too. On release 40 all 3
      places in Brasscap differed, by 500 to 862 pixels. Release 43 isn't
      filmed.
- [ ] **Still good after 30 minutes.**\
      Who: Films. When: no hour yet; not on 26 December at 12:00, because
      release 45 goes online earlier and the two hours at the card had no turn
      before it. Needs: that run, in Village and in Sky Reach with nothing
      attached to the page (branch `memory-run`).\
      Proof: one page open for 30 real minutes in each of the ten zones; the
      picture at second 1800 looks as good as at minute 1, no late frames, the
      music unchanged, and memory stops rising within two hours in Village and
      Sky Reach (after the browser has tidied up). Faults put in on purpose
      turn red. `63bc7c7f`, 10 places in 10 zones: nothing builds up in the
      picture, no late frames, the music is the same.
      Memory, on a page made for release 45 (`8405f171`), 26 December: neither
      right nor wrong yet, because our own measuring made the page grow. It
      copied the engine's table of the last pictures out of the page again and
      again, and the page keeps the room for such a copy.
      Measured that way, the page didn't stop rising. Two hours at 9 pictures a
      second, the Village twice and Sky Reach once: 0.40 to 0.42 MB a minute,
      where 0.1 is allowed. About half of that isn't explained. Ten minutes in
      Sky Reach at 120 pictures a second: 3.1 MB a minute, and 2.9 on release
      44.1, so release 45 is no worse than what is online.
      With nothing attached to the page, Sky Reach at 120 pictures a second
      went from 577 to 578 MB in 2.6 minutes, too short to say more: single
      readings differ by up to 4 MB. The table itself does belong to the page.
      By its size in the code it ends at 25 MB, after some 18 minutes at that
      rate.
      A leak put in on purpose had turned the check red in the rehearsal, with
      the old way of measuring.
      At second 1800 the water was wrong in three zones (`81cb582c`). On
      release 44.1's files, 25 December, and on the page made for release 45,
      26 December, pictures looked at: Mossgate's mill race and Brasscap's
      river are right now, the river at two places on the 26th. At one of them
      the check says that the river moves a third less by then, on both days;
      in the picture it's another part of the pattern, with lines as wide and
      as sharp as before. In Pine Hollow the waterfall moves a third less by
      then, and the river turns to fine grain where its way changes. With their
      cures in a new file (`4ab862be`), on the same page made for release 45,
      both are right at second 1800: the grain is gone, and by the card's
      pictures the waterfall moves as much as at minute 1. That file is online
      since release 45.
      A second source of sound put in on purpose wasn't counted in that first
      run.
      Counted from outside the page now, on release 44's page (`8880352b`), 25
      December, drawn in software: one source at the start, in three zones
      after a change, on the map, in the menu and back, and with the tab away
      and back, also in the middle of a change. During a change there are two,
      for 2.15 seconds at most. The browser wouldn't hide a real tab without a
      window, so the page was only told that it was hidden. Broken on purpose,
      each turned the count red: a second source, a second output, a media
      element, and the page's own stop taken out.
      The same count for 30 minutes in each of the ten zones, 26 December,
      02:48 to 04:57, one place each, standing still, on the same page and
      drawn in software: from the first look to the last of 180 exactly one
      source, begun once and never ended, one output, no media element. A
      second source put in on purpose turned a page of two minutes red. The
      page for release 45 plays with the same program (`music.js`).
      Missing: memory that stops rising.

## Size and loading

- [ ] **All ten zones under 240 MB.**\
      Set aside: on 26 December Jake said of 392 MB "its enough for now". The
      goal wasn't reached. On the 27th Jake asked for it again: it comes after
      release 50, with the city's new packing.\
      Proof: the sum of the files online. About 360 is possible without any
      change of the picture. The rest changes the zones, so Jake sees each pair
      of pictures first.
      Missing: 151 MB. The ten zone files of release 44.1 have 390.7 MB, and the
      music, the heroes and the page come on top.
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
      Not measured with the sky since.
- [x] **Private windows in Safari.** Proof: 10 minutes of flight, no piece
      loaded more than twice, and the page never pauses itself. `64750a32`:
      two flights of 10.4 minutes by two routes, in Safari's engine at phone
      size without a disk, both first visits, through 10 of 10 zones. No
      pause, no error. Counted by single bytes: 343.98 and 354.52 MB came
      once, 0.69 and 0.94 MB twice, nothing more often. At the end of the
      second one 5,771 pieces lay in the browser's cache.
- [ ] **32 kinds of zones.**\
      Who: Films. When: with release 46's page, in the night of 26 December or
      on 27 December; moved from 26 December, 06:00 and then 17:00, because the
      flight at 04:15 had a busy Mac, and release 45's page can only end wrong:
      it lacks the cure for the downloads. Needs: that page, and a quiet Mac
      for nine kinds three times and 32 once.\
      Proof: a world with 32 different zone files flies with the same memory on
      the card, and downloads only what is around you.
      Flown on release 44's page (`8880352b`), 26 December, 04:15, load 64 to
      78, at 3456 x 2234: nine kinds twice, then 32, each a first visit. All 32
      zones came, no error of the card, nothing left out of the picture, the
      same detail.
      Memory on the card at its highest: 4,211 and 4,900 MB with nine kinds,
      4,302 with 32. The same world twice differs by 16%, and 5% is allowed, so
      this shows nothing either way.
      What counts as around you: before one can fly, only the 5 x 5 cells round
      the start, and from outside nothing, not even a zone's first look. After
      that, detail may come from everywhere if the world fits on the disk.
      Downloads: 547 MB in all, and the 32 zones along the way are 535 MB; no
      zone came twice. Before one could fly it was 421 MB, 388 without the
      zones outside; the 23 zones round the start are 377. So 32 MB came from
      nine zones outside, and that's wrong. Their first looks have 8 MB, the
      rest is detail.
      The page allows detail from everywhere at any time if all files of the
      world fit on its disk (1 GB), and these 32 do. Counted without the card:
      with 32 kinds detail came from eight zones outside, with 100, which don't
      fit, from none, but 75 MB of first looks from 75 zones.
      Missing: memory on a quiet Mac, and nothing from outside before one can
      fly. Release 45 doesn't have that cure yet, release 46 is to bring it.
- [ ] **100 kinds of zones.**\
      Who: Release. When: no hour yet; not today. Needs:
      memory that stays the same with 100 kinds.\
      Proof: the same with 100. Memory in the page and on the card and the
      detail differ from the world with ten kinds by less than 5%. The disk
      stays under one fixed limit, the same for 10 and 100. Downloads can't be
      the same: with ten kinds one zone stands around you several times and
      comes once. So there the rule is: only what is around you, and nothing
      twice.
      Missing: memory that stays the same, and the flight. The world with 100
      files is made, nobody has flown over it.

## iPhone

- [ ] **60 FPS without dips at phone size** in Safari's engine, in all ten
      zones.\
      Who: Films. When: 26 December, 18:00; not today, because the 4 ms have
      to be found first. Needs: the film of ten zones, 14 minutes at the card.\
      Proof: a flight and a walk in each, no frame over 33 ms.
      Missing: both, in all ten zones.
- [ ] **The land stays fine on a phone.**\
      Who: Phone. When: no hour yet; the count is there since 25 December, and
      the cure in release 45 isn't enough. Needs: a cure for the
      middle of Sky Reach that leaves no view under 60%.\
      In the worst place of Sky Reach its detail fell to 7% before. Proof: no
      place in ten zones under 60%.
      Counted without the card on release 44's files, at rest: 29,184 views, in
      two cells of each of the ten zones (the Village one), upright and
      sideways, at 64 points, 3 heights and 4 directions, with the rows of the
      picture that the page draws. 70 views are under 60%, all in Sky Reach: 38
      upright, the lowest at 39%, and 32 sideways, the lowest at 46%. The
      lowest of both are at the same place, 2 m above the ground at (-35, -7,
      35). In the other nine zones every view has 100%.
      1,335 views hadn't come to rest when they were counted, 940 of them in
      Cratefall, none in Sky Reach. 37 of the 64 points in Sky Reach have no
      land under them and count all the same.
      Broken on purpose, by taking away one rule, zones that are right turned
      red: upright, in one cell each, 40 of 768 views in Brasscap and 12 in
      Cratefall, but none in Pine Hollow.
      With the cure in release 45, counted the same way after 6
      seconds of rest: 15 of 29,184 views stay under 60%, 8 upright and 7
      sideways, all in Sky Reach, the lowest at 53%. Without it, on the same
      main, 68.
      On the page, at the card, 12 seconds of standing still at five of the bad
      views in Sky Reach: with today's streaming 39 to 51% at four of them and
      12% at the fifth. With the cure the four sideways ones have 57, 57, 60
      and 15%. The last one is worse than the count says, and why isn't known.
      Missing: a cure that is enough, the reason for that one view, and more
      than one fast flight in each cell.
- [ ] **It fits a phone.**\
      Who: Phone. When: no hour yet; not today, because there is no cure to
      measure. Needs: a fast half turn without a coarse moment.\
      Proof: the smallest memory on the graphics card that turns without a
      coarse moment. Now about 760 MB; 298 was too few. On release 42 with the
      small memory nothing was missing at any of 77 rests in ten zones, counted
      without a browser. On the page the land at Sky Reach's start stands at
      100 % after quick turns, in 2 of 2 visits; before it was 78 and 80.
      Missing: the turn itself. In a half turn of 0.5 s some shapes are up to
      6.6 pixels off, and it takes up to 1.5 s until the last one is right.
      There is no cure yet that keeps the memory as it is.
- [ ] **A real iPhone 17 Pro** opens the page, flies and walks for 10 minutes.\
      Dropped: on 26 December Jake said it isn't needed. It was never tried, so
      the box stays open, but nobody works on it.\
      Proof: Jake's phone, and no error report from it.

## On foot

- [ ] **All 28 ladders, up and down,** on and off at both ends, for the spirit
      and every hero.\
      Who: Ladders and lifts. When: 26 December, 21:00, with release 45; not
      today, because climbs still go wrong at three walls in Nalati. Needs: all
      28 right for people who come running, then the film.\
      Proof: one table from the ladder test, no gap in it: each taken at its
      left edge, right edge and middle, standing and running, and a film from
      the page.
      On release 42's files (`eb985ad1`) 28 of 28 are right in everything, in 3
      of 3 zones that have any: Brasscap 12, Cratefall 10, Nalati 6. All 393
      starts at the edges, between them and in the middle are right, standing,
      walking and running. Cratefall's hw_scramble, the one that was wrong on
      40, has a foot 0.6 m lower: its last step down is 0.25 m instead of
      0.83. With release 40's list the same check still calls it wrong.
      27 more starts, on six ladders, have no room to stand. So people came to
      those six from the ground round them, round corners and with a jump where
      one is needed, and climbed up and down: 658 at a run, 700 at a walk.
      With release 44's walker, on the files that stay online, the table is as
      before, 28 of 28, and 1,302 of these 1,358 climbs come out right. 54
      never got to the ladder and have no verdict. 2 get stuck on the way down,
      both walkers in Nalati who went up eyrie-2 and came down on the ledge
      beside eyrie-3, at (-126, 73.9, -197): they hang there while they press
      sideways against the rock too, S alone gets them down. With release 42's
      walker 34 got stuck, 26 of them on hw_scramble. From the top 540 of 540
      come down, on 26 of the 28; on chimney_2 and walk_4 there is no room to
      start there. A drop of up to 1 m at the foot counts as a step in this
      count, not 0.7 m as in the table: 56 runners stepped down 0.7 to 1 m.
      Broken on purpose, with nothing marked to climb, none came out right
      (tried with 42's).
      The 1,358 climbs are on six of the 28 ladders and walls. A seventh,
      eyrie-1 in Nalati, shows 24 of 315 wrong, 23 of them at a walk: most
      touch the rock 4 to 6 cm deep while they climb, where 2 cm is the limit,
      and one didn't find the way down from the top until they pressed S alone.
      Nobody is stuck for good. In that run a trial version of eyrie-3's wall
      stood next door. The other 21 haven't been tried yet with people who come
      running.
      All heroes have one body: nothing in the walker or in what moves it
      knows who one is.
      The film from the page, on release 42, has 6 of the 28 so far, all in
      Brasscap, right up and down with the spirit, Rook and the Rider; 36
      pictures looked at. A hero who goes back over the head on purpose turns
      it red.
      The ledge beside eyrie-3 no longer holds or drops anybody in release 45
      (`2e485a4f`): on the finished page, at the card, 12 tries in 1 of 10
      zones, down past it with S and a sideways key, and nobody fell; on
      release 44.1 4 of the same 12 did.
      Missing: all 28 with people who come running, on release 45's files; a
      cure for eyrie-1; the hollow at hw_scramble's right edge, whose cure in
      the zone's list of walls isn't proven yet; and after that the film of
      all 28 on release 45's page, with the spirit and all eight heroes. The
      six from release 42 don't count any more, because the walker has
      changed.
- [ ] **Lifts keep you,** wherever you stand on them.\
      Who: Ladders and lifts. When: 26 December, 21:00, with release 45; not
      today, because 5 of 704 rides are still wrong. Needs: a cure for these
      five.\
      Proof: ten rounds each in the real zones from places all over the deck,
      its edges too: standing, walking, running, on the board and jumping on
      late; no head in a beam; and a film from the page.
      What is no fault, set before the count: (1) somebody who gives way to a
      beam or a ledge that really comes through their place is moved aside by
      at most half a metre, and is on the deck at the end. (2) A board starts
      where its middle is over the deck. A third rule, for people who walk off
      by their own will at a stop, is gone: no ride needed it.
      Counted with release 44's walker, on the zone files that stay online: all
      11 lifts, in 4 of 10 zones, ten rounds each, 5 of 704 rides wrong. With
      release 42's walker it was 30 on the same files. The other nine lifts
      have none. Of 1,928 late jumps 1,238 got on, and nobody who got on lost
      the lift; at the express-lift there is nowhere to jump from.
      The five: two boards on the outermost rim of Mossgate's root-lift slide
      off and fall 83 and 86 m; they land unharmed, but the lift didn't keep
      them. Three people who only stand on Cratefall's course-lift are pushed
      0.52 to 0.55 m aside. They stay on the deck.
      The better walker is online with release 44 all the same.
      Missing:
      - Mossgate's next cook, with a strip of deck outside the root-lift's rail
        filled, up to 0.35 m wide. The two boards started on it, and so did all
        who got on at the foot and lost the lift on the way up, in 5 of 16
        tries. The cure is written (`1a2cd44b`), not cooked and not ridden.
      - A cure for the course-lift's push.
      - The 704 rides again after that, and new with them people who get on the
        root-lift at its foot from all sides, since the 704 didn't show this.
      - The film from the page, all 11 lifts, on release 45.
- [ ] **Nobody gets stuck.**\
      Who: Mac app, for the clefts in Pine Hollow. When: no hour yet, because
      Pine Hollow has to be cooked anew. Needs: lids over its narrow clefts.\
      Proof: 600 random walks in each zone end free, and no open passage is
      closed.
      Release 40's files, 600 walks in each of the ten zones, among
      their real neighbours. Stuck means not 3 m away after 10 s of trying.
      Walks of 60 s (`5d61ed40`): 17 of 6,000 walkers, by the zone they began
      in Pine Hollow 8, Nalati, Signal Dunes and Driftwood 2 each, Village,
      Brasscap and Sky Reach 1 each; Glowfen, Mossgate and Cratefall none. 11
      end inside something. Walks of 15 s: 4 stuck. F frees every one of them.
      Release 44, the files online, walks of 15 s: 10 of 6,000 stuck, in Pine
      Hollow 7, Cratefall 2 and Nalati 1, as in 43. F frees every one of them.
      4 went through the ground, all in Sky Reach. In the Village nobody got
      stuck, but 29 walks got nowhere for a while and were set down a little
      further on; the limit was 26, so 44 went out with a named exception.
      1,800 walks with the same dice on both files had 61 of those in 44 and 55
      in 43. The walks of 60 s weren't repeated since 40.
      One place in Driftwood where the play test stood still for 21 s, on
      release 44's file (`8880352b`): in the camp, under the front edge of the
      red awning, feet at (-72.0, 2.4, 100.7). Whoever walks out towards the
      fire there stops dead with nothing in sight, and a jump doesn't help;
      west and the back are free. By the rule above nobody is stuck: 0 of 120
      walks from there, the slowest away after 7.6 s. But walkers were set down
      further on 51 times. Probably the cloth hangs lower than a body is tall;
      that isn't proven.
      Missing: none instead of these. Pine Hollow's narrow clefts need lids,
      and those need a new cook of the zone. The limits: 107 starts in closed
      places weren't walked, though somebody did stand in 10 of them on a walk
      (Sky Reach 8, Driftwood 2). That no passage is closed was shown on
      `3ba5dcb9`, not since.
- [ ] **The pond in Mossgate** ends at its bank.\
      Who: Water. When: not today, because two zones need new water.
      Needs: water that ends at its bank at 19 places.\
      Proof: no water over open ground in any zone, and pictures from below.
      One place is left out, because it is drawn open on purpose: the
      Maelstrom's throat in Driftwood, one circle of 32 m that the zone's own
      file names. The check says how many places it left out there, and where.
      Mossgate's pond and Cratefall's lake are right in release 37.
      Missing: water ends in open air at 19 places on release 42's files, which
      43 keeps: Mossgate 17 at the steps of its brook, Pine Hollow 2 (168, 6.6,
      -172). Driftwood has none outside the circle and 126 left out in it. With
      the circle moved by 50 m the check finds 102. The water of the other
      seven is only drawn and isn't counted. And the pictures from below.

## Rides

- [ ] **The elk** in Pine Hollow.\
      Who: Films. When: no hour yet, because it waits for the second of two new
      files of Pine Hollow, and that one has none. Needs: that file, then the
      film.\
      Proof: tests, and a film of riding it. In release 38. Played once: H
      calls it, and it carries.
      Missing: the film, and clean rides. Of 538 without a page, on the file
      online, none passed a wall or fell out, but 3 end inside something and 4
      are trapped, at open cliffs of the zone. Waits for a new file of Pine
      Hollow: 41, 42 and 43 all keep 40's, because the new pack, where those
      cliffs are closed, broke beams that are whole today (docs/next-cook.md,
      36). The next file, for release 46, only cuts the sprays on the trees and
      changes nothing for the elk. The one after it closes the cliffs; before
      that the clefts between them (docs/next-cook.md, 34) are looked at in
      three places.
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
- [x] **Others look right:** boats follow the waves, riders lean, and nobody
      starts as a pale figure.
      Proof: pictures from two tabs.
      On release 44's page (`8880352b`), 25 December, with three tabs on this
      Mac, in 3 of 10 zones, Village, Cratefall and Nalati, pictures looked at.
      Riders lean: one bend in each zone, seen from the other tab. Nobody is
      pale: somebody who comes later sees the two others fade in with their own
      look after 0.75 to 1.25 s, and the pale spirit in none of 13 pictures
      over 3 s. Broken on purpose in Cratefall, both checks turned red: the
      rider rides straight on, and the others begin as the spirit.
      The boat on the waves, on release 45's page and files (`2e485a4f`), 26
      December, with three tabs on this Mac at the card, in Driftwood, the
      zone with the sailboat, one place, pictures looked at: for the other tab
      the boat goes up and down by 0.58 m with the water. There a rider leans
      too, and nobody is pale in the first 3 s. The boat's check wasn't broken
      on purpose on this page.
      Left over: only near boats ride the waves, up to about 29 m away. Further
      out they stay at the height of the still sea. Every tab has its own waves.
- [x] **Names over heads.**
      Proof: two tabs, readable at 40 m, hidden behind a wall, and still at
      most 1.0 ms for 200 players.
      Over the inhabitants since release 38.
      On release 44's page (`8880352b`), 25 December, with two tabs on this
      Mac, in 2 of 10 zones, pictures looked at. In the Village the name can be
      read at 5 m and, in both tabs, at 40 m; it is gone at 46 m and behind a
      house at 12.7 m, and back after one step out. The same in Cratefall, but
      for the 46 m: there the other one stayed at 40 m on purpose, and that
      check turned red. With everybody called the same, all three checks for a
      name turned red. The check behind the wall was broken on purpose on
      release 42 only.
      The cost of 200 people with their names, at 1280 x 720, reckoned at the
      card's full clock: 0.97 ms in the Village on a quiet Mac and 0.91 ms in
      Glowfen on a busy one, two runs each. The names alone are too small to be
      measured; some 20 of them show at once. Everybody drawn twice on purpose:
      1.23 ms, and the check turned red.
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
- [ ] **Online for everyone.**\
      The address is on since 26 December, 12:02:
      <https://rust-engine-test.wildshard.io>. Needs: somebody at home elsewhere.\
      Proof: two people on two networks meet on the public page.
      Seen there on 26 December, all from one Mac, in Driftwood, with release 45:
      two tabs, and later a third one, have each other on foot, on a mount, in
      the water, in a boat and on the ferry, 0.2 to 0.6 cm off at rest and 4.6 cm
      in the mean on the moving ferry; 20 of 21 checks right. In the last one a
      pushed crate lay 6.4 cm apart for A and B at the moment of looking, and in
      one place for whoever came later. A tab and the Mac app have each other
      too, wave, and read each other's name; 10 of 12 checks right. The other two
      only count pixels in a picture that was still getting sharper: the raised
      hand is there in the film, and at 46 m no name is.
      GitHub's page has no people, by Jake's choice, but a button that leads to
      the page that has them (in release 46).
      Jake tried it too, on 26 December with two Chromes: "it worked".
      Missing: the second network.
      The server has to be built from the same source as each release: it
      doesn't let in a page with other messages or other rules of movement.

## Mac app

The app is on main since 25 December (`7e726805`), with release 44's world. Its
build is called `870889d0`; on main that is `3a17bc61`, file for file. For other
people to have it, it still needs the signing key.

Release 45's app is build `c681597b`, on main since 26 December. On that day,
07:19 to 07:34, the app was measured in a real window for the first time, on an
M5 Max with macOS 26 and with no other work of ours on the card. What was seen
then stands under each box as "in a window".

- [x] **An app with an icon** that starts with a double click, with the world
      inside (`c681597b`).\
      Proof: it starts on this Mac with the network off. Until 26 December the
      box also asked for other Macs. Jake then chose to have it alone, so it
      needs no signing key.
      On `2d6d8789` (`7b5eca5d` on main), with the world of release 44.1, 25
      December, 20:54, without a window: with the network blocked for the app
      alone it starts from its own world, and all ten zones are there, one
      place in each, 150 m flown, no error, no failed shader. The longest
      arrival was Cratefall with 19 seconds, on a busy Mac; the others took 2
      to 9. The block was checked too: with it a try at this Mac and one
      outside fail, without it both succeed, and with a block that blocks
      nothing the check turns red.
      The test flight goes through solid things, so three of the ten pictures
      (Pine Hollow, Mossgate, Signal Dunes) are taken from under the land. The
      app before it, `870889d0`, came through all ten zones in the same check
      at 21:06. At 17:05 the check had cut it off on the way to Driftwood,
      after 30 seconds without a word; on the second run that arrival took 24,
      and the check waits 125 now.
      In a window, `c681597b`: opened by the system's own `open`, as Finder
      does it, the app stands in front with 1280 x 832 points and its icon is
      in the Dock. Asked to quit as the Dock does it, it is gone after 0.08 to
      0.09 s, three times of three. The network was on for that. With the
      network blocked the same build starts from its own world, one place in
      each of ten zones, but without a window.
      So it works on this Mac. It was never tried on another one.
- [x] **It remembers** where you stood, as whom, the window and the settings.
      Proof: closed and opened again at five places, once by a crash.
      `870889d0`, with release 44's world: closed and started again at five
      places in 5 of the 10 zones (Village, Nalati, Driftwood, Pine Hollow,
      Brasscap), four times by quitting and once by a crash. Each time the
      place, the view, the hero, walking or flying, the name, the mouse, the
      music, the numbers and the window's size came back as they were. Without
      its file the same check turns red in all nine. All of that ran without
      a window, so the size is what the app asked for.
      In a window, `c681597b`: closed and started again once, in 1 zone
      (Glowfen), it stood 0.00 m beside, turned by 0.000, with all settings as
      they were.
- [ ] **Heroes, rides, water, lifts, gliding, crates and board.**\
      Who: Mac app. When: 26 December, 18:00, with release 45; the film is
      there, but in it choosing a hero goes wrong. Needs: a film in which the
      cure (`1aa319bd`) changes a neighbour to the spirit and back without a
      flicker, then the film once more with the app and page of release 45's
      last commit.\
      Proof: the page's own film, taken in the app, next to the page's.
      On `870889d0`, with eight lines more that only tell the check something,
      and release 44's page (`8880352b`) and world, 25 December: one player
      drives page and app at the same time with the same keys, without a
      window. All ten steps are right on both, one place each, and every pair
      of pictures was looked at. Page and app: gliding 7.9 and 8.3 m/s, walking
      5.0 and 5.0, jumping 1.28 m and 1.28, swimming 3.6 m/s and 3.6, diving
      2.5 and 2.5, the board 5.5 and 5.5, horse 7.0 and 7.4, camel 6.0 and 6.2,
      boar 7.2 and 7.6, sailboat 6.2 and 6.3, the elk 9.4 and 9.4; a ladder up
      and down, a lift for two rounds of 4.5 m, a crate pushed 0.41 m and 0.35.
      The spirit and all eight heroes look the same. Without keys all of it
      turned red; for the heroes that says little, because then nobody was
      chosen at all.
      The fault, in the page as well: whoever stands and chooses another hero
      while others are near can stay who they were for over a minute. The nine
      came right only because the film flies (F) while it changes.
      Missing: a hero chosen on foot among others, and the film on release 45.
- [x] **Other people, names and waving.** Proof: the app and a tab meet.
      `870889d0`, 25 December, with a tab of release 44's page (`8880352b`) and
      a people's server on this Mac: one place in 1 of 10 zones, Cratefall,
      once; 12 of 12 checks right, pictures looked at. Each sees the other
      where the other says it stands. The tab sees the app wave, and the app
      sees the tab wave: 992 to 1,336 pixels change where the raised hand is, 7
      at rest. The name can be read close by and at 40 m, is gone at 46 m and
      behind a wall, and comes back when one steps out from behind it. The
      server refused nothing.
      Broken on purpose: with nobody waving both checks of the waving turn red
      and the other four of that run stay right; with everybody called the
      same, all four checks that look for a name turn red.
      Limits: not over the internet and not at the live server. In the app the
      name was only looked at from 40 m; close by, 46 m and the wall were
      looked at from the tab. App, page and server have to be built from the
      same `crates/net` and `crates/physics`, or the app sees nobody. So this
      has to run again with release 45's three before its app goes to anybody.
- [x] **Menu, map with travel, settings, hints, hero sheet, "Fly by itself" and
      credits.** Proof: one picture of each, and each does what it says.
      `870889d0`, 25 December, without a window and without sound: 17 of 17
      checks, 18 pictures looked at: the menu, PLAY, the pause with ten cards,
      travel by card to Nalati, the map and "Go here" (0 m off), hints,
      controls, numbers off, the mouse twice as fast, the music quieter, the
      name, the hero sheet (Lamplighter), the credits and "Fly by itself" (210
      m in 7 s). At the next start all of the settings were kept. No failed
      shader, no error, no lost card. Travel was tried with one card and one
      place on the map, in 1 of 10 zones. Broken on purpose three times on the
      same build, and only what had to turn red did: the place measured 100 m
      beside the click ("Go here" 100 m off), nobody presses "Fly by itself" (0
      m in 7 s, and nothing to take over), and nothing kept between two starts
      (all settings forgotten). The full-screen switch needs a window, so it
      wasn't tried there.
      In a window, `c681597b`: full screen on and off twice, by a step of the
      check and not by the menu's own switch: 1496 x 938 points, and back to
      1280 x 800 each time. Pictures went on coming in both.
      All 17 checks right again on the newer build `2d6d8789`, with release
      44.1's world, 18 pictures looked at. The breaks weren't repeated there.
- [x] **Music.** Proof: every zone's piece plays, checked without sound.
      `870889d0`, 25 December, without a window and without sound: the app
      wrote its music into memory, 10 s in each place, and 5 s of that were
      looked for in all 11 pieces. 11 places, all ten zones and a road, once
      each: every place played its own piece (likeness 0.991 to 1.000) and was
      no more like the next one than the two files are by themselves, plus
      0.02. No failed shader, no error, no lost card. Broken on purpose, on
      `3867e1f2`, with the Village's and Mossgate's files swapped, both turned
      red, and Nalati, unchanged, stayed right. Not tested: the way to the
      loudspeaker, and whether a visit was a first one.
      Right again on the newer build `2d6d8789`, with release 44.1's world, in
      3 of the 11 places: the Village, Nalati and a road. The break wasn't
      repeated there.
- [x] **It says what went wrong** and starts again after the graphics card is
      lost. Proof: both faults made on purpose.
      `7b5eca5d` on main; the build that was looked at is `2d6d8789`, with the
      same three files. 25 December, with release 44.1's world and without a
      window: 16 runs, all right, in 4 of 10 zones, and the pictures looked at.
      With nothing damaged the app says nothing.
      Files: the Village's file missing, cut in half or damaged, its tables
      missing, the spirit's file missing, and Glowfen's file or tables missing:
      one line names the part, in the menu and in flight, and one can fly on in
      Nalati. The world's own file missing, cut in half or damaged: a panel
      says so, with a report to copy.
      Card: lost once, and once for want of memory: it goes on by itself at the
      same spot. Lost nine times in a row: a panel says so, and "Start again"
      brings the world back at the same spot, with a coarser picture on
      purpose.
      The same check on the old app, `870889d0`, turned red four times: file
      and tables missing, for the Village and for Glowfen. The losses were made
      up by a switch for tests; no real card was lost. "Get it anew" names no
      address, because there is no download yet.
- [ ] **Smooth:** 120 pictures a second without a late one for 10 minutes over
      all ten zones.\
      Who: nobody. When: no hour yet. Needs: the cause of the late pictures,
      then the ten minutes again.\
      Proof: the app's own log, on a quiet Mac.
      Flown once in a window, and it isn't smooth: `c681597b`, 26 December,
      07:20, full screen, 2992 x 1876, one lap of 617.5 s through all ten
      zones, mostly along roads at 3 m, 15% of the time high up. 71,801
      pictures were shown and 2,301 beats of the screen got none: 3.1%. The
      longest gap was 41.7 ms, five beats. It didn't freeze, and nothing failed.
      Right before it the Mac was 12% busy; during it nobody wrote that down.
      Where: only the first 40 late moments are written down, and they end after
      62.6 s. Three beats were missed in the first 60 s, along roads in the
      Village, Pine Hollow and Sky Reach. Then 42 in 1.7 s, one beat in five,
      while the camera rose from 34 to 60 m at Sky Reach's edge, where Glowfen,
      Pine Hollow and Cratefall meet it. Of the other 2,256 the place isn't
      known.
      Why: for about 1,750 of them the app was ready to draw, but the card still
      had the pictures before. For about 530 the app began no picture at all,
      and the log doesn't say why. The picture gave way to 70% of its width and
      height, which it does only if smaller ones come faster. Loading took 0.24
      ms of a picture at most. Whether the card was busy with our pictures or
      with another program's isn't in the log.
      Standing still in the slowest corner, at 2560 x 1600, no beat was missed
      in twice 1,800 pictures.
      Missing: a log with the place and the cause of every late picture, a
      cure, and ten minutes without one.
- [ ] **At least as fast as Chrome** in the slowest corner.\
      Who: nobody. When: no hour yet. Needs: half a millisecond less on the
      card, then both once more.\
      Proof: both measured in the same quiet slot.
      Measured in a window, and the app is slower: `c681597b` against release
      45 in Chrome 159, 26 December, 07:31 to 07:34, 2560 x 1600, 0.92 million
      triangles in both, in turns (app, Chrome, Chrome, app). On the card the
      app took 5.15 and 5.13 ms, Chrome 4.72 and 4.59. Between the medians,
      5.14 and 4.65, lie 10%. Both showed 120 pictures a second. 1 place in 1 of
      10 zones, the corner (34,35).
      Missing: where the half millisecond goes, and a cure.

## Zones

- [ ] **Every zone matches its original.**\
      Jake said yes to all ten pairs on 26 December.
      Needs: the whole-zone check once more, on release 45's files.\
      Proof: the whole-zone check, and Jake's yes to one pair of pictures for
      each.
      The check is right on release 44.1's files (`8880352b`), in ten of ten
      zones: each has all its rooms and movers, the 56 named places have a
      floor, and the 168 named walks work there and back. Given Glowfen's file
      under Mossgate's name it turns red. It doesn't look at how a zone looks.
      The ten pairs show release 44 beside the original, one view in each zone,
      with a list of what still differs. The Village and Driftwood come
      closest, then Nalati, where things in front are missing. Signal Dunes
      (dark houses, melted cliffs) and Glowfen (water too bright, the wide glow
      missing) are farthest away, then Sky Reach. Mossgate's hill, where a pale
      trunk stands for a thick brown tree, and Brasscap are doubtful.
      Missing: the check on the four files that are new in 45.
- [ ] **Nine Dragon** is light enough and online as the eleventh zone.\
      Since 26 December it is built anew, from the city's V2. V1, the nine
      stacked levels, had 267 MB at its last cook and goes no further.\
      Proof: under 150 MB, as Jake set it that day (it was 25 before), and the
      slowest corner stays under 7.0 ms.
      Missing: the zone.

## The end

- [x] **All tests green** on this Mac on the last commit, and the README says
      how to build a zone. Proof: somebody new follows it once.
      Release 45's last commit, `2e485a4f`, 26 December, on a busy Mac; `main`
      has no other code since. In Rust 1,157 tests passed without the graphics
      card, 54 in the 20 programs that need it, 35 of the Mac app and 4 of two
      tools; none was red. In TypeScript 543 passed in 13 folders, none was
      red.
      One part was red first: three tests about people on mounts didn't find
      the heroes' files, which aren't in git. With `HEROES` naming their
      folder, that part ran again and all 351 of that program passed. Nothing
      else changed in between.
      12 were left out, as on 25 December: 8 in Rust that need the real zone
      files or are only for looking, of which three passed by themselves on
      those files; 1 at the card that only takes a time; and 3 in TypeScript.
      The README is proven: on 25 December somebody new followed "Build a zone
      of your own" from top to bottom, from an empty clone of `e3086273`, with
      only the two pages it links to and without opening the source. They came
      out with a zone of their own in the engine, a moor with a copper kettle
      as big as a house, a tea pond and heather; log read and pictures looked
      at.
      One big gap on the way: a field of small closed cones was gone in the
      engine from about 10 m on, without a warning; with flat blades it stands,
      but gets thin from 40 m on. And ten small ones, such as a type that the
      example uses and the kit doesn't give out, or where `--accept` belongs.
      The first newcomer had found no word about zones in the README and wrote
      the section from what they learned (`85fdc452`, `3e5a0e61`).

## Online, but not proven

These four were ticked until 24 December. They are online and played, but too
few places were looked at.

- [ ] **Ten zones in one world of 81 × 81, at full detail.**\
      Who: Films. When: 26 December, 12:00. Needs: the flight over ten zones,
      in line for tonight.\
      The seven test flights went over 2 of the 10 zones, and trees and props
      fell to 60% in them. Films of four zones show sky only in Sky Reach, and
      sky between and under Sky Reach's islands doesn't count. What counts
      there: the
      wall under its roads ends in a straight edge, and is open under the
      north gate. Proof: a flight over all ten zones without a hole, and
      land, trees and props at full detail in each.
      Missing: that flight on release 44.
- [x] **Gliding, climbing, map, music, the spirit and eight heroes.**
      Proof: glides and climbs in all ten zones, the map and the music in each
      on the real page, and every hero walking, jumping, climbing and gliding.
      Without a page, on release 42's files (`eb985ad1`), in ten of ten zones,
      the Village still in its old shape:
      4,000 glides, 400 in each, and none ends stuck. 230 in Sky Reach and 4 in
      Driftwood fell out and were put back; in Sky Reach one step of one glide
      was inside something. Of 3,000 climbs by walking up 2,984 got there (12
      missed in Pine Hollow, 4 in Mossgate), and of 257 with a jump 251 (4
      missed in Signal Dunes, 2 in Pine Hollow).
      The Village again in its new shape, on release 44's file with its walker
      (`8880352b`): 400 of 400 glides land, and 12 of 12 climbs get there.
      Map and music, on release 44.1's page and files as they are online
      (`8880352b`), at one place in each of ten zones: by the map, "Go here"
      leads to the middle of the clicked zone, 0 m off, and there the zone's
      own piece plays and no other, measured without sound. From there a glide
      in each: 6.0 to 6.3 m/s ahead, 1.8 to 1.9 m/s down. Broken on purpose,
      both noticed: a click one zone too far east ends 562 m off, and without
      the music's file nothing plays.
      Every hero, on release 44's page (`8880352b`), at two places in Driftwood
      and one in Brasscap: the spirit and all eight heroes walk (about 3 m in
      1.6 s), jump (1.27 m), glide (8.2 m/s ahead, 2.0 m/s down), and go up and
      down the 5.5 m ladder of Brasscap's tower (2 s each way). With the keys
      not pressed, walking, jumping and gliding turned red for the hunter; the
      ladder film had no such run today. All pictures looked at.
      Not part of this proof, but wrong on release 44: whoever stands and
      chooses another hero while others are near can stay who they were for
      over a minute, because no body is free for the new one. Cured in
      `1aa319bd`, online since release 45.
- [x] **Swimming, diving, ferries, horse, camel, boar and sailboat.**
      Proof: swims in every zone with deep water, rides on each animal and the
      boat from many places, every ferry for a whole round, and every hero
      diving.
      Without a page, on release 42's files (`eb985ad1`), which 43 keeps for
      all but the Village:
      Swims of 60 s, 400 in each of the 3 zones with water to swim in,
      Driftwood, Mossgate and Pine Hollow: nobody is held; in Driftwood 2 steps
      were inside something and 1 swimmer was put back. Both ferries, in
      Driftwood and Glowfen, for a whole round, ridden in five ways: nobody is
      lost.
      Rides on horse, camel and boar, 2,475 in nine zones: none passed a wall.
      Two get caught: the horse in Sky Reach at (152, -17, -31), and in Nalati
      it ends inside something at (95, 52, -230). The sailboat in Driftwood,
      400 voyages: nobody loses it, 179 were put back, and 5 get stuck, 4 at
      (-229, -207) and 1 at (-67, 238). These places are on release 45's list.
      The Village again on release 44's file (`8880352b`): 292 rides on the
      horse, none passes a wall and none gets caught.
      Every hero diving, filmed on release 44's page and files (`8880352b`) at
      one place in 1 of 10 zones, Driftwood: the spirit and all eight heroes
      swim 4.3 to 4.5 m, dive 2.5 m and come up again to within 1 cm. All
      pictures looked at. With the keys not pressed, the hunter's swim and dive
      turned red. The film itself ends with one fault, which isn't about water:
      after the change to the hunter it took more than 20 s until they were
      there, on a busy Mac (load 37 to 46).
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

## Last of all

- [ ] **No unknown error report** for 48 hours after the last release.\
      Who: Release. When: last of all, without an hour, because every release
      begins the 48 hours anew. Needs: the last release, then 48 hours without a
      new kind of error.

## Done

- [x] Pine Hollow's mines and Cratefall's four halls (`5a6e9da`; 18 places in
      2 zones, 64 walks, on the files of the morning release)
- [x] The Undercroft below Signal Dunes (`5a6e9da`; 9 places in 1 zone,
      14 walks, on the files of the morning release)
