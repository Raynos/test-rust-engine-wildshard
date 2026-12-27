//! Where there is water, and how high it stands: a zone brings it in `name.water` beside its file. It is still
//! water. What waves do to it only the picture knows.

use crate::pool::Near;
use glam::Vec3;

/// Cells of one strip from west to east that lie side by side.
#[derive(Clone, Debug, PartialEq)]
struct Row {
    /// Its first cell, and how far south it is, in cells from the middle of the zone.
    x: i32,
    z: i32,
    /// There is no water below this: a cave, or a dry world under the sea.
    low: f32,
    /// How high it stands in each cell.
    high: Vec<f32>,
}

/// The water of one zone. All places are the zone's own.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Water {
    cell: f32,
    /// From north to south.
    rows: Vec<Row>,
}

/// Cells that one row may have, so that a broken file doesn't take all memory.
const MOST: usize = 4096;

impl Water {
    /// From the text that `wshard water` writes: a first line `water 1`, a second one `cell metres`, and then
    /// lines `row x z low height height*times ...`. The middle of cell 0, 0 is the middle of the zone.
    pub fn read(text: &str) -> Result<Water, String> {
        let mut lines = text.lines();
        if lines.next().map(str::trim) != Some("water 1") {
            return Err("this isn't a list of water".into());
        }
        let mut all = Water::default();
        for (i, line) in lines.enumerate() {
            let odd = || format!("line {}: its numbers are wrong", i + 2);
            let mut words = line.split_ascii_whitespace();
            let what = words.next();
            let number = |w: Option<&str>| {
                w.and_then(|w| w.parse::<f32>().ok())
                    .filter(|n| n.is_finite())
                    .ok_or_else(odd)
            };
            match what {
                Some("cell") => all.cell = number(words.next())?,
                Some("row") => {
                    let [x, z] = [number(words.next())? as i32, number(words.next())? as i32];
                    let low = number(words.next())?;
                    let mut high = Vec::new();
                    for w in words {
                        let (h, times) = w.split_once('*').unwrap_or((w, "1"));
                        let times: usize = times.parse().map_err(|_| odd())?;
                        if high.len() + times > MOST {
                            return Err(odd());
                        }
                        high.extend(std::iter::repeat_n(number(Some(h))?, times));
                    }
                    all.rows.push(Row { x, z, low, high });
                }
                // Of a later version.
                _ => {}
            }
        }
        if all.cell <= 0.0 {
            return Err("it doesn't say how large a cell is".into());
        }
        all.rows.sort_by_key(|r| r.z);
        Ok(all)
    }

    /// The water of many zones with their names, from one text: a line `zone name` stands before each one's.
    pub fn read_all(text: &str) -> Result<Vec<(String, Water)>, String> {
        if text.is_empty() {
            return Ok(Vec::new());
        }
        let Some(first) = text.strip_prefix("zone ") else {
            // That of one zone alone.
            return Ok(vec![(String::new(), Water::read(text)?)]);
        };
        let one = |one: &str| {
            let (name, rest) = one.split_once('\n').unwrap_or((one, ""));
            let water = Water::read(rest).map_err(|e| format!("{name}: {e}"))?;
            Ok((name.trim().to_string(), water))
        };
        first.split("\nzone ").map(one).collect()
    }

    pub fn cells(&self) -> usize {
        self.rows.iter().map(|r| r.high.len()).sum()
    }

    /// The height of the water over somebody whose feet are at `p`, if they are over its bed.
    pub fn over(&self, p: Vec3) -> Option<f32> {
        let [x, z] = [p.x, p.z].map(|v| (v / self.cell).round() as i32);
        let first = self.rows.partition_point(|r| r.z < z);
        let here = self.rows[first..].iter().take_while(|r| r.z == z);
        let at = |r: &Row| {
            let high = r.high.get(usize::try_from(x - r.x).ok()?)?;
            (p.y >= r.low && p.y < *high).then_some(*high)
        };
        here.filter_map(at).reduce(f32::min)
    }

    /// Where the water at a place ends below, and its top: of several the nearest.
    pub fn column(&self, p: Vec3) -> Option<[f32; 2]> {
        let [x, z] = [p.x, p.z].map(|v| (v / self.cell).round() as i32);
        let first = self.rows.partition_point(|r| r.z < z);
        let here = self.rows[first..].iter().take_while(|r| r.z == z);
        let all = here.filter_map(|r| Some([r.low, *r.high.get(usize::try_from(x - r.x).ok()?)?]));
        let off = |[low, high]: [f32; 2]| (low - p.y).max(p.y - high).max(0.0);
        all.min_by(|a, b| off(*a).total_cmp(&off(*b)))
    }

    /// The height of the water at a place, over it or under it: of several the nearest.
    pub fn level(&self, p: Vec3) -> Option<f32> {
        let [x, z] = [p.x, p.z].map(|v| (v / self.cell).round() as i32);
        let first = self.rows.partition_point(|r| r.z < z);
        let here = self.rows[first..].iter().take_while(|r| r.z == z);
        let high = here.filter_map(|r| r.high.get(usize::try_from(x - r.x).ok()?).copied());
        high.min_by(|a, b| (a - p.y).abs().total_cmp(&(b - p.y).abs()))
    }
}

/// The water of all zones that are open.
#[derive(Debug, Default)]
pub(crate) struct Waters {
    zones: Vec<(u32, Water)>,
}

impl Waters {
    pub fn put(&mut self, zone: u32, water: Water) {
        self.zones.retain(|z| z.0 != zone);
        self.zones.push((zone, water));
    }
    /// The height of the water over a place, if it is in water.
    pub fn over(&self, near: &[Near], at: Vec3) -> Option<f32> {
        let (near, water) = self.of(near, at)?;
        Some(water.over(at - near.at)? + near.at.y)
    }
    /// Where the water at a place ends below, and its top.
    pub fn column(&self, near: &[Near], at: Vec3) -> Option<[f32; 2]> {
        let (near, water) = self.of(near, at)?;
        Some(water.column(at - near.at)?.map(|h| h + near.at.y))
    }
    /// Whether the water of a kind of zone is known.
    pub fn has(&self, zone: u32) -> bool {
        self.zones.iter().any(|z| z.0 == zone)
    }
    /// The height of the water at a place, over it or under it.
    pub fn level(&self, near: &[Near], at: Vec3) -> Option<f32> {
        let (near, water) = self.of(near, at)?;
        Some(water.level(at - near.at)? + near.at.y)
    }
    fn of<'a>(&self, near: &'a [Near], at: Vec3) -> Option<(&'a Near, &Water)> {
        let half = format::GROUND_CELL * 0.5;
        let near = near.iter().find(|n| {
            let by = (at - n.at).abs();
            by.x <= half && by.z <= half
        })?;
        Some((near, &self.zones.iter().find(|z| z.0 == near.zone)?.1))
    }
}
