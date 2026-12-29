//! Detail follows the line. The first picture is there early and gets finer, a slow line costs detail
//! and not time, and the picture is whole at every moment.

use stream::costs::{Clump, Costs, Curves, GroupCost, STEPS};
use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::{PITCH, WorldPos};
use stream::sim::flight::{Camera, Rig, jumpy};
use stream::sim::host::Net;
use stream::sim::model::{COPIES_TO, Kind, LIGHT, MIDDLING, SKY, World, Zone};
use stream::{Config, check, follow::SLOW_PX};

const COUNTS: [u32; 10] = [400, 60, 300, 50, 200, 40, 100, 20, 30, 1];

fn small_world(half: i32) -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -half..=half {
        for x in -half..=half {
            let c = zones.len();
            let kind = if c.is_multiple_of(3) { MIDDLING[0] } else { LIGHT[0] };
            zones.push(Zone::exact(Kind { near: true, ..kind }, mix(c as u64), COUNTS, 1 + (c % 5) as u8, 650));
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: c as u32 });
        }
    }
    World { places, zones, real: Vec::new() }
}

fn small() -> Config {
    Config { page_slots: 12_000, page_limit: 11_000, tile_slots: 6000, tile_limit: 5500, nodes: 14_000, kid_chunks: 40_000, tex_chunks: 12_000, ..Config::laptop() }
}

const HERE: [f32; 3] = [20.0, 30.0, 20.0];

#[test]
fn the_first_picture_is_there_early_and_gets_finer() {
    let world = small_world(3);
    let net = Net { bytes_per_s: 3.0e6, latency_s: 0.05, jitter_s: 0.01, segment: 1, ..Net::local() };
    let start = |says: bool| {
        let mut rig = Rig::new(small(), net, &world, 1);
        if says {
            rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
        }
        rig.brain.look([1.0, 0.0, 0.0]);
        let (mut fit, mut finest) = (None, f32::MAX);
        for _ in 0..60 * 120 {
            rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
            rig.check().unwrap();
            if fit.is_none() && rig.brain.fit_to_fly() {
                fit = Some((rig.host.wire_bytes, rig.brain.wanted_px()));
                assert!(rig.brain.stats.rough > 0.2, "it isn't fine yet: {}", rig.brain.stats.rough);
            }
            let want = rig.brain.wanted_px();
            assert!(rig.brain.frame < 3 || want <= finest + 1.0e-3, "standing still it only gets finer: {finest} to {want}");
            finest = want;
        }
        assert!((finest - 1.7).abs() < 1.0e-3, "all of it came in the end: {finest}");
        assert_eq!(rig.brain.stats.rough, 0.0, "nothing in view is rougher than it should be");
        check::books(&rig.brain).unwrap();
        let (bytes, px) = fit.expect("one can fly");
        (bytes, [px, rig.brain.fly_px()], check::by_step(&rig.brain).map(|s| s[1]))
    };
    let (soon, [px, most], with) = start(true);
    let (late, _, without) = start(false);
    println!("fit to fly at {px:.1} px after {:.1} MB, without the rule after {:.1} MB", soon / 1e6, late / 1e6);
    assert!(px > 3.0 && px <= most * 1.01, "{px} of {most}");
    assert!(soon < late * 0.8);
    assert_eq!(with, without, "the same picture in the end");
}

#[test]
fn a_slow_line_costs_detail_and_a_fast_one_nothing() {
    let world = small_world(3);
    let fly = |bytes_per_s: f64| {
        let net = Net { bytes_per_s, segment: 1, ..Net::local() };
        let mut rig = Rig::new(small(), net, &world, 3);
        rig.brain.line_brings(bytes_per_s as f32, 0.01);
        let mut cam = Camera::new(&jumpy(5, 40, 3));
        let mut worst = 0.0f32;
        for f in 0..3000 {
            cam.step(world.surface(&cam.pos));
            rig.frame(cam.pos, cam.vel, cam.jumped, &mut |work| work());
            rig.check().unwrap_or_else(|e| panic!("{bytes_per_s} bytes a second, frame {f}: {e}"));
            if f % 16 == 0 {
                check::books(&rig.brain).unwrap();
            }
            assert!(rig.brain.wanted_px() <= SLOW_PX * 1.01);
            worst = worst.max(rig.brain.wanted_px());
        }
        worst
    };
    let (slow, fast) = (fly(0.5e6), fly(400.0e6));
    println!("wanted at most {slow:.1} px on the slow line, {fast:.1} on the fast one");
    assert!(slow > 5.0 && fast < 1.8);
}

