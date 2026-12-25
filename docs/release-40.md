# Release 40: the closed list

**Live since 25 December 2026, 00:24 (EST): page f1eb4ca8, engine dc057bc6.**

Closed on 2026-12-24 at 21:05 (EST). Nothing new comes in. What isn't measured and proven by 23:00 moves to 41,
without exceptions. The release's own checks at the end are not items; they always run.

## In, joined and tested

- The phone's rule for detail (accepted on pictures; its count of gaps is repeated, one condition not met, see below)
- The layout refuses when a zone's shade numbers are missing
- Six zones cooked anew with one set of rules: Village, Glowfen, Nalati, Brasscap, Signal Dunes and Driftwood. In
  Village the roofs' loose straws are gone from 60 m on, in Glowfen the low mist is gone, in Driftwood the walls under
  the road stay whole
- Sky Reach, Pine Hollow, Cratefall and Mossgate stay as on 39.1, see below
- The page says that the server refuses, as measured in one visit with two pauses
- Ground first after a pause: 1 request before the first solid page, 317 on 39.1. The player is free 1.6 s after the
  server's answer, 4.8 s on 39.1. The limit of this proof: one visit per page, the order tested in one pause
- More inhabitants at a zone's corner: 3 before, 20 and 19 now, see below
- Loading follows what is shown, with the large pool and in slow turns only; and turning looks again after 2 degrees,
  with the large pool and on the phone. The table is below. On computers with
  the middle pool nothing changes against 39 by the code; the cure for missing shapes after a turn isn't in there yet,
  and how often it happens hasn't been measured properly
- Out again from under the ground: whoever is under the ground with nothing to fall on is put back on it. All 27 starts
  inside a hill stand again, the slowest after 5.2 s. 600 walks in each of the ten zones with the final program:
  in no zone more people get stuck than with 39.1's, where both were walked. In Village, Nalati, Brasscap and Pine
  Hollow the two make the same walks, line for line; in Sky Reach 0 get stuck instead of 6

## Four zones stay as on 39.1

Their new files moved to the next recook, and with them what was changed in their sources:

| Zone | Its new file | What waits with it |
| --- | --- | --- |
| Sky Reach | a third heavier from 500 m | wide blocks stay whole |
| Pine Hollow | rock slabs above the ground | the waterfall keeps moving |
| Cratefall | cliffs nearly black from afar | rim blocks get a bottom |
| Mossgate | places without a way out on foot | nothing |

Mossgate's new file has two places that one gets into and can't get out of on foot, with 24 tries each: one of 81
half-metre steps near (173, 8, -145) and one of 4 near (-166, -56, -27). On 39.1's file nobody gets in there. Besides
that, part of the floor round the hall near (24, -10, 12) and all of the place near (193, -58, -126) are out of reach on
foot.

## The rule for the corner was wrong

**The old rule, 20 at both corners in the browser, was not met word for word: 20 at the village's corner, 19 at
Mossgate's.** The rule was wrong, not the change. A page is only told of inhabitants within 1,000 m, and from a zone's
corner the far ones of the 20 can be up to 1.6 km away. The rule was changed after these numbers were known.

| Count | Village | Mossgate |
| --- | --- | --- |
| Browser, without the change | 3 | 1 to 3 |
| Browser, with it, one visit | 20 | 19 |
| Without a browser, 40 starts: there | 20 | 20 |
| Without a browser, 40 starts: known to the page | 16 to 20 | 14 to 20 |

A count without a browser at 100 places in nine zones has 20 at each. Any later check asks for at least 14 at both
corners in the browser.

## Turning: what the table shows, and one condition that is not met

Counted without a browser in all ten zones, at 60 MB/s, 80 turns per column, one run each. "39" has the corrected
counter. On the phone 40 has the phone's rule and the 2 degrees, with the large pool the cure for loading and the
2 degrees.

**Correction of 25 December, after the release: don't rely on this table.** The count behind it takes the list of triangles
for far fuller than it is in the real page in three zones (24 to 37 % at rest there with the large pool, at one place
each). It isn't so everywhere: in Pine Hollow's wood the real list is 90 % full as well. So the gaps in
the slow turn, the missing groups per picture and the longest gaps are open for both pools, and maybe release 39 never had
the 209 and 433 gaps. The rests on the phone probably hold, because the list isn't the limit there. In the real page the
phone is worse than the 93 % below: ten seconds after quick turns the land at Sky Reach's start stood at 78 and 80 % in
two visits. The table is being counted again.

| 39 -> 40 | Large pool | Phone |
| --- | --- | --- |
| Missing groups per picture, mean | 339 -> 338 | 120 -> 89 |
| Zones with more missing | 0 | 0 |
| Gaps in the slow turn, Sky Reach | 209 -> 0 | |
| Gaps in the slow turn, Brasscap | 433 -> 0 | |
| Longest gap in all zones | 2.47 -> 1.43 s | 6.85 -> 4.95 s |
| Rests with something missing | 0 -> 0 | 40 -> 1 |

