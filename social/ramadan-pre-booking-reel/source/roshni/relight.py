"""Night model of the neighbourhood: split each still into moonlight and window light, switch windows on one by one, move the camera with depth."""
import os,sys,numpy as np,cv2,onnxruntime as ort
R='/tmp/claude-0/s/889291220374/scratchpad/real'; sys.path.insert(0,R)
cv2.setNumThreads(2)
W,H=1080,1920; MW,MH=1242,2208                       # working size: 15% room for camera moves
ss=lambda x:(lambda y:y*y*(3-2*y))(np.clip(x,0,1))
lin=lambda x:np.power(np.clip(x,0,1),2.2,dtype=np.float32); gam=lambda x:np.power(np.clip(x,0,None),1/2.2,dtype=np.float32)
def prep(n,mix=.75):
    """Full HD plate + depth, cached"""
    f=f'{R}/r/{n}_hi.png'; d=f'{R}/r/{n}_d.npy'
    im=cv2.imread(f'{R}/st/{n}.png')
    if not os.path.exists(f):
        from up import esr
        e=cv2.resize(esr(im,2),(MW,MH),interpolation=cv2.INTER_AREA); b=cv2.resize(im,(MW,MH),interpolation=cv2.INTER_LANCZOS4).astype(np.float32); cv2.imwrite(f,(e*mix+b*(1-mix)).clip(0,255).astype(np.uint8))
    if not os.path.exists(d):
        o=ort.SessionOptions(); o.intra_op_num_threads=2; s=ort.InferenceSession(R+'/depth/da2s.onnx',o,providers=['CPUExecutionProvider']); x=cv2.resize(im,(406,714),interpolation=cv2.INTER_AREA)[...,::-1].astype(np.float32)/255; x=((x-[.485,.456,.406])/[.229,.224,.225]).transpose(2,0,1)[None].astype(np.float32)
        y=s.run(None,{s.get_inputs()[0].name:x})[0][0]; y=(y-np.percentile(y,1))/(np.percentile(y,99)-np.percentile(y,1)); np.save(d,y.clip(0,1).astype(np.float32))
    hi=cv2.imread(f); y=np.load(d); g=cv2.cvtColor(hi,cv2.COLOR_BGR2GRAY).astype(np.float32)/255
    y=cv2.resize(y,(MW,MH),interpolation=cv2.INTER_CUBIC); y=cv2.dilate(y,np.ones((7,7),np.uint8)); y=gf(g,y,14,1e-3); return hi,y.clip(0,1)
def gf(I,p,r,e):
    b=lambda x:cv2.blur(x,(2*r+1,2*r+1)); mI,mp=b(I),b(p); a=(b(I*p)-mI*mp)/(b(I*I)-mI*mI+e); c=mp-a*mI; return b(a)*I+b(c)
AMB=np.array([.115,.47,1.],np.float32); RHO=.30        # window light (b,g,r, linear); red over blue in plain moonlight
MOON=np.array([1.30,.92,.52],np.float32)               # colour of what is left in a dark window
def split(hi,fill=1.,wfill=.10):
    """photo -> moonlight M, window light A (M+A = photo). Dark windows stay dark, walls and street keep their moonlight"""
    x=lin(hi.astype(np.float32)/255); a=((x[...,2]-RHO*x[...,0])/(AMB[2]-RHO*AMB[0])).clip(0,None); a=np.minimum(a,np.minimum(x[...,1]/AMB[1]*1.25,x[...,2])); A=a[...,None]*AMB; A=np.minimum(A,x); M=x-A
    pane=ss((x[...,2]-.30)/.22)*ss((x[...,2]-x[...,0]*3.2)/(x[...,2]+.02)/.35)*ss((x[...,1]-.10)/.12); pane=cv2.GaussianBlur(cv2.dilate(pane.astype(np.float32),np.ones((5,5),np.uint8)),(0,0),1.6)[...,None]
    red=ss((x[...,2]-3.6*np.maximum(x[...,1],x[...,0]))/(x[...,2]+.02)/.25)*(1-pane[...,0]); red=cv2.dilate(red.astype(np.float32),np.ones((5,5),np.uint8)); L=x.mean(2,keepdims=True); M=M*(1-pane)+pane*L*wfill*MOON
    if fill>0:                                            # give lamplit walls and ground the moonlight of their neighbours
        k=8; h,w=M.shape[0]//k,M.shape[1]//k; rs=lambda q:cv2.resize(q,(w,h),interpolation=cv2.INTER_AREA); m,al,pn=rs(M),rs(A)[...,2],rs(pane[...,0]); frac=al/(al+m[...,0]*1.6+.01); rd=rs(red); lit=ss((frac-.20)/.28)*(1-pn); wt=(1-lit)*(1-pn)*(1-rd)**3*np.clip(m[...,0]/.02,.05,1)+1e-3
        g=lambda q,s_:cv2.GaussianBlur(q,(0,0),s_); n1,n2=[g(wt,s_) for s_ in (9,30)]; f1=g(m*wt[...,None],9)/n1[...,None]; f2=g(m*wt[...,None],30)/n2[...,None]; c=ss(n1/.18)[...,None]; F=f1*c+f2*(1-c); up=lambda q:cv2.resize(q,(M.shape[1],M.shape[0]),interpolation=cv2.INTER_CUBIC)
        q=(up(g(lit.astype(np.float32),1.1)).clip(0,1)*(1-pane[...,0])*(1-red))[...,None]; L1=L[...,0]*(1-pane[...,0]); tex=(L[...,0]/np.maximum(g(L1,16)/np.maximum(g(1-pane[...,0],16),.05),2e-3)).clip(.30,1.45)[...,None]; M=M*(1-q)+up(F)*tex*q*fill
    M=np.clip(M,0,None); return M.astype(np.float32),(x-M).astype(np.float32)
