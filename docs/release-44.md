# Release 44

Big white clouds and thin straw in the village, lifts that lose far fewer people, and climbing walls one comes down from
again. Only the village looks different: the other zones look as they did in 43. The village is cooked anew, Signal
Dunes gets new shader texts, and the eight other zones keep their files.

## In

- **The village has the trailer's clouds.** Large white clouds with grey bellies stand over the horizon, where there were
  thin smears. They drift so slowly that you don't see it. Only the village has them. Their shade on the land isn't there
  yet, so the grass by the path is still lighter than the trailer's
  - They cost no more than 43's sky did in the village: in millions of the card's clocks 8.77 instead of 9.00 on the path,
    6.38 instead of 6.98 looking at the sky, 6.96 instead of 7.18 in the middle of the village. Two pairs at each place,
    and the clouds were cheaper in all six; on the path and in the middle a part of that may come from 0.3 to 3.6 % fewer
    triangles. Not measured at a phone's size
- **Thin straw.** The haystack and the hay on the carts are round piles with thin single straws, where there were thick
  spikes with gaps between them. Over the doors the straw's edge hangs down in single straws instead of a row of teeth
- **The signpost, the second hay cart and the well** are back at the village's crossroads, just outside the free way. The
  signpost isn't in the trailer's place: it stands a little farther along, closer to the big house, because nothing may
  stand in the middle of a road one can ride along. In the walk-in film the camera passes it a moment later
- **Lifts lose far fewer people.** When a lift went down past a ledge, whoever stood at the deck's edge could stay behind on
  it. Of 704 rides on eleven lifts 5 still go wrong, instead of 30 with 42's walker. Which ones stands under the known
  faults
- **You come down from climbing walls again.** On three walls, two in Nalati and one in Cratefall, you could hang over a
  ledge or a boulder for as long as you pressed S. Of 1,358 climbs 2 still get stuck, instead of 34, and 1,302 go right,
  up and down. The other 54 never reached the ladder, so they say nothing. Whoever starts at the top comes down in 540 of
  540 tries, and all 28 ladders and walls work. Played with 44's walker on the files that were online before
  - The 1,358 climbs are on six of the 28 ladders and walls. A seventh, `eyrie-1` in Nalati, shows 24 of 315 wrong; the
    other 21 haven't been tried yet with people who come running. In the wrong climbs at `eyrie-1` that we looked into,
    nobody was stuck for good: they touched the rock 4 to 6 cm deep while climbing, where 2 cm is the limit, and one
    didn't find the way down from the top
- **The other zones cost nearly what they cost in 42 again.** 43 had made them a little dearer, because every zone ran the
  shader's new parts, which only the village uses. Now a zone leaves out what it doesn't use. In millions of the card's
  clocks for a picture of 2560 x 1440; our limit was 0.1 over 42:

  | Place | 42 | 43 | 44 | 44 over 42 |
  | --- | --- | --- | --- | --- |
  | Nalati far | 7.93 | 8.18 | 8.00 | 0.07 |
  | Brasscap near | 6.87 | 7.10 | 6.97 | 0.10 |

  So nearly 42's price again, but not exactly. Nalati is 0.06 and 0.08 over in two clean pairs. Brasscap is 0.05 to 0.11
  over in four, where 43 was 0.2 to 0.3 over, so the limit isn't held in every pair there. In the pairs with the upper
  values the cured page also drew 0.05 to 0.09 M more triangles, so those are probably a little too high. 0.1 is less than
  0.1 ms. Measured with the cure on 43's page. Cratefall wasn't measured in time

## In the world

- **The village** is cooked anew, 25.4 MB (25,412,792 bytes). At the start it costs what it did, no measurable
  change: 10.06 M clocks in 44 and 10.18 M in 43 at the same detail, over five and four fresh visits; over all twelve
  visits 10.17 M and 10.22 M
- **Signal Dunes** has new texts for three of its shaders, and nothing else in its file changed: compared part by part
  with the file that was online. Without that, browsers that read shaders with naga, as Firefox does, would refuse four
  of its shaders on 44's page and show the land without its own ground and sky. All 195 shaders of the page and its ten
  zones now pass naga 30.0.0 and 31.0.1. We haven't seen the page in Firefox on a graphics card: the Firefox we test
  with, 159.0, gets none. In Chrome the zone looks as in 43 at both places we compared
- The eight other zones have 43's files, byte for byte. On 44's page they look as they did: 16 places in the eight
  zones, each beside 43's own picture. Only what moves by itself differs
- The files of the world end in `-44`. 43's names stay online for one release

## How it was checked

- 887 tests without a graphics card passed and none failed; 8 are left out as always. All 19 test programs that need the
  card passed too
