# Clusters of places that hold somebody (>= 1 of 9) and of the walkers who got stuck: within 5 m of each other they are one spot.
import re,sys,json
P=[]
for l in open(sys.argv[1] if len(sys.argv)>1 else 'wet-out/holds.txt'):
    m=re.match(r'\s+HOLDS (\d) of 9 at (\S+) (\S+) (\S+)',l)
    if m and abs(float(m[3]))<1e4 and int(m[1]): P.append((float(m[2]),float(m[3]),float(m[4]),int(m[1])))
if len(sys.argv)<3:
    for i in 1,2,3:
        for l in open(f'wet-out/walks-{i}.txt'):
            m=re.search(r'STUCK .* at \[(\S+), (\S+), (\S+)\] after',l)
            if m: P.append((*map(float,m.groups()),99))
left=set(range(len(P))); G=[]
while left:
    s=[left.pop()]; g=[]
    while s:
        i=s.pop(); g.append(i); near=[j for j in left if sum((P[i][k]-P[j][k])**2 for k in range(3))<25]
        for j in near: left.remove(j)
        s+=near
    G.append(g)
G.sort(key=lambda g:-sum(min(P[i][3],9) for i in g)); print(len(P),'places in',len(G),'spots')
for n,g in enumerate(G):
    lo=[min(P[i][k] for i in g) for k in range(3)]; hi=[max(P[i][k] for i in g) for k in range(3)]
    print(f"{n:2d} {len(g):3d} places, held {sum(min(P[i][3],9) for i in g if P[i][3]<99):3d}, walkers {sum(P[i][3]==99 for i in g)}: x {lo[0]:.1f}..{hi[0]:.1f} y {lo[1]:.1f}..{hi[1]:.1f} z {lo[2]:.1f}..{hi[2]:.1f}")
json.dump([[P[i] for i in g] for g in G],open('spots.json','w'))
