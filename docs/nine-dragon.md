# Nine Dragon City, rebuilt for this world

**Changed on 26 December, evening: V2's own city stays.** A new layout was built as plain blocks first, and Jake
objected: V2 took very long to build. So its streets, squares, stairs, landmarks and 24 districts stay where they are, with
its own forms, colours, signs and light. Only the weight goes: repeated things become copies, houses become light
closed shells with V2's fronts on them, and what nobody can see is left out. Three entrances are added. Budgets,
the way of building and the tests below still hold; the new places and rings below do not.
Jake allows any technique under it: "change the way the city is rendered, and how we use assets and models and triangles
etc and use different rendering techniques with 99% of the same look". The bar is the same camera in V2 and here.

Jake, 26 December 2026: rebuild and redesign V2 "in spirit using better techniques for an MMO, we still want it to look
dense, lived in, full of detail and amazing". So V2 is the picture to live up to, not a list of pieces to copy.

## Why not copy V2 piece for piece

- **It has one way in.** Its plan names four gates; at road height only the south street reaches the edge.
- **It is too heavy.** A quarter of it takes about three times the clusters and triangles a zone may have, and 1,695
  models where 1,600 are the whole share. It is thousands of single boxes, and those don't melt together far away.
- **It was first grown, then repaired.** Its own notes (`CITY-LESSONS.md`) say what went wrong: a generator that decides
  where streets go makes a maze. Here a person draws every street and square; the generator only fills walls.

## The plan of the city

0 is the height of the roads. The city fills its 500 x 500 m, from -250 to +250. The land's rim lies at 0, so
from the neighbours only the upper half is seen.

- **Four gates**, in the middle of each side, at 0. Each is a bridge of 14 m over the gorge and an arch one knows
  again: Station Road in the north, a covered road in the east, a lantern stair in the south,
  West Market in the west.
- **Four avenues**, 12 to 14 m wide, from the gates to **Dragon Gate Square**, 70 x 70 m, in the middle. From gate
  to square in under a minute's run. Each bends once, so nobody looks through the whole city.
- **All 24 districts of V2 stay** (Jake: "keep all 24"), by name, with their own look and at about their height; the list
  is below. A redesign may move one a little so that a wide way reaches it; it may not drop or merge one.
- **Three rings** to walk round on: low at -90, the roads at 0, the roofs at +110. In every quarter of the city one broad stair
  and one updraft join them. Side lanes leave a street and come back to it; none ends at nothing.
- **Four wells**, 30 to 40 m wide, crossed by bridges, for looking up and down.
- Whoever falls lands on something and finds a way up in sight.

### The 24 districts

By V2's own list (`2026-12-23-opus-bigger-districts-PLAN.md`): Dragon Gate Square, Night Market, Temple Street,
Red Door, Hum Street, Station Road, West Market, Kitchen Line, The Well, New Tower, Coffin Row, Black Streets,
First Station, Riverside, The Foundry, Sparrow Town, Drowned Market, Hanging Village, White Wards, Goodnight Bridge,
The Four Towers, Kite Roofs, Cloud Gardens, Engine Row.

Each has at least 1% of the cube, three neighbours one can walk to, one thing one knows it by from afar, and its own
set of recipes, colours and light. Two pictures of each, V2 beside ours, belong to the proof.

## How it is built

1. **The wall one sees from 1 km is the wall one stands at.** The city is about 120 closed blocks of up to 50 m, on a
   grid of 3 m. They are always drawn, their windows and lights are in their surface. Nearer, more hangs on them: first
   balconies, signs and roofs, then pipes, laundry and lamps, last cups and flower pots. So nothing swaps or jumps.
2. **One kit**: 300 forms, 600 at most with the pieces of the famous places. All else is a copy with a place, a turn,
   a size and a tint. No one-off mesh without a reason written beside it.
3. **Recipes for houses**, about 60, two or three to a district: base with shops, middle, crown, a paint, a decay, a habit (laundry, plants, birds,
   workshops). Neighbours never share one. Recipes speak of who lives there; that is what makes it look lived in.
4. **Dense where one looks**: at eye height along streets, over the head, and at every edge of a drop. Back walls and
   what no street, roof or bridge sees gets its surface and nothing else. No face is stored that touches another.
5. **Solid**: blocks, decks, stairs, rails and stalls as plain boxes of the kit. Little things are `untouched`.
6. **Light**: V2's violet dusk, baked lamps, warm shops, neon with its glow. This is ported already and stays.

## What it may cost

| What                               | Aim     | Never more |
|------------------------------------|---------|------------|
| Download                           | 100 MB  | 150 MB     |
| Models                             | 600     | 1,600      |
| Copies near enough to be tested    | 60,000  | 100,000    |
| `cost --limits`, grid of its kind  | 85 %    | 105 %      |
| Same, in the usual mix             | 70 %    | 85 %       |
| Card, beside Brasscap in turns     | same    | +0.3 M     |

## In which order, and what has to be true before the next step

1. **Grey city**: all 24 districts as blocks, streets, squares and stairs, nothing on them. *True:* four gates walked to the square, all three
   rings and stairs walked, nobody falls through, a stranger can read the map; `--limits` with room to spare.
2. **One slice, finished**: a gate, its avenue, the Night Market and the square. *True:* cooked, in the real
   engine, beside V2's own pictures as dense and as warm; its cost times the city stays inside the table.
3. **The rest**, district by district, a few at a time, each lot cooked and counted before the next one begins.
4. **The whole**: 600 walks, drop test, views from 400 m, 1 km and 2 km, borders with its neighbours, price on a
   quiet Mac, pairs for Jake.

What breaks a line of the table is cut or built differently at that step, never "later".
