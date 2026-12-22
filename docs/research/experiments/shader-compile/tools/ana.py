import json,re,collections
Z=['pine-hollow','cratefall','signal-dunes','brasscap','sky-reach','driftwood','nalati','mossgate']
def strip(s):
    s=re.sub(r'/\*.*?\*/','',s or '',flags=re.S); s=re.sub(r'//[^\n]*','',s); return s
def loops(s): return len(re.findall(r'\bfor\s*\(',s))
tot=collections.Counter(); allu={}
for z in Z:
    d=json.load(open(f'out/cap-{z}.json')); P=d['progs']; M=d['mats']
    u={}
    for p in P:
        q=u.setdefault(p['k'],dict(p,cls=collections.Counter(),mats=[]))
        for i in p['users']:
            m=M[i]; q['mats'].append(m)
            for c,n in m['cls'].items(): q['cls'][c]+=n
    kinds=collections.Counter()
    for m in M: kinds['shader' if m['shader'] else 'patched' if m['patched'] else 'node' if m['node'] else 'stock']+=1
    world=[q for q in u.values() if any(q['cls'][c] for c in ('world','mover','grass'))]
    fx=[q for q in u.values() if q['cls'] and not any(q['cls'][c] for c in ('world','mover','grass'))and q['cls']['fx']]
    actor=[q for q in u.values() if q['cls']and not any(q['cls'][c] for c in ('world','mover','grass','fx'))]
    fl=sorted(len(strip(q['f'])) for q in u.values()); vl=sorted(len(strip(q['v'])) for q in u.values())
    raw=sorted(len(q['f']or'')+len(q['v']or'') for q in u.values())
    wc=sorted(len(strip(q['f'])) for q in world)
    g=lambda a,p:a[min(len(a)-1,int(p*len(a)))] if a else 0
    print(z,'uniq',len(u),'mats',dict(kinds),'| world',len(world),'fx/sky',len(fx),'actor/backdrop',len(actor),'other',len(u)-len(world)-len(fx)-len(actor),'| FS chars med/p90/max',g(fl,.5),g(fl,.9),g(fl,1),'VS',g(vl,.5),g(vl,1),'| world FS',g(wc,.5),g(wc,1),'| disc',sum('discard' in (q['f']or'') for q in world),'tex med',g(sorted(len(re.findall(r'uniform\s+\w*\s*\w*sampler',strip(q['f']))) for q in world),.5),g(sorted(len(re.findall(r'uniform\s+\w*\s*\w*sampler',strip(q['f']))) for q in world),1))
    for k,q in u.items(): allu[(z,k)]=q
print('all unique',len(allu), 'cross-zone', len({k for _,k in allu}))
json.dump([{'zone':z,'k':k,'v':q['v'],'f':q['f'],'cls':dict(q['cls']),'names':sorted({m['name'] or m['eg'] for m in q['mats']})[:6],'types':sorted({m['type'] for m in q['mats']}),'transparent':any(m['transparent'] for m in q['mats']),'tris':q['tris'],'calls':q['calls']} for (z,k),q in allu.items()],open('out/all.json','w'))
