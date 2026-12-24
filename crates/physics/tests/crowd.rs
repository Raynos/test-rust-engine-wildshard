//! Many on foot at once: how many threads take part must not change where anybody goes.

mod made;

use glam::Vec3;
use made::{HERE, Rng, block, floor, land};
use physics::{Crowd, EYES, One, Pages, Walker, Wish};

const DT: f32 = 1.0 / 30.0;

/// A floor full of blocks and steps.
fn yard() -> Pages {
    let (mut r, mut list) = (Rng(3), floor(0.0));
    for _ in 0..36 {
        let at = Vec3::new(r.next() * 30.0 - 15.0, 0.0, r.next() * 30.0 - 15.0);
        let size = Vec3::new(0.5 + r.next() * 3.0, 0.1 + r.next() * r.next() * 3.0, 0.5 + r.next() * 3.0);
        list.extend(block(at, at + size));
    }
    land(&list, false).into_pages()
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
    let mut crowd = Crowd::new(yard(), threads);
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
