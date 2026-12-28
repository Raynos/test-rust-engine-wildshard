//! A crowd that nobody sent, to look at and to measure: `?crowd=200`. They stand, walk, run, jump and ride round
//! where one is at first, always in the same way.

use std::f32::consts::TAU;

use glam::Vec3;
use hero::Ride;
use net::Name;

use crate::camera::WorldPos;
use crate::others::{MOST, Other};
use crate::params::Choice;
use crate::steeds::{self, Steed};
use crate::who::Who;

/// Metres from the middle within which their rounds are.
const FROM: f32 = 4.0;
const TO: f32 = 90.0;
/// So many look for the ground in a frame, from so far over their feet to so far below, at least.
const LOOK: usize = 8;
const OVER: f32 = 2.5;
/// Where there is nothing they look from twice as high the next time, up to here.
const HIGHEST: f32 = 40.0;
const BELOW: f32 = 12.0;
/// Seconds in which they get to its height.
const EASE: f32 = 0.1;
/// Metres that a board is over the ground.
const HOVER: f32 = 0.35;
/// Metres a second at the start of a jump, those that it loses in one, and seconds from one to the next.
const LEAP: f32 = 4.6;
const FALL: f32 = 13.0;
const REST: f32 = 3.0;

/// Always the same number, 0 to 1, for the same person and question.
fn dice(id: u32, question: u32) -> f32 {
    let v = (id * 31 + question).wrapping_mul(0x9e37_79b9);
    let v = (v ^ v >> 15).wrapping_mul(0x85eb_ca6b);
    ((v ^ v >> 13) & 0xffff) as f32 / 65536.0
}

#[derive(Debug, Default)]
pub struct MadeUp {
    middle: Option<WorldPos>,
    /// Metres of the ground under each, over the middle: where it is, and where they are on the way there.
    /// And from how high they look for it.
    grounds: Vec<[f32; 3]>,
    all: Vec<Other>,
    turn: usize,
    time: f32,
    names: Vec<Name>,
}

impl MadeUp {
    /// Everybody has a name from now on.
    pub fn are_called(&mut self) {
        if self.names.is_empty() {
            let name = |i| Name::of(&format!("Made Up {i}"));
            self.names = (1..=MOST).filter_map(name).collect();
        }
    }

    /// `many` of them after `dt` more seconds, the first few on mounts. `feet`: where one stands oneself. `ground`:
    /// metres from there up to what is first met on the way down so far, if anything is known there.
    pub fn go(
        &mut self,
        (many, riders): (usize, usize),
        feet: WorldPos,
        dt: f32,
        ground: impl Fn(WorldPos, f32) -> Option<f32>,
    ) {
        let many = many.min(MOST);
        let middle = *self.middle.get_or_insert(feet);
        self.grounds.resize(many, [0.0, 0.0, OVER]);
        self.time += dt;
        self.all.clear();
        for i in 0..many {
            let id = i as u32 + 1;
            let mut o = if i < riders {
                rider(id, middle, self.time)
            } else {
                one(id, middle, self.time)
            };
            let [to, now, high] = &mut self.grounds[i];
            if (i + many - self.turn) % many < LOOK {
                // Not from up in their jump.
                let lift = o.at.pos.y - middle.pos.y;
                let over = o.at.moved(Vec3::Y * (*to + *high - lift));
                if let Some(down) = ground(over, *high + high.max(BELOW)) {
                    (*to, *high) = (*to + *high - down, OVER);
                } else {
                    *high = if *high < HIGHEST { *high * 2.0 } else { OVER };
                }
            }
            *now += (*to - *now) * (1.0 - (-dt / EASE).exp());
            o.at = o.at.moved(Vec3::Y * *now);
            o.name = self.names.get(i).copied();
            self.all.push(o);
        }
        self.turn = (self.turn + LOOK) % many.max(1);
    }

    /// All of them, as `go` put them last.
    pub fn all(&self) -> &[Other] {
        &self.all
    }
}

/// Everybody has another mount and another pace than the one before.
fn rider(id: u32, middle: WorldPos, time: f32) -> Other {
    let i = id as usize - 1;
    let kinds = steeds::kinds();
    let steed = Steed::numbered(i % kinds);
    let mount = steed.map(|s| s.mount);
    let paces = mount.and_then(|m| m.paces).unwrap_or_default();
    // They stand, walk, and so on up to a gallop.
    let pace = [0.0, paces[0], paces[1], paces[2], paces[3]][(i / kinds + i) % 5];
    let wide = 3.0 + pace * 1.2;
    let angle = dice(id, 6) * TAU + time * pace / wide;
    let (sin, cos) = angle.sin_cos();
    let velocity = Vec3::new(-sin, 0.0, cos) * pace;
    let yaw = (-sin).atan2(cos);
    let home = Vec3::new(((i * 7) % 5) as f32 - 2.0, 0.0, -9.0 - wide);
    Other {
        at: middle.moved(home + Vec3::new(cos, 0.0, sin) * wide),
        velocity,
        yaw,
        on_ground: true,
        empty: false,
        ride: Some(Ride {
            yaw,
            bank: -0.3,
            speed: pace / mount.map_or(1.0, |m| m.fastest),
            low: 0.0,
            face: Vec3::Y,
        }),
        steed,
        ..one(id, middle, time)
    }
}

