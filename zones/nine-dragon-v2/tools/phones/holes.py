"""holes.py FULL.wspack NEW.wspack OLD.wspack OUT.json: would a phone look through a house where a stand-in steps back near by?
A stand-in is a plain front (home or block, with holes) before a real wall. In OLD it stood there from near by on (kind 200), in NEW it steps back (kind 220, or home 64 to 95).
Rays from outside onto each such front, two for each square metre: a hole is where FULL, the computers' pack, has something within 1 m behind it and NEW has nothing within 3 m.
Counts only what is still drawn at 86 m, where the stand-in is whole again. OUT: the points of the holes, for redress.py's fifth word: such a front keeps its stand-in."""
import json,struct,sys,os,ctypes
import numpy as np
RAY=ctypes.CDLL(os.path.join(os.path.dirname(os.path.abspath(__file__)),'ray.dylib')); pt=lambda a:a.ctypes.data_as(ctypes.c_void_p)
class Pack:
    def __init__(self,path):
        self.f=open(path,'rb'); h=self.f.read(16); n=struct.unpack('<I',h[8:12])[0]; self.json=json.loads(self.f.read(n)); self.base=(16+n+15)//16*16
    def arr(self,r,k,t='<f4'): self.f.seek(self.base+r['at']); return np.frombuffer(self.f.read(r['n']*k*4),t).reshape(-1,k)
    def parts(self):
        """each shape that stands still, with its material: triangles in the world, their normals, their kind; and whether it is a stand-in"""
        for i in self.json['instances']:
            mt=self.json['materials'][i['material']]; m=self.json['meshes'][i['mesh']]
            if i.get('mover') is not None or i.get('starts') or i['xf']['n']>400 or mt['name'] in('leaf','sky'): continue
            stand=mt['name'] in('home','block') and mt['alpha']=='mask' and abs(mt['surface']['params'][4])==1
            if not stand and (i.get('gone') or 1e9)<86: continue
            v=self.arr(m['pos'],3); ix=self.arr(m['idx'],1,'<u4').reshape(-1,3); kind=self.arr(m['extra'][0]['data'],m['extra'][0]['size'])[ix[:,0],0] if stand else None; nn=self.arr(m['nrm'],3)[ix[:,0]] if stand else None
            for x in self.arr(i['xf'],12).reshape(-1,3,4): yield stand,mt['name'],m['name'],(v@x[:,:3].T+x[:,3])[ix].astype('f4'),nn@x[:,:3].T if stand else None,kind
def behind(T,P,N):
    """how far behind each point the first thing is, up to 7 m"""
    lo,hi=T.min(1),T.max(1); far=np.full(len(P),np.inf,'f4'); cell=np.floor(P/24).astype(int)
    for c in np.unique(cell,axis=0):
        s=np.flatnonzero((cell==c).all(1)); V=np.ascontiguousarray(T[((hi>=c*24-8)&(lo<=c*24+32)).all(1)].reshape(-1,9)); t=np.zeros(len(s),'f4'); q=np.full(len(s),-1,'i4')
        if len(V): RAY.ray(ctypes.c_long(len(V)),pt(V),ctypes.c_long(len(s)),pt(np.ascontiguousarray(P[s]+N[s]*.6,'f4')),pt(np.ascontiguousarray(-N[s],'f4')),pt(np.full(len(s),8,'f4')),pt(t),pt(q),ctypes.c_int(0)); far[s]=np.where(q>=0,t-.6,np.inf)
    return far
full,new,old=map(Pack,sys.argv[1:4]); T=[];Q=[];N=[];M=[]
for stand,mat,name,t,nn,kind in new.parts():
    if not stand: T.append(t); continue
    g=(kind==220)|((mat=='home')&(kind>=64)&(kind<96)); T.append(t[~g]); Q.append(t[g]); N.append(nn[g]); M+=[name]*int(g.sum())
T,Q,N=map(np.concatenate,(T,Q,N)); N=N/np.linalg.norm(N,axis=1)[:,None]; M=np.array(M); near={}
for stand,mat,name,t,nn,kind in old.parts():
    if stand: near.update((tuple(c),k) for c,k in zip(np.round(t.mean(1),1).tolist(),kind.tolist()))
g=np.array([near.get(tuple(c))==200 for c in np.round(Q.mean(1),1).tolist()]); Q,N,M=Q[g],N[g],M[g]; area=np.linalg.norm(np.cross(Q[:,1]-Q[:,0],Q[:,2]-Q[:,0]),axis=1)/2
r=np.random.default_rng(1); k=np.repeat(np.arange(len(Q)),np.maximum(1,(area*2).astype(int))); u=r.random((len(k),2)); u=np.where(u.sum(1,keepdims=True)>1,1-u,u); P=Q[k,0]+(Q[k,1]-Q[k,0])*u[:,:1]+(Q[k,2]-Q[k,0])*u[:,1:]
phone=behind(T,P,N[k]); del T
comp=behind(np.concatenate([t for stand,_,_,t,_,_ in full.parts() if not stand]),P,N[k]); hole=(phone>3)&(comp<=1)
c=Q.mean(1); key=list(zip(M.tolist(),map(tuple,np.round(N).astype(int).tolist()),(np.round((c*N).sum(1)*2)/2).tolist())); ids={x:q for q,x in enumerate(dict.fromkeys(key))}; F=np.array([ids[x] for x in key]); bad=np.bincount(F[k],hole,len(ids)).astype(int)
print('step back newly:',len(ids),'fronts',int(area.sum()),'m2; points',len(P),', nothing within 3 m: phones',int((phone>3).sum()),'computers',int((comp>3).sum()),'; HOLES',int(hole.sum()),'points in',int((bad>0).sum()),'fronts')
json.dump(np.round(P[hole],2).tolist(),open(sys.argv[4],'w'))
