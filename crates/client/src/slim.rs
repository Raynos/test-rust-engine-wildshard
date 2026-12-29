//! Two lists of a zone's links in a shorter form than on disk. A loader keeps them for every open zone.

use bytemuck::cast;
use stream::runs::Run;

/// Numbers of groups. A zone file has fewer than 16 bits can tell; a shard may have more.
#[derive(Clone, Debug, PartialEq)]
pub enum Numbers {
    Short(Vec<u16>),
    Long(Vec<u32>),
}

impl Default for Numbers {
    fn default() -> Self {
        Numbers::Short(Vec::new())
    }
}

impl Numbers {
    /// None yet, with room for so many. All will be less than `end`.
    pub fn below(end: u32, room: usize) -> Numbers {
        if end <= 1 << 16 { Numbers::Short(Vec::with_capacity(room)) } else { Numbers::Long(Vec::with_capacity(room)) }
    }
    /// So many zeros, to be changed to numbers less than `end`.
    pub fn zeros(many: usize, end: u32) -> Numbers {
        if end <= 1 << 16 { Numbers::Short(vec![0; many]) } else { Numbers::Long(vec![0; many]) }
    }
    /// None if it is too large.
    pub fn push(&mut self, number: u32) -> Option<()> {
        match self {
            Numbers::Short(all) => all.push(number.try_into().ok()?),
            Numbers::Long(all) => all.push(number),
        }
        Some(())
    }
    /// The number has to be less than what was said at first.
    pub fn set(&mut self, at: usize, number: u32) {
        match self {
            Numbers::Short(all) => all[at] = number as u16,
            Numbers::Long(all) => all[at] = number,
        }
    }
    #[inline]
    pub fn get(&self, at: usize) -> u32 {
        match self {
            Numbers::Short(all) => all[at].into(),
            Numbers::Long(all) => all[at],
        }
    }
    #[allow(clippy::len_without_is_empty, reason = "nobody asks for that")]
    pub fn len(&self) -> usize {
        match self {
            Numbers::Short(all) => all.len(),
            Numbers::Long(all) => all.len(),
        }
    }
    pub fn to_vec(&self) -> Vec<u32> {
        (0..self.len()).map(|i| self.get(i)).collect()
    }
    pub fn bytes(&self) -> usize {
        match self {
            Numbers::Short(all) => size_of_val(&all[..]),
            Numbers::Long(all) => size_of_val(&all[..]),
        }
    }
}

/// Runs of texture blocks. The last words of them are alike in most: a city has 110 sorts in 150,000 runs.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Textures {
    list: Vec<Thin>,
    sorts: Vec<u32>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Thin {
    block: u32,
    reach: u32,
    all: u16,
    /// Which of `sorts` its `TexRef::tiles` are.
    sort: u16,
}

/// Each run is looked for among them, so a damaged file mustn't have any number.
const MOST_SORTS: usize = 4_096;

impl Textures {
    pub fn with_room(room: usize) -> Textures {
        Textures { list: Vec::with_capacity(room), sorts: Vec::new() }
    }
    /// None if it can't be kept like that.
    pub fn push(&mut self, run: &Run) -> Option<()> {
        let [block, reach, tiles, all] = cast::<Run, [u32; 4]>(*run);
        let sort = self.sorts.iter().position(|s| *s == tiles).unwrap_or(self.sorts.len());
        if sort == self.sorts.len() {
            self.sorts.push(tiles);
        }
        let all = all.try_into().ok()?;
        self.list.push(Thin { block, reach, all, sort: sort as u16 });
        (sort < MOST_SORTS).then_some(())
    }
    #[inline]
    pub fn get(&self, at: usize) -> Run {
        let t = &self.list[at];
        cast([t.block, t.reach, self.sorts[t.sort as usize], t.all.into()])
    }
    #[allow(clippy::len_without_is_empty, reason = "nobody asks for that")]
    pub fn len(&self) -> usize {
        self.list.len()
    }
    pub fn to_vec(&self) -> Vec<Run> {
        (0..self.len()).map(|i| self.get(i)).collect()
    }
    pub fn bytes(&self) -> usize {
        size_of_val(&self.list[..]) + size_of_val(&self.sorts[..])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_come_back_in_either_form() {
        for (end, size) in [(65_536, 2), (65_537, 4)] {
            let mut n = Numbers::below(end, 1);
            assert!([0, 7, end - 1].iter().all(|&v| n.push(v).is_some()));
            assert_eq!((n.to_vec(), n.len(), n.bytes()), (vec![0, 7, end - 1], 3, 3 * size));
            let mut z = Numbers::zeros(3, end);
            [0, 7, end - 1].iter().enumerate().for_each(|(i, &v)| z.set(i, v));
            assert_eq!(z, n);
        }
        assert_eq!(Numbers::below(9, 0).push(65_536), None);
    }

    #[test]
    fn runs_come_back_or_are_refused() {
        let run = |words: [u32; 4]| cast::<_, Run>(words);
        let near = 1 << 31;
        let all = [[near | 4, 1.5f32.to_bits(), 1 << 16 | 1, 1], [100, 0, 16, 65_535], [7, 9, 1 << 16 | 1, 3], [0, 0, 0, 0]];
        let mut thin = Textures::default();
        assert!(all.iter().all(|w| thin.push(&run(*w)).is_some()));
        assert_eq!(thin.to_vec(), all.map(run));
        assert_eq!((thin.len(), thin.sorts.len(), thin.bytes()), (4, 3, 4 * 12 + 3 * 4));
        assert_eq!(thin.push(&run([0, 0, 16, 65_536])), None, "too long");
        let many = (0..MOST_SORTS as u32 + 1).map(|i| thin.push(&run([0, 0, 100 + i, 1])));
        assert!(many.last().unwrap().is_none(), "too many sorts");
    }
}
