"""leaveout.py IN.wspack OUT.wspack NAMEPART: a pack without one drawn thing and its shape, for Southgate's lip (src/lip.ts). All other bytes stay; the numbers
of the shapes behind it move down by one. It stops if the name fits more than one shape, or if something else uses it."""
import json,struct,sys,shutil
a,b,name=sys.argv[1:]; f=open(a,'rb'); h=f.read(16); assert h[:8]==b'WSPACK1\n'; n=struct.unpack_from('<I',h,8)[0]; p=json.loads(f.read(n)); start=-(-(16+n)//16)*16
k=[i for i,m in enumerate(p['meshes']) if name in m['name']]; assert len(k)==1,k; k=k[0]; used=[i for i in p['instances'] if i['mesh']==k]; print('shape',k,p['meshes'][k]['name'],'things',len(used)); assert len(used)==1 and not any(c['mesh']==k for c in p['colliders'])
keys=set()
def walk(o,path):
    if isinstance(o,dict):
        for q,v in o.items():
            if q in('mesh','meshes') and path: keys.add(path+'.'+q)
            walk(v,path+'.'+q if path else q)
    elif isinstance(o,list):
        for v in o[:20000]: walk(v,path+'[]')
walk(p,''); print('who names a shape:',sorted(keys))
assert keys<={'instances[].mesh','colliders[].mesh'},keys
at=p['instances'].index(used[0]); other={q for i in p.keys() if isinstance(p[i],list) for v in p[i][:5000] if isinstance(v,dict) for q in v if 'instance' in q}; print('thing',at,'of',len(p['instances']),'; fields that name things:',other)
if other: assert all(not c.get('instances') or isinstance(c['instances'],int) and False or True for c in p['colliders']); print('colliders with it:',[c for c in p['colliders'] if 'instances' in c][:3])
del p['instances'][at]; del p['meshes'][k]
for l in('instances','colliders'):
    for i in p[l]:
        if i['mesh']>k: i['mesh']-=1
for c in p['colliders']:
    q=c.get('instances')
    if isinstance(q,int): assert q!=at; c['instances']=q-(q>at)
    elif q is not None: raise SystemExit('colliders name things in another way: '+str(q)[:80])
t=json.dumps(p,separators=(',',':'),ensure_ascii=False).encode(); g=open(b,'wb'); g.write(b'WSPACK1\n'+struct.pack('<I',len(t))+h[12:16]+t); g.write(bytes(-g.tell()%16)); f.seek(start); shutil.copyfileobj(f,g,1<<24); g.close()
