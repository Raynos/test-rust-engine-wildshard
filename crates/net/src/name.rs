//! What somebody is called: a few letters over their head. The page and the server keep to the same rules, by the
//! same function. A name is somebody's own business, so it is never printed: not even `Debug` shows it.

use crate::say::u16_at;
use crate::state::Id;

/// Letters, of whatever alphabet, and the bytes that they take at the most.
pub const MOST_LETTERS: usize = 16;
const MOST_BYTES: usize = MOST_LETTERS * 4;
/// Only a bot's name begins like this, in whatever case.
const BOT: &str = "bot";
/// Besides letters and digits.
const SIGNS: [char; 5] = [' ', '-', '\'', '.', '_'];

const CALLED: u8 = 4;
const IS_BOT: u8 = 5;
const NAMES: u8 = 132;

#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Name {
    bytes: [u8; MOST_BYTES],
    len: u8,
}

impl std::fmt::Debug for Name {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("a name")
    }
}

impl Name {
    /// What is left of it by the rules: no line breaks, nothing unseen, one space between two words. None: nothing
    /// that could be read.
    pub fn of(said: &str) -> Option<Name> {
        let mut n = Name {
            bytes: [0; MOST_BYTES],
            len: 0,
        };
        let (mut letters, mut space, mut reads) = (0, false, false);
        for c in said.chars() {
            // A line break parts two words as a space does.
            let c = if c.is_whitespace() { ' ' } else { c };
            if c == ' ' {
                space = letters > 0;
                continue;
            }
            if !c.is_alphanumeric() && !SIGNS.contains(&c) {
                continue;
            }
            if letters + usize::from(space) >= MOST_LETTERS {
                break;
            }
            if std::mem::take(&mut space) {
                n.push(' ');
                letters += 1;
            }
            n.push(c);
            letters += 1;
            reads |= c.is_alphanumeric();
        }
        reads.then_some(n)
    }
    fn push(&mut self, c: char) {
        let at = usize::from(self.len);
        self.len += c.encode_utf8(&mut self.bytes[at..]).len() as u8;
    }
    /// For whoever shows it. It doesn't belong into a log.
    pub fn as_str(&self) -> &str {
        str::from_utf8(self.bytes()).unwrap_or_default()
    }
    fn bytes(&self) -> &[u8] {
        &self.bytes[..usize::from(self.len)]
    }
    /// Only a bot may be called that.
    pub fn is_a_bots(&self) -> bool {
        let mut own = self.as_str().chars().flat_map(char::to_lowercase);
        BOT.chars().all(|c| own.next() == Some(c))
    }
}

/// What one is called, after `Hello` and whenever it changes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Called {
    pub name: Name,
}
impl Called {
    pub const MOST_BYTES: usize = 1 + MOST_BYTES;
    /// Into the front of `b`, and gives how many bytes it is.
    pub fn write(&self, b: &mut [u8; Called::MOST_BYTES]) -> usize {
        let own = self.name.bytes();
        b[0] = CALLED;
        b[1..=own.len()].copy_from_slice(own);
        1 + own.len()
    }
    /// Outside: whether it is such a message. Inside: what the rules leave of the name.
    pub fn read(b: &[u8]) -> Option<Option<Called>> {
        let [CALLED, name @ ..] = b else { return None };
        let name = str::from_utf8(name).ok().and_then(Name::of);
        Some(name.map(|name| Called { name }))
    }
}

/// Whoever knows the server's key is a bot of the same computer. It comes before `Called`.
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct IsBot {
    pub key: [u8; 16],
}
impl IsBot {
    pub fn write(self) -> [u8; 17] {
        let mut b = [IS_BOT; 17];
        b[1..].copy_from_slice(&self.key);
        b
    }
    pub fn read(b: &[u8]) -> Option<IsBot> {
        let [IS_BOT, key @ ..] = b else { return None };
        Some(IsBot {
            key: key.try_into().ok()?,
        })
    }
}

/// The names of some who are in sight. Each is told once, and again when it changes.
#[derive(Clone, Copy)]
pub struct Names<'a>(&'a [u8]);
impl<'a> Names<'a> {
    /// So many in one message at the most.
    pub const MOST: usize = 24;
    pub const MOST_BYTES: usize = 1 + Names::MOST * (3 + MOST_BYTES);

