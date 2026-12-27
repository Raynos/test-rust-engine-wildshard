# Release 46: the list

> **Release 46 went ahead without this list,** on 26 December: a button to the people's page, and reports from phones
> ([its notes](release-46.md)). What stands here comes after it.
>
> Written by: Claude, 25 December 2026. What comes after [release 45](release-45-list.md). The zones that don't make 45's
> hours are listed there, under "In 46".

## App and page

- [ ] **A page that is open while a new release goes online keeps its whole world.** Today the four zone files that a release
  changes are replaced under the same name. Measured on 26 December with 44.1's page and the rehearsal of 45, at Driftwood's
  beach, once each: a page that had loaded everything stayed as it was. One that was still on its loading screen had Pine
  Hollow refused, and its coarse far shape, a slab, still stood there after 60 s. A panel named the zones and offered
  "Reload", and after that all was right.
  - Every zone file, table and world file carries its own checksum, shortened, in its name, not the release. A file that didn't
    change keeps its name, so nobody loads it again.
  - The files of the release before stay online for one release. For 44.1 beside 45 that would have been 109 MB more, 543 MB
    in all; the host takes 1 GB.
  - 45's page still asks for plain names, so 45's changed files have to stay under those while 46 is online.
  - It touches the engine's loader, the loading screen and `prepare.ts`, `names.ts`, `online.ts` and `asked.ts` in `tools/pages`.
  - Done when 45's page, still loading while 46 goes online, shows every zone whole, nothing refused, and somebody who comes
    back loads only files whose bytes changed.

- [ ] **Whoever can't meet others reads why in the pause menu.** The people's server lets in only programs built from the
  same `crates/net` and `crates/physics` as itself. Today only a few small words under the small map say so: "update to
  see others" in the app (`crates/app/src/map.rs`), "load again to see others" on the page (`web/map.js`). Those stay.
  One line in the pause menu is added, at the same place in both:
  - App: "You can't meet others with this version. Get the newest one." Below it, the address to get it from.
  - Page: "You can't meet others with this version. Load the page again."
  - The words don't say "too old": the server only knows that the two differ, not which one is newer.
  - A full server gets its line at the same place: "Too many people are here right now. You come in when there is room."
  - Done when a picture of each shows the line with a server of another version, and none shows it with the right one.

- [ ] **A page that has given up for good stops downloading.** With small pools in a Chrome that draws with
  software, the page says within 15 s "This graphics chip can't open the world yet": the pools need 1,024 texture layers, and that
  card has 256. By then 8 requests for land and 3.0 MB had come. At second 30 it was the same, and then it went on: 258 MB by
  second 45, 392.5 MB in 615 requests by second 60. On a phone that is somebody's data plan, for a world they can't open. Measured
  once on `b74763d5` and once on release 44, which does the same: 392.5 MB in 611 requests. So it isn't new in 45.
  - The likely cause, read in the code and not tried: after 30 s the loader opens the other zones although nobody can fly yet
    (`ALONE` in `crates/client/src/fetcher.rs`), and nobody tells it that the page has given up.
  - Once the page has given up, everything that is being downloaded breaks off, and nothing begins again until somebody presses
    "Try again". That holds for each way of giving up: at the start, while loading and in flight.
  - A page that loads itself again, or that opens the card again, hasn't given up.
  - Done when a test counts the bytes the server sent after the message: nothing new is asked for, and only what was already on
    the line may still come. The same test has to be red on today's code.
  - Written, on branch `giveup46` and in `next46`. In software drawing, three pairs: 214 to 330 MB came after giving up before,
    0.0 MB with the change. The test is `tools/pages/gaveup.ts`, red on the code before. Pages that load themselves again keep what
    is on the disk, 0.0 MB each time in two pairs. Not tried: giving up in flight, and Safari's engine.

- [ ] **Land comes sharp again after a flight.** Whoever lets go in full flight can keep coarse land until they move. On a phone
  that was 8 of 96 views in Sky Reach under 60 % of their distances, and none in the other nine zones; with middle and large
  pools none either. A step of 28 m within one picture ends the same way, at 13 to 22 %. In 45 it is as before.
  - The cause: what was loaded ahead for the flight still counted as needed for seconds after stopping. Detail gave way for it
    and then stayed there.
  - The cure is on branch `let46` (`f5f4c4e3` and `ca2aec1d`) and in `next46`. Not again: the one line on branch
    `slide45` (`6aac45a6`), with which detail turned round and round in a small pool for somebody who only stands there.
  - Done when all of these hold:
    - Becoming sharp is one turn, and that one is free. After it detail falls back by at most 3 % in one go, at most twice, and
      nothing moves any more after 30 s.
    - Where today's rule gets sharp, there are no more turns than today.
    - The gaps along the way, summed over all views, are no more than today's, and no piece within 200 m is missing for longer
      than two pictures.
  - Counted without the card in Sky Reach's three hardest views on a phone, upright and sideways: after letting go .529 of the
    distances or more, before as little as .103. At most two turns, detail falls back by at most 2.5 %, and nothing moves after 11 s.
    With a pool 20 % smaller it comes to rest within 25 s and stays as coarse as before: the pool is simply too small.
  - One bar isn't met there: setting off again, 7 pieces within 200 m come late instead of 3, by at most 2.7 pixels for at most
    9 pictures. All four new ones are in one view. One pair of pictures of it from the graphics card, 38 and 39 m after setting
    off, shows no difference in anything that stands still. A ship covers a part of it in one of the two.
    This is accepted on one condition: the count over all views shows no worse place.
  - Open: the count over all views. 4 of its 14 jobs are through, the hard ones. Missing are all of Sky Reach on a phone, with the
    whole pool and with the smaller one, the Village and Sky Reach on middle and large pools, Cratefall and Pine Hollow.
  - Order on main: `let46`, `giveup46`, `outside46`, then `hero-ahead` (a hero who comes late), then `fartrees`. The first three
    are together on branch `next46`.

