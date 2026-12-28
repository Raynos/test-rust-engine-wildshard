//! Two pages and the server on the real zones: does every crate go to the same place for both, on the ground and on
//! the lifts? `WORLD_DATA=<folder with the zone files> cargo test --release -p server --test real_crates -- --ignored
//! --nocapture`

mod pages;

use glam::Vec3;
use pages::zone::Zone;
use pages::{Page, World};
use server::yards::{Yards, plan};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use touch::{Body, Carries, Loose, Near, Touch, Water};

struct Real {
    name: String,
    /// Its number in the world, and a cell with it.
    zone: u32,
    cell: [i32; 2],
    file: Rc<Zone>,
    loose: Loose,
    carries: Option<Carries>,
    water: Option<Water>,
}

fn text(data: &Path, ending: &str) -> String {
    std::fs::read_to_string(data.join(format!("world.{ending}"))).unwrap_or_default()
}

/// All zones with loose things. `winds`: the text that has those.
fn zones(data: &Path, winds: &str) -> Vec<Real> {
    let world = std::fs::read(data.join("world.wsworld")).expect("world.wsworld");
    let (names, cells) = plan(&world).expect("a world");
    let side = (cells.len() as f64).sqrt() as i32;
    let (mut carries, mut water) = (
        Carries::read_all(&text(data, "carries")).expect("the decks"),
        Water::read_all(&text(data, "water")).expect("the water"),
    );
    let mut all = Vec::new();
    for (name, loose) in Loose::read_all(winds).expect("a list") {
        if loose.is_empty() {
            continue;
        }
        let is_it = |n: &String| n.trim_end_matches(".wshard") == name;
        let zone = names.iter().position(is_it).expect("its number");
        let cell = cells.iter().position(|c| *c as usize == zone);
        let cell = cell.expect("a cell with it") as i32;
        let path = data.join(format!("{name}.wshard"));
        let file = Zone::open(path.to_str().expect("a path"));
        let mut decks = carries
            .iter()
            .position(|c| c.0 == name)
            .map(|i| carries.swap_remove(i).1);
        if let Some(d) = &mut decks {
            assert!(d.tie(&file.movers, &file.clip_keys).is_empty());
        }
        let water = water
            .iter()
            .position(|c| c.0 == name)
            .map(|i| water.swap_remove(i).1);
        all.push(Real {
            name,
            zone: zone as u32,
            cell: [cell % side - side / 2, cell / side - side / 2],
            file: Rc::new(file),
            loose,
            carries: decks,
            water,
        });
    }
    all
}

impl Real {
    fn page(&self, w: &mut World, at: Vec3, takes: f64) -> Page {
        let mut touch = Touch::new();
        touch.put_loose(self.zone, self.loose.clone());
        if let Some(c) = &self.carries {
            touch.put_carries(self.zone, c.clone());
        }
        if let Some(c) = &self.water {
            touch.put_water(self.zone, c.clone());
        }
        let ms = w.ms();
        let mut page = Page::open(&mut w.room, touch, at, ms, takes);
        page.near = [Near {
            zone: self.zone,
            at: Vec3::ZERO,
        }];
        (page.cell, page.shapes) = (self.cell, Some(self.file.clone()));
        page
    }
}

fn data() -> PathBuf {
    std::env::var("WORLD_DATA").expect("WORLD_DATA").into()
}

/// A folder that is gone when this goes out of use, also when the test fails.
struct Temp(std::path::PathBuf);

