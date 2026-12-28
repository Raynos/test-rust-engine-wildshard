# unpack.py LARGE.wshard OUT.solid: the solid shapes of a cooked large file, as bin/solid writes them from a pack.
import sys,struct
f=open(sys.argv[1],'rb').read(); assert f[:7]==b'WSHARD2'
def entry(tag):
    i=f.find(tag,0,8192); assert i>0; return i
for t in b'SOLI',b'SOLD': i=entry(t); print(t,i,f[i:i+48].hex(' ',4))
def part(tag): i=entry(tag); o,n=struct.unpack_from('<QI',f,i+8); return f[o:o+n]
t,p=part(b'SOLI'),part(b'SOLD'); open(sys.argv[2],'wb').write(b'WSSOLID1'+struct.pack('<Q',len(t))+t+p); print(len(t),len(p))
