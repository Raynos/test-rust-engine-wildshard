//! How long it takes from the key F to the ground, in a cooked zone:
//! `ZONES=a.wshard,b.wshard cargo test --release -p client drops_in_zones -- --ignored --nocapture`

use bytemuck::{cast_slice, cast_slice_mut};
use format::solid::{SLOT, Solid};
use glam::Vec3;
use touch::{Ask, EYES, Wish};

use super::{Feet, Way, ask_of, ticket};
use crate::camera::WorldPos;
use crate::layout::Place;

const DT: f32 = 1.0 / 60.0;

struct Zone {
    tables: Vec<u32>,
    pages: Vec<Vec<u32>>,
}

fn read(path: &str) -> Zone {
    let bytes = std::fs::read(path).expect("the file");
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    cast_slice_mut::<u128, u8>(&mut words)[..bytes.len()].copy_from_slice(&bytes);
    let shard = format::Shard::parse(&cast_slice::<u128, u8>(&words)[..bytes.len()]).unwrap();
    let solid = Solid::parse(shard.solid, shard.solid_pages.len() as u64).unwrap();
    let page = |i: usize| {
        let e = &solid.pages[i];
        let mut out = [0u32; SLOT];
        let stored = &shard.solid_pages[e.offset as usize..][..e.stored as usize];
        solid.unpack(i, stored, &mut out).unwrap();
        out.to_vec()
    };
    let mut tables = vec![0u32; shard.solid.len() / 4];
    cast_slice_mut(&mut tables).copy_from_slice(shard.solid);
    Zone {
        tables,
        pages: (0..solid.pages.len()).map(page).collect(),
    }
}

struct Page<'a> {
    zone: &'a Zone,
    feet: Feet,
    at: WorldPos,
    velocity: Vec3,
    wait: f32,
    now: f32,
    under_way: Vec<(f32, u32)>,
}

impl Page<'_> {
    fn frame(&mut self, calm: bool) {
        self.now += DT;
        let now = self.now;
        let (come, stay): (Vec<_>, Vec<_>) = std::mem::take(&mut self.under_way)
            .into_iter()
            .partition(|a| a.0 <= now);
        self.under_way = stay;
        for (_, ticket) in come {
            let bytes: &[u8] = match ask_of(ticket) {
                Ask::Tables { .. } => cast_slice(&self.zone.tables),
                Ask::Page { page, .. } => cast_slice(&self.zone.pages[page as usize]),
            };
            let fill = |to: &mut [u8]| to.copy_from_slice(bytes);
            self.feet.arrived(ticket, Some(bytes.len()), fill);
        }
        // The zone with itself on each side.
        let places: Vec<Place> = (-1..=1)
            .flat_map(|x| (-1..=1).map(move |z| [x, z]))
            .map(|cell| Place { cell, kind: 0 })
            .collect();
        let mut new = vec![];
        self.feet
            .load(&places, self.at, self.velocity, calm, DT, &mut |a| {
                new.push(ticket(a))
            });
        if self.feet.idle() {
            let send = &mut |a| new.push(ticket(a));
            self.feet
                .look_below(&places, self.at, self.velocity, 50.0, send);
            self.at = self.at.moved(self.velocity * DT);
        }
        let due = now + self.wait;
        self.under_way.extend(new.into_iter().map(|t| (due, t)));
        if self.feet.way == Way::Walking {
            self.at = self.feet.walk(self.at, Wish::default(), 0.0, None, DT);
            self.velocity = self.feet.velocity();
        } else if !self.feet.idle() {
            self.feet.fly(self.at, Vec3::ZERO);
        }
    }
}

