//! Crates and barrels that somebody pushes, on a small made-up island.

mod made;

use glam::Vec3;
use made::{HERE, Tri, block, land};
use physics::{Body, EYES, Loose, Pusher, TALL, Touch, Tumble, Walker, Wish};

const DT: f32 = 1.0 / 60.0;
const LOOSE: &str = "loose 1
box crate 0.4 0.4 0.4 0 0.4 0 40
at 3 0 0 0 0 0 1 1
at 3 0.8 0 0 0 0 1 1
at -3 0 0 0 0 0 1 1
drum barrel 0.38 0.45 0 0.45 0 30
at 0 0 4 0 0 0 1 1
at 0 0 9.3 0 0 0 1 1
";

struct Place {
    touch: Touch,
    tumble: Tumble,
    who: Walker,
    water: Option<f32>,
}

impl Place {
    /// The zone's own shapes have the same things, as a cooked zone does.
    fn new(at: Vec3) -> Place {
        let mut all: Vec<Tri> = block(Vec3::new(-10., -2., -10.), Vec3::new(10., 0., 10.));
        for (x, y, z, wide, high) in
            [(3., 0., 0., 0.4, 0.8), (3., 0.8, 0., 0.4, 0.8), (-3., 0., 0., 0.4, 0.8), (0., 0., 4., 0.38, 0.9), (0., 0., 9.3, 0.38, 0.9)]
        {
            let half = Vec3::new(wide, 0.0, wide);
            all.extend(block(Vec3::new(x, y, z) - half, Vec3::new(x, y + high, z) + half));
        }
        let mut touch = land(&all, false);
        touch.put_loose(HERE[0].zone, Loose::read(LOOSE).expect("a list"));
        Place { touch, tumble: Tumble::new(), who: Walker::new(at + Vec3::Y * EYES, Vec3::ZERO), water: None }
    }
    /// Returns the fastest that any copy went.
    fn go(&mut self, way: Vec3, secs: f32) -> f32 {
        let (mut fastest, mut last) = (0.0f32, Vec::<physics::Shown>::new());
        for _ in 0..(secs / DT).round() as u32 {
            self.who.go(&self.touch, &HERE, Wish { way, ..Default::default() }, DT);
            let who = Pusher::new(self.who.feet(), way * 4.0, &Body::capsule(0.3, TALL));
            self.tumble.step(&mut self.touch, &HERE, Some(who), self.water, DT);
            let now: Vec<_> = self.tumble.all_shown(&self.touch).collect();
            for (a, b) in now.iter().flat_map(|a| last.iter().map(move |b| (a, b))) {
                if a.thing == b.thing {
                    fastest = fastest.max(a.at.distance(b.at) / DT);
                }
            }
            last = now;
        }
        fastest
    }
    fn at(&self, thing: usize) -> Option<physics::Shown> {
        self.tumble.all_shown(&self.touch).find(|s| s.thing == thing)
    }
}

#[test]
fn whoever_walks_past_moves_nothing() {
    let mut p = Place::new(Vec3::new(-3.0, 0.01, 3.0));
    p.go(-Vec3::Z, 0.45);
    p.go(Vec3::ZERO, 2.0);
    let (a, z) = (p.at(2).expect("a body"), p.who.feet().z);
    assert!((0.7..1.0).contains(&z), "{z}");
    assert!(a.at.distance(Vec3::new(-3.0, 0.0, 0.0)) < 0.002, "{a:?}");
    assert_eq!(p.tumble.counts()[1], 0);
}

#[test]
fn a_crate_slides_before_somebody_and_stays_where_it_was_left() {
    let mut p = Place::new(Vec3::new(-0.5, 0.01, 0.0));
    let fastest = p.go(-Vec3::X, 2.5);
    p.go(Vec3::ZERO, 2.0);
    let a = p.at(2).expect("a body");
    println!("{a:?}, {:?}, {fastest}", p.who.feet());
    assert!((-9.0..-6.0).contains(&a.at.x) && a.at.y.abs() < 0.05 && fastest < 5.0, "{a:?} {fastest}");
    // Nobody stands in it, and it is solid where it is now, and no more where it was.
    let gap = (p.who.feet() - a.at).with_y(0.0).length();
    assert!(gap > 0.65, "{gap}");
    let down = |x: f32| p.touch.sweep(&HERE, &Body::ball(0.05), Vec3::new(x, 3.0, 0.0), Vec3::Y * -6.0);
    assert!((down(a.at.x).expect("the crate").point.y - 0.8).abs() < 0.05);
    assert!((a.at.x + 3.0).abs() < 0.8 || down(-3.0).expect("the ground").point.y.abs() < 0.01);
    assert_eq!(p.tumble.counts()[1], 0);
}

#[test]
fn a_jump_against_a_crate_leads_up_on_it() {
    let mut p = Place::new(Vec3::new(-1.9, 0.01, 0.0));
    for i in 0..90 {
        let way = if p.who.feet().y > 0.7 { Vec3::ZERO } else { -Vec3::X };
        p.who.go(&p.touch, &HERE, Wish { way, jump: i == 5, ..Default::default() }, DT);
        let who = Pusher::new(p.who.feet(), way * 4.0, &Body::capsule(0.3, TALL));
        p.tumble.step(&mut p.touch, &HERE, Some(who), None, DT);
    }
    let y = p.who.feet().y;
    assert!((0.75..0.85).contains(&y), "{:?} {:?}", p.who.feet(), p.at(2));
}