/// A zone's file goes from the server, or this visit can't have it for another reason. All others get as fine
/// as they would, and the world gets calm. If it comes after all, it is taken in without a step back.
#[test]
fn a_lost_zone_holds_up_no_other() {
    let world = small_world(3);
    let net = Net { bytes_per_s: 30.0e6, latency_s: 0.05, jitter_s: 0.01, segment: 1, ..Net::local() };
    let here = WorldPos::new(0, 0, HERE);
    // The one under the camera: without it the picture is never good enough.
    let victim = world.places.iter().find(|p| p.origin == WorldPos::new(0, 0, [0.0; 3])).unwrap().content;
    let mut rig = Rig::new(small(), net, &world, 1);
    rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
    rig.brain.look([1.0, 0.0, 0.0]);
    rig.host.gone = Some((victim, false));
    let mut calm = 0;
    for f in 0..60 * 60 {
        rig.frame(here, [0.0; 3], false, &mut |work| work());
        rig.check().unwrap();
        let s = &rig.brain.stats;
        calm = if s.in_flight == s.lost_pages && rig.brain.copies().is_empty() { calm + 1 } else { 0 };
        assert!(f < 60 * 30 || rig.brain.wanted_px() < 1.701, "frame {f}: still {} px", rig.brain.wanted_px());
    }
    assert!(rig.brain.stats.queued > 0, "it is still wanted");
    assert!(calm > 60 * 20, "calm for only {calm} frames");
    let asked = rig.brain.stats.asked;
    for _ in 0..60 * 16 {
        rig.frame(here, [0.0; 3], false, &mut |work| work());
    }
    let (again, waits) = (rig.brain.stats.asked - asked, rig.brain.stats.queued);
    println!("{again} questions in 16 s for the {waits} that are lost");
    assert!((1..=waits * 3).contains(&again));

    rig.host.gone = None;
    for f in 0..60 * 30 {
        rig.frame(here, [0.0; 3], false, &mut |work| work());
        rig.check().unwrap();
        assert!(rig.brain.wanted_px() < 1.701, "frame {f}: back to {} px", rig.brain.wanted_px());
    }
    let s = &rig.brain.stats;
    assert_eq!((s.queued, s.in_flight, s.lost_pages), (0, 0, 0), "all of it is there");
    assert_eq!(s.rough, 0.0);
    check::books(&rig.brain).unwrap();
}

/// What the first picture shows large opens first, and nothing gets finer until it is there. A neighbour behind the
/// camera or a small one far off can wait.
#[test]
fn a_flight_begins_with_the_closed_zones_that_the_picture_shows() {
    let world = small_world(1);
    let mut rig = Rig::new(small(), Net::local(), &world, 1);
    let kind = |x: i32, z: i32| ((z + 1) * 3 + x + 1) as u32;
    (0..9).filter(|&k| k != kind(0, 0)).for_each(|k| rig.brain.shut(k));
    rig.brain.look([1.0, 0.0, 0.0]);
    rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
    let mut errors = [40.0; 9];
    // To the right in front, so not quite as near as the one straight ahead, but worse.
    errors[kind(1, 1) as usize] = 90.0;
    assert_eq!(rig.brain.closed_in_view(0.075, &errors)[..2], [kind(1, 1), kind(1, 0)]);
    let seen = rig.brain.closed_in_view(0.0, &errors);
    assert!((-1..=1).all(|z| !seen.contains(&kind(-1, z))), "behind the camera: {seen:?}");
    errors[kind(1, 0) as usize] = 4.0;
    assert_eq!(rig.brain.closed_in_view(0.075, &errors)[0], kind(1, 1));
    assert!(!rig.brain.closed_in_view(0.075, &errors).contains(&kind(1, 0)), "its far shape will do");
}

