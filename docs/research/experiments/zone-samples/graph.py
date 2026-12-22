import json,glob,os,collections
own=collections.defaultdict(set); allg={}
for z in sorted(os.listdir('x')):
    l=json.load(open(f'x/{z}/sections/look/look.json')).get('look',{}) if os.path.exists(f'x/{z}/sections/look/look.json') else {}
    fam=collections.Counter(); n=[];ops=collections.Counter()
    for k,m in l.get('materials',{}).items():
        f=m.get('family'); fam[f]+=1
        if f=='graph' and 'file' in m:
            p=glob.glob(f"x/{z}/blobs/*/{m['file']}*")
            if not p: fam['graph-missing']+=1; continue
            own[m['file']].add(z); g=json.load(open(p[0])); allg[m['file']]=(z,k,g); n.append(os.path.getsize(p[0]))
    print(z,dict(fam),'graph bytes',min(n) if n else 0,max(n) if n else 0,sum(n))
print('distinct graphs',len(own),'shared',sum(1 for v in own.values() if len(v)>1))
z,k,g=next(iter(allg.values())); print(z,k,json.dumps(g)[:3000])
json.dump({h:[z,k,g] for h,(z,k,g) in allg.items()},open('graphs.json','w'))
