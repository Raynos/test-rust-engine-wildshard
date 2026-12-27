# The world in two passes: what trees hide

In the wood of Pine Hollow the card draws 6.6 million triangles for a picture that shows 0.4 million. Near ground,
buildings and trunks already hide what lies behind them (`cover.rs`, `trunks.rs`). Crowns hide nothing, because their
depth is not known before they are drawn. This is the plan to use it all the same.

## What it can bring

Pine Hollow, a view over the wood, 2938 x 1670, an M5 Max, clocks of the card in millions; 12.4 M are 8.3 ms. The
camera stands. Each line is the middle of clean rounds, taken by turns.

| What is drawn                               | Clusters | Triangles | Picture | Main |
|---------------------------------------------|---------:|----------:|--------:|-----:|
| Release 48                                  |  141,000 |    6.64 M |    12.3 |  8.5 |
| What the finished picture's depth lets pass |   40,600 |    1.95 M |     8.2 |  5.5 |
| Only what has a pixel in the picture        |    8,600 |    0.42 M |     6.5 |  3.6 |

- The second line is what one can reach: the real test, squares of 8 pixels and more, with a box round each cluster.
  Its picture is the same but for 0.0002 % of the pixels, and two pictures of 48 differ by 0.0001 %.
- The third is a bound from a list made beforehand. No test finds it.
- What the plan below adds is not in there: a second test, second lists, and the pass cut in two.
- The main pass cut in two, every sample and the depth stored and loaded, costs nothing: 11.8 M against 12.3 M for the
  same targets without the cut. Why it is even less is not known.

## Three ways to get the depth

1. **Cut the main pass in two.** First draw what showed in the last world. Make the squares from that depth, ask all
   other clusters, and draw those that pass in the second half. The depth is there for nothing, but all samples and the
   depth stay in the card's memory between the halves.
2. **Draw that set twice**, first only its depth into the small picture that near ground has. It was built on 24
   December and dropped: the main pass gained 1.4 ms and the cut lost as much or more.
3. **Take the last picture's depth and move it** to where the camera is now. It is wrong wherever something near stood
   in front of a hole: a leaf at 5 m covers the hole in a crown at 50 m, and one step aside the tree behind it has to
   show. The last picture can't know of the hole. In a wood that is the usual case.

So it is the first.

## How it goes

1. The cut places the clusters as today.
2. `cull`, first form: what is in view and has its name in the table of the last world goes on the lists. It asks
   nothing else. What one sees through waits.
3. The first half of the main pass draws it and keeps everything.
4. The squares are made from that depth, all four samples of each pixel.
5. `cull`, second form: every cluster is asked against the squares. Whoever passes puts its name into the table of this
   world, and goes on the lists if the first half hasn't drawn it.
6. The second half draws them, then people, the sky, and what one sees through.

**Nothing is ever late.** Whatever the first half left out, the second has asked for in the same picture and from the
same camera. The table only decides which of the two draws a cluster. An old or empty table costs time, never a hole. So
nothing special is needed after a jump, a lost card or a new size. The proof is a test that stops the table and then
goes elsewhere: the picture has to be the same as the one drawn whole.

**Names** are the key that already puts a copy's clusters in order. It is the same in every picture, wherever a page
lies on the card. 22 bits of it are a place in a table of bits, 0.5 MB for each of three tables. Two clusters with one
place only cost.

**The table belongs to a world and not to a picture**, since on phones a world is shown more than once.

## What it brought, on 27 December

Pine Hollow, the view over the wood, as above. Middle of the runs, one pass and two by turns.

| In the wood        | One pass | Two passes | Less |
|--------------------|---------:|-----------:|-----:|
| Standing           |     12.6 |        9.9 |  2.7 |
| Flying at 40 m/s   |     12.8 |       10.3 |  2.5 |

- 2.0 million triangles in place of 6.6. The bound above had 8.2 M: about 1.6 M go into what the plan adds.
- 15 views in Pine Hollow, Brasscap and Cratefall have the same picture, also when the first half only knows the names of
  another place. In one of them 19 pixels of 4.9 million stand out, and 7 between two pictures drawn whole.
- **Memory:** what stays on the card grew from 1,878 to 2,099 MB, the same in three runs each. The corners that the chip keeps
  got less, but how many those are hangs on what was shown before.
- The kept targets can't share their room with those of the glow or the last step: WebGPU can't lay two textures into one
  place, and those have one sample. Nor can the depth be smaller than the colour it is drawn with.

## Where it is on

- Nowhere by itself yet: `Params::passes` is 0. 1 turns it on where it pays, 2 everywhere, for tests. The change is one line in
  params.rs, and `?passes=1` does the same for one page.
- Also with 1 or 2 only where the large pools are. Low takes one sample and phones have pools of their own, so neither has it.
- **Where it pays** (`hiding::Trial`): what the card has to keep costs the same everywhere, so a place has to save something. One
  world in 120 is drawn in one pass, or three in 60 in two, and the two counts say what two passes save. They come from 30,000
  clusters on and leave below 20,000. The picture is the same either way, so nobody sees them come or go.

## Open

- [x] The price in the wood, standing and flying: at least 2 M less, or it isn't worth its memory.
- [ ] The same in a fast turn. The first run was disturbed.
- [ ] Brasscap's street, Cratefall, the city from 160 m and in the market: at most 0.1 M more.
- [ ] After a jump or a fast turn the first half has nothing to hide with, and the second draws everything in view.
      How dear is that picture?
- [ ] What the whole process weighs in the end, with fewer corners: see [memory.md](memory.md).
- [ ] With 4 bytes of colour the kept targets would take 157 MB in place of 235. But the alpha says which zone's look a
      pixel has, and that would need a byte a sample of its own: 176 MB in all, and every pipeline another target.
- [ ] Flights picture by picture: `tools/passes/fly.ts`. A fast turn in the wood had no fault in 46 places, at most 7 pixels
      off, as between two whole pictures. That was before the rebase onto release 49 and has to be done again.
- [ ] **Not tested: jumps between zones.** The try was no good, because plants still loaded between the pictures it compared.
      What stands in for it are the 15 views above, where the first half only knew the names of another place.
