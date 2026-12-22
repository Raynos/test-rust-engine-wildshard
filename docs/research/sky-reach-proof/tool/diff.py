from PIL import Image; import numpy as np
D='/private/tmp/claude-501/s/418837297372/scratchpad/out/sky/shots/'
g=lambda n:np.asarray(Image.open(D+n+'.png').convert('RGB')).astype(float)
for s in ('air','km','mid','under','near'):
  e=g('solid-'+s); m=np.abs(e-e[5,5]).max(-1)>=14
  for o in ('orig','wide'):
    a=g(o+'-'+s); d=np.abs(e-a)[m]; print(s,o,'mean diff %.1f median %.1f'%(d.mean(),np.median(d)),'brightness orig %.0f export %.0f'%(a[m].mean(),e[m].mean()))