- [ ] **The wait for Play doesn't grow with the number of kinds.** Before one can fly, zones outside the 5 x 5 cells round the
  player came too, and in a world that fits on the disk even their detail. Measured on release 44's page at the graphics card, with
  32 kinds of zones on a first visit: 32 MB from nine zones outside, about 24 MB of it detail.
  - Now nothing of them comes until one can fly. Then they open, the nearest first, and their detail follows once all have their
    first look. Until then they stand there as the world file's coarse shapes, so those need calm new ones.
  - Written, on branch `outside46` and in `next46`, with tests of the rule that were red before. Where every kind stands in the
    5 x 5, as in today's world, a test finds the same zones opening in the same order.
  - Open, all on a real page: with 32 kinds nothing from outside before one can fly; with nine kinds the same files and MB as
    45; the time until one can fly and until the first view is sharp, no longer than before, in two pairs; and a picture at the
    first flight and one 10 s later.

- [ ] **Fine detail of things that move is loaded all along their way.** The streamer takes a moving thing for near from every
  place on its way, wherever it is just now. Sky Reach's great animal flies a round about 600 m wide, so most of its finest
  detail stays loaded all over the zone, and beyond its border.
  - Counted without the card on 26 December, in 8 views in each of the ten zones on a phone: in 44 of the 80 views 828 to 904
    pages are held for that, 4 to 5 % of all that are needed there. These are all views in Sky Reach, Glowfen, Nalati and
    Brasscap, and some in the other six. In 23 views it is none, in 13 at most 50.
  - That is the most there is to win: part of it is needed when the animal is close.
  - An earlier count here said up to 2,516 pages. It took in models that stand in many places, and those are already counted by
    the nearest one, so they aren't loaded for nothing.
  - The cure belongs in the streamer, and no zone file changes: a moving thing counts by where it is now and where it will be
    in the next seconds, as far ahead as the camera is reckoned, by the clock that also moves it in the picture.
  - Done when over one full round, seen from beside the way, from under it and from far off, no more pieces come late than today,
    also where the round begins again. Beside that stand the pages in Sky Reach and the detail in the ten hardest views,
    before and after. It comes after the two entries on detail at rest and on giving up. If it isn't ready by the evening of
    27 December, it goes to 47.

- [ ] **The page's record of its pictures gets small.** It keeps the last 131,072 today: 25 MB, full after 18 minutes at 120
  pictures a second. Whoever asks for results (`results(true)`) copies all of it into memory that never shrinks.
  - The record keeps one minute, 7,200 pictures or about 1.4 MB, reserved at the start. It keeps more only when a test asks
    for it. Asking for results uses the same buffer again.
  - How it was found, 26 December in Sky Reach at 120 pictures a second: with our measuring script, 44.1 grew by 2.9 to 3.3 MB
    a minute and 45 by 3.1. Left alone, 45 grew by 1.5 MB in 2.6 minutes, one short run. About half of the 0.4 MB a minute of a
    two-hour run at 9 pictures a second has no explanation yet.
  - Done when the record takes the same memory after 1,000 and after 200,000 pictures, and when two hours in the Village
    and in Sky Reach, with nothing attached between the readings, rise by at most 0.1 MB a minute from minute 40 to 120. Forty
    minutes in all would be too short: single readings scatter by more than the limit allows. A leak put in on purpose runs
    beside them and has to be found.

- [ ] **People meet on the page at GitHub, too.** With 45 they only meet on the page that the server itself hands out, because the
  server lets in no other page. GitHub's page is built without a server's address until then.
  - The server lets GitHub's page in as well, which is one line outside this repository, plus a run by Jake.
  - GitHub's page is built with `PEOPLE_SERVER` and goes up with `--people`.
  - Done when somebody on each of the two pages sees the other, and when GitHub's page starts as fast as without the address,
    with inhabitants and without a panel, while the server is missing, refuses or stays silent.

- [ ] **The server reads a world with the release in its names.** It looks for `world.wsworld`, `world.winds`, `world.carries` and
  `world.water`. In a folder laid out for a release they are called `world-45.*` and so on: the server starts and answers, but
  says "no shared crates", and nobody shares one. Until then the four files lie there under their plain names as well. Done when
  it starts on a laid-out folder with its crates shared, and when it stops with a clear word if there is no world at all.

