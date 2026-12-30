//! The board under real overhangs, on ground that nobody gets away from: two pieces of the flank below Sky Reach's square.
//! `ledge.txt` has the rock, one triangle a line, in millimetres from (-18, -16, 21).

mod made;

use glam::Vec3;
use made::{HERE, Tri, block, floor, land};
use physics::{BOAR, BOARD, CAMEL, ELK, HORSE, Rider, Touch, Winds, Wish};

const DT: f32 = 1.0 / 60.0;
/// Where they came from: ground of its own, far beside the piece and outside the mark.
const HOME: Vec3 = Vec3::new(40.0, 0.5, 0.0);
/// The zone's own marks there, seen from the first piece's middle.
const MARKS: &str = "winds 1\nlost fall-0 -1 -3.5 -1 12 14\nlost fall-1 -13 -3.5 17 14 14\n";
/// Where boards were still low after a minute in the whole zone, pushed at random and jumping.
const STAYED: [Vec3; 6] = [
    Vec3::new(-0.6, 0.3, -0.7),
    Vec3::new(-0.7, 0.5, -0.7),
    Vec3::new(1.3, -2.3, 0.1),
    Vec3::new(1.1, -2.5, 0.5),
    Vec3::new(-1.0, -1.7, 2.2),
    Vec3::new(-1.2, -2.2, 2.8),
];
/// One more, where it hangs in the rock from the start and rides nowhere.
const HANGS: Vec3 = Vec3::new(-1.1, 0.8, -0.7);
/// On the second piece, where eight of eight that did nothing stayed for a minute.
const STANDS: Vec3 = Vec3::new(-12.0, 3.413768, 13.0);
const WAYS: u32 = 24;
/// Seconds that somebody is pushed, and in which they must be home once they let go: the mark's 4 and a little for a
/// fall.
const PUSHED: f32 = 20.0;
const LET_GO: f32 = 6.0;

