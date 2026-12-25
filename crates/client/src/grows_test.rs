//! What a page keeps for each kind of zone that was ever open, however far away it is now. All of it together has to
//! be next to nothing, since a world may have any number of kinds. Prints how much it is with 10, 100 and 1,000:
//! `SHARDS="a.wshard b.wshard" cargo test -p client grows -- --nocapture`.

use crate::brief::Brief;
use crate::layout::Place;
use crate::order::Line;
use crate::pieces::Pieces;
use crate::front::Start;
use crate::zone::{Facts, Zone};
use format::world::FarRecord;

const CELL: f32 = gpu::rows::CELL_METRES;

fn bytes(facts: &Facts) -> usize {
    let mut all = size_of::<Facts>();
    facts.pack(&mut |part| all += part.len());
    all
}

#[test]
fn nothing_grows_much_with_the_kinds() {
    let files = std::env::var("SHARDS").unwrap_or_default();
    let files: Vec<&str> = files.split_whitespace().collect();
    if files.is_empty() {
        return;
    }
    let mut sums = [0; 5];
    for name in &files {
        let tables = std::fs::read(name.replace(".wshard", ".tables")).ok();
        let file = std::fs::read(name).unwrap();
        let start = Start::read(&file).unwrap();
        let mut line = Line::new(1);
        let list = Pieces::of(&start).unwrap().list;
        let here = vec![true; list.len()];
        line.add(0, list, &here, vec![[0.0; 3]]);
        sums[2] += line.weight(0);
        line.fold([9.0 * CELL, 0.0, 0.0], 99.0);
        assert!(line.is_folded(0));
        sums[3] += line.weight(0);
        let (_, mut facts, codes) = Zone::open(Box::new(file), tables.as_deref()).unwrap();
        sums[0] += bytes(&facts) + codes.iter().map(String::len).sum::<usize>();
        // Its lists of jobs, draws and lights, which stay beside the facts.
        let small = facts.jobs.len() * 8 + facts.looks.len() * 4 + facts.spaces.len() * 128;
        facts.rest(false);
        sums[1] += bytes(&facts) + small;
        let texts = ["carries", "water", "winds", "loose"];
        let text = |end| std::fs::metadata(name.replace("wshard", end)).map_or(0, |m| m.len());
        sums[4] += texts.map(text).iter().sum::<u64>() as usize;
    }
    let [awake, asleep, open, folded, texts] = sums.map(|s| s / files.len());
    let rows = [
        ("facts and shader text, awake (before: all of them)", awake),
        ("first loader: lists of pieces (before: all of them)", open),
        ("facts, asleep", asleep),
        ("first loader: lists of pieces, folded", folded),
        ("list of kinds, in the page and in the streamer", 2 * size_of::<Brief>()),
        ("far shape from the world's file", size_of::<FarRecord>()),
        ("a place in the world", size_of::<Place>()),
        ("on foot: carries, water, wind, loose things, as text", texts),
    ];
    println!("{:55} {:>9} {:>9} {:>9} {:>9}", "KB", "a kind", "10", "100", "1,000");
    for (what, each) in rows {
        let kb = |n: usize| format!("{:.1}", (n * each) as f64 / 1e3);
        println!("{what:55} {:>9} {:>9} {:>9} {:>9}", kb(1), kb(10), kb(100), kb(1_000));
    }
    assert!(asleep < 10_000 && folded < 2_000, "{asleep} {folded}");
}