- [ ] **On a slow line the loading screen says that it is the line.** Today it shows a speed such as "2 MB/s" and not whose limit that
  is. Seen on 26 December on the page online, over a Wi-Fi with about 30 Mbit/s: it looked as if the page itself were slow.
  - It says, for example: "Your connection: about 2 MB/s, 390 MB left, about 3 minutes. You can fly already." All numbers are what
    the page measures itself, and the last sentence only stands there once it is true.
  - "Your connection" is only said when the line is the limit: bytes keep coming, and what has come doesn't pile up unread. If the page or
    the card is behind, it says that instead.
  - The report names the same cause. Its line "questions to the loaders were open for 3 s or more while nothing was downloaded" is to be
    explained first: at 30 Mbit/s it isn't known whether the line stood still or the page asked too little.
  - Done when the sentence is right at 10, 30 and 200 Mbit/s and on a slow card, when the minutes are at most a third off after the
    first ten seconds, and when it fits on a phone.

- [ ] **In flight a slow computer keeps its page.** After about 5 s without a picture, while its worker still answers, the page takes the
  graphics card for lost and opens itself again. The rule is 44's; only while loading does 45 wait a minute. Seen in 2 of 2 tries of 45
  with the processor drawing at a load of about 57 to 60: it flew after 75 and 90 s, and 30 to 70 s later it opened itself again.
  - The patience goes by how long the last pictures took, not by a fixed time. While shaders are still being made for what has just come
    into sight, that counts as a sign of life, as it does while loading.
  - Done when the start in software flies on for 5 minutes at such a load without opening again, in 5 of 5 tries, and when a page whose
    card has really died still opens itself again within 10 s on a fast computer.

- [ ] **On a phone the button says what it does.** It reads WALK all the time (`web/touch.js`), also for somebody who walks or
  swims and wants to fly. It reads WALK while one flies, and FLY while one walks or swims, so nobody caught somewhere has to
  guess.
  - Done when a page test reads the right word in all three, and a picture of a phone held sideways shows that both words fit.

- [ ] **Safari, page closed right after loading: how much comes again?** On 26 December, in Safari's engine, 1.2 MB of
  `signal-dunes.wshard` came again on the next visit, once in three runs that closed the page after five seconds on foot. The
  cause isn't shown; probably the last pieces were still being saved. The release's own check waits about ten seconds more
  before it closes, so it can't see this.
  - A run of its own: five times closed at once, five times after ten seconds. It names each piece that comes again and when it
    was first sent.
  - Done when at most 2 MB come again, and never a broken file.

- [x] **A change to the engine's shaders never needs a new `world.kinds`.** The file counts the text of a zone's shaders with the
  engine's own part in it, but `KINDS_BY` in `crates/client/build.rs` doesn't name the engine's shader files. In 47 the engine's part grew,
  and each zone's number is 10 to 39 KB too low. Harmless there: 20.58 MB of a budget of 33.55.
  - Count only the zone's own text, in `tables.rs` and where the page counts it itself.
  - Done when a changed engine shader leaves `world.kinds` the same to the byte, and `tables check` agrees.
  - In 48. The length of the zone's own text stands in `Head`, which the program and the page both read. The budget is less by
    64 KB for each shader that may sit; the engine's part is 26 to 38 KB, and `tables` stops if it grows beyond 64.

- [x] **`publish.sh` runs `tables check`** with the program of the page's own commit, from 48 on. In 47 the fault above turned up while
  the release was being tested, not before.
  - In 48. It runs beside the other checks, builds the program from the last commit and remembers a pass as they do.

- [ ] **The wood gets back what the driver keeps there.** Since the thin corners in 47 the driver holds 70 blocks of 8 MB in Pine Hollow's
  wood, 56 before: 117 MB more, in three pairs of three, and 127 MB with all of 47. Our own buffers are the same, and so is the number of
  pipelines, 129. The old page gives blocks back there, the new one doesn't, and the reason isn't known.
  - First to try: the colour tables as `const`. With them the page stood at 53 blocks after all 129 pipelines had drawn, in one run
    with a triangle each. The wood itself hasn't been weighed with them yet.
  - Done when `weight.ts`, standing in the wood, finds the part outside the corners no heavier than in 46, in two pairs.

- [ ] **The tool for standing pictures waits until the detail stands still.** Today it takes its picture as soon as nothing is left to load.
  The detail of land and models may still change then: in 47's test, Sky Reach differed from itself by up to 4.6 %.
  - It waits until both have stood still for 2 s.
  - Done when ten visits to Sky Reach with middle pools differ by less than 0.2 % from one another.
  - It waits so since 48 (`tools/still`). The ten visits are still to be made.

## Light

