# Release 41

Smaller and quicker than 40: what is proven goes, and nothing waits for the recook. The zones are those of 40, but for a new
Mossgate and one line of Cratefall's.

## In

- **The ground is there before you are.** On the public page a player was held for about 2.5 s right after "Fly early",
  because the ground was still loading. The feet asked for one page of ground at a time, among some thirty other
  requests. Now it is four at once, each in a small request of its own, and while somebody waits for ground nothing
  else begins, for 1.5 s at most. What lies under a player who flies low is fetched while the picture still gets sharp.
  Measured with one first visit each, at eleven places in ten zones, on a line like GitHub's (table below)
- **Nothing is given up because the line was gone for a moment.** Winds, water, lifts, the heroes and their moves, the
  inhabitants and the map are asked for again, less and less often, until they come
- **While the server refuses,** the inhabitants' files and the heroes wait behind the same pause as the page's own
- **No time left in the corner before there is a sound one.** It said 27 minutes first and 2 minutes half a minute later
- **A page that went down to smaller pools** tries the larger ones again
- **Whoever lands and stands still** is seen by others looking where their own eyes do, not along their last flight. This
  only shows where people see each other, which the public page doesn't have
- **Others stand there as themselves sooner:** after 0.8 s instead of 2.75 s in one visit on this Mac. Until then they are
  pale spirits. This too only shows where people see each other

| 20 Mbit/s, 120 ms a request | 40 | 41 |
| --- | --- | --- |
| Looks without ground after "Fly early" | 51 of 146 | 0 of 145 |
| The same in Pine Hollow | 13 of 145 | 0 of 145 |
| The same at the nine other places | 0 | 0 |
| Longest wait after a landing | 1.7 s | 0 s |
| At the mill race with 10 Mbit/s | 1.6 s | 0 s |

How long the picture takes to get sharp after a landing stays the same: 17.3 s with 41 and 17.7 s with 40, on the same
line, as the mean of four runs each. So does the number of files asked for in the first minute (2,774 and 2,826).

## On phones

Flying low doesn't fetch the ground ahead there, because phones have no memory to spare. A landing on a phone still waits
for its ground, about a second at most, much as with 40. Once on foot, the ground is there before the player.

Measured with a page in a phone's size and with its pools, on this Mac, one first visit each. No real phone was used.
The first number of each pair is Chrome's, the second Safari's engine.

| 20 Mbit/s, 120 ms a request | 40 | 41 |
| --- | --- | --- |
| Longest wait after a landing | 1.2 s, 1.4 s | 1.2 s, 1.2 s |
| Looks without ground, Pine Hollow | 5, 0 of 145 | 0, 0 |
| Looks without ground, Driftwood's camp | 5, 19 of 144 | 0, 0 |
| Steps held back there on foot | 47, 165 | 0, 0 |

Sky Reach's abyss is left out: who falls into it on 40 or 41 is put back at its edge.

## In the world

- **Mossgate** is cooked anew, for how it looks and where one can walk. In a test with 64 rides on the lift at the
  root, 16 went wrong on 40 and 4 on 41. On 41 nobody who stood or walked was lost, 40 lost six of them. The four left
  over began at the very rim of the upper stop: three on the board and one running. This holds for this one lift only.
  Nobody has ridden it in the finished page yet, it rests on the zone's own walking checks.
  Rock lies only on real walls now and fades into the turf; before, grassy banks turned to stone with hard edges. From
  about 40 m away, the climbing net keeps nearly all its mesh, where 40 had lost much of it.
  The street lamps along Mossgate are whole again. It costs a little: 5.25 ms a picture in the village
  instead of 5.01, and 3.45 at the oak instead of 3.34, measured on one Mac at 3456 x 1964
- **Cratefall:** at the scramble the climb reaches lower. Whoever came down at the wall's right edge fell the last 0.8 m,
  now it is 0.25 m. Nobody has tried it in the finished page yet, it rests on the zone's own walking checks

## How often the wood stays coarse

41 failed our first rule for this, and goes out by a second comparison. "Coarse" means at rest below 0.795 of the full
detail, in Pine Hollow's wood, on one Mac.

