"""addlamps.py FULL.wspack IN.wspack OUT.wspack BARE.json [MAXM]: the small lamps that the phones' pack lost come back, nearest to a way first.
BARE.json: rows [metres to the nearest eye, rays, [x,y,z] middle of an 8 m cell, what is there]. Only rows up to MAXM metres. A lamp = its glow (lantern, glow) and its body (stuff) of the computers' pack.
Copies of a thing: each copy with glow in such a cell comes back, unless the phones have one there already. Merged glows (little, once): only the whole connected pieces that touch such a cell.
Nothing in the pack is changed or taken away; existing meshes are used again where the shape is the same."""
import json,struct,sys,re,collections,numpy as np
FULL,IN,OUT,BARE=sys.argv[1:5]; MAXM=float(sys.argv[5]) if len(sys.argv)>5 else 1e9
GLOW=('lantern','glow'); GONE={'glow':(110,88),'body':(90,72)}
def opened(F):
    f=open(F,'rb');h=f.read(16);n=struct.unpack('<I',h[8:12])[0];j=json.loads(f.read(n));B=(16+n+15)//16*16; return f,h,j,B
A,B=opened(FULL),opened(IN); a,j=A[2],B[2]
def arr(p,r,k,t='<f4'): p[0].seek(p[3]+r['at']); return np.frombuffer(p[0].read(r['n']*k*4),t).reshape(-1,k)
rows=[r for r in json.load(open(BARE)) if r[0]<=MAXM]; C=np.array([r[2] for r in rows],float); far=np.array([r[0] for r in rows]); print('spots',len(rows),'up to',MAXM,'m')
B[0].seek(0,2); size=B[0].tell()-B[3]; end=size+(-size)%16; more=[]
def put(v):
    global end
    b=np.ascontiguousarray(v).tobytes(); k=end; b+=bytes(-len(b)%16); more.append(b); end+=len(b); return k
def mats(j): return [j['materials'][i['material']]['name'] for i in j['instances']]
ma,mb=mats(a),mats(j)
matof={}
for q,m in enumerate(j['materials']): matof.setdefault(m['name'],q)
matof['stuff']=0
have=collections.defaultdict(list) # copies the phones have, by thing
base=lambda n: re.sub(r' (glow|stuff\d*|lantern|awning)$','',n)
meshat={}
for q,i in enumerate(j['instances']):
    n=j['meshes'][i['mesh']]['name']
    meshat.setdefault(n,[]).append(i['mesh'])
    if mb[q] in GLOW: have[base(n)].append(arr(B,i['xf'],12)[:,[3,7,11]])
have={k:np.concatenate(v) for k,v in have.items()}
def close(P): return (np.abs(P[:,None]-C[None])<4.6).all(2)
def same(x,y): # the same shape in both packs?
    return x['pos']['n']==y['pos']['n'] and x['idx']['n']==y['idx']['n'] and np.array_equal(arr(A,x['pos'],3),arr(B,y['pos'],3)) and np.array_equal(arr(A,x['idx'],1,'<u4'),arr(B,y['idx'],1,'<u4'))
def mesh_in(q):
    x=a['meshes'][q]
    for k in meshat.get(x['name'],[]):
        if same(x,j['meshes'][k]): return k,0
    y={'name':x['name']}; n=0
    for k,c,t in (('pos',3,'<f4'),('nrm',3,'<f4'),('col',4,'<f4'),('idx',1,'<u4')):
        if k in x: v=arr(A,x[k],c,t); y[k]={'at':put(v),'n':x[k]['n']}; n+=v.nbytes
    y['extra']=[{**e,'data':{'at':put(arr(A,e['data'],e['size'])),'n':e['data']['n']}} for e in x.get('extra',[])]
    j['meshes'].append(y); k=len(j['meshes'])-1; meshat.setdefault(x['name'],[]).append(k); return k,x['idx']['n']//3
things=collections.defaultdict(lambda:collections.defaultdict(list)); merged=[]
for q,i in enumerate(a['instances']):
    if i.get('mover') is not None or i.get('starts'): continue
    n=a['meshes'][i['mesh']]['name']
    if ma[q] in GLOW:
        if i['xf']['n']==1 and re.search(r'(little|once) glow',n): merged.append(q)
        else: things[base(n)]['glow'].append(q)
    elif ma[q] in('stuff','outer'): things[base(n)]['body'].append(q)
