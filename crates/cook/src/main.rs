//! `cook <in.wspack> <out.wshard>`, and `cook check <file.wshard>` for the crack proof.

use std::process::ExitCode;

fn run(args: &[String]) -> Result<(), String> {
    let read = |p: &str| std::fs::read(p).map_err(|e| format!("{p}: {e}"));
    match args {
        [cmd, path] if cmd == "check" => {
            let file = read(path)?;
            let mut p = cook::prove::Prover::new(&file)?;
            println!("{}", p.run(200, 1)?);
            Ok(())
        }
        [input, output] => {
            let cooked = cook::cook(&read(input)?, &cook::Options::default())?;
            // Written beside and moved, so that a watcher never sees half a file.
            let part = format!("{output}.part");
            std::fs::write(&part, &cooked.file).map_err(|e| format!("{part}: {e}"))?;
            std::fs::rename(&part, output).map_err(|e| format!("{output}: {e}"))?;
            println!("{}", cooked.report.text);
            Ok(())
        }
        _ => Err("usage: cook <in.wspack> <out.wshard> | cook check <file.wshard>".into()),
    }
}

fn main() -> ExitCode {
    cook::limit_threads();
    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("cook: {e}");
            ExitCode::FAILURE
        }
    }
}
