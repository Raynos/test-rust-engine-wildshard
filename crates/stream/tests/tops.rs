//! The last group of a model has to be there before any batch that places it. So it may never count as farther off than such a
//! batch, nor than a copy of its model, whose finer groups hang from it: what waits for it would never come.
//!
//! TOPS_ZONES=/path/a.wshard,/path/b.wshard cargo test --release -p stream --test tops -- --ignored --nocapture

use std::collections::BTreeSet;
use stream::costs::{Clump, Costs};
use stream::nearest::Stands;
use stream::pos::{Box3, V3, box_dist, len, sub};
use stream::real::RealZone;
use stream::sim::{flight::Rig, host::Net, model::World};
use stream::{Config, Sabotage, WorldPos, check};

/// Bytes on a boundary that a shard's records need.
struct File(Vec<u128>, usize);

impl File {
    fn bytes(&self) -> &[u8] {
        &bytemuck::cast_slice(&self.0)[..self.1]
    }
}

fn files() -> Vec<(String, File)> {
    let list = std::env::var("TOPS_ZONES").expect("set TOPS_ZONES to one shard or more, with commas between");
    let one = |path: &str| {
        let raw = std::fs::read(path).unwrap_or_else(|e| panic!("{path}: {e}"));
        let mut words = vec![0u128; raw.len().div_ceil(16)];
        bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..raw.len()].copy_from_slice(&raw);
        (path.to_owned(), File(words, raw.len()))
    };
    list.split(',').map(one).collect()
}

struct Dice(u32);

impl Dice {
    fn roll(&mut self, from: f32, to: f32) -> f32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 17;
        self.0 ^= self.0 << 5;
        from + (to - from) * (self.0 as f32 / u32::MAX as f32)
    }
}

/// A batch, a last group that it waits for, and what may not be nearer than that one counts.
struct Hang {
    batch: u32,
    top: u32,
    /// The box round all copies: the brain never counts it as nearer than by that.
    wide: Box3,
    own: Box3,
    clumps: std::ops::Range<usize>,
}

fn hangs(zone: &RealZone, costs: &Costs) -> Vec<Hang> {
    let mut all = Vec::new();
    for (g, k) in (0u32..).zip(&costs.groups).filter(|(_, k)| k.clumps > 0) {
        for up in zone.ups(g).iter().filter(|u| costs.is_model(u.group)) {
            let own = zone.kids(up.group).iter().find(|k| k.group == g).expect("a batch is among the finer groups of its tops").bounds();
            let from = k.first_clump as usize;
            all.push(Hang { batch: g, top: up.group, wide: up.bounds(), own, clumps: from..from + usize::from(k.clumps) });
        }
    }
    all
}

fn middle(b: &Box3) -> V3 {
    std::array::from_fn(|k| 0.5 * (b[k] + b[k + 3]))
}

type Rows = [[f32; 4]; 3];

fn on(r: &Rows, p: V3) -> V3 {
    std::array::from_fn(|k| r[k][0] * p[0] + r[k][1] * p[1] + r[k][2] * p[2] + r[k][3])
}
fn back(r: &Rows, p: V3) -> V3 {
    let d: V3 = std::array::from_fn(|k| p[k] - r[k][3]);
    std::array::from_fn(|k| r[0][k] * d[0] + r[1][k] * d[1] + r[2][k] * d[2])
}
fn pose(k: &format::ClipKey) -> Rows {
    let [x, y, z, w] = k.rot;
    let r = [
        [1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y - w * z), 2.0 * (x * z + w * y)],
        [2.0 * (x * y + w * z), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z - w * x)],
        [2.0 * (x * z - w * y), 2.0 * (y * z + w * x), 1.0 - 2.0 * (x * x + y * y)],
    ];
    std::array::from_fn(|i| [r[i][0], r[i][1], r[i][2], k.pos[i]])
}

/// Where the middle of a clump may be: where it stands, or at each key of its mover's own path. What hangs on a mover that
/// hangs on another is left out: `carried` counts them.
fn places(shard: &format::Shard<'_>, c: &Clump, carried: &mut [usize; 2]) -> Vec<V3> {
    let Some(m) = (c.rides as usize).checked_sub(1).and_then(|m| shard.movers.get(m)) else { return vec![c.at] };
    let keys = shard.clip_keys.get(m.first_key as usize..m.first_key as usize + m.key_count as usize).unwrap_or_default();
    if m.parent >= 0 || keys.is_empty() {
        carried[1] += 1;
        return Vec::new();
    }
    carried[0] += 1;
    let local = back(&pose(&keys[0]), c.at);
    keys.iter().map(|k| on(&pose(k), local)).collect()
}

