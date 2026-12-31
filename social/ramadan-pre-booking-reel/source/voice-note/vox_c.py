"""chosen takes for the voice-note reel -> c/*.npy + voice.json"""
import sys,json,numpy as np; sys.path.insert(0,'/tmp/claude-0/s/889291220374/scratchpad/real'); import vox
C='/tmp/claude-0/s/889291220374/scratchpad/real/c/'; n4=sys.argv[1]; J={}
def one(k,f,tp,pw,mk):
    a,m=vox.edit(f,tp,0,pw); M=mk(m); J[k]=dict(dur=round(len(a)/48000,3),marks=M,amp=vox.bars(a)); np.save(C+k+'.npy',a); print(k,f,J[k]['dur'],m)
one('n1','n1_bob_s2',1.03,[.28,.34,.28],lambda m:[[m[0][0],m[1][1]],m[2],[m[3][0],m[3][0]+1.25],[m[3][0]+1.28,m[3][1]]])
one('n2','n2_nina_s1',1.04,[.30,.34,.34],lambda m:m[:4])
one('n3','n3_jon_s2',1.03,[.26,.26,.34,.26],lambda m:[[m[0][0],m[1][1]],m[2],[m[3][0],m[4][0]+1.08],[m[4][0]+1.11,m[4][1]]])
one('n4',n4,1.,[.50,.24,.2],lambda m:[m[0],[m[1][0],m[-1][1]]])
one('n7','7_b1',1.04,[.28,.40,.26],lambda m:m)
json.dump(J,open(C+'voice.json','w'))
