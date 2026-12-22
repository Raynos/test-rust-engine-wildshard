//! Groups in both forms: what goes in comes out, and nothing broken gets in.

use format::group::*;

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
}

/// A group with anything in it that is allowed.
fn any(rng: &mut Rng, kind: Kind) -> Group {
    let mut g = Group { kind, ..Default::default() };
    let most = if rng.below(4) == 0 { 252 } else { 8 };
    let n = 1 + rng.below(most);
    for i in 0..n {
        let mut parts = rng.below(256) as u8;
        let empty = kind == Kind::Near && i > 0 && rng.below(3) == 0;
        if kind == Kind::Near {
            parts &= !parts::AIM;
        }
        if empty {
            parts = 0;
        }
        let points = if empty { 0 } else { 1 + rng.below(64) as u8 };
        let triangles = if kind == Kind::Near { 0 } else { rng.below(97) as u8 };
        let c = Cluster {
            first_point: g.points.len() as u32,
            first_corner: g.corners.len() as u32,
            points,
            triangles,
            parts,
            space: rng.below(9) as u8,
            material: rng.next() as u16,
            source: rng.next() as u16,
            unit: rng.below(18) as i8 - 14,
            uv_unit: rng.below(12) as i8 - 12,
            flags: rng.next() as u32,
            ball: (rng.next() as u32).to_le_bytes(),
            cone: [1, -2, NO_CONE],
        };
        g.clusters.push(c);
        // Some parts hold only a few different values, some all sorts.
        let few = rng.below(256) as u8;
        let spread = 1 << rng.below(20);
        let set: Vec<Point> = (0..points).map(|_| {
            let mut p = Point::default();
            let v = |rng: &mut Rng, k: u32, n: u64| if few >> k & 1 == 1 { rng.below(3) * (n - 1) / 2 } else { rng.below(n) };
            if kind == Kind::Base {
                p.place = [0; 3].map(|_| rng.below(spread) as i32 - 70_000);
                if rng.below(5) == 0 {
                    p.fine_bits = 1 + rng.below(16) as u8;
                    p.fine = [0; 3].map(|_| rng.below(1 << p.fine_bits) as u16);
                }
            }
            if parts & parts::NORMAL != 0 { p.normal = [0; 2].map(|_| v(rng, 0, 127) as i8 - 63) }
            if parts & parts::LIGHT != 0 { p.light = [0; 2].map(|_| v(rng, 1, 32) as u8) }
            if parts & parts::UV != 0 { p.uv = [0; 2].map(|_| if rng.below(300) == 0 { rng.next() as i32 } else { v(rng, 2, 5000) as i32 - 900 }) }
            if parts & parts::AIM != 0 { p.aim = if rng.below(9) == 0 { NO_AIM } else { aim(rng.below(3) as u16, v(rng, 3, 63) as u16, rng.below(64) as u16) } }
            if parts & parts::COLOR != 0 { p.color = [0; 4].map(|_| v(rng, 4, 64) as u8) }
            if parts & parts::LIT != 0 { p.lit = [0; 4].map(|_| v(rng, 5, 64) as u8) }
            if parts & parts::AUTHOR != 0 { p.author = [0; 4].map(|_| v(rng, 6, 256) as u8) }
            if parts & parts::EXTRA != 0 { p.extra = [0; 4].map(|_| v(rng, 7, 1024) as u16) }
            p
        }).collect();
        g.points.extend(set);
        g.corners.extend((0..triangles as usize * 3).map(|_| rng.below(points as u64) as u8));
        if parts & (parts::AUTHOR | parts::EXTRA) != 0 {
            g.ranges = std::array::from_fn(|k| [-(k as f32), k as f32 * 2.5 + 1.0]);
        }
    }
    g.slots = (0..3 + rng.below(13)).map(|i| Slot { group: i as u16 * 4000, bank: rng.below(4) as u8 }).collect();
    g.textures = (0..rng.below(4)).map(|i| Worn { texture: i as u16 * 300, mip: 3 }).collect();
    g
}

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
