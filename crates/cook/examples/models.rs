//! models <zone file> <out.json> [--shots <of each list>] [--cleared <so many>] [--break <one in so many>] [--all]
//!     [--check <so many>] [--at "<x,y,z> <x,y,z> ..."]
//!
//! Every thing of a zone, scored, worst first, and whether the zone may go out like that. `--shots` and `--cleared`
//! make pictures: of the worst, and of what was red only at the first look. `--break` leaves out clusters, to see that
//! it's noticed. `--all` gives everything the fine second look, to see that nothing is missed without it, and
//! `--check` gives it to so many that are well at the first look. `--at` scores only what has its middle there.
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let file = std::fs::read(&a[0]).expect("the zone file");
    // A file as it is online holds its pages in another form.
    let mut zone = cook::sheet::Zone::read(&file)
        .or_else(|_| cook::sheet::Zone::read(&cook::back::back(&file)?))
        .expect("a zone file");
    if let Some(i) = a.iter().position(|v| v == "--break") {
        zone.break_one_in = a[i + 1].parse().expect("a number");
    }
    zone.all = a.iter().any(|v| v == "--all");
    if let Some(i) = a.iter().position(|v| v == "--at") {
        let number = |v: &str| v.parse::<f32>().expect("metres");
        let place = |p: &str| <[f32; 3]>::try_from(p.split(',').map(number).collect::<Vec<_>>()).expect("x,y,z");
        zone.at = a[i + 1].split(' ').map(|p| place(p).into()).collect();
    }
    let start = std::time::Instant::now();
    let number =
        |name: &str| a.iter().position(|v| v == name).map_or(0, |i| a[i + 1].parse::<usize>().expect("a number"));
    zone.check = number("--check");
    let (rows, shots, checked) = cook::sheet::sheet(&zone, number("--shots"), number("--cleared"));
    for s in shots {
        // Upside up, the source on the left.
        let mut out = format!("P6 {} {} 255\n", s.size[0] * 2 + 4, s.size[1]).into_bytes();
        for line in (0..s.size[1]).rev().map(|y| y * s.size[0]..(y + 1) * s.size[0]) {
            out.extend(s.source[line.clone()].as_flattened());
            out.extend([255; 12]);
            out.extend(s.drawn[line].as_flattened());
        }
        let name = match s.cleared {
            Some(look) => format!("{}-cleared.{:05}-{look}.ppm", a[1], s.row),
            None => format!("{}.{:05}.ppm", a[1], s.row),
        };
        std::fs::write(name, out).unwrap();
    }
    std::fs::write(&a[1], serde_json::to_vec(&rows).unwrap()).unwrap();
    use cook::sheet::{List, RED};
    println!("{}: {} things in {:.0} s", a[0], rows.len(), start.elapsed().as_secs_f32());
    for list in [List::Things, List::Crowns, List::Land, List::Water] {
        let of: Vec<_> = rows.iter().filter(|r| r.list == list).collect();
        let kinds = |red: f32| {
            of.iter().filter(|r| r.worst.score > red).map(|r| r.like).collect::<std::collections::HashSet<_>>().len()
        };
        let red = of.iter().filter(|r| r.worst.score > RED).count();
        println!("{list:?}: {} looked at, of {} kinds; red {red}, of {} kinds", of.len(), kinds(-1.0), kinds(RED));
        let mut seen = std::collections::HashSet::new();
        for r in of.iter().filter(|r| seen.insert(r.like)).take(25) {
            let w = &r.worst;
            println!(
                "  {:5.1} m{} x{} at {:.1?}, {:.1} long, from {:.0} m: lost {:.0}%, added {:.0}%, loose {}, \
                 gap {:.0} by {:.1} px, colour {:.0}, step {}",
                w.score,
                r.model,
                r.count,
                r.at,
                r.longest,
                w.distance,
                w.lost * 100.0,
                w.added * 100.0,
                w.loose,
                w.gap,
                w.width,
                w.color,
                w.tier
            );
        }
    }
    if checked[0] > 0 {
        println!("CHECKED {} that were well at the first look: {} red after all", checked[0], checked[1]);
    }
    let (good, red) = cook::sheet::verdict(&rows);
    println!("{}: {} red things and crowns", if good { "GOOD" } else { "NOT GOOD" }, red.len());
    for (from, r) in &red {
        println!("  red from {from:.0} m: m{} x{} at {:.1?}, {:.0} points", r.model, r.count, r.at, r.worst.score);
    }
}
