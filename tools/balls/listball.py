"""python3 -I tools/balls/listball.py IN.large.wshard OUT.large.wshard lists.txt: gives lists of copies other metres or a WIDER ball, in the cook's own large file.
A list is asked for by the distance to its ball, so who stands inside has it at any detail. The new ball must hold the whole old one, so the copies stay inside.
Changed are the group's error and ball, those of the page that holds it, and the checksums of the two tables and of the root. Nothing else, or nothing is written.
Afterwards `cook check`, `renew`, `shown` and `relink` as after a cook: `renew` takes every box from here. OUT must not exist. Instead of the table its words can stand there themselves."""
import math, os, struct, sys
IV=[0x6A09E667,0xBB67AE85,0x3C6EF372,0xA54FF53A,0x510E527F,0x9B05688C,0x1F83D9AB,0x5BE0CD19]; PERM=[2,6,3,10,7,0,4,13,1,11,12,5,9,14,15,8]; M32=0xffffffff
ORD=[list(range(16))]
for _ in range(6): ORD.append([ORD[-1][k] for k in PERM])
def comp(cv,m,ctr,n,fl):
    v=cv+IV[:4]+[ctr&M32,ctr>>32,n,fl]
    for o in ORD:
        for a,b,c,d,x,y in ((0,4,8,12,0,1),(1,5,9,13,2,3),(2,6,10,14,4,5),(3,7,11,15,6,7),(0,5,10,15,8,9),(1,6,11,12,10,11),(2,7,8,13,12,13),(3,4,9,14,14,15)):
            A,B,C,D=v[a],v[b],v[c],v[d]
            A=(A+B+m[o[x]])&M32; D^=A; D=(D>>16|D<<16)&M32; C=(C+D)&M32; B^=C; B=(B>>12|B<<20)&M32
            A=(A+B+m[o[y]])&M32; D^=A; D=(D>>8|D<<24)&M32; C=(C+D)&M32; B^=C; B=(B>>7|B<<25)&M32
            v[a],v[b],v[c],v[d]=A,B,C,D
    return [v[i]^v[i+8] for i in range(8)]
def blake3(data):
    n=max(1,(len(data)+1023)//1024); stack=[]
    def node(i):   # the last block's words, held back so that the root flag can be set
        c=data[i*1024:(i+1)*1024]; cv=IV[:]; k=max(1,(len(c)+63)//64)
        for j in range(k):
            b=c[j*64:j*64+64]; m=list(struct.unpack('<16I',b+bytes(64-len(b)))); fl=(1 if j==0 else 0)|(2 if j==k-1 else 0)
            if j==k-1: return cv,m,i,len(b),fl
            cv=comp(cv,m,i,64,fl)
    cur=None
    for i in range(n):
        cur=node(i)
        if i==n-1: break
        cv=comp(*cur); t=i+1
        while t&1==0: cv=comp(IV[:],stack.pop()+cv,0,64,4); t>>=1
        stack.append(cv)
    while stack: cur=(IV[:],stack.pop()+comp(*cur),0,64,4)
    return struct.pack('<8I',*comp(cur[0],cur[1],cur[2],cur[3],cur[4]|8))
assert blake3(b'').hex().startswith('af1349b9f5f9a1a6') and blake3(bytes(i%251 for i in range(1025))).hex().startswith('d00278ae47eb27b34faecf67b4fe263f')
def main(a):
    src,out,words=a[0],a[1],a[2:] if ':' in a[2] else [l.split()[0] for l in open(a[2]) if l.strip() and l[0]!='#']; f=bytearray(open(src,'rb').read()); old=bytes(f)
    if os.path.exists(out): sys.exit('is there already')
    root=struct.unpack_from('<I',f,12)[0]; C=[(struct.unpack_from('<4sHHIIII',f,o),o) for o in range(256,root,48)]; f32=lambda x: struct.unpack('<f',struct.pack('<f',x))[0]
    part=lambda tag: sorted((c[1],c[3]|c[4]<<32,c[5],c[6],o) for c,o in C if c[0]==tag)
    G=[at+i*64 for _,at,_,n,_ in part(b'GRUP') for i in range(n)]; P=[at+i*48 for _,at,_,n,_ in part(b'PTAB') for i in range(n)]; K=1000.5
    page={}
    for p in P:
        if f[p+36]==3: page.setdefault(struct.unpack_from('<I',f,p+24)[0],[]).append(p)
    seen=set(); touched=[]
    for w in words:
        q=w.split(':'); ball=[float(x) for x in q[0].split(',')]; fr,to=float(q[1]),float(q[2]); wide=[float(x) for x in q[3].split(',')] if len(q)>3 else None
        hit=[i for i in page if all(abs(x-y)<.2 for x,y in zip(struct.unpack_from('<4f',f,G[i]),ball)) and abs(struct.unpack_from('<f',f,G[i]+16)[0]*K-fr)<1]
        if len(hit)!=1 or hit[0] in seen: sys.exit(f'{w}: {len(hit)} lists are like that, not one (or named twice)')
        i=hit[0]; seen.add(i); g=G[i]; s=struct.unpack_from('<4f',f,g); e=struct.unpack_from('<f',f,g+16)[0]
        for p in page[i]:
            if struct.unpack_from('<f',f,p+40)[0]!=e or (wide and struct.unpack_from('<4f',f,p)!=s): sys.exit(f'{w}: its page says something else than the list: not a file this knows')
        spots=[]
        if to!=fr:
            b=struct.pack('<f',f32(to)/f32(K)); f[g+16:g+20]=b; spots.append((g+16,4))
            for p in page[i]: f[p+40:p+44]=b; spots.append((p+40,4))
        if wide:
            gap=math.dist(wide[:3],s[:3])+s[3]
            if gap>wide[3]: sys.exit(f'{w}: the new ball needs a radius of {gap:.2f} to hold the old one')
            b=struct.pack('<4f',*wide); f[g:g+16]=b; spots.append((g,16))
            for p in page[i]: f[p:p+16]=b; spots.append((p,16))
        touched+=spots; print(f'list {i}: ball {[round(x,1) for x in s]}{" -> "+str(wide) if wide else ""}, {e*K:.0f} -> {to:.0f} m')
    for tag in (b'GRUP',b'PTAB'):
        for _,at,ln,n,o in part(tag): f[o+32:o+48]=blake3(bytes(f[at:at+ln]))[:16]; touched.append((o+32,16))
    h=bytes(f[:224])+bytes(32)+bytes(f[256:root]); f[224:256]=blake3(h); touched.append((224,32))
    ok=set(k for a,n in touched for k in range(a,a+n)); odd=[k for i in range(0,len(f),4096) if f[i:i+4096]!=old[i:i+4096] for k in range(i,min(i+4096,len(f))) if f[k]!=old[k]]
    if len(f)!=len(old) or not all(k in ok for k in odd): sys.exit('something else changed')
    open(out,'wb').write(f); print(len(words),'lists,',len(odd),'bytes differ, checksums among them; nothing else')
main(sys.argv[1:])
