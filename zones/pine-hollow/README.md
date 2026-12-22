# Pine Hollow

The clean-room Pine Hollow as an Engine 2 zone, world only. `source.json` names the room's commit.
`wshard build pine-hollow` makes the full version, `--variant travel` the one for the grid.

## How it stands (2026-12-22)

- Colours match the room at the floor, ferns, river bank and roof. Missing: the room's sun flecks,
  warm haze and light shafts.
- Newest packs: `out/pine-hollow.travel.wspack` 15c1e5ff7a31575a, `out/pine-hollow.wspack`
  bf8e6d096c816e56. They need a cook from 2d34e8c on: older ones refuse `gone` and `thin`.
- **Still too heavy:** 3.20 times from 400 m, 2.75 from the ground. Measured with a cook around
  be4497d, without a road ring, load about 60. The version before took 3.78 and 3.28.
- This pack has no road ring yet, and its border is not proved. The version before was closed as
  a pack, but its cook opened 44 m of the west border at one far step (cook program 71ddb24).

| From | Clusters | Guide | Thousand triangles | Guide |
|---|---:|---:|---:|---:|
| 500 m | 25,511 | 19,500 | 946 | 680 |
| 1 km | 19,689 | 8,600 | 621 | 295 |
| 2 km | 6,615 | 2,950 | 296 | 117 |
| 4 km | 2,355 | 1,100 | 149 | 55 |
| 8 km | 1,403 | 200 | 94 | 12 |

## How a tree is built (`src/forest.ts`, `src/middle.ts`)

One stand-in inside the other. Each shader hides its crown until the bigger one starts to leave.

- Full crown and trunk leave from 120 to 340 m. A middle crown and a plain trunk follow.
- Tall spruces have a third crown of 8 rings, and their middle one leaves from 330 to 490 m.
- Giants have three crowns: they change over at about 175 to 500 m and 600 to 1,500 m.

## Open, in order of worth

1. **Far trees.** The cook puts loose pieces in one cluster only within 10 m of each other, so a
   far spruce of 8 loose rings takes 5 clusters, not 1. Linked rings on every tree cut 500 m to
   14,763 clusters, but then the cook finds no simpler crown and far away it gets much worse:
   6.18 times in all. Wanted: linked near, still simplified past 2 km.
2. **8 km and beyond:** 8 times the guide. Forest floor, giants' crowns and joined trunks barely
   get simpler there. Partly the cook's side.
3. Some giants look denser and darker than before from 500 to 1,000 m.
4. The hollow inside the giant tree, the mines and the canopy town aren't ported.
