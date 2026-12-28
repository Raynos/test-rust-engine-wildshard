# side.py FOLDER SEED BASE NEW [PARTS]: spot by spot, of the walks that both sets have done: how many walkers got stuck. A walk counts once.
import json,os,re,sys
d,seed,a,b=sys.argv[1:5]; P=int(sys.argv[5]) if len(sys.argv)>5 else 4; only=sys.argv[6].split(',') if len(sys.argv)>6 else None
S=[s for s in json.load(open(os.environ.get('STARTSFILE','starts.json')))['starts'] if not only or str(s[3]) in only]; tot={}; where={a:{},b:{}}
def read(f):
    st,last={},0
    if not os.path.exists(f): return st,0
    for l in open(f):
        m=re.search(r'try (\d+):',l)
        if m: last=max(last,int(m[1]))
        m=re.search(r'try (\d+): STUCK (.*?) at \[(\S+), (\S+), (\S+)\] after (\S+) s, start \[(\S+), (\S+), (\S+)\]',l)
        if m: st[tuple(float(v) for v in m.groups()[6:9])]=[float(v) for v in m.groups()[2:5]]
        if re.search(r'STUCK \d+ of',l): last=10**9
    return st,last
for p in range(P):
    mine=S[p::P]; A,la=read(f'{d}/{a}-{seed}{p}.txt'); B,lb=read(f'{d}/{b}-{seed}{p}.txt'); done=min(la,lb)
    # The start may have been moved: by the nearest start.
    def by(T):
        o={}
        for s,at in T.items():
            k=min(range(len(mine)),key=lambda i:sum((x-y)**2 for x,y in zip(mine[i],s))); o[k]=at
        return o
    A,B=by(A),by(B)
    for k,s in enumerate(mine[:done]):
        t=tot.setdefault(s[3],[0,0,0]); t[0]+=1; t[1]+=k in A; t[2]+=k in B
        if k in A: where[a].setdefault(s[3],[]).append(A[k])
        if k in B: where[b].setdefault(s[3],[]).append(B[k])
print(sum(t[0] for t in tot.values()),'walks each:',a,sum(t[1] for t in tot.values()),'stuck,',b,sum(t[2] for t in tot.values()))
print('; '.join(f'{n}: {t[1]}>{t[2]}'+('' if t[0]>=40 or only else f' ({t[0]})') for n,t in sorted(tot.items()))); json.dump(where,open(f'{d}/where.json','w'))
