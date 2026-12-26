//! numbers LARGE.wshard FINISHED.wshard... : whether the models of finished zone files have the numbers of the large file.
fn main() {
    let files: Vec<String> = std::env::args().skip(1).collect();
    let large = std::fs::read(&files[0]).unwrap();
    let large = format::Shard::parse(&large).unwrap();
    let a: Vec<[f32; 4]> = large.tables.models.iter().map(|m| m.sphere).collect();
    println!("{}: {} models", files[0], a.len());
    for f in &files[1..] {
        let (_, facts, _) = client::zone::Zone::open(Box::new(std::fs::read(f).unwrap()), None).unwrap();
        let near = |x: [f32; 4], y: [f32; 4]| x.iter().zip(y).all(|(p, q)| (p - q).abs() < 0.05);
        let same = a.iter().zip(&facts.models).filter(|(x, y)| near(**x, y.sphere)).count();
        println!("{f}: {} models, {same} the same under the same number", facts.models.len());
        for i in 495..545.min(a.len()) {
            let to: Vec<usize> = (0..facts.models.len()).filter(|&j| near(a[i], facts.models[j].sphere)).take(4).collect();
            if to != [i] { println!("  {i} {:?} is {to:?}", a[i]); }
        }
    }
}
