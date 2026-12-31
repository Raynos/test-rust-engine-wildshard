"""lists.py FILE.wshard(old form, major 2) EYE_X,Y,Z [X,Y,Z,R ...]: the lists of copies of a finished file. For each thing that leaves and stands within R of a place: from where it thins and is gone, up to how many metres
its list is loaded, the list's ball, and whether an eye sees it on a computer (1,964 rows), a phone in High (585) and in Low (390). A list is loaded while: distance to its ball < its metres * rows / 1964 (format::lod).
Without places: how many copies of things that leave are gone from the list before they are gone by their own rule, by form."""
import struct, sys, math
from compression import zstd
PAGE=16384
def read(path):
    b=open(path,'rb').read(); assert b[:8]==b'WSHARD2\n' and struct.unpack_from('<H',b,8)[0]==2, 'not the old form: '+repr(b[:12]); root=struct.unpack_from('<I',b,12)[0]; C={}
    for o in range(256,root,48): tag,part,fl,lo,hi,ln,cnt=struct.unpack_from('<4sHHIIII',b,o); C[tag,part]=(lo|hi<<32,ln,cnt)
    def rec(tag,size): return [b[a+i*size:a+(i+1)*size] for p in (0,1) if (tag,p) in C for a,_,n in [C[tag,p]] for i in range(n)]
    global MODELS
    MODELS=[struct.unpack_from('<4f',m)+(struct.unpack_from('<I',m,48)[0],) for m in rec(b'MODL',64)]
    groups=[struct.unpack_from('<4f2f',g) for g in rec(b'GRUP',64)]; pages=rec(b'PTAB',48); segs=rec(b'SEGS',48); geom=[C[b'GEOM',p][0] for p in (0,1) if (b'GEOM',p) in C]; lists=[]
    need={}
    for i,p in enumerate(pages):
        if p[36]==3: need.setdefault(struct.unpack_from('<I',p,16)[0],[]).append(i)
    for s,ps in need.items():
        lo,hi,stored,raw,first,n,codec,tier=struct.unpack_from('<4II2xBB'.replace('4II','IIIII').replace('2x','H'),segs[s]); at=lo|hi<<32
        d=b[at:at+stored]
        if codec: d=zstd.decompress(d)
        o=0; out=[]
        for k in range(n):
            if codec!=1: out.append(d[o:o+PAGE]); o+=PAGE; continue
            if d[o]==0: out.append(d[o+1:o+1+PAGE]); o+=1+PAGE; continue
            h=d[o+1:o+65]; cl=struct.unpack_from('<H',h,14)[0]; pn,tn=struct.unpack_from('<HH',h,22); out.append(None); o+=1+64+cl*64+pn*23+tn*3
        assert o==len(d),(o,len(d),s)
        for i in ps:
            q=out[i-first]; kind=q[0]; rn=struct.unpack_from('<H',q,14)[0]; ro,io=struct.unpack_from('<HH',q,16); cn=struct.unpack_from('<H',q,22)[0]; g=struct.unpack_from('<I',pages[i],24)[0]
            runs=[struct.unpack_from('<HHHBBff',q,ro+16*j) for j in range(rn)]
            lists.append((groups[g],runs,[struct.unpack_from('<3f',q,io+32*j) for j in range(cn)],[struct.unpack_from('<3H',q,io+20+32*j) for j in range(cn)],[struct.unpack_from('<3h',q,io+12+32*j) for j in range(cn)]))
    return lists
def ball(m,pos,scale,rot):
    x,y,z,r,_=MODELS[m]; s=[struct.unpack('<e',struct.pack('<H',v))[0] for v in scale]; v=[x*s[0],y*s[1],z*s[2]]; a,b,c=[k/32767 for k in rot]; w=math.sqrt(max(0,1-a*a-b*b-c*c))
    t=[2*(b*v[2]-c*v[1]),2*(c*v[0]-a*v[2]),2*(a*v[1]-b*v[0])]
    return [pos[0]+v[0]+w*t[0]+b*t[2]-c*t[1],pos[1]+v[1]+w*t[1]+c*t[0]-a*t[2],pos[2]+v[2]+w*t[2]+a*t[1]-b*t[0]],r*max(map(abs,s))
if __name__=='__main__':
    L=read(sys.argv[1]); K=float(sys.argv[2]) if len(sys.argv)>2 and ',' not in sys.argv[2] else None
    print(len(L),'lists,',sum(len(l[2]) for l in L),'copies, runs',sum(len(l[1]) for l in L)); print(L[0][0],L[0][1][:3],L[0][2][:2])
