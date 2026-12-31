"""Light reel frames. python comp.py out a b | python comp.py still t1 t2 ..."""
import sys,os,json,numpy as np,cv2
H0=os.path.dirname(os.path.abspath(__file__)); R=H0+'/..'; sys.path[:0]=[H0,R]
from relight import *
import tl; FPS=30
cfg=json.load(open(H0+'/lights.json'))                       # per scene: points, switch-on times, camera
cl=lambda x,a=0.,b=1.:float(min(b,max(a,x))); s1=lambda x:(lambda y:y*y*(3-2*y))(cl(x)); eo=lambda x:1-(1-cl(x))**3
def pre(p): a=cv2.imread(p,-1).astype(np.float32); return a[...,:3],a[...,3:]/255
class Scene:
    def __init__(s,n):
        s.c=cfg[n]; hi,s.dep=prep(s.c['still']); M,A=split(hi,fill=s.c.get('fill',1.)); s.moon=s.c.get('moon',1.); X=M+A; w0=ss((np.abs(A).max(2)/(X.max(2)+.012)-.05)/.15).astype(np.float32); w0=cv2.dilate(w0,np.ones((5,5),np.uint8)); w=np.maximum(cv2.GaussianBlur(w0,(0,0),12),cv2.GaussianBlur(w0,(0,0),1.2))[...,None]; s.M=(M*s.moon).astype(np.float32); s.A=(A+M*(1-s.moon)*w).astype(np.float32); s.L=Lights(s.c['pts'],s.c['t'],sig=s.c.get('sig',7)); s.amb=s.c.get('amb',1.); s.box=[]
        s.hang=None
        if 'hang' in s.c:                                      # the moon on its thread: lift it off the sky so it can swing
            x0,y0,x1,y1=s.c['hang'][:4]; C8=hi[y0:y1,x0:x1]; f=C8.astype(np.float32); m=((f[...,2]>f[...,0]*.80)&(f[...,2]>70)).astype(np.uint8); m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((5,5),np.uint8)); th=np.zeros_like(m); ax,ay,bx,by=s.c['hang'][4:8]; cv2.line(th,(int(ax-x0),int(ay-y0)),(int(bx-x0),int(by-y0)),1,9); m=cv2.dilate(np.maximum(m,th),np.ones((9,9),np.uint8)); sky=cv2.inpaint(C8,m,7,cv2.INPAINT_TELEA); sky=np.where(cv2.dilate(m,np.ones((15,15),np.uint8))[...,None]>0,cv2.GaussianBlur(sky,(0,0),9),sky); d=lin(f/255)-lin(sky.astype(np.float32)/255); d*=cv2.GaussianBlur(cv2.dilate(m,np.ones((5,5),np.uint8)).astype(np.float32),(0,0),2)[...,None]; s.dep=s.dep.copy(); s.dep[:y1+40]=np.minimum(s.dep[:y1+40],.02); s.hang=(x0,y0,x1,y1,lin(sky.astype(np.float32)/255)*s.moon,d,ax-x0,ay-y0-60)
        r=np.random.default_rng(len(n)+ord(n[-1])); k=s.c.get('dust',46); s.p=np.c_[r.uniform(0,W,k),r.uniform(0,H,k),r.uniform(.6,3.2,k),r.uniform(-9,9,k),r.uniform(-14,-3,k),r.uniform(.05,.34,k),r.uniform(0,6.3,k)]
    def draw(s,t,u,lift=0.):
        """t seconds on the reel clock, u 0..1 through the scene"""
        c=s.c; g=s.L.gain(t); X=s.M+s.A*g[...,None]*s.amb
        for b in c.get('boxes',[]): X=gift(X,b,t,g)
        if s.hang:
            x0,y0,x1,y1,sky,d,px,py=s.hang; a=1.7*np.sin(2*np.pi*(t-tl.S4)/3.9+.6)*np.exp(-(t-tl.S4)*.05); M_=cv2.getRotationMatrix2D((px,py),a,1.); q=cv2.warpAffine(d,M_,(x1-x0,y1-y0),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE); h_,w_=y1-y0,x1-x0; gl=cv2.resize(cv2.GaussianBlur(cv2.resize(np.clip(q,0,None),None,fx=.25,fy=.25,interpolation=cv2.INTER_AREA),(0,0),13),(w_,h_)); wx=ss(np.minimum(np.arange(w_),np.arange(w_)[::-1])/110.)[None,:,None]; wy=ss(np.arange(h_)[::-1]/110.)[:,None,None]; X=X.copy(); q=q*np.array([1.0,1.16,1.62],np.float32); X[y0:y1,x0:x1]=np.clip(sky+q,0,None)+gl*np.array([.6,1.,1.5],np.float32)*(wx*wy).astype(np.float32)*.42
        a,b=c['cam']; e=u if c.get('lin') else s1(u)*.5+u*.5; q=[a[i]+(b[i]-a[i])*e for i in range(4)]; Y=cam(X,s.dep,q[0],q[1],q[2],q[3],c.get('d0',.5),*(lambda o:o if not isinstance(o[0],list) else [o[0][j]+(o[1][j]-o[0][j])*e for j in (0,1)])(c.get('off',[0,0]))); hot=np.clip(Y-.35,0,None); Y=bloom(Y,hot,g=c.get('bloom',(.16,.22)))
        lvl=float(g.mean()); 
        for x,y,z,vx,vy,o,ph in s.p:
            X0=(x+vx*t*1.2)%W; Y0=(y+vy*t*1.2)%H; tw=.6+.4*np.sin(t*1.7+ph); r_=int(z*3+2); x0,y0=int(X0),int(Y0)
            if r_<x0<W-r_ and r_<y0<H-r_: yy,xx=np.mgrid[-r_:r_+1,-r_:r_+1]; k=np.exp(-(xx**2+yy**2)/(z*z))[...,None]*o*tw*(.25+.75*lvl)*.5; Y[y0-r_:y0+r_+1,x0-r_:x0+r_+1]+=k*np.array([.35,.68,1.],np.float32)
        return np.clip(Y,0,4)
