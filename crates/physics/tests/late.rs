//! Ground that isn't there yet: whoever is put back must not end under it.

mod made;

use format::solid::{LAND, SLOT, Solid, SolidPage, write_tables};
use glam::Vec3;
use made::{HERE, Tri, block, page, raw, words};
use physics::{Ask, EYES, Touch, Walker, Wish};

const DT: f32 = 1.0 / 60.0;

/// Each list is a page of its own. Those in `late` don't come before `bring`.
struct Late {
    touch: Touch,
    pages: Vec<(SolidPage, Vec<u8>)>,
    tables: Vec<u32>,
}
impl Late {
    fn new(lists: &[Vec<Tri>], late: &[u32]) -> Late {
        let pages: Vec<(SolidPage, Vec<u8>)> = lists
            .iter()
            .map(|list| {
                let all = || list.iter().flatten().copied();
                let (min, max) = (all().reduce(Vec3::min).unwrap(), all().reduce(Vec3::max).unwrap());
                let page = SolidPage { min: min.to_array(), max: max.to_array(), ..page(LAND, 0) };
                (page, raw(LAND, list, false))
            })
            .collect();
        let list: Vec<SolidPage> = pages.iter().map(|p| p.0).collect();
        let tables = words(&write_tables(0.05, &list, &[], &[]));
        let mut l = Late { touch: Touch::new(), pages, tables };
        let mut asks = [Ask::Tables { zone: 0 }; 4];
        for _ in 0..40 {
            let n = l.touch.plan(&HERE, Vec3::ZERO, Vec3::ZERO, &mut asks);
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone } => l.touch.put_tables(zone, bytemuck::cast_slice(&l.tables)),
                    // It stays asked for.
                    Ask::Page { page, .. } if late.contains(&page) => {}
                    Ask::Page { page, .. } => l.bring(page),
                }
            }
        }
        l
    }
    fn bring(&mut self, page: u32) {
        let solid = Solid::parse(bytemuck::cast_slice(&self.tables), 0).unwrap();
        let mut out = [0u32; SLOT];
        let bytes = &self.pages[page as usize].1;
        bytemuck::cast_slice_mut(&mut out)[..bytes.len()].copy_from_slice(bytes);
        solid.finish(page as usize, bytes.len(), &mut out).unwrap();
        self.touch.put_page(HERE[0].zone, page, Some(&out));
    }
}

/// An island, the only ground up there, and a rock 150 m under it. Somebody begins high beside the island, where nothing is below them,
/// and the island's page comes 20 s later than the rock's. They come to the island, and not onto the rock below it, where they would
/// stay.
fn comes_to_the_island(high: f32) {
    let island = block(Vec3::new(-5., -4., -5.), Vec3::new(5., 0., 5.));
    let rock = block(Vec3::new(-6., -160., -6.), Vec3::new(6., -150., 6.));
    let mut l = Late::new(&[island, rock], &[0]);
    let mut w = Walker::new(Vec3::new(20.0, high, 0.0) + Vec3::Y * EYES, Vec3::ZERO);
    let mut told = vec![];
    for k in 0..3600 {
        if k == 1200 {
            assert!(w.stands_on().is_none(), "{high}: stands at {} while the island is missing; {told:?}", w.feet());
            l.bring(0);
        }
        let before = w.counts.rescued;
        w.go(&l.touch, &HERE, Wish::default(), DT);
        if w.counts.rescued != before {
            told.push((k as f32 * DT, w.feet()));
        }
    }
    assert!(w.stands_on().is_some() && w.feet().y.abs() < 0.05, "{high}: ends at {}, put back {told:?}", w.feet());
}

#[test]
fn whoever_misses_ground_that_is_not_there_yet_does_not_come_under_it() {
    comes_to_the_island(100.0);
}

