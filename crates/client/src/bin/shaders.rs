//! How many shaders does a release cost every iPhone? What a phone has made once it knows by its text, also after the page has
//! changed. One that it doesn't know takes about 2 s, one after another: 31 of them were 60.8's loading screen, 43 s long.
//!
//!   shaders <folder with the release's .wshard> > tools/pages/before.shaders      with the code and the zones that are online
//!   shaders <folder with the release's .wshard> --against tools/pages/before.shaders [--lead='<why this release may cost that>']
//!   shaders <folder with the release's .wshard> --texts <a new folder>
//!
//! The list has a line for each shader as a phone's browser gets it, in low graphics: what draws its corners, what draws its
//! pixels, and its name. The engine's own come first, with those that only other machines make, so of these it says the most
//! there can be. Without `--against` it ends with 0, else with 1 if one is new: every iPhone waits for it, so the release's lead has
//! to say yes to that, and with the lead's sentence it ends with 0. If there is no such list, all are new. A zone that has a plainer
//! file for phones, `lean_<zone>.wshard`, counts by that one.
//! It needs neither a browser nor a card. `--texts` writes each text for a browser to try, in low and in high graphics: whole, and
//! what `gpu::parts` leaves of it for each of the two.

#[cfg(target_arch = "wasm32")]
fn main() {}

#[cfg(not(target_arch = "wasm32"))]
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let after = |option: &str| args.iter().position(|a| a == option).map(|i| args.get(i + 1).cloned().unwrap_or_default());
    let (against, texts) = (after("--against"), after("--texts"));
    let lead = args.iter().find_map(|a| a.strip_prefix("--lead="));
    if lead.is_some_and(|said| said.split_whitespace().count() < 3) {
        eprintln!("--lead wants the lead's sentence, why this release may cost that");
        std::process::exit(2);
    }
    let Some(folder) = args.first().filter(|a| !a.starts_with("--")) else {
        eprintln!("Usage: shaders <folder with .wshard> [--against <list> [--lead='<why>'] | --texts <new folder>]");
        std::process::exit(2);
    };
    if let Some(out) = texts {
        match native::write(folder, &out) {
            Ok(n) => println!("{n} texts in {out}"),
            Err(e) => {
                eprintln!("{e}");
                std::process::exit(2);
            }
        }
        return;
    }
    let known = against.map(|path| match std::fs::read_to_string(&path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            println!("{path} isn't there, so nobody knows what the phones have: all count as new.");
            Ok(String::new())
        }
        read => read.map_err(|e| format!("{path}: {e}")),
    });
    let said = known.transpose().and_then(|known| Ok((known, native::all(folder)?)));
    match said {
        Ok((None, all)) => all.iter().for_each(|s| println!("{s}")),
        Ok((Some(known), all)) => {
            let (text, any) = native::compare(&known, &all);
            println!("{text}");
            match lead {
                Some(said) if any => println!("BY THE LEAD'S WORD: \"{said}\""),
                _ if any => {
                    println!("NO: not without the lead's word, --lead='<why this release may cost that>'.");
                    std::process::exit(1);
                }
                _ => {}
            }
        }
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(2);
        }
    }
}

#[cfg(not(target_arch = "wasm32"))]
mod native {
    use client::needs::Shaders;
    use client::params::Params;
    use client::zone::{SKY, Zone};
    use gpu::parts::only_each;
    use gpu::wgsl::{self, Uses};
    use std::collections::{BTreeMap, HashSet};
    use std::fmt;

    /// Seconds that an iPhone 13 takes for one, measured on 30 December 2026: 1.7 to 2.0.
    const EACH: f64 = 1.9;
    /// So the engine's own are called, and no zone.
    const OURS: &str = "engine";
    /// What the name of a zone's plainer file begins with, as the page asks for it.
    const PLAINER: &str = "lean_";

    pub struct Shader {
        corners: u64,
        pixels: u64,
        zone: String,
        name: String,
    }