_g=None
def gift(X,b,t,g):
    """a small red gift box lands on the doorstep; b = x,y (foot), size, time"""
    global _g
    if _g is None: c,a=pre(H0+'/box.png'); _g=(lin(c/255),a)
    x,y,s,t0=b[:4]; bl=b[4] if len(b)>4 else 0; u=(t-t0)/.34
    if u<=0: return X
    c,a=_g; fall=(1-cl(u))**2; hop=0 if u<1 else .10*abs(np.sin((u-1)*np.pi*1.6))*np.exp(-(u-1)*2.4); sq=1 if u<1 else 1-.07*np.exp(-(u-1)*5)*np.cos((u-1)*9); w=int(s); h=int(s*c.shape[0]/c.shape[1]*sq); C=cv2.resize(c,(w,h),interpolation=cv2.INTER_AREA); al=cv2.resize(a.squeeze(),(w,h),interpolation=cv2.INTER_AREA)[...,None]
    dy=int(fall*s*2.2+hop*s); x0,y0=int(x-w/2),int(y-h-dy); m=cl(u*3); sh=np.zeros(X.shape[:2],np.float32); cv2.fillPoly(sh,[np.int32([[x,y+w*.035],[x-w*.54,y-w*.235],[x,y-w*.5],[x+w*.54,y-w*.235]])],1.); s2=np.zeros_like(sh); cv2.ellipse(s2,(int(x),int(y-w*.17)),(int(w*.62),int(w*.27)),0,0,360,1.,-1); k=int(max(3,w*.10))|1; Y1,Y2,X1,X2=max(0,int(y-w)),min(MH,int(y+w)),max(0,int(x-w*1.2)),min(MW,int(x+w*1.2)); q=1-(1-cv2.GaussianBlur(sh[Y1:Y2,X1:X2],(0,0),w*.026+fall*w*.12)*(.66-.45*fall)*m)*(1-cv2.GaussianBlur(s2[Y1:Y2,X1:X2],(0,0),w*.09+fall*w*.1)*(.34-.2*fall)*m); X=X.copy(); X[Y1:Y2,X1:X2]*=(1-q[...,None])
    if bl: p=int(bl*3)+1; C=cv2.GaussianBlur(cv2.copyMakeBorder(C,p,p,p,p,cv2.BORDER_REPLICATE),(0,0),bl); al=cv2.GaussianBlur(cv2.copyMakeBorder(al,p,p,p,p,cv2.BORDER_CONSTANT,value=0),(0,0),bl)[...,None]; x0-=p; y0-=p; w+=2*p; h+=2*p       # the near boxes sit in front of the focus
    a0,b0,a1,b1=max(0,y0),max(0,x0),min(MH,y0+h),min(MW,x0+w); 
    if a1<=a0 or b1<=b0: return X
    gl=g[a0:a1,b0:b1,None]; L=np.array([.25,.17,.20],np.float32)+np.array([.30,.62,1.0],np.float32)*gl*.62; P=C[a0-y0:a1-y0,b0-x0:b1-x0]*L; Q=al[a0-y0:a1-y0,b0-x0:b1-x0]*m; X[a0:a1,b0:b1]=X[a0:a1,b0:b1]*(1-Q)+P*Q; return X
_S={}
def sc(n):
    if n not in _S: _S.clear() if len(_S)>1 else None; _S[n]=Scene(n)
    return _S[n]
