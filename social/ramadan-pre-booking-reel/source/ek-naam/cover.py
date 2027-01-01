import cv2,numpy as np
R='/tmp/claude-0/s/889291220374/scratchpad/real/'; W,H=1080,1920
f=cv2.imread(R+'clips/t1_h/0008.png').astype(np.float32); x0=(f.shape[1]-W)//2; f=f[:, x0:x0+W]
z=1.10; f=cv2.warpAffine(f,np.float32([[z,0,(1-z)*430],[0,z,(1-z)*560]]),(W,H),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
y=np.arange(H)/H; g=np.clip((y-.50)/.34,0,1); g=(g*g*(3-2*g))[:,None,None]; f=f*(1-.80*g)+np.array([20,18,58],np.float32)*.80*g
def put(f,p,w,cy,col):
    l=cv2.imread(p,-1).astype(np.float32); ys,xs=np.where(l[...,3]>40); l=l[ys.min()-2:ys.max()+3,xs.min()-2:xs.max()+3]; h=int(l.shape[0]*w/l.shape[1]); l=cv2.resize(l,(w,h),interpolation=cv2.INTER_AREA if w<l.shape[1] else cv2.INTER_CUBIC); a=np.clip(l[...,3:]/255,0,1); X=(W-w)//2; Y=int(cy-h/2); s=np.zeros((H,W),np.float32); s[Y:Y+h,X:X+w]=a[...,0]; s=cv2.GaussianBlur(s,(0,0),16)[...,None]; f=f*(1-.55*s); f[Y:Y+h,X:X+w]=f[Y:Y+h,X:X+w]*(1-a)+np.array(col,np.float32)*a; return f
f=put(f,R+'tx/s1.png',800,1330,(236,247,255)); f=put(f,R+'tx/wm.png',290,1590,(255,255,255))
cv2.imwrite(R+'a/ek-naam-cover.jpg',f.clip(0,255).astype(np.uint8),[1,94]); cv2.imwrite(R+'a/pv/w.jpg',cv2.resize(f.clip(0,255).astype(np.uint8),(540,960),interpolation=cv2.INTER_AREA),[1,92])