/// The same with all of it there from the start, so that the case above can be told from a search that finds nothing.
#[test]
fn with_all_the_ground_there_they_come_to_the_island() {
    let island = block(Vec3::new(-5., -4., -5.), Vec3::new(5., 0., 5.));
    let rock = block(Vec3::new(-6., -160., -6.), Vec3::new(6., -150., 6.));
    let l = Late::new(&[island, rock], &[]);
    let mut w = Walker::new(Vec3::new(20.0, 100.0, 0.0) + Vec3::Y * EYES, Vec3::ZERO);
    for _ in 0..2400 {
        w.go(&l.touch, &HERE, Wish::default(), DT);
    }
    assert!(w.stands_on().is_some() && w.feet().y.abs() < 0.05, "ends at {}", w.feet());
}

/// Somebody begins in the air beside a cliff that is higher than they are, over nothing, and its page comes last. A rock deep down is there
/// long before. They end on the cliff, as with all the ground there.
#[test]
fn whoever_begins_beside_a_cliff_that_is_not_there_yet_does_not_come_to_the_rock() {
    let cliff = || block(Vec3::new(30., 110., -30.), Vec3::new(100., 150., 30.));
    let rock = || block(Vec3::new(-6., -160., -6.), Vec3::new(6., -150., 6.));
    let ends = |late: &[u32]| {
        let mut l = Late::new(&[cliff(), rock()], late);
        let mut w = Walker::new(Vec3::new(20.0, 100.0, 0.0) + Vec3::Y * EYES, Vec3::ZERO);
        for k in 0..3600 {
            if k == 1200 && !late.is_empty() {
                assert!(w.stands_on().is_none(), "stands at {} while the cliff is missing", w.feet());
                let [from, way, wide] = w.looks_for().expect("it doesn't say what is missing");
                assert!(!l.touch.has(&HERE, from, way, wide));
                l.bring(0);
            }
            w.go(&l.touch, &HERE, Wish::default(), DT);
        }
        assert!(w.stands_on().is_some(), "{w:?}");
        w.feet()
    };
    let (was, now) = (ends(&[]), ends(&[0]));
    assert!((was.y - 150.0).abs() < 0.05, "{was}: this shows nothing");
    assert_eq!(now, was);
}

/// Somebody begins in the air with nothing under them. An island lies 16 m aside and 4 m below, a rock only 4 m aside but 150 m
/// below. The island's page comes `late` seconds after they began. They come to the island.
fn comes_to_the_near_one(late: Option<u32>) {
    let island = block(Vec3::new(14., 90., -5.), Vec3::new(24., 96., 5.));
    let rock = block(Vec3::new(3., -60., -5.), Vec3::new(12., -50., 5.));
    let mut l = Late::new(&[island, rock], if late.is_some() { &[0] } else { &[] });
    let mut w = Walker::new(Vec3::new(0.0, 100.0, 0.0) + Vec3::Y * EYES, Vec3::ZERO);
    let mut told = vec![];
    for k in 0..3600 {
        if late == Some(k / 60) && k % 60 == 0 {
            l.bring(0);
        }
        let before = w.counts.rescued;
        w.go(&l.touch, &HERE, Wish::default(), DT);
        if w.counts.rescued != before {
            told.push((k as f32 * DT, w.feet()));
        }
    }
    assert!(w.stands_on().is_some() && (w.feet().y - 96.0).abs() < 0.05, "ends at {}, put back {told:?}", w.feet());
}

#[test]
fn whoever_misses_the_near_ground_does_not_go_to_the_deep_one() {
    comes_to_the_near_one(Some(20));
}

/// The same with all of it there from the start.
#[test]
fn with_all_the_ground_there_they_come_to_the_near_one() {
    comes_to_the_near_one(None);
}

/// Somebody begins over the island itself and runs off its edge while it is still on its way. They are held where they began, and
/// then come down onto it.
#[test]
fn whoever_ran_off_the_edge_waits_for_the_island_and_not_for_the_rock() {
    let island = block(Vec3::new(-5., -2., -5.), Vec3::new(5., 0., 5.));
    let rock = block(Vec3::new(-5., -62., -5.), Vec3::new(5., -60., 5.));
    let mut l = Late::new(&[island, rock], &[0]);
    let began = Vec3::Y * 100.0;
    let mut w = Walker::new(began + Vec3::Y * EYES, Vec3::ZERO);
    let go = |l: &Late, w: &mut Walker, way: Vec3| w.go(&l.touch, &HERE, Wish { way, ..Default::default() }, DT);
    for k in 0.. {
        go(&l, &mut w, Vec3::X);
        assert!(k < 1800, "{w:?}");
        if w.counts.rescued > 0 {
            break;
        }
    }
    for _ in 0..120 {
        go(&l, &mut w, Vec3::ZERO);
        assert!(w.feet() == began && w.is_lost(), "{w:?}");
    }
    l.bring(0);
    for _ in 0..60 {
        go(&l, &mut w, Vec3::ZERO);
    }
    assert!(w.stands_on().is_some() && !w.is_lost() && w.feet().y.abs() < 0.05, "{w:?}");
}

