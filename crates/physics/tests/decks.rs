//! Crates that somebody pushes onto a lift or a ferry, on a small made-up island.

mod made;

use format::{ClipKey, Mover};
use glam::Vec3;
use made::{HERE, Tri, block, land};
use physics::{Body, Carries, EYES, Lie, Loose, Pusher, Shown, TALL, Touch, Tumble, Walker, Wish};

const DT: f32 = 1.0 / 120.0;
/// Seconds of a round. For the first fifth the deck rests where it begins, and for the third at the other end.
const ROUND: f32 = 40.0;

struct Place {
    touch: Touch,
    tumble: Tumble,
    who: Walker,
    seconds: f64,
    /// The most metres that a thing went in one picture, but for the deck's own way.
    slid: f32,
    last: Vec<(Shown, Vec3)>,
}

/// A crate, and one on top of another. The deck is 4 m wide and long, and lies as high as the island beside it.
const CRATES: [Vec3; 3] = [Vec3::new(-2., 0., 0.), Vec3::new(-2., 0., 6.), Vec3::new(-2., 0.8, 6.)];

impl Place {
    fn new(to: Vec3) -> Place {
        let mut all: Vec<Tri> = block(Vec3::new(-10., -2., -10.), Vec3::new(0., 0., 10.));
        let mut text = String::from("loose 1\nbox crate 0.4 0.4 0.4 0 0.4 0 40\n");
        for c in CRATES {
            all.extend(block(c - Vec3::new(0.4, 0., 0.4), c + Vec3::new(0.4, 0.8, 0.4)));
            text += &format!("at {} {} {} 0 0 0 1 1\n", c.x, c.y, c.z);
        }
        let mut touch = land(&all, false);
        let zone = HERE[0].zone;
        touch.put_loose(zone, Loose::read(&text).expect("a list"));
        let from = Vec3::new(2., 0., 0.);
        let key = |time: f32, at: Vec3| ClipKey { time, pos: at.to_array(), rot: [0., 0., 0., 1.] };
        let keys = [key(0., from), key(0.2, from), key(0.4, from + to), key(0.6, from + to), key(0.8, from), key(1., from)];
        let mover = Mover { parent: -1, period: ROUND, key_count: keys.len() as u32, ..Default::default() };
        let shape = block(Vec3::new(-2., -0.3, -2.), Vec3::new(2., 0., 2.));
        let points: Vec<String> =
            shape.iter().flatten().map(|p| format!("{} {} {}", p.x * 100., p.y * 100., p.z * 100.)).collect();
        let faces: Vec<String> = (0..points.len()).map(|i| i.to_string()).collect();
        let list = format!(
            "carries 1\nmover deck {ROUND} 2 0 0\npoints {}\nfaces metal 1 {}\n",
            points.join(" "),
            faces.join(" ")
        );
        let mut carries = Carries::read(&list).expect("a list");
        assert!(carries.tie(&[mover], &keys).is_empty());
        touch.put_carries(zone, carries);
        Place {
            touch,
            tumble: Tumble::new(),
            who: Walker::new(Vec3::new(-3.5, EYES, 0.), Vec3::ZERO),
            seconds: 0.,
            slid: 0.,
            last: Vec::new(),
        }
    }
    fn stands(&mut self, at: Vec3) {
        self.who = Walker::new(at + Vec3::Y * EYES, Vec3::ZERO);
    }
    fn deck(&self) -> Vec3 {
        self.touch.deck(HERE[0].zone, 0).expect("the deck").pos
    }
    fn go(&mut self, way: Vec3, secs: f32) {
        for _ in 0..(secs / DT).round() as u32 {
            self.seconds += f64::from(DT);
            self.touch.set_time(self.seconds);
            self.who.go(&self.touch, &HERE, Wish { way, ..Default::default() }, DT);
            let on = self.who.rides_on().map(|on| on.number() as u16);
            let who = Pusher { on, ..Pusher::new(self.who.feet(), way * 4.0, &Body::capsule(0.3, TALL)) };
            self.tumble.step(&mut self.touch, &HERE, &[who], None, DT);
            let deck = self.deck();
            let now: Vec<_> = self.tumble.all_shown(&self.touch).map(|s| (s, deck)).collect();
            for (a, b) in now.iter().flat_map(|a| self.last.iter().map(move |b| (a, b))) {
                // On the deck by the deck, and else by the world.
                let by = if a.0.at.x > 0.1 { a.1 - b.1 } else { Vec3::ZERO };
                if a.0.thing == b.0.thing {
                    self.slid = self.slid.max((a.0.at - b.0.at - by).length());
                }
            }
            self.last = now;
        }
    }
    /// How far it leans over: 1 is upright.
    fn upright(&self, thing: usize) -> f32 {
        (self.tumble.all_shown(&self.touch).find(|s| s.thing == thing).expect("it is at home").turn * Vec3::Y).y
    }
    /// Goes on until so many seconds of the round.
    fn until(&mut self, way: Vec3, seconds: f32) {
        self.go(way, seconds - self.seconds as f32);
    }
    fn at(&self, thing: usize) -> Vec3 {
        self.tumble.all_shown(&self.touch).find(|s| s.thing == thing).expect("it is at home").at
    }
}

