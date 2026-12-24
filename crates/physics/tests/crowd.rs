//! Many on foot at once: how many threads take part must not change where anybody goes.

mod made;

use glam::Vec3;
use made::{HERE, Rng, block, floor, land};
use physics::{Crowd, EYES, One, Touch, Walker, Wish};
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};

const DT: f32 = 1.0 / 30.0;

/// A floor full of blocks and steps.
fn yard() -> Touch {
    let (mut r, mut list) = (Rng(3), floor(0.0));
    for _ in 0..36 {
        let at = Vec3::new(r.next() * 30.0 - 15.0, 0.0, r.next() * 30.0 - 15.0);
        let size = Vec3::new(0.5 + r.next() * 3.0, 0.1 + r.next() * r.next() * 3.0, 0.5 + r.next() * 3.0);
        list.extend(block(at, at + size));
    }
    land(&list, false)
}

/// Everybody's own way: another one each second, now and then a jump.
fn wish(who: usize, step: usize) -> Wish {
    let mut r = Rng((who * 7919 + step / 30 * 104_729) as u32);
    r.next();
    let turn = r.next() * std::f32::consts::TAU;
    Wish { way: Vec3::new(turn.cos(), 0.0, turn.sin()), run: r.next() > 0.5, jump: step % 30 == 7 && r.next() > 0.5, ..Default::default() }
}

fn start(who: usize) -> One {
    let mut r = Rng(who as u32 * 31 + 5);
    r.next();
    let at = Vec3::new(r.next() * 30.0 - 15.0, 4.0 + EYES, r.next() * 30.0 - 15.0);
    One::new(Walker::new(at, Vec3::ZERO), HERE.to_vec())
}

fn places(threads: usize) -> Vec<(usize, [u32; 3])> {
    let mut crowd = Crowd::new(yard().into_pages(), threads);
    // With gaps, and somebody who leaves and somebody who comes on the way.
    for who in (0..90).filter(|w| w % 7 != 3) {
        crowd.put(who, Some(start(who)));
    }
    for step in 0..300 {
        if step == 100 {
            crowd.put(12, None);
            crowd.put(200, Some(start(200)));
        }
        crowd.each(|who, one| one.wish = wish(who, step));
        crowd.step(DT);
    }
    let mut out = Vec::new();
    crowd.each(|who, one| out.push((who, one.walker.feet().to_array().map(f32::to_bits))));
    out
}

#[test]
fn any_number_of_threads_walks_the_same() {
    let one = places(1);
    assert_eq!(one.len(), 77);
    assert!(!one.iter().any(|w| w.0 == 12) && one.iter().any(|w| w.0 == 200));
    let went = |&(who, at): &(usize, [u32; 3])| Vec3::from(at.map(f32::from_bits)).distance(start(who).walker.feet()) > 3.0;
    assert!(one.iter().filter(|w| went(w)).count() > 60, "they do walk");
    for threads in [2, 3, 8] {
        assert_eq!(places(threads), one, "{threads} threads");
    }
}

/// Everybody stands on a floor or a block in the end, and nobody has left the yard's floor downwards.
#[test]
fn nobody_falls_through() {
    for (who, at) in places(3) {
        assert!(f32::from_bits(at[1]) > -0.1, "{who}");
    }
}

/// Where so many end who each go for ten seconds, and then another one from there for five, handed out to `threads`.
/// A thread has one `Touch` for all that it gets, or with `anew` a new one for each, and with `late` another new one
/// on the way: somebody whom a server meets halfway.
fn ends(threads: usize, anew: bool, late: bool) -> Vec<[u32; 3]> {
    let next = AtomicUsize::new(0);
    let work = || {
        let (mut touch, mut out) = (yard(), Vec::new());
        loop {
            let who = next.fetch_add(1, Relaxed);
            if who >= 120 {
                return out;
            }
            let mut walker = start(who).walker;
            for step in 0..450 {
                if step == 300 {
                    walker = Walker::new(walker.eyes(), Vec3::ZERO);
                }
                if step % 300 == 0 && anew || step == 150 && late {
                    touch = yard();
                }
                walker.go(&touch, &HERE, wish(who, step), DT);
            }
            out.push((who, walker.feet().to_array().map(f32::to_bits)));
        }
    };
    let mut all: Vec<_> = std::thread::scope(|s| {
        let running: Vec<_> = (0..threads).map(|_| s.spawn(work)).collect();
        running.into_iter().flat_map(|t| t.join().unwrap()).collect()
    });
    all.sort_unstable();
    all.into_iter().map(|w| w.1).collect()
}

/// The same steps on the same ground lead to the same place, to the last bit, whoever was asked about before.
#[test]
fn nobody_goes_another_way_for_what_was_asked_before() {
    let alone = ends(1, true, false);
    let others = |now: Vec<[u32; 3]>| now.iter().zip(&alone).filter(|(a, b)| a != b).count();
    let kept = [1, 4, 8].map(|threads| others(ends(threads, false, false)));
    assert_eq!((kept, others(ends(4, true, true))), ([0; 3], 0), "of 120 end elsewhere");
}
