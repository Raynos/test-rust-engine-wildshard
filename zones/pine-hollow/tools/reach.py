"""The page's own rule for a list of copies, for every count about lists: is it asked for from this eye?
The streamer measures to the BOX round the list's ball, not to the ball (`box_dist` in crates/stream/src/pos.rs, asked by `wanted` in load.rs): towards the box's corners a list reaches up to 1.7 times its radius.
What the page adds for its lead (seconds at top speed) isn't in here, so a list may come sooner than this says, never later. `python3 -I reach.py` runs the test: the formula in the Rust source, and four pictures of 29 December 2026."""
import math, os, re, sys
def box_dist(ball, eye): return math.hypot(*(max(0, abs(eye[k] - ball[k]) - ball[3]) for k in range(3)))
def goes_below(ball, metres, eye, rows):
    """The land detail under which the list isn't asked for; 0: it's always asked for. `rows`: 327.68 on a phone, 163.84 with the smallest store."""
    return box_dist(ball, eye) / (metres * rows / 1964)
def asked(ball, metres, eye, rows, land): d = box_dist(ball, eye); return d == 0 or d < metres * rows / 1964 * land
# What pages showed, at rest or with nothing moving for 40 s, on the smallest store: list, metres, eye, land detail there, was it drawn?
MOUTH = (106.3, -50.2, 10.1)
SEEN = [('98217010, the market\'s broad stair', (-46.9, -114.56, -18.22, 152.61), 188, MOUTH, .4544, True), ('98217010, the hall\'s side', (113.23, -24.45, -85.04, 63.96), 520, MOUTH, .4544, False),
        ('the file before, the hall\'s side', (113.4, -24.8, -74.4, 74.6), 520, MOUTH, .447, True), ('98217010, the market\'s back wall', (25.47, -46.53, -21.64, 23.24), 170, MOUTH, .4544, False)]
if __name__ == '__main__':
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../..'); flat = lambda f: re.sub(r'\s+', ' ', open(os.path.join(root, f)).read())
    pos, load = flat('crates/stream/src/pos.rs'), flat('crates/stream/src/load.rs')
    for a in 'let dx = (b[0] - p[0]).max(p[0] - b[3]).max(0.0);', 'let dy = (b[1] - p[1]).max(p[1] - b[4]).max(0.0);', 'let dz = (b[2] - p[2]).max(p[2] - b[5]).max(0.0);', '(dx * dx + dy * dy + dz * dz).sqrt()': assert a in pos, 'box_dist is another now: ' + a
    for a in 'let all_round = eye - ((reach * self.cfg.lead_mul + lead).min(held) + keep);', '(gap <= 0.0, gap.abs())': assert a in load, '`wanted` is another now: ' + a
    for what, ball, metres, eye, land, drawn in SEEN: assert asked(ball, metres, eye, 163.84, land) == drawn, what
    ball = SEEN[0][1]; assert math.dist(ball[:3], MOUTH) - ball[3] > 188 * 163.84 / 1964 * .4544, 'the ball itself would say no here: that was the mistake'
    print('the rule is the page\'s:', len(SEEN), 'pictures and the source agree')
