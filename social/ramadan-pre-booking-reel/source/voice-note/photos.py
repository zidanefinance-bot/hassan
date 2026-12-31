"""phone photos for the chats: crop, a little light, sharper"""
import sys,cv2,numpy as np; sys.path.insert(0,'/tmp/claude-0/s/889291220374/scratchpad/real'); import up,os
J={'n1':('st/n1.png',(0,92,602,696),1.12),'n2':('st/n2b.png',None,1.0),'n3':('st/n3b.png',None,1.0)}
for k in sys.argv[1:]:
    f,c,g=J[k]; a=cv2.imread(f)
    if c: x,y,w,h=c; a=a[y:y+h,x:x+w]
    e=up.esr(a); w=1280; h=round(a.shape[0]*w/a.shape[1]); e=cv2.resize(e,(w,h),interpolation=cv2.INTER_AREA); b=cv2.resize(a,(w,h),interpolation=cv2.INTER_LANCZOS4).astype(np.float32); o=(e*.6+b*.4)/255; o=np.clip(o,0,1)**(1/g); o=(o*255).clip(0,255); cv2.imwrite(f'st/{k}p.jpg',o.astype(np.uint8),[1,95]); print(k,o.shape)
