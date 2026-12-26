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
| All nine, file          | 231.6 MB | 103.9 MB         |
| All nine, from 400 m    |          | 2.00 times too heavy |
| All nine, from the ground |        | 2.29 times too heavy |

"Now" was measured before the far blocks got their rows of lit windows.

## How it works

`src/room/world/geo.ts` sorts what is built by how far off it is drawn: small things and roofs
to 250 m, all of levels 1 to 4 to 400 m, the houses of levels 5 to 8 to 800 m and of level 9
to 1.3 km. `silhouette.ts` puts a plain block with lit rows inside each house that shows from
outside. Blocks, floors, slab edges and signs over 12 square metres stay at every distance.
Copies that hold 1,000 triangles or fewer all together are joined, for fewer models.

## Open, in order of worth

1. **Weight.** It cooks since b538dd8. Since the numbers above, houses leave by 800 m instead of 1.25 km
   and level 9 by 1.3 km instead of 2.5 km. That is built, but not cooked, weighed or looked at.
   Joining copies of up to 3,000 triangles was tried and taken back on 2026-12-25: 3,527,817
   triangles of its own instead of 3,011,947, for 2,244 groups of copies instead of 2,587.
2. **The border.** The proof finds no crack, but calls the line open up to 142 m high at far steps.
   Between the levels it is open by design, so somebody has to look at pictures.
3. **Models:** 2,117 need a place in the city, where a zone's share is 1,600.
4. **Never seen in pictures:** the lit rows, and all nine together. Look at the top level's slab
   from the air (it should stay), and for sky between the levels at the border.
5. **Flights:** past 1.25 and 2.5 km at 50 m/s, and down a well at 200 m/s.

It needs a cook of `be4497d` or later. Rulings to keep: the glow is the look, the outline stays
as it is up to 2 km, no windows turned into shapes near by, and the fronts stay as they are.