    impl fmt::Display for Shader {
        fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
            write!(f, "{:016x} {:016x} {} {}", self.corners, self.pixels, self.zone, self.name)
        }
    }

    /// What an iPhone in low graphics makes of a text, as `world_text` of the engine does it.
    fn on_a_phone(code: &str) -> String {
        let code = wgsl::without_sun(&wgsl::tight(&with_halves(code)));
        wgsl::for_graphics(&wgsl::with_one_mip(&wgsl::with_cheap_haze(&code)), true)
    }

    fn with_halves(code: &str) -> String {
        let [first, whole, half] = wgsl::HALVES;
        format!("{first}{}", code.replacen(whole, half, 1))
    }

    /// What draws its corners and what draws its pixels. A step has neither. Then both are the whole text.
    fn halves_of(code: &str) -> [String; 2] {
        let has = ["fn vs(", "fn fs("].iter().all(|f| code.contains(f));
        if has { only_each(code, [Some(&["vs"][..]), Some(&["fs"][..])]) } else { only_each(code, [None, None]) }
    }

    /// `cut`: phones get each half by itself, `Setup::parts`. Else any change of the text is another shader.
    fn shader(zone: &str, name: String, code: &str, cut: bool) -> Shader {
        let code = on_a_phone(code);
        let [corners, pixels] = if cut { halves_of(&code) } else { [code.clone(), code] };
        Shader { corners: wgsl::content_hash(&corners), pixels: wgsl::content_hash(&pixels), zone: zone.into(), name }
    }

    pub fn all(folder: &str) -> Result<Vec<Shader>, String> {
        Ok(texts(folder)?.into_iter().map(|(zone, name, code)| shader(&zone, name, &code, Params::default().parts)).collect())
    }

    /// Three files for each text: `<number>.whole.wgsl`, `.vs.wgsl` and `.fs.wgsl`. `list.txt` says of each number for which graphics
    /// it is, whose, and its name.
    pub fn write(folder: &str, out: &str) -> Result<usize, String> {
        let said = |e: std::io::Error| format!("{out}: {e}");
        std::fs::create_dir(out).map_err(said)?;
        let (mut list, mut seen) = (String::new(), HashSet::new());
        for (zone, name, code) in texts(folder)? {
            for (graphics, whole) in [("low", on_a_phone(&code)), ("high", wgsl::for_graphics(&with_halves(&code), false))] {
                if !seen.insert(wgsl::content_hash(&whole)) {
                    continue;
                }
                let n = seen.len();
                let [vs, fs] = halves_of(&whole);
                for (what, text) in [("whole", &whole), ("vs", &vs), ("fs", &fs)] {
                    std::fs::write(format!("{out}/{n}.{what}.wgsl"), text).map_err(said)?;
                }
                list += &format!("{n}\t{graphics}\t{zone}\t{name}\n");
            }
        }
        std::fs::write(format!("{out}/list.txt"), list).map_err(said)?;
        Ok(seen.len())
    }

    /// Zone, name and text of each, as they are before a card changes anything.
    fn texts(folder: &str) -> Result<Vec<(String, String, String)>, String> {
        let mut all: Vec<_> = wgsl::own().into_iter().map(|o| (OURS.to_string(), o.name, o.code)).collect();
        let files = std::fs::read_dir(folder).map_err(|e| format!("{folder}: {e}"))?;
        let mut files: Vec<_> = files.filter_map(|f| Some(f.ok()?.path())).filter(|p| p.extension().is_some_and(|e| e == "wshard")).collect();
        files.sort();
        let plainer: HashSet<_> = files.iter().filter_map(|p| Some(p.file_name()?.to_str()?.strip_prefix(PLAINER)?.to_string())).collect();
        files.retain(|p| !p.file_name().and_then(|n| n.to_str()).is_some_and(|n| plainer.contains(n)));
        if files.is_empty() {
            return Err(format!("{folder}: no .wshard there"));
        }
        for path in files {
            let zone = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
            let body = std::fs::read(&path).map_err(|e| format!("{zone}: {e}"))?;
            let (_, facts, codes) = Zone::open(Box::new(body), None).map_err(|e| format!("{zone}: {e}"))?;
            let uses = Uses { numbers: facts.textures.iter().any(|t| t[2] & 4 != 0), ..Uses::ALL };
            for (i, (code, job)) in codes.iter().zip(&facts.jobs).enumerate() {
                // A zone may ask for its ground's as well, and those that don't are painted there.
                if Shaders::GroundAndWater.has(&facts, i) {
                    let what = if job.kind == SKY { "sky".into() } else { surfaces(code) };
                    all.push((zone.clone(), what, uses.code(code)));
                }
            }
        }
        Ok(all)
    }

    /// Whose they are, so that a line says what was changed.
    fn surfaces(code: &str) -> String {
        let mut all: Vec<&str> = code.split("fn surface_").skip(1).filter_map(|s| s.split('(').next()).collect();
        all.sort();
        all.join("+")
    }

    /// What to say, and whether any is new.
    pub fn compare(known: &str, all: &[Shader]) -> (String, bool) {
        let pair = |line: &str| Some((line.get(..16)?.to_string(), line.get(17..33)?.to_string()));
        let known: HashSet<_> = known.lines().filter_map(pair).collect();
        let corners: HashSet<_> = known.iter().map(|p| &p.0).collect();
        let (mut seen, mut zones, mut ours, mut half) = (HashSet::new(), BTreeMap::<&str, Vec<&str>>::new(), Vec::new(), 0);
        for s in all {
            let is = (format!("{:016x}", s.corners), format!("{:016x}", s.pixels));
            if known.contains(&is) || !seen.insert(is.clone()) {
                continue;
            }
            half += (s.zone != OURS && corners.contains(&is.0)) as usize;
            if s.zone == OURS { ours.push(s.name.as_str()) } else { zones.entry(&s.zone).or_default().push(&s.name) }
        }
        let n: usize = zones.values().map(Vec::len).sum();
        let mut out = format!("This release costs every iPhone {n} new shaders of zones, about {:.0} s in all", n as f64 * EACH);
        if half > 0 {
            out += &format!("; of {half} it knows what draws the corners");
        }
        out += &format!(". Of the engine's own {} are new, at most.", ours.len());
        for (zone, names) in &zones {
            out += &format!("\n  {zone}: {}, {}", names.len(), names.join(", "));
        }
        for name in &ours {
            out += &format!("\n  {OURS}: {name}");
        }
        (out, n + ours.len() > 0)
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        fn some(zone: &str, corners: &str, pixels: &str) -> Shader {
            let code = format!("fn low() -> f32 {{ return {corners}; }}\nfn high() -> f32 {{ return {pixels}; }}\n@vertex fn vs() -> @builtin(position) vec4f {{ return vec4f(low()); }}\n@fragment fn fs() -> @location(0) vec4f {{ return vec4f(high()); }}");
            shader(zone, "rock".into(), &code, true)
        }

        #[test]
        fn only_what_a_phone_does_not_know_is_new() {
            let old = [some("wood", "1.0", "2.0"), some("shore", "1.0", "3.0"), some(OURS, "5.0", "6.0")];
            let list: String = old.iter().map(|s| format!("{s}\n")).collect();
            assert!(!compare(&list, &old).1);
            // Another zone with the same look is no new shader, and two with the same new one are one.
            assert!(!compare(&list, &[some("hill", "1.0", "2.0")]).1);
            let (said, any) = compare(&list, &[some("wood", "1.0", "4.0"), some("shore", "1.0", "4.0"), some("hill", "7.0", "4.0")]);
            assert!(any && said.contains("costs every iPhone 2 new shaders of zones, about 4 s"), "{said}");
            assert!(said.contains("of 1 it knows what draws the corners") && said.contains("wood: 1, rock") && !said.contains("shore"), "{said}");
            let (said, any) = compare(&list, &[some(OURS, "5.0", "7.0")]);
            assert!(any && said.contains("costs every iPhone 0 new") && said.contains("engine: rock"), "{said}");
        }

        /// Without `Setup::parts` a change anywhere in the text is a new shader.
        #[test]
        fn an_uncut_text_is_new_with_any_change() {
            let [old, now] = ["", "fn nobody() { }"].map(|more| shader("wood", "rock".into(), &format!("{more}@fragment fn fs() {{ }}"), false));
            assert!(compare(&format!("{old}"), &[now]).1);
            let [old, now] = ["", "fn nobody() { }"].map(|more| shader("wood", "rock".into(), &format!("{more}@fragment fn fs() {{ }}"), true));
            assert!(!compare(&format!("{old}"), &[now]).1);
        }

        #[test]
        fn a_step_counts_by_its_whole_text() {
            let step = |n: u32| shader(OURS, "step".into(), &format!("@compute @workgroup_size({n}) fn go() {{ }}"), true);
            assert!(step(1).corners == step(1).pixels && step(1).corners != step(2).corners);
        }
    }
}
