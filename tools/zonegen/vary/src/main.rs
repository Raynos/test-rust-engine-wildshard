//! Makes new zones from cooked ones, and proves that cooked zones share nothing.
//!
//!   vary make <in.wshard> <out.wshard> --variant 7 [--level 17]
//!   vary check <file.wshard>... [--one-in 1024]
//!   vary count <file.wshard>...         what each asks of the engine's tables
//!   vary heavy <in.wshard> <donor.wshard> <out.wshard> [--materials 136] [--shaders 8] [--lamps 550]
//!   vary alike <a.wshard> <b.wshard>    which parts of two zones are the same
//!
//! See ../README.md for what a variant changes and what it can't stand for.

mod check;
mod count;
mod heavy;
mod make;
mod pictures;
mod shaders;
mod solid;

pub type Fallible<T> = Result<T, String>;

/// The same number for the same input, always.
pub fn mix(a: u64, b: u64) -> u64 {
    let mut x = a ^ b.wrapping_mul(0x9e37_79b9_7f4a_7c15);
    x = (x ^ (x >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    x ^ (x >> 31)
}

/// A row of numbers drawn from a seed.
pub struct Rng(pub u64);
impl Rng {
    pub fn draw(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(1);
        mix(self.0, 0x5eed)
    }
    pub fn below(&mut self, n: u64) -> u64 {
        self.draw() % n
    }
    pub fn range(&mut self, a: f64, b: f64) -> f64 {
        a + (b - a) * (self.draw() >> 11) as f64 / (1u64 << 53) as f64
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if let Err(e) = run(&args) {
        eprintln!("vary: {e}");
        std::process::exit(1);
    }
}

fn run(args: &[String]) -> Fallible<()> {
    let mut plain = Vec::new();
    let (mut variant, mut level, mut one_in) = (None, 17, 1024);
    // The most that any real zone had on 22 December 2026: see `vary count`.
    let mut most = heavy::Most { materials: 136, shaders: 8, lamps: 550 };
    let mut list = args.iter();
    while let Some(arg) = list.next() {
        let mut value = || list.next().and_then(|v| v.parse::<u64>().ok()).ok_or("an option needs a number");
        match arg.as_str() {
            "--variant" => variant = Some(value()?),
            "--level" => level = value()? as i32,
            "--materials" => most.materials = value()? as usize,
            "--shaders" => most.shaders = value()? as usize,
            "--lamps" => most.lamps = value()? as usize,
            "--one-in" => one_in = value()?,
            other if other.starts_with("--") => return Err(format!("unknown option {other}")),
            other => plain.push(other.to_string()),
        }
    }
    match plain.first().map(String::as_str) {
        Some("make") => {
            let [_, from, to] = &plain[..] else {
                return Err("make <in> <out> --variant n".into());
            };
            let variant = variant.ok_or("which --variant?")?;
            let file = read(from)?;
            let name = std::path::Path::new(to).file_stem().and_then(|s| s.to_str()).ok_or("no name")?;
            let out = make::vary(&file, name, variant, level).map_err(|e| format!("{from}: {e}"))?;
            // Never a half-written file under the final name.
            let part = format!("{to}.part");
            std::fs::write(&part, &out).map_err(|e| e.to_string())?;
            std::fs::rename(&part, to).map_err(|e| e.to_string())?;
            println!("{name}: {:.2} MB, from {:.2} MB", out.len() as f64 / 1e6, file.len() as f64 / 1e6);
            Ok(())
        }
        Some("check") => check::check(&plain[1..], one_in),
        Some("heavy") => {
            let [_, from, donor, to] = &plain[..] else {
                return Err("heavy <in> <donor> <out>".into());
            };
            let out = heavy::heavy(&read(from)?, &read(donor)?, most)?;
            let part = format!("{to}.part");
            std::fs::write(&part, &out).map_err(|e| e.to_string())?;
            std::fs::rename(&part, to).map_err(|e| e.to_string())
        }
        Some("count") => count::count(&plain[1..]),
        Some("alike") if plain.len() == 3 => check::alike(&plain[1], &plain[2]),
        _ => Err("make, check, count, heavy or alike".into()),
    }
}

pub fn read(path: &str) -> Fallible<Vec<u8>> {
    std::fs::read(path).map_err(|e| format!("{path}: {e}"))
}
