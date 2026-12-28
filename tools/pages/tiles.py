"""tiles.py OUTPUT CODE ALLOWED ZONE...: judges what `phone --tiles-fit` said. The zones named may lack texture tiles on a large screen, in flight only,
and only while that pool allows exactly ALLOWED tiles. With another pool this is red, so that the exception doesn't outlive its reason."""
import re, sys
path, code, allowed, *may = sys.argv[1:]
lines = re.findall(r'^(BLURS|fits ) (\S+) +(\S+) +\| tiles +\d+ of +(\d+) .*most tiles (.*)$', open(path).read(), re.M)
large = {l[3] for l in lines if l[1] == 'large'}
wrong = [] if lines and code in ('0', '1') else [f'the program ended with {code} and named {len(lines)} zones']
if large - {allowed}: wrong.append(f'the large pool allows {", ".join(sorted(large))} tiles and not {allowed} any more: take the exception for {" ".join(may)} out of publish.sh')
blurs = [l for l in lines if l[0] == 'BLURS']
if code == '1' and not blurs: wrong.append('the program is red and names no zone')
for _, screen, zone, _, where in blurs:
    if screen == 'large' and zone in may and where.startswith('in flight'): print(f'KNOWN  {zone}: its textures get blurred for moments of a fast flight on a large screen, until 52.1')
    else: wrong.append(f'{zone} on {screen}: {where}')
for w in wrong: print('WRONG ', w)
sys.exit(bool(wrong))