impl Drop for Temp {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
#[ignore = "it needs the zone files"]
fn two_pages_have_every_crate_at_the_same_place() {
    let data = data();
    let mut wrong = 0;
    for real in zones(&data, &text(&data, "winds")) {
        let (mut moved, mut most, mut late, mut longest) = (0, 0.0f32, 0.0f64, 0.0f32);
        for thing in 0..real.loose.len() {
            let home = real.loose.place(thing);
            // From four sides, until it moves.
            for way in [Vec3::X, Vec3::NEG_X, Vec3::Z, Vec3::NEG_Z] {
                let mut w = World::of(Yards::open(&data, "world").expect("the server's world"));
                for (at, takes) in [
                    (home - way * 1.3, 40.0),
                    (home + Vec3::new(way.z, 0.0, way.x) * 3.0, 15.0),
                ] {
                    let page = real.page(&mut w, at + Vec3::Y * 0.1, takes);
                    w.pages.push(page);
                }
                w.go(0.7, &[], |_, _| {});
                let mut first = [None; 2];
                w.go(1.2, &[way], |ms, w| {
                    for (first, p) in first.iter_mut().zip(&w.pages) {
                        let is_off = p.at(thing).is_some_and(|at| at.distance(home) > 0.05);
                        if is_off && first.is_none() {
                            *first = Some(ms);
                        }
                    }
                });
                w.go(5.0, &[], |_, _| {});
                // What rolls against somebody is their own for a while, and only then the server's again.
                let apart = |w: &World| {
                    let place = |p: &Page, i: usize| p.at(i).unwrap_or(real.loose.place(i));
                    let all = 0..real.loose.len();
                    all.map(|i| place(&w.pages[0], i).distance(place(&w.pages[1], i)))
                        .fold(0.0, f32::max)
                };
                let mut waited = 5.0f32;
                while apart(&w) > 0.02 && waited < 15.0 {
                    w.go(0.5, &[], |_, _| {});
                    waited += 0.5;
                }
                longest = longest.max(waited);
                let went = |i: usize| w.pages[i].at(thing).unwrap_or(home);
                if went(0).distance(home) < 0.1 {
                    continue;
                }
                moved += 1;
                let apart = apart(&w);
                most = most.max(apart);
                if let [Some(a), Some(b)] = first {
                    late = late.max(b - a);
                }
                if apart > 0.02 {
                    wrong += 1;
                    println!(
                        "FAULT {} thing {thing} at {home}, pushed along {way}: {apart:.3} m apart, {} and {}",
                        real.name,
                        went(0),
                        went(1)
                    );
                }
                break;
            }
        }
        println!(
            "{}: {moved} of {} things moved; at most {:.1} mm apart after at most {longest} s, and seen {late:.0} ms later by the other",
            real.name,
            real.loose.len(),
            most * 1000.0
        );
        assert!(moved * 2 > real.loose.len(), "{} hardly moves", real.name);
    }
    assert_eq!(wrong, 0);
}

/// Each deck of the zones with crates gets one crate, 0.9 m before whoever stands on it.
///
/// The server has no way to begin a thing with a speed: it stands at rest in the world at the place in the list. A train
/// then runs away beneath it at 12.8 m/s, and never stands. The crate slides into what stands on the car, and now and then
/// is thrown over the edge by that, or slides off in a bend before it has come to rest. No deck is at fault there, so the
/// test says that it happened and begins again at another time. What has come to rest has to stay for a whole round, and
/// a deck that holds nothing loses its crate every time, which is a fault.
#[test]
#[ignore = "it needs the zone files"]
fn a_crate_rides_on_every_real_deck() {
    let data = data();
    let winds = text(&data, "winds");
    let mut wrong = 0;
    for real in zones(&data, &winds) {
        let Some(carries) = &real.carries else {
            continue;
        };
        let starts = [1.0f32, 11.0, 21.0];
        let decks = carries.list(0.0).into_iter().enumerate();
        'deck: for (number, (name, period, ..)) in decks {
            for start in starts {
                // Where its floor is at that time, seen from above its middle.
                let mut w = World::of(Yards::open(&data, "world").expect("the server's world"));
                let mut probe = real.page(&mut w, Vec3::ZERO, 0.0);
                probe.touch.set_time(start.into());
                let pose = probe.touch.deck(real.zone, number).expect("the deck");
                let floor = |high: f32, x: f32, z: f32| {
                    let from = pose.pos + pose.turn * Vec3::new(x, high, z);
                    let hit =
                        probe
                            .touch
                            .sweep(&probe.near, &Body::ball(0.25), from, Vec3::Y * -4.0)?;
                    hit.on.map(|_| from.y - 4.0 * hit.part - 0.25 - pose.pos.y)
                };
                // Somebody at the first place, and the crate 0.9 m before them, on the same flat floor.
                let flat = |high: f32, [px, pz]: [f32; 2], [x, z]: [f32; 2]| {
                    let first = floor(high, x, z)?;
                    let around = [
                        (x + 0.4, z),
                        (x - 0.4, z),
                        (x, z + 0.4),
                        (x, z - 0.4),
                        (px, pz),
                        ((x + px) * 0.5, (z + pz) * 0.5),
                    ];
                    let is_same =
                        |(x, z)| floor(high, x, z).is_some_and(|h| (h - first).abs() < 0.03);
                    around.into_iter().all(is_same).then_some(first)
                };
                let mut stands: Vec<[f32; 2]> = (0..625)
                    .map(|i| [(i % 25 - 12) as f32 * 0.5, (i / 25 - 12) as f32 * 0.5])
                    .collect();
                stands.sort_by(|a, b| a[0].hypot(a[1]).total_cmp(&b[0].hypot(b[1])));
                let ways = [[0.9, 0.0], [0.0, 0.9], [-0.9, 0.0], [0.0, -0.9]];
                let found = [1.7, 3.5, 6.0, 9.0, 13.0].into_iter().find_map(|h| {
                    let mut all = stands
                        .iter()
                        .flat_map(|p| ways.map(|w| (*p, [p[0] + w[0], p[1] + w[1]])));
                    all.find_map(|(p, c)| Some((flat(h, p, c)?, p, c)))
                });
                let Some((high, [px, pz], [x, z])) = found else {
                    println!("FAULT {} {name}: no flat floor for a crate", real.name);
                    wrong += 1;
                    continue 'deck;
                };
                let at = pose.pos + pose.turn * Vec3::new(x, high, z);
                // The same list with one thing more, for the server too.
                let folder = std::env::temp_dir().join(format!("crates-{}-{number}", real.name));
                let _gone = Temp(folder.clone());
                let _ = std::fs::remove_dir_all(&folder);
                std::fs::create_dir_all(&folder).expect("a folder");
                for f in std::fs::read_dir(&data).expect("the folder").flatten() {
                    if f.file_name() != "world.winds" {
                        let from = std::fs::canonicalize(f.path()).expect("a path");
                        std::os::unix::fs::symlink(from, folder.join(f.file_name()))
                            .expect("a link");
                    }
                }
                let one = format!(
                    "box more 0.4 0.4 0.4 0 0.4 0 40\nat {} {} {} 0 0 0 1 1\n",
                    at.x,
                    at.y + 0.01,
                    at.z
                );
                let mut in_it = false;
                let mut more = String::new();
                for line in winds.lines() {
                    in_it = if line.starts_with("zone ") {
                        line.trim() == format!("zone {}", real.name)
                    } else {
                        in_it
                    };
                    more += &format!("{line}\n");
                    if in_it && line.trim() == "loose 1" {
                        more += &one;
                    }
                }
                std::fs::write(folder.join("world.winds"), &more).expect("its list");
                let now = zones(&folder, &more)
                    .into_iter()
                    .find(|z| z.name == real.name)
                    .expect("the zone");
                assert_eq!(now.loose.len(), real.loose.len() + 1);
                let mut w = World::of(Yards::open(&folder, "world").expect("the server's world"));
                // From here on the world's time is `start`: nobody is there before.
                w.go(start, &[], |_, _| {});
                let other = pose.pos + pose.turn * Vec3::new(px, high + 0.02, pz);
                for (at, takes) in [(other, 40.0), (other, 15.0)] {
                    let page = now.page(&mut w, at, takes);
                    w.pages.push(page);
                }
                // It is the first of its list. One comes close, so that it stands on the deck, and touches it.
                let pushes = pose.turn * Vec3::new(x - px, 0.0, z - pz).normalize();
                let place = |w: &World, i: usize| {
                    let d = w.pages[i].touch.deck(real.zone, number).expect("the deck");
                    w.pages[i].at(0).map(|at| d.turn.inverse() * (at - d.pos))
                };
                let until = |w: &World, at: Vec3| at.distance(w.pages[0].who.feet()) - 0.75;
                let far = until(&w, at);
                w.go((far.max(0.0) + 0.25) / 4.0, &[pushes], |_, _| {});
                w.go(7.0, &[], |_, _| {});
                let before = place(&w, 0);
                w.go(1.0, &[], |_, _| {});
                let Some(first) = place(&w, 0) else {
                    println!("FAULT {} {name}: it never moved from {at}", real.name);
                    wrong += 1;
                    continue 'deck;
                };
                // What rests on it by now goes with it, and what was thrown off stays behind.
                let rides = before.is_some_and(|b| b.distance(first) < 0.03);
                if !rides && start != starts[2] {
                    println!(
                        "{} {name}: begun at rest at {start} s, it slid off the running deck; once more",
                        real.name
                    );
                    continue;
                }
                let (mut most, mut lost, mut fast) = (0.0f32, 0, 0.0f32);
                let mut last = w.pages[1].at(0);
                w.go(period.min(100.0), &[], |_, w| {
                    for i in 0..2 {
                        match place(w, i) {
                            Some(p) => most = most.max(p.distance(first)),
                            None => lost += 1,
                        }
                    }
                    let at = w.pages[1].at(0);
                    if let Some((a, b)) = at.zip(last) {
                        fast = fast.max(a.distance(b) * 120.0);
                    }
                    last = at;
                });
                let bad = most > 0.03 || lost > 0;
                wrong += usize::from(bad);
                println!(
                    "{}{} {name}: at {first} on it; at most {:.1} mm off that in a round of {period:.0} s for both, at up to {fast:.1} m/s; gone in {lost} pictures",
                    if bad { "FAULT " } else { "" },
                    real.name,
                    most * 1000.0
                );
                break;
            }
        }
    }
    assert_eq!(wrong, 0);
}
