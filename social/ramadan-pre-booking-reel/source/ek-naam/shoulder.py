"""Team picture: takes the hand off her shoulder. Warehouse wall above the shoulder, her own scarf across it."""
import cv2,numpy as np
R='/tmp/claude-0/s/889291220374/scratchpad/real/'; a=cv2.imread(R+'hi/s3.png').astype(np.float32); H,W=a.shape[:2]; rng=np.random.default_rng(5)
def poly(p,soft):
    m=np.zeros((H*2,W*2),np.uint8); cv2.fillPoly(m,[np.round(np.array(p,float)*2).astype(np.int32)],255,cv2.LINE_AA); m=cv2.resize(m,(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)/255; return cv2.GaussianBlur(m,(0,0),soft)[...,None] if soft else m[...,None]
Y,X=np.mgrid[0:H,0:W].astype(np.float32)
# wall: the clean strip just above the arm, mirrored down
sy=np.where(Y>820,820-(Y-820)*.48,Y); sx=np.maximum(X,1010+ (X-1010)*.0)*(X<1010)+X*(X>=1010)
wall=cv2.remap(a,sx.astype(np.float32),sy.astype(np.float32),cv2.INTER_LINEAR); wall=cv2.GaussianBlur(wall,(0,0),1.2)
# scarf: the band on the other side, mirrored, falling with the shoulder
T=np.array([(985,862),(994,874),(1003,883),(1016,891),(1030,898),(1044,906),(1056,917),(1066,932),(1080,956)],float)
top=np.interp(np.arange(W),T[:,0],T[:,1]); top=cv2.GaussianBlur(top.astype(np.float32)[None],(0,0),3)[0]
S=np.array([(892,908),(905,900),(925,891),(945,883),(965,877),(985,873)],float); mx=2*975-np.arange(W); src_top=np.interp(mx,S[:,0],S[:,1])
k=1.25; sy=(Y-top[None])*k+src_top[None]; sc=cv2.remap(a,np.tile(mx[None].astype(np.float32),(H,1)),sy.astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT)
dep=np.clip((Y-top[None])/30,0,1)[...,None]; sc=sc*(1.0-.30*dep)
edge=np.clip((Y-top[None])/3.2+.5,0,1)[...,None]
# near the neck her scarf band simply runs on: take it from a little further along the band
bd=cv2.remap(a,X-40,Y+13+6.5*np.clip((Y-884)/26,0,1),cv2.INTER_CUBIC); fx=993+(Y-866)*.30; l=np.clip((X-fx)/5+.5,0,1)[...,None]; fold=np.exp(-((X-fx+1)/3.)**2)[...,None]
body=bd*(1-l)+sc*l; body=body*(1-.34*fold); new=wall*(1-edge)+body*edge
# soft contact shade where the scarf leaves the neck
sh=np.exp(-(((X-996)/10)**2+((Y-868)/14)**2))[...,None]; new=new*(1-.28*sh*edge)
M=poly([(1001.5,813),(1014,814),(1034,824),(1052,836),(1068,856),(1079,884),(1079,912),(1077,938),(1067,933),(1058,922),(1047,912),(1036,908),(1024,905),(1010,911),(1001,914),(992,921),(980,918),(969,912),(967,898),(974,886),(987,874),(989,866),(994.5,860),(995.5,848),(996.5,836),(998,824)],1.1)
g=cv2.GaussianBlur(rng.normal(0,1,(H,W)).astype(np.float32),(0,0),.8)[...,None]*1.6
o=a*(1-M)+(new+g)*M; o=o.clip(0,255).astype(np.uint8); cv2.imwrite(R+'hi/s3c.png',o); cv2.imwrite(R+'st/e3bc.png',cv2.resize(o,(576,1024),interpolation=cv2.INTER_AREA))
c=np.hstack([a.clip(0,255).astype(np.uint8)[680:1040,780:1080],o[680:1040,780:1080]]); cv2.imwrite(R+'a/pv/w.jpg',cv2.resize(c,None,fx=2.6,fy=2.6,interpolation=cv2.INTER_CUBIC),[1,93])
