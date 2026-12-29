//! The mounts of others: their bodies come once somebody rides one, one after the other, and go a while after nobody
//! does.

use gpu::renderer::Renderer;

use crate::crowd::PLACES;
use crate::hero::Body;
use crate::others::Other;
use crate::reused::Reused;
use crate::steeds::{self, Steed};

/// Seconds without a rider after which a kind leaves the card.
const FORGETS: f32 = 60.0;

#[derive(Default)]
struct Stall {
    body: Body,
    /// It can't be had. Its riders are on foot.
    failed: bool,
    /// Seconds since somebody rode one.
    idle: f32,
}

#[derive(Default)]
pub struct Stable(Vec<Stall>);

impl Stable {
    /// The next step towards having those that are ridden, in the memory that `files` keeps. Returns what went wrong, once.
    pub fn go(
        &mut self,
        r: &mut Renderer,
        files: &Reused,
        others: &[Other],
        dt: f32,
    ) -> Option<String> {
        let ridden = |k| (others.iter()).any(|o| o.steed.is_some_and(|s| s.number() == k));
        self.0.resize_with(steeds::kinds(), Stall::default);
        for (k, stall) in self.0.iter_mut().enumerate() {
            stall.idle = if ridden(k) { 0.0 } else { stall.idle + dt };
            let here = r.steeds.get(k).is_some_and(|s| !s.is_empty());
            if stall.idle > FORGETS && here {
                r.steeds[k].clear();
                if let Some(herd) = r.herds.get_mut(k) {
                    *herd = None;
                }
                *stall = Stall::default();
            }
            let rests = stall.idle > 0.0 && stall.body.rests();
            if rests || stall.failed || Self::has(r, k) {
                continue;
            }
            r.steeds.resize_with(crate::steeds::kinds(), Vec::new);
            if let Some(first) = r.steeds[k].first() {
                // Each of the nearest may have one of them.
                match first.another(&r.gpu, &r.pools) {
                    Ok(painter) => r.steeds[k].push(painter),
                    Err(why) => {
                        stall.failed = true;
                        return Some(format!("no mount: {why}"));
                    }
                }
                return None;
            }
            let mut came = None;
            let url = Steed::numbered(k)?.url.into();
            let why = (stall.body).load((&r.gpu, &r.pools), files, &mut came, url, false);
            r.steeds[k].extend(came);
            if why.is_some() {
                (stall.failed, stall.body) = (true, Body::default());
            }
            return why;
        }
        None
    }

    /// All of a kind are on the card.
    pub fn has(r: &Renderer, kind: usize) -> bool {
        r.steeds.get(kind).is_some_and(|s| s.len() == PLACES)
    }
}
