//! Fingerprints of the code that works out a zone's tables, and what a page knows of all kinds, so that
//! files made by other code are never taken for ours. See `src/links.rs` and `src/brief.rs`.

/// Whatever decides what stands in the tables, and nothing else: each change here makes every
/// player fetch all tables again. The `tables` program stops when they come out different although
/// none of these has changed. Then a file is missing here.
const MADE_BY: [&str; 17] = [
    "src/links.rs",
    "../stream/src/costs.rs",
    "../stream/src/meta.rs",
    "../stream/src/pos.rs",
    "../stream/src/real.rs",
    "../stream/src/runs.rs",
    "../format/src/check.rs",
    "../format/src/codec.rs",
    "../format/src/field.rs",
    "../format/src/group.rs",
    "../format/src/lib.rs",
    "../format/src/lod.rs",
    "../format/src/point.rs",
    "../format/src/read.rs",
    "../format/src/types.rs",
    "../format/src/zone.rs",
    "../format/src/zone/today.rs",
];

/// The files with the first number make the same tables as those with the second, byte for byte, so they go by
/// the second. `tables check` proved it with the ten zones of the world. Any further change ends this by itself.
const SAME: [u64; 2] = [15081129574189601660, 2539193674996695113];

/// The same for `name.kinds`, together with all of the above.
const KINDS_BY: [&str; 6] = [
    "src/brief.rs",
    "src/front.rs",
    "src/maps.rs",
    "src/needs.rs",
    "src/zone.rs",
    "../stream/src/seats.rs",
];

/// As `SAME`, for `name.kinds`.
const SAME_KINDS: [u64; 2] = [17757894285029634107, 10197082872351401648];

/// The server where people see each other. None by default: then a page looks for others only on the computer that it
/// comes from, and the page online looks for nobody. PEOPLE_SERVER=wss://<name>/live builds a page that does.
fn server() -> String {
    println!("cargo:rerun-if-env-changed=PEOPLE_SERVER");
    let server = std::env::var("PEOPLE_SERVER").unwrap_or_default();
    let is_here = |s: &str| s.starts_with("127.0.0.1:") || s.starts_with("localhost:");
    let is_safe = server.starts_with("wss://") || server.strip_prefix("ws://").is_some_and(is_here);
    let is_plain = server.bytes().all(|b| b.is_ascii_graphic() && b != b'"');
    assert!(
        server.is_empty() || is_safe && is_plain,
        "PEOPLE_SERVER is wss://<name>/live, and not {server}"
    );
    server
}

fn main() {
    println!("cargo:rustc-env=PEOPLE_SERVER={}", server());
    let made = print(0xcbf2_9ce4_8422_2325, &MADE_BY);
    let tables = if made == SAME[0] { SAME[1] } else { made };
    println!("cargo:rustc-env=TABLES_MADE_BY={tables}");
    let made = print(tables, &KINDS_BY);
    let kinds = if made == SAME_KINDS[0] { SAME_KINDS[1] } else { made };
    println!("cargo:rustc-env=KINDS_MADE_BY={kinds}");
}

/// FNV-1a.
fn print(mut print: u64, files: &[&str]) -> u64 {
    for file in files {
        println!("cargo:rerun-if-changed={file}");
        for b in std::fs::read(file).expect("a source file") {
            print = (print ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3);
        }
    }
    print
}
