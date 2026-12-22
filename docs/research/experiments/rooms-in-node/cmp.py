import json,os
d='/private/tmp/claude-501/s/418837297372/scratchpad/rooms-as-code/'
for r in ['pine-hollow','cratefall','signal-dunes','brasscap','sky-reach','driftwood','nalati','mossgate']:
    a=json.load(open(d+'bun-out/out-%s.json'%r)); b=json.load(open(d+'out-%s.json'%r))
    print(r,b['runtime'],'same hash' if a['hash']==b['hash'] else 'DIFFERENT',*[(k,a.get(k),b.get(k)) for k in ['meshes','uniqueTris','placedTris','colliders','randomCalls','peakRssMB'] if a.get(k)!=b.get(k)], sum(v for v in b['times'].values() if isinstance(v,(int,float))))
