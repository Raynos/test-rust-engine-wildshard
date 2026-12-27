//! Says what is in a file of people: `cargo run -p folk --example read -- FILE`.
fn main() {
    let name = std::env::args().nth(1).expect("which file");
    let (folk, body, _) =
        folk::Folk::read(&std::fs::read(name).expect("the file")).expect("people");
    let rounds = folk::Rounds::new(&folk);
    println!(
        "{}: {} people, {} moments of {} bones",
        folk.zone,
        folk.people.len(),
        body.moments.len() / 12 / folk.bones,
        folk.bones
    );
    for (i, p) in folk.people.iter().enumerate() {
        let now = rounds.at(&folk, i, 0.0);
        println!(
            "{:18} {:20} {:7.1} {:7.1} {:7.1}  {} lines, {}",
            p.id,
            p.name,
            now.at.x,
            now.at.y,
            now.at.z,
            p.lines.len(),
            folk.moves[now.does as usize].name
        );
    }
}
