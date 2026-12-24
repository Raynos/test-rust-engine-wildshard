//! Plays the bots of a server for hours in minutes: the server's own room and yards and the bots in one program, by a
//! clock of its own that stands still while somebody looks for a way. So the same numbers give the same hours.
//!
//! `hours [--data out] [--minutes 60] [--people 20] [--seed 1] [--trail yes]`
//!
//! `--trail yes` tells for whoever is stuck, stands long, is trapped or put back where they were in the half minute before.

use bots::bot::{STUCK, Tally};
use bots::crowd::Crowd;
use bots::data::World;
use bots::day::{Places, Thing};
use bots::finder::Finder;
use bots::known::Known;
use bots::line::{Pipe, Talk};
use net::TICK_MS;
use server::room::Room;
use server::yards::Yards;
use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

const BEGAN: f64 = 1.7e12;
/// Looks at where each is, two a second, that are kept.
const TRAIL: usize = 60;

fn main() {
    let (mut data, mut minutes, mut people) = (PathBuf::from("out"), 60.0, 20);
    let (mut seed, mut trails) = (1, false);
    let mut args = std::env::args().skip(1);
    while let Some(a) = args.next() {
        let v = args.next().expect("a value");
        match a.as_str() {
            "--data" => data = v.into(),
            "--minutes" => minutes = v.parse().expect("a number"),
            "--people" => people = v.parse().expect("a number"),
            "--seed" => seed = v.parse().expect("a number"),
            "--trail" => trails = v == "yes",
            _ => panic!("unknown option {a}"),
        }
    }
    let began = Instant::now();
    let world = Arc::new(World::open(&data, "world", [0, 0], 1).expect("a world"));
    let (known, notes) = Known::of_file(&data, "world", &world);
    for n in notes {
        println!("note: {n}");
    }
    let finder = Finder::with(world.clone(), 1.0, Some(known));
    let mut places = Places::default();
    places.learn(&world, &finder);
    let mut crowd = Crowd::new(world, finder, places, people, 512);
    let mut room = Room::of(64);
    let key = [7; 16];
    room.bot_key = Some(key);
    room.yards = Some(Yards::open(&data, "world").expect("the yards"));
    let mut lines: Vec<(Pipe, Talk)> = Vec::new();
    for bot in &mut crowd.bots {
        bot.reseed(seed);
        let (pipe, other) = Pipe::pair();
        room.enter(Box::new(other), 0);
        let mut talk = Talk::new(bot.number, BEGAN);
        talk.begin(0.0, Some(key));
        lines.push((pipe, talk));
    }
    let mut trail: Vec<VecDeque<String>> = vec![VecDeque::new(); people];
    let (mut moved, mut looks, mut enough) = (0, 0, 0);
    let ticks = (minutes * 60_000.0 / f64::from(TICK_MS)) as u32;
    for n in 1..=ticks {
        let now = f64::from(n * TICK_MS);
        for (bot, (pipe, talk)) in crowd.bots.iter().zip(&mut lines) {
            talk.hear(pipe, now, bot.body.cell).expect("the line holds");
        }
        let mut talks: Vec<&mut Talk> = lines.iter_mut().map(|l| &mut l.1).collect();
        crowd.go(&mut talks, now, TICK_MS as f32 / 1000.0);
        for (bot, (pipe, talk)) in crowd.bots.iter().zip(&mut lines) {
            let me = bot.body.me(&crowd.touch, bot.stance());
            talk.say(pipe, now, &me).expect("the line holds");
        }
        room.go(now as u32);
        while crowd.finder.waits() > 0 {
            std::thread::sleep(Duration::from_micros(50));
        }
        if n % 10 == 0 {
            for (b, t) in crowd.bots.iter().zip(&mut trail) {
                let (at, v, c) = (b.body.feet(), b.body.velocity(), b.body.cell);
                let mut how = String::new();
                for (is, what) in [
                    (b.body.swims(), ", swims"),
                    (b.body.is_carried(), ", carried"),
                    (!b.body.stands(), ", in the air"),
                ] {
                    how.push_str(if is { what } else { "" });
                }
                t.push_back(format!(
                    "    {:.1} s {} {} at {at:.2}, {:.1} m/s, {}{how}",
                    now / 1000.0,
                    c[0],
                    c[1],
                    v.length(),
                    b.doing(),
                ));
                if t.len() > TRAIL {
                    t.pop_front();
                }
            }
        }
        if n % 20 == 0 {
            let many = crowd.bots.iter().filter(|b| b.moves).count();
            (moved, looks) = (moved + many, looks + 1);
            enough += usize::from(many * 10 >= people * 7);
        }
        for l in crowd.log.drain(..) {
            println!("{l}");
            let bad = ["STUCK", "only", "put back", "STANDS"];
            if trails && bad.iter().any(|b| l.contains(b)) {
                let who = l.split("bot ").nth(1).and_then(|l| l.split(':').next());
                let who = who.and_then(|w| w.parse::<usize>().ok());
                if let Some(t) = who.and_then(|w| trail.get_mut(w)) {
                    t.drain(..).for_each(|line| println!("{line}"));
                }
            }
        }
    }
    let sum = |f: &dyn Fn(&Tally) -> u32| crowd.bots.iter().map(|b| f(&b.tally)).sum::<u32>();
    let most = |f: &dyn Fn(&Tally) -> f32| {
        let all = crowd.bots.iter().map(|b| f(&b.tally));
        all.fold(0.0, f32::max)
    };
    let did = Thing::ALL.map(|t| {
        let i = t as usize;
        let (did, not) = (sum(&|b| b.did[i]), sum(&|b| b.failed[i]));
        format!("{did} {} (not {not})", t.name())
    });
    let longest = most(&|t| t.longest);
    println!(
        "HOUR seed {seed}, {minutes} min in {:.0} s: {:.1} of {people} move, 14 of 20 for {:.0} %; {}; {} rests, {} waves; \
         stuck {}, turned back {}, left {}, put back {}; longest stuck {longest:.1} s, stood {:.1} s",
        began.elapsed().as_secs_f64(),
        moved as f64 / looks as f64,
        enough as f64 / looks as f64 * 100.0,
        did.join(", "),
        sum(&|t| t.rested),
        sum(&|t| t.waved),
        sum(&|t| t.stuck),
        sum(&|t| t.turned),
        sum(&|t| t.left),
        sum(&|t| t.fell),
        most(&|t| t.stood),
    );
    std::process::exit(if longest > STUCK + 0.1 { 3 } else { 0 });
}
