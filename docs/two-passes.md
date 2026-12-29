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

**The second list stands behind the first.** People, their shadows, one's own hero, the lamps on them and the waves look
up the ground they stand on in the list of what was drawn (`ws_seen`). At first the second `cull` wrote its list over the
first one's, and whoever stood on ground from the first half had no shadow. Now it goes on behind: `ws_lists.already` says
where, and only ids from there on are put in order and drawn again.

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

On 28 December once more, release 54's world, 3456 x 2234, whole picture, by turns in one load, the middle of three calm rounds:

| Pine Hollow's wood  | Card's time | Frames a second | Triangles |
|---------------------|------------:|----------------:|----------:|
| One pass            |     11.5 ms |              64 |     6.9 M |
| Two passes          |      9.8 ms |              74 |     1.9 M |

**Tried and dropped:** leaves and all else that is cut out in two steps, first their holes and depth, then their look once for each
dot that stayed. The wood went from 11.7 to 13.8 ms in one pass and from 9.8 to 11.2 in two: the corners cost more than the looks.

## Where it is on

- On computers with the large pools, where it pays: `Params::passes` is 1. 0 turns it off, 2 has it everywhere, for tests, and
  `?passes=` does the same for one page.
- Low takes one sample and phones have pools of their own, so neither has it.
- **Its memory is only taken where it pays.** What is kept between the passes is made for the first world in two passes and
  goes 240 pictures after the last one (`Renderer::keep_second`). Elsewhere the samples stay in the chip as before.
  The depth of all samples has a place of its own (`Targets::deep`): shafts of sun, sunbeams and dark lines read it too, so it
  is also there while a zone in view has one of those.
- **To turn it off without a new build,** one line in the head of `index.html`, before all other scripts, puts `passes=0` into the
  page's own address with `history.replaceState`.
- **Where it pays** (`hiding::Trial`): what the card has to keep costs the same everywhere, so a place has to save something. Three
  worlds are drawn in two passes, and they stay if those saved 30,000 clusters against one. They leave once the second hides fewer
  than 20,000. While they are on, no world is drawn in one for a trial: the driver's store of corners never shrinks, and one such
  picture in the wood took 80 to 250 MB for good. The picture is the same either way, so nobody sees them come or go.
- A place with fewer than 45,000 clusters is never tried. Elsewhere three worlds are drawn in two, and after each try that saved
  too little the next waits twice as long, from 60 to 7,680 pictures: a try has to make what is kept.
- **The tries begin anew** after a jump, 200 m further on, and when all of a zone has come (`hiding::Anew`). Before, those that fell
  into loading put off the next ones, and the wood stood in one pass for as long again as it had loaded. A try whose counts
  got lost is made again after 60 pictures, and doesn't count as one that saved too little.

## Open

- [x] The price in the wood, standing and flying: at least 2 M less, or it isn't worth its memory.
- [ ] The same in a fast turn. The first run was disturbed.
- [ ] Brasscap's street, Cratefall, the city from 160 m and in the market: at most 0.1 M more.
- [ ] After a jump or a fast turn the first half has nothing to hide with, and the second draws everything in view.
      How dear is that picture?
- [ ] What the whole process weighs in the end, with fewer corners: see [memory.md](memory.md).
- [ ] With 4 bytes of colour the kept targets would take 157 MB in place of 235. But the alpha says which zone's look a
      pixel has, and that would need a byte a sample of its own: 176 MB in all, and every pipeline another target.
- [x] Flights picture by picture, `tools/passes/fly.ts`: 81 places in ten zones with people, water and lamps, one's own hero on
      foot and swimming, and eight jumps between zones. At most 11 pixels off, as between two pictures in one pass.
