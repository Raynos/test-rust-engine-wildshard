# Nine Dragon: where it stands

Written on 2026-12-22. All numbers were measured, on a busy Mac. "From 400 m" is the share of
the clusters a full grid may have that a grid of such zones would take: 85% is the goal.

| What                    | Before   | Now              |
|-------------------------|----------|------------------|
| Level 5, file           | 27.2 MB  | 12.9 MB          |
| Level 5, from 400 m     | 134%     | 30%              |
| Levels 5+6, file        | 21.4 MB  | 24.3 MB          |
| Levels 5+6, from 400 m  | 107%     | 40%              |
| Levels 5+6, worst       | 5.40x    | 1.38x, at 8.7 km |
| All nine, file          | 231.6 MB | **doesn't cook** |

"Now" was measured before the far blocks got their rows of lit windows.

## How it works

`src/room/world/geo.ts` sorts what is built by how far off it is drawn: small things and roofs
to 250 m, all of levels 1 to 4 to 400 m, the houses of levels 5 to 8 to 1.25 km and of level 9
to 2.5 km. `silhouette.ts` puts a plain block with lit rows inside each house that shows from
outside. Blocks, floors, slab edges and signs over 12 square metres stay at every distance.
Copies that hold 1,000 triangles or fewer all together are joined, for fewer models.

## Open, in order of worth

1. **The city doesn't cook.** The cook finds no room for a block of thin neon on level 7. It is
   gone by 250 m, but the cook wants a place for it up to 75 m of error. Level 7 alone fails
   too, with 288 models, so it isn't their number. The cook's owner has the report. A way round
   it, not tried: smaller cells for `neon` (`cell` in geo.ts), for a few more models.
2. **Never measured with all nine:** file (aim: under 100 MB), budget, worst distance (aim: 2x).
3. **Models:** 2,117 need a place in the city, where a zone's share is 1,600.
4. **Never seen in pictures:** the lit rows, and all nine together. Look at the top level's slab
   from the air (it should stay), and for sky between the levels at the border.
5. **Flights:** past 1.25 and 2.5 km at 50 m/s, and down a well at 200 m/s.

It needs a cook of `be4497d` or later. Rulings to keep: the glow is the look, the outline stays
as it is up to 2 km, no windows turned into shapes near by, and the fronts stay as they are.