#[test]
fn nothing_gets_finer_while_zones_are_awaited() {
    let world = small_world(1);
    let net = Net { bytes_per_s: 3.0e6, latency_s: 0.05, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(small(), net, &world, 1);
    rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
    rig.brain.look([1.0, 0.0, 0.0]);
    let wants = |rig: &mut Rig, waits: bool| {
        rig.brain.wait_for_zones(waits);
        for _ in 0..30 * 120 {
            rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
        }
        (rig.brain.wanted_px(), rig.host.wire_bytes)
    };
    let (coarse, few) = wants(&mut rig, true);
    assert!(coarse > rig.brain.fly_px() * 0.7, "{coarse}");
    assert!(rig.brain.fit_to_fly(), "what one needs to fly comes all the same");
    let (fine, all) = wants(&mut rig, false);
    assert!(fine < 1.8 && all > few * 2.0, "{fine} px, {few} bytes and then {all}");
}

/// What may be wrong at take-off goes by the height of the picture: a phone has more pixels on each millimetre.
#[test]
fn a_flight_begins_as_sharp_on_every_screen() {
    let world = small_world(1);
    let mut rig = Rig::new(small(), Net::local(), &world, 1);
    let mut most = |rows: f32| {
        rig.brain.set_picture(rows, 1.5);
        rig.brain.fly_px()
    };
    let (screen, phone, tiny) = (most(1117.0), most(2142.0), most(100.0));
    assert!((6.5..7.0).contains(&screen), "{screen}");
    assert!(phone > 1.8 * screen && phone <= SLOW_PX, "{phone}");
    assert_eq!(most(4320.0), SLOW_PX);
    assert_eq!(tiny, small().limit_px);
    // The line is known before the canvas, and slow.
    let mut rig = Rig::new(small(), Net::local(), &world, 1);
    rig.brain.line_brings(1.0e6, 0.06);
    rig.brain.set_picture(1117.0, 1.5);
    for _ in 0..2 {
        rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
    }
    let (wanted, most) = (rig.brain.wanted_px(), rig.brain.fly_px());
    assert!(wanted <= most * 1.01, "{wanted} of {most}");
}

#[test]
fn a_flight_begins_with_fewer_bytes_when_nothing_else_is_asked_for() {
    let world = small_world(3);
    let net = Net { bytes_per_s: 3.0e6, latency_s: 0.05, jitter_s: 0.01, segment: 1, ..Net::local() };
    let bytes = |only: bool| {
        let mut rig = Rig::new(small(), net, &world, 1);
        rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
        rig.brain.look([1.0, 0.0, 0.0]);
        let mut fit = None;
        for _ in 0..60 * 120 {
            rig.brain.only_to_fly(only && fit.is_none());
            rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
            rig.check().unwrap();
            if fit.is_none() && rig.brain.fit_to_fly() {
                fit = Some(rig.host.wire_bytes);
            }
        }
        assert!(rig.brain.wanted_px() < 1.8, "all else comes after it");
        assert_eq!(rig.brain.stats.rough, 0.0);
        fit.expect("one can fly")
    };
    let (few, usual) = (bytes(true), bytes(false));
    assert!(few < usual, "{few} bytes, and without it {usual}");
}

/// Whoever comes to a zone should find its sky there, and not wait for it. But before one can fly nobody pays for a
/// sky that is out of sight.
#[test]
fn skies_are_there_two_zones_ahead_once_the_picture_is_good() {
    let mut world = small_world(3);
    for z in &mut world.zones {
        z.kind.sky = true;
    }
    let net = Net { bytes_per_s: 3.0e6, latency_s: 0.05, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(small(), net, &world, 1);
    rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
    rig.brain.look([1.0, 0.0, 0.0]);
    // By how many cells away: zones that have their coarse clouds, or their sharp ones.
    let skies = |rig: &Rig, which: usize| {
        let mut n = [0; 4];
        for (i, p) in world.places.iter().enumerate() {
            let there = rig.brain.tile_block(i as u32, SKY[which].block).is_some();
            n[p.origin.cell[0].abs().max(p.origin.cell[1].abs()) as usize] += u32::from(there);
        }
        n
    };
    let mut fit = None;
    for _ in 0..60 * 120 {
        rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
        rig.check().unwrap();
        if fit.is_none() && rig.brain.fit_to_fly() {
            fit = Some(skies(&rig, 0));
        }
    }
    assert_eq!(fit.expect("one can fly")[2..], [0, 0], "none of these before one can fly");
    assert_eq!(skies(&rig, 0), [1, 8, 16, 0]);
    // Those within 300 m of here, which is 20 m from the middle of the zone.
    assert_eq!(skies(&rig, 1), [1, 3, 0, 0], "a sharp sky is large, and nobody sees it from two zones away");
}

/// In flight the picture is never as good as when one stands, and the line never idle. The sharp sky of the zone ahead
/// has to come all the same, and nothing of the other zones'.
#[test]
fn in_flight_the_sharp_sky_of_the_zone_ahead_is_there_at_its_border() {
    let mut world = small_world(3);
    for z in &mut world.zones {
        z.kind.sky = true;
    }
    let net = Net { bytes_per_s: 1.0e6, latency_s: 0.05, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(small(), net, &world, 1);
    rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
    rig.brain.look([1.0, 0.0, 0.0]);
    let sharp = |rig: &Rig, cell: [i32; 2]| {
        let i = world.places.iter().position(|p| p.origin.cell == cell).unwrap();
        rig.brain.tile_block(i as u32, SKY[1].block).is_some()
    };
    let (speed, mut far) = (100.0, 0.0);
    let mut late = Vec::new();
    for x in 0..2 {
        // To 31 m before the border: there one sky begins to go over into the next.
        while far < PITCH * (x as f32 + 0.5) - HERE[0] - 31.0 {
            far += speed / 120.0;
            rig.frame(WorldPos::new(0, 0, HERE).moved([far, 0.0, 0.0]), [speed, 0.0, 0.0], false, &mut |work| work());
            rig.check().unwrap();
        }
        if !sharp(&rig, [x + 1, 0]) {
            late.push(x + 1);
        }
        assert!(!sharp(&rig, [x + 1, 2]) && !sharp(&rig, [x + 1, -2]), "nobody flies there");
    }
    assert!(late.is_empty(), "too late for zones {late:?}");
}

#[test]
fn what_stands_against_the_sky_is_finer_when_a_flight_begins() {
    let world = small_world(3);
    let net = Net { bytes_per_s: 3.0e6, latency_s: 0.05, jitter_s: 0.01, segment: 1, ..Net::local() };
    let bytes = |times: f32| {
        let mut rig = Rig::new(small(), net, &world, 1);
        rig.brain.sky_counts(times);
        rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
        rig.brain.look([1.0, 0.0, 0.0]);
        let mut fit = None;
        for _ in 0..60 * 120 {
            if fit.is_some() {
                rig.brain.sky_counts(1.0);
            }
            rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
            rig.check().unwrap();
            if fit.is_none() && rig.brain.fit_to_fly() {
                fit = Some(rig.host.wire_bytes);
            }
        }
        assert!(rig.brain.wanted_px() < 1.8, "all else comes after it");
        assert_eq!(rig.brain.stats.rough, 0.0);
        fit.expect("one can fly")
    };
    let (usual, more) = (bytes(1.0), bytes(2.0));
    assert!(more > usual, "{more} bytes, and without it {usual}");
}

#[test]
fn mist_only_lifts_once_one_flies_and_is_gone_in_the_end() {
    let world = small_world(3);
    let net = Net { bytes_per_s: 3.0e6, latency_s: 0.05, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(small(), net, &world, 1);
    rig.brain.mist_over(0.005, vec![5.0; 64]);
    rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
    rig.brain.look([1.0, 0.0, 0.0]);
    let bytes = |b: &stream::Brain| -> Vec<u8> {
        let table = b.mist().map_or([[0; 4]; 16], |m| m.2);
        table.iter().flatten().flat_map(|w| w.to_le_bytes()).collect()
    };
    let (mut flies, mut before) = (false, Vec::new());
    for _ in 0..60 * 60 {
        rig.brain.flies(flies);
        rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
        rig.check().unwrap();
        let now = bytes(&rig.brain);
        if flies {
            assert!(now.iter().zip(&before).all(|(n, b)| n <= b && b - n <= 4), "it lifts slowly and never comes back");
        }
        before = now;
        if !flies && rig.brain.fit_to_fly() {
            flies = true;
            assert!(before.contains(&255), "some of it isn't ready yet");
        }
    }
    assert!(flies && rig.brain.mist().is_none());
}

/// The made-up block of small steps, which the groups of the fifth step list.
const PLAIN: usize = 1 << 20;

/// Somebody in this world who is told that so (`Brain::read_only`) that block is read.
fn told(world: &World, why: u8) -> Rig<'_> {
    let mut rig = Rig::new(small(), Net::local(), world, 1);
    for c in 0..world.places.len() as u32 {
        let mut reads = vec![4; PLAIN + 256];
        reads[PLAIN..].fill(why);
        rig.brain.read_only(c, reads);
    }
    rig
}

/// It's known which pictures only zones' own shaders read. Those are asked for wherever such a shader draws, at rest and in
/// flight, and not for what stands further off and wears its painted look.
#[test]
fn what_only_own_shaders_read_is_there_where_they_draw_and_no_further_off() {
    let world = small_world(2);
    // Read by their own shaders alone, for their holes too, and by a look from afar too.
    let mut rigs = [2, 2 | 32, 2 | 4].map(|why| told(&world, why));
    let is_own = |block: u32| (PLAIN..PLAIN + 256).contains(&(block as usize));
    // How many of them are drawn by such a shader, and which of those nobody asks for.
    let drawn = |rig: &Rig| {
        let live = rig.brain.live_reach();
        let near: Vec<_> = check::own_worn(&rig.brain).into_iter().filter(|o| o.2 <= live).collect();
        (near.len(), near.into_iter().filter(|o| !o.3[0]).collect::<Vec<_>>())
    };
    for at in [HERE, [250.0, 30.0, 20.0], HERE] {
        for rig in &mut rigs {
            rig.settle(WorldPos::new(0, 0, at), 60.0);
            rig.check().unwrap();
        }
        let (many, lacks) = drawn(&rigs[0]);
        assert!(many > 0 && lacks.is_empty(), "{many} drawn, not asked for: {lacks:?}");
        for rig in &rigs[1..] {
            let live = rig.brain.live_reach();
            let past: Vec<_> = check::own_worn(&rig.brain).into_iter().filter(|o| o.2 > live + 60.0).collect();
            assert!(!past.is_empty() && past.iter().all(|o| o.3[..2] == [true; 2]), "seen past their reach, they have their tiles: {past:?}");
        }
        assert_eq!(check::tiles_wanted(&rigs[1].brain), check::tiles_wanted(&rigs[2].brain));
        let [some, all] = [0, 1].map(|i| check::tiles_wanted(&rigs[i].brain).into_iter().partition::<Vec<_>, _>(|t| is_own(t.1)));
        assert!(!some.0.is_empty() && some.0.len() < all.0.len(), "{} of {} are asked for", some.0.len(), all.0.len());
        let set = |of: Vec<(u32, u32)>| of.into_iter().collect::<std::collections::BTreeSet<_>>();
        assert_eq!(set(some.1), set(all.1), "nothing else changes");
    }
    for speed in [5.0, 30.0, 100.0] {
        let rig = &mut rigs[0];
        rig.settle(WorldPos::new(0, 0, HERE), 60.0);
        let (mut far, mut most) = (0.0, 0);
        while far < f32::min(1.2 * PITCH, speed * 12.0) {
            far += speed / 60.0;
            rig.frame(WorldPos::new(0, 0, HERE).moved([far, 0.0, 0.0]), [speed, 0.0, 0.0], false, &mut |work| work());
            let (many, lacks) = drawn(rig);
            assert!(lacks.is_empty(), "{far} m on at {speed} m/s, not asked for: {lacks:?}");
            most = most.max(many);
        }
        assert!(most > 0, "none was drawn at {speed} m/s");
    }
}

/// Where not all tiles fit, the first to go are skies so sharp that one has to be under them: from next door they show in mirrors
/// alone. Everything else stays as sharp as it was, and with room for all nothing goes.
#[test]
fn the_sharpest_skies_next_door_go_before_anything_gets_less_sharp() {
    let mut world = small_world(1);
    for z in &mut world.zones {
        z.kind.sky = true;
    }
    let sharp = SKY[1].block as usize..SKY[1].block as usize + 16;
    // Whoever rests gets back what fits, as on every page.
    let mut rig = Rig::new(Config { back_px_per_s: 0.8, ..small() }, Net::local(), &world, 1);
    for c in 0..world.places.len() as u32 {
        let mut reads = vec![4; sharp.end];
        reads[sharp.clone()].fill(1 | 64);
        rig.brain.read_only(c, reads);
    }
    let skies = |rig: &Rig| {
        let mut n = [0; 2];
        for (i, p) in world.places.iter().enumerate() {
            let there = rig.brain.tile_block(i as u32, SKY[1].block).is_some_and(|b| !b.0.is_empty());
            let wanted = there && check::tiles_wanted(&rig.brain).contains(&(p.content, SKY[1].block));
            n[p.origin.cell[0].abs().max(p.origin.cell[1].abs()) as usize] += u32::from(wanted);
        }
        n
    };
    let stand = |rig: &mut Rig, limit: u32, at: f32| {
        rig.brain.cfg.tile_limit = limit;
        for _ in 0..60 * 12 {
            rig.frame(WorldPos::new(0, 0, [at, HERE[1], HERE[2]]), [0.0; 3], false, &mut |work| work());
        }
        rig.check().unwrap();
        (skies(rig), rig.brain.stats.tiles_needed, rig.brain.stats.sharp, check::tight(&rig.brain))
    };
    let (all, needs, ..) = stand(&mut rig, 5500, HERE[0]);
    assert_eq!(all, [1, 3], "within 300 m of here, which is 20 m from the middle of the zone");
    // There is room for all but two of those three, and their lead goes with them.
    let (few, fewer, sharp, late) = stand(&mut rig, needs - 32, HERE[0]);
    assert_eq!((few, sharp, late), ([1, 0], 1.0, true), "of {needs}");
    assert!(fewer <= needs - 48, "{fewer} of {needs}");
    let (more, ..) = stand(&mut rig, 5500, HERE[0]);
    assert_eq!(more, [1, 3], "with room again they come back");
    // 30 m before the border one sky begins to go over into the next, room or not.
    let (_, needs, ..) = stand(&mut rig, 5500, PITCH * 0.5 - 30.0);
    let (near, _, sharp, late) = stand(&mut rig, needs - 8, PITCH * 0.5 - 30.0);
    assert_eq!((near, sharp, late), ([1, 1], 1.0, true), "the one that one is nearly under stays");
}

/// Where room is tight, textures come with less lead, and what own shaders read still a second ahead of who rides at 12 m/s.
#[test]
fn where_room_is_tight_what_own_shaders_read_still_comes_a_second_ahead() {
    let world = small_world(2);
    let mut rig = told(&world, 2);
    let here = WorldPos::new(0, 0, HERE);
    rig.settle(here, 60.0);
    let many = check::tiles_wanted(&rig.brain).len();
    check::make_tight(&mut rig.brain);
    for _ in 0..120 {
        rig.frame(here, [0.0; 3], false, &mut |work| work());
    }
    let fewer = check::tiles_wanted(&rig.brain).len();
    assert!(check::tight(&rig.brain) && fewer < many, "{fewer} of {many}");
    let (mut far, mut most) = (0.0, 0);
    while far < PITCH {
        far += 12.0 / 60.0;
        rig.frame(here.moved([far, 0.0, 0.0]), [12.0, 0.0, 0.0], false, &mut |work| work());
        assert!(check::tight(&rig.brain));
        // One look may pass before somebody asks.
        let ahead = rig.brain.live_reach() + 12.0 - 0.5;
        let near: Vec<_> = check::own_worn(&rig.brain).into_iter().filter(|o| o.2 <= ahead).collect();
        assert!(near.iter().all(|o| o.3[0]), "{far} m on, not asked for a second ahead: {near:?}");
        most = most.max(near.len());
    }
    assert!(most > 0, "none was near");
}

/// Where room is tight, textures come with half their lead, but above 40 m/s with all of it, until one is slower than 30. Whoever
/// flies at 35 all the while crosses no line: nothing comes and goes, and nothing gets less sharp.
#[test]
fn whoever_flies_at_some_35_metres_a_second_sees_nothing_flicker() {
    let world = small_world(2);
    let mut rig = told(&world, 2);
    let here = WorldPos::new(0, 0, HERE);
    rig.settle(here, 60.0);
    check::make_tight(&mut rig.brain);
    let (mut far, mut frame) = (0.0, 0);
    let mut seen = Vec::new();
    for (speed, seconds) in [(25.0, 3), (35.0, 5), (45.0, 3), (35.0, 5), (25.0, 3), (35.0, 5)] {
        let (mut changes, mut was) = (0, None);
        for _ in 0..60 * seconds {
            frame += 1;
            // Nobody keeps a speed exactly.
            let speed = speed + [-3.0, 3.0][frame / 7 % 2];
            far += speed / 60.0;
            // To and fro, so that it goes on in the same few zones.
            let x = (far + PITCH) % (2.0 * PITCH) - PITCH;
            let way = if (far + PITCH) % (4.0 * PITCH) < 2.0 * PITCH { 1.0 } else { -1.0 };
            rig.frame(here.moved([x * way, 0.0, 0.0]), [speed * way, 0.0, 0.0], false, &mut |work| work());
            let now = check::flies_fast(&rig.brain);
            changes += u32::from(was.replace(now).is_some_and(|w| w != now));
            assert_eq!(rig.brain.stats.sharp, 1.0, "{far} m on");
            let live = rig.brain.live_reach();
            assert!(check::own_worn(&rig.brain).iter().all(|o| o.2 > live || o.3[0]), "{far} m on, drawn and not asked for");
        }
        seen.push((changes, was.unwrap()));
    }
    assert_eq!(seen, [(0, false), (0, false), (0, true), (0, true), (0, false), (0, false)], "changes at each speed, and is it fast");
}

/// A list of copies is as wide as they stand apart, and whoever stands among them may have none near. It isn't loaded then, and so it
/// may not count as missing either.
#[test]
fn copies_that_all_stand_far_off_are_not_missing() {
    let world = small_world(2);
    let stand = |up: f32| {
        let mut rig = Rig::new(small(), Net { bytes_per_s: 60.0e6, segment: 1, ..Net::local() }, &world, 1);
        for (content, zone) in (0..).zip(&world.zones) {
            let list = |g: u32| GroupCost { clumps: u16::from(g > 0 && zone.place_of(g).0 <= COPIES_TO), ..GroupCost::default() };
            let clumps = vec![Clump { at: [0.0, up, 0.0], radius: 400.0, count: 1.0, ..Clump::default() }];
            let costs = Costs { groups: (0..zone.pages()).map(list).collect(), clumps, curves: Curves::of(&[[[1.0, 90.0]; STEPS]]), ..Costs::default() };
            rig.brain.set_costs(content, costs);
        }
        rig.brain.look([1.0, 0.0, 0.0]);
        for _ in 0..30 * 120 {
            rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
        }
        rig.check().unwrap();
        (rig.brain.stats.pages_needed, rig.brain.stats.rough)
    };
    let (here, far) = (stand(0.0), stand(9_000.0));
    assert!(far.0 < here.0, "lists whose copies are all far off cost nothing: {far:?}, and near ones {here:?}");
    assert_eq!((here.1, far.1), (0.0, 0.0), "all that should be there is there");
}