def panes(A,th=.30,amin=25,join=9):
    v=A[...,2]; m=(v>th).astype(np.uint8); m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((join,join),np.uint8)); n,l,s,c=cv2.connectedComponentsWithStats(m); k=[i for i in range(1,n) if s[i,4]>=amin]; return l,[(c[i][0],c[i][1],s[i,4]) for i in k],k
class Lights:
    """gain per window group; pts = list of (x,y) seeds, t = switch-on times"""
    def __init__(s,pts,t,sig=7,scale=4):
        s.sc=scale; w,h=MW//scale,MH//scale; m=np.full((h,w),255,np.uint8); s.t=np.asarray(t,np.float32); s.sig=sig
        lab=np.zeros((h,w),np.int32); 
        for i,(x,y) in enumerate(pts): cv2.circle(m,(int(x/scale),int(y/scale)),1,0,-1)
        yy,xx=np.mgrid[0:h,0:w].astype(np.float32); P=np.asarray(pts,np.float32)/scale; best=np.full((h,w),1e9,np.float32)
        for i,(x,y) in enumerate(P):
            x0,x1,y0,y1=0,w,0,h; d=(xx-x)**2+((yy-y)*1.0)**2; q=d<best; best[q]=d[q]; lab[q]=i
        s.lab=lab
    def gain(s,t,rise=.16,over=.28):
        u=t-s.t; g=np.where(u<=0,0,(1-np.exp(-np.clip(u,0,9)/rise*2.2))*(1+over*np.exp(-np.clip(u,0,9)/.30))).astype(np.float32); G=cv2.GaussianBlur(g[s.lab],(0,0),s.sig); return cv2.resize(G,(MW,MH),interpolation=cv2.INTER_LINEAR)
_yy,_xx=np.mgrid[0:H,0:W].astype(np.float32)
def cam(img,dep,cx=0.,cy=0.,zoom=1.,dz=0.,d0=.5,ox=0.,oy=0.):
    """cx,cy in px for the nearest layer; zoom of the frame; dz extra zoom for near things"""
    k=MW/W/1.0; X=(_xx-W/2-ox); Y=(_yy-H/2-oy); s=1/zoom; u=X*s+MW/2; v=Y*s+MH/2; D=cv2.remap(dep,u,v,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)-d0
    for _ in range(2): q=s/(1+dz*D); u=X*q+MW/2-cx*D; v=Y*q+MH/2-cy*D; D=cv2.remap(dep,u,v,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)-d0
    q=s/(1+dz*D); u=X*q+MW/2-cx*D; v=Y*q+MH/2-cy*D; return cv2.remap(img,u,v,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
def bloom(x,A,s=(10,34),g=(.10,.16)):
    b=cv2.resize(A,(W//4,H//4),interpolation=cv2.INTER_AREA); o=x
    for q,k in zip(s,g): o=o+cv2.resize(cv2.GaussianBlur(b,(0,0),q),(W,H),interpolation=cv2.INTER_LINEAR)*k
    return o