- [ ] **At night the neighbours aren't lit like noon.** Whoever stands in Glowfen sees the other zones in bright daylight above
  its black horizon. After the water, that is the biggest difference from the original, where all is dark out there.
  - The idea: what lies in another zone goes, with distance, into the haze and night of the zone one stands in. Colour
    and strength come from that zone's own light, and they change slowly while one crosses.
  - One rule for every pair of zones. By day nothing changes: from a bright zone the great view stays as it is.
  - Work begins once 45 is online.
  - Done when Glowfen's two pictures have a dark horizon, when pictures from every bright zone towards its neighbours are the
    same as before, when no step shows on a walk across the border, and when no place costs more than 0.1 million clocks.

- [ ] **The figure in Pine Hollow is lit by the big hall.** By the hall in the giant tree it is nearly black, on the Mac at Low and at High
  as on a phone: light from the sky or the sap's glow doesn't reach it. Seen on a real iPhone 13 and on the Mac with
  release 46, in the hall and at its door.

- [ ] **Glowfen's mushrooms show in its water, and its haze glows as wide as the original's.** In the original every mushroom by the
  shore stands on its head in the black water, and the teal light round them reaches much further. 45 has the black water and
  a wide glow, but no mirrored mushrooms, and the haze is weaker.
  - Done when the far picture has both beside the original, and no place in Glowfen costs more than 0.3 million clocks more.

- [ ] **The picture on a trip to Signal Dunes shows the zone as it is.** Until one arrives, the map's trip shows a picture from 44.1:
  dark palms and houses, jagged cliffs. Then the light jumps.
  - Done when the pictures of all zones whose look changed are taken anew from the release's own files, and each was laid beside
    the view on arrival.

- [ ] **Far rock keeps its beds and cracks.** A far cliff is smooth today, since far shapes only know one colour at each of
  their points. For Signal Dunes the cure is written, on `cracks45`: far cliffs look like the original's, from both sides,
  and nothing shows where the rock's own shader takes over, about 123 m away at 1440 rows. It isn't in 45 because of its
  price. Three pairs each against 44, 25 December, load 21 to 28, at 2938 x 1670:

  | Place | 44 | with it | more |
  | --- | --- | --- | --- |
  | Start | 6.51 ms, 8.23 M | 6.53 ms, 8.43 M | 0.21 M |
  | Pool | 5.45 ms, 7.49 M | 5.98 ms, 8.36 M | 0.87 M |

  - What it isn't: drawing the far shapes in a pass of their own costs 0.07 M. Reading one size of each picture, only one
    side of it, or taking the far look out of the rock's own shader changed nothing at the pool that could be measured.
  - Next: find out what the rest at the pool is, with more than one pair for each thing left out.
  - Then the other zones, by what one sees most: **Brasscap** (function and mark for the mesa are written, but it isn't
    cooked with them, and the mean tone in it is a guess), **Cratefall** (neither is written), and **the Village's rock
    hill,** if a picture beside the trailer's shows that it lacks something.
  - Done for a zone when its far picture is nearer to the original's than before, when a slow flight to the rock shows no
    line, and when no place costs more than the lead allows for it. For Signal Dunes that was 0.6 M.
- [ ] **The new light in the other zones.** Looked at with everything switched on, beside the original and 44:
  - **Pine Hollow** gets nearer to the original, and the black pit in its floor opens up. It waits for the far trees and the
    cut sprays, since the wood has nothing to spare.
  - **Cratefall, Mossgate, Sky Reach and Glowfen** hardly change, so something else is missing there. In Mossgate it is a
    large shadow on the meadow that the original has.
  - **Brasscap** looks right and costs +0.23 M at the start (11.0 to 11.3 M, 7.7 to 7.9 ms, load 38 to 61), but on foot
    5.0 % of its pictures go over 12.4 M with it, 0.8 % without.
  - **Driftwood** looks right and costs +0.26 M at the start (9.6 to 9.9 M, 7.2 to 7.5 ms, load 39 to 81). At 40 m/s the
    middle picture goes from 12.4 to 12.9 M, and on foot 6.8 % come late instead of 2.1 %.
  - In both the walk is filmed again: the first films ran in a world folder that lacked four zones.
  - **Nalati** is ready on a branch of its own and only came too late for 45. In 45's final files it costs +0.17 M at the start
    (8.3 to 8.5 M, 6.2 to 6.4 ms) and +0.29 M in the west (8.7 to 9.0 M, 6.3 to 6.5 ms), three clean pairs, load 59 to
    71. Late pictures 1.29 % with it, 1.39 % without. Its GOES entry goes in with the next page.
  - **Nalati: a tree's shadow changes in one step.** On the bridge a piece of it, 0.15 % of the picture, comes or goes about
    10 m ahead when the shadows are drawn anew, in four of five walks. Most likely the crown changes its detail there.
- [ ] **Signal Dunes: no picture later for its shadows.** With a moving camera 11 of 3,690 pictures took over 8.33 ms in 45
  with the shadows, 5 of 3,872 without (25 December, load 24). What is known and what is open:
  - Flying costs more than standing because the shadow picture is drawn anew more often, one of its 11 strips at a time.
    The room to the side is only 8 m, so all of them are due again after 8 m of way. Worked out from the rule in
    `sun.rs`, at 120 pictures a second: a strip in 99 % of the pictures at 100 m/s, in 39 % at 40 m/s, in 5 % on foot.
    A strip costs about 0.3 M. To try: read the shadows less far when fast, which leaves more room and so fewer strips.
  - Whether the walk's one picture of 14.6 ms comes from the shadows: more pictures, at low load. Without them the longest
    took 9.8 ms.
  - Done when a moving camera has no more pictures over 8.33 ms with the shadows than without.