    /// Returns how many bytes it is.
    pub fn write(to: &mut [u8], list: impl Iterator<Item = (Id, Name)>) -> usize {
        to[0] = NAMES;
        let mut len = 1;
        for (id, name) in list.take(Names::MOST) {
            let own = name.bytes();
            to[len..len + 2].copy_from_slice(&id.0.to_le_bytes());
            to[len + 2] = name.len;
            to[len + 3..len + 3 + own.len()].copy_from_slice(own);
            len += 3 + own.len();
        }
        len
    }
    pub fn read(b: &'a [u8]) -> Option<Names<'a>> {
        let [NAMES, list @ ..] = b else { return None };
        Some(Names(list))
    }
    /// It ends where it can't be read any more.
    pub fn list(&self) -> impl Iterator<Item = (Id, Name)> + use<'a> {
        let mut left = self.0;
        std::iter::from_fn(move || {
            loop {
                let id = Id(u16_at(left, 0)?);
                let long = usize::from(*left.get(2)?);
                let (own, rest) = left[3..].split_at_checked(long)?;
                left = rest;
                if let Some(name) = str::from_utf8(own).ok().and_then(Name::of) {
                    return Some((id, name));
                }
            }
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn of(s: &str) -> Option<String> {
        Name::of(s).map(|n| n.as_str().to_string())
    }

    #[test]
    fn the_rules_leave_what_can_be_read() {
        assert_eq!(of("Quiet Otter").as_deref(), Some("Quiet Otter"));
        assert_eq!(of("  a \n\r\t b\u{0}\u{7}c ").as_deref(), Some("a bc"));
        assert_eq!(of("line\nbreak").as_deref(), Some("line break"));
        // What turns the writing round, takes no room, or draws over others.
        assert_eq!(of("a\u{202e}b\u{200b}c\u{301}d").as_deref(), Some("abcd"));
        assert_eq!(of("<b>x</b>&\"").as_deref(), Some("bxb"));
        assert_eq!(of("Zoë D'Arc_7.").as_deref(), Some("Zoë D'Arc_7."));
        assert_eq!(
            of("0123456789abcdefghij").as_deref(),
            Some("0123456789abcdef")
        );
        // No space at the end, where the sixteenth would have been one.
        assert_eq!(
            of("0123456789abcde fgh").as_deref(),
            Some("0123456789abcde")
        );
        assert_eq!(
            of("𠀀𠀀𠀀𠀀𠀀𠀀𠀀𠀀𠀀𠀀𠀀𠀀𠀀𠀀𠀀𠀀𠀀").map(|s| s.len()),
            Some(64)
        );
        for none in ["", "   ", "\n", "...", "- _", "\u{200b}"] {
            assert_eq!(of(none), None);
        }
        // By the rules once more, nothing changes.
        for s in ["a  b", "x\u{0}y z", "0123456789abcde fgh"] {
            assert_eq!(of(&of(s).unwrap()), of(s));
        }
    }

    #[test]
    fn only_bots_are_called_like_bots() {
        for (s, is) in [
            ("Bot Ada", true),
            ("bOTtle", true),
            ("\nBot", true),
            ("Robot", false),
            ("Bo", false),
        ] {
            assert_eq!(Name::of(s).unwrap().is_a_bots(), is, "{s}");
        }
        assert_eq!(format!("{:?}", Name::of("Quiet Otter")), "Some(a name)");
    }

    #[test]
    fn each_message_comes_back() {
        let name = Name::of("Zoë").unwrap();
        let mut b = [0; Called::MOST_BYTES];
        let len = Called { name }.write(&mut b);
        assert_eq!(Called::read(&b[..len]), Some(Some(Called { name })));
        assert_eq!(Called::read(&[CALLED, 0xff]), Some(None));
        assert_eq!(Called::read(&[1, 2]), None);
        let bot = IsBot { key: [7; 16] };
        assert!(IsBot::read(&bot.write()) == Some(bot) && IsBot::read(&bot.write()[..9]).is_none());

        let long = Name::of(&"𠀀".repeat(16)).unwrap();
        let all: Vec<_> = (0..40)
            .map(|i| (Id(i * 7), if i % 2 == 0 { name } else { long }))
            .collect();
        let mut b = vec![0; Names::MOST_BYTES];
        let len = Names::write(&mut b, all.iter().copied());
        assert!(
            Names::read(&b[..len])
                .unwrap()
                .list()
                .eq(all[..Names::MOST].iter().copied())
        );
        for cut in 1..len {
            assert!(Names::read(&b[..cut]).unwrap().list().count() < Names::MOST);
        }
        assert!(Names::read(&[]).is_none());
    }
}