#[test]
fn a_barrel_tips_and_rolls() {
    let mut p = Place::new(Vec3::new(0.0, 0.01, 1.5));
    let fastest = p.go(Vec3::Z, 2.5);
    p.go(Vec3::ZERO, 4.0);
    let a = p.at(3).expect("a body");
    println!("{a:?} {fastest}");
    assert!((a.turn * Vec3::Y).y.abs() < 0.3, "it lies: {a:?}");
    let middle = a.at + a.turn * (Vec3::Y * 0.45);
    assert!(middle.distance(Vec3::new(0.0, 0.45, 4.0)) > 0.8 && fastest < 8.0, "{a:?} {fastest}");
}

#[test]
fn what_stands_on_a_crate_falls_with_it() {
    let mut p = Place::new(Vec3::new(1.0, 0.01, 0.0));
    let fastest = p.go(Vec3::X, 2.5);
    p.go(Vec3::ZERO, 4.0);
    let (low, high) = (p.at(0).expect("below"), p.at(1).expect("above"));
    println!("{low:?} {high:?} {fastest}");
    assert!(low.at.x > 3.5 && fastest < 8.0, "{low:?} {fastest}");
    assert!(high.at.distance(Vec3::new(3.0, 0.8, 0.0)) > 0.3, "{high:?}");
    assert_eq!(p.tumble.counts()[1], 0);
}

#[test]
fn a_whole_pile_wakes_over_a_few_frames() {
    let mut p = Place::new(Vec3::new(0.0, 0.01, 0.0));
    let rows = (0..12).map(|i| format!("at {} {} 0 0 0 0 1 1\n", 2.0 + 0.8 * (i % 4) as f32, 0.8 * (i / 4) as f32));
    let list = "loose 1\nbox crate 0.4 0.4 0.4 0 0.4 0 4\n".to_string() + &rows.collect::<String>();
    p.touch = land(&block(Vec3::new(-10., -2., -10.), Vec3::new(10., 0., 10.)), false);
    p.touch.put_loose(HERE[0].zone, Loose::read(&list).expect("a list"));
    let mut most = 0;
    for _ in 0..240 {
        p.go(Vec3::X, DT);
        most = most.max(p.tumble.gathered());
    }
    let low = p.tumble.all_shown(&p.touch).map(|s| s.at.y).fold(f32::MAX, f32::min);
    assert!(most <= 3 && p.tumble.counts()[0] == 12, "{most} {:?}", p.tumble.counts());
    assert!(low > -0.1 && p.at(0).is_some_and(|a| a.at.x > 2.1), "{low} {:?}", p.at(0));
}

#[test]
fn a_thing_over_the_edge_is_back_when_nobody_is_near() {
    let mut p = Place::new(Vec3::new(0.0, 0.01, 8.0));
    p.go(Vec3::Z, 1.2);
    p.go(Vec3::ZERO, 3.0);
    let a = p.at(4).expect("a body");
    assert!(a.at.y < -10.0, "{a:?}");
    let mut q = Place::new(Vec3::new(0.0, 0.01, 8.0));
    q.water = Some(-3.0);
    q.go(Vec3::Z, 1.2);
    q.go(Vec3::ZERO, 8.0);
    let a = q.at(4).expect("a body");
    assert!((-3.6..-2.6).contains(&a.at.y), "it floats: {a:?}");
    p.go(Vec3::ZERO, 12.0);
    assert!(p.at(4).is_none_or(|a| a.at.y > -1.0), "it fell for ever: {:?}", p.at(4));
    // Somebody pushes one and flies far away.
    let mut p = Place::new(Vec3::new(-0.5, 0.01, 0.0));
    p.go(-Vec3::X, 2.0);
    p.go(Vec3::ZERO, 2.0);
    assert!(p.at(2).is_some());
    p.tumble.shown().for_each(drop);
    let far = Pusher::new(Vec3::new(0.0, 200.0, 0.0), Vec3::ZERO, &Body::capsule(0.3, TALL));
    for _ in 0..5 {
        p.tumble.step(&mut p.touch, &HERE, Some(far), None, DT);
    }
    let back: Vec<_> = p.tumble.shown().collect();
    assert!(p.at(2).is_none() && p.tumble.counts() == [0, 0]);
    assert!(back.iter().any(|s| s.thing == 2 && s.at.distance(Vec3::new(-3.0, 0.0, 0.0)) < 1e-4), "{back:?}");
}

#[test]
fn a_list_with_a_fault_says_so() {
    assert_eq!(Loose::read(LOOSE).map(|l| l.len()), Ok(5));
    let l = Loose::read("loose 1\nbox a 1 1 1 0 0 0 5\nat 0 0 0 0 0 0 1 1 7 8 9").expect("a list");
    assert_eq!(l.drawn(0), [[7, 8, 9]]);
    assert!(Loose::read("winds 1").is_err());
    assert!(Loose::read("loose 1\nat 0 0 0 0 0 0 1 1").is_err());
    assert!(Loose::read("loose 1\nbox a 1 1 1 0 0 0 5\nat 0 0 0 0 0 0 3 1").is_err());
    assert!(Loose::read("loose 1\nbox a 1 1 1 0 0 0 5\nlater 3").is_ok_and(|l| l.is_empty()));
}
