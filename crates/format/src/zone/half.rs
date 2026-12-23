//! 16-bit floats.

/// Nearest f16, never infinite.
pub fn encode(v: f32) -> u16 {
    let bits = v.to_bits();
    let sign = ((bits >> 16) & 0x8000) as u16;
    let a = f32::from_bits(bits & 0x7fff_ffff);
    if a.is_nan() {
        return 0;
    }
    if a >= 65504.0 {
        return sign | 0x7bff;
    }
    if a < 6.103_515_6e-5 {
        // Too small for a normal number: count steps of 2^-24.
        return sign | (a * 16_777_216.0).round() as u16;
    }
    let b = a.to_bits() + 0x1000;
    sign | (((b >> 23) - 112) << 10 | (b >> 13) & 0x3ff) as u16
}

pub fn decode(h: u16) -> f32 {
    let sign = if h & 0x8000 != 0 { -1.0 } else { 1.0 };
    let (e, m) = ((h >> 10) & 31, (h & 0x3ff) as f32);
    sign * match e {
        0 => m / 16_777_216.0,
        _ => (1.0 + m / 1024.0) * 2f32.powi(e as i32 - 15),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_value_survives() {
        for h in 0..0x7c00u16 {
            assert_eq!(encode(decode(h)), h);
            if h > 0 {
                assert_eq!(encode(-decode(h)), h | 0x8000);
            }
        }
        assert_eq!(decode(encode(1e9)), 65504.0);
        for v in [0.1f32, 0.333, 1.999, 700.3, 0.0004] {
            assert!((decode(encode(v)) - v).abs() <= v * 0.0005, "{v}");
        }
    }
}