/// A piece that never comes holds nobody for ever who steers: after a while they fall again. And as long as they wait, they say
/// which stretch is missing, or the page would never ask for one that isn't right below them.
#[test]
fn whoever_waits_for_ground_says_which_and_not_for_ever() {
    let island = block(Vec3::new(-5., -4., -5.), Vec3::new(5., 0., 5.));
    let rock = block(Vec3::new(-6., -160., -6.), Vec3::new(6., -150., 6.));
    let mut l = Late::new(&[island, rock], &[0]);
    let mut w = Walker::new(Vec3::new(20.0, 100.0, 0.0) + Vec3::Y * EYES, Vec3::ZERO);
    let (mut still, mut longest, mut told) = (0.0_f32, 0.0_f32, 0);
    for _ in 0..3600 {
        let from = w.feet();
        w.go(&l.touch, &HERE, Wish { way: Vec3::X, ..Default::default() }, DT);
        still = if w.feet() == from { still + DT } else { 0.0 };
        longest = longest.max(still);
        assert!(w.stands_on().is_none(), "{w:?}");
        if let Some(needs) = w.looks_for() {
            let [from, way, wide] = needs;
            assert!(!l.touch.has(&HERE, from, way, wide));
            told += 1;
        }
    }
    assert!((4.0..7.0).contains(&longest) && told > 600 && w.counts.rescued > 2, "{longest} s, {told}: {w:?}");
    // Asked for by just that, it comes.
    l.touch.forget_asked();
    let mut asks = [Ask::Tables { zone: 0 }; 4];
    for _ in 0..1800 {
        w.go(&l.touch, &HERE, Wish::default(), DT);
        let n = w.looks_for().map_or(0, |needs| l.touch.plan_way(&HERE, needs, &mut asks));
        for a in &asks[..n] {
            let Ask::Page { page, .. } = *a else { panic!("{a:?}") };
            l.bring(page);
        }
    }
    assert!(w.stands_on().is_some() && w.feet().y.abs() < 0.05, "{w:?}");
}

/// Somebody falls past a ledge 16 m aside, and an island hangs high over them. With all the ground there they come up onto the
/// island. If its page comes last they wait for it, and don't take the ledge that is there already.
#[test]
fn whoever_falls_under_an_island_that_is_not_there_yet_waits_for_it_and_not_for_the_ledge_aside() {
    let ends = |late: &[u32]| {
        let island = block(Vec3::new(-8., 150., -8.), Vec3::new(8., 154., 8.));
        let ledge = block(Vec3::new(14., 10., -5.), Vec3::new(24., 16., 5.));
        let mut l = Late::new(&[island, ledge], late);
        let mut w = Walker::new(Vec3::new(0.0, 20.0, 0.0) + Vec3::Y * EYES, Vec3::ZERO);
        for k in 0..3600 {
            if k == 1200 && !late.is_empty() {
                assert!(w.stands_on().is_none(), "stands at {} while the island is missing", w.feet());
                // That there is no ground at all would be wrong to say.
                assert!(w.is_lost() && !w.has_no_ground() && w.looks_for().is_some(), "{w:?}");
                l.bring(0);
            }
            w.go(&l.touch, &HERE, Wish::default(), DT);
        }
        assert!(w.stands_on().is_some() && !w.is_lost(), "{w:?}");
        w.feet()
    };
    let (was, now) = (ends(&[]), ends(&[0]));
    assert!((was.y - 154.0).abs() < 0.05, "{was}: this shows nothing");
    assert_eq!(now, was);
}
