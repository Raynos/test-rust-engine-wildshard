import subprocess,glob,os,json,collections,hashlib,struct
for z in sorted(os.listdir('x')):
    fs=[f for f in glob.glob(f'x/{z}/**/*',recursive=True) if f.rsplit('.',1)[-1] in('png','jpg','webp')]
    seen=set();u=[]
    for f in fs:
        h=hashlib.md5(open(f,'rb').read()).hexdigest()
        if h not in seen: seen.add(h);u.append(f)
    if not u: continue
    o=subprocess.run(['identify','-format','%w %h\n']+u,capture_output=True,text=True).stdout.split('\n')
    d=[tuple(map(int,l.split())) for l in o if len(l.split())==2]
    px=sum(a*b for a,b in d); c=collections.Counter(max(a,b) for a,b in d)
    print(z,len(d),'MPx',round(px/1e6,1),'raw MB w/mips',round(px*4*1.33/1e6),'max',max(c),'>=1024:',sum(v for k,v in c.items() if k>=1024), 'non-square/non-po2',sum(1 for a,b in d if a!=b or a&(a-1)), dict(sorted(c.items())[-5:]))
