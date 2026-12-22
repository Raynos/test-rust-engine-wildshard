//! The options in the page's address. `web/README.md` lists them.

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode {
    /// Only the moving picture.
    Scene,
    /// The same picture while new shaders keep arriving.
    Compile,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Params {
    pub mode: Mode,
    /// A shard file under `/data/`, without `.wshard`. Without one, the made-up test world.
    pub zone: Option<String>,
    /// That zone stands `copies` x `copies` times.
    pub copies: i32,
    /// How long to measure, in seconds; 0 goes on for ever.
    pub secs: f64,
    /// Time to settle after loading, before measuring.
    pub warmup: f64,
    /// New shader groups a second. 0 means as fast as they will go.
    pub rate: f64,
    pub pipelines: usize,
    pub shaders: usize,
    pub ops: usize,
    /// Clusters of trees, rocks and towers in each zone.
    pub props: usize,
    pub seed: Option<u32>,
    /// Makes the first pipelines new as well, instead of the same ones every time.
    pub cold: bool,
    /// Where the real shaders fade out, in metres. The contract's 240, or `None` to draw
    /// them at any distance, which is the heaviest case.
    pub live: Option<f32>,
    /// Draw new groups on screen, in place of old ones, once they are ready.
    pub swap: bool,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub scale: f32,
    pub small_pools: bool,
    pub cap: usize,
    pub autopilot: bool,
    pub overlay: bool,
    /// The glow round things brighter than white.
    pub bloom: bool,
    /// Kills the graphics device this long after measuring starts, to test recovery.
    pub lose: Option<f64>,
}

impl Default for Params {
    fn default() -> Self {
        Params {
            mode: Mode::Scene,
            zone: None,
            copies: 1,
            secs: 0.0,
            warmup: 2.0,
            rate: 8.0,
            pipelines: 48,
            shaders: 8,
            ops: 150,
            props: 2100,
            seed: None,
            cold: false,
            live: None,
            swap: true,
            width: None,
            height: None,
            scale: 1.0,
            small_pools: false,
            cap: 192,
            autopilot: true,
            overlay: true,
            bloom: false,
            lose: None,
        }
    }
}

impl Params {
    /// Reads `?mode=compile&rate=8`. An option it doesn't know is an error, so a typing
    /// mistake can't quietly spoil a measurement.
    pub fn parse(query: &str) -> Result<Params, String> {
        let mut p = Params::default();
        let parts = || {
            let all = query.trim_start_matches('?').split('&');
            all.filter(|s| !s.is_empty())
        };
        if parts().any(|s| s.starts_with("zone=")) {
            // A real zone starts out as the contract says it should look.
            (p.live, p.bloom, p.autopilot) = (Some(240.0), true, false);
        }
        for part in parts() {
            let (name, value) = part.split_once('=').unwrap_or((part, "1"));
            p.set(name, value)
                .ok_or_else(|| format!("can't use {name}={value}"))?;
        }
        Ok(p)
    }

    fn set(&mut self, name: &str, value: &str) -> Option<()> {
        fn between<T: std::str::FromStr + PartialOrd>(v: &str, low: T, high: T) -> Option<T> {
            v.parse().ok().filter(|n| *n >= low && *n <= high)
        }
        let on = || match value {
            "1" | "true" => Some(true),
            "0" | "false" => Some(false),
            _ => None,
        };
        match name {
            "mode" => {
                self.mode = match value {
                    "scene" => Mode::Scene,
                    "compile" => Mode::Compile,
                    _ => return None,
                }
            }
            "zone" => {
                let plain = |c: char| c.is_ascii_alphanumeric() || "-_.".contains(c);
                if value.is_empty() || value.starts_with('.') || !value.chars().all(plain) {
                    return None;
                }
                self.zone = Some(value.into());
            }
            "copies" => self.copies = between(value, 1, 9)?,
            "secs" => self.secs = between(value, 0.0, 86_400.0)?,
            "warmup" => self.warmup = between(value, 0.0, 600.0)?,
            "rate" => self.rate = between(value, 0.0, 120.0)?,
            "pipelines" => self.pipelines = between(value, 1, 192)?,
            "shaders" => self.shaders = between(value, 1, 8)?,
            "ops" => self.ops = between(value, 12, 1200)?,
            "props" => self.props = between(value, 0, 4000)?,
            "seed" => self.seed = Some(value.parse().ok()?),
            "cold" => self.cold = on()?,
            "live" if value == "all" => self.live = None,
            "live" => self.live = Some(between(value, 1.0, 1e6)?),
            "swap" => self.swap = on()?,
            "w" => self.width = Some(between(value, 16, 8192)?),
            "h" => self.height = Some(between(value, 16, 8192)?),
            "scale" => self.scale = between(value, 0.1, 2.0)?,
            "pools" => {
                self.small_pools = match value {
                    "laptop" => false,
                    "small" => true,
                    _ => return None,
                }
            }
            "cap" => self.cap = between(value, 48, 192)?,
            "cam" => {
                self.autopilot = match value {
                    "auto" => true,
                    "free" => false,
                    _ => return None,
                }
            }
            "overlay" => self.overlay = on()?,
            "bloom" => self.bloom = on()?,
            "lose" => self.lose = Some(between(value, 0.0, 86_400.0)?),
            _ => return None,
        }
        Some(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_address() {
        assert_eq!(Params::parse(""), Ok(Params::default()));
        let p = Params::parse("?mode=compile&rate=12&secs=60&live=240&cam=free&cold").unwrap();
        assert_eq!((p.mode, p.rate, p.secs), (Mode::Compile, 12.0, 60.0));
        assert_eq!((p.live, p.autopilot, p.cold), (Some(240.0), false, true));
    }

    #[test]
    fn a_zone_brings_its_own_defaults() {
        let p = Params::parse("?bloom=0&zone=glowfen.travel&copies=3").unwrap();
        assert_eq!(p.zone.as_deref(), Some("glowfen.travel"));
        assert_eq!((p.live, p.bloom, p.copies), (Some(240.0), false, 3));
        assert!(!p.autopilot);
    }

    #[test]
    fn refuses_mistakes() {
        for bad in [
            "?mod=compile",
            "?rate=fast",
            "?rate=-1",
            "?shaders=9",
            "?secs=NaN",
            "?zone=../x",
            "?zone=",
        ] {
            assert!(Params::parse(bad).is_err(), "{bad}");
        }
    }
}
