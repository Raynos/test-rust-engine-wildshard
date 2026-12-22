//! Groups in both forms: what goes in comes out, and nothing broken gets in.

use format::group::*;

mod groups;
use groups::{Rng, any};

fn whole(p: &Point, bits: u8) -> [i64; 3] {
    std::array::from_fn(|k| ((p.place[k] as i64) << bits) + ((p.fine[k] as i64) << (bits - p.fine_bits)))
}

#[test]
fn both_forms_keep_everything() {
    let mut rng = Rng(77);
    let mut back = Group::default();
    for round in 0..400 {
        let kind = if round % 4 == 3 { Kind::Near } else { Kind::Base };
        let g = any(&mut rng, kind);
        let mut line = vec![];
        g.write_line(&mut line).unwrap();
        assert!(line.len() <= MAX_LINE);
        back.read_line(&line).unwrap();
        assert!(back == g, "round {round}: the line form came back different");

        let mut run = vec![7u32; 256];
        let kb = g.write_card(4321, &mut run).unwrap();
        let run = &run[256..];
        assert_eq!(run.len(), kb * RUN_WORDS);
        assert_eq!(card::clusters(run), g.clusters.len());
        assert_eq!(card::slots(run).collect::<Vec<_>>(), g.slots);
        assert_eq!(card::ranges(run), g.ranges);
        for (i, c) in g.clusters.iter().enumerate() {
            if kind == Kind::Near {
                for (k, p) in g.points_of(c).iter().enumerate() {
                    let (q, parts, uv) = card::near(run, i, k as u32).unwrap();
                    assert!(q == *p && parts == c.parts && (parts & parts::UV == 0 || uv == c.uv_unit));
                }
                assert!(c.points > 0 || card::near(run, i, 0).is_none());
                continue;
            }
            let r = card::Row::of(run, i);
            assert_eq!((r.points(), r.triangles(), r.group(), r.source()), (c.points as u32, c.triangles as u32, 4321, c.source));
            assert_eq!((r.material(), r.space(), r.unit(), r.parts(), r.flags()), (c.material, c.space, c.unit, c.parts, c.flags));
            for t in 0..c.triangles as u32 {
                let v: [u32; 3] = std::array::from_fn(|k| card::corner(run, i, t, k as u32));
                assert_eq!(v.map(|v| v as u8), g.corners_of(c)[t as usize * 3..][..3]);
            }
            for (k, p) in g.points_of(c).iter().enumerate() {
                let (mut q, uv) = card::point(run, i, k as u32);
                assert_eq!(whole(&q, 16), whole(p, 16), "round {round}, cluster {i}, point {k}");
                (q.place, q.fine, q.fine_bits) = (p.place, p.fine, p.fine_bits);
                assert!(q == *p && (c.parts & parts::UV == 0 || uv == c.uv_unit), "round {round}: {q:?} {p:?}");
            }
        }
    }
}

#[test]
fn broken_lines_are_refused_and_never_panic() {
    let mut rng = Rng(5);
    let mut back = Group::default();
    let mut run = vec![];
    let (mut refused, mut taken) = (0, 0);
    for round in 0..3000 {
        let g = any(&mut rng, if round % 3 == 0 { Kind::Near } else { Kind::Base });
        let mut line = vec![];
        g.write_line(&mut line).unwrap();
        match round % 3 {
            0 => line.truncate(rng.below(line.len() as u64) as usize),
            1 => line.push(0),
            _ => {
                for _ in 0..1 + rng.below(4) {
                    let at = if rng.below(2) == 0 { rng.below(line.len() as u64) } else { rng.below(200.min(line.len() as u64)) };
                    line[at as usize] = rng.next() as u8;
                }
            }
        }
        // A changed number can still be a group. Then the writer of the card form must take it.
        match back.read_line(&line) {
            Ok(()) => {
                run.clear();
                let _ = back.write_card(1, &mut run);
                taken += 1;
            }
            Err(_) => refused += 1,
        }
        if round % 3 != 2 {
            assert!(back.read_line(&line).is_err());
        }
    }
    assert!(refused > 2000 && taken > 50, "{refused} refused, {taken} taken");
}

#[test]
fn a_ball_holds_its_points_and_where_they_go() {
    let mut rng = Rng(9);
    for _ in 0..500 {
        let g = any(&mut rng, Kind::Base);
        for mut c in g.clusters.clone() {
            let list = g.points_of(&c);
            let step = 2f64.powi(c.unit as i32);
            let to: Vec<[f64; 3]> = (0..5).map(|_| [0; 3].map(|_| (rng.below(100_000) as f64 - 50_000.0) * step)).collect();
            c.enclose(list, to.iter().copied()).unwrap();
            let lo: [i32; 3] = std::array::from_fn(|k| list.iter().map(|p| p.place[k]).min().unwrap());
            let size = std::array::from_fn(|k| {
                let hi = list.iter().map(|p| p.place[k]).max().unwrap();
                32 - ((hi - lo[k]) as u32).leading_zeros()
            });
            let b = ball(c.ball, lo, size, c.unit).map(|v| v as f64);
            for p in list.iter().map(|p| p.at(c.unit)).chain(to) {
                let d = (0..3).map(|k| (p[k] - b[k]).powi(2)).sum::<f64>().sqrt();
                assert!(d <= b[3], "{d} from the middle of a ball of {}", b[3]);
            }
        }
    }
}

#[test]
fn aims_have_room_for_every_point() {
    for which in 0..16 {
        for cluster in [0, 1, 62] {
            for point in [0, 5, 63] {
                let a = aim(which, cluster, point);
                assert!(a != NO_AIM);
                assert_eq!(aim_parts(a), [which, cluster, point]);
            }
        }
    }
}
