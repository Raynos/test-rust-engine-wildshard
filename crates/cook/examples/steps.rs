//! What the shaders of these packs cost by `cook::steps`, against what the packs say, and what of it would be refused.
fn main() {
    let mut most: [(u64, String); 9] = Default::default();
    let mut bad = 0;
    for name in std::env::args().skip(1) {
        let bytes = std::fs::read(&name).expect("a pack");
        let json = match cook::wspack::Pack::read(&bytes) {
            Ok(p) => p.json,
            Err(e) => {
                println!("{name}: {e}");
                bad += 1;
                continue;
            }
        };
        let zone = &json.zone.slug;
        let mut all: Vec<([u64; 9], String)> = Vec::new();
        for s in &json.shaders {
            // The numbers of all, too, that are over a limit: to set it by them.
            if let Err(e) = cook::steps::may_cost(&s.name, &s.wgsl) {
                println!("REFUSED {zone} {}: {e}", s.name);
                bad += 1;
            }
            let Ok(c) = cook::steps::of_zone(&s.name, &s.wgsl) else { continue };
            let low = cook::steps::of_graphics(&[&s.name[..]], &s.wgsl).map_or(0, |[_, low]| low[0].pixel.reads);
            let numbers = [c.pixel.steps, c.pixel.reads, low, c.corner.steps, c.corner.reads, c.haze.steps, c.haze.reads, s.wgsl.len() as u64, s.nodes.into()];
            all.push((numbers, s.name.clone()));
        }
        all.sort_by_key(|a| std::cmp::Reverse(a.0));
        for ([steps, reads, low, corner, _, haze, _, _, nodes], name) in all.iter().take(4) {
            println!("{zone} {name}: {steps} steps, {reads} reads, {low} in low graphics, corner {corner}, haze {haze}; the pack says {nodes} steps");
        }
        for (numbers, name) in &all {
            for (m, v) in most.iter_mut().zip(numbers) {
                if *v > m.0 {
                    *m = (*v, format!("{zone} {name}"));
                }
            }
        }
        let sum: u64 = all.iter().map(|a| a.0[0]).sum();
        println!("{zone}: {} shaders, {sum} steps together", all.len());
    }
    let whats = ["steps of a pixel", "reads of a pixel", "reads of a pixel in low graphics", "steps of a corner", "reads of a corner", "steps of a haze", "reads of a haze", "bytes of text", "the pack's own steps"];
    for (what, m) in whats.iter().zip(&most) {
        println!("MOST {what}: {} in {}", m.0, m.1);
    }
    println!("{bad} refused");
}