/// By how much the last group counts as farther than the batch, or than a copy in it.
fn too_far(stands: &Stands, costs: &Costs, h: &Hang, at: V3, copies: &[(V3, f32)], reach: f32) -> f32 {
    let (last, batch) = (stands.away(costs, h.top, at, 0.0, reach), stands.away(costs, h.batch, at, 0.0, reach));
    let d = box_dist(at, &h.wide).max(last.near);
    // The brain takes the box round all copies for the finer groups too.
    let copy = copies.iter().map(|(p, r)| (len(sub(*p, at)) - r).max(0.0)).fold(f32::MAX, f32::min).max(box_dist(at, &h.wide));
    // And it is there as long as a copy in the batch can be seen.
    // The batch itself counts by its nearest clump, but never as nearer than its box.
    (d - copy.min(box_dist(at, &h.own).max(batch.near))).max(if last.until > batch.until { last.until - batch.until } else { f32::MIN })
}

#[test]
#[ignore = "reads whole shards"]
fn no_last_group_counts_as_farther_than_what_waits_for_it() {
    // In a small picture lists end nearer by, and those with stand-ins are held.
    let reaches = [Config::laptop(), Config { rows: 600.0, ..Config::laptop() }].map(|c| c.reach());
    for (path, file) in files() {
        let shard = format::Shard::parse(file.bytes()).expect("a shard; a published file has to go through `cook back` first");
        let (costs, zone) = (Costs::of(&shard).unwrap(), RealZone::read(file.bytes()).unwrap());
        let mut stands = Stands::of(&shard, &costs, &|_, _| None);
        let all = hangs(&zone, &costs);
        assert!(!all.is_empty(), "{path} has no copies");
        let mut carried = [0; 2];
        let copies: Vec<Vec<(V3, f32)>> = all.iter().map(|h| {
            let each = costs.clumps[h.clumps.clone()].iter();
            // Only the copies of the model whose last group this is count, but all of them are in the batch's box.
            each.flat_map(|c| places(&shard, c, &mut carried).into_iter().map(|p| (p, c.radius)).collect::<Vec<_>>()).collect()
        }).collect();
        let (mut dice, mut looks) = (Dice(0x9E37_79B9), 0u64);
        let world = zone.info.bounds;
        // Each look asks every last group for the clumps of all its batches.
        for i in 0..if all.len() > 5_000 { 150 } else { 2000 } {
            let h = &all[(dice.roll(0.0, all.len() as f32) as usize).min(all.len() - 1)];
            // Anywhere, beside a batch, and at where the last of its copies goes, a little nearer and a little farther.
            let at: V3 = match i % 3 {
                0 => std::array::from_fn(|k| dice.roll(world[k] - 40.0, world[k + 3] + 40.0)),
                1 => std::array::from_fn(|k| dice.roll(h.own[k] - 3.0, h.own[k + 3] + 3.0)),
                _ => {
                    let end = costs.clumps[h.clumps.clone()].iter().map(|c| c.gone_at).fold(0.0, f32::max);
                    let (m, round) = (middle(&h.own), dice.roll(0.0, std::f32::consts::TAU));
                    let far = end + dice.roll(-8.0, 8.0);
                    [m[0] + far * round.cos(), m[1], m[2] + far * round.sin()]
                }
            };
            for (h, copies) in all.iter().zip(&copies) {
                let by = too_far(&stands, &costs, h, at, copies, reaches[i % 2]);
                assert!(by <= 2.0e-3, "{path}: seen from {at:?} group {} is {by} m farther off than batch {} or a copy in it", h.top, h.batch);
                looks += 1;
            }
        }
        // The words that a worker hands over say the same.
        let same = Stands::from_words(&stands.to_words()).expect("good words");
        assert!(all.iter().all(|h| same.away(&costs, h.top, middle(&world), 0.0, reaches[1]) == stands.away(&costs, h.top, middle(&world), 0.0, reaches[1])));

        // Broken on purpose: one box after another is lost. From a copy in each batch it has to show, unless another batch
        // of the same model stands right there.
        let (mut lost, mut found) = (0, 0);
        for n in 0..40 {
            let kept = stands.clone();
            stands.lose(n);
            if stands != kept {
                lost += 1;
                found += usize::from(all.iter().zip(&copies).any(|(h, c)| too_far(&stands, &costs, h, c.first().map_or(middle(&h.own), |c| c.0), c, reaches[0]) > 2.0e-3));
            }
            stands = kept;
        }
        println!("{path}: {looks} looks at {} pairs, {} clumps ride and {} ride on something that rides; {found} of {lost} lost boxes found", all.len(), carried[0], carried[1]);
        assert!(found > 0 && 2 * found >= lost, "a lost box has to be found");
    }
}

/// Nothing gives way here, so that the way to a place can't matter for how much detail there is.
fn roomy() -> Config {
    Config { page_slots: 65_535, page_limit: 65_535, view_tris: 1.0e12, seen_tris: 1.0e12, view_first: false, winners: false, timeout_s: f64::INFINITY, ..Config::laptop() }
}