#[test]
#[ignore = "needs ZONES"]
fn drops_in_zones() {
    let Ok(zones) = std::env::var("ZONES") else {
        return;
    };
    for path in zones.split(',') {
        let zone = read(path);
        let new = |at: Vec3, wait: f32| Page {
            zone: &zone,
            feet: Feet::default(),
            at: WorldPos::new([0, 0], at),
            velocity: Vec3::ZERO,
            wait,
            now: 0.0,
            under_way: vec![],
        };
        println!("{path}: {} pages", zone.pages.len());
        println!(
            "  from  speed   shapes       moves  lands  rises  held  way down, m, each 0.25 s"
        );
        let speeds = [Vec3::ZERO, Vec3::Y * 60.0, Vec3::X * 60.0];
        for high in [5.0f32, 20.0, 60.0, 200.0] {
            // All that is near is here before the key, or it comes after so many seconds, one at a time.
            for (name, all, wait, speed) in [
                ("here", true, 0.0, speeds[0]),
                ("here", true, 0.0, speeds[1]),
                ("here", true, 0.0, speeds[2]),
                ("0.03 s", false, 0.03, speeds[0]),
                ("0.15 s", false, 0.15, speeds[0]),
                ("0.5 s", false, 0.5, speeds[0]),
                // They flew there low for four seconds.
                ("low 0.15 s", false, 0.15, speeds[0]),
                ("low 0.5 s", false, 0.5, speeds[0]),
            ] {
                let mut sums = [0.0f32; 4];
                let (mut track, mut pages) = (vec![], 0);
                let mut n = 0.0;
                for (x, z) in [(0.0, 0.0), (40.0, 30.0), (-60.0, 20.0), (25.0, -70.0)] {
                    // The ground there.
                    let mut p = new(Vec3::new(x, 60.0, z), 0.0);
                    p.feet.set(Way::Solid, p.at, Vec3::ZERO);
                    (0..600).for_each(|_| p.frame(true));
                    let down = Vec3::Y * -250.0;
                    let Some(h) = p.feet.sweep(0.3, Vec3::new(x, 200.0, z), down) else {
                        continue;
                    };
                    let ground = h.point.y;
                    let from = Vec3::new(x, ground + high + EYES, z);
                    let mut p = new(from, wait);
                    if all {
                        p.feet.set(Way::Solid, p.at, Vec3::ZERO);
                        (0..1200).for_each(|_| p.frame(true));
                    }
                    if name.starts_with("low") {
                        p.velocity = Vec3::X * 20.0;
                        p.at = p.at.moved(p.velocity * -4.0);
                        (0..240).for_each(|_| p.frame(true));
                        p.at = WorldPos::new([0, 0], from);
                        pages = pages.max(p.feet.stats().pages);
                    }
                    p.velocity = speed;
                    p.feet.set(Way::Walking, p.at, speed);
                    let (mut moves, mut top, mut ys) = (None, 0.0f32, vec![]);
                    let mut lands = 30.0;
                    for i in 1..1800 {
                        p.frame(all);
                        let t = i as f32 * DT;
                        let y = p.at.pos.y - from.y;
                        top = top.max(y);
                        if y < -0.05 && moves.is_none() {
                            moves = Some(t);
                        }
                        if i % 15 == 0 {
                            ys.push(y);
                        }
                        if p.feet.stands() {
                            lands = t;
                            break;
                        }
                    }
                    let held = p.feet.counts()[0] as f32;
                    for (s, v) in sums
                        .iter_mut()
                        .zip([moves.unwrap_or(30.0), lands, top, held])
                    {
                        *s += v;
                    }
                    n += 1.0;
                    if track.is_empty() {
                        track = ys;
                    }
                }
                let [moves, lands, top, held] = sums.map(|s| s / n);
                let track: Vec<_> = track.iter().take(14).map(|y| format!("{y:.0}")).collect();
                let way = match speed {
                    s if s.y > 0.0 => "up 60",
                    s if s.x > 0.0 => "on 60",
                    _ => "none",
                };
                println!(
                    "  {high:4.0}  {way:6}  {name:10}  {moves:5.2}  {lands:5.2}  {top:5.1}  {held:4.0}  {}{}",
                    track.join(" "),
                    if pages > 0 {
                        format!(", {pages} pages before, {} KB", pages * SLOT as u32 * 4 / 1024)
                    } else {
                        String::new()
                    }
                );
            }
        }
    }
}
