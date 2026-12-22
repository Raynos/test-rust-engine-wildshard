//! Which kinds of zone get something there isn't enough of: the nearest, as far as it lasts.
//! See "One seat for each kind of zone" in `docs/architecture.md`.

/// Metres within which a zone's own shaders are wanted when not all fit. They show from 240 m on.
const WANTED: f32 = 1000.0;

/// Metres from a point to the nearest part of a box, both seen from the same place.
pub fn away(from: [f32; 3], min: [f32; 3], max: [f32; 3]) -> f32 {
    let beside = |i: usize| (min[i] - from[i]).max(from[i] - max[i]).max(0.0);
    let [x, y, z] = [0, 1, 2].map(beside);
    (x * x + y * y + z * z).sqrt()
}

/// Goes from the nearest to the farthest and gives each what it needs, until something no longer
/// fits. That one gets nothing, and nobody behind it: then a small one far off can't come and go
/// with every step. `far` and `needs` are by kind, and so is `gets`. `order` is only room to work.
pub fn serve(far: &[f32], needs: &[u32], budget: u32, order: &mut Vec<u32>, gets: &mut Vec<bool>) {
    gets.clear();
    gets.resize(far.len(), false);
    let all = needs.iter().map(|&n| n as u64).sum::<u64>() <= budget as u64;
    order.clear();
    order.extend((0..far.len() as u32).filter(|&i| all || far[i as usize] < WANTED));
    order.sort_unstable_by(|&a, &b| far[a as usize].total_cmp(&far[b as usize]).then(a.cmp(&b)));
    let mut left = budget;
    for &i in &*order {
        let Some(rest) = left.checked_sub(needs[i as usize]) else {
            return;
        };
        (left, gets[i as usize]) = (rest, true);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn served(far: &[f32], needs: &[u32], budget: u32) -> Vec<bool> {
        let (mut order, mut gets) = (Vec::new(), Vec::new());
        serve(far, needs, budget, &mut order, &mut gets);
        gets
    }

    #[test]
    fn a_small_world_gets_everything_however_far() {
        assert_eq!(served(&[0.0, 9000.0, 400.0], &[5, 5, 5], 15), [true; 3]);
    }

    #[test]
    fn the_nearest_come_first_and_nobody_jumps_the_line() {
        // The second in line is too big, so the small one behind it waits too.
        let got = served(&[300.0, 0.0, 200.0], &[1, 6, 9], 10);
        assert_eq!(got, [false, true, false]);
    }

    #[test]
    fn far_ones_wait_until_they_are_near() {
        assert_eq!(
            served(&[1500.0, 10.0, 999.0], &[4, 4, 4], 10),
            [false, true, true]
        );
    }

    #[test]
    fn a_thousand_kinds_ask_for_no_more_than_the_budget() {
        for kinds in [9usize, 32, 128, 1000, 6561] {
            let far: Vec<f32> = (0..kinds).map(|i| i as f32 * 20.0).collect();
            let needs: Vec<u32> = (0..kinds).map(|i| 2 + (i as u32 * 7) % 19).collect();
            let got = served(&far, &needs, 192);
            let sum: u32 = needs.iter().zip(&got).filter(|g| *g.1).map(|g| g.0).sum();
            assert!(sum <= 192 && got[0], "{kinds} kinds: {sum}");
        }
    }

    #[test]
    fn a_box_is_as_far_as_its_nearest_side() {
        let (min, max) = ([-1.0; 3], [1.0; 3]);
        assert_eq!(away([0.0; 3], min, max), 0.0);
        assert_eq!(away([4.0, 5.0, 0.5], min, max), 5.0);
    }

    /// The page's own way with the scheduler: `World::request_shaders` and `Renderer::draw_world`.
    #[test]
    fn a_flight_over_a_thousand_kinds_finds_every_shader_there_and_back() {
        use gpu::scheduler::{Handle, Limits, Scheduler, State};
        const KINDS: usize = 1000;
        let mut s = Scheduler::new(Limits::default());
        let needs: Vec<u32> = (0..KINDS).map(|i| 3 + (i as u32 * 7) % 17).collect();
        let mut jobs: Vec<Vec<Handle>> = needs
            .iter()
            .map(|&n| vec![Handle::NONE; n as usize])
            .collect();
        let (mut order, mut own, mut frame) = (Vec::new(), Vec::new(), 0);
        let there = (0..KINDS).step_by(9);
        for at in there.clone().chain(there.rev()) {
            let far: Vec<f32> = (0..KINDS).map(|i| i.abs_diff(at) as f32 * 281.0).collect();
            serve(&far, &needs, s.limits().live as u32, &mut order, &mut own);
            let queued = |s: &Scheduler, h| s.state(h) == State::Queued;
            for (jobs, _) in jobs.iter().zip(&own).filter(|j| !j.1) {
                for &h in jobs.iter().filter(|&&h| queued(&s, h)).collect::<Vec<_>>() {
                    s.cancel(h);
                }
            }
            for i in (0..KINDS).filter(|&i| own[i]) {
                for (n, h) in jobs[i].iter_mut().enumerate() {
                    if s.state(*h) == State::Dropped {
                        let text = (i * 100 + n) as u64;
                        *h = s
                            .request(text, 0, far[i] as f64)
                            .expect("room in the table");
                    }
                }
            }
            for _ in 0..200 {
                frame += 1;
                for i in (0..KINDS).filter(|&i| own[i]) {
                    jobs[i].iter().for_each(|&h| s.touch(h, frame));
                }
                if let Some(start) = s.next_start(frame) {
                    s.finish(start.ticket, true);
                }
                if let Some(w) = s.next_warm() {
                    s.warmed(w, frame, 0.0);
                }
            }
            let c = s.counts();
            assert!(
                c.ready as usize <= s.limits().live,
                "{} kept at {at}",
                c.ready
            );
            for i in (0..KINDS).filter(|&i| own[i]) {
                assert!(
                    jobs[i].iter().all(|&h| s.state(h) == State::Ready),
                    "kind {i} at {at}"
                );
            }
            assert!(own[at], "the kind we are in");
        }
    }
}
