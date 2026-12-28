# pick.py CLEFTS.json OUT.json BASE=FOLDER/SET-SEED[,FOLDER/SET-SEED] NAME=LIDS.json:FOLDER/SET-SEED[,...] ...: for each cleft the form with which fewest walkers get stuck in it,
# by where they got stuck; none if today's is no worse. All forms must have done the same walks. Whoever is stuck over 5 m from every cleft is told apart.
import glob,json,re,sys
C=json.load(open(sys.argv[1])); names=[]; N={}; L={}; F={}; far={}
def stuck(sets):
    W=[]
    for s in sets.split(','):
        for f in sorted(glob.glob(s+'[0-9].txt')):
            o={}
            for m in re.finditer(r'try (\d+): STUCK [^\[]*\[(\S+), (\S+), (\S+)\]',open(f).read()): o[m[1]]=[float(v) for v in m.groups()[1:]]
            W+=o.values()
    return W
for a in sys.argv[3:]:
    n,v=a.split('=')
    if ':' in v: l,v=v.split(':'); L[n]=json.load(open(l)); F[n]=json.load(open(l.replace('json','full.json')))
    names.append(n); W=stuck(v); N[n]=[0]*len(C); far[n]=[]
    for p in W:
        d=[min(sum((a-b)**2 for a,b in zip(p,q))**.5 for q in g) for g in C]; k=min(range(len(d)),key=d.__getitem__)
        if d[k]<5: N[n][k]+=1
        else: far[n].append([round(x,1) for x in p])
base=names[0]; out,full,tot={},{},[0]*len(names)
for k in range(len(C)):
    v=[N[n][k] for n in names]; b=min(range(len(names)),key=lambda i:(v[i],i)); tot=[a+b2 for a,b2 in zip(tot,v)]
    print(f"cleft {k:2d} at {[round(x) for x in C[k][0][:3]]}: "+', '.join(f'{n} {x}' for n,x in zip(names,v))+f' -> {names[b]}')
    if names[b]!=base: key=f'spot {k}'; out[key]=L[names[b]].get(key,[]); full[key]=F[names[b]].get(key,[])
print('all',dict(zip(names,tot)),'best of each',sum(min(N[n][k] for n in names) for k in range(len(C)))); print('far from all',far)
json.dump(out,open(sys.argv[2],'w')); json.dump(full,open(sys.argv[2].replace('json','full.json'),'w'))