- **First rule:** two or more coarse openings of four mean no. 41 had 2 of 4, so it failed
- **Why we compared again:** the rule took it that 40 stays coarse in about 1 opening of 10. In the same run 40 did so in
  1 of 2, and in 2 of 13 over the whole night. So the rule couldn't tell 41 from 40
- **Second comparison:** 41 directly against 40, six openings each in turn, with the rule written down before the first
  one: at least three more coarse openings than 40 mean no. Six openings each, taking turns: the
  new page came to rest coarse in Pine Hollow's wood in 1 of 6, release 40 in 2 of 6; not worse than 40 as far as we
  can see.
- **Price in the same openings:** Not known by our rule at any of the four places, because too few pairs
  counted. The pairs that did count average +0.03 ms at Driftwood's camp (3), -0.02 ms in the village (4) and 0.00 ms
  in Brasscap's middle (4). In Pine Hollow's wood only one pair counted, +1.12 ms; a second pair at equal detail, not
  counted because something else was drawing, said +1.21 ms. That place is measured again after the release.

## Known faults

- **Leaves and crowns flicker** in single pixels while you stand still, as in 40
- **Mossgate:** the millpond's shore just under the dam now has small teeth, seen from near
- **Brasscap:** the pit at its south-east corner is still open, as in 40. In a test, 19 of 52 rides from the east bank
  ended in it. On foot nobody got out of it again; press F to fly out
- **Pine Hollow's wood** can come to rest at 0.78 of its full detail instead of 0.85, so trees turn simpler a little
  nearer by. It depends on how a visit begins, and it happens in 40 too (see "How often the wood stays coarse"). The
  cure is on 42's list
- **Sky Reach,** on phones and on laptops with 8 GB of memory or less: after a turn, firs and the crowns of other trees
  can stay coarse while you stand still. The cure comes with 42
- **Mossgate's lift at the root** still loses who stands at the very rim of the upper stop on the board or runs there. The
  cure comes with 42
- **Driftwood's edge under the road** is a dark wall 500 m long, seen while you fall in Sky Reach's abyss. It is the same
  in 40, and the cure is on 42's list
- **"Failed to fetch":** if the line breaks while the world loads, the page can write this one error line. We saw no harm
  from it
- **Whoever has 40 open and is still loading while 41 goes up** gets no map until they reload. The page tells them that
  there is a new version and shows the button for it
- Driftwood: if you swim into the Maelstrom's throat, you fall to the Deep, and there is no way back up on foot. Press F
  to fly out. It is the same in 40

## Moved to 42

- **Brasscap cooked anew,** with the pit at its corner filled. Its price in the middle of the zone isn't settled: five pairs
  gave 0.05 ms more on average, but scattered too much for a yes
- **Driftwood:** a way out of the Deep first, then the ledge at the Maelstrom's throat
- **The sea of cloud round the world, and its wall.** Still missing: its price, Safari's start, the dive and the
  pictures of the wall
- **The small sky:** the smooth parts of the sky come from a small picture, the rest in full. Still missing: a price that
  counts
- **Detail comes back at rest after a turn,** on phones and small laptops. It gives a little too little on a phone still.
  And the middle pool, for laptops with 8 GB, fills its gaps during turns like the large one: too little seen on the
  real page so far
- **Both flicker cures:** the one for leaves and crowns, and the one that moves far ships and carts in every picture.
  They work, but a trial page with both came to rest coarse in Pine Hollow's wood in all six openings of one
  comparison, where 40 never did. In eight other openings it did so twice. The cause isn't found yet
- **Room for everything that hides what lies behind it.** Full places have more of it than there is room for, so too much
  is drawn there. Still missing: a price that counts, and a check of fast turns that can judge it
- **A page never gets another release's files.** Today both releases' files have the same names, and the sum behind the
  question mark doesn't keep them apart. With the sum in the file's name, an open page asks for its own file or none
- **The small files for winds, water, lifts and ways are kept by the page like everything else.** Today only the browser
  keeps them, for ten minutes, so each later visit fetches 0.2 MB again. After that a return visit fetches nothing.
  They have to go into the page's own list of files with their sums (`tools/pages/online.ts`, `isolate.js`), so that a
  new release never meets the last one's winds
