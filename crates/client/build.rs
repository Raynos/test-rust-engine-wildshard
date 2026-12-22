//! A fingerprint of the code that works out a zone's tables, so that tables made by other code are
//! never taken for ours. See `src/links.rs`.

use std::path::Path;

fn main() {
    let mut files = Vec::new();
    for dir in ["../stream/src", "../format/src"] {
        println!("cargo:rerun-if-changed={dir}");
        let all = std::fs::read_dir(dir).expect("the crate beside this one");
        files.extend(all.map(|f| f.expect("a file").path()));
    }
    files.push(Path::new("src/links.rs").into());
    println!("cargo:rerun-if-changed=src/links.rs");
    files.retain(|f| f.extension().is_some_and(|e| e == "rs"));
    files.sort();
    let mut print = 0xcbf2_9ce4_8422_2325u64; // FNV-1a
    for f in &files {
        for b in std::fs::read(f).expect("a source file") {
            print = (print ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3);
        }
    }
    println!("cargo:rustc-env=TABLES_MADE_BY={print}");
}