/// The batches that are drawn.
fn drawn(rig: &Rig, costs: &Costs) -> BTreeSet<u32> {
    let all = check::held_by(&rig.brain).into_iter().filter(|(is, _, _)| is[2]).map(|(_, who, _)| who[1]);
    all.filter(|&g| costs.groups[g as usize].clumps > 0).collect()
}

/// Whoever flies up to things that end with distance sees there what somebody sees who jumps there. Past its end a batch may sleep,
/// but it has to wake up in time.
#[test]
#[ignore = "reads whole shards"]
fn who_flies_up_to_it_sees_what_who_jumps_there_sees() {
    for (path, file) in files() {
        let shard = format::Shard::parse(file.bytes()).expect("a shard; a published file has to go through `cook back` first");
        let costs = Costs::of(&shard).unwrap();
        let (stands, near) = (Stands::of(&shard, &costs, &|_, _| None), shard.tables.pages.iter().map(|e| e.near_page).collect::<Vec<u32>>());
        let zone = RealZone::read(file.bytes()).unwrap();
        // Batches of which nothing is left at some distance, one for each 20 m of that.
        let mut ends: Vec<(u32, f32, Box3)> = hangs(&zone, &costs).into_iter().filter_map(|h| {
            let all = &costs.clumps[h.clumps.clone()];
            let end = all.iter().map(|c| if c.gone_at > 0.0 { c.gone_at } else { f32::MAX }).fold(0.0, f32::max);
            (end < 400.0 && all.iter().all(|c| c.rides == 0)).then_some((h.batch, end, h.own))
        }).collect();
        ends.sort_by(|a, b| a.1.total_cmp(&b.1).then(a.0.cmp(&b.0)));
        ends.dedup_by_key(|e| (e.1 / 20.0) as u32);
        if ends.is_empty() {
            println!("{path}: nothing ends with distance");
            continue;
        }
        let world = World::from_layout(vec![zone], &[0]);
        let start = || {
            let mut rig = Rig::new(roomy(), Net { segment: 1, ..Net::local() }, &world, 7);
            rig.host.near_pages = vec![near.clone()];
            rig.step = 1.0 / 60.0;
            rig.brain.set_costs(0, costs.clone());
            rig.brain.set_stands(0, stands.clone());
            rig
        };
        for &(batch, end, own) in ends.iter().take(6) {
            let m = middle(&own);
            let half = 0.5 * (own[3] - own[0]);
            let to = |x: f32| WorldPos::new(0, 0, [m[0] + x, m[1], m[2]]);
            let stand = |rig: &mut Rig, x: f32, jump: bool| {
                for f in 0..12 * 60 {
                    rig.brain.look([-1.0, 0.0, 0.0]);
                    rig.frame(to(x), [0.0; 3], jump && f == 0, &mut |work| work());
                }
            };
            let mut flown = start();
            let mut x = half + end + 80.0;
            stand(&mut flown, x, true);
            // Up to it, and away again.
            for goal in [half + end + 10.0, half + end - 5.0, half + 0.6 * end, half + 2.0, half + end - 5.0, half + end + 60.0] {
                let speed = if goal < x { -25.0 } else { 25.0 };
                while (goal - x) * speed > 0.0 {
                    x += speed / 60.0;
                    flown.brain.look([-1.0, 0.0, 0.0]);
                    flown.frame(to(x), [speed, 0.0, 0.0], false, &mut |work| work());
                }
                stand(&mut flown, x, false);
                let mut jumped = start();
                stand(&mut jumped, x, true);
                let (a, b) = (drawn(&flown, &costs), drawn(&jumped, &costs));
                let missing: Vec<_> = b.difference(&a).collect();
                // What has ended isn't missed either: a page would wait for it before it lets anybody fly.
                let rough = [&flown, &jumped].map(|r| r.brain.stats.rough);
                assert_eq!(rough, [0.0; 2], "{path}: {} m from batch {batch} the picture counts as unfinished", x - half);
                assert!(missing.is_empty(), "{path}: {} m from batch {batch}, which ends at {end} m, who flew there lacks {missing:?}", x - half);
                println!("{path}: batch {batch}, {:.0} of {end:.0} m: {} batches drawn, {} more than after a jump, {} pages needed", x - half, a.len(), a.difference(&b).count(), flown.brain.stats.pages_needed);
            }
        }
    }
}

