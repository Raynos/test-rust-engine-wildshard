# Release 40: the closed list

Closed on 2026-12-24 at 21:05 (EST). Nothing new comes in. What isn't measured and proven by 23:00 moves to 41,
without exceptions. The release's own checks at the end are not items; they always run.

## In, joined and tested

- Wide blocks of small things stay whole beside whoever stands there; loose straws gone from 60 m (zone changes)
- The phone's rule for detail (accepted on pictures; its count of gaps is repeated, one condition not met, see below)
- The layout refuses when a zone's shade numbers are missing
- All ten zones, cooked anew with one set of rules
- The page says that the server refuses, as measured in one visit with two pauses
- Ground first after a pause: 1 request before the first solid page, 317 on 39.1. The player is free 1.6 s after the
  server's answer, 4.8 s on 39.1. The limit of this proof: one visit per page, the order tested in one pause
- More inhabitants at a zone's corner: 3 before, 20 and 19 now, see below
- Loading follows what is shown, with the large pool and in slow turns only; and turning looks again after 2 degrees,
  with the large pool and on the phone. With the middle pool nothing changes against 39 here. The table is below
- Out again from under the ground: whoever is under the ground with nothing to fall on is put back on it. All 27 starts
  inside a hill stand again, the slowest after 5.2 s. 600 walks each in Sky Reach, Brasscap, Nalati, Cratefall,
  Mossgate and Pine Hollow count the same with it and without it. The limit of this proof: Village, Glowfen,
  Signal Dunes and Driftwood were walked with the version before, which lacks only the exception for gliders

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

## Got worse

- **Mossgate:** pale stone patches with hard edges on some grassy banks at the water. The cure comes with the next
  recook.
- **Sky Reach on the phone:** the place "high" in the slow turn, see the table above.

## Moved to 41

Their price needs a quiet half hour, and that can't come before the cooks are done:

- more room for hidden things, the two flicker cures, the small sky, Nalati's light in the shade
- the sea of cloud
- fewer requests in a fast flight, the ground fetched on the way
- whoever jumps over the abyss without gliding before the winds are loaded goes back after 1.5 s, not at the bottom

## The recook's rules

The rule for Driftwood's hanging vines was the last one. What is found from now on goes on the next recook's list,
unless it's a hole or a place where somebody falls through. Mossgate and Village cook first and wait for nobody.

## Checks at the end, always

Scores, picture pairs and 600 walks per zone; the whole test run and the card's test programs on the final commit; old
and new page in turns at the dearest places; five minutes of play on the finished page.
