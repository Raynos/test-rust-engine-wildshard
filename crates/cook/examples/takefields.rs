//! `takefields <base> <old> <new> <out>`: the zone file `base` with the fields of plants of `new` and nothing else changed, for trials.
//! `old` is the file `new` was made from: its fields have to be those of `base`, or they'd belong to another land.
use format::zone::{ZoneFile, ZoneParts};

fn parts(path: &str) -> Result<(ZoneParts, Vec<u8>), Box<dyn std::error::Error>> {
    let bytes = std::fs::read(path)?;
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..bytes.len()].copy_from_slice(&bytes);
    let z = ZoneFile::read(&bytemuck::cast_slice(&words)[..bytes.len()]).map_err(|e| e.to_string())?;
    Ok((z.parts().map_err(|e| e.to_string())?, bytes))
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let [base, old, new, out]: [String; 4] =
        std::env::args().skip(1).collect::<Vec<_>>().try_into().map_err(|_| "takefields <base> <old> <new> <out>")?;
    let zip = |b: &[u8]| zstd::bulk::compress(b, 19).expect("zstd into memory");
    let ((mut p, bytes), (was, _), (now, _)) = (parts(&base)?, parts(&old)?, parts(&new)?);
    if p.write(&zip).map_err(|e| e.to_string())? != bytes {
        return Err("read and written again the base is another file".into());
    }
    if p.fields != was.fields {
        return Err("the base has other fields than the file the new ones were made from".into());
    }
    if now.fields == was.fields {
        return Err("the new fields are the old ones".into());
    }
    p.fields = now.fields;
    std::fs::write(&out, p.write(&zip).map_err(|e| e.to_string())?)?;
    // Read again, and with the old fields back it has to be the base to the byte.
    let (mut again, _) = parts(&out)?;
    again.fields = was.fields;
    let same = again.write(&zip).map_err(|e| e.to_string())? == bytes;
    println!("{out}: only the fields differ from the base: {same}");
    if same { Ok(()) } else { Err("something else differs too".into()) }
}