- [ ] **Cratefall's great wheel is gold.** In the original it stands lit and golden over the fountain, in ours it is grey.
- [ ] **Cratefall's rocks at the edge are whole again.** 81 shared rocks and the four gates were pushed inward piece by
  piece, up to 1.14 m apart, so rocks were torn open and gate beams hung beside their pillars. Now each rock reaching past the edge
  is pressed together as a whole. Branch `crate-squeeze`: 8fa82434 is the one rock at (-237, 31, 248), which can go
  alone, cab73d88 the whole rim, 288681d2 the gates.
  - All 81 are closed, no point lies past the edge, and from inside the rim looks as in the original.
  - From the four roads 330 of 519 walks come in, today 339. The west gate's leaf and pillar make a corner, as in the
    original. Straight on leads out of it.
  - From 15 m above the rim's rocks, 400 walks with ducking: 4 end inside a rock, all begun inside one (today 7, and 3 of them
    walked in), 6 are put back (today 15), nobody falls out of the world (today 7).
  - 1.7 m2 of rock lie less than 1 mm from another rock (today 21.9). Done when a film along the longest such line shows
    no flicker, and the zone is walked on its cooked file.
- [ ] **Signal Dunes: a way out of the hollow at the foot of the rock,** at (178.7, -2.0, 31.5). 3 of 9 starts around it can't get
  out by running and jumping, in 44's file as in 45's; only the F key frees them. Close it or give it a step at the
  zone's next cook.

## Sea

- [ ] **Everybody sees the same wave at the same moment.** In 45 every tab has waves of its own, which begin when its page
  loads. The sea gets a time of its own: the server's, with the computer's clock until the server answers.
  - Driftwood's wave speeds are rounded so that all of them fit into 20 minutes a whole number of times, so the sea can
    begin again without a jump. That needs Driftwood cooked anew, together with the zone's other wishes.
  - When the server's time differs from the computer's, the sea slides over within a few seconds. It never jumps, and it
    never visibly runs backwards.
  - Done when two tabs have the same height at the same place and moment, also at 10 days on the server's clock and after
    a lost connection. The box "Others look right" waits for this.
- [ ] **Boats and swimmers ride the waves further out.** In 45 the card says only for the three nearest how high their water
  is: up to about 29 m for boats and 15 m for swimmers.
  - Done when every boat and swimmer up to 60 m away goes up and down with the water under it, with nobody jumping when they
    come nearer, and at a price of at most 0.05 ms a picture.
- [ ] **Boats and swimmers sit closer on a fast wave.** In 45 they are up to 12 cm (boat) and 15 cm (swimmer) off the water for
  a moment: the card's word comes some pictures late, and the body follows within 0.1 s. Before 45 they didn't follow at all.
  - Done when nobody is more than 5 cm off the drawn water in their own tab, and nobody trembles.
- [ ] **Driftwood's sea has no straight seams.** Seen from the water, light and dark patches break off along straight and slanted
  lines, some of them dotted, and a pale upright strip stands in the water off the camp. 44.1 has all three too.
  - The lines: probably because `surface_sea` takes the water's lean from each flat triangle of 2 m, so the tone jumps at its
    edges. The lean of the waves themselves would have no edges. That goes into the zone's next cook.
  - The strip: cause not found yet. It isn't a reflection, for this sea mirrors only the sky's colour.
  - Done when ten pictures from the water at fixed sea times show none of the three, on middle and on large pools.

## Walking

- [ ] **Ducking.** Whoever comes to something low bends down and goes on, such as under Driftwood's red awning. It was meant for
  45 and is on `ducking-46` (81667074). Walkers went through a rock in Cratefall with it, because that rock was torn open. So it goes
  on main only together with Cratefall's new file (see "Cratefall's rocks at the edge").
  - 600 walks in each of the ten zones: nobody goes through anything.
  - With the closed rocks, 1,440 walks at each of the two places: nobody goes through, nobody ends inside a rock (today 0
    and 25), and 93 and 36 are put back out of a hole (today 217 and 227).
  - Done when the same count on Cratefall's cooked file says so too, and one walks straight out from under the awning.
- [ ] **Nobody hangs on a ladder or goes round and round over a wall.** Built on `ducking-46` (81667074), not on main.
  The tests of `physics` and `format` are green there, the other crates' haven't run. Counted on all 28 ladders and walls with `crates/physics/examples/circles.rs`, from below, from above and out of the air:
  - Four of Brasscap's ladders held people who took hold out of the air, 274 tries in all: `tower`, `walk_1`, `walk_4` and
    `chimney_1`. Now none. `hw_scramble` stays as it is, on purpose.
  - On `snow-1` and `snow-3` one key held led over the top, down the next wall and up again without an end, 843 times.
    Now 0. Whoever comes over a top can't climb down a wall for a second, or until they let go of the keys once. Up a
    second wall right behind it they go at once.
  - Not cured: 799 tries on Nalati's six walls press only sideways at the end of a wall and get no further (`eyrie-1` 89,
    `eyrie-2` 198, `eyrie-3` 22, `snow-1` 123, `snow-2` 245, `snow-3` 122). Any other key frees them. For 47: whoever
    does that lets go by themselves after a second.
  - Done when it is on main and the 28 are filmed on the page.

