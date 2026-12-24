//! Who may come in, once the server stands on a machine of its own behind a program that speaks https for it
//! (docs/people.md). By default only pages from this computer may, and nothing is counted.

use std::collections::HashMap;
use std::net::{IpAddr, Ipv6Addr};
use std::sync::{Arc, Mutex};
use std::time::Instant;

/// So many lines from one address at once, unless `--per-address` says something else. A school or an office has
/// one address for everybody in it.
pub const PER_ADDRESS: u32 = 32;
/// New lines from one address: so many at once, and so many a second in the long run.
const AT_ONCE: f32 = 40.0;
const A_SECOND: f32 = 0.5;
/// Addresses that are remembered at most. After that new ones wait until some are forgotten.
const ADDRESSES: usize = 20_000;

pub struct Door {
    /// Pages of other places that may come in, as a browser names them: `https://example.org`.
    pub pages: Vec<String>,
    /// Another program on this computer stands in front and says in `X-Real-IP` who asks.
    pub behind: bool,
    /// Whether the page and the zone files are handed out too.
    pub hands_out: bool,
    pub per_address: u32,
    pub(crate) seen: Arc<Mutex<HashMap<IpAddr, Seen>>>,
}

#[derive(Clone, Copy)]
pub(crate) struct Seen {
    inside: u32,
    /// New lines that it may still open now, and when that was reckoned.
    left: f32,
    at: Instant,
}

/// Who holds it is counted as inside.
pub struct Pass {
    address: IpAddr,
    seen: Arc<Mutex<HashMap<IpAddr, Seen>>>,
}

/// It asks too often, or is here too many times.
#[derive(Debug, PartialEq)]
pub struct TooMany;

impl Default for Door {
    fn default() -> Self {
        Door {
            pages: Vec::new(),
            behind: false,
            hands_out: true,
            per_address: PER_ADDRESS,
            seen: Arc::default(),
        }
    }
}

impl Door {
    /// What `--pages` may be: only names, and only over https, but for this computer's own.
    pub fn read_pages(list: &str) -> Result<Vec<String>, String> {
        let is_name = |n: &str| {
            let mut letters = n.chars();
            !n.is_empty() && letters.all(|c| c.is_ascii_alphanumeric() || ".-:".contains(c))
        };
        let one = |page: &str| {
            let (kind, name) = page.split_once("://").unwrap_or_default();
            let is_right = kind == "https" || kind == "http" && is_ours(name);
            match is_right && is_name(name) {
                true => Ok(page.to_ascii_lowercase()),
                false => Err(format!("a page is https://<name>, and not {page}")),
            }
        };
        list.split(',').map(str::trim).map(one).collect()
    }

    /// Whether a page of that place may ask for others at all. A browser says truly whose page it has open.
    pub fn knows(&self, origin: &str, host: &str) -> bool {
        let is_own = origin.strip_prefix("http://").is_some_and(is_ours) && is_ours(host);
        is_own || self.pages.iter().any(|p| p == origin)
    }

    /// Somebody new from there. `None` as an address: they are on this computer, and aren't counted.
    pub fn enter(&self, address: Option<IpAddr>, now: Instant) -> Result<Option<Pass>, TooMany> {
        let Some(address) = address.map(whole) else {
            return Ok(None);
        };
        let mut all = self.seen.lock().unwrap_or_else(|e| e.into_inner());
        if all.len() >= ADDRESSES && !all.contains_key(&address) {
            all.retain(|_, s| s.inside > 0 || s.now(now) < AT_ONCE);
            if all.len() >= ADDRESSES {
                return Err(TooMany);
            }
        }
        let seen = all.entry(address).or_insert(Seen {
            inside: 0,
            left: AT_ONCE,
            at: now,
        });
        (seen.left, seen.at) = (seen.now(now), now);
        if seen.left < 1.0 || seen.inside >= self.per_address {
            return Err(TooMany);
        }
        seen.left -= 1.0;
        seen.inside += 1;
        Ok(Some(Pass {
            address,
            seen: self.seen.clone(),
        }))
    }
}

impl Seen {
    fn now(&self, now: Instant) -> f32 {
        let since = now.saturating_duration_since(self.at).as_secs_f32();
        (self.left + since * A_SECOND).min(AT_ONCE)
    }
}

impl Drop for Pass {
    fn drop(&mut self) {
        let mut all = self.seen.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(s) = all.get_mut(&self.address) {
            s.inside = s.inside.saturating_sub(1);
        }
    }
}

/// Whether an address, with or without a port, is this computer's.
pub fn is_ours(host: &str) -> bool {
    let name = host.rsplit_once(':').map_or(host, |h| h.0);
    name == "127.0.0.1" || name == "localhost"
}

/// Of the long addresses each household has a whole network, so that one counts.
fn whole(address: IpAddr) -> IpAddr {
    match address.to_canonical() {
        IpAddr::V6(a) => {
            let [a, b, c, d, ..] = a.segments();
            Ipv6Addr::new(a, b, c, d, 0, 0, 0, 0).into()
        }
        short => short,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn one_address_can_neither_fill_the_house_nor_keep_the_bell_ringing() {
        let (door, start) = (Door::default(), Instant::now());
        let a = Some(IpAddr::from([192, 0, 2, 1]));
        let mut inside: Vec<_> = (0..PER_ADDRESS)
            .map(|_| door.enter(a, start).unwrap())
            .collect();
        assert!(door.enter(a, start).is_err());
        assert!(door.enter(Some([192, 0, 2, 2].into()), start).is_ok());
        assert!((0..1000).all(|_| door.enter(None, start).unwrap().is_none()));
        // One goes, one comes.
        inside.pop();
        assert!(door.enter(a, start).is_ok());
        // All gone, but it has rung too often. Two seconds are one more.
        inside.clear();
        let more = (0..100).filter(|_| door.enter(a, start).is_ok()).count();
        assert_eq!(more, 40 - 32 - 1);
        assert!(door.enter(a, start + Duration::from_millis(2100)).is_ok());
        assert!(door.enter(a, start + Duration::from_millis(2100)).is_err());
    }

    #[test]
    fn a_household_with_long_addresses_is_one() {
        let of = |t: &str| whole(t.parse().unwrap());
        assert_eq!(of("2001:db8:1:2:3:4:5:6"), of("2001:db8:1:2::9"));
        assert_ne!(of("2001:db8:1:2::9"), of("2001:db8:1:3::9"));
        assert_eq!(of("::ffff:192.0.2.7"), of("192.0.2.7"));
    }

    #[test]
    fn only_named_pages_and_this_computers_may_come() {
        let mut door = Door::default();
        assert!(door.knows("http://localhost:8200", "127.0.0.1:8200"));
        assert!(!door.knows("https://example.org", "people.example.org"));
        door.pages = Door::read_pages("https://example.org, https://play.example.org").unwrap();
        assert!(door.knows("https://example.org", "people.example.org"));
        for other in [
            "http://example.org",
            "https://example.org.evil.example",
            "https://evil.example",
            "https://example.org:8443",
            "null",
            "",
        ] {
            assert!(!door.knows(other, "people.example.org"), "{other}");
        }
        for wrong in [
            "*",
            "https://*",
            "http://example.org",
            "https://a/b",
            "",
            "https://",
        ] {
            assert!(Door::read_pages(wrong).is_err(), "{wrong}");
        }
        assert!(Door::read_pages("http://localhost:8443").is_ok());
    }
}
