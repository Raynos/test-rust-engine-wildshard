# Hand-over of helper 1: is a zone's new file fit to go out? (29 December, 08:48)

S = <temp>, H = S/teams/engine/w/1-whale/target-own/tests, B = S/teams/zones/skyreach/tools/bin (the tops and audit in S/look9/target-stream and target-kinds are from a branch and call online's good files wrong). Nice 20, one process at a time.

## 1. The check, in this order (OLD = online's file; each PACK must be the one its file was cooked from)

1. **Unpack:** `S/fastcook/cook52 back FILE.wshard PLAIN.wshard`. **Engine:** `B/tops PLAIN` (exit 0, "0 wrong"), `B/audit PLAIN` (all zeros on "over my limits", no "THE STREAMER REFUSES IT").
2. **By place:** `bash H/byplace/byplace.sh OLDPACK OLD NEWPACK NEW DIR` writes DIR/shorter.txt, largest first: ball, metres, both rows. "Without a list in the file" in its log must be about 0, else the pack is the wrong one.
3. **Holes:** `bash H/holes/holes.sh PACK FILE DIR 200 "x,y,z;x,y,z"` writes DIR/holes.txt: per list the needed ball or end, worst eye with yaw and pitch. Environment: `DETAILS=1,.45,.1 ROWS=327.68,163.84`. Two files over the same places: H/holes/pine.sh as the pattern, then `H/holes/worse.py NEW.json:name OLD.json:name 5000`.
4. **Rings** (neither the fine form nor its stand-in is drawn). The page's rule comes first (stream/src/fulls.rs, `Costs::mark`): a stand-in is drawn from min(`starts`, nearest partner that is missing); partner = begins to thin at 0.999 to 1.112 times `starts`, clumps touch. So:
   `python3 -W ignore -I H/rings/partners.py DIR/things.npz PLAIN.wshard DIR/partners.npz`, then `PARTNERS=DIR/partners.npz python3 -W ignore -I H/rings/gap.py DIR/things.npz PACK all all OUT.txt` (`ROWS=1964` for a file only High loads). Give PARTNERS to holes.py too, else it counts gaps the page doesn't have.
5. **Land at rest:** H/sky/rest.py as the pattern (replay; folder with world.json and z.wshard = PLAIN; smallest store 163.84 rows, 4096 pages).
6. **Homes:** `python3 -I H/home/tables.py ZONE.wshard ZONE.tables`: 0 groups may differ, 0 boxes reach out. Tables are made from the FINISHED file; after any wider ball, anew.

**Who loads which file** (`files_for` in params.rs): where data/lean/NAME.wshard exists, phones and computers in low graphics load THAT one, only High loads the other. Count the lean file at 327.68 and 163.84 rows, the other at 1,964 rows with the full store. One file for everybody: all rows. Online only the city has a lean file so far; Sky Reach gets one. Every result names rows and who loads the file.

**RED:** a ring with neither form on ground or walls; a list shorter than online's on what one walks on or what stands as a wall; more void than online at any place; engine or homes not zero. Everything else is listed, not red. A yes rests on places over the whole zone, also from the air.

## 2. Proven, and not

- Proven: holes found on Pine Hollow's market and hall as in zones' pictures, gone in set4; by place, 102 of 102 lines twice; homes, 0 of 6,703 differ, and a foreign side file shows 101.
- `tables check` says "missing" for online's side files because those are PACKED (zstd) and it compares bytes. Contents are the same, part for part. It holds only for unpacked side files: `zstd -dc` first (that way round not run yet). The .shade beside it was NOT the reason.
- **Rings, not proven by a picture:** partners.py finds 60 of 191 without a partner, as zones' covered.py does. My first ring count (90 of 122) left the page's rule out and was wrong; the rays had the same mistake, so they were no second proof.
- Not proven: H/byplace/behind.py (what is seen to go sooner against sky or land), written, NEVER RUN. The audit on a ball made far too wide. One GREEN/RED command around it all: not written.

## 3. Jobs waiting

- **What is seen from where** (zones, helper 5): one line per place, list, piece: dots, nearest and farthest metres, sky behind or not; ALL lists loaded, full detail; town, plaza, pond, mill, camp, falls and walks among the places. Take `rays()` and `inside()` from H/holes/holes.py. 12,000 rays = 1,259 dots a ray at 1,266 rows: thin things slip through, say so on it. Nothing of it exists.
- **Holes of the other zones:** NOT running, I stopped it. `bash H/holes/all.sh` counts Pine Hollow again first (take that line out), then Cratefall, Mossgate, six more; result H/holes/zones/NAME/holes.txt. For Sky Reach use section 4, its pack there is wrong. After 08:35 (59's smoke).
- **11:00 cook of Pine Hollow:** still short of before 58.1: wood_old 88, leaf silk 121, metal_plate 219, chunks 10,3,8 and 9,6,12; round Glimmer lists 3579 r33->35, 3687 43->59, 3583 26->38, 3681 44->62, 3587 40->43.

## 4. Sky Reach

Phones 5b7bd3a6, computers 4bc541ee: verdicts in my last report and on zones-58.md (08:46). **Next: the new phones' file.** Rings; the 34 of H/sky/no-partner.txt; `fine metal` 7491 at (1, 218, -42); then the same places: `FREE=1 RAYS=12000 DETAILS=1,.45,.1 ROWS=327.68,163.84 PARTNERS=... python3 -W ignore -I H/holes/holes.py PACK H/sky/both-eyes.npy H/sky/NAME.json new=THINGS.npz`, then `python3 -I H/sky/fair.py NAME.json old-both.json` (High: ROWS=1964, old-high.json). What stands behind a lost ledge: H/sky/why.py, behind-ledges.py.
**Job, not begun: why the land is coarser at the bridge (205, -56) on the smallest store** (0.122 online, 0.032 new). `replay --ride H/sky/bridge.json --holds 1 --fit --rows 163.84 --pages 4096` says pages needed 6,050 and 8,291, but not by kind. Wide balls aren't it: 147 lists asked for online, 140 new, 10 of them for things out of reach, all grass. Wanted: land, lists, models, textures, near pages, each.
Online's pack is gone; sky-reach-light.wspack has the same shapes with other ends. H/sky/placed.py reads copies without a pack, H/sky/reach.py compares them.

## 5. Traps

- Lists shrink with the LAND's detail, not the copies'. Phone: 166.93 m per metre of error at 327.68 rows.
- A shape that ends early may have a coarser stand-in (`starts` in the pack; Sky Reach's `ledges` and `plain ledges`): judge by the hole count, not by the end.
- S/teams/engine/w/*/target-own builds get deleted. replay also lies in S/look9/target-stream/release, but from a branch: only for comparing two files. Its tops and audit are wrong for main.
- Eyes inside rock or between two shells lie; holes.py leaves them out by the backs of surfaces.
- Twins at one place: told apart by the model's box, never by origin and end alone.
- dcg refuses redirects to variable paths: write them out.

## 6. Paused

- **Shadow cure:** commit 3bca6ba40, branch e1-shade-59 in S/teams/engine/feet/repo, checked out in S/teams/engine/w/1-whale/target-own/shade59, bundle ../keep/shade59.bundle. Never compiled; start line on engine.md.
- **Hanging things in the city:** H/hang; the proof failed (a board shows no holder at any distance), so no number of it counts.
- **Raising land groups** (Cratefall's crane, helper 5): H/filled/raise.py: groups 2312, 2637 to 1.35 needs 14 of 3,802 raised, every coarser one at least twice its finer; +0.3 % triangles to 400 m, +17 to 24 % at 1,500 m. Reckoned, no file.