new=[]; tri=[0,0]; copies=[0,0]; covered=np.zeros(len(C),bool)
def add(mesh,mat,xf,tint,what,like):
    i={'mesh':mesh,'material':mat,'space':0,'xf':{'at':put(xf.astype('<f4')),'n':len(xf)//1 if xf.ndim==2 else 1}}
    if tint is not None: i['tint']={'at':put(tint),'n':len(tint)}
    i.update(kind='static',far='none',gone=GONE[what][0],thin=GONE[what][1],shade=False,casts=False,solid=False)
    if like.get('rounder'): i['rounder']=like['rounder']
    new.append(i)
for name,p in things.items():
    for q in p['glow']:
        i=a['instances'][q]; m=a['meshes'][i['mesh']]; v=arr(A,m['pos'],3); ix=arr(A,m['idx'],1,'<u4').reshape(-1,3); mid=(v.min(0)+v.max(0))/2; X=arr(A,i['xf'],12); W=np.einsum('nij,j->ni',X.reshape(-1,3,4)[:,:,:3],mid)+X[:,[3,7,11]]
        near=close(W); w=np.flatnonzero(near.any(1)&((i.get('gone') or 1e9)>=100))
        if name in have and len(w): w=w[[np.linalg.norm(have[name]-X[k,[3,7,11]],axis=1).min()>.3 for k in w]]
        if not len(w): continue
        covered|=near[w].any(0); T=arr(A,i['tint'],4) if 'tint' in i else None
        k,t=mesh_in(i['mesh']); tri[0]+=t; copies[0]+=len(w); tri[1]+=len(w)*(m['idx']['n']//3)
        add(k,matof[ma[q]],X[w],T[w] if T is not None else None,'glow',i); O=X[w][:,[3,7,11]]
        done=np.zeros(len(w),bool)
        for b in p['body']:
            ib=a['instances'][b]; Xb=arr(A,ib['xf'],12); R=lambda x:x.reshape(-1,3,4)[:,:,:3]; Rg,Rb=R(X[w]),R(Xb)
            # glow and body have each their own middle: the step between them is the same in every copy's own frame, so the commonest step is the right one
            ai,bi=np.nonzero(np.abs(Rg[:,None]-Rb[None]).max((2,3))<.002); step=Xb[bi][:,[3,7,11]]-O[ai]; ok=np.linalg.norm(step,axis=1)<6; ai,bi,step=ai[ok],bi[ok],step[ok]
            if not len(ai): continue
            loc=np.einsum('nji,nj->ni',Rg[ai],step)/np.maximum((Rg[ai]**2).sum(1),1e-9); u,c=np.unique(np.round(loc,1),axis=0,return_counts=True); best=u[c.argmax()]; ok=(np.abs(loc-best).max(1)<.11)&~done[ai]
            hit=np.unique(bi[ok]); 
            if c.max()<max(1,len(w)//2) or not len(hit): continue
            done[ai[ok]]=True; d=None
            Tb=arr(A,ib['tint'],4) if 'tint' in ib else None; kb,t=mesh_in(ib['mesh']); tri[0]+=t; add(kb,matof['stuff'],Xb[hit],Tb[hit] if Tb is not None else None,'body',ib); copies[1]+=len(hit)
for q in merged:
    i=a['instances'][q]; m=a['meshes'][i['mesh']]; v=arr(A,m['pos'],3); ix=arr(A,m['idx'],1,'<u4').reshape(-1,3); X=arr(A,i['xf'],12).reshape(3,4); P=v@X[:,:3].T+X[:,3]
    if not close(P[ix].mean(1)).any(): continue
    _,w=np.unique(np.round(v,3),axis=0,return_inverse=True); w=w.reshape(-1); r=np.arange(w.max()+1) # connected pieces
    for _ in range(400):
        t=r[w[ix]].min(1); o=r.copy(); np.minimum.at(r,w[ix].ravel(),np.repeat(t,3)); r=r[r]
        if (o==r).all(): break
    piece=r[w[ix[:,0]]]; c=close(P[ix].mean(1)); keep=np.isin(piece,np.unique(piece[c.any(1)]))
    if m['name'] in meshat: continue # the phones have (some of) this one
    covered|=c.any(0); u,inv=np.unique(ix[keep],return_inverse=True); y={'name':m['name'],'pos':{'at':put(v[u]),'n':len(u)},'nrm':{'at':put(arr(A,m['nrm'],3)[u]),'n':len(u)},'col':{'at':put(arr(A,m['col'],4)[u]),'n':len(u)},'idx':{'at':put(inv.reshape(-1).astype('<u4')),'n':int(keep.sum())*3},'extra':[{**e,'data':{'at':put(arr(A,e['data'],e['size'])[u]),'n':len(u)}} for e in m.get('extra',[])]}
    j['meshes'].append(y); tri[0]+=int(keep.sum()); tri[1]+=int(keep.sum()); T=arr(A,i['tint'],4) if 'tint' in i else None; add(len(j['meshes'])-1,matof[ma[q]],X.reshape(1,12),T,'glow',i)
j['instances']+=new
print('instances added',len(new),'glow copies',copies[0],'bodies',copies[1],'; triangles stored anew',tri[0],', drawn with all copies (glow)',tri[1],'; spots with a lamp again',int(covered.sum()),'of',len(C),', within 20 m',int((covered&(far<20)).sum()),'of',int((far<20).sum()))
text=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode(); start=(16+len(text)+15)//16*16
if OUT=='-': sys.exit()
with open(OUT,'xb') as g:
    g.write(B[1][:8]+struct.pack('<I',len(text))+B[1][12:16]+text+bytes(start-16-len(text))); B[0].seek(B[3])
    while d:=B[0].read(1<<24): g.write(d)
    g.write(bytes(-size%16)+b''.join(more))
