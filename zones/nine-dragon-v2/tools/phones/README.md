# The phones' city: railings, colours, windows, lamps

There is one phones' file of this city, `lean/nine-dragon-v2.wshard`. All phones load it, and computers with little graphics
memory. It must stay under 44,870,000 bytes. Nothing here is part of the page or of the zone's build.

## Railings: out of the computers' finished file

`lean.ts` left out all that is called `city small`, and that is what the railings are called. So phones drew 232 of 9,601 rails
and none of the 5,329 posts, and one walked through three of four rails that stand beside a floor. The phones' pack isn't kept
anywhere, so the railings come straight out of the computers' finished file into the phones' finished file, without a cook:

```sh
P=nine-dragon-v2; A=before/lean; C=computers; N=new/lean
node zones/$P/tools/phones/rails.ts rails.list
cook borrow $A/$P.wshard $C/$P.wshard rails.list drawn.wshard rail=0.6 post=0.6 side=0.5 parapet=0.4
cook holds drawn.wshard $C/$P.wshard rails.list $N/$P.wshard
cook floor $A/$P.floor $A/$P.wshard $N/$P.wshard $N/$P.floor
node tools/world/regrain.ts before/world.grain $A/$P.wshard $N/$P.wshard new/world.grain
```

Then `tools/world/next.ts` makes tables, ways and the world's file. `new/` needs the city's other files too, as they are.
**`world.grain` goes along,** though it doesn't lie in `lean/`: it names the phones' file by its sum.

- **Drawn:** each rail is a copy of one box of twelve triangles, as on computers, with its own size, colour and light. 22,434
  copies take 240 KB. The shares behind the names let them fade sooner than on computers. With the full distances the south gate
  had up to 5.3 % more pieces, with these it has 1.6 % at the most.
- **Solid:** only what is drawn, and only railings and barriers beside a floor. All that is solid on computers and drawn here
  would take 947 KB, and there is room for 760.
- **Unseen walls:** what is solid here, drawn nowhere and not there on computers either goes. That was the shut south gate.
  Some 16 km of unseen walls are left, for computers have something there: they may keep people out of a pit.
- **Not there yet:** 315 parapets and 10 rails, which aren't copies on computers.

## What was wrong about the 48 MB

It was said that solid railings cost 48 MB. They never did. The number was a second whole phones' city, 48,076,893 bytes, that
would have lain on the server beside the first: one for iPhones, one for Android and small computers. A railing in the file
itself takes some 10 bytes to draw and 30 to hold people. All of it together takes 0.94 MB more to download, in the one file
that all phones share.

## The tools for the pack

Phones have their own, leaner pack of this city. These tools change that pack before it is cooked.

| File              | What it does                                            |
|-------------------|---------------------------------------------------------|
| `dress.py`        | l10: plain fronts get the colour of the real wall       |
| `redress.py`      | l12: does that once more, without `dress.py`'s faults   |
| `addlamps.py`     | brings lost small lamps back, nearest to a way first    |
| `holes.py`        | finds fronts one would look through on phones only      |
| `ray.c`           | the rays that all of them use                           |
| `holes-l12.json`  | 231 points in 31 fronts where l12 has such holes        |
| `bare-l10b.json`  | 549 spots that lost a window, lamp or sign in l10b      |

The phones' pack itself (L10) isn't kept anywhere, only the file that was cooked from it. Whoever cooks the phones' city again makes
that pack anew from the computers' one first, and puts the railings in once more afterwards.

Build the rays once: `cc -O3 -shared -fPIC -o ray.dylib ray.c`. Python needs numpy.

## What went wrong in l10

`dress.py` paints the plain stand-ins that phones see instead of far walls. It had three faults:

1. It took the colour of a dark layer hidden behind the wall for some fronts. They came out black.
2. Its early way out of the shader skipped the rule that lets a stand-in step back near by. So stand-ins hid real houses,
   the one at the arrival among them.
3. The same early way out switched off the windows that the wall's own shader paints.

## l12 and l12b

- FULL is the computers' pack, L10 the phones' pack after `dress.py`. EYES is a file `{"eyes": [[x, y, z], ...]}` with
  places on people's ways.
- **l12** is for measuring only and never goes out. In 31 of the 143 fronts that step back one looks through the house
  where computers have a wall.
- **l12b** was to follow it: those fronts keep their stand-in, and lamps come back up to 40 m from a way. It has not
  been cooked. If it ever is, it takes the place of the one phones' file and doesn't lie beside it.

```sh
EYES=ways.json python3 -I redress.py FULL L10 l12b-bare.wspack changed.json holes-l12.json
python3 -I addlamps.py FULL l12b-bare.wspack l12b.wspack bare-l10b.json 40
python3 -I holes.py FULL l12b.wspack L10 holes-l12b.json
```

The last line must say `HOLES 0`, or near it with every point looked at. `-` instead of an output pack only tells the
numbers.

## Rules in the numbers

- On phones the real walls begin to shrink at 88 m and end at 110 m. So stand-ins come between 66 and 86 m, not between
  118 and 138 m as on computers.
- What one sees from the south gate keeps its stand-ins. There is no room for more there.

## Known

- Run twice, once from here and once as it was made, `redress.py` gave 16,763 and 16,764 fronts of another colour. Which
  front it is, and why, nobody has looked for.
- `redress.py` parts fronts by colour too, so it keeps 34 stand-ins where `holes.py` counts 31 fronts.

## Open

- At the south gate l12 has about 435,000 triangles and 10,640 pieces, reckoned from the file. The goal is 396,000 and
  9,507. To try: the plain blocks coarser far away. Windows and signs stay.
- Memory and frames of l12 on a real iPhone, the south gate first.
- Windows that phones lost and computers have: count them again on l12, the stand-ins change that list.
- About 75,000 m² of other stand-ins now come at 66 m as well and cover real windows with painted ones. Nobody has
  looked at that in the game yet.
