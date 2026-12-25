# Release 44: the clouds, and what is already built

> Written by: Claude, 25 December 2026. Cut that afternoon to what can be online the same evening, at 21:00. Everything
> else is on [45's list](release-45-list.md).

Seven things and nothing more. Merged by 17:30, or it is in 45. The page is built at 18:00, all checks run until 20:15.

## 1. The trailer's clouds

The trailer has large white clouds standing over the horizon, ours are thin smears. Built on the branch `clouds44`; its
picture from the path and its slow drift are accepted, and it costs less than today's sky. Only the village gets them.
Yes when the price is measured once more on 44's own page. One thin cloud has a slightly hard edge when one looks away
from the sun; its cure comes along only if it is finished by 16:30.

## 2. The signpost and the second hay cart

**The signpost and the second hay cart are missing at the village's crossroads.** The trailer has both. We leave them out
on purpose: in the version one can ride through, nothing may stand within 8.5 m of the middle of a road
(`zones/village/parts/travel.ts`), and they stand at (-6.4, -6.2) and (13, -7.4). The well and other small things near
the roads may be gone for the same reason.

Yes when whatever the rule leaves out stands just outside the free way instead, the signpost can be seen in the walk-in
film from the same place as in the trailer, and the village's check of its free ways still passes.

The well comes along if the same rule took it out.

## 3. The other zones cost what they cost in 42

**The other zones cost no more than in 42.** With 43 every zone runs the longer shader, although only the village uses its
new parts. In millions of the card's clocks a picture, at full size, that is 0.16 more at Nalati far (2 %) and 0.32 more
at Brasscap near (4 %). Cratefall far costs 0.08 to 0.16 more (2 %, 4.68 to 4.79); near it other browsers disturbed the
measuring, so there is no number yet. The cure is in work: a zone's shader leaves out the parts that the zone doesn't use.

Yes when it is at most 0.1 more than in 42 at all three places and at Cratefall near, and the zones look the same.

## 4. The straw, if it is small

Seen in the walk-in film. On the hay cart and the haystack ours is fat spikes with holes between them, the trailer has a
soft round pile. And over the red door the straw's edge is a row of shark teeth, where the trailer has thin single
straws. Probably one cause for both, not known yet.

Yes when both hold beside the trailer's picture, no hole can be seen in the pile from any side, and it costs at most
1.5 MB and 0.2 M of the card's clocks at the start view. If that can't be said by 15:30, it is in 45.

## 5. Lifts that lose nobody

The cure is in the walker and needs no cook. Yes when the 704 rides on 11 lifts and the root-lift's 64 are played again
by the three rules in [DONE.md](DONE.md), none is wrong, and the film shows all 11 lifts.

## 6. Climbing walls

**Climbing walls where one gets stuck on the way down,** found on 42's files with 42's walker, in 34 of 1,358 climbs
that began at a run or a walk from the ground round six ladders and walls:

- `hw_scramble` in Cratefall, 26 times: a boulder stands in front of its left half. Whoever climbs down over it stops
  between (131.6, 7, 87.9) and (131.6, 6.2, 88.7), 0.5 to 1.3 m over the foot.
- `eyrie-2` in Nalati, 6 times: at (-128.5, 72.4, -195.1), 1.7 m over the foot.
- `eyrie-3` in Nalati, twice, by people who went up `eyrie-2` and came down next door: at
  (-126.05, 73.9, -197.1), 4 m up, they go round and round above a ledge. Once, in
  another run, somebody stepped off that ledge and fell 5.5 m.

They hang there for as long as they press S. A jump or going back up helps, going aside to one of the two sides too.
Nobody is lost. One more on `hw_scramble`, in 3 of 90 runs and only when they aim at its right edge, z 89.6: they take
hold in a hollow under its foot and don't rise until they let go once.

**The cure is built** and comes with the lifts' cure, it is the walker and needs no cook. The walker found no way on as
soon as a ledge lay less than 25 cm below, but let go only 6 cm over it; it never let go over rock too steep to stand
on; and beside the middle of a wall its wait for the next try never ended. With it 2 of the same 1,358 climbs still get
stuck, both on `eyrie-3`, by people who press sideways against the rock as well; S alone gets them down. The 28 ladders
and walls come out as before, line for line.

Yes when the 1,358 climbs and the 28 are played again on 44's own files with no more than those 2 stuck, and somebody
has looked at the ledge on `eyrie-3` and the hollow on `hw_scramble`: these two are not cured.

## 7. The Mac app comes to main

It goes to main with this release. Its proofs are being made on its own branch: it remembers where one stood, even after
a crash, and it runs without a network in all ten zones. Found there and mended on the branch, not proven yet: when the
village's file is missing, one stands on an empty plain and the app says nothing.

**The page is silent in one such case too.** Read in the code on 25 December: if a zone's file or its tables can't be had,
or half of the file is missing, the page says so and offers to reload. But if a piece of the file comes damaged each
time, the loader gives it up, only the browser's console says it, and the place stays coarse. Mended on the app's branch,
in the same words as in the app: "A part of the world can't be read: Village. Everything else goes on." The page then
advises to reload, the app to get it anew.

- Yes when the built page, with 4 MB of rubbish in a copy of a zone's file, shows that panel in the menu and in flight,
  shows it once for each zone and not for each piece, and shows nothing with the whole file.

## Zones that may ride along

Cratefall, Driftwood, Pine Hollow and Signal Dunes, each only if its pictures have a yes by 19:00. Nobody waits for them.

## Five boxes that go with it

It remembers, it says what went wrong, lifts, ladders, names over heads: ticked in [DONE.md](DONE.md) with this release,
each only with its proof in the file. "Others look right" gets its riders and pale figures proven, but stays open: the
boats on the waves come with 45.
