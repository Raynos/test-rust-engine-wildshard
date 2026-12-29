//! A plain shape that stands in for a tree isn't drawn where the tree is there. So at least one of the two has to be there, whole,
//! at every place, in every picture: in flight, after a jump, on a small screen, and when the client has no room for the trees.

use stream::costs::{Clump, Costs, Curves, GroupCost, STEPS};
use stream::fulls::rises;
use stream::layout::{Rng, mix};
use stream::meta::Placement;
use stream::nearest::Stands;
use stream::pos::{V3, WorldPos, len, sub};
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{FOREST, World, Zone};
use stream::sim::parting::{grown, sees_ball, weight};
use stream::{Config, Sabotage};

/// The trees begin to go at the first and are gone at the second. Their stand-ins start at the first.
const LEAVES: [f32; 2] = [95.0, 128.0];
/// The step of a made-up zone whose groups place them: on a large screen they are whole up to about 120 m.
const TIER: usize = 3;
const SPREAD: f32 = 24.0;
/// Seconds in which `rises` brings the number from nothing to 95 m, after the last group has slid in: 2 ln(1 + 95 / 20) = 3.5.
const SETTLES: f32 = 3.55;

struct Tree {
    group: u32,
    foot: V3,
    rank: f32,
}

/// Trees round the middle of each group of one step, and what the streamer is told about them.
fn wood(z: &Zone, seed: u64) -> (Vec<Tree>, (Costs, Stands)) {
    let mut rng = Rng(seed);
    let mut groups = vec![GroupCost::default(); z.pages() as usize];
    let ball = |at, radius, thin_from, gone_at| Clump { at, radius, count: 5.0, thin_from, gone_at, ..Clump::default() };
    // One clump for all stand-ins of the zone.
    let mut clumps = vec![ball([0.0; 3], 500.0, LEAVES[0], 0.0)];
    groups[0] = GroupCost { clumps: 1, ..GroupCost::default() };
    let mut trees = Vec::new();
    for group in 1..z.pages() {
        let (tier, i) = z.place_of(group);
        if tier != TIER {
            continue;
        }
        let b = z.bounds(tier, i);
        let middle = [0.5 * (b[0] + b[3]), b[1], 0.5 * (b[2] + b[5])];
        for _ in 0..5 {
            let (turn, out) = (rng.unit() * std::f32::consts::TAU, rng.unit() * SPREAD);
            trees.push(Tree { group, foot: [middle[0] + out * turn.cos(), middle[1], middle[2] + out * turn.sin()], rank: rng.unit() });
        }
        groups[group as usize] = GroupCost { first_clump: clumps.len() as u32, clumps: 1, ..GroupCost::default() };
        clumps.push(ball([middle[0], middle[1] + 6.0, middle[2]], SPREAD + 8.0, LEAVES[0], LEAVES[1]));
    }
    let mut costs = Costs { groups, clumps, curves: Curves::of(&[[[1.0, 90.0]; STEPS]]), ..Costs::default() };
    costs.mark();
    assert_eq!(costs.full.len() * 5, trees.len());
    // Its groups are off by a little more than that.
    let lists: Vec<_> = (0..).zip(&costs.groups).filter(|(_, g)| g.clumps > 0).map(|(group, _)| (group, 0.87 * (1 << TIER) as f32 / 32.0)).collect();
    (trees, (costs, Stands::of_batches(lists)))
}

/// `ws_starts` in cut.wgsl.
fn stands_in(far: f32, whole_to: f32) -> f32 {
    ((far - LEAVES[0].min(whole_to)) / 5.0 + 1.0).clamp(0.0, 1.0)
}

#[derive(Debug, Default)]
struct Seen {
    /// Trees in view with neither, in all pictures together, and those nearer than 95 m that weren't whole.
    neither: u32,
    lacking: u32,
    /// Pictures with such a tree, and those in which some stand-in was drawn before its time though for `SETTLES` no tree had been
    /// missing, of how many that had to be without.
    hurt: u32,
    late: u32,
    settled: u32,
    /// The largest part by which a stand-in shrank from one picture to the next, of what is allowed.
    shrinks: f32,
}

