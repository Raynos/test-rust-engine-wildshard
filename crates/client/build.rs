//! A fingerprint of the code that works out a zone's tables, so that tables made by other code are
//! never taken for ours. See `src/links.rs`.

/// Whatever decides what stands in the tables, and nothing else: each change here makes every
/// player fetch all tables again. The `tables` program stops when they come out different although
/// none of these has changed. Then a file is missing here.
const MADE_BY: [&str; 13] = [
    "src/links.rs",
    "../stream/src/costs.rs",
    "../stream/src/meta.rs",
    "../stream/src/pos.rs",
    "../stream/src/real.rs",
    "../format/src/check.rs",
    "../format/src/codec.rs",
    "../format/src/field.rs",
    "../format/src/lib.rs",
    "../format/src/lod.rs",
    "../format/src/point.rs",
    "../format/src/read.rs",
    "../format/src/types.rs",
];

fn main() {
    let mut print = 0xcbf2_9ce4_8422_2325u64; // FNV-1a
    for file in MADE_BY {
        println!("cargo:rerun-if-changed={file}");
        for b in std::fs::read(file).expect("a source file") {
            print = (print ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3);
        }
    }
    println!("cargo:rustc-env=TABLES_MADE_BY={print}");
}
