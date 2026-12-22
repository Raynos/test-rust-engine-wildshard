import json
d='/private/tmp/claude-501/s/418837297372/scratchpad/rooms-as-code/'
for r in ['cratefall','sky-reach','driftwood','brasscap','signal-dunes','pine-hollow','mossgate','nalati']:
    o=json.load(open(d+'out-%s.json'%r)); print('==',r)
    for k,v in o.items():
        if k in('by','emitted','touches','files'): continue
        print('  ',k,json.dumps(v)[:450])
