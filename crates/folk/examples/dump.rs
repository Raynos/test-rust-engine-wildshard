//! dump FILE OUT: lists' corners as plain numbers, for a check against what was packed.
use std::io::Write;
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let file = std::fs::read(&a[1]).unwrap();
    let t = std::time::Instant::now();
    let (folk, body, picture) = folk::Folk::read(&file).unwrap();
    println!(
        "read in {:?}: {} people, {} corners, {} indexes, {} moments, picture {:?}",
        t.elapsed(),
        folk.people.len(),
        body.corners.len() / 32,
        body.indexes.len(),
        body.moments.len() / 12 / folk.bones,
        picture
    );
    let mut out = std::io::BufWriter::new(std::fs::File::create(&a[2]).unwrap());
    let mut w = |v: u32| out.write_all(&v.to_le_bytes()).unwrap();
    w(folk.figures.len() as u32);
    w(body.corners.len() as u32);
    w(body.indexes.len() as u32);
    w(body.moments.len() as u32);
    folk.low.to_array().iter().for_each(|v| w(v.to_bits()));
    for f in &folk.figures {
        for l in f.levels {
            w(l.base);
            w(l.first);
            w(l.many);
        }
    }
    body.moments.iter().for_each(|v| w(v.to_bits()));
    out.write_all(&body.corners).unwrap();
    for v in &body.indexes {
        out.write_all(&v.to_le_bytes()).unwrap();
    }
}
