"""Voice-note reel: phone screens, the pull back to the table, the last words, the end card. python comp.py out a b (frames a..b at 30 fps -> out/%05d.jpg) | python comp.py still t1 t2 ..."""
import sys,os,json,numpy as np,cv2
cv2.setNumThreads(1); H0=os.path.dirname(os.path.abspath(__file__)); R=H0+'/..'
import tl; T=tl.T; FPS=30; W,H=1080,1920
cl=lambda x,a=0.,b=1.:min(b,max(a,x)); ss=lambda x:(lambda y:y*y*(3-2*y))(cl(x)); eo=lambda x:1-(1-cl(x))**3
def spr(t,f=2.,z=.74):
    if t<=0: return 0.
    w=2*np.pi*f; d=w*np.sqrt(1-z*z); return 1-np.exp(-z*w*t)*(np.cos(d*t)+z*w/d*np.sin(d*t))
def rd(p): a=cv2.imread(p,-1); return a
def pre(a): a=a.astype(np.float32); al=a[...,3:]/255; return a[...,:3],al
class Table:
    """the phone on the table: photo, and where its screen is"""
    def __init__(s):
        s.im=cv2.imread(R+'/c/table.jpg'); s.q=json.load(open(R+'/c/table.json')); s.x,s.y,s.w,s.h=s.q['rect']; s.r=s.q['radius']; s.k0=1080/s.w; s.k1=s.q.get('end',.60)*H/s.h
        s.cx,s.cy=s.x+s.w/2,s.y+s.h/2
    def view(s,u):
        """u 0..1: screen fills the frame -> phone on the table"""
        k=s.k0*(s.k1/s.k0)**u; oy=0*(1-u)+s.q.get('dy',0)*u; return k,W/2-s.cx*k,H/2-s.cy*k+oy
    def draw(s,ui,u,dx=0,glow=1.):
        k,ax,ay=s.view(u); M=np.float32([[k,0,ax],[0,k,ay]]); bg=cv2.warpAffine(s.im,M,(W,H),flags=cv2.INTER_AREA if k<1 else cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT).astype(np.float32)
        kk=s.w*k/1080; hh=s.h*k; uh=hh/kk; oy=(ui.shape[0]-uh)/2; N=np.float32([[kk,0,ax+s.x*k+dx],[0,kk,ay+s.y*k-oy*kk]]); sc=cv2.warpAffine(cv2.GaussianBlur(ui,(0,0),max(.01,.42/kk)) if kk<.8 else ui,N,(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
        m=np.zeros((H*2,W*2),np.uint8); X0,Y0,X1,Y1=[v*2 for v in (ax+s.x*k+dx,ay+s.y*k,ax+(s.x+s.w)*k+dx,ay+(s.y+s.h)*k)]; r=s.r*k*2
        P=[]; 
        for cx_,cy_,a0 in ((X1-r,Y0+r,-90),(X1-r,Y1-r,0),(X0+r,Y1-r,90),(X0+r,Y0+r,180)):
            for a in np.linspace(a0,a0+90,14): P.append([cx_+r*np.cos(np.radians(a)),cy_+r*np.sin(np.radians(a))])
        cv2.fillPoly(m,[np.round(np.array(P)*16).astype(np.int32)],255,cv2.LINE_AA,4); m=(cv2.resize(m,(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)/255)[...,None]
        if u>.02:
            g=cv2.GaussianBlur(cv2.resize(sc*m,(W//8,H//8),interpolation=cv2.INTER_AREA),(0,0),9); bg=bg+cv2.resize(g,(W,H),interpolation=cv2.INTER_LINEAR)*.30*glow*(1-m)
        return bg*(1-m)+sc*m
_tb=None; _L={}
def L(f):
    if f not in _L: _L[f]=pre(rd(f))
    return _L[f]
def put(f,img,al,x,y,s=1.,o=1.):
    h,w=img.shape[:2]; M=np.float32([[s,0,x+(1-s)*w/2],[0,s,y+(1-s)*h/2]]); a=cv2.warpAffine(al.squeeze(),M,(W,H),flags=cv2.INTER_LINEAR)[...,None]*o; c=cv2.warpAffine(img,M,(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE); return f*(1-a)+c*a
G=None
def grain(f,i):
    global G
    if G is None: r=np.random.default_rng(3); G=[cv2.GaussianBlur(r.standard_normal((H+64,W+64)).astype(np.float32),(0,0),.8)*3.2 for _ in range(3)]
    a=(i*37)%60; b=(i*53)%60; return f+G[i%3][a:a+H,b:b+W,None]
def frame(i,ui=H0+'/ui',card=R+'/e/c'):
    global _tb
    t=i/FPS; pull=T['pull']; ln=T['line']; cd=T['card']
    if t<pull: a=cv2.imread(f'{ui}/{i:04d}.jpg').astype(np.float32); return a[210:210+H] if a.shape[0]>H else a
    if _tb is None: _tb=Table()
    last=int(np.floor((ln+.9)*FPS)); U=cv2.imread(f'{ui}/{min(i,last):04d}.jpg'); u=ss((t-pull)/2.6); dx=0
    for b in T['stack']:
        v=t-b
        if 0<=v<.40: dx+=np.sin(v*2*np.pi*24)*3.0*(1-v/.40)*u
    f=_tb.draw(U,u,dx)
    if t>ln:                                             # the table goes soft behind the words
        q=ss((t-ln)/.7); b=cv2.resize(cv2.GaussianBlur(cv2.resize(f,(W//4,H//4),interpolation=cv2.INTER_AREA),(0,0),.01+7*q),(W,H),interpolation=cv2.INTER_CUBIC); f=(f*(1-q)+b*q)*(1-.58*q)
        a=t-T['w1']; c,al=L(R+'/tx/c1.png'); f=put(f,c,al,0,620-18*(1-eo(a/.7)),.96+.04*eo(a/.9),ss(a/.45)) if a>0 else f
        a=t-T['w2']; c,al=L(R+'/tx/c2.png'); f=put(f,c,al,0,860-18*(1-eo(a/.7)),.96+.04*eo(a/.9),ss(a/.45)) if a>0 else f
    a=t-T['msg']
    if a>0:                                              # one last message, and it opens
        c,al=L(H0+'/final.png'); s=spr(a,1.9,.74); y=1330; g=t-cd; k=eo(g/.5) if g>0 else 0
        if k<1: f=put(f,c,al,0,y+(1-s)*420,1-.03*np.sin(np.pi*cl((g+.12)/.24)),cl(a/.1)*(1-ss(g/.12)) if g>0 else cl(a/.1))
        if g>0:
            C=cv2.imread(f'{card}/{min(int(g*FPS),T["ncard"]-1):04d}.png',-1)[...,:3].astype(np.float32); x0,y0,x1,y1=44*(1-k),(y+60)*(1-k),1036+44*k,(y+276)*(1-k)+1920*k; r=52*(1-k); m=np.zeros((H,W),np.uint8); cv2.rectangle(m,(int(x0+r),int(y0)),(int(x1-r),int(y1)),255,-1); cv2.rectangle(m,(int(x0),int(y0+r)),(int(x1),int(y1-r)),255,-1)
            for q in ((x0+r,y0+r),(x1-r,y0+r),(x0+r,y1-r),(x1-r,y1-r)): cv2.circle(m,(int(q[0]),int(q[1])),max(0,int(r)),255,-1,cv2.LINE_AA)
            m=(cv2.GaussianBlur(m,(0,0),.8).astype(np.float32)/255)[...,None]*ss(g/.10); f=f*(1-m)+C*m
    if t>T['end']-.35: f*=1-ss((t-T['end']+.35)/.35)
    return f
if __name__=='__main__':
    if sys.argv[1]=='still':
        for a in sys.argv[2:]: i=int(float(a)*FPS); cv2.imwrite(f'{H0}/pv/f{a}.jpg',grain(frame(i),i).clip(0,255).astype(np.uint8),[1,93])
    elif sys.argv[1]=='pipe':
        for i in range(int(sys.argv[2]),int(sys.argv[3])): f=grain(frame(i),i); sys.stdout.buffer.write(f.clip(0,255).astype(np.uint8).tobytes())
    else:
        o=sys.argv[1]; os.makedirs(o,exist_ok=True)
        for i in range(int(sys.argv[2]),int(sys.argv[3])): cv2.imwrite(f'{o}/{i:05d}.png',grain(frame(i),i).clip(0,255).astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,1])
