//! `tops FILE.wshard...`: does every batch, from everywhere, count as at least as far off as the last group of each model it
//! places? If not, the batch would wait for it for ever, and all its copies with it. And is every batch there
//! as long as the card shows a copy in it, which it ends by its foot? Exits with 1 if one does.
//! `--lose N`: loses the box of every Nth batch, which has to be found. `--barefoot`: forgets how far feet lie outside; found
//! in zones where some do.
use std::process::ExitCode;
use stream::costs::Costs;
use stream::nearest::Stands;
use stream::pos::{V3, box_dist};
use stream::real::{RealZone, each_segment};

fn main() -> ExitCode {
    let mut args: Vec<String> = std::env::args().skip(1).collect();
    let mut lose = 0;
    if let Some(i) = args.iter().position(|a| a == "--lose") {
        lose = args.get(i + 1).and_then(|n| n.parse().ok()).expect("--lose N");
        args.drain(i..i + 2);
    }
    let shod = args.iter().position(|a| a == "--barefoot").map(|i| args.remove(i)).is_none();
    let mut good = true;
    let reach = stream::Config::laptop().reach();
    for path in &args {
        let file = std::fs::read(path).expect("a file");
        let mut words = vec![0u32; file.len().div_ceil(4)];
        bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..file.len()].copy_from_slice(&file);
        let shard = format::Shard::parse(&bytemuck::cast_slice::<u32, u8>(&words)[..file.len()]).expect("a good shard");
        let (mut costs, zone) = (Costs::of(&shard).expect("costs"), RealZone::read(&file).expect("links"));
        if !shod {
            costs.groups.iter_mut().filter(|k| k.clumps > 0).for_each(|k| k.fill = 0);
        }
        let mut stands = Stands::of(&shard, &costs, &|_, _| None);
        if lose > 0 {
            (0..costs.groups.len()).step_by(lose).for_each(|k| stands.lose(k));
        }
        // Each batch with its box, the tops above it with theirs, and the clumps in it that show each.
        let mut hang = Vec::new();
        for (g, k) in (0..).zip(&costs.groups).filter(|(_, k)| k.clumps > 0) {
            for top in zone.ups(g).iter().filter(|u| costs.is_model(u.group)) {
                hang.push((g, top.group, top.bounds(), k.first_clump as usize..k.first_clump as usize + usize::from(k.clumps)));
            }
        }
        let own = |g: u32| {
            let up = &zone.ups(g)[0];
            zone.kids(up.group).iter().find(|k| k.group == g).expect("a batch among the finer groups of its coarser one").bounds()
        };
        let mut feet: Vec<(u32, V3, f32)> = Vec::new();
        each_segment(&shard, |s, raw| {
            for (page, number) in raw.as_chunks::<{ format::PAGE_SIZE }>().0.iter().zip(s.first_page..) {
                let e = shard.tables.pages.get(number).expect("a page");
                if e.kind == format::page_kind::INSTANCES && costs.groups[e.first_group as usize].clumps > 0 {
                    let (runs, placed) = format::Page::parse_instances(page).expect("copies");
                    // What something carries isn't where the file says, and goes by its box.
                    let k = &costs.groups[e.first_group as usize];
                    let rides = costs.clumps[k.first_clump as usize..][..usize::from(k.clumps)].iter().any(|c| c.rides > 0);
                    for r in runs.iter().filter(|_| !rides) {
                        feet.extend(placed[usize::from(r.first)..][..usize::from(r.count)].iter().map(|i| (e.first_group, i.pos, r.gone_at)));
                    }
                }
            }
            Ok(())
        })
        .expect("pages");
        let boxes: Vec<_> = hang.iter().map(|h| own(h.0)).collect();
        let mut seed = 0x9E37_79B9u32;
        let mut roll = |a: f32, b: f32| {
            seed ^= seed << 13;
            seed ^= seed >> 17;
            seed ^= seed << 5;
            a + (b - a) * (seed as f32 / u32::MAX as f32)
        };
        let world = zone.info.bounds;
        let (mut looked, mut wrong, mut worst, mut nearer) = (0u64, 0u64, 0.0f32, 0u64);
        for i in 0..400 {
            // Half of them anywhere, half beside a batch, where the two are nearly the same.
            let at: V3 = if i % 2 == 0 || boxes.is_empty() {
                std::array::from_fn(|k| roll(world[k] - 40.0, world[k + 3] + 40.0))
            } else {
                let b = boxes[roll(0.0, boxes.len() as f32 - 1.0) as usize];
                std::array::from_fn(|k| roll(b[k] - 3.0, b[k + 3] + 3.0))
            };
            let mut said = (u32::MAX, 0.0);
            for &(batch, foot, gone_at) in &feet {
                if said.0 != batch {
                    said = (batch, stands.away(&costs, batch, at, 0.0, reach).until);
                }
                let d = if gone_at > 0.0 { stream::pos::len(stream::pos::sub(foot, at)) - gone_at } else { f32::NEG_INFINITY };
                if said.1 > d + 1.0e-3 {
                    if wrong == 0 {
                        println!("{path}: at {at:?} batch {batch} says that nothing of it shows for {} m more, and a copy does in {d}", said.1);
                    }
                    wrong += 1;
                    worst = worst.max(said.1 - d);
                }
            }
            for ((batch, top, bx, clumps), own) in hang.iter().zip(&boxes) {
                let last = stands.away(&costs, *top, at, 0.0, reach);
                let d = box_dist(at, bx).max(last.near);
                looked += 1;
                nearer += u64::from(d > box_dist(at, bx) + 1.0 || last.until > 0.0);
                let clump = |c: &stream::costs::Clump| if c.rides > 0 { f32::MAX } else { (stream::pos::len(stream::pos::sub(c.at, at)) - c.radius).max(0.0) };
                // The model's finer groups hang from it too, and are never nearer than the box round all copies.
                let finer = costs.clumps[clumps.clone()].iter().map(clump).fold(f32::MAX, f32::min).max(box_dist(at, bx));
                let least = box_dist(at, own).min(finer);
                let end = |c: &stream::costs::Clump| if c.rides > 0 || c.gone_at <= 0.0 { f32::NEG_INFINITY } else { stream::pos::len(stream::pos::sub(c.at, at)) - c.radius - c.gone_at };
                let ends = costs.clumps[clumps.clone()].iter().map(end).fold(stands.away(&costs, *batch, at, 0.0, reach).until, f32::min);
                let (d, least) = if last.until > ends { (last.until, ends) } else { (d, least) };
                if d > least + 1.0e-3 {
                    if wrong == 0 {
                        println!("{path}: at {at:?} batch {batch} is {least} m off, and group {top}, which it waits for, {d}");
                    }
                    wrong += 1;
                    worst = worst.max(d - least);
                }
            }
        }
        println!("{path}: {} feet; {} batches under {} last groups, {looked} looks, {:.0} % of them now count as farther off than by the box; {wrong} wrong, by {worst} m at most", feet.len(), hang.iter().map(|h| h.0).collect::<std::collections::BTreeSet<_>>().len(), hang.iter().map(|h| h.1).collect::<std::collections::BTreeSet<_>>().len(), nearer as f64 * 100.0 / looked.max(1) as f64);
        good &= wrong == 0;
    }
    if good { ExitCode::SUCCESS } else { ExitCode::FAILURE }
}
