//! Makes a zone worse to walk in, on purpose: a check that never turns red is worth nothing.
//! `cargo run --release -p physics --example spoil -- zone.wshard spoiled.wshard 40` leaves out what is solid on
//! every 40th page of the land, so there are holes in the ground. The new file has only what is solid, which is all
//! that the other examples here read.

use format::solid::{LAND, SolidHead, SolidPage};

#[allow(dead_code, reason = "each example uses its own part")]
mod zone;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [from, to, each] = &args[..] else { panic!("zone.wshard spoiled.wshard each") };
    let each: usize = each.parse().expect("a number");
    let file = zone::Zone::open(from);
    let mut tables = file.tables().to_vec();
    let (mut raw, mut land, mut gone) = (vec![], 0, 0);
    for (i, stored) in file.pages.iter().enumerate() {
        let at = size_of::<SolidHead>() + i * size_of::<SolidPage>();
        let bytes = &mut tables[at..at + size_of::<SolidPage>()];
        let mut page: SolidPage = bytemuck::pod_read_unaligned(bytes);
        page.offset = raw.len() as u32;
        if page.kind == LAND {
            land += 1;
            if land % each == 0 {
                // Nobody comes near a box so far down, so what is on the page is never asked for.
                (page.min[1], page.max[1]) = (-9000.0, -8999.0);
                gone += 1;
            }
        }
        bytes.copy_from_slice(bytemuck::bytes_of(&page));
        raw.extend_from_slice(stored);
    }
    let mut out = b"WSSOLID1".to_vec();
    out.extend((tables.len() as u64).to_le_bytes());
    out.extend(tables);
    out.extend(raw);
    std::fs::write(to, out).expect("the new file");
    println!("{gone} of {land} pages of land left out");
}
