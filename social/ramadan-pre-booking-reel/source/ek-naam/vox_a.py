import sys,json,numpy as np; sys.path.insert(0,'/tmp/claude-0/s/889291220374/scratchpad/real'); import vox
C='/tmp/claude-0/s/889291220374/scratchpad/real/a/'; J={}
for k,f,tp,pw in (('ask','cl_bob_s2',.98,[.42]),('ans','a1_jon_s2',1.0,[.38])):
    a,m=vox.edit(f,tp,0,pw); J[k]=dict(dur=round(len(a)/48000,3),marks=m); np.save(C+k+'.npy',a); print(k,J[k])
json.dump(J,open(C+'talk.json','w'))