## Pine Hollow's wood

The goal is 8.3 ms, which is 12.4 M of the card's clocks. Release 45 stands at 12.8 M, 8.6 ms. All numbers here were measured on
25 December at one place in the wood, standing still, at 2938 x 1670.

- [ ] **Pine Hollow gets one new file, not two.** In it: the cut sprays, the water, its clefts closed, the cure for the black shards
  on the river bank (under "Plants"), and the new texts for ground and rock if their price says yes. It isn't cooked yet.
  - In this order: the clefts to close are chosen; the shards' cure is priced once 45 is online; the cook; ways, ladders
    and rides anew; the far trees are baked for it; then its tables.
  - The shards' cure may cost at most 0.2 M more at the river bank, measured together with the sprays and the far trees.
  - The cook is branch `line46`, at `54ba557f` today. The cure still comes on top, so its last commit isn't there yet.
  - If the clefts or the ways aren't through in time, the file below rides, with sprays and water only.
- [ ] **Pine Hollow's sun reaches the river bank.** Our bake let the giant tree throw its shadow over a bank 240 to 380 m away. In the
  room the shadow picture ends after 110 m, and the crowns of the giant trees throw none. Both go into the one new file.
  - Cook and SDK are `0415f66b` (branch `sun46`, on `54ba557f`): `zone.sun({ ..., reach: 110 })`. The zone is `fb10ef76` (branch
    `pinesun46`, on `4d336dd9`) and needs that SDK.
  - Of the points of the finest step 24 % get more sun and none gets less. In software pictures the bank looks as in the room, and
    the foot of the giant tree stays in its shadow.
  - No other zone needs the word: at most 0.1 % of the ground in Cratefall, Mossgate, Sky Reach and Nalati has its shadow
    from further off than in its room.
  - Small, for the next cook of each: orchard grass and scrub darken 1.2 % of Mossgate's ground, ferns and herbs 0.3 % of Nalati's,
    and in their rooms they throw no shadow.
  - The land comes out a little differently, so its border, pictures and price are looked at anew.
  - If the page's own moving shadows come to Pine Hollow, they have to end after 110 m too, or that shadow is back.
- [ ] **Pine Hollow's mist and dark boughs.** In the room trunks stand in pale mist behind nearly black boughs; ours is evenly green
  and clear. Seen in software pictures only, so first the measurement, on the card once 45 is online.
  - River bank, the wood's floor, the foot of the giant tree and one view to the sun: today's page and the room from the same
    spot with the same field of view.
  - Brightness and colour of trunks 20, 50 and 100 m away, and how dark the near boughs are.
  - The other way round up on the giant stump: there our boughs are darker than the original's, in 44.1 and in 45.
- [ ] **Pine Hollow with cut sprays.** Every spray of a conifer is cut to its leaf, none is missing, and the birches are untouched.
  The file to fall back on is there: bfbe6147, 39,374,772 bytes, cooked by `ed1e1538`, with the
  two texts of its water that run on after half an hour. What is solid is byte for byte as in 45's file.
  - Its source is `4d336dd9` (branch `sprays-final`) and goes on main only once 45 is online: until then Pine Hollow's source
    on main has to fit 45's file.
  - Price in the wood: 12.33 M of the card's clocks instead of 12.86, before the far trees. The number for the wood in 46 is
    the one with the far trees, measured in the night after 26 December.
  - Main's texts for ground and rock (`df0d7d76`) are priced after that. If they are no dearer and look the same, they go into
    the one new file.
  - Done when the pictures beside today's file are a yes, the far trees are made for this file, and both are measured together.
- [ ] **Far trees as pictures.** 12.08 M instead of 12.78, on one page and in one world. The still pair looks the same.
  - Done when the films from the side at 20 and 100 m/s and the views from above show nothing that jumps, and two more places in
    the wood are measured.
- [ ] **Both together.** Nobody adds the two up: one measurement of today, cut, and cut with far trees decides.

## Cheaper by new texts alone

- [ ] **Four zones read pictures only where they show, without a cook.** On main since the morning of 25 December, and not in
  45's files, because a zone file carries the shader texts of the day it was made:
  - Pine Hollow: ground and rock (`df0d7d76`)
  - Cratefall: land and paving (`52ce6981`)
  - Nalati: ground (`d6df83a6`)
  - Sky Reach: ground (`8932961e`)

  The texts can be changed in the finished file, as was done for Pine Hollow's river and waterfall in 45: geometry, solids and
  everything else stay the same byte for byte. Done when each zone has one price pair and one picture pair, old beside new from
  the same place, and the price is lower and the picture the same.
  - **Brasscap only in part.** Its ground also keeps its picture far away (`ff875c9b`). That needs a mark on the material in the
    zone file, so it waits for the zone's cook. For its mine, blocks, plants and copies new texts would be enough.
  - **Mossgate not at all.** Its flower text (`f258bb30`) reads numbers that only a new cook writes. With the text alone the
    flowers would be drawn wrong.

