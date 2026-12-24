//! Somebody on foot in a cooked zone, by the engine's own walker. They never jump, and doors and lifts that
//! move aren't there.

use crate::file::Zone;
use glam::Vec3;
use physics::{Ask, EYES, Near, Touch, Walker, Wish};
use std::cmp::Reverse;
use std::collections::{BinaryHeap, HashSet};

const CELL: f32 = format::GROUND_CELL;
const DT: f32 = 1.0 / 60.0;
/// Above or below a point by more than this, somebody is on another floor.
const HIGH: f32 = 2.5;

pub struct Ground<'a> {
    zone: &'a Zone,
    touch: Touch,
    near: Vec<Near>,
    /// Places that the search looks at before it gives up.
    pub looks: usize,
    /// Where something held them for a second, before they got round it.
    pub held: Vec<Vec3>,
}

fn flat(v: Vec3) -> f32 {
    v.x.hypot(v.z)
}

impl<'a> Ground<'a> {
    pub fn new(zone: &'a Zone) -> Self {
        // The zone with itself all round, so nobody comes to an end of the world.
        let mut near: Vec<Near> = (-1..=1)
            .flat_map(|x| (-1..=1).map(move |z| Vec3::new(x as f32, 0.0, z as f32) * CELL))
            .map(|at| Near { zone: 0, at })
            .collect();
        near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
        Self { zone, touch: Touch::new(), near, looks: 4_000, held: vec![] }
    }
    fn fetch(&mut self, at: Vec3, velocity: Vec3) {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        let mut quiet = 0;
        while quiet < self.near.len() {
            let n = self.touch.plan(&self.near, at, velocity, &mut asks);
            quiet = if n == 0 { quiet + 1 } else { 0 };
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone } => self.touch.put_tables(zone, self.zone.tables()),
                    Ask::Page { zone, page } => {
                        self.touch.put_page(zone, page, Some(&self.zone.pages[page as usize][..]));
                    }
                }
            }
        }
    }
    fn land(&mut self, at: Vec3) -> Option<Walker> {
        self.fetch(at, Vec3::ZERO);
        let mut w = Walker::new(at + Vec3::Y * (EYES + 0.1), Vec3::ZERO);
        for i in 0..1800 {
            if w.stands_on().is_some() {
                return Some(w);
            }
            if i % 10 == 9 {
                self.fetch(w.feet(), w.velocity());
            }
            w.go(&self.touch, &self.near, Wish::default(), DT);
        }
        None
    }
    /// Where somebody stands who is set down here.
    pub fn stand(&mut self, at: Vec3) -> Option<Vec3> {
        self.land(at).map(|w| w.feet())
    }
    /// From one point to the next, and how far that is. Where the straight way is blocked, it looks for another.
    pub fn walk(&mut self, points: &[Vec3]) -> Result<f32, String> {
        let mut w = self.land(points[0]).ok_or(format!("no floor under {}", points[0]))?;
        if (w.feet().y - points[0].y).abs() > HIGH {
            return Err(format!("no floor at {}, the next is at {:.1}", points[0], w.feet().y));
        }
        for to in &points[1..] {
            if let Some(there) = self.straight(w, *to) {
                w = there;
                continue;
            }
            w = self.search(w, *to).map_err(|n| {
                let short = (*to - n).length();
                format!("no way to {to:.1} from {:.1}: it gets to {n:.1}, {short:.1} m short", w.feet())
            })?;
        }
        Ok(points.windows(2).map(|p| p[0].distance(p[1])).sum())
    }
    /// The same points, each at the height where somebody stands who comes from the one before.
    pub fn heights(&mut self, points: &[Vec3]) -> Result<Vec<Vec3>, String> {
        let mut w = self.land(points[0]).ok_or(format!("no floor under {}", points[0]))?;
        let mut out = vec![points[0].with_y(w.feet().y)];
        for to in &points[1..] {
            w = self.straight(w, *to).ok_or(format!("no straight way to {to:.1} from {:.1}", w.feet()))?;
            out.push(to.with_y(w.feet().y));
        }
        Ok(out)
    }
    /// Straight on, or a few steps round what is in the way.
    fn straight(&mut self, mut w: Walker, to: Vec3) -> Option<Walker> {
        let (mut best, mut since) = (f32::MAX, 0.0f32);
        loop {
            self.fetch(w.feet(), w.velocity());
            let left = to - w.feet();
            let far = flat(left);
            // Over an edge they are in the air for a moment: then they go on.
            if far < 0.75 && w.stands_on().is_some() {
                // A point without a height is right on every floor.
                return (left.y.is_nan() || left.y.abs() < HIGH).then_some(w);
            }
            if far < best - 0.2 {
                (best, since) = (far, 0.0);
            }
            if since < 1.0 && since + DT >= 1.0 {
                self.held.push(w.feet());
            }
            if to.x < 95.0 && to.x > 60.0 && to.z.abs() < 6.0 && w.feet().x < 90.0 && w.feet().x > 60.0 && ((since / DT) as u32) % 10 == 0 {
                eprintln!("  to {to:.2} at {:.3} v {:.2} since {since:.2} stands {}", w.feet(), w.velocity(), w.stands_on().is_some());
            }
            since += DT;
            if since > 6.0 {
                return None;
            }
            // Straight on for a second, then in turns a little aside and straight on, as people go round a post.
            let ahead = left.with_y(0.0) / far.max(0.01);
            let turn = (since - 1.0) / 1.5;
            let side = if (turn as u32).is_multiple_of(2) { 1.0 } else { -1.0 };
            let way = if turn > 0.0 && turn.fract() < 0.53 {
                (Vec3::new(ahead.z, 0.0, -ahead.x) * side + ahead * 0.3).normalize()
            } else {
                ahead
            };
            w.go(&self.touch, &self.near, Wish { way, run: false, jump: false, ..Default::default() }, DT);
        }
    }
    /// Steps of a fifth of a second in twelve directions, the most hopeful first. Else the nearest place it got to.
    fn search(&mut self, w: Walker, to: Vec3) -> Result<Walker, Vec3> {
        let key = |p: Vec3| (p / Vec3::new(0.45, 1.2, 0.45)).round().as_ivec3();
        let far = |p: Vec3| ((p - to) * Vec3::new(1.0, 0.7, 1.0)).length();
        let mut seen = HashSet::from([key(w.feet())]);
        let mut nodes = vec![(w, 0.0f32)];
        let mut open = BinaryHeap::from([(Reverse(0i64), 0usize)]);
        let (mut best, mut last) = (w.feet(), Vec3::MAX);
        while let Some((_, i)) = open.pop() {
            let (w, gone) = nodes[i];
            let at = w.feet();
            if far(at) < far(best) {
                best = at;
            }
            if flat(at - to) < 0.8 && (at.y - to.y).abs() < HIGH {
                return Ok(w);
            }
            if nodes.len() > self.looks {
                break;
            }
            if (at - last).length() > 2.5 {
                last = at;
                self.fetch(at, Vec3::ZERO);
            }
            for d in 0..12 {
                let (s, c) = (d as f32 * std::f32::consts::TAU / 12.0).sin_cos();
                let (mut n, mut ticks) = (w, 0);
                while ticks < 9 || (n.stands_on().is_none() && ticks < 45) {
                    let way = if ticks < 9 { Vec3::new(s, 0.0, c) } else { Vec3::ZERO };
                    n.go(&self.touch, &self.near, Wish { way, run: false, jump: false, ..Default::default() }, DT);
                    ticks += 1;
                }
                let on = n.feet();
                if n.stands_on().is_none() || at.y - on.y > 1.3 || !seen.insert(key(on)) {
                    continue;
                }
                let gone = gone + (on - at).length();
                open.push((Reverse(((gone + far(on) * 1.8) * 1000.0) as i64), nodes.len()));
                nodes.push((n, gone));
            }
        }
        Err(best)
    }
}
