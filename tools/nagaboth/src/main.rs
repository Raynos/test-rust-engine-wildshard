//! nagaboth FOLDER|FILE.wshard...: every shader of these zones as the engine hands it to the browser, and the engine's own,
//! through the two versions of naga that Firefox (30.0.0 in 162) and the Mac app (31.0.1) read them with. As wgpu does it for a
//! pipeline: read, check, work out the constants, check again, write it for Metal. Ends with 1 if one is refused. First it tries
//! a small text that both must refuse, or it would be blind. DUMP=folder writes the texts there.
//! Built with `cargo build --release` in this folder.
use gpu::wgsl::{self, Uses};

macro_rules! with {
    ($name:ident, $naga:ident) => {
        fn $name(code: &str, given: &[(&str, f64)]) -> Result<(), String> {
            use $naga::back::{PipelineConstants, msl, pipeline_constants::process_overrides};
            use $naga::valid::{Capabilities, ValidationFlags, Validator};
            let module = $naga::front::wgsl::parse_str(code).map_err(|e| format!("read: {}", e.emit_to_string(code)))?;
            let mut v = Validator::new(ValidationFlags::all(), Capabilities::all());
            let info = v.validate(&module).map_err(|e| format!("check: {}", e.emit_to_string(code)))?;
            let given: PipelineConstants = given.iter().map(|&(k, v)| (k.to_string(), v)).collect();
            for e in &module.entry_points {
                let at = Some((e.stage, e.name.as_str()));
                let (m, i) = process_overrides(&module, &info, at, &given).map_err(|x| format!("{} overrides: {x:?}", e.name))?;
                let options = msl::Options { fake_missing_bindings: true, lang_version: (2, 4), ..Default::default() };
                let pipe = msl::PipelineOptions { entry_point: Some((e.stage, e.name.clone())), ..Default::default() };
                msl::write_string(&m, &i, &options, &pipe).map_err(|x| format!("{} metal: {x:?}", e.name))?;
            }
            Ok(())
        }
    };
}
with!(in30, naga30);
with!(in31, naga31);

/// A correct shader that naga refuses because of the constant beside it.
const FAULT: &str = "override on: bool = true;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let w = vec2f(0.94, 0.342);
  return vec4f(vec2f(w.y, w.x) * p.xy, select(0.0, 1.0, on), 1.0);
}";

fn main() {
    for said in [in30(FAULT, &[]), in31(FAULT, &[])] {
        assert!(said.is_err_and(|e| e.contains("ExpressionAlreadyInScope")), "the text that must be refused wasn't");
    }
    let mut files = Vec::new();
    for a in std::env::args().skip(1) {
        if std::path::Path::new(&a).is_dir() {
            let all = std::fs::read_dir(&a).unwrap().map(|f| f.unwrap().path().to_string_lossy().into_owned());
            files.extend(all.filter(|f| f.ends_with(".wshard")));
        } else {
            files.push(a);
        }
    }
    files.sort();
    assert!(!files.is_empty(), "no .wshard there");
    let (mut all, mut heaves, mut bad) = (0, 0, [0, 0]);
    let mut look = |name: &str, what: String, code: &str, given: &[(&str, f64)]| {
        all += 1;
        for (n, (version, said)) in [("30.0.0", in30(code, given)), ("31.0.1", in31(code, given))].into_iter().enumerate() {
            if let Err(e) = said {
                bad[n] += 1;
                println!("REFUSED by naga {version}: {name} {what}: {}", e.chars().take(400).collect::<String>());
            }
        }
    };
    for wgsl::Own { name, code, given } in wgsl::own() {
        if let Ok(to) = std::env::var("DUMP") {
            std::fs::write(format!("{to}/engine-{}.wgsl", name.replace(|c: char| !c.is_alphanumeric(), "-")), &code).unwrap();
        }
        look("engine", name, &code, given);
    }
    for path in &files {
        let name = path.rsplit('/').next().unwrap();
        let (_, facts, codes) = client::zone::Zone::open(Box::new(std::fs::read(path).unwrap()), None).unwrap();
        let uses = Uses { numbers: facts.textures.iter().any(|t| t[2] & 4 != 0) };
        for (i, (code, job)) in codes.iter().zip(&facts.jobs).enumerate() {
            let code = &uses.code(code);
            if let Ok(to) = std::env::var("DUMP") {
                std::fs::write(format!("{to}/{name}-{i}-{}.wgsl", job.kind), code).unwrap();
            }
            look(name, format!("job {i} kind {}", job.kind), code, &[]);
            // Any of them but a sky can draw water, and then the page asks it how high (`gpu::heaves`).
            if job.kind != client::zone::SKY {
                let heave = gpu::hero::heave_code(code);
                if let Ok(to) = std::env::var("DUMP") {
                    std::fs::write(format!("{to}/{name}-{i}-{}-heave.wgsl", job.kind), &heave).unwrap();
                }
                look(name, format!("job {i} kind {}, how high its water is", job.kind), &heave, &[]);
                heaves += 1;
            }
        }
        println!("{name}: {} shaders", codes.len());
    }
    println!("{heaves} of the zones' texts are the step that asks a shader how high it draws water");
    let own = wgsl::own().len();
    println!("{all} shaders, {own} of the engine and {} of {} zones; naga 30.0.0 refuses {}, naga 31.0.1 refuses {}", all - own, files.len(), bad[0], bad[1]);
    std::process::exit((bad != [0, 0]) as i32);
}