## Plants

- [ ] **Far plants keep their form and their colour.** Every plant of a field has three steps, and the cook folds the
  third to one to four triangles in the engine's painted look. That is too few, in every zone with fields.
  - **Far plants are also thinned out, and too early.** A field stands whole only to an eighth of its reach, then goes with the
    square of the distance. Counted on 26 December on Pine Hollow's river bank, left of the birch, 25 to 60 m away: we place 55
    ferns and draw 24, the original draws all of its 56; of tufts we draw 25, it draws 60. It draws every fern to 60 m, every tuft
    to 46 m. The share of plants left by our rule (reckoned):

    | field                       | whole to | at 30 m | at 50 m | at 80 m |
    |-----------------------------|---------:|--------:|--------:|--------:|
    | Village grass, lawn         |     20 m |    44 % |    13 % |     2 % |
    | Village flax                |     21 m |    50 % |    15 % |     3 % |
    | Village wheat               |     27 m |    87 % |    28 % |     8 % |
    | Nalati grass                |     15 m |    23 % |     5 % |     1 % |
    | Cratefall meadow            |     16 m |    27 % |     7 % |     1 % |
    | Pine Hollow tufts           |     20 m |    44 % |    13 % |     2 % |
    | Pine Hollow ferns           |     25 m |    71 % |    23 % |     6 % |

    1. How far a field stands whole becomes the zone author's word, for each field, in the zone's source and in its file. Without
       it today's rule holds, and older files open as before. The table by hand in `crates/client/src/plants.rs` goes away, and
       Mossgate's 45 m move into its source.
    2. Pine Hollow does as its room does: ferns whole to 60 m, tufts to 46 m, then they thin out softly. Only together with
       the far cards below, or there would be more black shards.
    3. The Village: grass and lawn whole to 30 m, as a second try to 45 m, always together with fuller far tufts. The blades get no
       wider than today, or the meadow turns coarse. First try to pay for it with fewer triangles a tuft from 15 m on. Priced at start,
       door and way. All that is new in the Village in 46 may cost 0.3 M more together.
    4. Nobody sees where whole turns into thinned: no ring, no popping, in a film walking and in one standing.
    5. Then Nalati and Cratefall.
  - **Black shards in Pine Hollow.** On the river bank its grass, three crossed cards with a cut-out picture, ends as one flat
    triangle, 1.1 x 0.6 m, without its picture and without its shader. Proven on 26 December: with the third step coloured in the
    page's own program every shard takes the colour. By size of the tuft it comes in from 22 to 84 m (reckoned). Why it is so dark
    is only half known: with its normal kept up its green is 55 of 255 and with the light that the zone's shader gives back under
    trees 64, where today it is 51 and with whole cards 94 (measured in software). Ferns lose as much: 144 triangles become one or two.
  - **Bare meadows.** In the Village and in Nalati a tuft keeps up to 5 % of its outline at the third step, measured over their fields.
    Whether that makes them browner than the trailer's comes first: the same meadow at 50, 80 and 120 m with the third step
    and with the second one in its place.
  - **Holes.** A plant that is a small closed body, such as a cone, is folded flat and gone. No zone of ours has one, a
    newcomer's had.
  - The cure is in the cook. Cards stay whole cards, with their picture and the zone's shader. Loose blades become two or three
    broad ones in their mean colour. Bodies keep half of their outline. The cook names once per zone what still loses most of it.
  - **The Village's tall meadow ends in an edge at about 35 m.** Tried for 45 on 26 December: its grass skips the coarsest step, in the
    page alone. The edge goes, but at 3456 x 1964 the meadow costs 0.82 M more (13.00 M, and 12.4 are allowed) and the start 0.48 M
    more, for 4.7 % of the points. So it needs the cook's fuller far tufts.
  - Order: Pine Hollow, with its one cook for 46, and Cratefall with its own; the Village's tall meadow; Nalati.
  - Cratefall's cook gets the cure at a price of its own, at most 0.2 M more in the meadow, and also the rock at (-237, 31, 248)
    that is already written.
  - Done when no step of a plant is black or gone, when a slow flight shows no plant change its form, when ferns and tufts
    stand beside the original's from 20 to 85 m, and when it costs at most 0.2 M more in the wood and in the Village's meadow.

- [ ] **Mossgate's flowers, before its cook.** The new cook gives a far flower the mean of its numbers. Mossgate kept a spike's
  tone and which of its parts it is in one number, so from about 55 m on some would get a wrong brightness. They are two
  numbers now (`zones/mossgate/shaders/plants.ts`, `src/convert.ts`); not cooked or looked at yet. Done when a meadow with spikes
  looks the same at 5, 12 and 60 m, old beside new, and its price is known: its three fields go from 97 to 293 thousand
  triangles by the count, with everything in sight.