fn fly(cfg: Config) -> Seen {
    let half = 3;
    let side = 2 * half + 1;
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -half..=half {
        for x in -half..=half {
            let kind = ((x + half) % 3 + (z + half) % 3 * 3) as u32;
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: kind });
        }
    }
    for k in 0..9 {
        zones.push(Zone::new(FOREST, mix(k), 0.3, 650));
    }
    let (trees, costs): (Vec<_>, Vec<_>) = zones.iter().zip(20..).map(|(z, seed)| wood(z, seed)).unzip();
    let world = World { places, zones, real: Vec::new() };
    let mut rig = Rig::new(cfg, Net { bytes_per_s: 60.0e6, ..Net::local() }, &world, 7);
    rig.step = 1.0 / 60.0;
    let dt = rig.step as f32;
    for (content, (costs, stands)) in (0..).zip(costs) {
        rig.brain.set_stands(content, stands);
        rig.brain.set_costs(content, costs);
    }
    let slide = cfg.ease_s.max(cfg.late_most_s[0]).max(cfg.late_most_s[1]);
    let mut at = WorldPos::new(-1, -2, [40.0, 12.0, 60.0]);
    let mut seen = Seen::default();
    let mut before: Vec<Vec<f32>> = vec![Vec::new(); (side * side) as usize];
    let (mut calm, mut was) = (0.0, 0.0);
    for n in 0..1_800 {
        // It stands, flies, turns round in flight, and jumps.
        let speed = if (240..840).contains(&n) { 70.0 } else { 0.0 };
        let jump = n == 0 || n == 1_000;
        if n == 1_000 {
            at = WorldPos::new(1, 1, [-90.0, 6.0, 30.0]);
        }
        at = at.moved([0.0, 0.0, speed * dt]);
        let yaw = if (600..900).contains(&n) { (n - 600) as f32 / 300.0 * std::f32::consts::TAU } else { 0.0 };
        rig.brain.look([yaw.sin(), -0.05, yaw.cos()]);
        rig.frame(at, [0.0, 0.0, speed], jump, &mut |f| f());
        // For a while the client has no room for the models of some zones.
        let there = |cell: u32, _: u32| !(cell % 4 == 1 && (400..470).contains(&n));
        let whole_to = rig.brain.whole_to(there, false);
        let lacking = seen.lacking;
        for (cell, p) in (0..).zip(&world.places) {
            let eye = at.rel(&p.origin);
            let old = std::mem::take(&mut before[cell as usize]);
            if eye[0].abs().max(eye[2].abs()) > 500.0 {
                continue;
            }
            let mut now = Vec::new();
            for (i, t) in trees[p.content as usize].iter().enumerate() {
                let far = len(sub(t.foot, eye));
                let plain = stands_in(far, whole_to);
                now.push(plain);
                if let Some(old) = old.get(i).filter(|_| !jump) {
                    seen.shrinks = seen.shrinks.max((old - plain) / ((rises(was) + speed) * dt / 5.0));
                }
                if !sees_ball(&rig.brain, cell, [t.foot[0], t.foot[1] + 6.0, t.foot[2]], 8.0) {
                    continue;
                }
                let batch = if there(cell, 0) { weight(&rig.brain, cell, t.group) } else { 0.0 };
                let full = grown(far, LEAVES, t.rank, batch, true);
                seen.lacking += u32::from(far < LEAVES[0] && full < 0.999);
                seen.neither += u32::from(full.max(plain) < 0.999);
            }
            before[cell as usize] = now;
        }
        was = whole_to;
        let hurt = seen.lacking > lacking;
        seen.hurt += u32::from(hurt);
        calm = if hurt || jump { 0.0 } else { calm + dt };
        if calm > slide + SETTLES {
            seen.settled += 1;
            seen.late += u32::from(whole_to < LEAVES[0]);
        }
    }
    seen
}

/// The rows of the picture say how far off trees are loaded.
fn screens() -> [(&'static str, Config); 2] {
    [("large", Config::laptop()), ("small", Config { rows: 900.0, ..Config::laptop() })]
}

#[test]
fn a_tree_or_its_stand_in_is_there_in_every_picture() {
    let [large, small] = screens().map(|(screen, cfg)| {
        let seen = fly(cfg);
        println!("{screen}: {seen:?}");
        assert_eq!(seen.neither, 0, "{screen}: {seen:?}");
        assert!(seen.hurt > 0, "{screen}: no tree was missing, so nothing was tested, {seen:?}");
        assert!(seen.shrinks <= 1.02, "{screen}: a stand-in went too fast, {seen:?}");
        assert!(seen.settled > 0 && seen.late == 0, "{screen}: stand-ins stay though the trees are there, {seen:?}");
        seen
    });
    // There the trees end nearer by, so some are missing in flight as well.
    assert!(small.hurt > large.hurt, "{small:?}");
}

/// The same test finds the gaps if the streamer takes it that every tree is there.
#[test]
fn without_a_look_at_what_is_loaded_there_are_gaps() {
    for (screen, cfg) in screens() {
        let seen = fly(Config { sabotage: Sabotage::TrustFulls, ..cfg });
        // Every tree that isn't whole, but for those at the very edge, where the stand-in is just coming.
        assert!(seen.neither > 0 && seen.neither * 2 > seen.lacking, "{screen}: {seen:?}");
    }
}