fn ledge(marked: bool) -> Touch {
    let line = |l: &str| {
        let n = l.split(' ').map(|n| n.parse::<f32>().unwrap() / 1000.0);
        let n: Vec<f32> = n.collect();
        [0, 3, 6].map(|i| Vec3::from_slice(&n[i..]))
    };
    let mut all: Vec<Tri> = include_str!("ledge.txt").lines().map(line).collect();
    all.extend(block(Vec3::new(35., -1., -5.), Vec3::new(45., 0., 5.)));
    let mut t = land(&all, false);
    if marked {
        t.put_winds(HERE[0].zone, Winds::read(MARKS).expect("the marks"));
    }
    t
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum End {
    /// Back where they came from, after so many seconds.
    Home(f32),
    /// Off the piece: what they would meet there isn't here.
    Off,
    /// Still on it.
    Stays,
}

#[derive(Debug)]
struct Ride {
    end: End,
    /// It hovered over something before it was put back for the first time.
    rode: bool,
    /// Where it was set back from and to.
    freed: Vec<[Vec3; 2]>,
}

/// It is pushed one way, and then let go.
fn ride(t: &Touch, from: Vec3, way: u32, jumps: bool) -> Ride {
    let (s, c) = (way as f32 / WAYS as f32 * std::f32::consts::TAU).sin_cos();
    let mut r = Rider::new(from, Vec3::ZERO, 0.0).with_home(Some(HOME));
    let (mut end, mut rode, mut freed) = (End::Stays, false, vec![]);
    for k in 0..((PUSHED + LET_GO) / DT) as u32 {
        let pushed = Wish {
            way: Vec3::new(c, 0.0, s),
            run: true,
            jump: jumps && k % 45 == 10,
            ..Default::default()
        };
        let lets_go = k as f32 * DT >= PUSHED;
        let wish = if lets_go { Wish::default() } else { pushed };
        let (was, count) = (r.feet(), r.counts.freed);
        r.go(t, &HERE, wish, None, DT);
        let at = r.feet();
        rode |= r.counts.freed + r.counts.rescued == 0 && r.rides();
        if r.counts.freed > count {
            freed.push([was, at]);
        }
        if at.distance(HOME) < 2.0 {
            end = End::Home(k as f32 * DT);
            break;
        }
        if at.with_y(0.0).abs().max_element() > 5.0 || at.y < -6.0 {
            end = End::Off;
            break;
        }
    }
    assert_eq!(r.counts.held, 0, "it waited for ground that wasn't here");
    Ride { end, rode, freed }
}

fn all(t: &Touch, places: &[Vec3], every: usize) -> Vec<Ride> {
    let mut rides = vec![];
    for from in places {
        for way in (0..WAYS).step_by(every) {
            rides.extend([false, true].map(|jumps| ride(t, *from, way, jumps)));
        }
    }
    rides
}
/// Everybody is home in time. Says how many were so while they were still pushed.
fn all_go_home(rides: &[Ride]) {
    let count = |is: &dyn Fn(&Ride) -> bool| rides.iter().filter(|r| is(r)).count();
    let soon = count(&|r| matches!(r.end, End::Home(secs) if secs < PUSHED));
    let late = count(&|r| matches!(r.end, End::Home(secs) if secs >= PUSHED));
    let (off, stays) = (
        count(&|r| r.end == End::Off),
        count(&|r| r.end == End::Stays),
    );
    let freed = count(&|r| !r.freed.is_empty());
    let told = format!(
        "of {}: {soon} home while pushed, {late} after letting go, {off} off the piece, {stays} still there; {freed} \
         were set back on it",
        rides.len()
    );
    println!("{told}");
    assert!(soon + late > 0 && stays == 0, "{told}");
}

/// A few steps back they would still be on it, and its clock would begin anew each time.
#[test]
fn whoever_gets_stuck_on_ground_without_a_way_on_goes_home() {
    all_go_home(&all(&ledge(true), &STAYED, 1));
}

/// Then the only place known besides home is where it began, and that is such ground, too.
#[test]
fn whoever_rode_nowhere_on_ground_without_a_way_on_goes_home() {
    let rides = all(&ledge(true), &[HANGS], 4);
    assert!(rides.iter().all(|r| !r.rode), "it rode: {rides:?}");
    all_go_home(&rides);
}

/// It hovers there, partly in the rock, and was set back to the same spot every second.
#[test]
fn whoever_does_nothing_on_ground_without_a_way_on_goes_home() {
    let t = ledge(true);
    let mut r = Rider::new(STANDS, Vec3::ZERO, 0.0).with_home(Some(HOME));
    for _ in 0..(LET_GO / DT) as u32 {
        r.go(&t, &HERE, Wish::default(), None, DT);
    }
    assert!(r.feet().distance(HOME) < 2.0 && r.counts.held == 0, "{r:?}");
}

/// Hanging in a gap counts as standing there. The top of a jump and a fall don't, on all that is ridden on land.
#[test]
fn whoever_only_passes_ground_without_a_way_on_is_put_back_no_sooner() {
    let home = Vec3::new(-60.0, 0.5, 0.0);
    let zone = |mark: &str| {
        let mut t = land(&floor(0.0), false);
        let mark = Winds::read(&format!("winds 1\nlost here {mark}\n")).expect("a mark");
        t.put_winds(HERE[0].zone, mark);
        t
    };
    let pushed = |way: f32, jump: bool| Wish {
        way: Vec3::X * way,
        jump,
        ..Default::default()
    };
    for mount in [&BOARD, &HORSE, &CAMEL, &BOAR, &ELK] {
        let on =
            |at: Vec3, velocity: Vec3| Rider::on(mount, at, velocity, 0.0).with_home(Some(home));
        // Through it, riding and in jumps.
        let t = zone("0 0 0 8 6");
        for jumps in [false, true] {
            let mut r = on(Vec3::new(-20.0, 0.5, 0.0), Vec3::ZERO);
            for k in 0..60 * 8 {
                r.go(&t, &HERE, pushed(1.0, jumps && k % 45 == 10), None, DT);
                if r.feet().x > 12.0 {
                    break;
                }
            }
            assert!(
                r.feet().x > 9.0 && r.counts.rescued == 0,
                "{} {jumps}: {r:?}",
                mount.number
            );
        }
        // Down through one that ends over the ground, and up into it and down again.
        let t = zone("0 20 0 8 15");
        for (high, up) in [(50.0, 0.0), (0.5, 25.0)] {
            let mut r = on(Vec3::new(0.0, high, 0.0), Vec3::Y * up);
            for _ in 0..60 * 8 {
                r.go(&t, &HERE, Wish::default(), None, DT);
            }
            assert!(
                r.rides() && r.counts.rescued == 0,
                "{} {high}: {r:?}",
                mount.number
            );
        }
        // Jumping on it all the time, only what it hovers there counts.
        let t = zone("0 0 0 40 30");
        let (mut r, mut hovers) = (on(Vec3::new(0.0, 0.5, 0.0), Vec3::ZERO), 0);
        for k in 0..60 * 60 {
            hovers += u32::from(r.rides());
            r.go(&t, &HERE, pushed(0.0, k % 45 == 10), None, DT);
            if r.counts.rescued > 0 {
                break;
            }
        }
        let secs = hovers as f32 * DT;
        assert!(
            r.counts.rescued == 1 && (3.8..4.3).contains(&secs),
            "{} {secs}: {r:?}",
            mount.number
        );
    }
}

/// On a page that hasn't got the ground yet they stand still in the air, too. That is no hanging in a gap.
#[test]
fn whoever_waits_for_ground_in_a_mark_is_not_put_back() {
    let mut t = Touch::new();
    t.put_winds(HERE[0].zone, Winds::read(MARKS).expect("the marks"));
    for mount in [&BOARD, &HORSE, &CAMEL, &BOAR, &ELK] {
        for wish in [
            Wish::default(),
            Wish {
                way: Vec3::X,
                ..Default::default()
            },
        ] {
            let mut r = Rider::on(mount, STANDS, Vec3::ZERO, 0.0).with_home(Some(HOME));
            for _ in 0..60 * 20 {
                r.go(&t, &HERE, wish, None, DT);
            }
            let c = r.counts;
            assert!(
                c.held > 60 * 20 && c.rescued + c.freed == 0,
                "{} {r:?}",
                mount.number
            );
            assert!(r.feet().distance(STANDS) < 0.01, "{} {r:?}", mount.number);
        }
    }
}

/// The same pushes without the mark: some get stuck, and stay near.
#[test]
fn whoever_gets_stuck_elsewhere_is_set_back_a_few_steps() {
    let rides = all(&ledge(false), &STAYED, 4);
    let freed: Vec<_> = rides.iter().flat_map(|r| &r.freed).collect();
    assert!(!freed.is_empty(), "nobody got stuck: {rides:?}");
    for [from, to] in freed {
        assert!(from.distance(*to) < 12.0, "{from} {to}");
    }
}