/// On their round at that time, as if all were flat.
fn one(id: u32, middle: WorldPos, time: f32) -> Other {
    let kind = dice(id, 1);
    let (pace, wide) = match kind {
        k if k < 0.35 => (0.0, 1.0),
        k if k < 0.65 => (1.5, 2.0 + 4.0 * dice(id, 2)),
        k if k < 0.88 => (4.5, 5.0 + 8.0 * dice(id, 2)),
        _ => (14.0, 25.0 + 15.0 * dice(id, 2)),
    };
    let rides = pace > 10.0;
    // More of them near the middle than far from it.
    let off = FROM + (TO - FROM) * dice(id, 3);
    let (z, x) = (dice(id, 4) * TAU).sin_cos();
    let home = Vec3::new(x, 0.0, z) * off;
    let way = if dice(id, 5) < 0.5 { 1.0 } else { -1.0 };
    let angle = dice(id, 6) * TAU + way * time * pace / wide;
    let (sin, cos) = angle.sin_cos();
    let mut velocity = Vec3::new(-sin, 0.0, cos) * way * pace;
    let mut at = home + Vec3::new(cos, 0.0, sin) * wide;
    let yaw = if pace > 0.0 {
        velocity.x.atan2(velocity.z)
    } else {
        dice(id, 7) * TAU
    };
    let mut on_ground = true;
    if !rides && dice(id, 8) < 0.2 {
        let t = (time + dice(id, 9) * REST) % REST;
        if t < 2.0 * LEAP / FALL {
            at.y = (LEAP - FALL / 2.0 * t) * t;
            velocity.y = LEAP - FALL * t;
            on_ground = false;
        }
    }
    if rides {
        at.y = HOVER;
    }
    Other {
        id,
        choice: match dice(id, 10) {
            c if c < 0.4 => Choice::Always(Who::SPIRIT),
            c if c < 0.8 => Who::nth(1).map_or(Choice::Zones, Choice::Always),
            _ => Choice::Zones,
        },
        at: middle.moved(at),
        velocity,
        yaw,
        on_ground,
        stance: Default::default(),
        waves: None,
        name: None,
        steed: None,
        empty: false,
        ride: rides.then_some(Ride {
            yaw,
            bank: way * -0.25,
            speed: pace / 40.0,
            low: 0.0,
            face: Vec3::Y,
        }),
        shows: 1.0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn they_go_where_their_speed_says_and_stay_on_the_ground() {
        let mut crowd = MadeUp::default();
        let middle = WorldPos::new([3, -2], Vec3::new(200.0, 7.0, -250.0));
        // A slope, 2 m up on 10 m to the east.
        let slope = |at: WorldPos| 7.0 + 0.2 * at.from(middle).x;
        let ground = |at: WorldPos, far: f32| {
            let down = at.pos.y - slope(at);
            (down > 0.0 && down < far).then_some(down)
        };
        let dt = 1.0 / 60.0;
        let mut before: Vec<Other> = Vec::new();
        for frame in 0..600 {
            crowd.go((200, 9), middle, dt, ground);
            let now = crowd.all().to_vec();
            assert_eq!(now.len(), 200);
            for (a, b) in before.iter().zip(&now) {
                assert_eq!(a.id, b.id);
                let went = b.at.from(a.at) / dt;
                let off = (went - b.velocity) * Vec3::new(1.0, 0.0, 1.0);
                assert!(off.length() < 0.2, "{off} {b:?}");
                let high = b.at.pos.y - slope(b.at);
                let flat = b.ride.is_none() && b.on_ground;
                assert!(frame < 500 || !flat || high.abs() < 0.5, "{high} {b:?}");
            }
            before = now;
        }
        assert!(before.iter().filter(|o| o.ride.is_some()).count() > 5);
        crowd.go((0, 0), middle, dt, ground);
        assert!(crowd.all().is_empty());
        assert!(before.iter().all(|o| o.name.is_none()));
        crowd.are_called();
        crowd.go((200, 9), middle, dt, ground);
        let named = crowd.all();
        let differ = |i: usize| named[i].name.is_some() && named[i].name != named[i / 2].name;
        assert!((1..200).all(differ));
    }
}
