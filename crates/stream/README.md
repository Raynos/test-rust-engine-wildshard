# stream: what is loaded and drawn

Decides every frame which pages, texture tiles, shaders and movers are loaded and drawn. No
browser code, and nothing is allocated after the start. `src/lib.rs` states the rule it rests on.

## How many pages a picture needs

Pages of 16 KB, at full detail, everything loaded, standing still. Each different page counts
once, under the first column that fits:

- **Seen**: something of it is in this picture. Things behind other things count as seen, so
  this is a little more than the picture truly needs.
- **Turning**: seen as soon as one turns round on the spot.
- **Covered**: in use, but nothing of it is seen from here whichever way one looks. It faces
  away, or finer groups stand in for all of it.
- **Ahead**: fetched before it is needed, for a second of flight in any direction.

| Zones | Rows | Height | Seen | Turning | Covered | Ahead | Held |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| four | 1964 | 2 m | 7,751 | 9,937 | 1,222 | 8,813 | 27,723 |
| four | 1964 | 60 m | 8,222 | 4,258 | 293 | 6,069 | 18,842 |
| four | 1964 | 400 m | 6,735 | 6,020 | 405 | 6,658 | 19,818 |
| four | 1117 | 2 m | 5,801 | 6,155 | 1,843 | 8,510 | 22,309 |
| four | 1117 | 60 m | 4,191 | 4,775 | 343 | 4,791 | 14,100 |
| four | 1117 | 400 m | 3,729 | 4,823 | 210 | 4,862 | 13,624 |
| ten | 1964 | 2 m | 19,542 | 24,720 | 6,489 | 11,119 | 61,870* |
| ten | 1964 | 60 m | 15,027 | 24,515 | 9,258 | 10,798 | 59,598* |
| ten | 1964 | 400 m | 12,918 | 10,781 | 6,887 | 6,498 | 37,084 |
| ten | 1117 | 2 m | 10,272 | 15,083 | 7,145 | 18,751 | 51,251 |
| ten | 1117 | 60 m | 8,637 | 16,586 | 7,875 | 14,853 | 47,951 |
| ten | 1117 | 400 m | 7,337 | 6,918 | 3,824 | 5,122 | 23,201 |

`*` The replay can't hold more than 65,000, so it fetched less far ahead.

- A picture shows 18% to 44% of the pages held.
- **Near pages** (finer data that counts within 240 m) are in all columns. At 2 m they are 7,060
  of the 22,309 for four zones at 1117 rows. Only 1,117 of them belong to something that is
  within 240 m and visible in any direction.

**What was counted**, 22 December 2026: three places of `tools/flight/scenarios/by-hand.json`,
seconds 10, 44 and 75, one direction each. "Rows" is the canvas's height in real pixels; the
picture is 1.547 times as wide. Four zones: `out/v2/roads/next` (village, glowfen, brasscap,
nalati). Ten zones: `out/v2/roads/look`, with `driftwood.c487c536` and the other nine as they were
at 12:53. Several of those are far too heavy still and lighter ones are being cooked.

To count again:

    replay --layout WORLD.json --measure-only --aspect 1.5397 --seen-tris 1e12 --rows 1117 \
      --ride tools/flight/scenarios/by-hand.json --holds 10,44,75

## Detail that comes back at rest (release 41)

After a turn, what is in view gets its detail back within 3 s of rest. On the large pool, over
all ten zones, 8 of 60 rests stay more than 2% coarser than for somebody who just came; in
release 40 it was 40 of 60.

**What it costs:** there is more in the lists when somebody whirls round out of a full rest.
Gaps per picture, summed over 180° in 0.25 s and in 1 s from four directions each, large pool:

| Place    | Release 40 | Release 41 | Change |
|----------|------------|------------|--------|
| Mossgate |      544.3 |      391.3 |   -28% |
| Nalati   |      193.7 |      219.9 |   +14% |
| Sum      |      738.0 |      611.2 |   -17% |

Nalati has more gaps on such a turn than in release 40. The longest lasts as long as before
(0.68 s), and none is left when the view rests.

Counted by replay (`phone --full`, not on `main`) at 60 MB/s, 25 December 2026.