- [ ] **The Village beside the trailer: what still differs in 45, in the order one sees it.** Measured on pictures from the same six
  places, trailer against 45. `tools/flight/trailer.ts` on `wip/village-46` makes them, lays them side by side and says the numbers.
  "n5" is commit `01d7982a` of that branch: built and cooked as a trial, but never seen in the game nor priced.
  1. **The tall meadow.** The trailer's grass is long and lies in swathes, ours looks like short turf and ends in an edge at about
     35 m. We show too many flowers. In n5: waves of wind and fuller tufts. The edge needs the cook's fuller far tufts (above).
  2. **The grass from about 15 m on** is brighter and yellower there: light 0.138 against 0.122 right of the path, 0.165 against
     0.147 in the meadow. Not in n5. Tune it only after the far tufts, which change it too.
  3. **Thin lawns and the path's edge.** Earth shows between the trailer's blades, and beside its path lies dark earth: light 0.088
     against 0.123. In n5; its own entry is below.
  4. **Leaves** are a third as many and three times as large as there, which shows most under a tree. Next entry, not in n5.
  5. **Wheat.** The trailer's is fine, bent and uneven, ours stands upright with thick ears, all alike. In n5 only: it bends as far
     and differs more in height.
  6. **Beds.** The trailer has fuller rows on dark soil. In n5: the dark soil.
  7. **Shade close to a fence** is too dark with us, the darkest 5 % 0.0028 against 0.0071. Most likely the light that the ground
     throws back is missing; that wasn't traced. Not in n5.
  8. **Small things**, seen on pictures only and not in n5: birds in the sky, more hens, smoke that drifts off in a broad plume.

  Done when n5 has stood beside the trailer at all six places, no line shows at 14 or 45 m, nothing flickers more than in 45,
  standing and walking, and start, door and way cost at most 0.3 million triangles more, all that is new in the Village together.

- [ ] **The Village's flowers and leaves have the trailer's form.** By the recipe ours are coarser: the blue meadow's flowers have four
  wide petals that close to a square, where the trailer's have five; oaks and lindens have about a third of the trailer's leaves,
  each about three times as large. From the tall meadow we also show too many flowers: 323 white spots against the trailer's
  115, 194 yellow against 10, 111 blue against 28, and ours are larger (7 to 9 pixels against 5). Built, not seen in the game
  yet: petals, sizes and daisies per square metre as in the trailer, and two forms of the leaves, on every oak, linden and poplar
  (`wip/village-46`), or only on those within 30 m of a road or a path (`wip/village-46-leaves-by-the-way`).
  Seen beside the original on 26 December, 44's page at two places: in the blue meadow the original's flowers have five petals round a yellow
  middle, half as wide as ours, and go up the whole slope, where ours end after some 25 m. The big hanging leaves of the
  daisies' place are four-cornered there too, hardly smaller. But there they stand dark in the tree's shade, and ours are lit all through.
  **Not in 46 as they are:** the Village's file grows from 27 MB to 35 with all leaves, or 38 with those by the ways, and the
  download has to shrink. They come only together with something that saves at least as much. Done when that is so, when both
  places look like the trailer, old and new beside it, the spots are counted again, and start, door and way cost at most
  0.3 million triangles more, measured together with the clouds' shade.

- [ ] **The Village's thin lawns show earth between the blades, as the trailer's do.** Measured on 45's pictures: brown pixels in a
  thin lawn beside the way are 18 % of ours and 61 % of the trailer's, and farther into the same lawn 0 % and 45 %. The land's
  picture has about one point every half metre, so earth and green mix into one olive there, and the way's edge turns soft. Written, not
  seen in the game yet: the picture carries the grass's height, and up to 45 m the shader mixes earth and green by the trailer's own rule.
  Its spots go over into their mean before they get as small as two pixels. Done when the shares are near the trailer's at the
  same places, when nothing flickers more than in 45, standing and walking, and when no line shows where the mix ends. Its
  price is measured after 45 is online.

- [x] **Four places on a steep slope in the Village that 45 shut: left as they are.** At (-214, 150) the land is the same in 44 and 45, but
  one of its triangles is 50.00° steep, exactly the limit for standing, so most likely the rounding of its points tipped it.
  That wasn't traced in the two files. It was a foothold between steeper walls, and nobody is blocked.

## Zones that aren't in the world yet

- [x] **Nine Dragon had too many triangles of its own.** Its test "repeats stay copies" was red: 3,527,817, and 3,200,000 are
  allowed. Since `b488787f` of 22 December: it joined copies of up to 3,000 triangles instead of 1,000, to have fewer models.
  Nobody saw it, because the release's run of all tests left out the ones in TypeScript. The 1,000 are back, and the zone has
  3,011,947 of its own. It draws as many as before, 16,731,988, but has 2,587 groups of copies instead of 2,244. The test and
  the number it allows are unchanged. All 7 tests of the zone and all 148 of the SDK pass.