**"Nothing missing at rest in the real zones" is not met word for word on the phone: 1 of 80 rests still has something
missing.** The phone's rule stays in, because on the whole it is clearly better than 39. That rest is in Sky Reach, at the
place "start", after a slow turn: 464 groups are missing, by up to 2.8 pixels. On 39 it is 173 there, by up to 6.4 pixels:
fewer, but larger. For 248 of the 464 something coarser is drawn. For up to 216 nothing is: small things that shrink away
in the distance, with the land under them there. A cure is on the list for 41.

What else has to be said:

- **One place gets worse on the phone:** Sky Reach "high" in the slow turn, 148 -> 253 missing per picture, and the
  longest gap 2.57 -> 4.95 s.
- **Fast turns with the large pool stay as they were:** up to 1.43 s until everything is there.
- **Land on the phone keeps less than 95 % of its distance** at two places in Sky Reach: 93 % and 94 %.
- **Not measured:** how far single runs differ, other speeds of the line, and the time per picture.

## Price

39.1 and 40 in turns on an M5 Max, without a window, two counting pairs each, limit 0.3 ms:

| Place | 39.1 | 40 |
| --- | --- | --- |
| Village, the middle | 4.43 ms | 4.46 ms |
| Driftwood, the camp | 13.34 ms | 13.48 ms |
| Pine Hollow, the wood | 13.00 ms | 13.14 ms |
| The slowest corner, one pair only | 9.93 ms | 9.96 ms |

At the slowest corner only one pair counts, so it isn't known there. Six of seven counting pairs are slightly above zero:
40 may cost about 0.1 ms more. 120 pictures a second need 8.3 ms, so the camp and the wood aren't there yet; that's
first on 41's list.

## Got worse

- **Sky Reach on the phone:** the place "high" in the slow turn, see the table above.

## Moved to 41

Two things come first. The price: Driftwood's camp and Pine Hollow's wood are over the 8.3 ms that 120 pictures a
second need, see above. And the ground on the way: **on foot at Mossgate with 10 Mbit/s the ground is missing in 116 of
253 looks** (one visit of 20 s at the mill race, straight after "Fly early"), already on 39.1. The ground has to be
fetched on the way.

Places where people get stuck. Unless it says otherwise, they are the same on 39.1:

- Pine Hollow: four walkers of 600 hang inside something, near (-94, 37, -151), (-127, 68, -136), (-96, 16, -127) and
  (93, 9, -225). An idea: whoever is inside something for 5 s goes back to where they last stood
- Brasscap: (-64, -126, 24), (-58, -126, 16) and at the zone's edge (-132, 6, -242)
- Signal Dunes: four places, found with an older walker; with the final one nobody of 600 gets stuck. One is old, one is
  a metre from an old one, and (176, -3, 30) and (171, 31, -66) weren't compared with the online file
- Village: 27 of 600 walks are put back out of a hole, 18 with an older walker. That came before 39.1

Nothing may be given up for a whole visit. Both of these are the same on 39.1:

- **A visit without inhabitants:** if the server refuses in the seconds in which the inhabitants load, that visit may
  have none. Flying and the zones go on
- **A visit without winds, water or lifts that carry:** they are fetched at the first step on foot, or when noclip is
  taken off first. If the line breaks just then, three tries follow at once, and after that nobody asks again. In Sky
  Reach nobody gets up by wind then. If the server only refuses, the page waits and asks again. This is read in the
  code and not tried yet

For the looks:

- Driftwood's edge under the road, seen from Sky Reach's abyss, is a flat, nearly black wall 500 m long, and the road's
  cliff meets it in a straight line. It should look like rock or fade into the cloud. On 39.1 it was cut off at both
  sides and other zones showed through; 40 closes that
- Glowfen's small floating lights are flat green squares when they come close to the camera

For the rest, the price of each has to be measured in a quiet half hour first:

- more room for hidden things, the two flicker cures, the small sky, Nalati's light in the shade
- the sea of cloud
- fewer requests in a fast flight
- the cure for missing shapes after a turn with the middle pool; and a machine whose visit broke off never gets back to
  the large pool by itself
- whoever jumps over the abyss without gliding before the winds are loaded goes back after 1.5 s, not at the bottom

## The recook's rules

The rule for Driftwood's hanging vines was the last one. What is found from now on goes on the next recook's list,
unless it's a hole or a place where somebody falls through. Mossgate and Village cooked first and waited for
nobody; Mossgate's file stayed out in the end all the same.

## Checks at the end, always

Scores, picture pairs and 600 walks per zone; the whole test run and the card's test programs on the final commit; old
and new page in turns at the dearest places; five minutes of play on the finished page.
