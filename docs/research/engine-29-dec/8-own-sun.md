# The large shade where one arrives in Signal Dunes (hand-over of team engine's helper, 29 December, 09:45)

S = <temp>, M = <temp>/shade, W = S/teams/engine/w/6-eye/target-own/shade, C = S/teams/zones/mossnal/c59

**State: tests green, never seen in a picture. NOT READY.** The cure is one commit, `b6b93c5a570a3a44b19eecf27d2fb1455439da15`, branch `e6-own-sun`, worktree W (git folder S/teams/engine/feet/repo/.git), directly on main 5d1088c0a (59). Not pushed, not merged. `git -C W log` with W written out shows it.

## The fault
Online, where one arrives in Signal Dunes, the ground in front lies in one large even shade. In the original it is sunny.

## The cause: read in the code and reckoned from the zone files, NOT proven at the card
- Zones with `shadows 1` get live shadows from a shadow picture. It is drawn for ONE zone's sun, the one whose land the player is on. Land reads it only if it has that very sun (`ws_sun` in crates/gpu/src/wgsl/entry.wgsl); all other land uses its baked sun.
- But EVERY zone with `shadows 1` threw into it (rule of b0149f7e4, 25 December, in cut_pages.wgsl).
- Brasscap got `shadows 1` and `shadows_from 250` with 57's world. Since then its rock towers stand in the picture for Signal Dunes' low sun (14 degrees) and darken the sand. Neither the original nor the cook knows that shade.
- `shadows_from 250` doesn't help: it holds only while the player is on Brasscap's land. Signal Dunes says nothing, so 800 m. And the first tower square on the way to the sun is only some 184 m from the arrival (+- 17.6), so "the smaller of both" wouldn't cure it either.
- From 150 m up it is sunny because the picture reaches less far there.

## The cure
A zone throws only into a picture drawn for its own sun: the same test the land makes when it reads. Each cell's row carries its sun's number (ten bits of `open` that were free), the picture carries its own, cut_pages.wgsl compares. For all zones, no zone's name, no special value. All ten suns of 59's world differ, so today no zone throws on a neighbour any more. Decided by the lead, the chief agrees.
Files: gpu rows.rs (`CellRow::throws`, `View::sun_number`), sun.rs, wgsl cut_pages, cells, cull; client skies.rs (`number_of`), world.rs, world/seated.rs, draw.rs; one sentence in packages/sdk/README.md.

## Proven by tests
- On b6b93c5a5 itself, 09:51: gpu all green, client 566 green, and the page builds, client and life (M/page.log).
- Only before the commit moved from c8bb5f528 to 5d1088c0a: `cargo check` of the whole workspace with all targets, and of crates/app. No errors.
- `only_a_zone_with_the_same_sun_throws_shadows_on_its_neighbour` (gpu, sun_movers): green; with the old rule put back it fails, 7 copies where 0 belong. `zones_with_the_same_sun_have_the_same_number` (client).
  The red run was before the move too.

## Not proven
- The cause (first pair below), and that the arrival is sunny with the cure.
- **The risk of this cure:** a big gate or tree right behind a border loses its live shadow on this side. If something visibly floats: not READY, show the lead.
- Cost in ms and MB: not measured. By the code no new memory, and less to draw.

## Next step: three card turns, in this order
Each: `SINCE=4 HARD=<s> bash S/teams/zones/picture.sh bash M/<script> > M/<log> 2>&1`, in the background, with S and M written out.
1. **The cause.** `HARD=240`, M/proof.sh. 59's page twice, with 59's world and without Brasscap's two lines. Compare M/with and M/without, `sd-arrival60` and `sd-back_right`. Shade gone in "without" = cause proven. Shade still there = cause wrong, then compare 56.1 with 57.
2. **The border from both sides.** `HARD=300`, M/border.sh. Old = 59's page, new = the page with the cure, M/border-old and M/border-new: Mossgate | Pine Hollow and Village | Cratefall. Two more places by name: `nalati-crate-in,nalati-crate-out,pine-crate-in,pine-crate-out`. I only know from the height maps that something 38 to 43 m tall stands about 26 m behind the line, NOT whether it is a gate, a tree or a cliff. If none is, find a better place.
3. **The rest.** `HARD=300`, M/after.sh, into M/after-old and M/after-new: the arrival, and three of the largest shades by my list, all beside Nine Dragon: Brasscap cell (-8,-2) at (-213,-8), Mossgate cell (2,2) at (244,0), Signal Dunes cell (2,-27) at (22,150). They show what gets brighter elsewhere.

Also asked for by the lead: no hard line at the border where the shadow ends (76f851d1d made that soft). Tools of an earlier film: S/teams/engine/w/6-eye/target-own/border/ (run.sh, film.ts).
Then READY: tests on the main of that day, one hash, cost, a line in S/teams/train.md.

Old page: the engine2 repo's target-loading/dist59r-75b63655. Main at 5d1088c0a has the same crates and web as it, so a pair shows this change alone. New page: M/dist-cure, built 09:51 from b6b93c5a5 (KEEP it until the pairs are taken). M/border.sh and M/after.sh use it.

## How much shade neighbours throw today (coarse, for ranking only)
Share of standing places in the shade of the worst neighbour: Brasscap 15 %, Signal Dunes 14, Mossgate 13, Village 9, Nalati 9, Driftwood 7, Cratefall 4 (all beside Nine Dragon); Nine Dragon 9 (Driftwood); Pine Hollow 7 (Cratefall). Sky Reach none. Reckoned from height maps in squares of 17.6 m, M/list.py.

## Traps
- **A fresh worktree has no mounts:** three crowd tests of the client fail there. Set `HEROES=<engine2 repo>/out/heroes`.
- Without a graphics card my gpu test says "no card here" and passes. Run it with `-- --nocapture`.
- Sun number 0 means "throws none". It must never equal a picture without a number: hence `throws == 0u ||` in the shader. Past 1,023 suns a zone throws none.
- `cell.open >> 8` is no longer the far list alone: use `ws_far_list`. A branch that still shifts by itself merges without a conflict and is wrong.
- The sun's disc in the sky is a blend of neighbouring suns. It proves nothing about shadows.
- The page reads world.traits, not the single .traits files. M/world-without has the two lines out of both; it is a clone, 59's world is untouched.
- The sunny picture called 56.1 is from page 4f3808ec, which is 53.4.
- Builds: `python3 -I S/teams/engine/two.py W <command>`. The guard refuses git and `>` with variables: literal paths.

## Folders
- W: the worktree, sources only; its Rust build is deleted, so the next build there starts from nothing. May go when the cure is merged. The branch stays.
- M: scripts, lists, logs, dist-cure. M/world-without may go after picture 1.

## Last state
10:25: page built, tests green. The proof waited 70 minutes for the card and the border pair 40, neither got a turn. Both are taken out, nothing of mine runs or waits. **Tests green, never seen in a picture.** There are no pictures in M; the three calls above are ready as they stand.
