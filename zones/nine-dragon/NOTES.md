# Nine Dragon: where it stands

Written on 2026-12-22 for whoever goes on. All numbers were measured, on a Mac with a load
of 40 to 60, so times are left out. Files named `out/...` are on that Mac only.

## Done

- The whole city is ported: nine levels, each a space of its own, with its own shaders,
  lights and movers. `node zone.ts` packs it, the tests in `test/` are the zone's own, and
  `viewer/` shows a pack without the engine.
- `4ba27d0` makes it lighter far away, with no change close up (7 pictures, mean difference
  0.01 of 255 or less):
  - **Undersides.** `sides()` in `src/room/world/geo.ts` splits roofs and cloth that are
    seen from both sides into a front and an `|under` shape. The under shape has
    `far: "none"`.
  - **Thin things.** Whatever `THIN` matches (cables, brackets, pots, units, aerials,
    handrails) has `far: "none"` too.
  - Undersides with fewer than 20 copies on a level are baked into one shape a cell.

## Numbers

Cooked with the cook of `e0886e2`. "Budget" is the cook's own line: how many times too heavy
a full grid of zones like this would be, where 1 is the most allowed.

| What             | Before   | After    |
|------------------|----------|----------|
| Level 5, file    | 30.3 MB  | 27.7 MB  |
| Level 5, 500 m   | 494,000  | 354,000  |
| Level 5, 1 km    | 233,000  | 166,000  |
| Level 5, above   | 2.06     | 1.34     |
| Level 5, ground  | 1.64     | 1.23     |
| City, file       | 267 MB   | 231.6 MB |
| City, pages      | -        | 92,393   |
| City, above      | -        | 20.38    |
| City, ground     | -        | 15.00    |

Rows with a distance are triangles left there. `cook check` finds no cracks in the city.
Its always-loaded shape is up to 64 m wrong, and a world over 9 x 9 cells takes 36 m at
most, so the city can't stand in one yet. The aim for the file is under 100 MB.

**The city is far heavier than nine times level 5.** Level 5 alone is 1.34, all nine are
20. I haven't looked into why. Start there. What I'd check first: whether levels that
nobody can see from outside are still drawn far away, and that copies are counted per space,
so every level begins its own lists.

Files: `out/nine-dragon/city-thin.wshard` with its log, `level5-before.wshard`,
`level5-after.wshard`, and `pictures/` with both from 200, 400, 600 and 1,000 m. They look
the same, but for a few cables that are gone. `trial.sh` cooks single levels.

## What I found

- **Roofs.** Front and underside lay in the same place, and the cook can't simplify two
  sheets that touch. Roofs alone at 1 km went from 122,000 to 28,000 triangles without the
  underside.
- **Lanterns.** Their sway isn't what costs. 1,766 copies of 70 triangles are more than the
  cook merges (`MERGED_TRIANGLES`), and its doubled errors put the merge off to 2 km.
- **Window bays as copies: dropped.** One shape for a whole bay gave the same picture, but
  level 5 grew from 30.3 to 42 MB and was heavier at almost every distance. Pieces a level
  has many kinds of don't gain from being copies.
- **The towers' small parts don't repeat** enough to be copies either.

## Two rules asked of the cook

The cook's owner has both on the list, after the far steps:

1. **Lanterns:** no error larger than the model itself, and merging from about 500 m.
2. **Sharing:** models under 3,000 triangles share their pages, where it is 20,000 today,
   with 3 steps kept. Level 5 then takes 22.2 MB and 8,977 pages instead of 27.7 MB and
   10,407, at the same budget (1.35 and 1.24). With 4 steps it is 17.9 MB, but 1.62.

The backs of double sheets are on that list as a third point: the cook could drop them far
away for every zone.

## Next

1. Find out why nine levels weigh so much more than nine times one (above).
2. Cook again once the two rules are in, and compare with the table.
3. If the file is still over 100 MB: the picture textures of signs, then each level's
   share, with `cargo run -p cook --example parts -- <shard> <pack>`.
4. Later: signs through `chart.rs`, the city in the real engine, its own mist until the
   engine has `airDistance`, and `zone.grade` once the engine reads it.

Rulings to keep: no windows turned into shapes or points on the ground, the fronts stay as
they are, and reflections wait until the engine has them.