/// Whoever stands among copies while detail is low sees all that is to come on. The last group of a model counts as near by its
/// batches, and nothing that hangs from it comes before it. Its own nearest copy may stand farther off than it would load for.
#[test]
#[ignore = "reads whole shards"]
fn nothing_waits_for_near_pages_that_nobody_asks_for() {
    let reach = Config::laptop().reach();
    let mut before = 0;
    for (path, file) in files() {
        let shard = format::Shard::parse(file.bytes()).expect("a shard; a published file has to go through `cook back` first");
        let costs = Costs::of(&shard).unwrap();
        let (stands, near) = (Stands::of(&shard, &costs, &|_, _| None), shard.tables.pages.iter().map(|e| e.near_page).collect::<Vec<u32>>());
        let zone = RealZone::read(file.bytes()).unwrap();
        // Where a batch counts as here and the nearest copy of its model stands so far off that only the zone's own shader reaches
        // it. Of small models, which load late: one spot for each, evenly out of all of them.
        let all = hangs(&zone, &costs);
        let (mut dice, mut tops) = (Dice(0x9E37_79B9), Vec::<(u32, V3)>::new());
        for h in &all {
            let error = zone.ups(h.batch).iter().find(|u| u.group == h.top).expect("its top").error;
            if tops.iter().any(|t| t.0 == h.top) || !(0.02..0.075).contains(&error) || !zone.tex(h.top).iter().any(|t| t.is_near()) {
                continue;
            }
            let copies: Vec<&Clump> = all.iter().filter(|o| o.top == h.top).flat_map(|o| &costs.clumps[o.clumps.clone()]).collect();
            let at = (0..200).map(|_| -> V3 { std::array::from_fn(|k| dice.roll(h.own[k] - 14.0, h.own[k + 3] + 14.0)) }).find(|&at| {
                let (top, copy) = (stands.away(&costs, h.top, at, 0.0, reach), copies.iter().map(|c| len(sub(c.at, at)) - c.radius).fold(f32::MAX, f32::min));
                box_dist(at, &h.wide).max(top.near) + 5.0 < copy && top.until < 0.0 && (36.0..41.0).contains(&copy)
            });
            tops.extend(at.map(|at| (h.top, at)));
        }
        let spots: Vec<V3> = tops.iter().step_by((tops.len() / 16).max(1)).map(|t| t.1).take(16).collect();
        println!("{path}: {} models have such a spot, {} of them are looked at", tops.len(), spots.len());
        let world = World::from_layout(vec![zone], &[0]);
        // TOPS_SPOT=x,y,z is looked at first: where a jump into the zone ends.
        let named = std::env::var("TOPS_SPOT").ok().map(|s| s.split(',').map(|n| n.parse::<f32>().expect("metres")).collect::<Vec<_>>());
        let spots: Vec<V3> = named.iter().map(|n| [n[0], n[1], n[2]]).chain(spots).take(8).collect();
        // The longest that any group waits in vain, in frames. Pages come over a line, so most of them after the first picture.
        let run = |sabotage: Sabotage, view_first: bool| {
            let cfg = Config { sabotage, view_first, ..Config::laptop() };
            let net = Net { segment: 1, bytes_per_s: 25.0e6, ..Net::local() };
            let (mut longest, mut pages) = (Vec::new(), 0);
            for &at in &spots {
                let mut rig = Rig::new(cfg, net, &world, 7);
                rig.host.near_pages = vec![near.clone()];
                rig.step = 1.0 / 60.0;
                rig.brain.set_costs(0, costs.clone());
                rig.brain.set_stands(0, stands.clone());
                rig.brain.line_brings(25.0e6, 0.02);
                rig.brain.is_too_large(0, true);
                rig.brain.is_unseen(true);
                let mut since = std::collections::HashMap::<u32, u32>::new();
                let mut most = (0, 0);
                for f in 0..10 * 60 {
                    rig.brain.look([-1.0, 0.0, 0.0]);
                    rig.frame(WorldPos::new(0, 0, at), [0.0; 3], f == 0, &mut |work| work());
                    let now: BTreeSet<u32> = check::waits_in_vain(&rig.brain).into_iter().collect();
                    since.retain(|g, _| now.contains(g));
                    for g in now {
                        let n = since.entry(g).or_default();
                        *n += 1;
                        most = most.max((*n, g));
                    }
                }
                longest.push(most);
                pages += check::near_held(&rig.brain);
            }
            println!("{path}, {sabotage:?}, view first {view_first}: longest wait in vain at each place, in frames, and whose: {longest:?}; {pages} near pages held");
            longest.iter().map(|m| m.0).max().unwrap_or(0)
        };
        for view_first in [false, true] {
            before = before.max(run(Sabotage::OnlyItsCopyAsks, view_first));
            let after = run(Sabotage::None, view_first);
            // A group asks when its turn to be looked at comes, and that takes some frames: 4 to 7 here, against 60 and more without asking.
            assert!(after <= 12, "{path}, view first {view_first}: {after} frames");
        }
    }
    assert!(before > 60, "by the nearest copy alone some have to wait in vain for a second, or this test sees nothing");
}
