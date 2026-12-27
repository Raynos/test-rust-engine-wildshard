//! `looks <file.wshard> ...`: a zone's own shaders, and which materials wear them.

#[cfg(not(target_arch = "wasm32"))]
fn main() {
    for path in std::env::args().skip(1) {
        let body = std::fs::read(&path).expect("a file");
        let (_, facts, codes) = client::zone::Zone::open(Box::new(body), None).expect("a zone");
        println!("{path}");
        for (j, (job, code)) in facts.jobs.iter().zip(&codes).enumerate() {
            let name = |k: usize| {
                let from = code.split(&format!("case {k}u: {{ s = surface_")).nth(1)?;
                from.split('(').next()
            };
            println!("  job {j}, kind {}, {} KB", job.kind, code.len() / 1000);
            for k in 0..8 {
                let of = |l: &&client::zone::Look| l.job == j as u32 && l.bits & 7 == k as u32;
                let n = facts.looks.iter().filter(of).count();
                if let Some(name) = name(k) {
                    println!("    {k} {name}: {n} materials");
                }
            }
        }
    }
}
#[cfg(target_arch = "wasm32")]
fn main() {}