#[test]
fn a_crate_on_a_lift_goes_up_with_it_and_down_again_without_anybody() {
    let mut p = Place::new(Vec3::Y * 24.0);
    p.go(Vec3::ZERO, 0.5);
    p.go(Vec3::X, 1.7);
    let pushed = p.at(0);
    println!("pushed onto the lift: {pushed}, {} upright", p.upright(0));
    assert!((0.5..3.0).contains(&pushed.x) && p.upright(0) > 0.999, "{pushed}");
    p.stands(Vec3::new(-6., 0., 0.));
    p.until(Vec3::ZERO, 7.5);
    let on_it = p.at(0) - p.deck();
    assert_eq!(p.tumble.counts()[1], 0, "it still moves");
    p.slid = 0.;
    for t in 8..40 {
        p.until(Vec3::ZERO, t as f32);
        assert!((p.at(0) - p.deck()).distance(on_it) < 0.001, "{t} s: {} on {}", p.at(0), p.deck());
        assert_eq!(p.tumble.counts()[1], 0, "it moves at {t} s");
        if t == 20 {
            assert!((p.at(0).y - 24.0).abs() < 0.05);
        }
    }
    assert!(p.slid < 0.001, "it slid {} m", p.slid);
}

#[test]
fn one_pushes_it_about_on_a_ferry_under_way() {
    let mut p = Place::new(Vec3::Z * 48.0);
    p.go(Vec3::ZERO, 0.5);
    p.go(Vec3::X, 1.7);
    p.until(Vec3::ZERO, 7.5);
    // They stand behind it on the deck. That goes at 6 m/s along Z.
    let deck = p.deck();
    p.stands(Vec3::new(p.at(0).x - 0.9, 0., deck.z));
    p.until(Vec3::ZERO, 12.0);
    assert!(p.deck().z > 15.0 && p.who.feet().distance(p.deck()) < 3.0, "{} {}", p.who.feet(), p.deck());
    let was = p.at(0) - p.deck();
    p.slid = 0.;
    p.go(Vec3::X, 0.6);
    p.go(Vec3::ZERO, 2.5);
    let now = p.at(0) - p.deck();
    println!("pushed from {was} to {now} on the deck, at most {} m in a picture", p.slid);
    assert!(now.x - was.x > 0.3 && (now.z - was.z).abs() < 0.15 && (now.y - was.y).abs() < 0.02);
    assert!(p.slid < 0.045);
    assert_eq!(p.tumble.counts()[1], 0);
    // At the other end it is still there.
    p.until(Vec3::ZERO, 20.0);
    assert!((p.at(0) - p.deck()).distance(now) < 0.001);
}

#[test]
fn whoever_stands_on_a_crate_on_a_lift_goes_up_with_both() {
    let mut p = Place::new(Vec3::Y * 24.0);
    p.go(Vec3::ZERO, 0.5);
    p.go(Vec3::X, 1.7);
    p.until(Vec3::ZERO, 5.0);
    let crate_at = p.at(0);
    p.stands(crate_at + Vec3::Y * 0.85);
    p.until(Vec3::ZERO, 7.5);
    for t in 8..20 {
        p.until(Vec3::ZERO, t as f32);
        let stands = p.who.feet() - p.at(0);
        assert!((stands.y - 0.8).abs() < 0.03 && stands.with_y(0.).length() < 0.1, "{t} s: {stands}");
    }
}

#[test]
fn a_crate_pushed_off_a_deck_stays_where_it_falls() {
    let mut p = Place::new(Vec3::Z * 6.0);
    p.go(Vec3::ZERO, 0.5);
    p.go(Vec3::X, 1.7);
    p.until(Vec3::ZERO, 7.0);
    // Back onto the island.
    p.stands(p.at(0) + Vec3::X * 0.9);
    p.go(Vec3::NEG_X, 1.7);
    p.stands(Vec3::new(-8., 0., -8.));
    p.go(Vec3::ZERO, 0.5);
    let was = p.at(0);
    assert!(was.x < -0.5, "{was}");
    p.until(Vec3::ZERO, 20.0);
    println!("pushed back to {was}, and at last at {}, {} upright", p.at(0), p.upright(0));
    assert!(p.upright(0) > 0.999);
    assert!(p.at(0).distance(was) < 0.3 && p.at(0).y.abs() < 0.02, "{}", p.at(0));
}

#[test]
fn a_page_follows_a_server_to_the_same_place_on_a_deck_that_moves() {
    let mut p = Place::new(Vec3::Y * 24.0);
    let zone = HERE[0].zone;
    let lie = |x: f32| Lie { on: Some(0), at: Vec3::new(x, 0.4, 0.5), turn: glam::Quat::IDENTITY };
    p.stands(Vec3::new(-6., 0., 0.));
    p.until(Vec3::ZERO, 10.0);
    p.slid = 0.;
    for i in 0..600 {
        let x = (i as f32 * DT).min(1.0) - 1.0;
        p.seconds += f64::from(DT);
        p.touch.set_time(p.seconds);
        let told = physics::Told { thing: 0, late: Some(lie(x)), last: Some(lie(x)), moves: x < 0.0 };
        p.tumble.follow(&mut p.touch, zone, std::iter::once(told), None, p.seconds * 1000.0, DT, &|_, _| false);
        let looks = Pusher::looks_on(p.deck() + Vec3::Y * 3.0);
        p.tumble.step(&mut p.touch, &HERE, &[looks], None, DT);
        let is = p.at(0) - p.deck();
        let due = lie(x).at - Vec3::Y * 0.4;
        if i > 60 {
            assert!(is.distance(due) < 0.01, "picture {i}: {is} and not {due}");
        }
    }
}
