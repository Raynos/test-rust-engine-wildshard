# Helper 4, LADDERS: hand-over (29 December, 10:22)

S = <temp>, W = S/teams/engine/w, L = W/4-ladders/target-own/lad

**What it is:** the cure for people who hang on ladders and walls for good, and grid's ride count for lifts, in one hash. Page and server go together. Box 3 of 2.7. **READY stands on train.md since 10:18**, for the page release right after 60.

**Hash:** f15c5afa2d1cdfde8ef220acb85d1c42a2f33806, branch e4-ladders-60 in W/4-ladders: a682cc6cc joined with 59 (main 5d1088c0a), no conflict. All tries ran on a682cc6cc.

**Proven before and after, same starts:** walk_5 in the air: 2 of 2,196 hang with 58's climbing, 0 with the cure. eyrie-3 downwards: 5 of 55, then 0.
**With the cure, all 28 ladders and walls:** 72,424 tries, 6 hang, all on front_roof (58: the same 6).
**NOT shown: eyrie-3 in the air.** With the cure 0 of 1,926. That 58's climbing hangs there with the same starts is not shown: 132 starts under the ground are left out by the new count, and the 259 of 28 December may be the count's fault. Both comparisons were ended unfinished by the chief's word, after 584 s (new count) and 753 s (58's own) of computing.
**Cratefall's 11** were the count's fault: with the same starts 0 of 55 on 58's climbing too. That 58's own program finds the 11 again is missing: `bash S/heavy-front.sh bash L/eleven.sh`, seconds.
**Not cured by the engine:** Brasscap's front_roof (28) and tower (14), solid washing; left out downwards with the cure. The zone's new source b5b05e9a is meant to cure it, not tried yet.

**Tests on a682cc6cc:** physics 278 green, clippy clean. holds.rs: the boulder is red on 58's climbing and green now; the rail is green on both and proves nothing. On f15c5afa2 (10:18): physics 278 green, clippy clean, kit's tests 302 of 304 (two skipped), types clean. Logs L/log-kit.txt, log-physics60.txt, log-clippy60.txt. With 59.1 (main 41cb8d2fc) it merges without conflict, nothing in physics or the kit changed there.

**Next step, each its own call:**
1. READY is written. If the train asks: page and server together, no world file.
2. eyrie-3 in the air: `cd L; bash part.sh bin58new air nalati eyrie-3` (over 10 minutes of computing, so through the heavy line).
3. Brasscap: `python3 -I S/teams/engine/two.py W/4-ladders bash L/rest60.sh` (now at 8: my folder is out of slots/four and five) (builds the program for a pack's solids, compares two parts after the join), then `FRONT=5 bash S/heavy-front.sh bash L/brass.sh PACK`, and again with the finished .wshard: only the file proves what goes out. The pack's path comes on zones-58.md.
4. If main moves: merge, kit's tests again; physics tests only if physics or climbing changed.
5. Film of eyrie-3 before and after: paused. L/climb.sh; needs a page built anew and 58's server from r46/r58x.
6. Phones: paused, state on engine.md, 07:57.

**Where the tries lie:** L/tries-SET/KIND.ZONE.NAME.txt; a part is done only if its .txt is there. Sets: bin58 (58's own program), bin58new (58's climbing, new count), bin59b (the cure). bin59 is an old cure, don't use it. Programs in L/SET. World: L/world58, the same bytes as 58's. Lists: `python3 -I L/zones.py`, state of 09:45 in L/result-0945.txt.

**Traps:**
- Tries where nobody hung before prove nothing about a cure. Always say both numbers.
- W/4-base58 (58's sources with the new count) shares the build folder: `touch` the sources before each build.
- A merge message takes over a path and a list by itself (git's setting): write it anew with `--cleanup=verbatim`, the repo is public.
- `git commit`, card and guard: climb.ts refuses without a turn; the guard refuses redirects and git with a variable path. Tell the lead, don't go round it.

**For the next count:** the lines of who hangs give the height only to 0.1 m and not how far out they began. With both in full, and ONLY reading a file of starts, the hung ones alone could be tried again in minutes.

**May go once Brasscap is through:** W/4-base58, L/world58, L/page59, the stash "boards()…" (stands in grid's 6545efaae).
