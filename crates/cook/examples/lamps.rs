//! `lamps FILE.wshard...`: how many lamps each zone has, how many of them move, and how many reach a place where
//! somebody could stand. For the numbers in docs/format.md, "Lamps".
use format::Light;
use format::zone::ZoneFile;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    for path in std::env::args().skip(1) {
        let file = std::fs::read(&path)?;
        let zone = ZoneFile::read(&file)?;
        let things = zone.things()?;
        let l: &[Light] = &things.lights;
        let still: Vec<_> = l.iter().filter(|l| l.mover < 0).collect();
        // How many lamps reach the same metre of air: asked at every lamp's own place.
        let most = still.iter().map(|a| still.iter().filter(|b| (0..3).map(|k| (a.pos[k] - b.pos[k]).powi(2)).sum::<f32>().sqrt() < b.range).count()).max();
        let mut spaces: Vec<u32> = l.iter().map(|l| l.space).collect();
        spaces.sort_unstable();
        spaces.dedup();
        println!("{path}: {} lamps, {} past number 255, {} on movers, {} live, {} spaces, at most {} reach one lamp's place", l.len(), l.len().saturating_sub(255), l.len() - still.len(), l.iter().filter(|l| l.live >= 0).count(), spaces.len(), most.unwrap_or(0));
        // Where those stand that a renderer with one byte a lamp would leave dark, the fullest squares of 32 m first.
        let mut squares = std::collections::BTreeMap::<[i32; 3], (usize, usize)>::new();
        for (i, q) in l.iter().enumerate().skip(255) {
            squares.entry(q.pos.map(|v| (v / 32.0).floor() as i32)).or_insert((0, i)).0 += 1;
        }
        let mut squares: Vec<_> = squares.into_iter().collect();
        squares.sort_by_key(|s| std::cmp::Reverse(s.1.0));
        for (_, (n, first)) in squares.into_iter().take(6) {
            let q = &l[first];
            println!("    {n} together, the first number {} at {:.1?}, range {:.1}, colour {:.1?}", first + 1, q.pos, q.range, q.color);
        }
    }
    Ok(())
}
