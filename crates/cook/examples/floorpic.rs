//! A picture of zones' floors as the card reads it, and its glow in grey beside it:
//!   cargo run --release -p cook --example floorpic -- <file.floor> <out.ppm>
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let file = std::fs::read(&a[1]).expect("file");
    let floor = format::coder::floor::read(&file).expect("a floor");
    println!("{:#?}", floor.rows);
    let [w, h] = format::coder::floor::SIZE;
    let mut out = vec![0u8; w * 2 * h * 3];
    for (b, block) in floor.blocks[..w * h].as_chunks::<16>().0.iter().enumerate() {
        let (x0, y0) = (b % (w / 4) * 4, b / (w / 4) * 4);
        astc_decode::astc_decode_block(block, astc_decode::Footprint::new(4, 4), |x, y, c| {
            let at = ((y0 + y as usize) * w * 2 + x0 + x as usize) * 3;
            out[at..at + 3].copy_from_slice(&c[..3]);
            out[at + w * 3..at + w * 3 + 3].copy_from_slice(&[c[3]; 3]);
        });
    }
    let mut ppm = format!("P6 {} {h} 255\n", w * 2).into_bytes();
    ppm.extend(out);
    std::fs::write(&a[2], ppm).expect("write");
}
