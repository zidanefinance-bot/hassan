"""smooth.py shot...: looks for jumps (movement or light) between neighbouring frames of a finished shot"""
import sys,glob,cv2,numpy as np
cv2.setNumThreads(2)
for s in sys.argv[1:]:
    F=sorted(glob.glob(f'a/clips/{s}/*.png')); P=None; M=[]; L=[]; D=cv2.DISOpticalFlow_create(1); dup=0
    for p in F:
        g=cv2.cvtColor(cv2.resize(cv2.imread(p),(277,480),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2GRAY)
        if P is not None:
            f=np.linalg.norm(D.calc(P,g,None),axis=2); M.append(float(np.quantile(f,.98))*4); L.append(float(np.abs(g.astype(np.float32)-P).mean())); dup+=L[-1]<.02
        P=g
    M=np.array(M); L=np.array(L); k=np.argsort(-L)[:3]; md=np.median(L); print(s,len(F),'move/frame px median',round(float(np.median(M)),2),'max',round(float(M.max()),2),'| light change median',round(float(md),2),'biggest',[(int(i),round(float(L[i]),2)) for i in k],'same frames',dup,flush=True)