_L={}
def text(f,k,y,t,t0,t1=None,s0=.965,h=26):
    if t<t0: return f
    if k not in _L: _L[k]=pre(f'{R}/tx/{k}.png')
    c,al=_L[k]; u=t-t0; o=s1(u/.45)*(1-(s1((t-t1)/.35) if t1 else 0)); 
    if o<=0: return f
    s=s0+(1-s0)*eo(u/1.1); hh=c.shape[0]; M=np.float32([[s,0,(1-s)*W/2],[0,s,y+(1-s)*hh/2+h*(1-eo(u/.8))]]); a=cv2.warpAffine(al.squeeze(),M,(W,H),flags=cv2.INTER_LINEAR); 
    b=cv2.GaussianBlur(cv2.resize(a,(W//4,H//4),interpolation=cv2.INTER_AREA),(0,0),7); b=cv2.resize(b,(W,H),interpolation=cv2.INTER_LINEAR); f=f*(1-.42*b[...,None]*o); return f*(1-a[...,None]*o)+np.array([232,246,255],np.float32)*a[...,None]*o
G=None
def grain(f,i,k=3.6):
    global G
    if G is None: r=np.random.default_rng(5); G=[cv2.GaussianBlur(r.standard_normal((H+64,W+64)).astype(np.float32),(0,0),.75)*k for _ in range(3)]
    a,b=(i*37)%60,(i*53)%60; return f+G[i%3][a:a+H,b:b+W,None]
yy=np.linspace(-1,1,H)[:,None]; xx=np.linspace(-1,1,W)[None]; VIG=(1-.30*np.clip((xx**2*.55+yy**2*.75)-.25,0,1))[...,None].astype(np.float32)
def shade(top): return (1-top*(1-ss((np.arange(H)/H)/.42)))[:,None,None].astype(np.float32)
SCN=[('r1',0.,tl.S2),('r2',tl.S2,tl.S3),('r3',tl.S3,tl.S4),('r4',tl.S4,tl.END)]; XF=.42
def pic(n,a,b,t):
    S=sc(n); f=S.draw(t,(t-a)/(b-a))
    if n=='r1':
        d=sum(4.5*np.sin((t-k)*2*np.pi*13)*np.exp(-(t-k)*16) for k in tl.KNOCK if 0<=t-k<.3)       # the knock shakes the little street
        if abs(d)>.05: f=cv2.warpAffine(f,np.float32([[1,0,0],[0,1,d]]),(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    return gam(f)*255*VIG*shade(S.c.get('shade',.25))
def frame(i):
    t=i/FPS; k=[j for j,q in enumerate(SCN) if q[1]-(XF/2 if j else 0)<=t][-1]; f=pic(*SCN[k],t)
    if k and t<SCN[k][1]+XF/2: u=s1((t-SCN[k][1]+XF/2)/XF); f=pic(*SCN[k-1],t)*(1-u)+f*u
    V=tl.V; m=lambda q,j: getattr(tl,'V'+q[1])+V[q]['marks'][j][0]-.10 if q in V else getattr(tl,'V'+q[1])+j*1.1
    for q,ls,out in (('r1',(('b1a',cfg['ty'][0]),('b1b',cfg['ty'][0]+175)),tl.S2),('r2',(('b2a',cfg['ty'][1]),('b2b',cfg['ty'][1]+175)),tl.S3),('r3',(('b3a',cfg['ty'][2]),('b3b',cfg['ty'][2]+175)),tl.S4),('r4',(('b4a',cfg['ty'][3]),('b4b',cfg['ty'][3]+175)),tl.CARD)):
        for j,(n,y) in enumerate(ls): f=text(f,n,y,t,m(q,cfg['idx'][q][j]),out-.30)
    if t>tl.CARD:
        c=t-tl.CARD; u=s1(c/.8); b=cv2.resize(cv2.GaussianBlur(cv2.resize(f,(W//4,H//4),interpolation=cv2.INTER_AREA),(0,0),.01+6.5*u),(W,H),interpolation=cv2.INTER_CUBIC); g=b.max(2,keepdims=True); yv=np.linspace(0,1,H)[:,None,None]; red=np.array([42,36,176],np.float32)*(1-yv)*.98+np.array([26,22,118],np.float32)*yv+np.array([.06,.17,.62],np.float32)*np.clip(g-30,0,None)*.62; f=f*(1-u)+(b*.05+red*.95)*u
        e=cv2.imread(f'{R}/e/b/{min(int(c*FPS),cfg["ncard"]-1):04d}.png',-1).astype(np.float32); a=e[...,3:]/255; f=f*(1-a)+e[...,:3]*a
    if t>tl.END-.4: f=f*(1-s1((t-tl.END+.4)/.4))
    return grain(f,i)
if __name__=='__main__':
    if sys.argv[1]=='still':
        for a in sys.argv[2:]: i=int(float(a)*FPS); cv2.imwrite(f'{H0}/pv/f{a}.jpg',frame(i).clip(0,255).astype(np.uint8),[1,93])
    elif sys.argv[1]=='pipe':
        for i in range(int(sys.argv[2]),int(sys.argv[3])): f=frame(i); sys.stdout.buffer.write(f.clip(0,255).astype(np.uint8).tobytes())
    else:
        o=sys.argv[1]; os.makedirs(o,exist_ok=True)
        for i in range(int(sys.argv[2]),int(sys.argv[3])):
            p=f'{o}/{i:05d}.png'
            if not os.path.exists(p): cv2.imwrite(p,frame(i).clip(0,255).astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,1])
