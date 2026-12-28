# shut.py JUDGE.txt... : the ways that a proof found shut, as TUNE's `open` takes them.
import json,re,sys
o=[]
for f in sys.argv[1:]:
    for m in re.finditer(r'SHUT way (?:there|back): from (\S+) to (\S+),',open(f).read()):
        w=[float(v) for v in (m[1]+','+m[2]).split(',')]
        if w not in o: o.append(w)
print(json.dumps(o))
