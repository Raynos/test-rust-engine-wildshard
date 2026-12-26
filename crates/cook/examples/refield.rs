//! `refield <zone file> <zone.wspack> <out>`: the zone file with its fields of plants cooked anew from the pack and nothing else changed, for trials.
use format::zone::ZoneFile;

fn words_of(b: &[u8]) -> Vec<u32> {
    b.chunks_exact(4)
        .map(|c| u32::from_le_bytes(c.try_into().unwrap()))
        .collect()
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    use cook::{look::Looks, scene, texture::Pictures};
    let [file, pack, out]: [String; 3] = std::env::args()
        .skip(1)
        .collect::<Vec<_>>()
        .try_into()
        .map_err(|_| "refield <zone file> <zone.wspack> <out>")?;
    let pack = cook::wspack::Pack::read(&std::fs::read(pack)?)?;
    let src = scene::sources(&pack)?;
    let mut sets = scene::sets(&pack)?;
    scene::mark_wood(&mut sets, |s| pack.json.meshes[s.mesh].leaves.is_some());
    let shade = scene::shade(&pack, &src, &sets);
    let pictures = Pictures::new(&pack)?;
    let looks = Looks::new(&pack, &pictures)?;
    let (mut fields, notes) =
        cook::fields::fields(&pack, &src, &looks, &shade, &cook::Options::default())?;
    let bytes = std::fs::read(file)?;
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..bytes.len()].copy_from_slice(&bytes);
    let z =
        ZoneFile::read(&bytemuck::cast_slice(&words)[..bytes.len()]).map_err(|e| e.to_string())?;
    let mut parts = z.parts().map_err(|e| e.to_string())?;
    let zip = |b: &[u8]| zstd::bulk::compress(b, 19).expect("zstd into memory");
    println!(
        "without a change the same bytes: {}",
        parts.write(&zip).map_err(|e| e.to_string())? == bytes
    );
    println!(
        "the fields: {} bytes, now {}, the same: {}",
        parts.fields.len(),
        fields.len(),
        parts.fields.starts_with(&fields)
    );
    let (was, now) = (words_of(&parts.fields), words_of(&fields));
    let other: Vec<usize> = (0..was.len().min(now.len()))
        .filter(|&i| was[i] != now[i])
        .collect();
    println!(
        "{} of {} words differ, the first: {:x?}",
        other.len(),
        was.len(),
        other
            .iter()
            .take(12)
            .map(|&i| (i, was[i], now[i]))
            .collect::<Vec<_>>()
    );
    // WHOLE=60,46 writes how far each field stands whole into its row, for a pack that doesn't say it yet.
    if let Ok(whole) = std::env::var("WHOLE") {
        for (i, m) in whole.split(',').enumerate() {
            fields[32 + i * 128 + 92..][..4].copy_from_slice(&m.parse::<f32>()?.to_le_bytes());
        }
    }
    parts.fields = fields;
    let new = parts.write(&zip).map_err(|e| e.to_string())?;
    println!("{} bytes, now {}; {notes:?}", bytes.len(), new.len());
    std::fs::write(out, new)?;
    Ok(())
}