- 600 walks of 15 s in each of the ten zones, on these files. Nobody ends up stuck more often than in 43, and nowhere does
  F free nobody. Of the 6,000 walks 10 end stuck, 7 of them in Pine Hollow, 2 in Cratefall and 1 in Nalati, as in 43
  - In the village 29 of these walks were put back out of a hole: the walker gets nowhere for a while and is set down a
    little further on. In 43 it was 16, and our limit is 26, so 44 goes out with a named exception. It is chance: with the
    same dice on both files, 1,800 walks give 61 holes in 44 and 55 in 43, and 43 alone swings from 11 to 24. None of the
    61 lies within 10 m of the signpost, the well, the carts or the haystacks
- From 43 to 44 in Chrome and in Safari's engine, three ways each: somebody who had 43 comes back, 44 opens beside a tab
  that still runs 43, and somebody comes while only half the zones are new. All 92 points right, and no page asks for
  the other release's files
- Every part was played for four minutes on the finished page: the village's crossroads, house and door, the hoverboard, a
  horse along the south edge and over the corner into Driftwood, one climb in Cratefall, map, menu and music, and a look
  and a short walk in each of the other nine zones. No page error, no hole, nobody had to be put back. The clouds were only
  seen over the horizon there and Signal Dunes' pool from one distance; lifts and other people weren't part of it
- On foot in the village, every place one could reach in 43 can still be reached, but for the ground right under the new
  well and the new cart and 99 spots of one or two places at the edges of things, which were only counted
- No real phone was used

## Known faults

- **5 of 704 rides on lifts still go wrong.** On Mossgate's root-lift two people on a board, on the outermost rim of the
  deck, fall 83 and 86 m. They aren't hurt and can ride again. On Cratefall's course-lift three people are pushed 0.52 to
  0.55 m aside once and ride on. The cure is on 45's list
- **At two climbing walls one can still get caught.** Nobody is lost at either
  - `eyrie-3` in Nalati: 2 of 1,358 climbs. Whoever presses S and sideways together goes round and round on the ledge under
    its left edge. S alone gets you down
  - `hw_scramble` in Cratefall: of 604 people who reached the wall at exactly its right edge, 2 took hold just under its
    foot and hung there until they let go. In the usual count, 178 climbs there, nobody was caught
- **At two places at the foot of the village's outer hills one can get caught for a while**, at x -228.9, y -6.3, z -70.5
  and at x 107.4, y -4.3, z -236.5. In 44 it happened in 2 of 4,800 walks, in 43 in none of 4,800. Both places are in 43
  too, and tried on purpose the two files behave alike: 600 people at each, from the same starts. Of those who want to get
  out, 123 and 35 are still there after 15 s in 44 (43: 114 and 44), 9 and 0 after 30 s (43: 2 and 0), and none after a
  minute in either. F frees everybody who was still there after 15 s. On 45's list
- **Faint squares in one thin cloud** over the village can be seen when one looks away from the sun. Its edge is soft. The
  squares are on 45's list
- **The haystack's loose stalks come into sight in small bursts** as you walk up to it, at about 42, 33 and 28 m: fine
  dots, while its outline and colour stay. On 45's list
- **The underside of the hay cart's load** shows a little below the planks when you look from low down, as in 43. On 45's
  list
- **Some ends of the hay's stalks can look black on small graphics cards**, because the shadow picture is coarser there.
  This is worked out, not seen
- **From 250 m on the village loses a few more thin parts than in 43**, most about a pixel wide. Of all models, 43 lose a
  clear part by 500 m (35 in 43) and 106 by 1 km (93 in 43). The new well is among them from 512 m, the signpost from
  729 m. Nearer than 250 m nothing changed
- **On a slow line "Fly early" may let you go before the ground is there.** At 10 Mbit/s it came after 5.4 s, and right
  after it the page held the walker for 43 steps with "The ground here is still loading", then let them go on by itself.
  In 43 it came after 6.7 s and nobody was held. That was one visit each, so it isn't known whether 44 is worse
- **In front of the big house it isn't the trailer yet.** Barrel and bench stand on the wrong sides of the red door, and the
  straw's shadow on the wall, thin stripes beside the door in the trailer, is missing. 43 has both too. On 45's list
- **Seen while playing, all on 45's list:** the bottom row of bricks in Signal Dunes' town wall has black gaps, a loose
  board lies at the village's crossroads, and the menu's large picture and the village's small one still show the old
  village. The last two are in 43 too

## Not in, though it was on the list

- **The Mac app** comes to main right after this release. Its message for a part of the world that can't be read comes
  to the page with 45
