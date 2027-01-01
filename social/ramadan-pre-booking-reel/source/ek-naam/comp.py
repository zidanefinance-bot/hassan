"""Ek Naam frames. python comp.py pipe a b | python comp.py still t1 t2 ...   shots come from a/clips/<name>/%04d.png, or from the still with a small depth move"""
import sys,os,glob,json,numpy as np,cv2
H0=os.path.dirname(os.path.abspath(__file__)); R=H0+'/..'; sys.path[:0]=[H0,R,R+'/r']
cv2.setNumThreads(1)
import tl; FPS=30; W,H=1080,1920; V=tl.V; X=tl.X
cl=lambda x,a=0.,b=1.:float(min(b,max(a,x))); ss=lambda x:(lambda y:y*y*(3-2*y))(cl(x)); eo=lambda x:1-(1-cl(x))**3
def pre(p): a=cv2.imread(p,-1).astype(np.float32); return a[...,:3],a[...,3:]/255
STILL=dict(s1='a1',s1b='s1bc',s2='b3c',s3='e3bc',s4a='c1',s4='s4p',s5a='s5a',s5b='s5bc',s6='s6b')
CAM=json.load(open(H0+'/cam.json')) if os.path.exists(H0+'/cam.json') else {}
GR=dict(s1=(1.0,1.0,1.0),s1b=(1.,1.,1.),s2=(1.,1.,1.),s3=(1.,1.,1.),s4a=(1.,1.,1.),s4=(1.,1.,1.),s5a=(1.,1.,1.),s5b=(1.,1.,1.),s6=(1.,1.,1.)); GR.update(json.load(open(H0+'/grade.json')) if os.path.exists(H0+'/grade.json') else {})
class Shot:
    def __init__(s,n):
        s.n=n; s.f=sorted(glob.glob(f'{H0}/clips/{n}/*.png')); s.q=CAM.get(n,{})
        if not s.f: import relight as RL; s.RL=RL; s.hi,s.dep=RL.prep(STILL[n],.62); s.hi=s.hi.astype(np.float32)
    def at(s,t,u):
        """t seconds since the shot began (can run past its end for a dissolve), u 0..1"""
        if s.f:
            i=t*FPS+s.q.get('off',0); f=cv2.imread(s.f[int(np.clip(round(i),0,len(s.f)-1))]).astype(np.float32); z0,z1=s.q.get('zoom',(1.0,1.035)); z=z0+(z1-z0)*u; cx,cy=s.q.get('c',(540,820)); k=H/f.shape[0]; ox=(W-f.shape[1]*k)/2; return cv2.warpAffine(f,np.float32([[z*k,0,(1-z)*cx+z*ox],[0,z*k,(1-z)*cy]]),(W,H),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
        a,b=s.q.get('still',((-8,4,1.0,.0),(10,-4,1.045,.03))); q=[a[i]+(b[i]-a[i])*u for i in range(4)]; return s.RL.cam(s.hi,s.dep,q[0],q[1],q[2],q[3],.5)
_S={}
def shot(n):
    if n not in _S:
        if len(_S)>1: _S.pop(next(iter(_S)))
        _S[n]=Shot(n)
    return _S[n]
yy=np.linspace(-1,1,H)[:,None]; xx=np.linspace(-1,1,W)[None]; VIG=(1-.26*np.clip((xx**2*.5+yy**2*.7)-.28,0,1))[...,None].astype(np.float32); _q=np.clip(1-np.arange(H)/660.,0,1); TOP=(1-.56*(_q*_q*(3-2*_q)))[:,None,None].astype(np.float32); LOW=(1-.34*np.clip((np.arange(H)/H-.52)/.30,0,1)**1.4)[:,None,None].astype(np.float32)
def grade(f,n):
    b,g,r=GR[n][:3]; x=np.clip(f/255,0,1)*np.array([b,g,r],np.float32); y=x.mean(2,keepdims=True); x=x+(x-y)*.04; x=x+.10*(x-.5)*x*(1-x)*4*.5; x=x*np.array([.975,1.0,1.02],np.float32); return x*255*VIG
_L={}
def text(f,k,y,t,t0,t1,s0=.97,h=20,sc=1.,sh=.72):
    if t<t0 or t>t1+.3: return f
    if k not in _L: _L[k]=pre(f'{R}/tx/{k}.png')
    c,al=_L[k]; u=t-t0; o=ss(u/.40)*(1-ss((t-t1)/.28)); s=(s0+(1-s0)*eo(u/1.0))*sc; hh=c.shape[0]; M=np.float32([[s,0,(1-s)*W/2],[0,s,y+(1-s)*hh/2+h*(1-eo(u/.7))]]); a=cv2.warpAffine(al.squeeze(),M,(W,H),flags=cv2.INTER_LINEAR)
    q=cv2.resize(a,(W//4,H//4),interpolation=cv2.INTER_AREA); b=cv2.resize(cv2.GaussianBlur(q,(0,0),8)*.55+cv2.GaussianBlur(q,(0,0),2)*.45,(W,H),interpolation=cv2.INTER_LINEAR); f=f*(1-np.clip(sh*b,0,.8 if sh<.8 else .9)[...,None]*o); return f*(1-a[...,None]*o)+np.array([240,249,255],np.float32)*a[...,None]*o
G=None
def grain(f,i,k=4.2):
    global G
    if G is None: r=np.random.default_rng(9); G=[cv2.GaussianBlur(r.standard_normal((H+64,W+64)).astype(np.float32),(0,0),.8)*k for _ in range(3)]
    a,b=(i*37)%60,(i*53)%60; l=f.mean(2,keepdims=True)/255; return f+G[i%3][a:a+H,b:b+W,None]*(1.15-.5*l)
m=lambda k,j:V[k]['marks'][j][0]-.08
T=[('s1',1090,tl.V1+m(1,0),tl.S1B-.30),
 ('s2a',1040,tl.V2+m(2,0),tl.S2-.30),('s2b',1180,tl.V2+m(2,2),tl.S2-.30),
 ('s3a',1040,tl.V3+m(3,0),tl.S3-.30),('s3b',1180,tl.V3+1.78,tl.S3-.30),
 ('s4a',1040,tl.V4+m(4,0),tl.S4A-.30),('s4b',1180,tl.V4+2.16,tl.S4A-.30),
 ('s5a',742,tl.V5+m(5,0),tl.S4-.30),('s5b',22,tl.V5+m(5,2),tl.S5A-.22),
 ('s6a',1110,tl.ASK+.0,tl.ANS+.18),('s6b',1110,tl.ANS+.22,tl.S5B-.32),
 ('s7a',1040,tl.V6+m(6,0),tl.CARD-.25),('s7b',1180,tl.V6+m(6,3),tl.CARD-.25)]
OV=json.load(open(H0+'/text.json')) if os.path.exists(H0+'/text.json') else {}
XF={'s5a':.40,'s6':.55}                                       # soft joins; everything else is a cut
def pic(k,t): n,a,b=tl.SH[k]; return grade(shot(n).at(t-a,(t-a)/(b-a)),n)
def frame(i):
    t=i/FPS; k=[j for j,q in enumerate(tl.SH) if q[1]<=t+1e-6][-1]; n,a,b=tl.SH[k]
    if n=='card':
        c=t-a; e=cv2.imread(f'{R}/e/a/{min(int(round(c*FPS)),NC-1):04d}.png',-1).astype(np.float32); al=e[...,3:]/255 if e.shape[2]==4 else np.ones((H,W,1),np.float32); f=e[...,:3]
        if c<.8: f=pic(k-1,t)*(1-.35*ss(c/.4))*(1-al)+f*al
    else:
        f=pic(k,t); x=XF.get(n)
        if x and t<a+x and k: u=ss((t-a)/x); f=pic(k-1,t)*(1-u)+f*u
        f=f*(LOW if n!='s4' else TOP)
    for q,y,t0,t1 in T: f=text(f,q,OV.get(q,{}).get('y',y),t,t0,t1,sc=OV.get(q,{}).get('s',1.),sh=OV.get(q,{}).get('sh',.72))
    if t<.2: f=f*(.90+.10*ss(t/.2))
    if t>tl.END-.4: f=f*(1-ss((t-tl.END+.4)/.4))
    return grain(f,i)
NC=len(glob.glob(R+'/e/a/*.png'))
if __name__=='__main__':
    if sys.argv[1]=='still':
        os.makedirs(H0+'/pv',exist_ok=True)
        for a in sys.argv[2:]: i=int(round(float(a)*FPS)); cv2.imwrite(f'{H0}/pv/f{a}.jpg',frame(i).clip(0,255).astype(np.uint8),[1,93])
    else:
        for i in range(int(sys.argv[2]),int(sys.argv[3])): sys.stdout.buffer.write(frame(i).clip(0,255).astype(np.uint8).tobytes())
